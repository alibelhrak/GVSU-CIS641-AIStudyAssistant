/**
 * "When can we meet?" for a study group (like when2meet): pick some days and hours, everyone paints
 * the times they are free (pre-filled from their connected calendars and study sessions), and the
 * grid shows the best times. "Schedule" turns the best time into a group meeting with a video link.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { Icon } from '../icons.jsx';
import { Face } from './NoteShare.jsx';

const pad = (n) => String(n).padStart(2, '0');
const isoDay = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const hhmm = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const toMin = (s) => { const [h, m] = String(s || '').split(':').map(Number); return h * 60 + (m || 0); };
const fmtTime = (d) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const fmtDay = (d) => d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });

/** The slots of a poll as a grid: one column per day, one row per time of day */
function layout(slots) {
  const dates = slots.map((s) => new Date(s));
  const days = [...new Set(dates.map(isoDay))].sort();
  const times = [...new Set(dates.map(hhmm))].sort();
  const at = new Map(dates.map((d, i) => [`${isoDay(d)} ${hhmm(d)}`, i]));
  return { dates, days, times, at };
}

/** Which slots are busy for me: calendar events and my study sessions */
function busySlots(dates, slotMinutes, events, sessions) {
  const busy = new Set();
  const blocks = [
    ...events.filter((e) => e.start).map((e) => ({ date: e.date, from: toMin(e.start), to: e.end ? toMin(e.end) : toMin(e.start) + 60 })),
    ...sessions.filter((s) => !s.done && s.startTime).map((s) => ({ date: s.date, from: toMin(s.startTime), to: toMin(s.startTime) + Math.round((s.hours || 1) * 60) })),
  ];
  dates.forEach((d, i) => {
    const day = isoDay(d); const a = d.getHours() * 60 + d.getMinutes(); const b = a + slotMinutes;
    if (blocks.some((x) => x.date === day && x.from < b && x.to > a)) busy.add(i);
  });
  return busy;
}

/** Best start times: slots where the most people are free for the whole meeting length */
export function bestTimes(poll, members) {
  const need = Math.max(1, Math.round(poll.duration / poll.slotMinutes));
  const dates = poll.slots.map((s) => new Date(s));
  const freeBy = poll.answers.map((a) => new Set(a.free));
  const out = [];
  for (let i = 0; i < dates.length; i += 1) {
    let ok = true;
    for (let k = 1; k < need; k += 1) {
      if (!dates[i + k] || dates[i + k] - dates[i + k - 1] !== poll.slotMinutes * 60000) { ok = false; break; }
    }
    if (!ok) continue;
    const who = poll.answers.filter((a, j) => [...Array(need).keys()].every((k) => freeBy[j].has(i + k)));
    if (who.length) out.push({ i, start: dates[i], who, count: who.length });
  }
  out.sort((a, b) => b.count - a.count || a.start - b.start);
  return { list: out.slice(0, 3), total: Math.max(members, poll.answers.length) };
}

