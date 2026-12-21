/**
 * Practice exams written by the AI from your pages, files or text: take them timed, get them graded
 * (short answers by the AI), review every answer, and see the topics you miss most.
 *   /exams                 your exams and weak topics
 *   /exams/:id             take an exam
 *   /exams/:id?attempt=…   a graded try
 *   ?make=<noteId>         "Make a practice exam" from the Notes page menu
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { SourcePicker, useSeconds, useSource } from '../lib/SourcePicker.jsx';
import { Icon } from '../icons.jsx';

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const grade = (p) => (p >= 90 ? 'great' : p >= 70 ? 'good' : p >= 50 ? 'ok' : 'low');

/* ---------- Writing a new exam ---------- */
function NewExam({ startNote, onClose, onMade }) {
  const { courses, notify } = useData();
  const src = useSource(startNote);
  const [count, setCount] = useState(10);
  const [mix, setMix] = useState('both');
  const [minutes, setMinutes] = useState(20);
  const [course, setCourse] = useState('');
  const [focus, setFocus] = useState('');
  const [busy, setBusy] = useState(false);
  const secs = useSeconds(busy);
  const make = async () => {
    setBusy(true);
    try {
      const m = await src.read();
      const e = await api.post('/exams/generate', { text: m.text, title: m.title || src.suggestedTitle, source: m.label, count, mix, minutes, course: course || null, focus }, { slow: true });
      onMade(e);
    } catch (err) { notify(err.message); setBusy(false); }
  };
  return createPortal(
    <div className="install-overlay" onClick={busy ? undefined : onClose} role="presentation">
      <div className="rem-card fc-make" role="dialog" aria-modal="true" aria-labelledby="ex-new" onClick={(e) => e.stopPropagation()}>
        <div className="rem-head">
          <span className="rem-bell"><Icon name="quiz" size={19} /></span>
          <div><h2 id="ex-new">New practice exam</h2><p className="muted">The AI writes questions from your material, like a real exam.</p></div>
          <button className="icon-btn" type="button" onClick={onClose} aria-label="Close" disabled={busy}><Icon name="close" size={18} /></button>
        </div>
        <SourcePicker src={src} />
        <div className="fc-row">
          <label className="fc-field">Questions <span className="fc-count">{count}</span>
            <input type="range" min={5} max={30} step={1} value={count} onChange={(e) => setCount(Number(e.target.value))} />
          </label>
          <label className="fc-field">Kind
            <select value={mix} onChange={(e) => setMix(e.target.value)}>
              <option value="both">Multiple choice and short answer</option>
              <option value="mc">Multiple choice only</option>
              <option value="short">Short answer only</option>
            </select>
          </label>
        </div>
        <div className="fc-row three">
          <label className="fc-field">Time limit
            <select value={minutes} onChange={(e) => setMinutes(Number(e.target.value))}>
              <option value={0}>No limit</option>
              {[10, 15, 20, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m} minutes</option>)}
            </select>
          </label>
          <label className="fc-field">Course
            <select value={course} onChange={(e) => setCourse(e.target.value)}>
              <option value="">None</option>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="fc-field">Focus on (optional)
            <input value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. Part 2, the veins" maxLength={300} />
          </label>
        </div>
        <div className="report-actions">
          <span className="muted small">{busy ? 'Long files are split and written in parallel.' : 'Usually 10–30 seconds.'}</span>
          <span style={{ flex: 1 }} />
          <button className="btn primary" type="button" onClick={make} disabled={busy || !src.ready}>
            {busy ? <><span className="att-spin small" /> Writing questions… {secs}s</> : <><Icon name="spark" size={15} /> Write the exam</>}
          </button>
        </div>
      </div>
    </div>, document.body);
}

