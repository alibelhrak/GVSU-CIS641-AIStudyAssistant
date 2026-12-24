/**
 * The outline beside a note page: every heading (levels 1–3) with a one-line AI summary of its section
 * (server routes/noteOutline.js), so long pages are easy to move around in.
 *   click → jump to that section; the section being read is highlighted while scrolling.
 * When there's room on the right it stays open; otherwise it shrinks to a slim rail of lines that opens
 * on hover. The student can also hide it (remembered on this device).
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api.js';
import { Icon } from '../icons.jsx';

const PREF = 'sa-outline';            // 'auto' | 'rail' | 'off'
const textOf = (node) => {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  if (node.type === 'text') return node.text || '';
  if (node.type === 'link') return textOf(node.content);
  if (node.type === 'tableContent') return (node.rows || []).map((r) => (r.cells || []).map((c) => textOf(c.content ?? c)).join(' | ')).join('\n');
  return textOf(node.content) + (node.children?.length ? ` ${textOf(node.children)}` : '');
};
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i += 1) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) + s.length.toString(36); };

/** Headings and the text under each (until the next heading) */
function sectionsOf(doc) {
  const out = [];
  let cur = null;
  const walk = (blocks) => {
    for (const b of blocks) {
      if (b.type === 'heading' && (b.props?.level || 1) <= 3) {
        const heading = textOf(b.content).trim();
        if (heading) { cur = { id: b.id, level: b.props?.level || 1, heading, text: '' }; out.push(cur); continue; }
      }
      if (cur) {
        const t = b.type === 'image' || b.type === 'video' || b.type === 'file' ? `[${b.type}${b.props?.caption ? `: ${b.props.caption}` : ''}]` : textOf(b.content);
        if (t && cur.text.length < 2500) cur.text += `${t}\n`;
      }
      if (b.children?.length && b.type !== 'heading') walk(b.children);
    }
  };
  walk(doc || []);
  return out.map((s) => ({ ...s, key: hash(`${s.heading}\n${s.text}`) }));
}

