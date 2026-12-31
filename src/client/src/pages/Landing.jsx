import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../icons.jsx';
import '../landing.css';
import { THEMES, useTheme } from '../lib/theme.jsx';
import { InstallButton, PhoneSoonLink } from '../lib/install.jsx';
import { LanguageSelect, t } from '../lib/i18n.jsx';

/** Adds the class "in" to every [data-reveal] element when it scrolls into view. */
function useReveal() {
  useEffect(() => {
    const items = document.querySelectorAll('[data-reveal]');
    if (!('IntersectionObserver' in window)) { items.forEach((el) => el.classList.add('in')); return undefined; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.15, rootMargin: '0px 0px -40px 0px' });
    items.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
}

/** Types out each message, waits, then moves to the next one. */
function useTyping(english, speed = 32, pause = 2200) {
  const [messages] = useState(() => english.map((m) => t(m)));
  const [i, setI] = useState(0);
  const [text, setText] = useState('');
  useEffect(() => {
    const full = messages[i];
    if (text.length < full.length) {
      const t = setTimeout(() => setText(full.slice(0, text.length + 1)), speed);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => { setText(''); setI((i + 1) % messages.length); }, pause);
    return () => clearTimeout(t);
  }, [text, i, messages, speed, pause]);
  return text;
}

/** Moves through steps of an animation (each with its own length in ms), then starts again. */
function useLoop(durations) {
  const [step, setStep] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => setStep((s) => (s + 1) % durations.length), durations[step]);
    return () => clearTimeout(t);
  }, [step, durations]);
  return step;
}

/** Types its text once, letter by letter, when it appears */
function Typer({ text: english, speed = 22 }) {
  const text = t(english);
  const [n, setN] = useState(0);
  useEffect(() => {
    if (n >= text.length) return undefined;
    const t = setTimeout(() => setN((v) => v + 1), speed);
    return () => clearTimeout(t);
  }, [n, text, speed]);
  return <>{text.slice(0, n)}{n < text.length && <span className="caret" />}</>;
}

const CHAT_STEPS = [700, 1900, 900, 650, 500, 500, 500, 2600, 3200];
const CHAT_CARDS = [
  { icon: 'check', title: 'Added exam', detail: 'Final exam · CIS 641 · due Sat, Dec 12 · 10 h' },
  { icon: 'calendar', title: 'Planned study session', detail: 'CIS 641 · Mon, Dec 7 · 19:00 · 2 h' },
  { icon: 'calendar', title: 'Planned study session', detail: 'CIS 641 · Wed, Dec 9 · 19:00 · 2 h' },
  { icon: 'calendar', title: 'Planned study session', detail: 'CIS 641 · Fri, Dec 11 · 19:00 · 2 h' },
];

/** The Ask AI chat, acted out: the student asks, the assistant adds things to the planner */
function ChatShowcase() {
  const step = useLoop(CHAT_STEPS);
  return (
    <div className="sc-window sc-chat" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Ask AI</span></div>
      <div className="sc-chat-body">
        {step >= 1 && (
          <div className="sc-user"><Typer key="u" text="Add my CIS 641 final on Dec 12 and plan three 2-hour sessions before it" speed={18} /></div>
        )}
        {step === 2 && <span className="thinking"><i /><i /><i /></span>}
        {step >= 3 && (
          <div className="sc-cards">
            {CHAT_CARDS.slice(0, Math.min(4, step - 2)).map((c, k) => (
              <div key={k} className="sc-card">
                <span className="sc-card-icon"><Icon name={c.icon} size={14} /></span>
                <span className="sc-card-text"><b>{c.title}</b><span>{c.detail}</span></span>
                <span className="sc-undo">Undo</span>
              </div>
            ))}
          </div>
        )}
        {step >= 7 && (
          <p className="sc-answer"><Typer text="Done! Your final is on Saturday, Dec 12, with three evening sessions before it. Want me to add one more this weekend?" speed={14} /></p>
        )}
      </div>
      <div className="sc-composer"><span>Ask anything, or attach your notes…</span><i><Icon name="send" size={13} /></i></div>
    </div>
  );
}

const NOTE_STEPS = [1400, 1900, 2300, 2600, 3400];

/** A notes page, acted out: the "/" menu, the AI writing, and the Notes AI panel editing the page */
function NotesShowcase() {
  const step = useLoop(NOTE_STEPS);
  return (
    <div className="sc-window sc-notes" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Notes · Sequence diagrams</span></div>
      <div className="sc-notes-body">
        <div className="sc-page">
          <div className="sc-cover" />
          <span className="sc-icon">🧠</span>
          <h4>Sequence diagrams</h4>
          <p className="sc-quote">Objects work together over time, one message after another.</p>
          <p className="sc-h">Key ideas</p>
          <ul><li><b>Lifeline:</b> one object over time</li><li><b>Message:</b> an arrow between objects</li></ul>
          {step === 1 && (
            <div className="sc-line">
              <span className="sc-slash">/</span>
              <div className="sc-menu">
                <p>✦ AI</p>
                <span className="on">❓ Practice quiz</span><span>🃏 Flashcards</span>
                <p>Basic blocks</p>
                <span>☑ To-do list</span><span>▦ Table</span>
              </div>
            </div>
          )}
          {step === 2 && (
            <div className="sc-ai">
              <div className="sc-ai-out">
                <b>Practice quiz</b>
                <Typer text="1. What does a lifeline show?  2. What is an activation bar?  3. When is a message asynchronous?" speed={16} />
              </div>
              <div className="sc-ai-bar"><img src="/logo.png" alt="" width={14} height={14} /><span>AI is writing…</span></div>
            </div>
          )}
          {step >= 3 && (
            <div className="sc-new">
              <p className="sc-h">Practice quiz</p>
              <ol><li>What does a lifeline show?</li><li>What is an activation bar?</li><li>When is a message asynchronous?</li></ol>
            </div>
          )}
        </div>
        <div className={`sc-panel ${step === 4 ? 'open' : ''}`}>
          <div className="sc-panel-head"><img src="/logo.png" alt="" width={14} height={14} /> Notes AI</div>
          <div className="sc-user small">Fix the formatting everywhere</div>
          <div className="sc-steps"><span>✓ Edited "Key ideas"</span><span>✓ Edited the quote</span><span>✓ Added a summary</span></div>
          <div className="sc-changes"><b>Edited the page · 3 changes</b><span>Show changes</span><span>↶ Undo</span></div>
        </div>
      </div>
    </div>
  );
}

const CODE_STEPS = [1500, 1700, 900, 1100, 3600];
const STORE_URL = 'https://apps.microsoft.com/detail/9PJZX6KSS8TH';

