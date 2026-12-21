/**
 * Focus timer (Pomodoro): focus for 25 minutes (on anything, or on a course or one of its tasks), then a short break;
 * a longer break after every 4 rounds. Finished focus time is added to your study hours (and the course's, if one is chosen)
 * (Log study time) by itself, so the Dashboard's progress and streak stay right.
 * The timer lives in this browser (localStorage), so it keeps going across pages and reloads.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from './api.js';
import { useData } from './store.jsx';
import { todayIso } from './dates.js';
import { Icon } from '../icons.jsx';
import FocusFull from './focusFull.jsx';

const KEY = 'sa-focus';
const PRESETS = [
  { id: 'classic', label: '25 / 5', focus: 25, short: 5, long: 15 },
  { id: 'long', label: '50 / 10', focus: 50, short: 10, long: 20 },
  { id: 'deep', label: '90 / 15', focus: 90, short: 15, long: 30 },
  { id: 'short', label: '15 / 3', focus: 15, short: 3, long: 10 },
];
const IDLE = { phase: 'idle', endsAt: 0, pausedLeft: null, preset: 'classic', round: 1, course: '', task: '', pending: {}, startedAt: 0 };
const read = () => { try { return { ...IDLE, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return IDLE; } };
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function chime() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.18, 0.36].forEach((t, i) => {
      const o = ctx.createOscillator(); const g = ctx.createGain();
      o.frequency.value = [660, 880, 990][i]; o.type = 'sine';
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.5);
      o.connect(g).connect(ctx.destination); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.55);
    });
    setTimeout(() => ctx.close(), 1500);
  } catch { /* no sound */ }
}
function tell(title, body) {
  try { if ('Notification' in window && Notification.permission === 'granted' && document.visibilityState !== 'visible') new Notification(title, { body, icon: '/icon-192.png', silent: true }); } catch { /* fine */ }
}

const FocusCtx = createContext(null);
export const useFocus = () => useContext(FocusCtx);

