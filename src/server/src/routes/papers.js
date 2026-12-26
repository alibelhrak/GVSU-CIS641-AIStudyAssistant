/**
 * Paper library: papers by DOI, arXiv id or PDF, with their details for citations (the browser formats
 * APA, IEEE, MLA and BibTeX), notes, tags, and Ask AI over the PDFs' text.
 *
 *   GET    /api/papers                    the library (without PDF text)
 *   POST   /api/papers/lookup             { query: DOI | arXiv id | doi.org or arxiv.org link } → details (not saved)
 *   POST   /api/papers                    { title, authors, year, … } → saved
 *   POST   /api/papers/upload             form-data: file (PDF), meta (JSON details), text (the PDF's text, read in the browser)
 *   GET    /api/papers/:id                one paper (with notes; ?text=1 adds the PDF text)
 *   PATCH  /api/papers/:id                any detail, notes, tags, read, course
 *   POST   /api/papers/:id/pdf            form-data: file, text: add or replace the PDF
 *   GET    /api/papers/:id/pdf            the PDF
 *   DELETE /api/papers/:id
 *   POST   /api/papers/ask                { question, ids? } → { answer (Markdown with [n] citations), sources }
 */
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { Course, Highlight, Paper, PaperChat, PaperIndex } from '../models/index.js';
import { answer, ensureIndex, paperGuide, pickQuotes, retrieve } from '../services/rag.js';
import { MAX_STORED_FILE, deleteStored, sendStored, storeFiles } from '../services/storage.js';
import { maxFile, UPLOAD_CAP } from '../services/cloud.js';
import { buildFileContext } from '../services/fileContext.js';
import { fetchLLM } from '../services/llmGuard.js';
import { hourlyLimit } from '../services/aiJson.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const MAX_PAPERS = 500;
const MAX_TEXT = 800_000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: UPLOAD_CAP, files: 1, fieldSize: 4 * 1024 * 1024 } });   // storeFiles() checks the real limit
const askLimit = hourlyLimit(40);
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const oid = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Paper not found'); return id; };
const mine = async (req) => { const p = await Paper.findOne({ _id: oid(req.params.id), user: req.userId }); if (!p) throw new HttpError(404, 'Paper not found'); return p; };

const view = (p, withText = false) => {
  const { text, ...rest } = p.toJSON ? p.toJSON() : { ...p, id: String(p._id) };
  delete rest._id; delete rest.__v; delete rest.user;
  return { ...rest, id: String(p._id), hasPdf: Boolean(p.pdf), pdf: undefined, ...(withText ? { text } : {}) };
};

