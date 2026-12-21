/**
 * Practice exams written by the AI from a page, a file or pasted text.
 *
 *   GET    /api/exams                       exams, with tries and best score
 *   POST   /api/exams/generate              { text, title?, count?, mix: mc|short|both, minutes?, course?, focus?, source? } → the exam
 *   GET    /api/exams/weak?course=…         topics answered wrong most often (from every try)
 *   GET    /api/exams/:id                   the exam to take (no answers in it)
 *   PATCH  /api/exams/:id                   { title?, course?, minutes? }
 *   DELETE /api/exams/:id                   the exam and its tries
 *   POST   /api/exams/:id/attempts          { answers: { [questionId]: optionIndex | text }, seconds } → graded, with answers
 *   GET    /api/exams/:id/attempts          past tries
 *   GET    /api/exams/attempts/:aid         one try, with the questions and answers (to review it)
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { Course, Exam, ExamAttempt } from '../models/index.js';
import { askJson, hourlyLimit, partsFor, splitMaterial, spread } from '../services/aiJson.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const makeLimit = hourlyLimit(15);
const gradeLimit = hourlyLimit(60);
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);
const oid = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Not found'); return id; };
const myExam = async (req, id = req.params.id) => {
  const e = await Exam.findOne({ _id: oid(id), user: req.userId });
  if (!e) throw new HttpError(404, 'Exam not found');
  return e;
};
async function courseOf(req, course) {
  if (!course) return null;
  if (!mongoose.isValidObjectId(course) || !(await Course.exists({ _id: course, user: req.userId }))) throw new HttpError(400, 'Unknown course');
  return course;
}
const examView = (e, stats) => ({
  id: String(e._id), title: e.title, course: e.course ? String(e.course) : null, source: e.source, minutes: e.minutes,
  count: e.questions.length, createdAt: e.createdAt, ...(stats || {}),
});
const forTaking = (q) => ({ id: q.id, type: q.type, q: q.q, ...(q.type === 'mc' ? { options: q.options } : {}), topic: q.topic });
const withAnswer = (q) => ({ ...forTaking(q), answer: q.answer, explanation: q.explanation });

/* ---------- Writing the exam ---------- */
const SYSTEM = `You write practice exam questions for a university student, from their course material.
Rules:
- Test understanding of the most important ideas of the WHOLE material (not only the beginning): concepts, comparisons, applying a rule, reading a figure description, steps of a method. Avoid trivia.
- Multiple choice ("mc"): exactly 4 options, one clearly correct, three plausible but wrong. "answer" is the index (0-3) of the correct option. Vary the position of the correct option.
- Short answer ("short"): a question answerable in 1-3 sentences. "answer" is a model answer with the key points.
- "explanation": 1-2 sentences on why the answer is right (and why a tempting option is wrong).
- "topic": 1-4 words naming what the question tests (e.g. "Circle of Willis", "SWI veins"). Reuse the same topic names across questions.
- Only use facts from the material. Same language as the material.
Reply with JSON only: {"title":"…","questions":[{"type":"mc","q":"…","options":["…","…","…","…"],"answer":2,"explanation":"…","topic":"…"},{"type":"short","q":"…","answer":"…","explanation":"…","topic":"…"}]}`;

export function cleanQuestions(list, mix) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(list) ? list : []) {
    const q = clean(x?.q ?? x?.question, 1500);
    if (!q || seen.has(q.toLowerCase())) continue;
    let type = x?.type === 'short' ? 'short' : 'mc';
    const options = Array.isArray(x?.options) ? x.options.map((o) => clean(o, 400)).filter(Boolean).slice(0, 6) : [];
    let answer = x?.answer;
    if (type === 'mc') {
      if (typeof answer === 'string' && !/^\d+$/.test(answer)) answer = options.findIndex((o) => o.toLowerCase() === answer.toLowerCase());
      answer = Number(answer);
      if (options.length < 2 || !Number.isInteger(answer) || answer < 0 || answer >= options.length) {
        if (mix === 'mc') continue;
        type = 'short'; answer = options[answer] || clean(x?.explanation, 600);
      }
    }
    if (type === 'short') { answer = clean(answer, 1500); if (!answer) continue; }
    seen.add(q.toLowerCase());
    out.push({ id: crypto.randomBytes(5).toString('hex'), type, q, ...(type === 'mc' ? { options } : {}), answer, explanation: clean(x?.explanation, 2000), topic: clean(x?.topic, 80) || 'General' });
  }
  return out;
}