/** A code block in a note, acted out: the AI suggests a line, Tab accepts it, Run shows the output */
function CodeShowcase() {
  const step = useLoop(CODE_STEPS);
  const k = (t) => <span className="tk-k">{t}</span>;
  const f = (t) => <span className="tk-f">{t}</span>;
  const n = (t) => <span className="tk-n">{t}</span>;
  const str = (t) => <span className="tk-s">{t}</span>;
  return (
    <div className="sc-window sc-code" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Notes · Algorithms practice</span></div>
      <div className="sc-code-body">
        <div className="sc-tree">
          <p>Folders</p>
          <span className="g">▾ 📁 Midterm prep</span>
          <span className="i">🧠 Sequence diagrams</span>
          <span className="i">📘 Exam 2 study guide</span>
          <p>Courses</p>
          <span className="g"><i style={{ background: '#2383e2' }} />CIS 641</span>
          <span className="i on">💻 Algorithms practice</span>
          <span className="g"><i style={{ background: '#2f9e6f' }} />STA 610</span>
          <span className="i">📊 Hypothesis tests</span>
        </div>
        <div className="sc-code-page">
          <h4>💻 Algorithms practice</h4>
          <div className="sc-block">
            <div className="sc-block-bar">
              <span className="sc-lang">Python ▾</span>
              <span className={`sc-run ${step === 3 ? 'press' : ''}`}>▷ Run</span>
            </div>
            <pre>
              {k('def')} {f('average')}(scores):{'\n'}
              {'    '}{k('return')} {f('sum')}(scores) / {f('len')}(scores){'\n'}
              {'\n'}
              grades = [{n('88')}, {n('72')}, {n('95')}, {n('61')}]{'\n'}
              {f('print')}({str('"average:"')}, average(grades)){'\n'}
              {step === 1 && <span className="tk-ghost">print("best:", max(grades))<em>Tab</em></span>}
              {step >= 2 && <span className={step === 2 ? 'tk-new' : ''}>{f('print')}({str('"best:"')}, {f('max')}(grades))</span>}
            </pre>
          </div>
          {step === 3 && <div className="sc-out run">Running…</div>}
          {step === 4 && <div className="sc-out"><Typer text={'average: 79.0\nbest: 95'} speed={30} /></div>}
        </div>
      </div>
    </div>
  );
}

const DB_STEPS = [1900, 1100, 1900, 2700, 2700];
const TAG = { gray: ['rgba(120,119,116,.16)', '#5b5953'], blue: ['rgba(11,110,153,.15)', '#0f4f73'], green: ['rgba(15,123,108,.16)', '#1c5e51'], orange: ['rgba(217,115,13,.18)', '#8a4b0c'], purple: ['rgba(105,64,165,.15)', '#4f3184'], red: ['rgba(224,62,62,.15)', '#9b2727'], yellow: ['rgba(223,171,1,.22)', '#7a5d00'] };
const Tg = ({ c, children }) => <span className="sc-tag" style={{ background: TAG[c][0], color: TAG[c][1] }}>{children}</span>;
const DB_ROWS = [
  ['Use case diagram', 'doing', 'Tue, Dec 1', ['CIS 641', 'blue']],
  ['Quiz 4: regression', 'todo', 'Sun, Nov 29', ['STA 610', 'purple']],
  ['Midterm', 'todo', 'Dec 9', ['CIS 678', 'orange']],
  ['Lab 5: image filters', 'doing', 'Dec 6', ['CIS 663', 'purple']],
  ['Read chapter 7', 'done', 'Wed, Nov 25', ['CIS 678', 'orange']],
];
// Two weeks, Sun Nov 22 to Sat Dec 5 (today is the 27th)
const CAL_DAYS = [[22], [23], [24], [25, 'Read chapter 7'], [26], [27], [28], [29, 'Quiz 4: regression'], [30], [1, 'Use case diagram'], [2], [3, 'Problem set 4'], [4], [5]];
const STATUS = { todo: ['Not started', 'gray'], doing: ['In progress', 'blue'], done: ['Done', 'green'] };

