/**
 * Flashcards with spaced repetition.
 *
 *   GET    /api/flashcards                 decks, with how many cards are due and new
 *   GET    /api/flashcards/summary         { due } for the Dashboard and the sidebar
 *   POST   /api/flashcards                 { title, course? } → a new deck
 *   PATCH  /api/flashcards/:id             { title?, course? }
 *   DELETE /api/flashcards/:id             the deck and its cards
 *   GET    /api/flashcards/:id/cards       every card of a deck
 *   POST   /api/flashcards/:id/cards       { cards: [{ front, back }] } (up to 200 at once)
 *   PATCH  /api/flashcards/cards/:cid      { front?, back? }
 *   DELETE /api/flashcards/cards/:cid
 *   POST   /api/flashcards/cards/:cid/reset  start the card over
 *   GET    /api/flashcards/study?deck=…    the cards to review now (deck=all for every deck)
 *   POST   /api/flashcards/cards/:cid/review { grade: 1-4 } → the card's next review
 *   POST   /api/flashcards/generate        { text, title?, count? } → suggested cards (not saved yet)
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { Card, Course, Deck } from '../models/index.js';
import { schedule, preview } from '../services/srs.js';
import { fetchLLM } from '../services/llmGuard.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const MAX_DECKS = 200;
const MAX_CARDS = 3000;          // per deck
const MAX_AI_TEXT = 60_000;      // characters of the source the AI reads

const oid = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Not found'); return id; };
const myDeck = async (req, id = req.params.id) => {
  const d = await Deck.findOne({ _id: oid(id), user: req.userId });
  if (!d) throw new HttpError(404, 'Deck not found');
  return d;
};
const myCard = async (req) => {
  const c = await Card.findOne({ _id: oid(req.params.cid), user: req.userId });
  if (!c) throw new HttpError(404, 'Card not found');
  return c;
};
const cardView = (c, now = new Date()) => ({
  id: String(c._id), deck: String(c.deck), front: c.front, back: c.back, due: c.due,
  interval: c.interval, reps: c.reps, lapses: c.lapses, isNew: !c.lastAt, next: preview(c, now),
});
const deckView = (d, n = {}) => ({
  id: String(d._id), title: d.title, course: d.course ? String(d.course) : null, source: d.source,
  createdAt: d.createdAt, updatedAt: d.updatedAt, total: n.total || 0, due: n.due || 0, fresh: n.fresh || 0, learned: n.learned || 0,
});
async function courseOf(req, course) {
  if (!course) return null;
  if (!mongoose.isValidObjectId(course) || !(await Course.exists({ _id: course, user: req.userId }))) throw new HttpError(400, 'Unknown course');
  return course;
}
const clean = (s, max) => String(s ?? '').replace(/\r/g, '').trim().slice(0, max);

async function counts(userId) {
  const now = new Date();
  const out = new Map();
  const cards = await Card.find({ user: userId }).select('deck due lastAt interval -_id').lean();
  for (const c of cards) {
    const k = String(c.deck);
    const x = out.get(k) || { total: 0, due: 0, fresh: 0, learned: 0 };
    x.total += 1;
    if (!c.lastAt) x.fresh += 1;
    else if (c.due <= now) x.due += 1;
    if (c.interval >= 21) x.learned += 1;
    out.set(k, x);
  }
  return out;
}

r.get('/', h(async (req, res) => {
  const [decks, n] = await Promise.all([Deck.find({ user: req.userId }).sort({ updatedAt: -1 }).lean(), counts(req.userId)]);
  res.json(decks.map((d) => deckView(d, n.get(String(d._id)))));
}));

r.get('/summary', h(async (req, res) => {
  const n = await counts(req.userId);
  let due = 0; let fresh = 0;
  for (const x of n.values()) { due += x.due; fresh += x.fresh; }
  res.json({ due, fresh, decks: n.size });
}));

r.post('/', h(async (req, res) => {
  if ((await Deck.countDocuments({ user: req.userId })) >= MAX_DECKS) throw new HttpError(400, `You can have up to ${MAX_DECKS} decks`);
  const d = await Deck.create({ user: req.userId, title: clean(req.body?.title, 120) || 'New deck', course: await courseOf(req, req.body?.course), source: clean(req.body?.source, 200) });
  res.status(201).json(deckView(d));
}));

r.patch('/:id', h(async (req, res) => {
  const d = await myDeck(req);
  if (req.body?.title !== undefined) d.title = clean(req.body.title, 120) || d.title;
  if (req.body?.course !== undefined) d.course = await courseOf(req, req.body.course);
  await d.save();
  res.json(deckView(d, (await counts(req.userId)).get(String(d._id))));
}));

r.delete('/:id', h(async (req, res) => {
  const d = await myDeck(req);
  await Card.deleteMany({ deck: d._id, user: req.userId });
  await d.deleteOne();
  res.json({ ok: true });
}));

r.get('/study', h(async (req, res) => {
  const now = new Date();
  const q = { user: req.userId, due: { $lte: now } };
  if (req.query.deck && req.query.deck !== 'all') q.deck = (await myDeck(req, req.query.deck))._id;
  // reviews first (they are what spaced repetition protects), then up to 20 new cards
  const [reviews, fresh] = await Promise.all([
    Card.find({ ...q, lastAt: { $ne: null } }).sort({ due: 1 }).limit(200).lean(),
    Card.find({ ...q, lastAt: null }).sort({ createdAt: 1 }).limit(20).lean(),
  ]);
  res.json([...reviews, ...fresh].map((c) => cardView(c, now)));
}));

r.get('/:id/cards', h(async (req, res) => {
  const d = await myDeck(req);
  const cards = await Card.find({ deck: d._id, user: req.userId }).sort({ createdAt: 1 }).lean();
  res.json({ deck: deckView(d, (await counts(req.userId)).get(String(d._id))), cards: cards.map((c) => cardView(c)) });
}));

r.post('/:id/cards', h(async (req, res) => {
  const d = await myDeck(req);
  const list = (Array.isArray(req.body?.cards) ? req.body.cards : [req.body]).slice(0, 200)
    .map((c) => ({ front: clean(c?.front, 1000), back: clean(c?.back, 3000) })).filter((c) => c.front && c.back);
  if (!list.length) throw new HttpError(400, 'Write both sides of the card');
  if ((await Card.countDocuments({ deck: d._id })) + list.length > MAX_CARDS) throw new HttpError(400, `A deck can hold up to ${MAX_CARDS} cards`);
  const t = Date.now();
  const made = await Card.insertMany(list.map((c, i) => ({ ...c, user: req.userId, deck: d._id, due: new Date(t + i), createdAt: new Date(t + i) })));
  d.updatedAt = new Date(); await d.save();
  res.status(201).json(made.map((c) => cardView(c)));
}));

r.patch('/cards/:cid', h(async (req, res) => {
  const c = await myCard(req);
  if (req.body?.front !== undefined) c.front = clean(req.body.front, 1000);
  if (req.body?.back !== undefined) c.back = clean(req.body.back, 3000);
  await c.save();
  res.json(cardView(c));
}));

r.delete('/cards/:cid', h(async (req, res) => {
  const c = await myCard(req);
  await c.deleteOne();
  res.json({ ok: true });
}));

r.post('/cards/:cid/reset', h(async (req, res) => {
  const c = await myCard(req);
  Object.assign(c, { due: new Date(), interval: 0, ease: 2.5, reps: 0, lapses: 0, lastAt: null });
  await c.save();
  res.json(cardView(c));
}));

r.post('/cards/:cid/review', h(async (req, res) => {
  const grade = Number(req.body?.grade);
  if (![1, 2, 3, 4].includes(grade)) throw new HttpError(400, 'Grade must be 1 to 4');
  const c = await myCard(req);
  const now = new Date();
  Object.assign(c, schedule(c, grade, now), { lastAt: now });
  await c.save();
  res.json(cardView(c, now));
}));

/* ---------- Cards written by the AI ---------- */
const SYSTEM = `You write study flashcards from a student's material.
Rules:
- One fact, idea, definition, step or comparison per card. The front is a clear question or prompt; the back is a short, complete answer (1-3 sentences, or a short list).
- Cover the most important points of the WHOLE material, in order, not only the beginning. No duplicates, no trivia, nothing that is not in the material.
- Questions must make sense on their own (say what "it" is). Keep numbers, names, formulas and units exactly.
- Write in the same language as the material.
Reply with JSON only: {"cards":[{"front":"…","back":"…"}]}`;