r.post('/generate', h(async (req, res) => {
  const b = req.body || {};
  const text = String(b.text || '').trim();
  if (text.length < 80) throw new HttpError(400, 'There is not enough text to write an exam from');
  makeLimit(req.userId);
  const count = Math.min(30, Math.max(3, Number(b.count) || 10));
  const mix = ['mc', 'short', 'both'].includes(b.mix) ? b.mix : 'both';
  const course = await courseOf(req, b.course);
  // Several parts of the material are written at the same time (faster, and covers it all)
  const material = spread(text, 60_000);
  const parts = splitMaterial(material, partsFor(count, material.length));
  const per = parts.map((_, i) => Math.floor(count / parts.length) + (i < count % parts.length ? 1 : 0));
  const results = await Promise.allSettled(parts.map((part, i) => {
    const n = per[i];
    const k = mix === 'mc' ? 'all multiple choice' : mix === 'short' ? 'all short answer' : `about ${Math.round(n * 0.7)} multiple choice and ${n - Math.round(n * 0.7)} short answer`;
    const user = `Write ${n} questions, ${k}.${b.title ? `\nMaterial title: ${clean(b.title, 200)}` : ''}${parts.length > 1 ? `\nThis is part ${i + 1} of ${parts.length} of the material: only ask about this part.` : ''}${b.focus ? `\nFocus on: ${clean(b.focus, 300)}` : ''}\n\nMaterial:\n${part}`;
    return askJson({ system: SYSTEM, user, maxTokens: Math.min(8000, 600 + n * 450), timeoutMs: 90_000 });
  }));
  const ok = results.filter((x) => x.status === 'fulfilled');
  if (!ok.length) throw results[0].reason;
  const data = { title: ok[0].value?.title, questions: ok.flatMap((x) => x.value?.questions || []) };
  const questions = cleanQuestions(data?.questions, mix).slice(0, count + 5);
  if (questions.length < 2) throw new HttpError(502, 'The AI could not write questions from this. Try a longer or clearer part.');
  const e = await Exam.create({
    user: req.userId, course, title: clean(b.title || data?.title, 160) || 'Practice exam', source: clean(b.source, 200),
    minutes: Math.min(300, Math.max(0, Number(b.minutes) || 0)), questions,
  });
  res.status(201).json(examView(e, { tries: 0, best: null }));
}));

/* ---------- Lists ---------- */
r.get('/', h(async (req, res) => {
  const [exams, tries] = await Promise.all([
    Exam.find({ user: req.userId }).select('-questions.answer -questions.explanation').sort({ createdAt: -1 }).lean(),
    ExamAttempt.find({ user: req.userId }).select('exam score createdAt').sort({ createdAt: 1 }).lean(),
  ]);
  const by = new Map();
  for (const t of tries) {
    const k = String(t.exam); const x = by.get(k) || { tries: 0, best: null, last: null, lastAt: null };
    x.tries += 1; x.best = Math.max(x.best ?? 0, t.score); x.last = t.score; x.lastAt = t.createdAt;
    by.set(k, x);
  }
  res.json(exams.map((e) => examView(e, by.get(String(e._id)) || { tries: 0, best: null })));
}));

r.get('/weak', h(async (req, res) => {
  const q = { user: req.userId };
  if (req.query.course) q.course = oid(req.query.course);
  const tries = await ExamAttempt.find(q).select('results createdAt').sort({ createdAt: -1 }).limit(100).lean();
  const topics = new Map();
  for (const t of tries) {
    for (const x of t.results) {
      const k = x.topic || 'General';
      const v = topics.get(k) || { topic: k, asked: 0, wrong: 0 };
      v.asked += 1; if (!x.correct) v.wrong += x.partial ? 0.5 : 1;
      topics.set(k, v);
    }
  }
  const list = [...topics.values()].map((v) => ({ ...v, wrongPct: Math.round((v.wrong / v.asked) * 100) }))
    .filter((v) => v.asked >= 2).sort((a, b) => b.wrongPct - a.wrongPct || b.asked - a.asked);
  res.json(list.slice(0, 20));
}));

r.get('/attempts/:aid', h(async (req, res) => {
  const a = await ExamAttempt.findOne({ _id: oid(req.params.aid), user: req.userId }).lean();
  if (!a) throw new HttpError(404, 'Not found');
  const e = await Exam.findOne({ _id: a.exam, user: req.userId }).lean();
  res.json({ id: String(a._id), score: a.score, seconds: a.seconds, at: a.createdAt, results: a.results, exam: e ? { ...examView(e), questions: e.questions.map(withAnswer) } : null });
}));

