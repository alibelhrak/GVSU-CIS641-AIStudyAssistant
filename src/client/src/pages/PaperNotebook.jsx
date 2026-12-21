/**
 * Notebook (like NotebookLM) for the paper library: chat with chosen papers.
 * Answers come ONLY from passages of those papers (the server retrieves them and the AI must cite them);
 * every [n] is a button that opens the PDF at that page with the passage marked.
 *   /papers/notebook?ids=a,b,c[&q=question]
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import PdfViewer from '../lib/PdfViewer.jsx';
import { markdown } from './Chat.jsx';
import { Icon } from '../icons.jsx';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STARTERS = [
  ['Summary', 'Summarize this in a few paragraphs: the problem, the method, the data and the main results.'],
  ['Key numbers', 'What are the main quantitative results? Put them in a table with the metric, value and setting.'],
  ['Method & data', 'Describe the method and the datasets in detail, including preprocessing and evaluation.'],
  ['Limitations', 'What limitations, threats to validity and future work do the authors mention?'],
];

/** An AI answer, with its [n] turned into citation buttons */
function Answer({ m, papers, onCite }) {
  const byN = useMemo(() => new Map((m.cites || []).map((c) => [c.n, c])), [m.cites]);
  const html = useMemo(() => markdown(m.text).replace(/\[(\d+)\]/g, (whole, n) => {
    const c = byN.get(Number(n));
    if (!c) return '';
    const p = papers.find((x) => x.id === c.paper);
    const tip = `${p ? `${p.title.slice(0, 70)} · ` : ''}${c.page ? `p. ${c.page}` : 'abstract'}\n\n“${c.quote.slice(0, 280)}…”`;
    return `<button type="button" class="nb-cite" data-n="${n}" title="${esc(tip)}">${n}</button>`;
  }), [m.text, byN, papers]);
  return (
    <div className="nb-msg ai">
      <div className="md" dangerouslySetInnerHTML={{ __html: html }}
        onClick={(e) => { const b = e.target.closest('.nb-cite'); if (b) onCite(byN.get(Number(b.dataset.n))); }} role="presentation" />
      {m.cites?.length > 0 && (
        <div className="nb-refs">
          {m.cites.map((c) => { const p = papers.find((x) => x.id === c.paper); return (
            <button key={c.n} type="button" className="nb-ref" onClick={() => onCite(c)} title={c.quote}>
              <b>{c.n}</b> <span data-no-translate>{p ? p.title : 'Removed paper'}</span>{c.page ? <em>p. {c.page}</em> : <em>abstract</em>}
            </button>
          ); })}
        </div>
      )}
    </div>
  );
}