/* ---------- Taking it ---------- */
function TakeExam({ id }) {
  const { notify } = useData();
  const navigate = useNavigate();
  const [exam, setExam] = useState(null);
  const key = `sa-exam-${id}`;
  const saved = useMemo(() => { try { return JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { return null; } }, [key]);
  const [answers, setAnswers] = useState(saved?.answers || {});
  const [started] = useState(saved?.started || Date.now());
  const [now, setNow] = useState(Date.now());
  const [sending, setSending] = useState(false);
  const sent = useRef(false);

  useEffect(() => { api.get(`/exams/${id}`).then(setExam).catch((err) => { notify(err.message); navigate('/exams'); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { sessionStorage.setItem(key, JSON.stringify({ answers, started })); }, [answers, started, key]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(t); }, []);

  const elapsed = Math.floor((now - started) / 1000);
  const limit = exam?.minutes ? exam.minutes * 60 : 0;
  const left = limit ? Math.max(0, limit - elapsed) : null;
  const done = exam ? exam.questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length : 0;

  const submit = useCallback(async (auto = false) => {
    if (sent.current || !exam) return;
    if (!auto && done < exam.questions.length && !window.confirm(`${plural(exam.questions.length - done, 'question')} not answered. Hand in anyway?`)) return;
    sent.current = true; setSending(true);
    try {
      const r = await api.post(`/exams/${id}/attempts`, { answers, seconds: limit ? Math.min(elapsed, limit) : elapsed });
      sessionStorage.removeItem(key);
      navigate(`/exams/${id}?attempt=${r.id}`, { replace: true, state: { result: r } });
    } catch (err) { sent.current = false; setSending(false); notify(err.message); }
  }, [exam, answers, done, elapsed, limit, id, key, navigate, notify]);

  useEffect(() => { if (left === 0 && exam) { notify('Time is up. Your answers were handed in.'); submit(true); } }, [left === 0, exam]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!exam) return <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>;
  return (
    <div className="ex-take">
      <div className="ex-bar">
        <Link to="/exams" className="fc-backlink" onClick={(e) => { if (done && !window.confirm('Leave this exam? Your answers stay here until you come back.')) e.preventDefault(); }}><Icon name="back" size={15} /> Exams</Link>
        <b className="ellipsis" data-no-translate>{exam.title}</b>
        <span className="ex-progress">{done} / {exam.questions.length} answered</span>
        <span className={`ex-clock ${left !== null && left < 60 ? 'warn' : ''}`} title={limit ? 'Time left' : 'Time spent'}><Icon name="history" size={15} /> {left !== null ? clock(left) : clock(elapsed)}</span>
        <button className="btn primary" type="button" onClick={() => submit(false)} disabled={sending}>{sending ? 'Grading…' : 'Hand in'}</button>
      </div>
      <ol className="ex-questions">
        {exam.questions.map((q, i) => (
          <li key={q.id} className={`ex-q ${answers[q.id] !== undefined && answers[q.id] !== '' ? 'answered' : ''}`}>
            <div className="ex-q-head"><span className="ex-num">{i + 1}</span><p data-no-translate>{q.q}</p></div>
            {q.type === 'mc' ? (
              <div className="ex-options" role="radiogroup">
                {q.options.map((o, k) => (
                  <label key={k} className={`ex-opt ${answers[q.id] === k ? 'on' : ''}`}>
                    <input type="radio" name={q.id} checked={answers[q.id] === k} onChange={() => setAnswers((a) => ({ ...a, [q.id]: k }))} />
                    <span className="ex-letter">{String.fromCharCode(65 + k)}</span><span data-no-translate>{o}</span>
                  </label>
                ))}
              </div>
            ) : (
              <textarea className="ex-short" rows={3} value={answers[q.id] || ''} onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))} placeholder="Your answer (1–3 sentences)" maxLength={3000} />
            )}
          </li>
        ))}
      </ol>
      <div className="ex-end"><button className="btn primary lg" type="button" onClick={() => submit(false)} disabled={sending}>{sending ? 'Grading…' : 'Hand in'}</button></div>
    </div>
  );
}

