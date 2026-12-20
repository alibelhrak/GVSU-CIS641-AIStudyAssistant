/**
 * Paper library: add papers by DOI, arXiv id or PDF; citations in APA, IEEE, MLA and BibTeX;
 * notes and tags; highlight the PDF; and ask the AI questions across your papers.
 *   /papers          the library
 *   /papers/:id      one paper (?page=N opens its PDF at that page)
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { readFile } from '../lib/fileReaders.js';
import { STYLES, asHtml, plain } from '../lib/citations.js';
import PdfViewer from '../lib/PdfViewer.jsx';
import { markdown } from './Chat.jsx';
import { Icon } from '../icons.jsx';

const authorsShort = (a = []) => (a.length ? `${a[0].family || a[0].given}${a.length === 2 ? ` & ${a[1].family}` : a.length > 2 ? ' et al.' : ''}` : 'Unknown authors');
const findDoi = (text) => text.slice(0, 8000).match(/10\.\d{4,9}\/[^\s"<>()[\]]+/)?.[0]?.replace(/[.,;]+$/, '');
const findArxiv = (text) => text.slice(0, 4000).match(/arXiv:\s*(\d{4}\.\d{4,5})/i)?.[1];
const guessTitle = (text) => (text.replace(/\[Page \d+\]/g, '').split('\n').map((l) => l.trim()).find((l) => l.length > 15 && l.length < 220 && !/^(arxiv|doi|http|journal|proceedings|vol\.|©|copyright|received|abstract)/i.test(l)) || '');

async function token() { return localStorage.getItem('study-assistant-token'); }
async function sendPdf(path, file, fields) {
  const fd = new FormData();
  fd.append('file', file, file.name);
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  const res = await fetch(`/api${path}`, { method: 'POST', headers: { Authorization: `Bearer ${await token()}` }, body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'The PDF could not be added');
  return data;
}

/* ---------- Citation box ---------- */
function Cite({ papers, compact }) {
  const { notify } = useData();
  const [style, setStyle] = useState(() => localStorage.getItem('sa-cite') || 'apa');
  const fn = STYLES.find((s) => s.id === style)?.fn || STYLES[0].fn;
  const items = papers.map(fn);
  const sorted = style === 'apa' || style === 'mla' ? [...items].sort((a, b) => a.localeCompare(b)) : items;
  const text = style === 'bibtex' ? sorted.join('\n\n') : style === 'ieee' ? sorted.map((x, i) => `[${i + 1}] ${x}`).join('\n') : sorted.join('\n\n');
  const copy = async () => {
    try {
      if (style !== 'bibtex' && window.ClipboardItem) {
        const html = style === 'ieee' ? sorted.map((x, i) => `<p>[${i + 1}] ${asHtml(x)}</p>`).join('') : sorted.map((x) => `<p>${asHtml(x)}</p>`).join('');
        await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([plain(text)], { type: 'text/plain' }) })]);
      } else await navigator.clipboard.writeText(plain(text));
      notify(papers.length > 1 ? `Copied ${papers.length} citations` : 'Citation copied');
    } catch { notify('Select the text and copy it'); }
  };
  return (
    <div className={`cite ${compact ? 'compact' : ''}`}>
      <div className="cite-head">
        <div className="seg">{STYLES.map((s) => <button key={s.id} type="button" className={style === s.id ? 'on' : ''} onClick={() => { setStyle(s.id); localStorage.setItem('sa-cite', s.id); }}>{s.label}</button>)}</div>
        <button type="button" className="btn sm" onClick={copy}><Icon name="copy" size={14} /> Copy</button>
        {style === 'bibtex' && <button type="button" className="btn sm ghost" onClick={() => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'application/x-bibtex' })), download: 'references.bib' }); a.click(); }}><Icon name="download" size={14} /> .bib</button>}
      </div>
      {style === 'bibtex' ? <pre className="cite-bib" data-no-translate>{text}</pre>
        : <div className="cite-text" data-no-translate>{sorted.map((x, i) => <p key={i} dangerouslySetInnerHTML={{ __html: `${style === 'ieee' ? `[${i + 1}] ` : ''}${asHtml(x)}` }} />)}</div>}
    </div>
  );
}

