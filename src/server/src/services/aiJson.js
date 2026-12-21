/**
 * One AI request that must answer with JSON (practice exams, grading, citations…).
 * Uses the main AI, and the backup when the main one is busy (llmGuard.js).
 * Returns the parsed object, or throws an HttpError the student can read.
 */
import { config } from '../config.js';
import { fetchLLM } from './llmGuard.js';
import { HttpError } from '../middleware/error.js';

export function parseJson(raw) {
  const s = String(raw || '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '');
  try { return JSON.parse(s); } catch { /* look for the JSON inside */ }
  const m = s.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (m) try { return JSON.parse(m[0]); } catch { /* not JSON */ }
  return null;
}

/** Takes parts from the whole text (beginning, middle, end) so a long file is covered evenly */
export function spread(text, max) {
  const s = String(text || '');
  if (s.length <= max) return s;
  const parts = 12; const size = Math.floor(max / parts);
  const out = [];
  for (let i = 0; i < parts; i += 1) {
    const at = Math.floor((s.length - size) * (i / (parts - 1)));
    out.push(s.slice(at, at + size));
  }
  return out.join('\n…\n');
}

export const aiReady = () => Boolean(config.llm.baseUrl && (config.llm.chatModel || config.llm.model));

export async function askJson({ system, user, maxTokens = 4000, timeoutMs = 90_000, temperature = 0.3, backupUser, effort = 'low' }) {
  const model = config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw new HttpError(503, 'The AI is not set up on this server');
  let upstream;
  try {
    upstream = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
      method: 'POST',
      signal: AbortSignal.timeout(timeoutMs),
      headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
      body: JSON.stringify({
        model, temperature, max_tokens: maxTokens,
        // Writing questions or cards needs little "thinking": low keeps it fast (LLM_REASONING_EFFORT is for chat)
        ...(effort ? { reasoning_effort: effort } : {}),
        response_format: { type: 'json_object' },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    }, { shrinkForBackup: (msgs) => [msgs[0], { role: 'user', content: backupUser || String(user).slice(0, 14_000) }] });
  } catch {
    throw new HttpError(503, 'The AI is not answering right now. Try again in a minute.');
  }
  if (!upstream.ok) throw new HttpError(upstream.status === 429 ? 429 : 502, upstream.status === 429 ? 'The AI is busy. Try again in a minute.' : 'The AI could not do this right now. Try again.');
  const data = await upstream.json().catch(() => null);
  const out = parseJson(data?.choices?.[0]?.message?.content);
  if (!out) throw new HttpError(502, 'The AI gave an answer that could not be read. Try again.');
  return out;
}

/** A simple per-student limit for AI features: n uses an hour */
export function hourlyLimit(n) {
  const uses = new Map();
  return (userId) => {
    const now = Date.now();
    const list = (uses.get(String(userId)) || []).filter((t) => now - t < 3600_000);
    if (list.length >= n) throw new HttpError(429, 'You used this a lot this hour. Try again a bit later.');
    uses.set(String(userId), [...list, now]);
  };
}

/**
 * Splits material into parts (by length, at paragraph breaks) so several AI requests can work at the
 * same time: each writes questions or cards for its own part, which is faster and covers the whole text.
 */
export function splitMaterial(text, parts) {
  const s = String(text || '');
  if (parts <= 1 || s.length < 6000) return [s];
  const size = Math.ceil(s.length / parts);
  const out = []; let at = 0;
  while (at < s.length && out.length < parts) {
    let end = out.length === parts - 1 ? s.length : Math.min(s.length, at + size);
    if (end < s.length) { const br = s.lastIndexOf('\n', end); if (br > at + size * 0.6) end = br; }
    out.push(s.slice(at, end)); at = end;
  }
  return out.filter((x) => x.trim().length > 200);
}

/** How many requests to run at once for n items (questions or cards) */
export const partsFor = (n, textLength) => (textLength < 6000 ? 1 : n >= 24 ? 3 : n >= 10 ? 2 : 1);
