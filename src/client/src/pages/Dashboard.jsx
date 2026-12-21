import { useEffect, useState } from 'react';
import { ConnectCalendars, useCalendarEvents } from '../lib/lms.jsx';
import { AI_APPS, AddToAI, useConnectedAI } from '../lib/connections.jsx';
import { Tips } from '../lib/tips.jsx';
import { Icon } from '../icons.jsx';
import { StudyStreak } from '../lib/focus.jsx';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { daysUntil, fmtDate, fmtH, relDay, todayIso } from '../lib/dates.js';
import { CourseSelect, PriorityPill, SessionRow, TaskRow } from '../components.jsx';

/** Yellow/red bars for anything due in 2 days or less */
function Reminders() {
  const { tasks, course } = useData();
  const soon = tasks.filter((t) => !t.done && daysUntil(t.dueDate) <= 2);
  if (!soon.length) return null;
  return (
    <div className="reminders">
      {soon.map((t) => {
        const n = daysUntil(t.dueDate);
        return (
          <div key={t.id} className={`reminder ${n <= 0 ? 'crit' : ''}`} role="status">
            <span><strong>{course(t.course).code}</strong> · {t.title}</span>
            <span className="when">{relDay(n)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** The AI part: what to study next, with Accept / Dismiss */
function Recommendations() {
  const { recs, tasks, course, run } = useData();
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  return (
    <div className="panel assistant">
      <div className="panel-head"><h2>What to study next</h2><span className="ai-tag">AI recommendations</span></div>
      <div className="recs">
        {recs.length === 0 && (
          <p className="empty">You are on track. Every deadline in the next two weeks has enough study time planned.
            Add tasks with “study hours needed” to get suggestions.</p>
        )}
        {recs.map((r) => {
          const c = course(r.course);
          const task = taskById.get(r.task);
          // How much of the needed time is already studied or planned
          const pct = Math.min(100, Math.round(((r.studiedHours + r.plannedHours) / (r.neededHours || 1)) * 100));
          return (
            <div className="rec" key={r.id}>
              <div className="rec-top"><h3>{r.message}</h3>{task && <PriorityPill p={task.priority} />}</div>
              <p className="why">{r.reason}</p>
              <div className="meter" title={`${pct}% of needed hours studied or planned`}>
                <span style={{ width: `${pct}%`, background: c.color }} />
              </div>
              <div className="plan">Suggested plan: add {fmtH(r.gapHours)} h of study
                <ul>{r.plan.map((p, i) => <li key={i}><span className="mono">{fmtDate(p.date)}</span> · <span className="mono">{fmtH(p.hours)} h</span></li>)}</ul>
              </div>
              <div className="rec-actions">
                <button className="btn primary sm" type="button"
                  onClick={() => run(() => api.post(`/recommendations/${r.id}/accept`), `Added ${r.plan.length} session${r.plan.length > 1 ? 's' : ''} to your schedule`)}>
                  Accept and add to schedule
                </button>
                <button className="btn ghost sm" type="button"
                  onClick={() => run(() => api.post(`/recommendations/${r.id}/dismiss`), 'Recommendation dismissed')}>Dismiss</button>
                <span className="note">{r.source === 'llm' ? 'Written by the language model' : 'Rule-based text'}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** One bar per course: hours in the last 7 days vs. weekly goal */
function Progress() {
  const { courses, hoursSince, weekStart } = useData();
  return (
    <div className="panel">
      <div className="panel-head"><h2>Study progress</h2><span className="note">Last 7 days</span></div>
      <div className="prog">
        {courses.map((c) => {
          const h = hoursSince(c.id, weekStart);
          const pct = c.weeklyGoalHours ? Math.min(100, (h / c.weeklyGoalHours) * 100) : 0;
          return (
            <div className="prog-item" key={c.id}>
              <div className="lab"><span>{c.code}</span>
                {c.weeklyGoalHours ? <span className="mono">{fmtH(h)} / {fmtH(c.weeklyGoalHours)} h</span>
                  : <span><span className="mono">{fmtH(h)} h</span> <span className="faint">· no goal</span></span>}</div>
              <div className={`bar-track ${c.weeklyGoalHours ? '' : 'no-goal'}`}><span style={{ width: `${pct}%`, background: c.color }} /></div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Quickly add hours studied today */
function LogTime() {
  const { run } = useData();
  const [course, setCourse] = useState('');
  const [hours, setHours] = useState(1);
  const submit = (e) => {
    e.preventDefault();
    run(() => api.post('/logs', { course, hours: Number(hours), date: todayIso() }), `${hours} h logged`);
  };
  return (
    <div className="panel">
      <div className="panel-head"><h2>Log study time</h2></div>
      <form className="inline" onSubmit={submit}>
        <label>Course<CourseSelect value={course} onChange={setCourse} required /></label>
        <label>Hours<input type="number" min="0.25" step="0.25" value={hours} onChange={(e) => setHours(e.target.value)} required /></label>
        <button className="btn primary" type="submit">Log time</button>
      </form>
    </div>
  );
}

export default function Dashboard() {
  const { courses, tasks, sessions } = useData();
  if (!courses.length) {
    return (
      <div className="view">
        <ConnectCalendars />
        <Connections aiOnly />
        <div className="panel">
          <h2>Or add your courses yourself</h2>
          <p className="muted">Once you have a course, add its assignments and exams. The assistant uses your deadlines and study time to suggest what to work on.</p>
          <p><Link className="btn" to="/courses">Add a course</Link></p>
        </div>
        <Tips />
      </div>
    );
  }
  const upcoming = tasks.filter((t) => { const n = daysUntil(t.dueDate); return !t.done && n >= 0 && n <= 14; });
  const todays = sessions.filter((s) => s.date === todayIso());
  const events = useCalendarEvents(todayIso(), todayIso());
  return (
    <div className="view">
      <Reminders />
      <div className="grid2">
        <div className="col">
          <Recommendations />
          <div className="panel">
            <div className="panel-head"><h2>Upcoming deadlines</h2><span className="note">Next 14 days</span></div>
            <div className="list">
              {upcoming.length ? upcoming.map((t) => <TaskRow key={t.id} task={t} />) : <p className="empty">Nothing due in the next two weeks.</p>}
            </div>
          </div>
        </div>
        <div className="col">
          <Progress />
          <div className="panel">
            <div className="panel-head"><h2>Today’s sessions</h2></div>
            <div className="list">
              {todays.length ? todays.map((s) => <SessionRow key={s.id} session={s} />)
                : <p className="empty">{events.length ? 'No study sessions yet today. Your calendar for today:' : 'No sessions today. Accept a recommendation or add one in Study Schedule.'}</p>}
              {/* Today's classes, work and meetings from connected calendars */}
              {events.map((ev) => (
                <div className="evt evt-row" key={ev.id} title={[ev.title, ev.location, ev.calendar].filter(Boolean).join(' · ')}>
                  <span className="t">{ev.start ? `${ev.start}${ev.end ? `–${ev.end}` : ''}` : 'All day'}</span>
                  <b data-no-translate>{ev.title}</b>
                  <span data-no-translate>{[ev.location, ev.calendar].filter(Boolean).join(' · ')}</span>
                </div>
              ))}
            </div>
          </div>
          <LogTime />
          <StudyStreak />
          <CardsDue />
          <Connections />
        </div>
      </div>
      <Tips />
    </div>
  );
}
/** Connections: StudyPilot in Claude / ChatGPT (one click), and the student's calendars */
function Connections({ aiOnly = false }) {
  const [grants] = useConnectedAI();
  const [hint, setHint] = useState('');
  const names = [...new Set((grants || []).map((g) => AI_APPS.find((a) => a.id === g.app)?.name || g.name))];
  return (
    <div className="panel conn-card">
      <div className="panel-head">
        <h2>{aiOnly ? 'Use StudyPilot in Claude & ChatGPT' : 'Connections'}</h2>
        <Link className="note conn-all" to="/connections">All connections <Icon name="arrow" size={12} /></Link>
      </div>
      <div className="conn-ai">
        <p className="muted small">{names.length
          ? <><Icon name="check" size={13} /> <b data-no-translate>{names.join(', ')}</b> can use your StudyPilot. Ask it “What should I study today?”</>
          : 'Ask Claude or ChatGPT about your deadlines, notes and papers, and let it plan sessions or make flashcards for you.'}</p>
        <AddToAI onHint={setHint} grants={grants} />
        {hint && <p className="ai-hint" role="status"><Icon name="info" size={14} /> {hint}</p>}
      </div>
      {!aiOnly && <ConnectCalendars compact bare />}
    </div>
  );
}

/** Flashcards to review today (hidden until the student has a deck) */
function CardsDue() {
  const [s, setS] = useState(null);
  useEffect(() => { api.get('/flashcards/summary').then(setS).catch(() => {}); }, []);
  if (!s?.decks) return null;
  const ready = s.due + Math.min(s.fresh, 20);
  return (
    <div className="panel cards-due">
      <span className="cards-due-icon"><Icon name="cards" size={18} /></span>
      <div>
        <b>{s.due ? `${s.due} flashcard${s.due === 1 ? '' : 's'} to review` : s.fresh ? `${s.fresh} new flashcard${s.fresh === 1 ? '' : 's'} to learn` : 'Flashcards: all caught up'}</b>
        <p className="muted small">{s.due || s.fresh ? 'A few minutes now keeps them from slipping away.' : 'Next reviews come back when they are due.'}</p>
      </div>
      {ready > 0 ? <Link className="btn primary sm" to="/flashcards?study=all">Study</Link> : <Link className="btn ghost sm" to="/flashcards">Open</Link>}
    </div>
  );
}
