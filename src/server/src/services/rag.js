/**
 * Notebook (RAG) for the paper library, like NotebookLM: answers come ONLY from the student's papers.
 *
 * 1. Index: each paper's text is cut into passages of about 1,100 characters, each with its page.
 *    When the main AI is Gemini, every passage also gets a meaning vector (embeddings), so a question
 *    finds passages that say the same thing in other words. Saved in PaperIndex, rebuilt when the text changes.
 * 2. Retrieve: key-word search (BM25) and meaning search are combined (reciprocal rank fusion), and the
 *    best passages are taken, a few from each paper.
 * 3. Answer: the AI gets only those passages, numbered [1]…[n], with strict rules: no outside knowledge,
 *    every claim cited, and "not in your sources" when they don't say. Citations that point to no
 *    passage are removed.
 */
import crypto from 'node:crypto';
import { config } from '../config.js';
import { PaperIndex } from '../models/index.js';
import { score } from './fileContext.js';
import { fetchLLM } from './llmGuard.js';
import { askJson } from './aiJson.js';

const SIZE = 1100;
const OVERLAP = 150;
const DIM = 768;

/* ---------- 1. Index ---------- */
/** Passages of a paper: [{ p: page, t: text }] */
export function chunkPaper(paper) {
  const text = String(paper.text || '');
  const out = [];
  if (!text.trim()) {
    const t = [paper.title, paper.abstract].filter(Boolean).join('\n\n');
    return t ? [{ p: 0, t }] : [];
  }
  // pages, from the [Page N] marks the browser added when it read the PDF
  const pages = [];
  const re = /\[Page (\d+)\]/g; let m; let last = { n: 1, at: 0 };
  while ((m = re.exec(text))) { pages.push({ n: last.n, s: text.slice(last.at, m.index) }); last = { n: Number(m[1]), at: m.index + m[0].length }; }
  pages.push({ n: last.n, s: text.slice(last.at) });
  for (const pg of pages) {
    const s = pg.s.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (!s) continue;
    let i = 0;
    while (i < s.length) {
      let end = Math.min(s.length, i + SIZE);
      if (end < s.length) { const cut = Math.max(s.lastIndexOf('. ', end), s.lastIndexOf('\n', end)); if (cut > i + SIZE * 0.6) end = cut + 1; }
      const t = s.slice(i, end).trim();
      if (t.length > 40) out.push({ p: pg.n, t });
      if (end >= s.length) break;
      i = Math.max(i + 1, end - OVERLAP);   // the next piece starts a little before this one ends
    }
  }
  return out.slice(0, 2000);
}

const embedOn = () => Boolean(process.env.EMBED_BASE_URL || /generativelanguage\.googleapis\.com/.test(config.llm.baseUrl || ''));
const embedUrl = () => (process.env.EMBED_BASE_URL || config.llm.baseUrl).replace(/\/+$/, '');
const embedKey = () => process.env.EMBED_API_KEY || config.llm.apiKey;

/** Meaning vectors (768 numbers each, normalized), or null when embeddings aren't available */
export async function embed(texts) {
  if (!embedOn() || !texts.length) return null;
  const out = [];
  try {
    for (let i = 0; i < texts.length; i += 90) {
      const res = await fetch(`${embedUrl()}/embeddings`, {
        method: 'POST', signal: AbortSignal.timeout(60_000),
        headers: { 'Content-Type': 'application/json', ...(embedKey() ? { Authorization: `Bearer ${embedKey()}` } : {}) },
        body: JSON.stringify({ model: process.env.EMBED_MODEL || 'gemini-embedding-001', input: texts.slice(i, i + 90).map((t) => t.slice(0, 6000)) }),
      });
      if (!res.ok) { console.warn(`Embeddings: ${res.status} ${(await res.text().catch(() => '')).slice(0, 160)}`); return null; }
      const data = await res.json();
      for (const d of data.data || []) {
        const v = (d.embedding || []).slice(0, DIM);   // gemini-embedding-001 keeps its meaning when shortened
        const norm = Math.hypot(...v) || 1;
        out.push(v.map((x) => x / norm));
      }
    }
  } catch (err) { console.warn('Embeddings failed:', err.message); return null; }
  return out.length === texts.length ? out : null;
}

const sigOf = (paper) => crypto.createHash('sha1').update(`${paper.title}|${paper.abstract}|${String(paper.text || '').length}|${String(paper.text || '').slice(0, 2000)}|${String(paper.text || '').slice(-2000)}`).digest('hex');