/* ---------- Details from a DOI or arXiv id ---------- */
export function parseId(q) {
  const s = String(q || '').trim();
  const doi = s.match(/10\.\d{4,9}\/[^\s"<>]+/)?.[0]?.replace(/[.,;)\]]+$/, '');
  if (doi && !/arxiv/i.test(doi)) return { doi };
  const ax = s.match(/(?:arxiv\.org\/(?:abs|pdf)\/|arxiv:\s*)?(\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})(v\d+)?/i);
  if (ax && (/arxiv/i.test(s) || /^\d{4}\.\d{4,5}(v\d+)?$/.test(s))) return { arxiv: ax[1] };
  if (doi) { const m = doi.match(/arxiv\.(\d{4}\.\d{4,5})/i); if (m) return { arxiv: m[1] }; return { doi }; }
  return {};
}
const stripTags = (s) => String(s || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const TYPES = { 'journal-article': 'article', 'proceedings-article': 'conference', 'book-chapter': 'chapter', book: 'book', 'posted-content': 'preprint', dissertation: 'thesis' };

async function fromCrossref(doi) {
  const res = await fetch(`https://api.crossref.org/works/${encodeURIComponent(doi)}`, { headers: { 'User-Agent': `StudyPilot/1.0 (mailto:${config.reportEmail || 'support@example.com'})` }, signal: AbortSignal.timeout(12_000) });
  if (res.status === 404) throw new HttpError(404, 'No paper was found with that DOI. Check it, or add the details by hand.');
  if (!res.ok) throw new HttpError(502, 'Crossref did not answer. Try again, or add the details by hand.');
  const m = (await res.json()).message || {};
  const date = m.issued?.['date-parts']?.[0] || m.published?.['date-parts']?.[0] || [];
  return {
    type: TYPES[m.type] || 'article', title: stripTags(m.title?.[0]) || 'Untitled',
    authors: (m.author || []).slice(0, 60).map((a) => ({ given: clean(a.given, 80), family: clean(a.family || a.name, 80) })),
    year: date[0] || null, venue: stripTags(m['container-title']?.[0] || m['event']?.name || ''),
    volume: clean(m.volume, 20), issue: clean(m.issue, 20), pages: clean(m.page, 30), publisher: clean(m.publisher, 200),
    doi: clean(m.DOI || doi, 200).toLowerCase(), url: clean(m.URL, 1000) || `https://doi.org/${doi}`, abstract: stripTags(m.abstract).replace(/^Abstract\s*/i, '').slice(0, 6000),
  };
}

async function fromArxiv(id) {
  const res = await fetch(`https://export.arxiv.org/api/query?id_list=${encodeURIComponent(id)}`, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new HttpError(502, 'arXiv did not answer. Try again, or add the details by hand.');
  const xml = await res.text();
  const entry = xml.split('<entry>')[1];
  if (!entry) throw new HttpError(404, 'No paper was found with that arXiv id.');
  const tag = (t, s = entry) => (s.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)) || [])[1] || '';
  const names = [...entry.matchAll(/<author>\s*<name>([\s\S]*?)<\/name>/g)].map((x) => x[1].trim());
  const doi = tag('arxiv:doi');
  return {
    type: 'preprint', title: stripTags(tag('title')) || 'Untitled',
    authors: names.slice(0, 60).map((n) => { const parts = n.split(/\s+/); return { given: clean(parts.slice(0, -1).join(' '), 80), family: clean(parts.at(-1), 80) }; }),
    year: Number(tag('published').slice(0, 4)) || null, venue: 'arXiv', arxiv: id, doi: clean(doi, 200).toLowerCase(),
    url: `https://arxiv.org/abs/${id}`, abstract: stripTags(tag('summary')).slice(0, 6000), publisher: 'arXiv',
  };
}

export async function lookup(query) {
  const id = parseId(query);
  if (id.doi) return fromCrossref(id.doi);
  if (id.arxiv) return fromArxiv(id.arxiv);
  throw new HttpError(400, 'Paste a DOI (10.xxxx/…), a doi.org link, or an arXiv id or link.');
}

function details(b = {}) {
  const out = {};
  const str = { type: 40, title: 500, venue: 300, volume: 20, issue: 20, pages: 30, publisher: 200, doi: 200, arxiv: 40, url: 1000 };
  for (const [k, max] of Object.entries(str)) if (b[k] !== undefined) out[k] = clean(b[k], max);
  if (out.doi) out.doi = out.doi.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase();
  if (b.abstract !== undefined) out.abstract = String(b.abstract || '').trim().slice(0, 6000);
  if (b.notes !== undefined) out.notes = String(b.notes || '').slice(0, 10000);
  if (b.year !== undefined) out.year = Number(b.year) >= 1000 && Number(b.year) <= 3000 ? Math.round(Number(b.year)) : null;
  if (Array.isArray(b.authors)) out.authors = b.authors.slice(0, 60).map((a) => ({ given: clean(a?.given, 80), family: clean(a?.family, 80) })).filter((a) => a.given || a.family);
  if (Array.isArray(b.tags)) out.tags = [...new Set(b.tags.map((t) => clean(t, 40).toLowerCase()).filter(Boolean))].slice(0, 20);
  if (typeof b.read === 'boolean') out.read = b.read;
  return out;
}
async function courseOf(req, course) {
  if (course === undefined) return undefined;
  if (!course) return null;
  if (!mongoose.isValidObjectId(course) || !(await Course.exists({ _id: course, user: req.userId }))) throw new HttpError(400, 'Unknown course');
  return course;
}
async function roomLeft(req) {
  if ((await Paper.countDocuments({ user: req.userId })) >= MAX_PAPERS) throw new HttpError(400, `Your library holds up to ${MAX_PAPERS} papers`);
}
async function duplicate(req, d) {
  const or = [d.doi && { doi: d.doi }, d.arxiv && { arxiv: d.arxiv }].filter(Boolean);
  return or.length ? Paper.findOne({ user: req.userId, $or: or }).select('title').lean() : null;
}

/* ---------- Routes ---------- */
r.get('/', h(async (req, res) => {
  const list = await Paper.find({ user: req.userId }).select('-text').sort({ createdAt: -1 }).lean();
  res.json(list.map((p) => view(p)));
}));

r.post('/lookup', h(async (req, res) => { res.json(await lookup(req.body?.query)); }));

r.post('/', h(async (req, res) => {
  await roomLeft(req);
  const d = details(req.body);
  if (!d.title) throw new HttpError(400, 'Give the paper a title');
  const dup = await duplicate(req, d);
  if (dup) throw new HttpError(409, `“${dup.title}” is already in your library`);
  const p = await Paper.create({ ...d, course: (await courseOf(req, req.body?.course)) ?? null, user: req.userId });
  res.status(201).json(view(p));
}));

const takePdf = (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, `This PDF is larger than ${Math.round(maxFile(MAX_STORED_FILE) / 1048576)} MB.`));
  return next(err);
});
const pdfName = (f) => Buffer.from(f.originalname || 'paper.pdf', 'latin1').toString('utf8');