export default function NoteOutline({ editor, noteId, wrap, canSummarize = true }) {
  const [pref, setPref] = useState(() => localStorage.getItem(PREF) || 'auto');
  const [sections, setSections] = useState(() => sectionsOf(editor.document));
  const [sums, setSums] = useState({});
  const [active, setActive] = useState(null);
  const [room, setRoom] = useState(false);       // enough space on the right for the open panel
  const [hover, setHover] = useState(false);
  const asked = useRef(new Set());
  const timer = useRef(null);
  const picked = useRef({ id: null, until: 0 });   // the section just clicked stays highlighted while the page scrolls there

  // follow the page as it changes (cheap: the outline only reads the document)
  useEffect(() => {
    setSections(sectionsOf(editor.document));
    let t = null;
    const off = editor.onChange(() => { clearTimeout(t); t = setTimeout(() => setSections(sectionsOf(editor.document)), 500); });
    return () => { clearTimeout(t); if (typeof off === 'function') off(); };
  }, [editor]);
  useEffect(() => { setSums({}); asked.current = new Set(); }, [noteId]);

  // ask for summaries of sections not summarized yet (a while after typing stops)
  useEffect(() => {
    if (!canSummarize || sections.length < 2) return;
    const want = sections.filter((s) => !(s.key in sums) && !asked.current.has(s.key));
    if (!want.length) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      want.forEach((s) => asked.current.add(s.key));
      try {
        const r = await api.post(`/note-outline/${noteId}`, { sections: sections.map(({ key, heading, text }) => ({ key, heading, text })) }, { slow: true });
        setSums((m) => ({ ...m, ...r.summaries }));
      } catch { /* the headings still work without summaries */ }
    }, Object.keys(sums).length ? 3000 : 600);
    return () => clearTimeout(timer.current);
  }, [sections, noteId, canSummarize]); // eslint-disable-line react-hooks/exhaustive-deps

  // is there room on the right of the page for the open panel?
  useEffect(() => {
    const check = () => {
      const text = wrap.current?.querySelector('.bn-editor > .bn-block-group') || wrap.current?.querySelector('.bn-editor');
      if (!text) return;
      const right = text.getBoundingClientRect().right;   // where the page's text ends
      setRoom(window.innerWidth - right >= 262);
    };
    check();
    const ro = new ResizeObserver(check);
    if (wrap.current) ro.observe(wrap.current);
    window.addEventListener('resize', check);
    return () => { ro.disconnect(); window.removeEventListener('resize', check); };
  }, [wrap]);

  // which section is being read
  useEffect(() => {
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (picked.current.until > Date.now()) { setActive(picked.current.id); return; }
        // the box the page scrolls in (the notes pane, not the window)
        let box = wrap.current?.parentElement;
        while (box && !(box.scrollHeight > box.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
        const atEnd = Boolean(box) && box.scrollTop > 0 && box.scrollHeight - box.scrollTop - box.clientHeight < 6;
        let cur = null;
        for (const s of sections) {
          const el = document.querySelector(`.bn-block-outer[data-id="${s.id}"]`);
          if (!el) continue;
          const top = el.getBoundingClientRect().top;
          // at the very end of the page, the last heading on screen counts (it can't reach the top)
          if (top < 190 || (atEnd && top < window.innerHeight - 80)) cur = s.id; else break;
        }
        setActive(cur || sections[0]?.id || null);
      });
    };
    onScroll();
    document.addEventListener('scroll', onScroll, true);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('scroll', onScroll, true); };
  }, [sections, wrap]);

  const go = (s) => {
    const el = document.querySelector(`.bn-block-outer[data-id="${s.id}"]`);
    if (!el) return;
    picked.current = { id: s.id, until: Date.now() + 1200 };
    setActive(s.id);
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el.classList.remove('outline-flash'); void el.offsetWidth; el.classList.add('outline-flash');
    setTimeout(() => el.classList.remove('outline-flash'), 1600);
    try { editor.setTextCursorPosition(s.id, 'end'); } catch { /* read-only page */ }
  };
  const save = (v) => { setPref(v); try { localStorage.setItem(PREF, v); } catch { /* private mode */ } };

  const minDepth = useMemo(() => Math.min(...sections.map((s) => s.level), 3), [sections]);
  if (sections.length < 2) return null;
  // drawn on the page body: inside the notes pane, "fixed" would scroll along with the page
  if (pref === 'off') {
    return createPortal(<button type="button" className="outline-show" onClick={() => save('auto')} title="Show the outline of this page" aria-label="Show outline"><Icon name="list" size={16} /></button>, document.body);
  }
  const open = (pref === 'auto' && room) || hover;

  return createPortal(
    <nav className={`note-outline ${open ? 'open' : 'rail'} ${hover && !(pref === 'auto' && room) ? 'floating' : ''}`} aria-label="Page outline"
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)} onFocus={() => setHover(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setHover(false); }}>
      {open ? (
        <>
          <div className="outline-head">
            <span>On this page</span>
            <button type="button" className="icon-btn" onClick={() => save(pref === 'rail' ? 'auto' : 'rail')} title={pref === 'rail' ? 'Keep it open when there is room' : 'Shrink to a slim rail'} aria-label="Shrink or keep open"><Icon name={pref === 'rail' ? 'expand' : 'collapse'} size={14} /></button>
            <button type="button" className="icon-btn" onClick={() => { save('off'); setHover(false); }} title="Hide the outline" aria-label="Hide outline"><Icon name="close" size={14} /></button>
          </div>
          <ol className="outline-list">
            {sections.map((s) => (
              <li key={s.id} className={`lv${s.level - minDepth + 1} ${active === s.id ? 'on' : ''}`}>
                <button type="button" onClick={() => go(s)} aria-current={active === s.id ? 'location' : undefined}>
                  <b data-no-translate>{s.heading}</b>
                  {sums[s.key] ? <span data-no-translate>{sums[s.key]}</span>
                    : canSummarize && s.text.trim().length >= 40 && !(s.key in sums) ? <span className="outline-wait" aria-hidden="true" /> : null}
                </button>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <ol className="outline-rail" aria-hidden="true">
          {sections.map((s) => <li key={s.id} className={`lv${s.level - minDepth + 1} ${active === s.id ? 'on' : ''}`}><i /></li>)}
        </ol>
      )}
    </nav>,
    document.body,
  );
}
