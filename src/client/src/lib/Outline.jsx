/**
 * The "On this page" outline, drawn like Notion's: a column of short lines at the right edge of the screen,
 * one per heading (longer = bigger heading, dark = the part being read). Hover it (or tab to it) and a card
 * opens with the headings; click one to jump there. Used by notes (lib/NoteOutline.jsx, which adds a one-line
 * summary under each heading) and by every other page (lib/PageOutline.jsx).
 *
 *   items: [{ id, level (1-3), label, sub? }]    getEl(id) → the element to scroll to
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Which item is being read: the last heading above a line near the top of the screen */
export function useActive(items, getEl) {
  const [active, setActive] = useState(null);
  const picked = useRef({ id: null, until: 0 });   // the item just clicked stays lit while the page scrolls there
  useEffect(() => {
    let raf = 0;
    const update = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (picked.current.until > Date.now()) { setActive(picked.current.id); return; }
        const first = items[0] && getEl(items[0].id);
        // the box the page scrolls in (the window, or a pane like the notes one)
        let box = first?.parentElement;
        while (box && box !== document.body && !(box.scrollHeight > box.clientHeight + 10 && /(auto|scroll)/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
        const sc = !box || box === document.body ? document.scrollingElement : box;
        const atEnd = sc.scrollTop > 0 && sc.scrollHeight - sc.scrollTop - sc.clientHeight < 6;
        let cur = null;
        for (const it of items) {
          const el = getEl(it.id);
          if (!el) continue;
          const top = el.getBoundingClientRect().top;
          // at the very end of the page the last heading on screen counts (it can't reach the top)
          if (top < 170 || (atEnd && top < window.innerHeight - 80)) cur = it.id; else break;
        }
        setActive(cur || items[0]?.id || null);
      });
    };
    update();
    document.addEventListener('scroll', update, true);
    window.addEventListener('resize', update);
    return () => { cancelAnimationFrame(raf); document.removeEventListener('scroll', update, true); window.removeEventListener('resize', update); };
  }, [items, getEl]);
  const pick = (id) => { picked.current = { id, until: Date.now() + 1200 }; setActive(id); };
  return [active, pick];
}

export function OutlineRail({ items, active, onPick, label = 'On this page' }) {
  const [open, setOpen] = useState(false);
  const [peek, setPeek] = useState(null);          // the item under the mouse shows its summary
  const shut = useRef(0);
  const listRef = useRef(null);
  const minLevel = useMemo(() => Math.min(3, ...items.map((i) => i.level)), [items]);
  const lv = (i) => Math.min(3, i.level - minLevel + 1);

  // keep the item being read in view inside the card
  useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const show = () => { clearTimeout(shut.current); setOpen(true); };
  const hide = () => { clearTimeout(shut.current); shut.current = setTimeout(() => { setOpen(false); setPeek(null); }, 180); };
  useEffect(() => () => clearTimeout(shut.current), []);

  return createPortal(
    <nav className={`toc ${open ? 'open' : ''}`} aria-label={label}
      onMouseEnter={show} onMouseLeave={hide}
      onFocus={show} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) hide(); }}
      onKeyDown={(e) => { if (e.key === 'Escape') { setOpen(false); e.currentTarget.querySelector('.toc-lines')?.focus(); } }}>
      <button type="button" className="toc-lines" aria-label={`${label}: show the headings`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {items.map((it) => <i key={it.id} className={`lv${lv(it)} ${active === it.id ? 'on' : ''}`} />)}
      </button>
      {open && (
        <div className="toc-card" role="dialog" aria-label={label}>
          <ol ref={listRef}>
            {items.map((it) => (
              <li key={it.id} className={`lv${lv(it)} ${active === it.id ? 'on' : ''}`}>
                <button type="button" onMouseEnter={() => setPeek(it.id)} onFocus={() => setPeek(it.id)}
                  onClick={() => { onPick(it); setOpen(false); }} aria-current={active === it.id ? 'location' : undefined} title={it.sub ? undefined : it.label}>
                  <span className="toc-label" data-no-translate>{it.label}</span>
                  {it.sub && peek === it.id && <span className="toc-sub" data-no-translate>{it.sub}</span>}
                </button>
              </li>
            ))}
          </ol>
        </div>
      )}
    </nav>,
    document.body,
  );
}

/** Scroll to a heading and flash it briefly */
export function jumpTo(el) {
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  el.classList.remove('outline-flash'); void el.offsetWidth; el.classList.add('outline-flash');
  setTimeout(() => el.classList.remove('outline-flash'), 1600);
}