/* ---------- Add papers ---------- */
function AddBar({ onAdded }) {
  const { notify } = useData();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState('');
  const input = useRef(null);
  const byId = async (e) => {
    e?.preventDefault();
    if (!q.trim()) return;
    setBusy('Looking it up…');
    try {
      const meta = await api.post('/papers/lookup', { query: q });
      const p = await api.post('/papers', meta);
      setQ(''); onAdded(p); notify(`Added “${p.title.slice(0, 60)}”`);
    } catch (err) { notify(err.message); } finally { setBusy(''); }
  };
  const byPdf = async (files) => {
    let added = 0;
    for (const [i, f] of [...files].entries()) {
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') { notify(`${f.name} is not a PDF`); continue; }
      setBusy(`Reading ${f.name}${files.length > 1 ? ` (${i + 1} of ${files.length})` : ''}…`);
      try {
        const [a] = await readFile(f);
        const text = a.type === 'text' ? a.text : '';
        let meta = {};
        const doi = findDoi(text); const ax = findArxiv(text);
        if (doi || ax) { try { meta = await api.post('/papers/lookup', { query: doi || `arXiv:${ax}` }); } catch { /* keep going without */ } }
        if (!meta.title) meta.title = guessTitle(text) || f.name.replace(/\.pdf$/i, '');
        const p = await sendPdf('/papers/upload', f, { meta: JSON.stringify(meta), text, pages: String((text.match(/\[Page \d+\]/g) || []).length) });
        onAdded(p); added += 1;
      } catch (err) { notify(`${f.name}: ${err.message}`); }
    }
    setBusy('');
    if (added) notify(added === 1 ? 'Paper added. Check its details.' : `Added ${added} papers`);
  };
  const blank = async () => { try { onAdded(await api.post('/papers', { title: 'Untitled paper' }), true); } catch (err) { notify(err.message); } };
  return (
    <form className="pp-add" onSubmit={byId} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); byPdf(e.dataTransfer.files); }}>
      <Icon name="search" size={16} />
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Paste a DOI, a doi.org or arXiv link, or an arXiv id…" aria-label="DOI or arXiv" disabled={Boolean(busy)} />
      <button className="btn primary" type="submit" disabled={!q.trim() || Boolean(busy)}>Add</button>
      <span className="pp-or">or</span>
      <button className="btn" type="button" onClick={() => input.current?.click()} disabled={Boolean(busy)}><Icon name="upload" size={15} /> Upload PDFs</button>
      <button className="btn ghost" type="button" onClick={blank} disabled={Boolean(busy)} title="Type the details yourself">By hand</button>
      <input ref={input} type="file" hidden multiple accept="application/pdf,.pdf" onChange={(e) => { byPdf(e.target.files); e.target.value = ''; }} />
      {busy && <span className="pp-busy"><span className="att-spin small dark" /> {busy}</span>}
    </form>
  );
}