/** Takes parts from the whole text (beginning, middle, end) so a long PDF is covered evenly */
function spread(text, max) {
  if (text.length <= max) return text;
  const parts = 12; const size = Math.floor(max / parts);
  const out = [];
  for (let i = 0; i < parts; i += 1) {
    const at = Math.floor((text.length - size) * (i / (parts - 1)));
    out.push(text.slice(at, at + size));
  }
  return out.join('\n…\n');
}

export function parseCards(raw) {
  const s = String(raw || '').replace(/^```(?:json)?\s*|\s*```$/g, '');
  let data = null;
  try { data = JSON.parse(s); } catch {
    const m = s.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
    if (m) try { data = JSON.parse(m[0]); } catch { /* not JSON */ }
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.cards) ? data.cards : [];
  const seen = new Set();
  return list.map((c) => ({ front: clean(c?.front ?? c?.question ?? c?.q, 1000), back: clean(c?.back ?? c?.answer ?? c?.a, 3000) }))
    .filter((c) => c.front && c.back && !seen.has(c.front.toLowerCase()) && seen.add(c.front.toLowerCase()));
}

const aiUses = new Map();   // userId -> [times]: 20 generations an hour
r.post('/generate', h(async (req, res) => {
  const model = config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw new HttpError(503, 'The AI is not set up on this server');
  const text = String(req.body?.text || '').trim();
  if (text.length < 40) throw new HttpError(400, 'There is not enough text to make cards from');
  const count = Math.min(40, Math.max(5, Number(req.body?.count) || 15));
  const now = Date.now();
  const uses = (aiUses.get(String(req.userId)) || []).filter((t) => now - t < 3600_000);
  if (uses.length >= 20) throw new HttpError(429, 'You made a lot of cards with the AI this hour. Try again a bit later.');
  aiUses.set(String(req.userId), [...uses, now]);

  const user = `Make about ${count} flashcards.${req.body?.title ? `\nTitle: ${clean(req.body.title, 200)}` : ''}${req.body?.focus ? `\nFocus on: ${clean(req.body.focus, 300)}` : ''}

Material:
${spread(text, MAX_AI_TEXT)}`;
  let upstream;
  try {
    upstream = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(90_000),
      headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
      body: JSON.stringify({
        model, temperature: 0.3, max_tokens: 6000,
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: user }],
      }),
    }, { shrinkForBackup: (msgs) => [msgs[0], { role: 'user', content: user.slice(0, 14_000) }] });
  } catch {
    throw new HttpError(503, 'The AI is not answering right now. Try again in a minute.');
  }
  if (!upstream.ok) throw new HttpError(upstream.status === 429 ? 429 : 502, upstream.status === 429 ? 'The AI is busy. Try again in a minute.' : 'The AI could not make cards this time. Try again.');
  const data = await upstream.json().catch(() => null);
  const cards = parseCards(data?.choices?.[0]?.message?.content).slice(0, 60);
  if (!cards.length) throw new HttpError(502, 'The AI could not make cards from this. Try a shorter or clearer part.');
  res.json({ cards });
}));

export default r;
