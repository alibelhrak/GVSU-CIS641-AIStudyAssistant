import { useState } from 'react';
import { createPortal } from 'react-dom';
import { locale } from '../lib/i18n.jsx';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { addDays, fmtH, iso, today0, todayIso } from '../lib/dates.js';
import { CourseSelect } from '../components.jsx';
import { useTheme } from '../lib/theme.jsx';
import { ConnectCalendars, useCalendarEvents } from '../lib/lms.jsx';
import { Icon } from '../icons.jsx';

const blank = () => ({ course: '', date: todayIso(), startTime: '18:00', hours: 1.5, note: '' });
const short = (d) => d.toLocaleDateString(locale(), { month: 'short', day: 'numeric' });

const longDay = (di) => new Date(`${di}T12:00:00`).toLocaleDateString(locale(), { weekday: 'long', month: 'short', day: 'numeric' });

/** Change the day (and time, hours) of a session, a deadline or a calendar event */
function EditItem({ item, onSave, onReset, onClose }) {
  const { course } = useData();
  const [f, setF] = useState(() => ({ date: item.date, start: item.start || '', hours: item.hours ?? '' }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const kind = item.kind;
  const title = kind === 'session' ? `Study session · ${course(item.raw.course).code}` : kind === 'task' ? `Due: ${item.raw.title}` : item.raw.title;
  return createPortal(
    <div className="install-overlay" onClick={onClose} role="presentation" onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <form className="rem-card wk-edit" role="dialog" aria-modal="true" aria-labelledby="wk-edit-t" onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); onSave(f); }}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="calendar" size={18} /></span>
          <div><h2 id="wk-edit-t" data-no-translate>{title}</h2>
            <p className="muted small">{kind === 'event' ? `From ${item.raw.calendar}. Moving it here doesn’t change ${item.raw.calendar} itself.` : kind === 'task' ? 'Change the due date.' : 'Change the day, time or length.'}</p></div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={16} /></button>
        </div>
        <div className="wk-edit-grid">
          <label className="fc-field">Date<input type="date" value={f.date} onChange={set('date')} required autoFocus /></label>
          {kind !== 'task' && <label className="fc-field">Start<input type="time" value={f.start} onChange={set('start')} required={kind === 'session'} /></label>}
          {kind === 'session' && <label className="fc-field">Hours<input type="number" min="0.25" step="0.25" value={f.hours} onChange={set('hours')} required /></label>}
        </div>
        {kind === 'event' && item.raw.moved && (
          <p className="muted small wk-was">Originally {longDay(item.raw.fromDate)}{item.raw.fromStart ? ` at ${item.raw.fromStart}` : ''}. <button type="button" className="linkish" onClick={onReset}>Put it back</button></p>
        )}
        <div className="rem-foot">
          <span style={{ flex: 1 }} />
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

export default function Schedule() {
  const { sessions, tasks, course, run, notify } = useData();
  const [form, setForm] = useState(blank);
  const [offset, setOffset] = useState(0);   // 0 = this week, -1 = last week, 1 = next week
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const ok = await run(() => api.post('/sessions', { ...form, hours: Number(form.hours) }), 'Session added');
    if (ok) setForm({ ...form, note: '' });
  };

  // The 7 days of the week being shown, starting on Monday
  const { prefs: { weekStart } } = useTheme();
  const t = today0();
  // first day of the week: Monday, or Sunday if the student chose it in Settings
  const monday = addDays(t, -(weekStart === 'sun' ? t.getDay() : (t.getDay() + 6) % 7) + offset * 7);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const events = useCalendarEvents(iso(days[0]), iso(days[6]));

  /* ---- moving things: drag to another day, or click to edit ---- */
  const [moving, setMoving] = useState({});   // "kind:id" -> { date, start } shown at once while the server saves
  const [drag, setDrag] = useState(null);     // what is being dragged
  const [over, setOver] = useState(null);     // the day under it
  const [edit, setEdit] = useState(null);
  const [overWeek, setOverWeek] = useState(0);   // dropping on Previous / Next moves it a week
  const at = (kind, x, date, start) => ({ date, start, ...moving[`${kind}:${x.id}`] });
  const save = async (kind, x, to) => {
    const k = `${kind}:${x.id}`;
    setMoving((m) => ({ ...m, [k]: to }));
    const label = longDay(to.date);
    const call = kind === 'session' ? () => api.patch(`/sessions/${x.id}`, { date: to.date, ...(to.start ? { startTime: to.start } : {}), ...(to.hours ? { hours: Number(to.hours) } : {}) })
      : kind === 'task' ? () => api.patch(`/tasks/${x.id}`, { dueDate: to.date })
        : () => api.put(`/calendars/events/${x.id}/move`, { date: to.date, ...(to.start !== undefined ? { start: to.start } : {}) });
    if (kind === 'event') {
      // A calendar sync gives events new ids: if this one is gone, find it again (same title and original day) and retry
      const again = async () => {
        const day = x.fromDate || x.date;
        const fresh = await api.get(`/calendars/events?from=${day}&to=${day}`);
        const twin = fresh.find((e) => e.title === x.title && (e.fromStart ?? e.start) === (x.fromStart ?? x.start) && (e.fromDate || e.date) === day);
        if (!twin) throw new Error('This event is no longer in your calendar');
        return api.put(`/calendars/events/${twin.id}/move`, { date: to.date, ...(to.start !== undefined ? { start: to.start } : {}) });
      };
      try { await call().catch((err) => { if (err.status === 404) return again(); throw err; }); notify(`Moved to ${label}`); } catch (err) { notify(err.message); }
      window.dispatchEvent(new Event('sa-calendars'));
      setTimeout(() => setMoving((m) => { const n = { ...m }; delete n[k]; return n; }), 600);
    } else {
      await run(call, `Moved to ${label}`);
      setMoving((m) => { const n = { ...m }; delete n[k]; return n; });
    }
  };
  const resetEvent = async (ev) => {
    try { await api.del(`/calendars/events/${ev.id}/move`); notify('Put back where it was'); } catch (err) { notify(err.message); }
    window.dispatchEvent(new Event('sa-calendars'));
  };
  const dragProps = (kind, x, date) => ({
    draggable: true,
    onDragStart: (e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', `${kind}:${x.id}`); setTimeout(() => setDrag({ kind, x, from: date }), 0); },
    onDragEnd: () => { setDrag(null); setOver(null); setOverWeek(0); },
  });
  const dropProps = (di) => ({
    onDragOver: (e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== di) setOver(di); },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver((o) => (o === di ? null : o)); },
    onDrop: (e) => {
      e.preventDefault(); setOver(null);
      const d = drag; setDrag(null);
      if (d && d.from !== di) save(d.kind, d.x, { date: di });
    },
  });
  const weekDrop = (step) => ({
    onDragOver: (e) => { if (!drag) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (overWeek !== step) setOverWeek(step); },
    onDragLeave: () => setOverWeek(0),
    onDrop: (e) => {
      e.preventDefault(); setOverWeek(0);
      const d = drag; setDrag(null);
      if (!d) return;
      save(d.kind, d.x, { date: iso(addDays(new Date(`${d.from}T12:00:00`), step * 7)) });
      setOffset((o) => o + step);   // follow it
    },
    className: `btn sm ${drag ? 'week-drop' : ''} ${overWeek === step ? 'on' : ''}`,
  });
  const open = (kind, x, cur) => setEdit({ kind, raw: x, ...cur, hours: kind === 'session' ? x.hours : undefined });
  const keyOpen = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };

  return (
    <div className="view">
      <div className="panel">
        <div className="panel-head"><h2>Add a study session</h2></div>
        <form className="inline" onSubmit={submit}>
          <label>Course<CourseSelect value={form.course} onChange={(v) => setForm({ ...form, course: v })} required /></label>
          <label>Date<input type="date" value={form.date} onChange={set('date')} required /></label>
          <label>Start<input type="time" value={form.startTime} onChange={set('startTime')} required /></label>
          <label>Hours<input type="number" min="0.25" step="0.25" value={form.hours} onChange={set('hours')} required /></label>
          <label>Focus<input type="text" placeholder="e.g. Chapter 4 review" value={form.note} onChange={set('note')} /></label>
          <button className="btn primary" type="submit">Add session</button>
        </form>
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>{short(monday)} – {short(days[6])}</h2>
          <div className="filters">
            <button type="button" onClick={() => setOffset(offset - 1)} {...weekDrop(-1)}>{drag ? '← A week earlier' : '← Previous'}</button>
            <button className="btn sm" type="button" onClick={() => setOffset(0)}>This week</button>
            <button type="button" onClick={() => setOffset(offset + 1)} {...weekDrop(1)}>{drag ? 'A week later →' : 'Next →'}</button>
          </div>
        </div>
        <div className="week-wrap">
          <div className="week">
            {days.map((d) => {
              const di = iso(d);
              const tk = tasks.filter((k) => !k.done).map((k) => ({ x: k, ...at('task', k, k.dueDate) })).filter((k) => k.date === di);
              const ev = events.map((e) => ({ x: e, ...at('event', e, e.date, e.start) })).filter((e) => e.date === di)
                .sort((p, q) => (p.start || '').localeCompare(q.start || ''));
              const ss = sessions.map((x) => ({ x, ...at('session', x, x.date, x.startTime) })).filter((x) => x.date === di)
                .sort((p, q) => (p.start || '').localeCompare(q.start || ''));
              return (
                <div className={`day ${di === todayIso() ? 'today' : ''} ${over === di ? 'drop' : ''} ${drag ? 'dragging' : ''}`} key={di} {...dropProps(di)}>
                  <div className="day-h"><span>{d.toLocaleDateString(locale(), { weekday: 'short' })}</span><span className="mono">{d.getDate()}</span></div>
                  {/* Deadlines on this day */}
                  {tk.map(({ x: k, date }) => (
                    <div className={`dl movable ${drag?.x === k ? 'lifted' : ''}`} key={k.id} {...dragProps('task', k, date)} role="button" tabIndex={0}
                      title="Drag to another day, or click to change the date"
                      onClick={() => open('task', k, { date })} onKeyDown={keyOpen(() => open('task', k, { date }))}>Due: {course(k.course).code} {k.title}</div>
                  ))}
                  {/* Events from connected calendars (classes, meetings, work). Moving one only changes it here. */}
                  {ev.map(({ x: e, date, start }) => (
                    <div className={`evt movable ${e.moved ? 'moved' : ''} ${drag?.x === e ? 'lifted' : ''}`} key={e.id} {...dragProps('event', e, date)} role="button" tabIndex={0}
                      title={[e.title, e.location, e.calendar, e.moved ? `moved here from ${longDay(e.fromDate)}` : 'drag to another day, or click to change'].filter(Boolean).join(' · ')}
                      onClick={() => open('event', e, { date, start })} onKeyDown={keyOpen(() => open('event', e, { date, start }))}>
                      <span className="t">{start ? `${start}${e.end && start === e.start ? `–${e.end}` : ''}` : 'All day'}</span>
                      <b data-no-translate>{e.title}</b>
                      {e.location && <span data-no-translate>{e.location}</span>}
                      {e.moved && <i className="moved-tag">Moved from {(() => { const f = new Date(`${e.fromDate}T12:00:00`); return `${f.toLocaleDateString(locale(), { weekday: 'short' })} ${e.fromDate.slice(0, 7) === date.slice(0, 7) ? f.getDate() : f.toLocaleDateString(locale(), { month: 'short', day: 'numeric' })}`; })()}</i>}
                    </div>
                  ))}
                  {/* Study sessions on this day */}
                  {ss.map(({ x: s2, date, start }) => {
                    const c = course(s2.course);
                    return (
                      <div className={`sess movable ${s2.done ? 'done' : ''} ${drag?.x === s2 ? 'lifted' : ''}`} style={{ '--c': c.color }} key={s2.id} {...dragProps('session', s2, date)}
                        title="Drag to another day, or click to change"
                        onClick={(e) => { if (!e.target.closest('.acts')) open('session', s2, { date, start }); }}>
                        <span className="t">{start} · {fmtH(s2.hours)} h</span>
                        <b>{c.code}</b>
                        {s2.note && <span>{s2.note}</span>}
                        <span className="acts">
                          <label className="check">
                            <input type="checkbox" checked={s2.done}
                              onChange={(e) => run(() => api.patch(`/sessions/${s2.id}`, { done: e.target.checked }),
                                e.target.checked ? `${fmtH(s2.hours)} h added to your progress` : 'Session marked not done')} />Done
                          </label>
                          <button className="btn ghost sm" type="button" aria-label="Delete session"
                            onClick={() => run(() => api.del(`/sessions/${s2.id}`), 'Session deleted')}>✕</button>
                        </span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
        <p className="note">Drag anything to another day, or onto Previous / Next to move it a week. Click it to pick any date and time. Tick a session when you finish it and the hours count toward your progress. Red boxes are deadlines; grey boxes are events from your connected calendars (moving one only changes it here).</p>
        {edit && <EditItem item={edit} onClose={() => setEdit(null)}
          onSave={(f) => { const it = edit; setEdit(null); save(it.kind, it.raw, it.kind === 'task' ? { date: f.date } : { date: f.date, start: f.start, ...(it.kind === 'session' ? { hours: f.hours } : {}) }); }}
          onReset={() => { const it = edit; setEdit(null); resetEvent(it.raw); }} />}
      </div>
      <ConnectCalendars />
    </div>
  );
}