r.post('/upload', takePdf, h(async (req, res) => {
  await roomLeft(req);
  if (!req.file) throw new HttpError(400, 'Choose a PDF');
  let meta = {};
  try { meta = JSON.parse(req.body.meta || '{}'); } catch { /* none */ }
  const d = details(meta);
  if (!d.title) d.title = clean(pdfName(req.file).replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '), 500) || 'Untitled paper';
  const dup = await duplicate(req, d);
  if (dup) throw new HttpError(409, `“${dup.title}” is already in your library`);
  const [stored] = await storeFiles(req.userId, 'paper', [{ name: pdfName(req.file), mimeType: 'application/pdf', buffer: req.file.buffer }]);
  const text = String(req.body.text || '').slice(0, MAX_TEXT);
  const p = await Paper.create({ ...d, course: (await courseOf(req, meta.course)) ?? null, user: req.userId, pdf: stored._id, pdfName: stored.name, text, pageCount: Number(req.body.pages) || (text.match(/\[Page \d+\]/g) || []).length });
  ensureIndex(p).catch(() => {});   // the notebook is ready sooner
  res.status(201).json(view(p));
}));

/* ---------- Notebook (RAG): answers only from the chosen papers ---------- */
const nbLimit = hourlyLimit(60);
const guideLimit = hourlyLimit(30);
async function papersFor(req, raw) {
  const ids = [...new Set(String(raw || '').split(',').filter((x) => mongoose.isValidObjectId(x)))].slice(0, 20);
  if (!ids.length) throw new HttpError(400, 'Choose at least one paper');
  const list = await Paper.find({ _id: { $in: ids }, user: req.userId });
  if (!list.length) throw new HttpError(404, 'Paper not found');
  const order = new Map(ids.map((x, i) => [x, i]));
  return list.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)));
}
const keyOf = (papers) => papers.map((p) => String(p._id)).sort().join(',');
const msgView = (m) => ({ role: m.role, text: m.text, cites: m.cites || [], at: m.at });