r.get('/:id', h(async (req, res) => {
  const e = await myExam(req);
  res.json({ ...examView(e), questions: e.questions.map(forTaking) });
}));

r.patch('/:id', h(async (req, res) => {
  const e = await myExam(req);
  const b = req.body || {};
  if (b.title !== undefined) e.title = clean(b.title, 160) || e.title;
  if (b.course !== undefined) e.course = await courseOf(req, b.course);
  if (b.minutes !== undefined) e.minutes = Math.min(300, Math.max(0, Number(b.minutes) || 0));
  await e.save();
  res.json(examView(e));
}));

r.delete('/:id', h(async (req, res) => {
  const e = await myExam(req);
  await ExamAttempt.deleteMany({ exam: e._id, user: req.userId });
  await e.deleteOne();
  res.json({ ok: true });
}));

r.get('/:id/attempts', h(async (req, res) => {
  const e = await myExam(req);
  const list = await ExamAttempt.find({ exam: e._id, user: req.userId }).select('score seconds createdAt').sort({ createdAt: -1 }).lean();
  res.json(list.map((a) => ({ id: String(a._id), score: a.score, seconds: a.seconds, at: a.createdAt })));
}));

/* ---------- Grading ---------- */
const GRADER = `You grade a student's short answers against model answers.
For each answer: "correct" true if it has the key points of the model answer (wording can differ; small slips are fine), "partial" true if it has some but not all key points, and a short "feedback" (one sentence, speak to the student, say what was missing or right).
An empty answer is wrong. Reply with JSON only: {"results":[{"id":"…","correct":true,"partial":false,"feedback":"…"}]}`;

/** If the AI can't grade: share of the model answer's key words found in the student's answer */
export function overlapGrade(given, model) {
  const words = (s) => new Set(String(s || '').toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) || []);
  const m = words(model); const g = words(given);
  if (!m.size || !g.size) return { correct: false, partial: false };
  let hit = 0; for (const w of m) if (g.has(w)) hit += 1;
  const share = hit / m.size;
  return { correct: share >= 0.5, partial: share >= 0.25 && share < 0.5 };
}

r.post('/:id/attempts', h(async (req, res) => {
  const e = await myExam(req);
  const answers = req.body?.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
  const results = e.questions.map((q) => {
    const given = answers[q.id];
    if (q.type === 'mc') {
      const g = given === null || given === undefined || given === '' ? null : Number(given);
      return { id: q.id, given: g, correct: g === Number(q.answer), partial: false, feedback: '', topic: q.topic };
    }
    return { id: q.id, given: clean(given, 3000), correct: false, partial: false, feedback: '', topic: q.topic };
  });
  const shorts = e.questions.filter((q) => q.type === 'short');
  if (shorts.length) {
    const toGrade = shorts.map((q) => ({ id: q.id, question: q.q, model: q.answer, student: results.find((x) => x.id === q.id).given }));
    const empty = new Set(toGrade.filter((x) => !x.student).map((x) => x.id));
    let graded = null;
    if (toGrade.some((x) => x.student)) {
      try {
        gradeLimit(req.userId);
        const data = await askJson({ system: GRADER, user: JSON.stringify(toGrade.filter((x) => x.student)), maxTokens: 3000, timeoutMs: 60_000, temperature: 0, effort: 'low' });
        graded = new Map((data?.results || []).map((x) => [String(x.id), x]));
      } catch { graded = null; }
    }
    for (const x of toGrade) {
      const out = results.find((r0) => r0.id === x.id);
      if (empty.has(x.id)) { out.feedback = 'No answer.'; continue; }
      const g = graded?.get(x.id);
      if (g) { out.correct = Boolean(g.correct); out.partial = !g.correct && Boolean(g.partial); out.feedback = clean(g.feedback, 400); } else {
        Object.assign(out, overlapGrade(x.student, x.model));
        out.feedback = 'Graded by matching key words (the AI was busy). Compare with the model answer.';
      }
    }
  }
  const points = results.reduce((s, x) => s + (x.correct ? 1 : x.partial ? 0.5 : 0), 0);
  const score = results.length ? Math.round((points / results.length) * 100) : 0;
  const a = await ExamAttempt.create({ user: req.userId, exam: e._id, course: e.course, seconds: Math.max(0, Math.min(86400, Number(req.body?.seconds) || 0)), score, results });
  res.status(201).json({ id: String(a._id), score, seconds: a.seconds, at: a.createdAt, results, exam: { ...examView(e), questions: e.questions.map(withAnswer) } });
}));

export default r;
