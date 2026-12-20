/**
 * Flashcards with spaced repetition.
 *   /flashcards          decks, and "Study now" for every card that is due
 *   /flashcards/:id      one deck: its cards, add or edit cards, make more with the AI
 *   ?study=all|<deck>    a review session (flip, then Again / Hard / Good / Easy)
 *   ?make=<noteId>       opens "Make cards with AI" with that page chosen (from the Notes page menu)
 * The schedule itself is on the server (services/srs.js).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { readFile } from '../lib/fileReaders.js';
import { Icon } from '../icons.jsx';

const GRADES = [
  { g: 1, label: 'Again', key: '1', cls: 'again' },
  { g: 2, label: 'Hard', key: '2', cls: 'hard' },
  { g: 3, label: 'Good', key: '3', cls: 'good' },
  { g: 4, label: 'Easy', key: '4', cls: 'easy' },
];
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/* ---------------- Making cards with the AI ---------------- */
function MakeCards({ deck, decks, startNote, onClose, onDone }) {
  const { courses, notify } = useData();
  const [source, setSource] = useState(startNote ? 'page' : 'page');   // page | file | text
  const [pages, setPages] = useState(null);
  const [pageId, setPageId] = useState(startNote || '');
  const [file, setFile] = useState(null);         // { name, text }
  const [reading, setReading] = useState(false);
  const [text, setText] = useState('');
  const [count, setCount] = useState(15);
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState(null);       // suggestions: [{ front, back, keep }]
  const [target, setTarget] = useState(deck?.id || 'new');
  const [title, setTitle] = useState('');
  const [course, setCourse] = useState('');
  const fileInput = useRef(null);

  useEffect(() => {
    Promise.all([api.get('/notes').catch(() => []), api.get('/notes/shared').catch(() => [])])
      .then(([mine, shared]) => setPages([...mine.filter((n) => !n.db), ...shared.map((n) => ({ ...n, title: `${n.title || 'Untitled'}${n.owner ? ` (${n.owner})` : ''}` }))]));
  }, []);
  useEffect(() => {
    const n = pages?.find((p) => p.id === pageId);
    if (n && !title) setTitle(n.title || 'Untitled');
  }, [pages, pageId]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickFile = async (f) => {
    if (!f) return;
    setReading(true);
    try {
      const [a] = await readFile(f);
      if (a.type !== 'text') throw new Error(`${f.name} has no text to read (a picture or a scanned PDF).`);
      setFile({ name: f.name, text: a.text, info: a.info });
      if (!title) setTitle(f.name.replace(/\.\w+$/, ''));
    } catch (err) { notify(err.message); } finally { setReading(false); }
  };

  const make = async () => {
    setBusy(true);
    try {
      let material = text; let name = title;
      if (source === 'page') {
        if (!pageId) throw new Error('Choose a page');
        const n = await api.get(`/notes/${pageId}`);
        material = n.markdown || n.text || '';
        name = name || n.title;
      } else if (source === 'file') {
        if (!file) throw new Error('Choose a file');
        material = file.text;
      }
      const r = await api.post('/flashcards/generate', { text: material, title: name, count, focus });
      setCards(r.cards.map((c) => ({ ...c, keep: true })));
    } catch (err) { notify(err.message); } finally { setBusy(false); }
  };

  const save = async () => {
    const list = cards.filter((c) => c.keep && c.front.trim() && c.back.trim()).map(({ front, back }) => ({ front, back }));
    if (!list.length) { notify('Keep at least one card'); return; }
    setBusy(true);
    try {
      let id = target;
      if (target === 'new') {
        const src = source === 'page' ? `Page: ${pages?.find((p) => p.id === pageId)?.title || ''}` : source === 'file' ? `File: ${file?.name}` : 'Pasted text';
        id = (await api.post('/flashcards', { title: title || 'New deck', course: course || null, source: src })).id;
      }
      try {
        for (let i = 0; i < list.length; i += 200) await api.post(`/flashcards/${id}/cards`, { cards: list.slice(i, i + 200) });
      } catch (err) {
        if (target === 'new') api.del(`/flashcards/${id}`).catch(() => {});   // no half-made deck
        throw err;
      }
      notify(`Added ${plural(list.length, 'card')}`);
      onDone(id);
    } catch (err) { notify(err.message); setBusy(false); }
  };

  const kept = cards?.filter((c) => c.keep).length || 0;
  return createPortal(
    <div className="install-overlay" onClick={busy ? undefined : onClose} role="presentation">
      <div className="rem-card fc-make" role="dialog" aria-modal="true" aria-labelledby="fc-make-title" onClick={(e) => e.stopPropagation()}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="spark" size={19} /></span>
          <div>
            <h2 id="fc-make-title">{cards ? 'Check the cards' : 'Make cards with AI'}</h2>
            <p className="muted">{cards ? 'Edit or untick any card before adding them.' : 'From one of your pages, a file (PDF, PowerPoint, Word…) or pasted text.'}</p>
          </div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close" disabled={busy}><Icon name="close" size={18} /></button>
        </div>

        {!cards ? (
          <>
            <div className="seg fc-src" role="tablist">
              {[['page', 'note', 'A page'], ['file', 'file', 'A file'], ['text', 'text', 'Paste text']].map(([id, icon, label]) => (
                <button key={id} type="button" role="tab" aria-selected={source === id} className={source === id ? 'on' : ''} onClick={() => setSource(id)}><Icon name={icon} size={15} /> {label}</button>
              ))}
            </div>
            {source === 'page' && (
              <label className="fc-field">Page
                <select value={pageId} onChange={(e) => { setPageId(e.target.value); setTitle(pages.find((p) => p.id === e.target.value)?.title || ''); }}>
                  <option value="">{pages ? 'Choose a page…' : 'Loading…'}</option>
                  {(pages || []).map((p) => <option key={p.id} value={p.id}>{p.icon ? `${p.icon} ` : ''}{p.title || 'Untitled'}</option>)}
                </select>
              </label>
            )}
            {source === 'file' && (
              <button type="button" className={`fc-drop ${file ? 'has' : ''}`} onClick={() => fileInput.current?.click()}
                onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); pickFile(e.dataTransfer.files[0]); }}>
                <Icon name={file ? 'file' : 'upload'} size={22} />
                {reading ? <span>Reading…</span> : file ? <span><b data-no-translate>{file.name}</b><em>{file.info} · {Math.round(file.text.length / 1000)}k characters</em></span>
                  : <span><b>Choose or drop a file</b><em>PDF, PowerPoint, Word, Excel, text…</em></span>}
                <input ref={fileInput} type="file" hidden accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.csv,.txt,.md,.rtf,.odt,.odp" onChange={(e) => { pickFile(e.target.files[0]); e.target.value = ''; }} />
              </button>
            )}
            {source === 'text' && (
              <textarea className="fc-paste" rows={7} value={text} onChange={(e) => setText(e.target.value)} placeholder="Paste lecture notes, a paper abstract, a chapter…" />
            )}
            <div className="fc-row">
              <label className="fc-field">How many cards <span className="fc-count">{count}</span>
                <input type="range" min={5} max={40} step={5} value={count} onChange={(e) => setCount(Number(e.target.value))} />
              </label>
              <label className="fc-field">Focus on (optional)
                <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. definitions, Part 2, the arteries" maxLength={300} />
              </label>
            </div>
            <div className="report-actions">
              <span className="muted small">The AI reads the whole thing, so long files take a little longer.</span>
              <span style={{ flex: 1 }} />
              <button className="btn primary" type="button" onClick={make} disabled={busy || reading || (source === 'text' ? text.trim().length < 40 : source === 'file' ? !file : !pageId)}>
                {busy ? <><span className="att-spin small" /> Making cards…</> : <><Icon name="spark" size={15} /> Make cards</>}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="fc-suggest">
              {cards.map((c, i) => (
                <div key={i} className={`fc-sug ${c.keep ? '' : 'off'}`}>
                  <input type="checkbox" checked={c.keep} onChange={(e) => setCards((l) => l.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))} aria-label={`Keep card ${i + 1}`} />
                  <div>
                    <textarea rows={1} value={c.front} onChange={(e) => setCards((l) => l.map((x, j) => (j === i ? { ...x, front: e.target.value } : x)))} aria-label="Front" className="front" />
                    <textarea rows={2} value={c.back} onChange={(e) => setCards((l) => l.map((x, j) => (j === i ? { ...x, back: e.target.value } : x)))} aria-label="Back" />
                  </div>
                </div>
              ))}
            </div>
            <div className="fc-save">
              <label className="fc-field">Add to
                <select value={target} onChange={(e) => setTarget(e.target.value)}>
                  <option value="new">A new deck</option>
                  {decks.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </select>
              </label>
              {target === 'new' && <>
                <label className="fc-field">Deck name<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} /></label>
                <label className="fc-field">Course
                  <select value={course} onChange={(e) => setCourse(e.target.value)}>
                    <option value="">None</option>
                    {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </label>
              </>}
            </div>
            <div className="report-actions">
              <button className="btn ghost" type="button" onClick={() => setCards(null)} disabled={busy}><Icon name="back" size={15} /> Back</button>
              <span style={{ flex: 1 }} />
              <button className="btn primary" type="button" onClick={save} disabled={busy || !kept}>{busy ? 'Adding…' : `Add ${plural(kept, 'card')}`}</button>
            </div>
          </>
        )}
      </div>
    </div>, document.body);
}