function PollGrid({ poll, members, onClose, onChanged }) {
  const { sessions, notify } = useData();
  const { dates, days, times, at } = useMemo(() => layout(poll.slots), [poll.slots]);
  const mine = poll.answers.find((a) => a.me);
  const [free, setFree] = useState(() => new Set(mine?.free || []));
  const [prefilled, setPrefilled] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [hover, setHover] = useState(null);
  const [topic, setTopic] = useState(poll.title === 'When can we meet?' ? '' : poll.title);
  const drag = useRef(null);   // true = painting free, false = erasing

  // First time: everything free except what my calendar says is busy
  useEffect(() => {
    if (mine) return;
    api.get(`/calendars/events?from=${days[0]}&to=${days[days.length - 1]}`).catch(() => []).then((events) => {
      const busy = busySlots(dates, poll.slotMinutes, events || [], sessions || []);
      setFree(new Set(dates.map((_, i) => i).filter((i) => !busy.has(i))));
      setPrefilled(busy.size > 0 ? 'calendar' : 'all');
      setDirty(true);
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const up = () => { drag.current = null; }; window.addEventListener('pointerup', up); return () => window.removeEventListener('pointerup', up); }, []);
  const paint = (i, start) => {
    if (i === undefined || poll.meeting) return;
    if (start) drag.current = !free.has(i);
    if (drag.current === null) return;
    setFree((s) => { const n = new Set(s); if (drag.current) n.add(i); else n.delete(i); return n; });
    setDirty(true);
  };
  const save = async () => {
    setSaving(true);
    try { onChanged(await api.put(`/groups/${poll.group}/polls/${poll.id}/me`, { free: [...free] })); setDirty(false); notify('Your free times were saved'); } catch (err) { notify(err.message); } finally { setSaving(false); }
  };
  const answers = poll.answers.map((a) => (a.me ? { ...a, free: [...free] } : a));
  if (!mine && dirty) answers.push({ user: 'me', name: 'You', free: [...free], me: true });
  const best = bestTimes({ ...poll, answers }, members.length);
  const countAt = (i) => answers.filter((a) => a.free.includes(i)).length;
  const maxCount = Math.max(1, answers.length);
  const schedule = async (b) => {
    try {
      if (dirty) await api.put(`/groups/${poll.group}/polls/${poll.id}/me`, { free: [...free] });
      const r = await api.post(`/groups/${poll.group}/polls/${poll.id}/schedule`, { slot: b.i, topic });
      notify('Meeting scheduled. The group was told by email and in the chat.');
      onChanged(null, r);
      onClose();
    } catch (err) { notify(err.message); }
  };

  const grid = (kind) => (
    <div className={`poll-grid ${kind}`} style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(44px, 1fr))` }} onPointerLeave={() => setHover(null)}>
      <span />
      {days.map((d) => { const x = new Date(`${d}T12:00`); return <b key={d} className="poll-day">{x.toLocaleDateString([], { weekday: 'short' })}<em>{x.getDate()}</em></b>; })}
      {times.map((tm) => (
        <div key={tm} className="poll-row" style={{ display: 'contents' }}>
          <span className="poll-time">{tm.endsWith(':00') ? fmtTime(new Date(`2000-01-01T${tm}`)) : ''}</span>
          {days.map((d) => {
            const i = at.get(`${d} ${tm}`);
            if (i === undefined) return <i key={d} className="poll-cell none" />;
            if (kind === 'me') {
              return <i key={d} className={`poll-cell ${free.has(i) ? 'free' : ''} ${tm.endsWith(':00') ? 'hour' : ''}`} onPointerDown={(e) => { e.preventDefault(); e.currentTarget.releasePointerCapture?.(e.pointerId); paint(i, true); }} onPointerEnter={() => paint(i)} />;
            }
            const n = countAt(i);
            return <i key={d} className={`poll-cell heat ${tm.endsWith(':00') ? 'hour' : ''} ${hover === i ? 'hover' : ''}`} style={{ '--h': n / maxCount }} onPointerEnter={() => setHover(i)} title={`${n} of ${maxCount} free`} />;
          })}
        </div>
      ))}
    </div>
  );
  const hoverWho = hover !== null ? answers.filter((a) => a.free.includes(hover)) : null;

  return createPortal(
    <div className="install-overlay" onClick={onClose} role="presentation">
      <div className="rem-card poll-card" role="dialog" aria-modal="true" aria-labelledby="poll-title" onClick={(e) => e.stopPropagation()}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="calendar" size={19} /></span>
          <div><h2 id="poll-title" data-no-translate>{poll.title}</h2><p className="muted">{poll.duration} min meeting · {poll.answers.length} of {members.length} answered · your local time</p></div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        {poll.meeting && <p className="gr-verdict good">A time was chosen. It's in Meetings.</p>}
        <div className="poll-cols">
          <section>
            <h4>Your free times {!poll.meeting && <span className="muted small">click or drag</span>}</h4>
            {prefilled === 'calendar' && <p className="poll-hint"><Icon name="calendar" size={13} /> Busy times from your calendars and study sessions are already off.</p>}
            {grid('me')}
            {!poll.meeting && <button className="btn primary sm" type="button" onClick={save} disabled={!dirty || saving}>{saving ? 'Saving…' : dirty ? 'Save my times' : 'Saved'}</button>}
          </section>
          <section>
            <h4>Everyone {hoverWho && <span className="muted small">{dates[hover] ? `${fmtDay(dates[hover])} ${fmtTime(dates[hover])}` : ''}: {hoverWho.length ? hoverWho.map((a) => a.name.split(' ')[0]).join(', ') : 'nobody'}</span>}</h4>
            {grid('all')}
            <div className="poll-legend"><span>0</span><i /><span>{maxCount} free</span></div>
          </section>
        </div>
        <div className="poll-best">
          <h4>Best times</h4>
          {best.list.length ? best.list.map((b) => (
            <div key={b.i} className="poll-best-row">
              <b>{fmtDay(b.start)} · {fmtTime(b.start)}–{fmtTime(new Date(b.start.getTime() + poll.duration * 60000))}</b>
              <span className="poll-faces">{b.who.slice(0, 6).map((a) => <Face key={a.user} person={{ name: a.name, avatar: a.avatar }} size={22} />)}</span>
              <span className="muted small">{b.count} of {best.total} free</span>
              {!poll.meeting && <button className="btn sm" type="button" onClick={() => schedule(b)}><Icon name="video" size={14} /> Schedule</button>}
            </div>
          )) : <p className="muted small">No time works for everyone yet. As people answer, the best times show here.</p>}
          {!poll.meeting && best.list.length > 0 && <input className="poll-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Meeting topic (optional)" maxLength={120} />}
        </div>
      </div>
    </div>, document.body);
}

function NewPoll({ g, onClose, onMade }) {
  const { notify } = useData();
  const tomorrow = new Date(); tomorrow.setDate(tomorrow.getDate() + 1);
  const [f, setF] = useState({ title: '', start: isoDay(tomorrow), days: 5, from: 9, to: 21, duration: 60 });
  const [busy, setBusy] = useState(false);
  const make = async (e) => {
    e.preventDefault();
    if (f.to <= f.from) { notify('The end hour must be after the start hour'); return; }
    const slots = [];
    for (let d = 0; d < f.days; d += 1) {
      const day = new Date(`${f.start}T00:00`); day.setDate(day.getDate() + d);
      for (let m = f.from * 60; m < f.to * 60; m += 30) { const s = new Date(day); s.setHours(0, m, 0, 0); slots.push(s.toISOString()); }
    }
    setBusy(true);
    try { onMade(await api.post(`/groups/${g.id}/polls`, { title: f.title || 'When can we meet?', slots, slotMinutes: 30, duration: f.duration })); } catch (err) { notify(err.message); setBusy(false); }
  };
  const hours = [...Array(25).keys()];
  return createPortal(
    <div className="install-overlay" onClick={onClose} role="presentation">
      <form className="rem-card poll-new" role="dialog" aria-modal="true" aria-labelledby="poll-new" onClick={(e) => e.stopPropagation()} onSubmit={make}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="calendar" size={19} /></span>
          <div><h2 id="poll-new">Find a time to meet</h2><p className="muted">Everyone marks when they are free. Calendars fill it in for them.</p></div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>
        <label className="fc-field">What for<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="e.g. Sprint 3 planning" maxLength={120} autoFocus /></label>
        <div className="fc-row three">
          <label className="fc-field">From day<input type="date" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} required /></label>
          <label className="fc-field">Days<select value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
          <label className="fc-field">Meeting length<select value={f.duration} onChange={(e) => setF({ ...f, duration: Number(e.target.value) })}>{[30, 45, 60, 90, 120].map((n) => <option key={n} value={n}>{n} min</option>)}</select></label>
        </div>
        <div className="fc-row">
          <label className="fc-field">Earliest<select value={f.from} onChange={(e) => setF({ ...f, from: Number(e.target.value) })}>{hours.slice(0, 24).map((h) => <option key={h} value={h}>{fmtTime(new Date(2000, 0, 1, h))}</option>)}</select></label>
          <label className="fc-field">Latest<select value={f.to} onChange={(e) => setF({ ...f, to: Number(e.target.value) })}>{hours.slice(1).map((h) => <option key={h} value={h}>{h === 24 ? 'Midnight' : fmtTime(new Date(2000, 0, 1, h))}</option>)}</select></label>
        </div>
        <div className="report-actions"><span style={{ flex: 1 }} /><button className="btn ghost" type="button" onClick={onClose}>Cancel</button><button className="btn primary" type="submit" disabled={busy}>{busy ? 'Making…' : 'Make the poll'}</button></div>
      </form>
    </div>, document.body);
}

export default function GroupPolls({ g, onScheduled }) {
  const { notify } = useData();
  const [polls, setPolls] = useState(null);
  const [open, setOpen] = useState(null);
  const [making, setMaking] = useState(false);
  const load = useCallback(() => api.get(`/groups/${g.id}/polls`).then((l) => setPolls(l.map((p) => ({ ...p, group: g.id })))).catch(() => setPolls([])), [g.id]);
  useEffect(() => { load(); const t = setInterval(() => { if (document.visibilityState === 'visible' && !open) load(); }, 30000); return () => clearInterval(t); }, [load, open]);
  const current = polls?.find((p) => p.id === open);
  const remove = async (p) => { if (!window.confirm('Delete this poll?')) return; try { await api.del(`/groups/${g.id}/polls/${p.id}`); load(); } catch (err) { notify(err.message); } };
  return (
    <section className="panel poll-panel">
      <div className="card-title-row">
        <h3 className="card-title"><Icon name="calendar" size={17} /> Find a time</h3>
        <button className="btn sm ghost" type="button" onClick={() => setMaking(true)}><Icon name="plus" size={14} /> New poll</button>
      </div>
      {!polls ? null : !polls.length ? <p className="note">Not sure when everyone is free? Make a poll: each person marks their free times, pre-filled from their calendars.</p> : (
        <div className="poll-list">
          {polls.map((p) => {
            const b = bestTimes(p, g.members.length).list[0];
            return (
              <div key={p.id} className={`poll-item ${p.meeting ? 'done' : ''}`}>
                <button type="button" className="poll-open" onClick={() => setOpen(p.id)}>
                  <b className="ellipsis" data-no-translate>{p.title}</b>
                  <span className="muted small">{p.meeting ? 'Time chosen ✓' : `${p.answers.length} of ${g.members.length} answered${b ? ` · best: ${fmtDay(b.start)} ${fmtTime(b.start)} (${b.count})` : ''}`}</span>
                </button>
                {!p.answers.some((a) => a.me) && !p.meeting && <span className="poll-todo">Answer</span>}
                {(p.mine || g.mine) && <button className="icon-btn" type="button" onClick={() => remove(p)} aria-label="Delete poll"><Icon name="trash" size={14} /></button>}
              </div>
            );
          })}
        </div>
      )}
      {making && <NewPoll g={g} onClose={() => setMaking(false)} onMade={(p) => { setMaking(false); setPolls((l) => [{ ...p, group: g.id }, ...(l || [])]); setOpen(p.id); }} />}
      {current && <PollGrid poll={current} members={g.members} onClose={() => setOpen(null)}
        onChanged={(p, scheduled) => { if (p) setPolls((l) => l.map((x) => (x.id === p.id ? { ...p, group: g.id } : x))); if (scheduled) { load(); onScheduled?.(); } }} />}
    </section>
  );
}
