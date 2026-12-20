/**
 * Grade tracker for one course: what counts toward the final grade (weights), the scores so far, the
 * grade right now, and what is needed on the rest to reach each letter ("84% on the rest for an A").
 * Saved on the course (course.grading).
 */
import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api.js';
import { useData } from './store.jsx';
import { Icon } from '../icons.jsx';

export const DEFAULT_SCALE = [
  { letter: 'A', min: 93 }, { letter: 'A-', min: 90 }, { letter: 'B+', min: 87 }, { letter: 'B', min: 83 }, { letter: 'B-', min: 80 },
  { letter: 'C+', min: 77 }, { letter: 'C', min: 73 }, { letter: 'C-', min: 70 }, { letter: 'D+', min: 67 }, { letter: 'D', min: 60 }, { letter: 'F', min: 0 },
];
const num = (v) => (v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : Number(v));
const r1 = (x) => Math.round(x * 10) / 10;
export const letterFor = (pct, scale = DEFAULT_SCALE) => (pct === null ? null : [...scale].sort((a, b) => b.min - a.min).find((s) => pct >= s.min)?.letter || 'F');

/**
 * The math. Weights don't have to add up to 100: they are scaled to the total.
 *  current: the grade on what is graded so far (null if nothing is)
 *  earned:  points of the final grade already secured (0-100)
 *  left:    share of the final grade still to come (0-100)
 *  need(t): average needed on what is left to finish at t% (null if nothing is left)
 */
export function gradeMath(items = []) {
  const list = items.filter((i) => num(i.weight) > 0);
  const total = list.reduce((s, i) => s + Number(i.weight), 0);
  if (!total) return { total: 0, current: null, earned: 0, left: 100, need: () => null, best: null, worst: null };
  let gw = 0; let got = 0;
  for (const i of list) {
    if (num(i.score) === null) continue;
    const w = Number(i.weight) / total * 100;
    gw += w; got += w * Math.min(1.5, Number(i.score) / (num(i.max) || 100));
  }
  const left = Math.max(0, 100 - gw);
  return {
    total, earned: got, left,
    current: gw ? (got / gw) * 100 : null,
    best: got + left, worst: got,
    need: (t) => (left > 0.0001 ? ((t - got) / left) * 100 : null),
  };
}

/** "A- · 91.2%" for a course card (null when nothing is graded) */
export function courseGrade(course) {
  const m = gradeMath(course.grading?.items);
  if (m.current === null) return null;
  return { pct: r1(m.current), letter: letterFor(m.current, course.grading?.scale?.length ? course.grading.scale : DEFAULT_SCALE) };
}

let nextId = 0;
const newId = () => `g${Date.now().toString(36)}${(nextId++).toString(36)}`;