/** The paper's index (built now if missing or out of date) */
export async function ensureIndex(paper) {
  const sig = sigOf(paper);
  const have = await PaperIndex.findOne({ paper: paper._id }).lean();
  if (have && have.sig === sig && (have.vecs || !embedOn())) return have;
  const chunks = have && have.sig === sig ? have.chunks : chunkPaper(paper);
  const vecs = await embed(chunks.map((c) => c.t));
  const buf = vecs ? Buffer.from(new Float32Array(vecs.flat()).buffer) : null;
  const doc = { user: paper.user, paper: paper._id, sig, chunks, dim: vecs ? DIM : 0, vecs: buf };
  await PaperIndex.updateOne({ paper: paper._id }, { $set: doc }, { upsert: true });
  return doc;
}

/* ---------- 2. Retrieve ---------- */
const vecAt = (ix, i) => {
  const b = Buffer.from(ix.vecs.buffer ?? ix.vecs);
  return new Float32Array(b.buffer, b.byteOffset + i * ix.dim * 4, ix.dim);
};

/**
 * The best passages for a question, across papers: [{ paper, page, text, title }]
 * k: how many; history: earlier questions (a follow-up like "and its limitations?" needs them).
 */
export async function retrieve(papers, question, history = [], k = 10) {
  const indexes = await Promise.all(papers.map((p) => ensureIndex(p)));
  const all = [];
  indexes.forEach((ix, pi) => ix.chunks.forEach((c, ci) => all.push({ pi, ci, page: c.p, text: c.t, file: pi })));
  if (!all.length) return { passages: [], signal: false };
  const query = [question, ...history.slice(-2)].join('\n');
  // key words (the question counts double)
  const kw = score(all, `${question} ${question} ${history.slice(-2).join(' ')}`);
  // meaning
  let sem = null;
  if (indexes.every((ix) => ix.vecs && ix.dim)) {
    const [qv] = (await embed([query])) || [];
    if (qv) sem = all.map((c) => { const v = vecAt(indexes[c.pi], c.ci); let s = 0; for (let i = 0; i < v.length; i += 1) s += v[i] * qv[i]; return s; });
  }
  const rank = (scores) => { const order = scores.map((s, i) => [s, i]).sort((a, b) => b[0] - a[0]); const r = new Array(scores.length); order.forEach(([, i], pos) => { r[i] = pos; }); return r; };
  const rk = rank(kw); const rs = sem ? rank(sem) : null;
  const fused = all.map((c, i) => ({ ...c, kw: kw[i], sem: sem ? sem[i] : 0, f: 1 / (60 + rk[i]) + (rs ? 1 / (60 + rs[i]) : 0) }));
  fused.sort((a, b) => b.f - a.f);
  // a few from each paper, no near-duplicates (overlapping neighbours)
  const cap = papers.length > 1 ? Math.max(3, Math.ceil(k * 0.6)) : k;
  const per = new Map(); const out = [];
  for (const c of fused) {
    if (out.length >= k) break;
    if ((per.get(c.pi) || 0) >= cap) continue;
    if (out.some((o) => o.pi === c.pi && Math.abs(o.ci - c.ci) === 0)) continue;
    per.set(c.pi, (per.get(c.pi) || 0) + 1); out.push(c);
  }
  // is anything in the papers actually about the question?
  const signal = out.some((c) => c.kw > 0.5) || (sem ? out.some((c) => c.sem > 0.55) : false);
  out.sort((a, b) => a.pi - b.pi || a.ci - b.ci);   // in reading order
  return { signal, passages: out.map((c) => ({ paper: String(papers[c.pi]._id), title: papers[c.pi].title, page: c.page, text: c.text })) };
}

/* ---------- 3. Answer ---------- */
const RULES = `You are a research assistant inside the student's notebook. You answer ONLY from the numbered SOURCES below, which are passages from the student's own papers.
Strict rules:
- Use only what the sources say. Do NOT use outside knowledge, even if you know the answer, and do not fill gaps with general facts.
- Put a citation right after every claim: [3] or [2][5]. Only cite numbers that exist in SOURCES.
- If the sources don't contain the answer, say exactly: "I couldn't find this in your sources." Then, in one sentence, say what the sources do cover that is closest. Never guess.
- If sources disagree, say so and cite each side.
- Keep numbers, names, units and method names exactly as written. Quote short phrases when wording matters.
- Be clear and well organized (short paragraphs, bullets, or a small Markdown table when comparing). Answer in the language of the question.`;

export function cleanCitations(answer, n) {
  return String(answer || '')
    .replace(/\[(\d+(?:\s*[,;]\s*\d+)*)\]/g, (whole, list) => {
      const ok = list.split(/[,;]/).map((x) => Number(x.trim())).filter((x) => x >= 1 && x <= n);
      return ok.length ? ok.map((x) => `[${x}]`).join('') : '';
    })
    .replace(/([^\s]) {2,}(?=\S)/g, '$1 ').replace(/[ \t]+([.,;:])/g, '$1').trim();
}