/* ---------------- A review session ---------------- */
function Study({ deckId, title, onClose }) {
  const { notify } = useData();
  const [queue, setQueue] = useState(null);
  const [shown, setShown] = useState(false);
  const [done, setDone] = useState({ n: 0, again: 0 });
  const [total, setTotal] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    api.get(`/flashcards/study?deck=${deckId}`).then((l) => { setQueue(l); setTotal(l.length); }).catch((err) => { notify(err.message); setQueue([]); });
  }, [deckId]); // eslint-disable-line react-hooks/exhaustive-deps

  const card = queue?.[0];
  const answer = useCallback(async (g) => {
    if (!card || busy.current) return;
    busy.current = true;
    try {
      const next = await api.post(`/flashcards/cards/${card.id}/review`, { grade: g });
      setDone((d) => ({ n: d.n + 1, again: d.again + (g === 1 ? 1 : 0) }));
      // forgotten cards come back at the end of this session
      setQueue((q) => (g === 1 ? [...q.slice(1), next] : q.slice(1)));
      setShown(false);
    } catch (err) { notify(err.message); } finally { busy.current = false; }
  }, [card, notify]);

  useEffect(() => {
    const key = (e) => {
      if (e.target.closest('input,textarea,select')) return;
      if (e.key === 'Escape') { onClose(); return; }
      if (!card) return;
      if (!shown && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShown(true); return; }
      if (shown) {
        if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); answer(3); return; }
        const g = GRADES.find((x) => x.key === e.key);
        if (g) answer(g.g);
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [card, shown, answer, onClose]);

  const left = queue?.length || 0;
  const pct = total ? Math.min(100, Math.round((done.n / (done.n + left)) * 100)) : 0;
  return createPortal(
    <div className="fc-study" role="dialog" aria-modal="true" aria-label={`Studying ${title}`}>
      <header>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Stop studying"><Icon name="close" size={19} /></button>
        <div className="fc-progress" aria-hidden="true"><i style={{ width: `${pct}%` }} /></div>
        <span className="fc-left">{queue ? `${left} left` : ''}</span>
      </header>
      {!queue ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>
        : !card ? (
          <div className="fc-center fc-done">
            <div className="fc-done-icon">🎉</div>
            <h2>{done.n ? 'Done for now!' : 'Nothing to review'}</h2>
            <p className="muted">{done.n ? `You reviewed ${plural(done.n, 'card')}${done.again ? `, and went over ${plural(done.again, 'hard one')} again` : ''}. The next ones come back when you are about to forget them.` : 'No cards are due in this deck. Come back later, or add new cards.'}</p>
            <button className="btn primary" type="button" onClick={onClose}>Back to decks</button>
          </div>
        ) : (
          <div className="fc-stage">
            <p className="fc-deckname" data-no-translate>{title}{card.isNew && <span className="fc-new">New</span>}</p>
            <button type="button" className={`fc-card ${shown ? 'shown' : ''}`} onClick={() => setShown(true)} aria-live="polite">
              <div className="fc-front" data-no-translate>{card.front}</div>
              {shown && <><hr /><div className="fc-back" data-no-translate>{card.back}</div></>}
              {!shown && <span className="fc-hint">Click or press Space to show the answer</span>}
            </button>
            <div className="fc-grades">
              {shown ? GRADES.map((x) => (
                <button key={x.g} type="button" className={`fc-grade ${x.cls}`} onClick={() => answer(x.g)}>
                  <b>{x.label}</b><em>{card.next?.[x.g]}</em><kbd>{x.key}</kbd>
                </button>
              )) : <button type="button" className="btn primary fc-show" onClick={() => setShown(true)}>Show answer <kbd>Space</kbd></button>}
            </div>
          </div>
        )}
    </div>, document.body);
}

