/**
 * A PDF reader with highlights, for material files and papers.
 * Select text → pick a color (and add a note). Highlights are listed by page on the side, and
 * "Send to a page" makes a Notes page with every quote, each linked back to its page in the PDF.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { api } from './api.js';
import { useData } from './store.jsx';
import { Icon } from '../icons.jsx';
import 'pdfjs-dist/web/pdf_viewer.css';

const COLORS = ['yellow', 'green', 'blue', 'pink'];
const token = () => localStorage.getItem('study-assistant-token');

async function loadPdf(path) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${token()}` } });
  if (!res.ok) { const e = await res.json().catch(() => ({})); throw new Error(e.error || 'The PDF could not be opened'); }
  const data = new Uint8Array(await res.arrayBuffer());
  return { pdfjs, doc: await pdfjs.getDocument({ data }).promise };
}

/** Marks the text-layer pieces that hold a quote (a notebook citation), and scrolls to them */
const squash = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
function markQuote(layer, quote) {
  const spans = [...layer.querySelectorAll('span')].filter((s) => !s.children.length && s.textContent.trim());
  let all = ''; const owner = [];
  spans.forEach((s, i) => { const t = squash(s.textContent); all += t; for (let k = 0; k < t.length; k += 1) owner.push(i); });
  const q = squash(quote);
  if (!q || !all) return null;
  // find where the quote starts (try its first 60, then 30 letters, then a later piece of it)
  let at = -1; let len = q.length;
  for (const [from, size] of [[0, 60], [0, 30], [Math.floor(q.length / 2), 30]]) {
    const piece = q.slice(from, from + size);
    if (piece.length < 12) continue;
    const i = all.indexOf(piece);
    if (i >= 0) { at = Math.max(0, i - from); len = q.length; break; }
  }
  if (at < 0) return null;
  const hit = new Set(owner.slice(at, Math.min(owner.length, at + len)));
  let first = null;
  for (const i of hit) { spans[i].classList.add('pdf-flash'); first ??= spans[i]; }
  return first;
}