function Guide({ paper, onAsk }) {
  const { notify } = useData();
  const [g, setG] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = async (again) => {
    setBusy(true);
    try { setG(await api.post(`/papers/${paper.id}/guide`, again ? { again: true } : {}, { slow: true })); } catch (err) { notify(err.message); } finally { setBusy(false); }
  };
  useEffect(() => { load(); }, [paper.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!g) return <div className="nb-guide loading"><span className="thinking"><i /><i /><i /></span> {busy ? 'Reading the paper…' : ''}</div>;
  return (
    <section className="nb-guide">
      <h4><Icon name="spark" size={15} /> Guide <span className="muted small" data-no-translate>· {paper.title}</span></h4>
      <p data-no-translate>{g.summary}</p>
      {g.points?.length > 0 && <ul>{g.points.map((x) => <li key={x} data-no-translate>{x}</li>)}</ul>}
      {g.questions?.length > 0 && (
        <div className="nb-suggest">
          {g.questions.map((q) => <button key={q} type="button" onClick={() => onAsk(q)} data-no-translate>{q}</button>)}
        </div>
      )}
      <p className="muted small nb-guide-foot">Written from this paper only. <button type="button" className="linkish" onClick={() => load(true)} disabled={busy}>Write again</button></p>
    </section>
  );
}

export default function PaperNotebook({ papers }) {
  const { notify } = useData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const ids = useMemo(() => (params.get('ids') || '').split(',').filter(Boolean), [params]);
  const chosen = useMemo(() => ids.map((id) => papers.find((p) => p.id === id)).filter(Boolean), [ids, papers]);
  const [messages, setMessages] = useState(null);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewer, setViewer] = useState(null);
  const [filter, setFilter] = useState('');
  const [guideFor, setGuideFor] = useState(null);
  const bottom = useRef(null);
  const first = useRef(params.get('q'));
  const key = chosen.map((p) => p.id).join(',');

  useEffect(() => {
    if (!key) { setMessages([]); return; }
    setMessages(null);
    api.get(`/papers/notebook?ids=${key}`).then((r) => {
      setMessages(r.messages);
      if (first.current) { const x = first.current; first.current = null; ask(x); setParams({ ids: key }, { replace: true }); }
    }).catch((err) => { notify(err.message); setMessages([]); });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { bottom.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }); }, [messages?.length, busy]);
  useEffect(() => { setGuideFor(chosen.length === 1 ? chosen[0].id : null); }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = async (text) => {
    const question = String(text || '').trim();
    if (!question || busy || !key) return;
    setQ(''); setBusy(true);
    setMessages((l) => [...(l || []), { role: 'user', text: question, cites: [], at: new Date().toISOString(), pending: true }]);
    try {
      const r = await api.post('/papers/notebook', { ids: key.split(','), question }, { slow: true });
      setMessages((l) => [...l.filter((m) => !m.pending), r.question, r.answer]);
    } catch (err) {
      notify(err.message);
      setMessages((l) => l.filter((m) => !m.pending));
      setQ(question);
    } finally { setBusy(false); }
  };
  const toggle = (id) => {
    const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, 20);
    setParams(next.length ? { ids: next.join(',') } : {}, { replace: true });
  };
  const clear = async () => {
    if (!window.confirm('Clear this notebook’s chat?')) return;
    try { await api.del(`/papers/notebook?ids=${key}`); setMessages([]); } catch (err) { notify(err.message); }
  };
  const openCite = (c) => {
    if (!c) return;
    const p = papers.find((x) => x.id === c.paper);
    if (!p) { notify('That paper was removed'); return; }
    if (!p.hasPdf || !c.page) { notify(`From the ${c.page ? `page ${c.page}` : 'abstract'}: “${c.quote.slice(0, 220)}…”`); return; }
    setViewer({ paper: p, page: c.page, text: c.quote });
  };
  const savePage = async () => {
    const list = (messages || []).filter((m) => !m.pending);
    if (!list.length) return;
    const t = (s, styles = {}) => [{ type: 'text', text: s, styles }];
    const blocks = [{ type: 'paragraph', content: t(`Notebook on ${chosen.map((p) => p.title).join('; ')}`, { italic: true }) }];
    for (const m of list) {
      if (m.role === 'user') { blocks.push({ type: 'heading', props: { level: 3 }, content: t(m.text) }); continue; }
      for (const line of m.text.split('\n').map((l) => l.trim()).filter(Boolean)) {
        const bullet = /^[-*•]\s+/.test(line);
        blocks.push({ type: bullet ? 'bulletListItem' : 'paragraph', content: t(line.replace(/^[-*•]\s+/, '').replace(/\*\*|__|`/g, '').replace(/^#+\s*/, '')) });
      }
      if (m.cites?.length) {
        blocks.push({ type: 'paragraph', content: m.cites.flatMap((c, i) => {
          const p = papers.find((x) => x.id === c.paper);
          const label = `[${c.n}] ${p ? p.title.slice(0, 60) : 'paper'}${c.page ? `, p. ${c.page}` : ''}`;
          return [...(i ? t('  ') : []), { type: 'link', href: `/papers/${c.paper}${c.page ? `?page=${c.page}` : ''}`, content: t(label) }];
        }) });
      }
    }
    try {
      const n = await api.post('/notes', { title: `Notebook: ${chosen[0]?.title || 'papers'}`.slice(0, 200), icon: '📓', content: blocks });
      notify('Saved to a page');
      navigate(`/notes/${n.id || n._id}`);
    } catch (err) { notify(err.message); }
  };

  const shown = papers.filter((p) => !filter || `${p.title} ${(p.tags || []).join(' ')}`.toLowerCase().includes(filter.toLowerCase()));
  const noText = chosen.filter((p) => !p.hasPdf);

  return (
    <div className="nb-page">
      <aside className="nb-sources">
        <Link to="/papers" className="fc-backlink"><Icon name="back" size={15} /> Library</Link>
        <h3>Sources <span className="muted small">{chosen.length} of {papers.length}</span></h3>
        {papers.length > 6 && <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Find a paper" aria-label="Find a paper" />}
        <div className="nb-src-list">
          {shown.map((p) => (
            <div key={p.id} className={`nb-src ${ids.includes(p.id) ? 'on' : ''}`}>
              <label>
                <input type="checkbox" checked={ids.includes(p.id)} onChange={() => toggle(p.id)} />
                <span data-no-translate>{p.title}</span>
              </label>
              <span className="nb-src-tools">
                {!p.hasPdf && <span className="pp-badge none" title="Only the abstract can be searched. Add the PDF for full answers.">abstract</span>}
                {ids.includes(p.id) && <button type="button" className={`icon-btn ${guideFor === p.id ? 'on' : ''}`} onClick={() => setGuideFor(guideFor === p.id ? null : p.id)} title="Guide: summary and questions" aria-label="Guide"><Icon name="spark" size={14} /></button>}
              </span>
            </div>
          ))}
        </div>
        <p className="muted small nb-rule"><Icon name="lock" size={13} /> Answers use only the ticked papers. Nothing from outside them.</p>
      </aside>

      <section className="nb-main">
        <header className="nb-head">
          <div>
            <h2>Notebook</h2>
            <p className="muted small">{chosen.length ? `Chatting with ${chosen.length === 1 ? 'one paper' : `${chosen.length} papers`}. Click a number to see the passage in the PDF.` : 'Tick one or more papers on the left.'}</p>
          </div>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn sm" onClick={savePage} disabled={!messages?.length}><Icon name="note" size={14} /> Save to a page</button>
          <button type="button" className="icon-btn" onClick={clear} disabled={!messages?.length} title="Clear chat" aria-label="Clear chat"><Icon name="trash" size={15} /></button>
        </header>

        <div className="nb-chat">
          {guideFor && chosen.find((p) => p.id === guideFor) && <Guide key={guideFor} paper={chosen.find((p) => p.id === guideFor)} onAsk={ask} />}
          {noText.length > 0 && <p className="nb-warn"><Icon name="info" size={14} /> {noText.length === 1 ? `“${noText[0].title.slice(0, 60)}” has` : `${noText.length} papers have`} no PDF, so only the abstract can be used. Add the PDF on the paper’s page for full answers.</p>}
          {messages === null ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div> : (
            <>
              {!messages.length && chosen.length > 0 && (
                <div className="nb-empty">
                  <p><b>Ask anything about {chosen.length === 1 ? 'this paper' : 'these papers'}.</b> Answers are built only from their text, with a citation for each point. If they don’t say, you’ll be told.</p>
                  <div className="nb-suggest">{STARTERS.map(([label, text]) => <button key={label} type="button" onClick={() => ask(text)}>{label}</button>)}
                    {chosen.length > 1 && <button type="button" onClick={() => ask('Compare these papers: method, data, results and limitations, in a table.')}>Compare them</button>}
                  </div>
                </div>
              )}
              {messages.map((m, i) => (m.role === 'user'
                ? <div key={i} className="nb-msg me"><p>{m.text}</p></div>
                : <Answer key={i} m={m} papers={papers} onCite={openCite} />))}
              {busy && <div className="nb-msg ai"><span className="thinking"><i /><i /><i /></span> <span className="muted small">Searching your papers…</span></div>}
            </>
          )}
          <div ref={bottom} />
        </div>

        <form className="nb-compose" onSubmit={(e) => { e.preventDefault(); ask(q); }}>
          <textarea value={q} onChange={(e) => setQ(e.target.value)} rows={1} maxLength={2000} disabled={!chosen.length}
            placeholder={chosen.length ? 'Ask about your sources…' : 'Tick a paper first'}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ask(q); } }} />
          <button className="btn primary" type="submit" disabled={busy || !q.trim() || !chosen.length} aria-label="Ask"><Icon name="send" size={16} /></button>
        </form>
      </section>

      {viewer && <PdfViewer path={`/papers/${viewer.paper.id}/pdf`} title={viewer.paper.title} target="paper" refId={viewer.paper.id} startPage={viewer.page}
        flash={{ page: viewer.page, text: viewer.text }} backLink={(n) => `/papers/${viewer.paper.id}?page=${n}`} onClose={() => setViewer(null)} />}
    </div>
  );
}