export function GradesDialog({ course, onClose }) {
  const { tasks, run, notify } = useData();
  const [items, setItems] = useState(() => (course.grading?.items || []).map((i) => ({ ...i })));
  const [scale, setScale] = useState(() => (course.grading?.scale?.length ? course.grading.scale : DEFAULT_SCALE).map((s) => ({ ...s })));
  const [target, setTarget] = useState(course.grading?.target || 'A');
  const [showScale, setShowScale] = useState(false);
  const [saving, setSaving] = useState(false);
  const m = useMemo(() => gradeMath(items), [items]);
  const sorted = [...scale].sort((a, b) => b.min - a.min);
  const goal = sorted.find((s) => s.letter === target) || sorted[0];
  const need = m.need(goal?.min ?? 93);
  const set = (id, k, v) => setItems((l) => l.map((i) => (i.id === id ? { ...i, [k]: v } : i)));
  const add = (extra = {}) => setItems((l) => [...l, { id: newId(), name: '', category: '', weight: '', score: '', max: 100, task: null, ...extra }]);
  const linked = new Set(items.map((i) => i.task).filter(Boolean));
  const fromTasks = tasks.filter((t) => t.course === course.id && !linked.has(t.id));

  const save = async () => {
    setSaving(true);
    const clean = items.filter((i) => String(i.name || '').trim()).map((i) => ({
      id: i.id || newId(), name: String(i.name).trim().slice(0, 120), category: String(i.category || '').trim().slice(0, 60),
      weight: Math.max(0, Math.min(100, num(i.weight) ?? 0)), score: num(i.score), max: num(i.max) && num(i.max) > 0 ? num(i.max) : 100, task: i.task || null,
    }));
    const isDefault = JSON.stringify(scale) === JSON.stringify(DEFAULT_SCALE);
    const ok = await run(() => api.patch(`/courses/${course.id}`, { grading: { items: clean, target, ...(isDefault ? {} : { scale: scale.map((s) => ({ letter: String(s.letter).slice(0, 4), min: Math.max(0, Math.min(100, Number(s.min) || 0)) })) }) } }), 'Grades saved');
    setSaving(false);
    if (ok) onClose();
  };

  const verdict = need === null ? (m.current === null ? '' : `Everything is graded: your final grade is ${r1(m.current)}% (${letterFor(m.current, scale)}).`)
    : need <= 0 ? `${goal.letter} is already secured, even with 0% on the rest.`
      : need > 100 ? `${goal.letter} is out of reach: even 100% on the rest gives ${r1(m.best)}% (${letterFor(m.best, scale)}).`
        : `You need ${r1(need)}% on average on the rest (${r1(m.left)}% of the grade) to get ${goal.letter}.`;

  return createPortal(
    <div className="install-overlay" onClick={saving ? undefined : onClose} role="presentation">
      <div className="rem-card gr-card" role="dialog" aria-modal="true" aria-labelledby="gr-title" onClick={(e) => e.stopPropagation()} style={{ '--c': course.color }}>
        <div className="rem-head">
          <span className="rem-bell" style={{ background: `color-mix(in srgb, ${course.color} 16%, transparent)`, color: course.color }}><Icon name="chart" size={19} /></span>
          <div><h2 id="gr-title">Grades · <span data-no-translate>{course.code}</span></h2><p className="muted">Add what counts toward your grade, with its weight from the syllabus.</p></div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </div>

        <div className="gr-summary">
          <div className="gr-now"><span>Right now</span><b>{m.current === null ? '—' : `${r1(m.current)}%`}</b><em>{m.current === null ? 'nothing graded yet' : letterFor(m.current, scale)}</em></div>
          <div className="gr-range"><span>Final grade range</span><b>{r1(m.worst ?? 0)}–{r1(m.best ?? 100)}%</b><em>{r1(100 - m.left)}% of the grade is in</em></div>
          <div className="gr-goal">
            <span>Goal</span>
            <select value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Goal grade">{sorted.filter((s) => s.min > 0).map((s) => <option key={s.letter} value={s.letter}>{s.letter} ({s.min}%+)</option>)}</select>
          </div>
        </div>
        {verdict && <p className={`gr-verdict ${need !== null && need > 100 ? 'bad' : need !== null && need <= 0 ? 'good' : ''}`}>{verdict}</p>}
        {need !== null && m.current !== null && (
          <div className="gr-needs">
            {sorted.filter((s) => s.min > 0).slice(0, 8).map((s) => {
              const n = m.need(s.min);
              return <span key={s.letter} className={n <= 0 ? 'got' : n > 100 ? 'no' : ''}><b>{s.letter}</b>{n <= 0 ? 'secured' : n > 100 ? 'out of reach' : `${Math.ceil(n)}% needed`}</span>;
            })}
          </div>
        )}

        <div className="gr-table" role="table">
          <div className="gr-tr gr-th" role="row"><span>Item</span><span>Weight %</span><span>Score</span><span>Out of</span><span /></div>
          {items.map((i) => (
            <div className="gr-tr" role="row" key={i.id}>
              <input value={i.name} onChange={(e) => set(i.id, 'name', e.target.value)} placeholder="e.g. Midterm exam" maxLength={120} aria-label="Item name" />
              <input type="number" min="0" max="100" step="0.5" value={i.weight ?? ''} onChange={(e) => set(i.id, 'weight', e.target.value)} placeholder="20" aria-label="Weight" />
              <input type="number" min="0" step="0.5" value={i.score ?? ''} onChange={(e) => set(i.id, 'score', e.target.value)} placeholder="not yet" aria-label="Score" />
              <input type="number" min="1" step="1" value={i.max ?? 100} onChange={(e) => set(i.id, 'max', e.target.value)} aria-label="Out of" />
              <button type="button" className="icon-btn" onClick={() => setItems((l) => l.filter((x) => x.id !== i.id))} aria-label="Remove"><Icon name="trash" size={14} /></button>
            </div>
          ))}
          {!items.length && <p className="muted gr-empty">Add items from your syllabus, e.g. Homework 20%, Midterm 30%, Final 40%, Participation 10%.</p>}
        </div>
        <div className="gr-add">
          <button type="button" className="btn ghost sm" onClick={() => add()}><Icon name="plus" size={14} /> Add item</button>
          {fromTasks.length > 0 && (
            <select value="" onChange={(e) => { const t = tasks.find((x) => x.id === e.target.value); if (t) add({ name: t.title, category: t.type, task: t.id }); }} aria-label="Add one of your assignments">
              <option value="">+ From your assignments & exams…</option>
              {fromTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>
          )}
          <span style={{ flex: 1 }} />
          <span className={`gr-total ${Math.abs(m.total - 100) > 0.01 && m.total ? 'off' : ''}`}>Weights add up to {r1(m.total)}%{Math.abs(m.total - 100) > 0.01 && m.total ? ' (scaled to 100)' : ''}</span>
        </div>
        <button type="button" className="gr-scale-toggle" onClick={() => setShowScale((v) => !v)}><Icon name={showScale ? 'chevronDown' : 'chevron'} size={13} /> Letter scale</button>
        {showScale && (
          <div className="gr-scale">
            {scale.map((s, k) => (
              <label key={k}><b>{s.letter}</b><input type="number" min="0" max="100" value={s.min} onChange={(e) => setScale((l) => l.map((x, j) => (j === k ? { ...x, min: e.target.value } : x)))} />%</label>
            ))}
            <button type="button" className="btn ghost sm" onClick={() => setScale(DEFAULT_SCALE.map((s) => ({ ...s })))}>Reset</button>
          </div>
        )}
        <div className="report-actions">
          <span style={{ flex: 1 }} />
          <button className="btn ghost" type="button" onClick={onClose}>Cancel</button>
          <button className="btn primary" type="button" onClick={() => { if (items.some((i) => String(i.name || '').trim() && num(i.weight) === null)) { notify('Give every item a weight'); return; } save(); }} disabled={saving}>{saving ? 'Saving…' : 'Save grades'}</button>
        </div>
      </div>
    </div>, document.body);
}
