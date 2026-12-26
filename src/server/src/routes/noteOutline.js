/**
 * POST /api/note-outline/:id  { sections: [{ key, heading, text }], keys: [every section's key] } → { summaries: { key: "one line" } }
 * The browser sends a few sections at a time (a long page in one AI call took too long).
 * The outline beside a page (client lib/NoteOutline.jsx) shows each heading with a one-line summary of its section.
 * Summaries are written once per section and kept (NoteSummary); a section that changes gets a new key, so only
 * changed sections are summarized again. Anyone who can open the page can read its outline.
 */
import { Router } from 'express';
import { NoteSummary } from '../models/index.js';
import { noteAccess } from '../services/access.js';
import { aiReady, askJson, hourlyLimit } from '../services/aiJson.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const limit = hourlyLimit(240);   // per request of up to 8 sections
const SYSTEM = `You write the outline of a student's note page. For each section, write ONE short line (at most 14 words) that says what the section is about or its key point, so the student can find it at a glance.
Use only what the section says. Write in the same language as the section. No "This section…", no quotes, no ending period.
Reply with JSON only: {"summaries":[{"key":"…","summary":"…"}]}`;

r.post('/:id', h(async (req, res) => {
  const { note, role } = await noteAccess(req.params.id, req.userId, '_id');
  if (!note || !role) throw new HttpError(404, 'Page not found');
  const sections = (Array.isArray(req.body?.sections) ? req.body.sections : []).slice(0, 8)
    .map((s) => ({ key: String(s?.key || '').slice(0, 40), heading: String(s?.heading || '').slice(0, 200), text: String(s?.text || '').slice(0, 2500) }))
    .filter((s) => s.key);
  const keys = sections.map((s) => s.key);
  const all = Array.isArray(req.body?.keys) ? req.body.keys.slice(0, 300).map((k) => String(k).slice(0, 40)) : keys;
  const have = await NoteSummary.find({ note: note._id, key: { $in: keys } }).lean();
  const out = Object.fromEntries(have.map((x) => [x.key, x.summary]));
  // only sections with something to summarize (a heading with a line or two under it)
  const missing = sections.filter((s) => !(s.key in out) && s.text.replace(/\s+/g, ' ').trim().length >= 40);
  if (missing.length && aiReady()) {
    limit(req.userId);
    const user = missing.map((s) => `KEY: ${s.key}\nHEADING: ${s.heading}\nSECTION:\n${s.text}`).join('\n\n---\n\n');
    try {
      const j = await askJson({ system: SYSTEM, user, maxTokens: 120 + 40 * missing.length, timeoutMs: 40_000, temperature: 0.2, effort: 'low' });
      const got = (Array.isArray(j?.summaries) ? j.summaries : [])
        .map((x) => ({ key: String(x?.key || ''), summary: String(x?.summary || '').replace(/^["'\s]+|["'.\s]+$/g, '').slice(0, 160) }))
        .filter((x) => x.summary && missing.some((m) => m.key === x.key));
      for (const g of got) out[g.key] = g.summary;
      if (got.length) await NoteSummary.bulkWrite(got.map((g) => ({ updateOne: { filter: { note: note._id, key: g.key }, update: { $set: { summary: g.summary } }, upsert: true } })));
    } catch (err) {
      if (err.status === 429) throw err;
      console.warn('Outline summaries failed:', err.message);   // the outline still shows the headings
    }
  }
  // forget summaries of sections that no longer exist
  NoteSummary.deleteMany({ note: note._id, key: { $nin: [...new Set([...all, ...keys])] } }).catch(() => {});
  res.json({ summaries: out });
}));

export default r;