/* ---------- The graded try ---------- */
function Result({ id, attemptId, given }) {
  const { notify } = useData();
  const navigate = useNavigate();
  const [r, setR] = useState(given || null);
  const [making, setMaking] = useState(false);
  useEffect(() => { if (!given) api.get(`/exams/attempts/${attemptId}`).then(setR).catch((err) => { notify(err.message); navigate('/exams'); }); }, [attemptId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r?.exam) return <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div>;
  const qs = r.exam.questions;
  const res = new Map(r.results.map((x) => [x.id, x]));
  const missed = qs.filter((q) => !res.get(q.id)?.correct);
  const topics = [...r.results.reduce((m, x) => { const t = m.get(x.topic) || { topic: x.topic, n: 0, ok: 0 }; t.n += 1; t.ok += x.correct ? 1 : x.partial ? 0.5 : 0; m.set(x.topic, t); return m; }, new Map()).values()];
  const right = r.results.filter((x) => x.correct).length;
  const answerText = (q) => (q.type === 'mc' ? q.options[q.answer] : q.answer);

  const toCards = async () => {
    setMaking(true);
    try {
      const d = await api.post('/flashcards', { title: `Missed: ${r.exam.title}`.slice(0, 120), course: r.exam.course, source: `Practice exam: ${r.exam.title}` });
      await api.post(`/flashcards/${d.id}/cards`, { cards: missed.map((q) => ({ front: q.q, back: `${answerText(q)}${q.explanation ? `\n\n${q.explanation}` : ''}` })) });
      notify(`Made ${plural(missed.length, 'flashcard')} from the questions you missed`);
      navigate(`/flashcards/${d.id}`);
    } catch (err) { notify(err.message); setMaking(false); }
  };

  return (
    <div className="ex-result">
      <Link to="/exams" className="fc-backlink"><Icon name="back" size={15} /> Exams</Link>
      <section className="ex-score-card">
        <div className={`ex-ring ${grade(r.score)}`} style={{ '--p': r.score }}><b>{r.score}%</b></div>
        <div>
          <h2 data-no-translate>{r.exam.title}</h2>
          <p className="muted">{right} of {qs.length} right{r.results.some((x) => x.partial) ? `, ${r.results.filter((x) => x.partial).length} partly right` : ''} · {clock(r.seconds || 0)} {r.exam.minutes ? `of ${r.exam.minutes}:00` : ''}</p>
          <div className="ex-topics">
            {topics.sort((a, b) => a.ok / a.n - b.ok / b.n).map((t) => (
              <span key={t.topic} className={`ex-topic ${grade((t.ok / t.n) * 100)}`} data-no-translate>{t.topic} <b>{Math.round((t.ok / t.n) * 100)}%</b></span>
            ))}
          </div>
          <div className="ex-actions">
            <button className="btn primary" type="button" onClick={() => navigate(`/exams/${id}`)}><Icon name="refresh" size={15} /> Try again</button>
            {missed.length > 0 && <button className="btn" type="button" onClick={toCards} disabled={making}><Icon name="cards" size={15} /> Flashcards from the {plural(missed.length, 'missed question')}</button>}
          </div>
        </div>
      </section>
      <ol className="ex-questions review">
        {qs.map((q, i) => {
          const x = res.get(q.id) || {};
          return (
            <li key={q.id} className={`ex-q ${x.correct ? 'is-right' : x.partial ? 'is-partial' : 'is-wrong'}`}>
              <div className="ex-q-head">
                <span className="ex-num">{x.correct ? <Icon name="tick" size={14} /> : x.partial ? '½' : <Icon name="close" size={13} />}</span>
                <p data-no-translate>{i + 1}. {q.q}</p>
                <span className="ex-q-topic" data-no-translate>{q.topic}</span>
              </div>
              {q.type === 'mc' ? (
                <div className="ex-options">
                  {q.options.map((o, k) => (
                    <div key={k} className={`ex-opt ${k === q.answer ? 'correct' : ''} ${x.given === k && k !== q.answer ? 'chosen-wrong' : ''}`}>
                      <span className="ex-letter">{String.fromCharCode(65 + k)}</span><span data-no-translate>{o}</span>
                      {x.given === k && <em>{k === q.answer ? 'your answer ✓' : 'your answer'}</em>}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="ex-short-review">
                  <p><span>Your answer</span><span data-no-translate>{x.given || '(no answer)'}</span></p>
                  <p><span>Model answer</span><span data-no-translate>{q.answer}</span></p>
                  {x.feedback && <p className="ex-feedback"><Icon name="spark" size={13} /> <span data-no-translate>{x.feedback}</span></p>}
                </div>
              )}
              {q.explanation && <p className="ex-why" data-no-translate>{q.explanation}</p>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/* ---------- The page ---------- */
export default function Exams() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { courses, notify } = useData();
  const [exams, setExams] = useState(null);
  const [weak, setWeak] = useState([]);
  const [making, setMaking] = useState(null);
  const attempt = params.get('attempt');
  const location = useLocation();

  const load = useCallback(() => {
    api.get('/exams').then(setExams).catch((err) => { notify(err.message); setExams([]); });
    api.get('/exams/weak').then(setWeak).catch(() => setWeak([]));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!id) load(); }, [id, load]);
  useEffect(() => { const n = params.get('make'); if (n) { setMaking({ note: n }); setParams({}, { replace: true }); } }, [params]); // eslint-disable-line react-hooks/exhaustive-deps

  if (id && attempt) return <Result id={id} attemptId={attempt} given={location.state?.result} key={attempt} />;
  if (id) return <TakeExam id={id} key={id} />;

  const courseOf = (cid) => courses.find((c) => c.id === cid);
  const remove = async (e) => {
    if (!window.confirm(`Delete "${e.title}"${e.tries ? ` and its ${e.tries} ${e.tries === 1 ? 'try' : 'tries'}` : ''}?`)) return;
    try { await api.del(`/exams/${e.id}`); load(); } catch (err) { notify(err.message); }
  };
  return (
    <div className="fc-page">
      <section className="fc-hero">
        <div>
          <h2>{exams?.length ? 'Practice like it’s the real exam' : 'Test yourself before the exam does'}</h2>
          <p className="muted">The AI writes multiple-choice and short-answer questions from your notes, slides or papers. Take them timed, get graded, and see which topics need more work.</p>
        </div>
        <div className="fc-hero-actions">
          <button className="btn primary lg" type="button" onClick={() => setMaking({})}><Icon name="spark" size={16} /> New practice exam</button>
        </div>
      </section>

      {weak.length > 0 && (
        <section className="panel ex-weak">
          <div className="panel-head"><h2>Topics to work on</h2><span className="muted small">From all your tries</span></div>
          <div className="ex-weak-list">
            {weak.slice(0, 8).map((w) => (
              <div key={w.topic} className="ex-weak-row">
                <span data-no-translate>{w.topic}</span>
                <div className="ex-weak-bar"><i style={{ width: `${w.wrongPct}%` }} className={w.wrongPct >= 50 ? 'bad' : w.wrongPct >= 25 ? 'mid' : 'fine'} /></div>
                <b>{w.wrongPct}%</b><em>missed of {w.asked}</em>
              </div>
            ))}
          </div>
        </section>
      )}

      {!exams ? <div className="fc-center"><span className="thinking"><i /><i /><i /></span></div> : exams.length ? (
        <div className="ex-list">
          {exams.map((e) => {
            const c = courseOf(e.course);
            return (
              <div key={e.id} className="ex-row">
                <div className={`ex-best ${e.best === null ? 'none' : grade(e.best)}`}>{e.best === null ? '—' : `${e.best}%`}<span>{e.best === null ? 'not taken' : 'best'}</span></div>
                <div className="ex-row-main">
                  <b className="ellipsis" data-no-translate>{e.title}</b>
                  <span className="muted small">
                    {c && <><i className="dot" style={{ background: c.color }} /> <span data-no-translate>{c.code}</span> · </>}
                    {plural(e.count, 'question')} · {e.minutes ? `${e.minutes} min` : 'no time limit'}{e.tries ? ` · ${e.tries} ${e.tries === 1 ? 'try' : 'tries'}` : ''}{e.source ? ` · ${e.source}` : ''}
                  </span>
                </div>
                <button className="btn primary sm" type="button" onClick={() => navigate(`/exams/${e.id}`)}>{e.tries ? 'Take again' : 'Start'}</button>
                <button className="icon-btn" type="button" onClick={() => remove(e)} aria-label="Delete exam" title="Delete"><Icon name="trash" size={15} /></button>
              </div>
            );
          })}
        </div>
      ) : <div className="fc-empty"><p><b>No practice exams yet.</b> Click “New practice exam” and pick a lecture PDF or one of your pages.</p></div>}

      {making && <NewExam startNote={making.note} onClose={() => setMaking(null)} onMade={(e) => { setMaking(null); navigate(`/exams/${e.id}`); }} />}
    </div>
  );
}