/* ---------- One paper ---------- */
function PaperDetail({ id, onChanged, onDeleted }) {
  const { courses, notify } = useData();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [p, setP] = useState(null);
  const [edit, setEdit] = useState(false);
  const [viewer, setViewer] = useState(null);
  const pdfInput = useRef(null);
  const timer = useRef(0);
  useEffect(() => { api.get(`/papers/${id}`).then(setP).catch((err) => { notify(err.message); navigate('/papers'); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const pg = Number(params.get('page')); if (p?.hasPdf && pg) { setViewer(pg); setParams({}, { replace: true }); } }, [p?.hasPdf]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>;

  const save = async (patch, quiet) => {
    setP((x) => ({ ...x, ...patch }));
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try { const n = await api.patch(`/papers/${id}`, patch); onChanged(n); if (!quiet) notify('Saved'); } catch (err) { notify(err.message); }
    }, quiet ? 700 : 0);
  };
  const authorsText = (p.authors || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).join('; ');
  const addPdf = async (f) => {
    if (!f) return;
    try {
      const [a] = await readFile(f);
      const text = a.type === 'text' ? a.text : '';
      const n = await sendPdf(`/papers/${id}/pdf`, f, { text, pages: String((text.match(/\[Page \d+\]/g) || []).length) });
      setP(n); onChanged(n); notify('PDF added');
    } catch (err) { notify(err.message); }
  };
  const remove = async () => {
    if (!window.confirm(`Remove “${p.title}” from your library? Its PDF, notes and highlights are deleted.`)) return;
    try { await api.del(`/papers/${id}`); onDeleted(id); navigate('/papers'); } catch (err) { notify(err.message); }
  };
  return (
    <div className="pp-detail">
      <Link to="/papers" className="fc-backlink"><Icon name="back" size={15} /> Library</Link>
      {edit ? (
        <form className="pp-edit" onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          const authors = String(f.get('authors') || '').split(';').map((s) => s.trim()).filter(Boolean).map((s) => { const parts = s.split(/\s+/); return { given: parts.slice(0, -1).join(' '), family: parts.at(-1) }; });
          save({ title: f.get('title'), authors, year: f.get('year'), venue: f.get('venue'), volume: f.get('volume'), issue: f.get('issue'), pages: f.get('pages'), doi: f.get('doi'), url: f.get('url'), type: f.get('type'), abstract: f.get('abstract') });
          setEdit(false);
        }}>
          <label className="fc-field">Title<input name="title" defaultValue={p.title} required maxLength={500} /></label>
          <label className="fc-field">Authors (First Last; First Last)<input name="authors" defaultValue={authorsText} /></label>
          <div className="fc-row three">
            <label className="fc-field">Year<input name="year" type="number" defaultValue={p.year || ''} /></label>
            <label className="fc-field">Kind<select name="type" defaultValue={p.type}>{['article', 'conference', 'preprint', 'book', 'chapter', 'thesis', 'other'].map((x) => <option key={x}>{x}</option>)}</select></label>
            <label className="fc-field">DOI<input name="doi" defaultValue={p.doi} /></label>
          </div>
          <label className="fc-field">Journal or conference<input name="venue" defaultValue={p.venue} /></label>
          <div className="fc-row three">
            <label className="fc-field">Volume<input name="volume" defaultValue={p.volume} /></label>
            <label className="fc-field">Issue<input name="issue" defaultValue={p.issue} /></label>
            <label className="fc-field">Pages<input name="pages" defaultValue={p.pages} placeholder="12–24" /></label>
          </div>
          <label className="fc-field">Link<input name="url" defaultValue={p.url} /></label>
          <label className="fc-field">Abstract<textarea name="abstract" defaultValue={p.abstract} rows={4} className="fc-paste" /></label>
          <div className="report-actions"><span style={{ flex: 1 }} /><button type="button" className="btn ghost" onClick={() => setEdit(false)}>Cancel</button><button className="btn primary" type="submit">Save</button></div>
        </form>
      ) : (
        <section className="pp-head">
          <span className="pp-type">{p.type}{p.year ? ` · ${p.year}` : ''}</span>
          <h2 data-no-translate>{p.title}</h2>
          <p className="pp-authors" data-no-translate>{authorsText || 'No authors yet'}</p>
          <p className="muted small" data-no-translate>{[p.venue, p.volume && `vol. ${p.volume}`, p.issue && `no. ${p.issue}`, p.pages && `pp. ${p.pages}`].filter(Boolean).join(', ')}{p.doi && <> · <a href={`https://doi.org/${p.doi}`} target="_blank" rel="noreferrer">doi:{p.doi}</a></>}{!p.doi && p.url && <> · <a href={p.url} target="_blank" rel="noreferrer">link</a></>}</p>
          <div className="pp-actions">
            {p.hasPdf ? <button className="btn primary" type="button" onClick={() => setViewer(1)}><Icon name="file" size={15} /> Read & highlight PDF</button>
              : <button className="btn primary" type="button" onClick={() => pdfInput.current?.click()}><Icon name="upload" size={15} /> Add the PDF</button>}
            <button className="btn" type="button" onClick={() => setEdit(true)}><Icon name="pencil" size={14} /> Edit details</button>
            <label className="pp-read"><input type="checkbox" checked={p.read} onChange={(e) => save({ read: e.target.checked })} /> Read</label>
            <select value={p.course || ''} onChange={(e) => save({ course: e.target.value || null })} aria-label="Course">
              <option value="">No course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
            </select>
            <span style={{ flex: 1 }} />
            <button className="icon-btn" type="button" onClick={remove} aria-label="Remove paper" title="Remove"><Icon name="trash" size={15} /></button>
            <input ref={pdfInput} type="file" hidden accept="application/pdf,.pdf" onChange={(e) => { addPdf(e.target.files[0]); e.target.value = ''; }} />
          </div>
        </section>
      )}
      <div className="pp-grid">
        <div>
          <Cite papers={[p]} />
          {p.abstract && <section className="pp-abstract"><h4>Abstract</h4><p data-no-translate>{p.abstract}</p></section>}
        </div>
        <section className="pp-notes">
          <h4>My notes</h4>
          <textarea value={p.notes} onChange={(e) => save({ notes: e.target.value }, true)} placeholder="Method, dataset, results, limitations, how it relates to your work…" rows={10} maxLength={10000} />
          <h4>Tags</h4>
          <input defaultValue={(p.tags || []).join(', ')} key={(p.tags || []).join(',')} placeholder="e.g. xai, vit, grad-cam" onBlur={(e) => save({ tags: e.target.value.split(',').map((x) => x.trim()).filter(Boolean) })} />
        </section>
      </div>
      {viewer && <PdfViewer path={`/papers/${id}/pdf`} title={p.title} target="paper" refId={id} startPage={viewer} backLink={(n) => `/papers/${id}?page=${n}`} onClose={() => setViewer(null)} />}
    </div>
  );
}