r.get('/notebook', h(async (req, res) => {
  const papers = await papersFor(req, req.query.ids);
  const chat = await PaperChat.findOne({ user: req.userId, key: keyOf(papers) }).lean();
  res.json({ messages: (chat?.messages || []).map(msgView) });
}));

r.post('/notebook', h(async (req, res) => {
  const question = String(req.body?.question || '').trim().slice(0, 2000);
  if (!question) throw new HttpError(400, 'Ask a question');
  nbLimit(req.userId);
  const papers = await papersFor(req, Array.isArray(req.body?.ids) ? req.body.ids.join(',') : req.body?.ids);
  const key = keyOf(papers);
  const chat = await PaperChat.findOne({ user: req.userId, key }) || new PaperChat({ user: req.userId, key, papers: papers.map((p) => p._id), messages: [] });
  const history = chat.messages.slice(-6);
  const { passages, signal } = await retrieve(papers, question, history.filter((m) => m.role === 'user').map((m) => m.text), papers.length > 1 ? 12 : 9);
  let text; let cites = [];
  if (!passages.length) text = 'Your sources have no text yet. Add the PDF of the paper, so its full text can be searched.';
  else if (!signal && !history.length) text = 'I couldn’t find this in your sources. Try asking with words the paper uses, or check that the right papers are selected.';
  else {
    try { text = await answer({ question, history: history.map((m) => ({ role: m.role, text: m.text })), passages }); } catch (err) { throw new HttpError(err.status || 502, err.message); }
    const quotes = pickQuotes(text, passages);   // the sentences each citation stands on
    cites = passages.map((p, i) => ({ n: i + 1, paper: p.paper, page: p.page, quote: quotes.get(i + 1) })).filter((c) => c.quote);
  }
  const now = new Date();
  chat.messages.push({ role: 'user', text: question, cites: [], at: now }, { role: 'ai', text, cites, at: now });
  if (chat.messages.length > 200) chat.messages = chat.messages.slice(-200);
  await chat.save();
  res.json({ question: msgView(chat.messages.at(-2)), answer: msgView(chat.messages.at(-1)) });
}));

r.delete('/notebook', h(async (req, res) => {
  const papers = await papersFor(req, req.query.ids);
  await PaperChat.deleteOne({ user: req.userId, key: keyOf(papers) });
  res.json({ ok: true });
}));

/** Summary, key points and suggested questions of one paper (written once, then kept) */
r.post('/:id/guide', h(async (req, res) => {
  const p = await mine(req);
  if (p.guide?.summary && !req.body?.again) return res.json(p.guide);
  guideLimit(req.userId);
  try { p.guide = await paperGuide(p); } catch (err) { throw new HttpError(err.status || 502, err.message || 'The guide could not be written'); }
  await p.save();
  res.json(p.guide);
}));

r.get('/:id', h(async (req, res) => { res.json(view(await mine(req), req.query.text === '1')); }));

r.patch('/:id', h(async (req, res) => {
  const p = await mine(req);
  Object.assign(p, details(req.body));
  const c = await courseOf(req, req.body?.course);
  if (c !== undefined) p.course = c;
  if (!p.title) throw new HttpError(400, 'Give the paper a title');
  await p.save();
  res.json(view(p));
}));

r.post('/:id/pdf', takePdf, h(async (req, res) => {
  const p = await mine(req);
  if (!req.file) throw new HttpError(400, 'Choose a PDF');
  const [stored] = await storeFiles(req.userId, 'paper', [{ name: pdfName(req.file), mimeType: 'application/pdf', buffer: req.file.buffer }]);
  if (p.pdf) await deleteStored([p.pdf]);
  p.pdf = stored._id; p.pdfName = stored.name;
  p.text = String(req.body.text || '').slice(0, MAX_TEXT);
  p.pageCount = Number(req.body.pages) || (p.text.match(/\[Page \d+\]/g) || []).length;
  p.guide = undefined;
  await p.save();
  ensureIndex(p).catch(() => {});
  res.json(view(p));
}));