export async function answer({ question, history = [], passages }) {
  const model = config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw Object.assign(new Error('The AI is not set up on this server'), { status: 503 });
  const sources = passages.map((p, i) => `[${i + 1}] (${p.title.slice(0, 80)}, ${p.page ? `p. ${p.page}` : 'abstract'})\n${p.text}`).join('\n\n');
  const convo = history.slice(-6).map((m) => ({ role: m.role === 'ai' ? 'assistant' : 'user', content: m.text.slice(0, 2500) }));
  const user = `SOURCES:\n${sources}\n\nQUESTION: ${question}`;
  const res = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(90_000),
    headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
    body: JSON.stringify({ model, temperature: 0.1, max_tokens: 2500, reasoning_effort: 'low', messages: [{ role: 'system', content: RULES }, ...convo, { role: 'user', content: user }] }),
  }, { shrinkForBackup: (msgs) => [msgs[0], ...msgs.slice(-3, -1), { role: 'user', content: user.slice(0, 13_000) }] });
  if (!res.ok) throw Object.assign(new Error(res.status === 429 ? 'The AI is busy. Try again in a minute.' : 'The AI could not answer this time. Try again.'), { status: res.status === 429 ? 429 : 502 });
  const data = await res.json().catch(() => null);
  return cleanCitations(data?.choices?.[0]?.message?.content, passages.length);
}

/* ---------- Notebook guide ---------- */
const GUIDE = `You write a short guide to ONE research paper, using only its text below (no outside knowledge).
Reply with JSON only: {"summary":"4-6 sentences: the problem, the method, the data, the main results with numbers, and limitations, as stated in the paper","points":["5-7 key points, each one sentence, with numbers where the paper gives them"],"questions":["5 specific questions a reader could ask this paper (they must be answerable from it)"]}`;

export async function paperGuide(paper) {
  const ix = await ensureIndex(paper);
  const text = ix.chunks.map((c) => c.t).join('\n');
  const head = text.slice(0, 14_000); const tail = text.length > 20_000 ? `\n…\n${text.slice(-6_000)}` : text.slice(14_000, 20_000);
  const g = await askJson({ system: GUIDE, user: `Title: ${paper.title}\n\n${head}${tail}`, maxTokens: 1500, timeoutMs: 60_000, effort: 'low' });
  return {
    summary: String(g?.summary || '').slice(0, 2000),
    points: (Array.isArray(g?.points) ? g.points : []).map((x) => String(x).slice(0, 400)).slice(0, 8),
    questions: (Array.isArray(g?.questions) ? g.questions : []).map((x) => String(x).slice(0, 300)).slice(0, 6),
    at: new Date(),
  };
}

/**
 * For each citation, the 1–2 sentences of its passage that best match the claims it backs,
 * so the PDF marks just that, not the whole passage.
 */
const toks = (s) => new Set((String(s).toLowerCase().match(/[a-z0-9][a-z0-9.+-]*[a-z0-9]|[a-z0-9]/g) || []).filter((w) => w.length > 2 || /\d/.test(w)));
export function pickQuotes(answerText, passages) {
  const claims = new Map();
  const re = /\[(\d+)\]/g; let m;
  while ((m = re.exec(answerText))) {
    const before = answerText.slice(Math.max(0, m.index - 300), m.index);
    const claim = before.split(/(?<=[.!?:])\s+|\n|\]\s*/).filter((x) => x.trim()).at(-1) || before;
    const n = Number(m[1]);
    claims.set(n, `${claims.get(n) || ''} ${claim}`);
  }
  const out = new Map();
  for (const [n, claim] of claims) {
    const text = passages[n - 1]?.text;
    if (!text) continue;
    const sents = text.replace(/\s+/g, ' ').split(/(?<=[.!?])\s+(?=[A-Z0-9(])/).filter((s) => s.length > 3);
    const want = toks(claim);
    let best = { s: -1, q: text.slice(0, 600) };
    for (let i = 0; i < sents.length; i += 1) {
      for (const w of [1, 2]) {
        const q = sents.slice(i, i + w).join(' ');
        if (q.length > 700) continue;
        const have = toks(q); let hit = 0;
        for (const t of want) if (have.has(t)) hit += /\d/.test(t) ? 2 : 1;   // numbers matter most
        const s = hit / Math.sqrt(have.size + 4) - (w - 1) * 0.15;
        if (s > best.s) best = { s, q };
      }
    }
    out.set(n, best.s > 0.3 ? best.q : text.slice(0, 600));
  }
  return out;
}