/* ---------- Ask the AI ---------- */
function Ask({ papers, selected }) {
  const { notify } = useData();
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState(null);
  const ask = async (e) => {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    try { setA({ q, ...(await api.post('/papers/ask', { question: q, ids: selected.length ? selected : undefined })) }); } catch (err) { notify(err.message); } finally { setBusy(false); }
  };
  const withPdf = papers.filter((p) => p.hasPdf && (!selected.length || selected.includes(p.id))).length;
  return (
    <section className="panel pp-ask">
      <form onSubmit={ask}>
        <Icon name="spark" size={17} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={selected.length ? `Ask about the ${selected.length} selected papers…` : 'Ask across your papers: “Which papers evaluate Grad-CAM++ with deletion/insertion?”'} maxLength={2000} />
        <button className="btn primary" type="submit" disabled={busy || !q.trim()}>{busy ? 'Reading…' : 'Ask'}</button>
      </form>
      <p className="muted small">{selected.length ? `${selected.length} selected` : `All ${papers.length} papers`} · {withPdf} with a PDF (the others use their abstract). Answers cite the paper and page.</p>
      {a && (
        <div className="pp-answer">
          <p className="pp-q">{a.q}</p>
          <div className="md" dangerouslySetInnerHTML={{ __html: markdown(a.answer) }} />
          <div className="pp-sources">{a.sources.map((s) => <Link key={s.id} to={`/papers/${s.id}`}><b>[{s.n}]</b> <span data-no-translate>{s.title}</span></Link>)}</div>
        </div>
      )}
    </section>
  );
}

