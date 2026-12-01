import { useState } from 'react';
import { api } from './lib/api.js';
import { Icon } from './icons.jsx';
import { useData } from './lib/store.jsx';
import { daysUntil, fmtDate, fmtH, relDay } from './lib/dates.js';

const PRIORITY_LABEL = { high: 'High', med: 'Medium', low: 'Low' };
export const PriorityPill = ({ p }) => <span className={`pill p-${p}`}>{PRIORITY_LABEL[p]}</span>;
export const Dot = ({ color }) => <span className="dot" style={{ background: color }} />;

/** Dropdown of the student's courses */
export function CourseSelect({ value, onChange, all = false, ...rest }) {
  const { courses } = useData();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {all ? <option value="all">All courses</option> : <option value="" disabled>Choose a course</option>}
      {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
    </select>
  );
}

export const TASK_TYPES = ['Assignment', 'Exam', 'Quiz', 'Project', 'Reading'];

/** One task: checkbox, title, course, type, priority and due date. With `canDelete` it can also be edited and deleted. */
export function TaskRow({ task, canDelete = false }) {
  const { course, run } = useData();
  const [editing, setEditing] = useState(false);
  const c = course(task.course);
  const n = daysUntil(task.dueDate);
  const urgency = task.done ? '' : n <= 1 ? 'crit' : n <= 3 ? 'warn' : '';
  if (editing) return <TaskEditor task={task} onClose={() => setEditing(false)} />;
  return (
    <div className={`row ${task.done ? 'done' : ''}`}>
      <input type="checkbox" checked={task.done} aria-label={`Mark ${task.title} done`}
        onChange={(e) => run(() => api.patch(`/tasks/${task.id}`, { done: e.target.checked }), e.target.checked ? 'Marked done' : 'Marked not done')} />
      <div className="grow">
        {canDelete
          ? <button type="button" className="title title-btn" onClick={() => setEditing(true)} title="Edit">{task.title}</button>
          : <div className="title">{task.title}</div>}
        <div className="sub"><Dot color={c.color} />{c.code} <span className="pill type">{task.type}</span> <PriorityPill p={task.priority} />
          {canDelete && <span className="mono">{fmtH(task.hoursNeeded || 0)} h</span>}</div>
      </div>
      <div className="right">
        <div className={`due ${urgency}`}>{fmtDate(task.dueDate)}<br />{task.done ? 'Done' : relDay(n)}</div>
        {canDelete && <button className="btn ghost sm" type="button" aria-label={`Edit ${task.title}`} title="Edit"
          onClick={() => setEditing(true)}><Icon name="pencil" size={15} /></button>}
        {canDelete && <button className="btn ghost sm" type="button" aria-label="Delete task"
          onClick={() => run(() => api.del(`/tasks/${task.id}`), 'Task deleted')}>✕</button>}
      </div>
    </div>
  );
}

/** Edits a task in place: title, course, type, due date, priority and study hours */
function TaskEditor({ task, onClose }) {
  const { run } = useData();
  const [form, setForm] = useState({
    title: task.title, course: task.course, type: task.type, dueDate: task.dueDate,
    priority: task.priority, hoursNeeded: task.hoursNeeded ?? 0,
  });
  const [saving, setSaving] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const types = TASK_TYPES.includes(form.type) ? TASK_TYPES : [...TASK_TYPES, form.type];

  const save = async (e) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSaving(true);
    const ok = await run(() => api.patch(`/tasks/${task.id}`, { ...form, title: form.title.trim(), hoursNeeded: Number(form.hoursNeeded) || 0 }), 'Saved');
    setSaving(false);
    if (ok) onClose();
  };

  return (
    <form className="row-edit" onSubmit={save} onKeyDown={(e) => { if (e.key === 'Escape') onClose(); }} aria-label={`Edit ${task.title}`}>
      <label className="wide">Title<input type="text" value={form.title} onChange={set('title')} required autoFocus maxLength={200} /></label>
      <label>Course<CourseSelect value={form.course} onChange={(v) => setForm({ ...form, course: v })} required /></label>
      <label>Type<select value={form.type} onChange={set('type')}>{types.map((t) => <option key={t}>{t}</option>)}</select></label>
      <label>Due date<input type="date" value={form.dueDate} onChange={set('dueDate')} required /></label>
      <label>Priority
        <select value={form.priority} onChange={set('priority')}>
          <option value="high">High</option><option value="med">Medium</option><option value="low">Low</option>
        </select>
      </label>
      <label>Study hours needed<input type="number" min="0" step="0.5" value={form.hoursNeeded} onChange={set('hoursNeeded')} /></label>
      <div className="row-edit-actions">
        <button className="btn" type="button" onClick={onClose}>Cancel</button>
        <button className="btn primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  );
}

/** One study session: checkbox, course, focus, time and hours */
export function SessionRow({ session }) {
  const { course, run } = useData();
  const c = course(session.course);
  return (
    <div className={`row ${session.done ? 'done' : ''}`}>
      <input type="checkbox" checked={session.done} aria-label="Mark session done"
        onChange={(e) => run(() => api.patch(`/sessions/${session.id}`, { done: e.target.checked }),
          e.target.checked ? `${fmtH(session.hours)} h added to your progress` : 'Session marked not done')} />
      <div className="grow">
        <div className="title">{c.code}{session.note ? ` · ${session.note}` : ''}</div>
        <div className="sub"><Dot color={c.color} /><span className="mono">{session.startTime} · {fmtH(session.hours)} h</span></div>
      </div>
      <span />
    </div>
  );
}