/** One page: canvas, selectable text and highlights. Drawn when it comes near the screen. */
function Page({ pdf, n, scale, width, highlights, onSelect, onPick, focus, flash }) {
  const box = useRef(null); const canvas = useRef(null); const text = useRef(null);
  const [size, setSize] = useState(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    let stop = false;
    pdf.doc.getPage(n).then((p) => { if (!stop) { const v = p.getViewport({ scale }); setSize({ w: v.width, h: v.height }); } });
    return () => { stop = true; };
  }, [pdf, n, scale]);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '600px 0px' });
    if (box.current) io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!visible || !size) return undefined;
    let task; let layer; let stop = false;
    (async () => {
      const page = await pdf.doc.getPage(n);
      if (stop) return;
      const ratio = window.devicePixelRatio || 1;
      const v = page.getViewport({ scale });
      const c = canvas.current;
      c.width = Math.floor(v.width * ratio); c.height = Math.floor(v.height * ratio);
      c.style.width = `${v.width}px`; c.style.height = `${v.height}px`;
      task = page.render({ canvasContext: c.getContext('2d'), viewport: v, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined });
      await task.promise.catch(() => {});
      if (stop) return;
      text.current.innerHTML = '';
      text.current.style.setProperty('--scale-factor', String(scale));
      text.current.style.setProperty('--total-scale-factor', String(scale));
      layer = new pdf.pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container: text.current, viewport: v });
      await layer.render().catch(() => {});
      if (!stop && flash) {
        const first = markQuote(text.current, flash);
        if (first) setTimeout(() => first.scrollIntoView({ block: 'center', behavior: 'smooth' }), 80);
      }
    })();
    return () => { stop = true; task?.cancel?.(); layer?.cancel?.(); };
  }, [visible, size, pdf, n, scale, flash]);

  const up = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !text.current?.contains(sel.anchorNode)) return;
    const str = sel.toString().replace(/\s+/g, ' ').trim();
    if (!str) return;
    const pr = text.current.getBoundingClientRect();
    const raw = [...sel.getRangeAt(0).getClientRects()].filter((r) => r.width > 1 && r.height > 1)
      .map((r) => [(r.left - pr.left) / pr.width, (r.top - pr.top) / pr.height, r.width / pr.width, r.height / pr.height])
      .filter((r) => r[0] < 1 && r[1] < 1 && r[0] + r[2] > 0 && r[1] + r[3] > 0);
    // join pieces on the same line
    const rects = [];
    for (const r of raw.sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
      const last = rects.at(-1);
      if (last && Math.abs(last[1] - r[1]) < 0.004 && r[0] <= last[0] + last[2] + 0.01) { const right = Math.max(last[0] + last[2], r[0] + r[2]); last[2] = right - last[0]; last[3] = Math.max(last[3], r[3]); } else rects.push([...r]);
    }
    if (!rects.length) return;
    const last = sel.getRangeAt(0).getBoundingClientRect();
    onSelect({ page: n, rects, text: str, x: last.right, y: last.bottom });
  };

  return (
    <div ref={box} className="pdf-page" data-page={n} style={{ width: size?.w || width, height: size?.h || width * 1.3 }} onMouseUp={up} onTouchEnd={() => setTimeout(up, 50)}>
      <canvas ref={canvas} />
      <div className="pdf-marks">
        {highlights.map((h) => h.rects.map((r, i) => (
          <i key={`${h.id}-${i}`} className={`pdf-mark ${h.color} ${focus === h.id ? 'focus' : ''}`} style={{ left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%` }}
            onClick={() => onPick(h)} title={h.note || h.text} />
        )))}
      </div>
      <div ref={text} className="textLayer" />
      <span className="pdf-num">{n}</span>
    </div>
  );
}

/**
 * flash: { page, text } marks a passage (from a notebook citation) on that page and shows it.
 */
export default function PdfViewer({ path, title, target, refId, backLink, startPage = 1, flash, onClose }) {
  const { notify } = useData();
  const navigate = useNavigate();
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState('');
  const [scale, setScale] = useState(1.25);
  const [list, setList] = useState([]);
  const [pop, setPop] = useState(null);      // a selection waiting for a color
  const [focus, setFocus] = useState(null);
  const [side, setSide] = useState(window.innerWidth > 900 && !flash);
  const [page, setPage] = useState(startPage);
  const scroller = useRef(null);

  useEffect(() => {
    let stop = false;
    loadPdf(path).then((x) => { if (!stop) setPdf(x); }).catch((err) => setError(err.message));
    api.get(`/highlights?target=${target}&ref=${refId}`).then(setList).catch(() => {});
    return () => { stop = true; };
  }, [path, target, refId]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') { if (pop) setPop(null); else onClose(); } };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [pop, onClose]);

  const goTo = useCallback((n, behavior = 'smooth') => {
    const el = scroller.current?.querySelector(`[data-page="${n}"]`);
    if (el) scroller.current.scrollTo({ top: el.offsetTop - 12, behavior });
  }, []);
  useEffect(() => { if (pdf && startPage > 1) setTimeout(() => goTo(startPage, 'auto'), 300); }, [pdf]); // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const el = scroller.current; if (!el) return;
    const pages = [...el.querySelectorAll('.pdf-page')];
    const mid = el.scrollTop + el.clientHeight / 3;
    const cur = pages.find((p) => p.offsetTop + p.offsetHeight > mid);
    if (cur) setPage(Number(cur.dataset.page));
    if (pop) setPop(null);
  };

  const add = async (color, withNote) => {
    const s = pop; setPop(null);
    window.getSelection()?.removeAllRanges();
    try {
      const h = await api.post('/highlights', { target, ref: refId, page: s.page, rects: s.rects, text: s.text, color, note: '' });
      setList((l) => [...l, h].sort((a, b) => a.page - b.page));
      if (withNote) { setSide(true); setFocus(h.id); }
    } catch (err) { notify(err.message); }
  };
  const patch = async (h, p) => { setList((l) => l.map((x) => (x.id === h.id ? { ...x, ...p } : x))); try { await api.patch(`/highlights/${h.id}`, p); } catch (err) { notify(err.message); } };
  const remove = async (h) => { setList((l) => l.filter((x) => x.id !== h.id)); try { await api.del(`/highlights/${h.id}`); } catch (err) { notify(err.message); } };

  const toPage = async () => {
    if (!list.length) { notify('Highlight something first'); return; }
    const text = (s) => [{ type: 'text', text: s, styles: {} }];
    const blocks = [{ type: 'paragraph', content: [...text('Highlights from '), { type: 'link', href: backLink(1), content: text(title) }] }];
    let last = 0;
    for (const h of list) {
      if (h.page !== last) { blocks.push({ type: 'heading', props: { level: 3 }, content: text(`Page ${h.page}`) }); last = h.page; }
      blocks.push({ type: 'quote', content: text(h.text) });
      blocks.push({ type: 'paragraph', content: [...(h.note ? [{ type: 'text', text: `${h.note} `, styles: { italic: true } }] : []), { type: 'link', href: backLink(h.page), content: text(`p. ${h.page} ↗`) }] });
    }
    try {
      const n = await api.post('/notes', { title: `Highlights: ${title}`.slice(0, 200), icon: '🖍️', content: blocks });
      notify('Made a page with your highlights');
      onClose(); navigate(`/notes/${n.id || n._id}`);
    } catch (err) { notify(err.message); }
  };

  const byPage = useMemo(() => { const m = new Map(); for (const h of list) { if (!m.has(h.page)) m.set(h.page, []); m.get(h.page).push(h); } return m; }, [list]);
  const pages = pdf ? [...Array(pdf.doc.numPages).keys()].map((i) => i + 1) : [];

  return createPortal(
    <div className="pdf-viewer" role="dialog" aria-modal="true" aria-label={title}>
      <header className="pdf-bar">
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        <b className="ellipsis" data-no-translate>{title}</b>
        {pdf && <span className="pdf-pageinfo">Page <input type="number" min={1} max={pdf.doc.numPages} value={page} onChange={(e) => { const n = Math.min(pdf.doc.numPages, Math.max(1, Number(e.target.value) || 1)); setPage(n); goTo(n); }} aria-label="Page" /> of {pdf.doc.numPages}</span>}
        <span className="pdf-zoom">
          <button type="button" className="icon-btn" onClick={() => setScale((s) => Math.max(0.6, Math.round((s - 0.15) * 100) / 100))} aria-label="Zoom out">−</button>
          <span>{Math.round(scale * 80)}%</span>
          <button type="button" className="icon-btn" onClick={() => setScale((s) => Math.min(3, Math.round((s + 0.15) * 100) / 100))} aria-label="Zoom in">+</button>
        </span>
        <button type="button" className={`btn sm ${side ? 'primary' : ''}`} onClick={() => setSide((v) => !v)}><Icon name="pencil" size={14} /> Highlights {list.length ? `(${list.length})` : ''}</button>
      </header>
      <div className="pdf-body">
        <div className="pdf-scroll" ref={scroller} onScroll={onScroll}>
          {error ? <p className="pdf-error">{error}</p> : !pdf ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>
            : pages.map((n) => <Page key={`${n}-${scale}`} pdf={pdf} n={n} scale={scale} width={600 * scale} highlights={byPage.get(n) || []} focus={focus} flash={flash?.page === n ? flash.text : null}
              onSelect={setPop} onPick={(h) => { setSide(true); setFocus(h.id); }} />)}
          {pdf && !list.length && !flash && <p className="pdf-tip">Tip: select text to highlight it.</p>}
          {pdf && flash && <p className="pdf-tip">The cited passage on page {flash.page} is marked in orange.</p>}
        </div>
        {side && (
          <aside className="pdf-side">
            <div className="pdf-side-head">
              <b>Highlights</b>
              <button type="button" className="btn primary sm" onClick={toPage} disabled={!list.length}><Icon name="note" size={14} /> Send to a page</button>
            </div>
            {!list.length && <p className="muted small">Select text in the PDF, then pick a color. Your highlights and notes show here.</p>}
            {[...byPage.entries()].map(([p, hs]) => (
              <div key={p} className="pdf-side-page">
                <button type="button" className="pdf-side-pnum" onClick={() => goTo(p)}>Page {p}</button>
                {hs.map((h) => (
                  <div key={h.id} className={`pdf-hl ${h.color} ${focus === h.id ? 'focus' : ''}`} onClick={() => { setFocus(h.id); goTo(h.page); }} role="presentation">
                    <q data-no-translate>{h.text}</q>
                    <textarea value={h.note} placeholder="Add a note…" rows={focus === h.id ? 2 : 1} maxLength={2000} onChange={(e) => setList((l) => l.map((x) => (x.id === h.id ? { ...x, note: e.target.value } : x)))} onBlur={(e) => patch(h, { note: e.target.value })} autoFocus={focus === h.id && !h.note} />
                    <div className="pdf-hl-tools">
                      {COLORS.map((c) => <button key={c} type="button" className={`pdf-dot ${c} ${h.color === c ? 'on' : ''}`} onClick={(e) => { e.stopPropagation(); patch(h, { color: c }); }} aria-label={c} />)}
                      <span style={{ flex: 1 }} />
                      <button type="button" className="icon-btn" onClick={(e) => { e.stopPropagation(); remove(h); }} aria-label="Delete highlight"><Icon name="trash" size={13} /></button>
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </aside>
        )}
      </div>
      {pop && (
        <div className="pdf-pop" style={{ left: Math.min(window.innerWidth - 230, Math.max(8, pop.x - 100)), top: Math.min(window.innerHeight - 60, pop.y + 8) }} onMouseDown={(e) => e.preventDefault()}>
          {COLORS.map((c) => <button key={c} type="button" className={`pdf-dot ${c}`} onClick={() => add(c)} aria-label={`Highlight ${c}`} />)}
          <button type="button" className="btn sm ghost" onClick={() => add('yellow', true)}><Icon name="comment" size={14} /> Note</button>
          <button type="button" className="icon-btn" onClick={() => { navigator.clipboard?.writeText(pop.text); setPop(null); notify('Copied'); }} aria-label="Copy"><Icon name="copy" size={14} /></button>
        </div>
      )}
    </div>, document.body);
}