/* ---------------- One deck ---------------- */
function DeckPage({ id, decks, onChanged, onStudy, onMake }) {
  const { courses, notify } = useData();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [editing, setEditing] = useState(null);
  const [q, setQ] = useState('');
  const frontRef = useRef(null);

  const load = useCallback(() => api.get(`/flashcards/${id}/cards`).then(setData).catch((err) => { notify(err.message); navigate('/flashcards'); }), [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, decks]);

  if (!data) return <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>;
  const { deck, cards } = data;
  const rename = async (patch) => { try { await api.patch(`/flashcards/${id}`, patch); onChanged(); } catch (err) { notify(err.message); } };
  const add = async (e) => {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    try {
      const [c] = await api.post(`/flashcards/${id}/cards`, { front, back });
      setData((d) => ({ ...d, cards: [...d.cards, c] })); setFront(''); setBack(''); frontRef.current?.focus(); onChanged();
    } catch (err) { notify(err.message); }
  };
  const saveEdit = async () => {
    try {
      const c = await api.patch(`/flashcards/cards/${editing.id}`, { front: editing.front, back: editing.back });
      setData((d) => ({ ...d, cards: d.cards.map((x) => (x.id === c.id ? c : x)) })); setEditing(null);
    } catch (err) { notify(err.message); }
  };
  const remove = async (c) => {
    try { await api.del(`/flashcards/cards/${c.id}`); setData((d) => ({ ...d, cards: d.cards.filter((x) => x.id !== c.id) })); onChanged(); } catch (err) { notify(err.message); }
  };
  const removeDeck = async () => {
    if (!window.confirm(`Delete "${deck.title}" and its ${plural(cards.length, 'card')}? This can't be undone.`)) return;
    try { await api.del(`/flashcards/${id}`); onChanged(); navigate('/flashcards'); } catch (err) { notify(err.message); }
  };
  const shownCards = q ? cards.filter((c) => `${c.front} ${c.back}`.toLowerCase().includes(q.toLowerCase())) : cards;
  const status = (c) => (c.isNew ? ['new', 'New'] : new Date(c.due) <= new Date() ? ['due', 'Due'] : c.interval >= 21 ? ['learned', 'Learned']
    : ['learning', `In ${Math.max(1, Math.round((new Date(c.due) - Date.now()) / 86400000))}d`]);

  return (
    <div className="fc-deck">
      <Link to="/flashcards" className="fc-backlink"><Icon name="back" size={15} /> All decks</Link>
      <div className="fc-deck-head">
        <input className="fc-title" defaultValue={deck.title} key={deck.title} maxLength={120} aria-label="Deck name"
          onBlur={(e) => e.target.value.trim() && e.target.value !== deck.title && rename({ title: e.target.value })}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
        <div className="fc-deck-actions">
          <select value={deck.course || ''} onChange={(e) => rename({ course: e.target.value || null })} aria-label="Course">
            <option value="">No course</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <button className="btn" type="button" onClick={() => onMake(id)}><Icon name="spark" size={15} /> Make more with AI</button>
          <button className="btn primary" type="button" onClick={() => onStudy(id, deck.title)} disabled={!deck.due && !deck.fresh}>
            <Icon name="play" size={15} /> Study {deck.due + Math.min(deck.fresh, 20) ? `(${deck.due + Math.min(deck.fresh, 20)})` : ''}
          </button>
          <button className="icon-btn" type="button" onClick={removeDeck} title="Delete deck" aria-label="Delete deck"><Icon name="trash" size={16} /></button>
        </div>
      </div>
      <div className="fc-stats">
        <span><b>{deck.total}</b> cards</span><span className="due"><b>{deck.due}</b> due</span><span className="new"><b>{deck.fresh}</b> new</span><span className="learned"><b>{deck.learned}</b> learned</span>
        {deck.source && <span className="muted" data-no-translate>{deck.source}</span>}
      </div>

      <form className="fc-add" onSubmit={add}>
        <textarea ref={frontRef} rows={2} value={front} onChange={(e) => setFront(e.target.value)} placeholder="Front: a question or term" maxLength={1000} />
        <textarea rows={2} value={back} onChange={(e) => setBack(e.target.value)} placeholder="Back: the answer"
          maxLength={3000} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) add(e); }} />
        <button className="btn primary" type="submit" disabled={!front.trim() || !back.trim()}><Icon name="plus" size={15} /> Add card</button>
      </form>

      {cards.length > 8 && <input className="fc-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${cards.length} cards`} aria-label="Search cards" />}
      <ol className="fc-list">
        {shownCards.map((c) => (editing?.id === c.id ? (
          <li key={c.id} className="fc-item editing">
            <textarea rows={2} value={editing.front} onChange={(e) => setEditing({ ...editing, front: e.target.value })} autoFocus />
            <textarea rows={2} value={editing.back} onChange={(e) => setEditing({ ...editing, back: e.target.value })} />
            <div><button className="btn primary sm" type="button" onClick={saveEdit}>Save</button><button className="btn ghost sm" type="button" onClick={() => setEditing(null)}>Cancel</button></div>
          </li>
        ) : (
          <li key={c.id} className="fc-item">
            <div className="fc-q" data-no-translate>{c.front}</div>
            <div className="fc-a" data-no-translate>{c.back}</div>
            <span className={`fc-tag ${status(c)[0]}`}>{status(c)[1]}</span>
            <span className="fc-item-tools">
              <button type="button" className="icon-btn" onClick={() => setEditing({ id: c.id, front: c.front, back: c.back })} aria-label="Edit card"><Icon name="pencil" size={14} /></button>
              <button type="button" className="icon-btn" onClick={() => remove(c)} aria-label="Delete card"><Icon name="trash" size={14} /></button>
            </span>
          </li>
        )))}
      </ol>
      {!cards.length && <p className="muted fc-empty-deck">No cards yet. Add one above, or let the AI make them from a page or a file.</p>}
    </div>
  );
}

