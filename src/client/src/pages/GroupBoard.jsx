/**
 * A study group's project board: To do, Doing, Done. Drag a card to another column (or use its menu
 * on a phone), give it an owner and a due date. Good for course projects (who does which part).
 */
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { relDay, daysUntil } from '../lib/dates.js';
import { Icon } from '../icons.jsx';
import { Face } from './NoteShare.jsx';

const COLS = [
  { id: 'todo', label: 'To do', icon: 'note' },
  { id: 'doing', label: 'Doing', icon: 'play' },
  { id: 'done', label: 'Done', icon: 'tick' },
];

function CardEditor({ card, members, onSave, onCancel, onDelete }) {
  const [f, setF] = useState({ title: card.title || '', note: card.note || '', owner: card.owner || '', due: card.due || '', status: card.status || 'todo' });
  return (
    <form className="bd-edit" onSubmit={(e) => { e.preventDefault(); if (f.title.trim()) onSave(f); }} onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
      <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="What needs doing?" maxLength={200} autoFocus aria-label="Title" />
      <textarea value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Details (optional)" rows={2} maxLength={2000} aria-label="Details" />
      <div className="bd-edit-row">
        <select value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })} aria-label="Who">
          <option value="">No one yet</option>
          {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <input type="date" value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} aria-label="Due" />
      </div>
      <div className="bd-edit-row">
        {onDelete && <button type="button" className="icon-btn" onClick={onDelete} aria-label="Delete card" title="Delete"><Icon name="trash" size={14} /></button>}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn ghost sm" onClick={onCancel}>Cancel</button>
        <button type="submit" className="btn primary sm" disabled={!f.title.trim()}>Save</button>
      </div>
    </form>
  );
}

export default function GroupBoard({ g }) {
  const { notify } = useData();
  const [cards, setCards] = useState(null);
  const [adding, setAdding] = useState(null);   // column id
  const [editing, setEditing] = useState(null); // card id
  const [over, setOver] = useState(null);       // { col, before }
  const [dragging, setDragging] = useState(null);
  const load = useCallback(() => api.get(`/groups/${g.id}/board`).then(setCards).catch(() => setCards([])), [g.id]);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible' && !editing && !dragging) load(); }, 20000); return () => clearInterval(t); }, [load, editing, dragging]);
  const who = (id) => g.members.find((m) => m.id === id);
  const col = (id) => (cards || []).filter((c) => c.status === id).sort((a, b) => a.rank - b.rank);

  const add = async (status, f) => {
    try { const c = await api.post(`/groups/${g.id}/board`, { ...f, status, owner: f.owner || null, due: f.due || null }); setCards((l) => [...l, c]); setAdding(null); } catch (err) { notify(err.message); }
  };
  const update = async (c, patch) => {
    setCards((l) => l.map((x) => (x.id === c.id ? { ...x, ...patch } : x)));
    try { const n = await api.patch(`/groups/${g.id}/board/${c.id}`, patch); setCards((l) => l.map((x) => (x.id === c.id ? n : x))); } catch (err) { notify(err.message); load(); }
  };
  const remove = async (c) => {
    setCards((l) => l.filter((x) => x.id !== c.id)); setEditing(null);
    try { await api.del(`/groups/${g.id}/board/${c.id}`); } catch (err) { notify(err.message); load(); }
  };
  /** Drop a card into a column, before another card (or at the end) */
  const drop = (status, beforeId) => {
    const c = cards.find((x) => x.id === dragging);
    setOver(null); setDragging(null);
    if (!c) return;
    const list = col(status).filter((x) => x.id !== c.id);
    const at = beforeId ? list.findIndex((x) => x.id === beforeId) : list.length;
    const prev = list[at - 1]?.rank; const next = list[at]?.rank;
    const rank = prev === undefined && next === undefined ? 1 : prev === undefined ? next - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
    if (c.status === status && c.rank === rank) return;
    update(c, { status, rank });
  };

  const done = col('done').length; const total = cards?.length || 0;
  return (
    <section className="panel bd-panel">
      <div className="card-title-row">
        <h3 className="card-title"><Icon name="database" size={17} /> Project board</h3>
        {total > 0 && <span className="bd-progress"><i style={{ width: `${(done / total) * 100}%` }} /><span>{done} of {total} done</span></span>}
      </div>
      {!cards ? null : (
        <div className="bd-cols">
          {COLS.map((cl) => (
            <div key={cl.id} className={`bd-col ${cl.id} ${over?.col === cl.id ? 'over' : ''}`}
              onDragOver={(e) => { if (dragging) { e.preventDefault(); if (over?.col !== cl.id || over.before) setOver({ col: cl.id, before: null }); } }}
              onDrop={(e) => { e.preventDefault(); drop(cl.id, over?.col === cl.id ? over.before : null); }}>
              <div className="bd-col-head"><Icon name={cl.icon} size={14} /><b>{cl.label}</b><span>{col(cl.id).length}</span>
                <button type="button" className="icon-btn" onClick={() => setAdding(cl.id)} aria-label={`Add a card to ${cl.label}`}><Icon name="plus" size={14} /></button>
              </div>
              {col(cl.id).map((c) => {
                const o = who(c.owner);
                const d = c.due ? daysUntil(c.due) : null;
                return editing === c.id ? (
                  <CardEditor key={c.id} card={c} members={g.members} onCancel={() => setEditing(null)} onDelete={() => remove(c)}
                    onSave={(f) => { update(c, { title: f.title, note: f.note, owner: f.owner || null, due: f.due || null }); setEditing(null); }} />
                ) : (
                  <div key={c.id} className={`bd-card ${dragging === c.id ? 'dragging' : ''} ${over?.before === c.id ? 'drop-before' : ''}`} draggable
                    onDragStart={(e) => { setDragging(c.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); }}
                    onDragEnd={() => { setDragging(null); setOver(null); }}
                    onDragOver={(e) => { if (dragging && dragging !== c.id) { e.preventDefault(); e.stopPropagation(); if (over?.before !== c.id) setOver({ col: cl.id, before: c.id }); } }}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(cl.id, c.id); }}
                    onClick={() => setEditing(c.id)} role="button" tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setEditing(c.id)}>
                    <span className="bd-title" data-no-translate>{c.title}</span>
                    {c.note && <span className="bd-note" data-no-translate>{c.note}</span>}
                    <span className="bd-meta">
                      {d !== null && <span className={`bd-due ${c.status !== 'done' && d < 0 ? 'late' : c.status !== 'done' && d <= 2 ? 'soon' : ''}`}><Icon name="calendar" size={12} /> {relDay(d)}</span>}
                      <span style={{ flex: 1 }} />
                      {o ? <Face person={o} size={22} /> : <span className="bd-noone" title="No one yet">?</span>}
                    </span>
                    <select className="bd-move" value={c.status} onClick={(e) => e.stopPropagation()} onChange={(e) => update(c, { status: e.target.value, rank: Math.max(0, ...col(e.target.value).map((x) => x.rank)) + 1 })} aria-label="Move to">
                      {COLS.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                    </select>
                  </div>
                );
              })}
              {over?.col === cl.id && !over.before && dragging && <div className="bd-drop-end" />}
              {adding === cl.id ? <CardEditor card={{ status: cl.id }} members={g.members} onCancel={() => setAdding(null)} onSave={(f) => add(cl.id, f)} />
                : <button type="button" className="bd-add" onClick={() => setAdding(cl.id)}><Icon name="plus" size={13} /> Add a card</button>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