export function FocusProvider({ children }) {
  const { courses, tasks, reload, notify } = useData();
  const [st, setSt] = useState(read);
  const [now, setNow] = useState(Date.now());
  const [panel, setPanel] = useState(false);
  const [full, setFull] = useState(false);   // the big full-screen clock (focusFull.jsx)
  const stRef = useRef(st);
  const save = useCallback((next) => { stRef.current = next; setSt(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* full */ } }, []);
  const preset = PRESETS.find((p) => p.id === st.preset) || PRESETS[0];
  const course = courses.find((c) => c.id === st.course);   // none: general focus time, counted in the streak

  /** Adds focus minutes (to the course, or as general study); sends them once there are 15 (the smallest study log) */
  const addMinutes = useCallback(async (courseId, minutes, s) => {
    if (minutes < 1) return s;
    const key = courseId || 'general';
    const pending = { ...s.pending, [key]: (s.pending?.[key] || 0) + minutes };
    if (pending[key] >= 15) {
      const hours = Math.round((pending[key] / 60) * 100) / 100;
      try {
        await api.post('/logs', { course: courseId || null, date: todayIso(), hours });
        const c = courseId && courses.find((x) => x.id === courseId);
        notify(`Logged ${Math.round(pending[key])} min of study${c ? ` to ${c.code}` : ''}`);
        delete pending[key];
        reload?.();
      } catch { /* kept for next time */ }
    }
    return { ...s, pending };
  }, [courses, notify, reload]);

  // The clock: checks the end time (so it is right after a reload or when the laptop wakes up)
  useEffect(() => {
    if (st.phase === 'idle' || st.phase === 'ready' || st.pausedLeft !== null) return undefined;
    const t = setInterval(async () => {
      setNow(Date.now());
      const s = stRef.current;
      if (s.phase === 'idle' || s.pausedLeft !== null || Date.now() < s.endsAt) return;
      chime();
      if (s.phase === 'focus') {
        const p = PRESETS.find((x) => x.id === s.preset) || PRESETS[0];
        const long = s.round % 4 === 0;
        tell('Focus done 🎉', long ? `Take a ${p.long}-minute break.` : `Take a ${p.short}-minute break.`);
        const after = await addMinutes(s.course, p.focus, s);
        save({ ...after, phase: 'break', endsAt: Date.now() + (long ? p.long : p.short) * 60000, pausedLeft: null });
      } else {
        tell('Break over', 'Ready for the next round?');
        save({ ...s, phase: 'ready', round: s.round + 1, endsAt: 0, pausedLeft: null });
      }
    }, 500);
    return () => clearInterval(t);
  }, [st.phase, st.pausedLeft, addMinutes, save]);

  // "12:34 · Focus" in the tab title while it runs
  useEffect(() => {
    const base = document.title.replace(/^\d+:\d\d · (Focus|Break) — /, '');
    if (st.phase === 'focus' || st.phase === 'break') document.title = `${mmss(st.pausedLeft ?? st.endsAt - now)} · ${st.phase === 'focus' ? 'Focus' : 'Break'} — ${base}`;
    else document.title = base;
  }, [now, st]);

  const start = (opts = {}) => {
    const s = { ...stRef.current, ...opts };
    const p = PRESETS.find((x) => x.id === s.preset) || PRESETS[0];
    if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    save({ ...s, phase: 'focus', endsAt: Date.now() + p.focus * 60000, pausedLeft: null, startedAt: Date.now() });
    setPanel(false);
  };
  const pause = () => save({ ...st, pausedLeft: Math.max(0, st.endsAt - Date.now()) });
  const resume = () => save({ ...st, endsAt: Date.now() + (st.pausedLeft || 0), pausedLeft: null });
  const stop = async () => {
    let s = stRef.current;
    if (s.phase === 'focus') {
      const done = Math.floor(((preset.focus * 60000) - (s.pausedLeft ?? Math.max(0, s.endsAt - Date.now()))) / 60000);
      if (done >= 1) s = await addMinutes(s.course, done, s);
    }
    save({ ...s, phase: 'idle', endsAt: 0, pausedLeft: null, round: 1 });
  };
  const skip = () => {
    const s = stRef.current;
    if (s.phase === 'break') save({ ...s, phase: 'ready', round: s.round + 1, endsAt: 0, pausedLeft: null });
  };

  const left = st.pausedLeft ?? Math.max(0, st.endsAt - now);
  const totalMs = (st.phase === 'focus' ? preset.focus : st.round % 4 === 0 ? preset.long : preset.short) * 60000;
  const running = st.phase === 'focus' || st.phase === 'break' || st.phase === 'ready';
  const courseTasks = tasks.filter((t) => t.course === st.course && !t.done);
  const task = tasks.find((t) => t.id === st.task);

  return (
    <FocusCtx.Provider value={{ open: () => setPanel(true), running, phase: st.phase }}>
      {children}
      {running && !full && createPortal(
        <div className={`focus-pill ${st.phase}`} style={{ '--c': course?.color || 'var(--accent)', '--p': st.phase === 'ready' ? 1 : 1 - left / totalMs }}>
          <button type="button" className="focus-ring" onClick={() => setPanel(true)} aria-label="Open focus timer">
            <svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5" /><circle cx="18" cy="18" r="15.5" className="arc" /></svg>
            <Icon name={st.phase === 'break' ? 'smile' : 'target'} size={14} />
          </button>
          <div className="focus-txt" onClick={() => setPanel(true)} role="presentation">
            <b>{st.phase === 'ready' ? 'Break over' : mmss(left)}</b>
            <span data-no-translate>{st.phase === 'focus' ? `${course?.code || 'Focus'}${task ? ` · ${task.title}` : ''}` : st.phase === 'break' ? 'Break' : `Round ${st.round}`}</span>
          </div>
          {st.phase === 'ready' ? <button type="button" className="btn primary sm" onClick={() => start()}>Start round {st.round}</button>
            : st.phase === 'break' ? <button type="button" className="icon-btn" onClick={skip} title="Skip break" aria-label="Skip break"><Icon name="play" size={15} /></button>
              : st.pausedLeft !== null ? <button type="button" className="icon-btn" onClick={resume} title="Resume" aria-label="Resume"><Icon name="play" size={15} /></button>
                : <button type="button" className="icon-btn" onClick={pause} title="Pause" aria-label="Pause"><Icon name="stop" size={14} /></button>}
          <button type="button" className="icon-btn" onClick={() => setFull(true)} title="Full screen" aria-label="Full screen"><Icon name="expand" size={14} /></button>
          <button type="button" className="icon-btn" onClick={stop} title="Stop (the minutes so far are logged)" aria-label="Stop"><Icon name="close" size={14} /></button>
        </div>, document.body)}
      {full && (
        <FocusFull
          left={st.phase === 'idle' ? preset.focus * 60000 : st.phase === 'ready' ? 0 : left}
          total={st.phase === 'idle' ? preset.focus * 60000 : totalMs}
          phase={st.phase} paused={st.pausedLeft !== null} round={st.round} color={course?.color} presetLabel={preset.label}
          label={st.phase === 'break' ? 'Stand up, stretch, drink some water' : st.phase === 'ready' ? 'Ready for the next round?' : course ? `${course.code} · ${course.name}` : 'Focus time'}
          sub={st.phase === 'focus' && task ? task.title : ''}
          onPause={pause} onResume={resume} onSkip={skip} onStart={() => start()} onStop={() => { stop(); setFull(false); }} onClose={() => setFull(false)}
        />
      )}
      {panel && createPortal(
        <div className="install-overlay" onClick={() => setPanel(false)} role="presentation">
          <div className="rem-card focus-card" role="dialog" aria-modal="true" aria-labelledby="focus-title" onClick={(e) => e.stopPropagation()}>
            <div className="rem-head">
              <span className="rem-bell"><Icon name="target" size={19} /></span>
              <div><h2 id="focus-title">Focus timer</h2><p className="muted">Work in focused rounds with short breaks. The time counts toward your study hours and streak. Pick a course only if you want it counted there too.</p></div>
              <button className="icon-btn" type="button" onClick={() => setPanel(false)} aria-label="Close"><Icon name="close" size={18} /></button>
            </div>
            {running && <p className="focus-now">{st.phase === 'focus' ? `${course ? `Focusing on ${course.code}` : 'Focusing'}: ${mmss(left)} left` : st.phase === 'break' ? `On a break: ${mmss(left)} left` : 'The break is over.'} Round {st.round}.</p>}
            <label className="fc-field"><span>Course <span className="muted small" style={{ fontWeight: 400 }}>(optional)</span></span>
              <select value={st.course} onChange={(e) => save({ ...st, course: e.target.value, task: '' })} disabled={st.phase === 'focus'}>
                <option value="">No course, just focus</option>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code} · {c.name}</option>)}
              </select>
            </label>
            {courseTasks.length > 0 && (
              <label className="fc-field">Working on (optional)
                <select value={st.task} onChange={(e) => save({ ...st, task: e.target.value })}>
                  <option value="">Just studying</option>
                  {courseTasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
                </select>
              </label>
            )}
            <div className="fc-field">Rounds (focus / break, minutes)
              <div className="seg">
                {PRESETS.map((p) => <button key={p.id} type="button" className={st.preset === p.id ? 'on' : ''} onClick={() => save({ ...st, preset: p.id })} disabled={st.phase === 'focus'}>{p.label}</button>)}
              </div>
            </div>
            <div className="report-actions">
              <span className="muted small">{Object.keys(st.pending || {}).length ? `${Math.round(Object.values(st.pending).reduce((a, b) => a + b, 0))} min waiting to be logged (logged from 15 min).` : `A ${preset.long}-minute break after every 4 rounds.`}</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost" type="button" onClick={() => { setPanel(false); setFull(true); }}><Icon name="expand" size={14} /> Full screen</button>
              {running && <button className="btn ghost" type="button" onClick={() => { stop(); setPanel(false); }}>Stop</button>}
              {st.phase !== 'focus' && <button className="btn primary" type="button" onClick={() => start()}><Icon name="play" size={15} /> {st.phase === 'ready' || st.phase === 'break' ? `Start round ${st.phase === 'break' ? st.round + 1 : st.round}` : 'Start focusing'}</button>}
            </div>
          </div>
        </div>, document.body)}
    </FocusCtx.Provider>
  );
}

