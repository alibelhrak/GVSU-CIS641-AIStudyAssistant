/**
 * The outline of a note page (drawn by lib/Outline.jsx, like Notion's): every heading (levels 1–3), and when
 * a heading is hovered in the card, a one-line AI summary of its section (server routes/noteOutline.js).
 * Summaries are asked for a few sections at a time, so a long page fills in bit by bit.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { OutlineRail, useActive, jumpTo } from './Outline.jsx';

const BATCH = 6;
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

export default function NoteOutline({ editor, noteId, canSummarize = true }) {
  const [sections, setSections] = useState(() => sectionsOf(editor.document));
  const [sums, setSums] = useState({});
  const asked = useRef(new Set());
  const timer = useRef(null);

  // follow the page as it changes (cheap: the outline only reads the document)
  useEffect(() => {
    setSections(sectionsOf(editor.document));
    let t = null;
    const off = editor.onChange(() => { clearTimeout(t); t = setTimeout(() => setSections(sectionsOf(editor.document)), 500); });
    return () => { clearTimeout(t); if (typeof off === 'function') off(); };
  }, [editor]);
  useEffect(() => { setSums({}); asked.current = new Set(); }, [noteId]);

  // summaries for sections not summarized yet, a few at a time (a while after typing stops)
  useEffect(() => {
    if (!canSummarize || sections.length < 2) return;
    const want = sections.filter((s) => !(s.key in sums) && !asked.current.has(s.key) && s.text.trim().length >= 40);
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      // the server forgets summaries of sections that are gone, so it always gets the full list of keys
      const keys = sections.map((s) => s.key);
      if (!want.length) { api.post(`/note-outline/${noteId}`, { sections: [], keys }).catch(() => {}); return; }
      want.forEach((s) => asked.current.add(s.key));
      for (let i = 0; i < want.length; i += BATCH) {
        try {
          const r = await api.post(`/note-outline/${noteId}`, { sections: want.slice(i, i + BATCH).map(({ key, heading, text }) => ({ key, heading, text })), keys }, { slow: true });
          setSums((m) => ({ ...m, ...r.summaries }));
        } catch (err) {
          want.slice(i).forEach((s) => asked.current.delete(s.key));   // try those again later
          if (err?.status === 429) break;
        }
      }
    }, Object.keys(sums).length ? 3000 : 600);
    return () => clearTimeout(timer.current);
  }, [sections, noteId, canSummarize]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useMemo(() => sections.map((s) => ({ id: s.id, level: s.level, label: s.heading, sub: sums[s.key] })), [sections, sums]);
  const getEl = useCallback((id) => document.querySelector(`.bn-block-outer[data-id="${id}"]`), []);
  const [active, pick] = useActive(items, getEl);

  if (sections.length < 2) return null;
  return (
    <OutlineRail items={items} active={active} onPick={(it) => {
      pick(it.id);
      jumpTo(getEl(it.id));
      try { editor.setTextCursorPosition(it.id, 'end'); } catch { /* read-only page */ }
    }} />
  );
}