/* ---------------- The page ---------------- */
export default function Flashcards() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { courses, notify } = useData();
  const [decks, setDecks] = useState(null);
  const [making, setMaking] = useState(null);     // { deck?, note? }
  const [studying, setStudying] = useState(null); // { deck, title }

  const load = useCallback(() => api.get('/flashcards').then(setDecks).catch((err) => { notify(err.message); setDecks([]); }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const note = params.get('make');
    const study = params.get('study');
    if (note) { setMaking({ note }); setParams({}, { replace: true }); }
    if (study) { setStudying({ deck: study, title: study === 'all' ? 'All decks' : '' }); setParams({}, { replace: true }); }
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (decks) window.dispatchEvent(new Event('flashcards-changed')); }, [decks]);

  const totals = useMemo(() => (decks || []).reduce((a, d) => ({ due: a.due + d.due, fresh: a.fresh + Math.min(d.fresh, 20), total: a.total + d.total }), { due: 0, fresh: 0, total: 0 }), [decks]);
  const courseOf = (cid) => courses.find((c) => c.id === cid);
  const newDeck = async () => {
    try { const d = await api.post('/flashcards', { title: 'New deck' }); await load(); navigate(`/flashcards/${d.id}`); } catch (err) { notify(err.message); }
  };
  const studyTitle = studying && (studying.title || decks?.find((d) => d.id === studying.deck)?.title || 'Flashcards');

  return (
    <div className="fc-page">
      {id ? (
        <DeckPage id={id} decks={decks} onChanged={load} onStudy={(deck, title) => setStudying({ deck, title })} onMake={(deck) => setMaking({ deck })} />
      ) : (
        <>
          <section className="fc-hero">
            <div>
              <h2>{totals.due ? `${plural(totals.due, 'card')} to review today` : totals.fresh ? `${plural(totals.fresh, 'new card')} to learn` : decks?.length ? 'You’re all caught up' : 'Remember what you study'}</h2>
              <p className="muted">{decks?.length
                ? (totals.due && totals.fresh ? `Plus ${plural(totals.fresh, 'new card')} to learn. A few minutes a day keeps it all fresh.` : totals.due || totals.fresh ? 'A few minutes a day keeps it all fresh.' : 'Cards come back right before you would forget them.')
                : 'Make cards from your notes, slides or papers. The app shows each one again right before you would forget it, so a few minutes a day is enough.'}</p>
            </div>
            <div className="fc-hero-actions">
              {(totals.due + totals.fresh > 0) && <button className="btn primary lg" type="button" onClick={() => setStudying({ deck: 'all', title: 'All decks' })}><Icon name="play" size={16} /> Study now</button>}
              <button className="btn" type="button" onClick={() => setMaking({})}><Icon name="spark" size={15} /> Make cards with AI</button>
              <button className="btn ghost" type="button" onClick={newDeck}><Icon name="plus" size={15} /> Empty deck</button>
            </div>
          </section>
          {!decks ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div> : (
            <div className="fc-grid">
              {decks.map((d) => {
                const c = courseOf(d.course);
                const ready = d.due + Math.min(d.fresh, 20);
                return (
                  <div key={d.id} className="fc-tile" role="link" tabIndex={0} onClick={() => navigate(`/flashcards/${d.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/flashcards/${d.id}`)}>
                    <div className="fc-tile-stack" aria-hidden="true"><i /><i /><Icon name="cards" size={20} /></div>
                    <b className="ellipsis" data-no-translate>{d.title}</b>
                    <span className="muted small ellipsis">{c ? <><i className="dot" style={{ background: c.color }} /> <span data-no-translate>{c.name}</span></> : d.source || ' '}</span>
                    <div className="fc-tile-meter" title={`${d.learned} of ${d.total} learned`}><i style={{ width: `${d.total ? (d.learned / d.total) * 100 : 0}%` }} /></div>
                    <div className="fc-tile-foot">
                      <span>{plural(d.total, 'card')}</span>
                      {d.due > 0 && <span className="fc-pill due">{d.due} due</span>}
                      {d.fresh > 0 && <span className="fc-pill new">{d.fresh} new</span>}
                      <span style={{ flex: 1 }} />
                      {ready > 0 && <button type="button" className="btn primary sm" onClick={(e) => { e.stopPropagation(); setStudying({ deck: d.id, title: d.title }); }}>Study</button>}
                    </div>
                  </div>
                );
              })}
              {!decks.length && (
                <div className="fc-empty">
                  <p><b>No decks yet.</b> Try “Make cards with AI” and pick one of your pages, or a lecture PDF.</p>
                </div>
              )}
            </div>
          )}
        </>
      )}
      {making && <MakeCards deck={decks?.find((d) => d.id === making.deck)} decks={decks || []} startNote={making.note} onClose={() => setMaking(null)}
        onDone={(deckId) => { setMaking(null); load(); navigate(`/flashcards/${deckId}`); }} />}
      {studying && <Study deckId={studying.deck} title={studyTitle} onClose={() => { setStudying(null); load(); }} />}
    </div>
  );
}
