/**
 * "On this page" for every page of the app (Dashboard, Courses, Exams, Groups…), like the one in notes:
 * it reads the page's section titles (each panel's h2, or a heading marked .card-title or data-outline) and shows
 * them in the Notion-style outline (lib/Outline.jsx). Titles of list items (a course, a group, a suggestion) are h3
 * and are left out.
 * It only appears when the page is long enough to scroll and has at least 3 sections.
 * A heading can opt out with data-no-outline (on it or on a box around it); headings in dialogs are skipped.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { OutlineRail, useActive, jumpTo } from './Outline.jsx';

const SKIP = '[data-no-outline], [role="dialog"], dialog, .modal, .rem-card, .toc, .page-head';
const MIN = 3;

function headingsIn(root) {
  if (!root) return [];
  const out = [];
  for (const el of root.querySelectorAll('h2, .card-title, [data-outline]')) {
    if (el.closest(SKIP) || !el.offsetParent) continue;                 // hidden, or in a dialog
    const label = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!label || label.length > 90) continue;
    out.push({ el, label, level: Number(el.dataset.outline) || 1 });
  }
  return out;
}

export default function PageOutline({ path }) {
  const [found, setFound] = useState([]);

  useEffect(() => {
    let t = 0;
    const read = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const main = document.querySelector('main.page');
        const list = headingsIn(main);
        const scrolls = document.scrollingElement.scrollHeight > window.innerHeight + 160;
        const next = list.length >= MIN && scrolls ? list : [];
        // keep the same list (and so the same render) when nothing changed
        setFound((prev) => (prev.length === next.length && prev.every((p, i) => p.el === next[i].el && p.label === next[i].label) ? prev : next));
      }, 250);
    };
    read();
    // pages load their data after they open, and lists change: read the headings again when the page changes
    const main = document.querySelector('main.page');
    const mo = new MutationObserver(read);
    if (main) mo.observe(main, { childList: true, subtree: true, characterData: true });
    window.addEventListener('resize', read);
    return () => { clearTimeout(t); mo.disconnect(); window.removeEventListener('resize', read); };
  }, [path]);

  const items = useMemo(() => found.map((f, i) => ({ id: String(i), level: f.level, label: f.label })), [found]);
  const getEl = useCallback((id) => found[Number(id)]?.el || null, [found]);
  const [active, pick] = useActive(items, getEl);

  if (!items.length) return null;
  return <OutlineRail items={items} active={active} onPick={(it) => { pick(it.id); jumpTo(getEl(it.id)); }} />;
}