/* ---------- Study streak and this week, for the Dashboard ---------- */
const isoDay = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export function studyStats(logs, sessions = []) {
  const byDay = new Map();
  for (const l of logs) byDay.set(l.date, (byDay.get(l.date) || 0) + (Number(l.hours) || 0));
  for (const s of sessions) if (s.done) byDay.set(s.date, (byDay.get(s.date) || 0) + (Number(s.hours) || 0));
  const d = new Date(); d.setHours(12, 0, 0, 0);
  let streak = 0;
  if (!byDay.get(isoDay(d))) d.setDate(d.getDate() - 1);   // today not studied yet: the streak still counts until tonight
  while (byDay.get(isoDay(d)) > 0) { streak += 1; d.setDate(d.getDate() - 1); }
  const week = [];
  const day = new Date(); day.setHours(12, 0, 0, 0); day.setDate(day.getDate() - 6);
  for (let i = 0; i < 7; i += 1) { week.push({ date: isoDay(day), label: day.toLocaleDateString([], { weekday: 'narrow' }), hours: byDay.get(isoDay(day)) || 0 }); day.setDate(day.getDate() + 1); }
  let best = 0; let run = 0; let prev = null;
  for (const k of [...byDay.keys()].filter((k) => byDay.get(k) > 0).sort()) {
    const t = new Date(`${k}T12:00:00`);
    run = prev && (t - prev) / 86400000 <= 1.01 ? run + 1 : 1; prev = t; best = Math.max(best, run);
  }
  return { streak, best, week, weekHours: week.reduce((a, b) => a + b.hours, 0), today: byDay.get(isoDay(new Date())) || 0 };
}

export function StudyStreak() {
  const { logs, sessions } = useData();
  const focus = useFocus();
  const s = studyStats(logs, sessions);
  const max = Math.max(1, ...s.week.map((w) => w.hours));
  return (
    <div className="panel streak-card">
      <div className="streak-top">
        <div className="streak-flame"><span>🔥</span><b>{s.streak}</b></div>
        <div>
          <b>{s.streak ? `${s.streak}-day study streak` : 'Start a study streak'}</b>
          <p className="muted small">{s.today ? `${Math.round(s.today * 10) / 10} h today · ` : 'Nothing logged today yet · '}{Math.round(s.weekHours * 10) / 10} h this week{s.best > s.streak ? ` · best ${s.best} days` : ''}</p>
        </div>
        <button type="button" className="btn primary sm" onClick={() => focus?.open()}><Icon name="target" size={14} /> Focus</button>
      </div>
      <div className="streak-week" aria-label="Hours studied each day this week">
        {s.week.map((w) => (
          <div key={w.date} className={w.date === isoDay(new Date()) ? 'today' : ''} title={`${w.date}: ${Math.round(w.hours * 10) / 10} h`}>
            <i style={{ height: `${Math.max(w.hours ? 8 : 3, (w.hours / max) * 100)}%` }} className={w.hours ? 'on' : ''} />
            <span>{w.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