r.get('/:id/pdf', h(async (req, res) => {
  const p = await mine(req);
  if (!p.pdf) throw new HttpError(404, 'This paper has no PDF yet');
  await sendStored(res, p.pdf, req.userId, { name: p.pdfName || `${p.title}.pdf`, download: req.query.download !== undefined, req });
}));

r.delete('/:id', h(async (req, res) => {
  const p = await mine(req);
  if (p.pdf) await deleteStored([p.pdf]);
  await Highlight.deleteMany({ user: req.userId, target: 'paper', ref: p._id });
  await PaperIndex.deleteMany({ paper: p._id });
  await p.deleteOne();
  res.json({ ok: true });
}));

/* ---------- Ask AI over the library ---------- */
const ASK = `You answer a graduate student's question using ONLY the excerpts from papers in their library below.
- Cite every claim with the paper number and page, like [2, p. 5] (or [2] when there is no page). Several sources: [1, p. 3; 4, p. 9].
- Compare papers when the question asks (methods, datasets, metrics, results, limitations). A short table is fine.
- If the excerpts don't answer the question, say so plainly and say what is missing. Never invent results, numbers or references.
- Write clearly, in Markdown, in the language of the question.`;

r.post('/ask', h(async (req, res) => {
  const question = String(req.body?.question || '').trim().slice(0, 2000);
  if (!question) throw new HttpError(400, 'Ask a question');
  const model = config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw new HttpError(503, 'The AI is not set up on this server');
  askLimit(req.userId);
  const q = { user: req.userId };
  if (Array.isArray(req.body?.ids) && req.body.ids.length) q._id = { $in: req.body.ids.filter((x) => mongoose.isValidObjectId(x)).slice(0, 50) };
  const papers = await Paper.find(q).select('title authors year venue abstract text').sort({ createdAt: -1 }).limit(50).lean();
  if (!papers.length) throw new HttpError(400, 'Add some papers to your library first');
  const files = papers.map((p, i) => ({ name: `[${i + 1}] ${p.title}`, text: p.text || `[Page 1]\n${p.title}\n${p.abstract || '(no PDF or abstract)'}` }));
  const ctx = buildFileContext(files, question, 50_000);
  const list = papers.map((p, i) => `[${i + 1}] ${p.title} (${(p.authors || []).slice(0, 3).map((a) => a.family).join(', ')}${p.authors?.length > 3 ? ' et al.' : ''}${p.year ? `, ${p.year}` : ''})`).join('\n');
  const user = `Papers (cite them by number):\n${list}\n\nExcerpts (each file is named with its paper number in brackets; [Page N] marks pages):\n${ctx}\n\nQuestion: ${question}`;
  let upstream;
  try {
    upstream = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST', signal: AbortSignal.timeout(90_000),
      headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
      body: JSON.stringify({ model, temperature: 0.2, max_tokens: 3000, messages: [{ role: 'system', content: ASK }, { role: 'user', content: user }] }),
    }, { shrinkForBackup: (msgs) => [msgs[0], { role: 'user', content: user.slice(0, 14_000) }] });
  } catch { throw new HttpError(503, 'The AI is not answering right now. Try again in a minute.'); }
  if (!upstream.ok) throw new HttpError(upstream.status === 429 ? 429 : 502, upstream.status === 429 ? 'The AI is busy. Try again in a minute.' : 'The AI could not answer this time. Try again.');
  const data = await upstream.json().catch(() => null);
  const answer = String(data?.choices?.[0]?.message?.content || '').trim();
  if (!answer) throw new HttpError(502, 'The AI gave an empty answer. Try again.');
  res.json({ answer, sources: papers.map((p, i) => ({ n: i + 1, id: String(p._id), title: p.title })) });
}));

export default r;