/* ---------- The page ---------- */
export default function Papers() {
  const { id } = useParams();
  const { courses, notify } = useData();
  const navigate = useNavigate();
  const [papers, setPapers] = useState(null);
  const [q, setQ] = useState('');
  const [tag, setTag] = useState('');
  const [sel, setSel] = useState([]);
  const load = useCallback(() => api.get('/papers').then(setPapers).catch((err) => { notify(err.message); setPapers([]); }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const tags = useMemo(() => [...new Set((papers || []).flatMap((p) => p.tags || []))].sort(), [papers]);
  const shown = (papers || []).filter((p) => (!tag || p.tags?.includes(tag)) && (!q || `${p.title} ${(p.authors || []).map((a) => a.family).join(' ')} ${p.venue} ${p.year} ${(p.tags || []).join(' ')}`.toLowerCase().includes(q.toLowerCase())));
  const onAdded = (p, open) => { setPapers((l) => [p, ...(l || []).filter((x) => x.id !== p.id)]); if (open) navigate(`/papers/${p.id}`); };

  if (id) return <PaperDetail id={id} key={id} onChanged={(p) => setPapers((l) => (l || []).map((x) => (x.id === p.id ? p : x)))} onDeleted={(pid) => setPapers((l) => (l || []).filter((x) => x.id !== pid))} />;
  const chosen = (papers || []).filter((p) => sel.includes(p.id));
  return (
    <div className="fc-page">
      <AddBar onAdded={onAdded} />
      {papers?.length > 0 && <Ask papers={papers} selected={sel} />}
      {papers?.length > 0 && (
        <div className="pp-filter">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${papers.length} papers`} aria-label="Search papers" />
          {tags.length > 0 && <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag"><option value="">All tags</option>{tags.map((x) => <option key={x}>{x}</option>)}</select>}
          {sel.length > 0 && <span className="pp-selbar"><b>{sel.length} selected</b><button type="button" className="btn ghost sm" onClick={() => setSel([])}>Clear</button></span>}
        </div>
      )}
      {sel.length > 0 && <Cite papers={chosen} compact />}
      {!papers ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div> : papers.length ? (
        <div className="ex-list pp-list">
          {shown.map((p) => {
            const c = courses.find((x) => x.id === p.course);
            return (
              <div key={p.id} className={`ex-row pp-row ${sel.includes(p.id) ? 'sel' : ''}`}>
                <input type="checkbox" checked={sel.includes(p.id)} onChange={(e) => setSel((s) => (e.target.checked ? [...s, p.id] : s.filter((x) => x !== p.id)))} aria-label="Select" />
                <Link to={`/papers/${p.id}`} className="ex-row-main pp-row-main">
                  <b data-no-translate>{p.title}</b>
                  <span className="muted small" data-no-translate>{authorsShort(p.authors)}{p.year ? ` · ${p.year}` : ''}{p.venue ? ` · ${p.venue}` : ''}</span>
                  {(p.tags?.length > 0 || c) && <span className="pp-tags">{c && <span className="pp-tag course" style={{ '--c': c.color }}>{c.code}</span>}{(p.tags || []).map((t) => <span key={t} className="pp-tag">{t}</span>)}</span>}
                </Link>
                {p.read && <span className="pp-badge read">Read</span>}
                {p.hasPdf ? <span className="pp-badge">PDF</span> : <span className="pp-badge none">no PDF</span>}
              </div>
            );
          })}
          {!shown.length && <p className="muted" style={{ padding: 16 }}>No paper matches.</p>}
        </div>
      ) : (
        <div className="fc-empty"><p><b>Your library is empty.</b> Paste a DOI or arXiv link above, or drop PDFs on it. You get citations in APA, IEEE, MLA and BibTeX, and can ask the AI across all your papers.</p></div>
      )}
      {papers?.length > 1 && !sel.length && <p className="muted small">Tick papers to copy their citations together, export a .bib file, or ask the AI about just those.</p>}
    </div>
  );
}