/** A database, acted out: a card dragged across the board, then the same rows as a table and a calendar */
function DatabaseShowcase() {
  const step = useLoop(DB_STEPS);
  const moved = step >= 2;
  const rows = DB_ROWS.map((r) => (r[0] === 'Quiz 4: regression' && moved ? [r[0], 'done', r[2], r[3]] : r));
  const view = step === 3 ? 'table' : step === 4 ? 'calendar' : 'board';
  const status = (k) => <span className="sc-status" style={{ background: TAG[STATUS[k][1]][0], color: TAG[STATUS[k][1]][1] }}><i />{t(STATUS[k][0])}</span>;
  return (
    <div className="sc-window sc-db" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Notes · Assignment tracker</span></div>
      <div className="sc-db-body">
        <h4>📚 {t('Assignment tracker')}</h4>
        <div className="sc-db-tabs">
          <span className={view === 'table' ? 'on' : ''}>▤ {t('Table')}</span>
          <span className={view === 'board' ? 'on' : ''}>▥ {t('Board')}</span>
          <span className={view === 'calendar' ? 'on' : ''}>▦ {t('Calendar')}</span>
          <b>+ {t('New')}</b>
        </div>
        {view === 'board' && (
          <div className="sc-cols">
            {['todo', 'doing', 'done'].map((k) => (
              <div key={k} className={`sc-col ${step === 1 && k === 'done' ? 'over' : ''}`}>
                <div className="sc-col-head">{status(k)}<span>{rows.filter((r) => r[1] === k).length}</span></div>
                {rows.filter((r) => r[1] === k).map((r) => (
                  <div key={r[0]} className={`sc-dcard ${r[0] === 'Quiz 4: regression' && step === 1 ? 'lift' : ''} ${r[0] === 'Quiz 4: regression' && step === 2 ? 'land' : ''}`}>
                    <b>{r[0]}</b>
                    <span className="sc-dmeta">{r[2]} <Tg c={r[3][1]}>{r[3][0]}</Tg></span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {view === 'table' && (
          <div className="sc-dtable">
            <div className="sc-dtr head"><span>Aa {t('Name')}</span><span>◉ {t('Status')}</span><span>▦ {t('Due')}</span><span>▾ {t('Course')}</span></div>
            {rows.map((r) => (
              <div key={r[0]} className="sc-dtr"><span><b>{r[0]}</b></span><span>{status(r[1])}</span><span>{r[2]}</span><span><Tg c={r[3][1]}>{r[3][0]}</Tg></span></div>
            ))}
          </div>
        )}
        {view === 'calendar' && (
          <div className="sc-dcal">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d} className="wd">{d}</span>)}
            {CAL_DAYS.map(([label, item], i) => (
              <span key={i} className={`d ${i === 5 ? 'today' : ''} ${i >= 9 ? 'next' : ''}`}><em>{label}</em>{item && <i>{item}</i>}</span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

const TOGETHER_STEPS = [1500, 2600, 2300, 2100, 2900];

/** Two classmates on one page: a live cursor typing, a comment thread, and the Inbox */
function TogetherShowcase() {
  const step = useLoop(TOGETHER_STEPS);
  return (
    <div className="sc-window sc-team" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Notes · Midterm study guide</span>
        <span className="sc-faces"><i style={{ background: '#d6336c' }}>A</i><i style={{ background: '#e03131' }}>S</i><i style={{ background: '#2f9e44' }}>O</i></span>
      </div>
      <div className="sc-team-body">
        <div className="sc-page">
          <span className="sc-icon solo">🧠</span>
          <h4>{t('Midterm study guide')}</h4>
          <p className="sc-h">{t('Gradient descent')}</p>
          <p>{t('Step against the gradient, one batch at a time.')}</p>
          <p className="sc-call">💡 <span>{t('Start the learning rate at 1e-3.')}{step >= 1 && <> <Typer text="Adam is a safe default." speed={45} /></>}<span className="sc-peer"><em>Sara</em></span></span></p>
          <p className="sc-h">{t('Bias vs. variance')}</p>
          <p><span className={`sc-mark ${step >= 2 ? 'on' : ''}`}>{t('Underfitting')}</span> {t('means high bias; overfitting means high variance.')}</p>
        </div>
        <div className={`sc-panel ${step >= 2 ? 'open' : ''}`}>
          <div className="sc-panel-head">💬 {t('Comments')}</div>
          <div className="sc-thread">
            <span className="q">{t('Underfitting')}</span>
            <p><i style={{ background: '#e03131' }}>S</i><span><b>Sara</b> {t('Add the learning-curve plot here?')}</span></p>
            {step >= 3 && <p className="reply"><i style={{ background: '#d6336c' }}>A</i><span><b>{t('You')}</b> {t('Yes! I’ll paste it tonight.')}</span></p>}
          </div>
        </div>
        {step === 4 && (
          <div className="sc-toast">
            <b>🔔 {t('Inbox')}</b>
            <span><i style={{ background: '#2f9e44' }}>O</i>{t('Omar suggested changes')} · <u>{t('Review')}</u></span>
            <span><i style={{ background: '#7048e8' }}>M</i>{t('Maya accepted your invitation')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

const BB_STEPS = [1400, 1600, 700, 700, 700, 700, 2600];
const BB_ITEMS = [
  ['CIS 641', '#2383e2', 'Homework 5', 'Assignment', 'Thu'],
  ['MATH 201', '#e0782e', 'Midterm exam', 'Exam', 'Jan 20'],
  ['STA 610', '#2f9e6f', 'Quiz 4: regression', 'Quiz', 'Fri'],
  ['CIS 641', '#2383e2', 'Final project report', 'Project', 'Dec 22'],
];

/** Import from Blackboard: paste the link, then the deadlines arrive one by one */
function BlackboardShowcase() {
  const step = useLoop(BB_STEPS);
  const link = 'https://mybb.gvsu.edu/…/learn.ics';
  return (
    <div className="sc-window sc-bb" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Courses</span></div>
      <div className="sc-bb-body">
        <div className="sc-bb-card">
          <span className="sc-bb-logo"><Icon name="link" size={16} /></span>
          <span className="sc-bb-text"><b>{step >= 2 ? t('Connected to Blackboard') : t('Import everything from Blackboard')}</b>
            <em>{step >= 2 ? t('{n} deadlines · updated just now', { n: Math.min(step - 1, 4) }) : t('Paste your calendar link')}</em></span>
        </div>
        {step < 2 && (
          <div className="sc-bb-paste">
            <span className="sc-bb-input">{step >= 1 ? link : <i className="sc-bb-caret" />}</span>
            <span className={`sc-bb-btn ${step === 1 ? 'press' : ''}`}>{t('Import my courses')}</span>
          </div>
        )}
        <div className="sc-bb-list">
          {BB_ITEMS.map(([code, color, title, type, due], k) => step >= k + 2 && (
            <div key={title} className="sc-bb-item">
              <i style={{ background: color }} />
              <span><b>{code}</b> · {t(title)}</span>
              <em className={`sc-bb-type t-${type.toLowerCase()}`}>{t(type)}</em>
              <span className="sc-bb-due">{t(due)}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const PEOPLE_STEPS = [1600, 1800, 2200, 2800];
const PEOPLE = [
  { n: 'Sara Lee', c: '#e03131', m: 'Computer Science · Junior', r: 'In CIS 641 with you' },
  { n: 'Omar Haddad', c: '#2f9e44', m: 'Data Science · Senior', r: 'In Team X' },
  { n: 'Maya Chen', c: '#7048e8', m: 'Biology · Sophomore', r: '2 mutual contacts' },
];

/** People: suggestions from your school, a request, and the answer */
function PeopleShowcase() {
  const step = useLoop(PEOPLE_STEPS);
  return (
    <div className="sc-window sc-people" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">People</span></div>
      <div className="sc-people-body">
        <div className="sc-me"><i style={{ background: '#2383e2' }}>A</i><span><b>Ali Belhrak</b><em>{t('Computer Science · Graduate · Grand Valley State University')}</em></span></div>
        <p className="sc-people-h">✦ {t('People you may know')}</p>
        <div className="sc-people-grid">
          {PEOPLE.map((p, k) => {
            const state = k === 0 ? (step >= 3 ? 'contact' : step >= 1 ? 'sent' : 'add') : 'add';
            return (
              <div key={p.n} className={`sc-person ${k === 0 && step === 1 ? 'press' : ''}`}>
                <i style={{ background: p.c }}>{p.n[0]}</i>
                <b>{p.n}</b>
                <em>{t(p.m)}</em>
                <span className="sc-why">{t(p.r)}</span>
                <span className={`sc-add ${state}`}>{state === 'contact' ? `✓ ${t('Contact')}` : state === 'sent' ? t('Requested') : `+ ${t('Add')}`}</span>
              </div>
            );
          })}
        </div>
        {step >= 2 && (
          <div className="sc-toast">
            <b>🔔 {t('Inbox')}</b>
            {step === 2
              ? <span><i style={{ background: '#e03131' }}>S</i>{t('Email sent to Sara: Ali wants to add you')}</span>
              : <span><i style={{ background: '#e03131' }}>S</i>{t('Sara accepted your request')} · <u>{t('Invite to a group')}</u></span>}
          </div>
        )}
      </div>
    </div>
  );
}

const AI_LINES = [
  'Spend more time on CIS 678: your Midterm exam is in 3 days.',
  'You have studied 2 h, but this exam needs about 10 h.',
  'Suggested plan: 3 sessions this week, 8 h in total.',
];

/** A small, animated picture of the real app, drawn with HTML so it follows the theme. */
function AppPreview() {
  const typed = useTyping(AI_LINES);
  return (
    <div className="preview" data-reveal>
      <div className="pv-window">
        <div className="pv-bar">
          <span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" />
          <span className="pv-url">ai-study-assistant · Dashboard</span>
        </div>
        <div className="pv-body">
          <div className="pv-side">
            <div className="pv-ws"><span className="pv-avatar">A</span><span className="pv-ws-text"><b>Ali's Study Space</b><em>ali@mail.gvsu.edu</em></span></div>
            {[['search', 'Search'], ['bell', 'Inbox', 2], ['home', 'Dashboard', 3], ['book', 'Courses'], ['check', 'Assignments & Exams', 4],
              ['calendar', 'Study Schedule'], ['clip', 'Materials'], ['note', 'Notes'], ['users', 'Study groups'], ['mail', 'Messages', 1], ['user', 'People'], ['chat', 'Ask AI']].map(([icon, label, n]) => (
              <div key={label} className={`pv-nav ${label === 'Dashboard' ? 'on' : ''}`}><Icon name={icon} size={14} /><span className="pv-nav-label">{t(label)}</span>{n && <span className="pv-count">{n}</span>}</div>
            ))}
            <p className="pv-label">{t('My courses')}</p>
            {[['CIS 641', '#2383e2'], ['CIS 678', '#e0782e'], ['STA 610', '#2f9e6f']].map(([c, col]) => (
              <div key={c} className="pv-course"><i style={{ background: col }} />{c}</div>
            ))}
          </div>
          <div className="pv-main">
            <p className="pv-hello"><span className="pv-hello-icon">🧭</span>Good afternoon, Ali</p>
            <div className="pv-grid">
              <div className="pv-card pv-ai">
                <div className="pv-head"><b>What to study next</b><span className="pv-tag">✦ AI</span></div>
                <p className="pv-typed">{typed}<span className="caret" /></p>
                <div className="pv-meter"><span /></div>
                <div className="pv-plan"><em>Wed · 2.75 h</em><em>Thu · 2.75 h</em><em>Fri · 2.5 h</em></div>
                <div className="pv-actions"><span className="pv-btn">Accept and add to schedule</span><span className="pv-ghost">Dismiss</span></div>
              </div>
              <div className="pv-card">
                <b>Study progress</b>
                {[['CIS 641', 58, '#2383e2'], ['CIS 678', 25, '#e0782e'], ['STA 610', 50, '#2f9e6f']].map(([c, w, col], k) => (
                  <div key={c} className="pv-prog">
                    <span>{c}</span>
                    <div><i style={{ width: `${w}%`, background: col, animationDelay: `${0.5 + k * 0.15}s` }} /></div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div className="pv-float f1"><Icon name="check" size={16} /> 3 sessions added to your schedule</div>
      <div className="pv-float f2"><span className="pulse-dot" /> Midterm exam · in 3 days</div>
    </div>
  );
}

/* ---------- Papers: a notebook that answers only from your papers ---------- */
const PAPER_STEPS = [1500, 1900, 2300, 3200];
function PapersShowcase() {
  const step = useLoop(PAPER_STEPS);
  return (
    <div className="sc-window sc-papers" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">Papers › Notebook</span></div>
      <div className="sc-papers-body">
        <div className="sc-paper-list">
          {['Attention Is All You Need', 'BERT: Pre-training of Deep Bidirectional Transformers', 'An Image is Worth 16x16 Words'].map((n, k) => (
            <span key={n} className={`sc-paper ${k < 2 ? 'on' : ''}`}><i>📄</i>{n}</span>
          ))}
        </div>
        <div className="sc-nb">
          {step >= 1 && <p className="sc-nb-q">{t('How is BERT different from the original Transformer?')}</p>}
          {step >= 2 && (
            <p className="sc-nb-a">
              {t('BERT keeps only the encoder of the Transformer')} <b className={`sc-cite ${step >= 3 ? 'press' : ''}`}>1</b>{' '}
              {t('and trains it to fill in masked words, reading the text in both directions')} <b className="sc-cite">2</b>.
            </p>
          )}
          {step >= 3 && (
            <div className="sc-pdf">
              <span className="sc-pdf-h">BERT · {t('Page')} 3</span>
              <span className="sc-pdf-line" /><span className="sc-pdf-line mark" /><span className="sc-pdf-line short" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- StudyPilot inside Claude / ChatGPT ---------- */
const MCP_STEPS = [1400, 1700, 1500, 3400];
function ConnectorShowcase() {
  const step = useLoop(MCP_STEPS);
  return (
    <div className="sc-window sc-mcp" aria-hidden="true">
      <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">{t('Your AI app')}</span></div>
      <div className="sc-mcp-body">
        <p className="sc-mcp-q">{t("What's due this week? Plan two study sessions for it.")}</p>
        {step >= 1 && <span className="sc-mcp-tool"><i>✦</i>StudyPilot · get_deadlines <em>✓</em></span>}
        {step >= 2 && <span className="sc-mcp-tool"><i>✦</i>StudyPilot · add_study_session ×2 <em>✓</em></span>}
        {step >= 3 && (
          <div className="sc-mcp-a">
            <p>{t('You have 2 things due:')}</p>
            <ul>
              <li><b>Quiz 4: regression</b> · STA 610 · {t('Tue')}</li>
              <li><b>Use case diagram</b> · CIS 641 · {t('Thu')}</li>
            </ul>
            <p>{t('I added sessions on Monday at 19:00 and Wednesday at 18:00 to your StudyPilot schedule.')}</p>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- Tour: every page of the app, as real screenshots ---------- */
const TOUR = [
  { id: 'dashboard', icon: 'home', label: 'Dashboard', text: 'What to study next with a ready plan, hours this week for each course, today\'s sessions and what is due soon.' },
  { id: 'connections', icon: 'link', label: 'Connections', text: 'Add StudyPilot to Claude, ChatGPT, Cursor or VS Code in one click. Calendars and Zoom are here too.' },
  { id: 'courses', icon: 'book', label: 'Courses', text: 'Every course with its weekly goal, open tasks, hours this week and materials.' },
  { id: 'tasks', icon: 'check', label: 'Assignments & Exams', text: 'One list of every deadline, with its type, priority and the hours it needs.' },
  { id: 'schedule', icon: 'calendar', label: 'Study Schedule', text: 'Plan sessions on a week calendar, drag them to another day, and see deadlines and classes on the same week.' },
  { id: 'focus', icon: 'target', label: 'Focus timer', text: 'A full-screen Pomodoro timer with clock styles and backgrounds. Focus time is added to your hours.' },
  { id: 'materials', icon: 'clip', label: 'Materials', text: 'The files and links for each course in one place.' },
  { id: 'notes', icon: 'note', label: 'Notes', text: 'Notion-style pages with folders, covers and an outline on the side for long pages.' },
  { id: 'notes-ai', icon: 'spark', label: 'AI in notes', text: 'Select text to improve, shorten, explain or translate it, or ask the Notes AI to change the page for you.' },
  { id: 'databases', icon: 'database', label: 'Databases', text: 'Track assignments as a table, a board, a calendar or a gallery.' },
  { id: 'code', icon: 'play', label: 'Code', text: 'Python, JavaScript, SQL and HTML that run right inside your notes.' },
  { id: 'flashcards', icon: 'cards', label: 'Flashcards', text: 'Cards made by the AI from your pages, reviewed with spaced repetition.' },
  { id: 'exams', icon: 'quiz', label: 'Practice exams', text: 'Timed exams written from your material, graded, with the topics you miss most.' },
  { id: 'papers', icon: 'library', label: 'Papers', text: 'A paper library with citations, and a notebook that answers only from the papers you pick.' },
  { id: 'groups', icon: 'users', label: 'Study groups', text: 'A group chat, shared deadlines and pages, and Zoom meetings for your team.' },
  { id: 'people', icon: 'user', label: 'People', text: 'Your profile, classmates you may know, contacts and private messages.' },
  { id: 'chat', icon: 'chat', label: 'Ask AI', text: 'A study coach that knows your semester, reads whole files and adds things for you.' },
];

function Tour() {
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const boxRef = useRef(null);
  const [seen, setSeen] = useState(false);
  // start moving only when the section is on screen; stop for good once the visitor picks a tab
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.3 });
    if (boxRef.current) io.observe(boxRef.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (paused || !seen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const id = setTimeout(() => setAt((a) => (a + 1) % TOUR.length), 5000);
    return () => clearTimeout(id);
  }, [at, paused, seen]);
  const cur = TOUR[at];
  return (
    <div className="tour" ref={boxRef}>
      <div className="tour-tabs" role="tablist" aria-label={t('Pages of the app')}>
        {TOUR.map((s, k) => (
          <button key={s.id} type="button" role="tab" aria-selected={k === at} className={k === at ? 'on' : ''}
            onClick={() => { setAt(k); setPaused(true); }}>
            <Icon name={s.icon} size={14} />{t(s.label)}
          </button>
        ))}
      </div>
      <figure className="tour-shot">
        <div className="pv-bar"><span className="pv-dot" /><span className="pv-dot" /><span className="pv-dot" /><span className="pv-url">studypilot · {t(cur.label)}</span></div>
        <img key={cur.id} src={`/tour/${cur.id}.webp`} alt={`${t(cur.label)}: ${t(cur.text)}`} width={1440} height={900} loading="lazy" decoding="async" />
        {!paused && seen && <span className="tour-progress" key={`p${at}`} />}
      </figure>
      <p className="tour-cap"><b>{t(cur.label)}.</b> {t(cur.text)}</p>
      {/* the next picture loads early so switching is instant */}
      <link rel="prefetch" href={`/tour/${TOUR[(at + 1) % TOUR.length].id}.webp`} />
    </div>
  );
}

const FEATURES = [
  { icon: 'book', title: 'Courses with weekly goals', text: 'Add each course, with an optional goal of hours a week, and watch it fill up as you log time.' },
  { icon: 'check', title: 'Assignments & exams', text: 'Keep every deadline in one list with its type, priority and the hours it needs.' },
  { icon: 'calendar', title: 'Weekly study schedule', text: 'Plan study sessions on a calendar, see deadlines on the same week, and tick sessions off.' },
  { icon: 'note', title: 'Notes, like Notion', text: 'Pages and sub-pages with headings, to-dos, tables, covers and pictures. AI is built right into the page.', hot: true },
  { icon: 'chat', title: 'Ask AI', text: 'A study coach that knows your deadlines and notes, reads whole PDFs and slide decks, and adds exams and sessions for you.', hot: true },
  { icon: 'spark', title: 'AI recommendations', text: 'Get told which course to focus on next, with a ready-made plan you can accept in one click.' },
  { icon: 'database', title: 'Databases', text: 'Track assignments or readings as a table, a board you drag cards across, a calendar or a gallery.', hot: true },
  { icon: 'users', title: 'Study groups', text: 'A group chat, shared deadlines and pages, and Zoom meetings. Classmates join when they accept your invitation.', hot: true },
  { icon: 'link', title: 'Import your calendars', text: 'Blackboard, Canvas, Google Calendar, Outlook or Apple Calendar: deadlines are added, classes and work show in your schedule, and everything stays up to date.', hot: true },
  { icon: 'user', title: 'People', text: 'A profile, classmates from your school you may know, and contacts you can invite to a group in one click.' },
  { icon: 'mail', title: 'Messages', text: 'Private chats with classmates. People who aren’t your contacts send a request, by email too, that you accept or delete.', hot: true },
  { icon: 'comment', title: 'Comments & suggested edits', text: 'Edit pages together live, talk about any sentence, and review suggestions before they change your page.' },
  { icon: 'play', title: 'Code that runs', text: 'Write Python, JavaScript, SQL or HTML in your notes and run it right there, with VS Code shortcuts and AI completions.' },
  { icon: 'folder', title: 'Folders and course groups', text: 'Pages sort themselves by course. Drag them into your own folders, like "Midterm prep".' },
  { icon: 'trash', title: 'Trash with Undo', text: 'Deleted something by mistake? Undo it at once, or restore it from the Trash for 30 days.' },
  { icon: 'library', title: 'Papers & notebook', text: 'A library for research papers with citations, and a notebook that answers only from the papers you pick, citing the page.', hot: true },
  { icon: 'quiz', title: 'Practice exams', text: 'The AI writes a timed exam from your notes or files, grades it, and shows the topics you miss most.', hot: true },
  { icon: 'cards', title: 'Flashcards', text: 'Make cards from any page with AI, then review them with spaced repetition: Again, Hard, Good or Easy.' },
  { icon: 'target', title: 'Focus timer', text: 'A full-screen Pomodoro timer with clock styles and backgrounds. Focus time counts toward your study hours.' },
  { icon: 'spark', title: 'Works in Claude & ChatGPT', text: 'Add StudyPilot to Claude, ChatGPT, Cursor or VS Code in one click, and ask about your deadlines and notes from there.', hot: true },
  { icon: 'list', title: 'On this page', text: 'Long notes and pages get an outline on the side, like Notion, with a one-line AI summary of each section.' },
];

const STEPS = [
  { n: '1', who: 'Rules', title: 'Find the study gap', text: 'For every task due in the next 14 days.', code: 'gap = needed − studied − planned' },
  { n: '2', who: 'Rules', title: 'Rank and plan', text: 'By deadline, priority and task type. The top 3 get a plan.', code: 'sessions of up to 2 h' },
  { n: '3', who: 'LLM', title: 'Explain it', text: 'A language model writes a short, friendly message from those numbers.', code: 'any LLM · rule-based fallback' },
  { n: '4', who: 'You', title: 'Accept or dismiss', text: 'Accepting puts the sessions straight into your schedule.', code: 'one click' },
];

/** The four-square Windows logo (drawn, not an image) */
function WinLogo() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" className="win-logo">
      <rect x="0" y="0" width="7.4" height="7.4" fill="#f25022" /><rect x="8.6" y="0" width="7.4" height="7.4" fill="#7fba00" />
      <rect x="0" y="8.6" width="7.4" height="7.4" fill="#00a4ef" /><rect x="8.6" y="8.6" width="7.4" height="7.4" fill="#ffb900" />
    </svg>
  );
}

/** Top-bar links: show as many as fit (in order), never squeeze or cut one. Re-checks when the width or the words change. */
function useFitLinks() {
  const ref = useRef(null);
  useEffect(() => {
    const nav = ref.current;
    if (!nav) return undefined;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const links = [...nav.children];
        links.forEach((a) => { a.hidden = false; });
        for (let i = links.length - 1; i >= 0 && nav.scrollWidth > nav.clientWidth + 1; i -= 1) links[i].hidden = true;
      });
    };
    const ro = new ResizeObserver(fit);
    ro.observe(nav.parentElement);
    const mo = new MutationObserver(fit);
    mo.observe(nav, { subtree: true, characterData: true, childList: true });
    fit();
    return () => { ro.disconnect(); mo.disconnect(); cancelAnimationFrame(frame); };
  }, []);
  return ref;
}

export default function Landing() {
  const linksRef = useFitLinks();
  useReveal();
  const { theme, setTheme, resolved } = useTheme();
  const [scrolled, setScrolled] = useState(false);
  const isDark = resolved === 'dark' || resolved === 'midnight';

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <div className="landing">
      <header className={`lp-nav ${scrolled ? 'scrolled' : ''}`}>
        <div className="lp-wrap lp-nav-in">
          <a className="lp-brand" href="#top"><img src="/logo.png" alt="" width={30} height={30} style={{ display: 'block' }} />Study Assistant</a>
          <nav className="lp-links" ref={linksRef}>
            <a href="#tour">Tour</a>
            <a href="#features">Features</a>
            <a href="#ask-ai">Ask AI</a>
            <a href="#notes">Notes</a>
            <a href="#databases">Databases</a>
            <a href="#together">Together</a>
            <a href="#blackboard">Calendars</a>
            <a href="#people">People</a>
            <a href="#papers">Papers</a>
            <a href="#connections">Claude &amp; ChatGPT</a>
            <a href="#code">Code</a>
            <a href="#how">How the AI works</a>
            <a href="#themes">Themes</a>
          </nav>
          <div className="lp-cta">
            <LanguageSelect />
            <button className="icon-btn" type="button" onClick={() => setTheme(isDark ? 'light' : 'dark')}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}><Icon name={isDark ? 'sun' : 'moon'} /></button>
            <InstallButton />
            <Link className="btn ghost" to="/login">Sign in</Link>
            <Link className="btn primary" to="/signup">Get started</Link>
          </div>
        </div>
      </header>

      <section className="hero lp-wrap" id="top">
        <div className="hero-glow" aria-hidden="true" />
        <a className="eyebrow new-pill" href="#connections" data-reveal><b>New</b><span>{t('Use it from Claude & ChatGPT · Papers · Focus timer')}</span><Icon name="arrow" size={13} /></a>
        <h1 data-reveal>Know exactly<br /><span className="grad">what to study next.</span></h1>
        <p className="hero-sub" data-reveal>
          Courses, deadlines, study sessions, notes and an AI study coach in one place. The assistant looks at what is due
          and how much you have studied, then builds you a plan.
        </p>
        <div className="hero-cta" data-reveal>
          <Link className="btn primary lg" to="/signup">Get started, it's free <Icon name="arrow" size={16} /></Link>
          <Link className="btn lg" to="/login">Sign in</Link>
        </div>
        <div className="hero-where" data-reveal>
          <Link to="/signup" title="Use it in your browser: create a free account"><Icon name="monitor" size={15} /> Web</Link>
          <PhoneSoonLink />
          <a href={STORE_URL} target="_blank" rel="noopener noreferrer"><WinLogo /> Microsoft Store</a>
          <button type="button" className="where-link" title="Choose your language"
            onClick={(e) => { e.stopPropagation(); window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(() => document.querySelector('.lp-cta .lang-menu .lang-btn')?.click(), 250); }}>
            <Icon name="globe" size={15} /> 6 languages
          </button>
        </div>
        <AppPreview />
      </section>

      <section className="lp-section lp-wrap" id="tour">
        <div className="lp-head" data-reveal>
          <span className="eyebrow">{t('Take the tour')}</span>
          <h2>{t('See every page of StudyPilot.')}</h2>
          <p className="muted">{t('Real screens with sample data. Click any page, or let it play.')}</p>
        </div>
        <div data-reveal><Tour /></div>
      </section>

      <section className="lp-section lp-wrap" id="features">
        <div className="lp-head" data-reveal>
          <span className="eyebrow">Everything in one place</span>
          <h2>Stop juggling five apps.</h2>
          <p className="muted">Due dates in the LMS, study time in a planner, notes in a folder, hours studied nowhere. Not anymore.</p>
        </div>
        <div className="features">
          {FEATURES.map((f, k) => (
            <article key={f.title} className={`feature ${f.hot ? 'hot' : ''}`} data-reveal style={{ transitionDelay: `${(k % 3) * 0.08}s` }}>
              <span className="f-icon"><Icon name={f.icon} size={20} /></span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="lp-section lp-wrap showcase" id="ask-ai">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="chat" size={14} /> Ask AI</span>
          <h2>A study coach that does the work for you.</h2>
          <p className="muted">It knows your courses, deadlines, hours and notes, so its answers are about your semester, not anyone's.</p>
          <ul className="sc-list">
            <li><Icon name="check" size={16} /><span><b>Adds things for you.</b> "Add my final on Dec 12 and plan three sessions": done, each with an Undo button.</span></li>
            <li><Icon name="file" size={16} /><span><b>Reads whole files.</b> Drop in a 200-page PDF, a slide deck, Word or Excel file and ask about any part: it tells you which page or slide the answer is on.</span></li>
            <li><Icon name="spark" size={16} /><span><b>Turns them into study tools.</b> "Quiz me on the whole deck" or "summarize chapter 4" covers the file from start to end.</span></li>
            <li><Icon name="mic" size={16} /><span><b>Talk to it.</b> Dictate a question, or use Voice mode to hear the answers.</span></li>
            <li><Icon name="history" size={16} /><span><b>Remembers.</b> Every chat is saved, with tables, code and quizzes when you need them.</span></li>
            <li><Icon name="refresh" size={16} /><span><b>Always answers.</b> When the main AI is busy, StudyPilot tries again and switches to a backup AI by itself.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><ChatShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase flip" id="papers">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="library" size={14} /> {t('Papers & study tools')}</span>
          <h2>{t('Answers from your papers, not from the internet.')}</h2>
          <p className="muted">{t('Keep your readings in one library, and turn your notes into exams and flashcards.')}</p>
          <ul className="sc-list">
            <li><Icon name="library" size={16} /><span><b>{t('Paper library:')}</b> {t('add a paper by DOI, arXiv id or PDF, highlight it, and copy its citation in APA, IEEE, MLA or BibTeX.')}</span></li>
            <li><Icon name="chat" size={16} /><span><b>{t('Notebook:')}</b> {t('pick a few papers and ask. The answer uses only those papers, and every number opens the PDF at the right page.')}</span></li>
            <li><Icon name="quiz" size={16} /><span><b>{t('Practice exams:')}</b> {t('timed, graded by the AI, with the topics you miss most.')}</span></li>
            <li><Icon name="cards" size={16} /><span><b>{t('Flashcards:')}</b> {t('made from any page, reviewed with spaced repetition.')}</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><PapersShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase" id="connections">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="spark" size={14} /> {t('Connections')}</span>
          <h2>{t('Use StudyPilot from Claude and ChatGPT.')}</h2>
          <p className="muted">{t('Already chatting with another AI? Connect StudyPilot to it and it can see your planner too.')}</p>
          <ul className="sc-list">
            <li><Icon name="link" size={16} /><span><b>{t('One click:')}</b> {t('Add to Claude, ChatGPT, Cursor or VS Code from Connections in the sidebar. The button turns into Remove once it is connected.')}</span></li>
            <li><Icon name="calendar" size={16} /><span><b>{t('It works with your data:')}</b> {t('deadlines, schedule, notes, papers and flashcards. It can add tasks and study sessions, and write notes.')}</span></li>
            <li><Icon name="shield" size={16} /><span><b>{t('You stay in control:')}</b> {t('you approve each app when you sign in, and you can remove it any time.')}</span></li>
            <li><Icon name="calendar" size={16} /><span><b>{t('Calendars and Zoom')}</b> {t('are in the same Connections page.')}</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><ConnectorShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase flip" id="notes">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="note" size={14} /> Notes</span>
          <h2>Notes like Notion, with AI inside.</h2>
          <p className="muted">Write lecture notes and study guides in a clean editor, then let the AI turn them into quizzes, flashcards and summaries.</p>
          <ul className="sc-list">
            <li><Icon name="plus" size={16} /><span><b>Type /</b> for headings, to-dos, tables, code, quotes and pictures. Pages can hold sub-pages.</span></li>
            <li><Icon name="image" size={16} /><span><b>Make it yours</b> with an emoji, a gradient cover or your own photo.</span></li>
            <li><Icon name="spark" size={16} /><span><b>Select text</b> to improve, shorten, explain or translate it, or press Ctrl+J to ask for anything.</span></li>
            <li><Icon name="undo" size={16} /><span><b>Notes AI</b> chats beside your page and edits it for you, step by step, with one-click Undo.</span></li>
            <li><Icon name="folder" size={16} /><span><b>Stay organized:</b> pages group by course, and you can drag them into your own folders.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><NotesShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase" id="databases">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="database" size={14} /> Databases</span>
          <h2>One list of assignments. Four ways to see it.</h2>
          <p className="muted">Keep assignments, readings or exam topics in a database, then look at them the way you need today.</p>
          <ul className="sc-list">
            <li><Icon name="check" size={16} /><span><b>Board:</b> drag a card from Not started to Done.</span></li>
            <li><Icon name="calendar" size={16} /><span><b>Calendar:</b> every deadline on its day; drag it to move it.</span></li>
            <li><Icon name="text" size={16} /><span><b>Table:</b> status, due date, course, priority, grade, people. Filter and sort each view.</span></li>
            <li><Icon name="note" size={16} /><span><b>Every row is a page,</b> so your notes for an assignment live right inside it.</span></li>
            <li><Icon name="spark" size={16} /><span><b>Start in one click</b> from the Assignment tracker, Reading list or Exam prep template.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><DatabaseShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase flip" id="together">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="users" size={14} /> Study together</span>
          <h2>Your study group, on the same page.</h2>
          <p className="muted">Share a page and work on it with classmates at the same time, then keep the whole team on track.</p>
          <ul className="sc-list">
            <li><Icon name="users" size={16} /><span><b>Edit live.</b> See each classmate's cursor and changes as they type.</span></li>
            <li><Icon name="comment" size={16} /><span><b>Comment on any words,</b> and reply in threads until it is resolved.</span></li>
            <li><Icon name="pencil" size={16} /><span><b>Suggested edits:</b> classmates who can only view propose changes; you accept or reject them.</span></li>
            <li><Icon name="video" size={16} /><span><b>Study groups</b> with a chat, shared deadlines and Zoom meetings that land in everyone's calendar.</span></li>
            <li><Icon name="bell" size={16} /><span><b>One Inbox</b> for mentions, comments, suggestions and invitations.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><TogetherShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase flip" id="blackboard">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="link" size={14} /> Import your calendars</span>
          <h2>Your whole semester, set up in one minute.</h2>
          <p className="muted">No typing courses and deadlines by hand. Connect Blackboard, Canvas, Google Calendar, Outlook, Apple Calendar or any calendar link once, and StudyPilot does the rest.</p>
          <ul className="sc-list">
            <li><Icon name="book" size={16} /><span><b>Every course</b> is created with its real name: "CIS 641 · Intro to Systems Engineering".</span></li>
            <li><Icon name="check" size={16} /><span><b>Every assignment, quiz, exam and project</b> is added with its due date, in your time zone.</span></li>
            <li><Icon name="calendar" size={16} /><span><b>Your classes, work and meetings</b> from Google, Outlook or Apple Calendar show in Study Schedule, and Ask AI plans study time around them.</span></li>
            <li><Icon name="refresh" size={16} /><span><b>Kept up to date:</b> new deadlines appear and moved ones change by themselves, every few hours. Nothing is added twice.</span></li>
            <li><Icon name="shield" size={16} /><span><b>Private:</b> your links are stored encrypted and only read, never changed. Disconnect anytime.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><BlackboardShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase" id="people">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="user" size={14} /> People</span>
          <h2>Find your classmates, and message them.</h2>
          <p className="muted">Everyone gets a profile. StudyPilot suggests people from your school, your study groups and your contacts' contacts.</p>
          <ul className="sc-list">
            <li><Icon name="user" size={16} /><span><b>Your profile:</b> picture, major, year and a few words about what you study.</span></li>
            <li><Icon name="spark" size={16} /><span><b>People you may know,</b> with the reason: "In CIS 641 with you", "In Team X", "2 mutual contacts".</span></li>
            <li><Icon name="mail" size={16} /><span><b>Add them:</b> they get an email and a notification, and accept or decline.</span></li>
            <li><Icon name="users" size={16} /><span><b>Contacts</b> can be invited to a study group in one click.</span></li>
            <li><Icon name="chat" size={16} /><span><b>Messages:</b> chat privately with reactions and "Seen". Someone who isn't your contact sends a <b>message request</b> (by email too) that you accept or delete.</span></li>
            <li><Icon name="shield" size={16} /><span><b>You stay in control:</b> hide your profile, choose whether your courses show, and block anyone.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><PeopleShowcase /></div>
      </section>

      <section className="lp-section lp-wrap showcase" id="code">
        <div className="sc-text" data-reveal>
          <span className="eyebrow"><Icon name="play" size={14} /> Code in your notes</span>
          <h2>Write code in your notes. Run it right there.</h2>
          <p className="muted">Made for programming classes: keep the lecture, the code and its output on the same page.</p>
          <ul className="sc-list">
            <li><Icon name="play" size={16} /><span><b>Run Python, JavaScript, SQL and HTML.</b> The output appears under the code. Press Ctrl+Enter to run.</span></li>
            <li><Icon name="keyboard" size={16} /><span><b>Feels like VS Code:</b> Tab to indent, Ctrl+/ to comment, Alt+↑↓ to move lines, auto-closing brackets.</span></li>
            <li><Icon name="spark" size={16} /><span><b>AI finishes your line.</b> A grey suggestion appears as you type; press Tab to keep it.</span></li>
            <li><Icon name="palette" size={16} /><span><b>45 languages, 16 color themes,</b> from GitHub and Dracula to Monokai and Nord.</span></li>
            <li><Icon name="shield" size={16} /><span><b>Safe by design:</b> code runs in your own browser, never on our server, and an endless loop is stopped for you.</span></li>
          </ul>
        </div>
        <div data-reveal style={{ transitionDelay: '.1s' }}><CodeShowcase /></div>
      </section>

      <section className="lp-section lp-wrap" id="how">
        <div className="lp-head" data-reveal>
          <span className="eyebrow">How the AI decides</span>
          <h2>Rules do the math. The AI does the talking.</h2>
          <p className="muted">Hours and dates always come from clear rules, so the assistant can never invent numbers in your schedule.</p>
        </div>
        <ol className="steps">
          {STEPS.map((s, k) => (
            <li key={s.n} className={`step who-${s.who.toLowerCase()}`} data-reveal style={{ transitionDelay: `${k * 0.1}s` }}>
              <div className="step-top"><span className="step-n">{s.n}</span><span className="step-who">{s.who}</span></div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
              <code>{s.code}</code>
            </li>
          ))}
        </ol>
        <div className="stats" data-reveal>
          <div><b>14 days</b><span>look-ahead for deadlines</span></div>
          <div><b>Top 3</b><span>priorities at a time</span></div>
          <div><b>≤ 2 h</b><span>per planned session</span></div>
          <div><b>0</b><span>numbers made up by the AI</span></div>
        </div>
      </section>

      <section className="lp-section lp-wrap" id="themes">
        <div className="themes-band" data-reveal>
          <div>
            <span className="eyebrow">Make it yours</span>
            <h2>Five themes. Try one now.</h2>
            <p className="muted">Light, dark, warm paper or deep midnight, plus five accent colors, the Mac's own font, compact spacing and full-width pages inside the app.</p>
          </div>
          <div className="theme-try">
            {THEMES.map((t) => (
              <button key={t.id} type="button" className={`try ${theme === t.id ? 'on' : ''}`} onClick={() => setTheme(t.id)}>
                {t.id === 'system'
                  ? <span className="tile-preview split"><span /><span /></span>
                  : <span className="tile-preview" style={{ background: t.bg }}>
                      <span className="tp-side" style={{ background: t.side }} />
                      <span className="tp-line" style={{ background: t.fg }} />
                      <span className="tp-line short" style={{ background: t.fg }} />
                    </span>}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="lp-section lp-wrap">
        <div className="final" data-reveal>
          <h2>Your next study session is one click away.</h2>
          <p>Create an account, add your courses and deadlines, invite your study group, and let the assistant plan the week.</p>
          <div className="hero-cta">
            <Link className="btn primary lg" to="/signup">Create your free account <Icon name="arrow" size={16} /></Link>
            <a className="btn lg" href={STORE_URL} target="_blank" rel="noopener noreferrer"><WinLogo /> Get it for Windows</a>
          </div>
        </div>
      </section>

      <footer className="lp-foot lp-wrap">
        <span><b>AI Study Assistant</b> · CIS 641 term project by Ali Belhrak · Grand Valley State University</span>
        <span className="lp-foot-links">
          <Link to="/privacy">Privacy</Link>
          <Link to="/terms">Terms</Link>
          <Link to="/guidelines">Community guidelines</Link>
          <a href={STORE_URL} target="_blank" rel="noopener noreferrer"><WinLogo /> Microsoft Store</a>
          <Link to="/contact">Contact us</Link>
        </span>
      </footer>
    </div>
  );
}