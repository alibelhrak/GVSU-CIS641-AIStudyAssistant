/**
 * Two safety nets for the AI service.
 *
 * fetchLLM: when the service says "too many requests" (HTTP 429, common on free plans), wait the time it
 * asks for (up to about a minute) and try again, three times at most, instead of failing straight away.
 * onWait(ms) lets the caller tell the student it is waiting.
 *
 * isGarbled: some models sometimes get stuck and stream "... … ..." for hundreds of lines. This spots it
 * (almost no letters in the last part of the text) so the server can stop and clean up the answer.
 */
import { config } from '../config.js';

const sleep = (ms, signal) => new Promise((resolve) => {
  const t = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => { clearTimeout(t); resolve(); }, { once: true });
});

/** How long the service asks us to wait, in ms (Retry-After, or Groq's x-ratelimit-reset-* headers) */
function waitFor(res) {
  const after = Number(res.headers.get('retry-after'));
  if (Number.isFinite(after) && after > 0) return after * 1000;
  const reset = res.headers.get('x-ratelimit-reset-tokens') || res.headers.get('x-ratelimit-reset-requests') || '';
  const m = reset.match(/(?:(\d+)m)?([\d.]+)s/);
  if (m) return ((Number(m[1]) || 0) * 60 + Number(m[2])) * 1000;
  return 6000;
}

/**
 * Main service first. If it is out of free requests (429), down (5xx), unreachable or silent for MAIN_WAIT, the same request
 * goes to the backup service (LLM_BACKUP_*), and the main one is skipped for a while.
 */
let mainPausedUntil = 0;
const MAIN_PAUSE_MAX = 60 * 60 * 1000;
const MAIN_WAIT = Number(process.env.LLM_MAIN_WAIT_MS) || 25_000;   // how long to wait for the main service to start streaming an answer
const MAIN_WAIT_WHOLE = Math.max(MAIN_WAIT, 70_000);              // ...or to send a whole (not streamed) answer

/**
 * Some backups take only so many tokens per request (Groq's free plan: 8,000 a minute, counting the answer's
 * max_tokens). LLM_BACKUP_MAX_TOKENS sets it; for Groq it defaults to 7,500. 0 = no limit.
 */
function backupBudget() {
  const set = Number(process.env.LLM_BACKUP_MAX_TOKENS);
  if (Number.isFinite(set) && process.env.LLM_BACKUP_MAX_TOKENS !== '') return set;
  return /groq\.com/.test(config.llm.backup.baseUrl) ? 7500 : 0;
}
const tokensOf = (s) => Math.ceil(String(s).length / 3.3);   // a safe guess (real counts are usually lower)
const CUT_NOTE = '\n[... the rest was left out to fit the backup AI ...]';

/** Shortens the longest texts (the page, file excerpts) until the request fits the budget; the newest message stays whole */
export function fitBudget(body, budget) {
  if (!budget || !Array.isArray(body.messages)) return body;
  body.max_tokens = Math.min(body.max_tokens || 1500, Math.max(600, Math.floor(budget * 0.2)));
  const fixed = tokensOf(JSON.stringify(body.tools || [])) + 60 * body.messages.length + 150 + body.max_tokens;
  // every piece of text that can be shortened: [get, set]
  const slots = [];
  body.messages.forEach((m, i) => {
    const last = i === body.messages.length - 1;
    if (typeof m.content === 'string') slots.push({ last, get: () => m.content, set: (v) => { m.content = v; } });
    else if (Array.isArray(m.content)) for (const part of m.content) if (part?.type === 'text') slots.push({ last, get: () => part.text, set: (v) => { part.text = v; } });
  });
  let cut = false;
  const total = () => slots.reduce((n, s) => n + tokensOf(s.get() || ''), 0) + fixed;
  for (let guard = 0; guard < 50 && total() > budget; guard += 1) {
    const pick = slots.filter((s) => !s.last).sort((a, b) => (b.get() || '').length - (a.get() || '').length)[0]
      || slots.sort((a, b) => (b.get() || '').length - (a.get() || '').length)[0];
    const text = pick?.get() || '';
    if (text.length <= 400) break;
    const overChars = Math.ceil((total() - budget) * 3.3) + CUT_NOTE.length + 20;
    pick.set(text.slice(0, Math.max(300, text.length - overChars)).replace(/\.\.\. the rest was left out[\s\S]*$/, '') + CUT_NOTE);
    cut = true;
  }
  // it saw only part of the page: rewriting the whole page would lose the rest
  if (cut && Array.isArray(body.tools)) {
    body.tools = body.tools.filter((t) => t?.function?.name !== 'replace_page');
    if (!body.tools.length) { delete body.tools; delete body.tool_choice; }
  }
  return body;
}

/** The request rewritten for the backup service, or null if there is none for it */
export function forBackup(url, options, shrinkForBackup) {
  const b = config.llm.backup;
  const main = config.llm.baseUrl;
  if (!b.baseUrl || !main || !url.startsWith(`${main}/`)) return null;
  let body;
  try { body = JSON.parse(options.body); } catch { return null; }
  const pictures = JSON.stringify(body.messages || []).includes('"image_url"');
  const model = pictures ? b.visionModel : body.model === config.llm.chatModel ? b.chatModel : b.model;
  if (!model) return null;
  body.model = model;
  delete body.reasoning_effort;
  // Smaller file excerpts for the backup's free plan
  if (shrinkForBackup && Array.isArray(body.messages)) body.messages = shrinkForBackup(body.messages);
  fitBudget(body, backupBudget());
  // Gemini's "thought signatures" on tool calls mean nothing to another service
  for (const m of body.messages || []) for (const tc of m.tool_calls || []) delete tc.extra_content;
  const headers = { ...(options.headers || {}) };
  delete headers.Authorization;
  if (b.apiKey) headers.Authorization = `Bearer ${b.apiKey}`;
  return [b.baseUrl + url.slice(main.length), { ...options, headers, body: JSON.stringify(body) }];
}

/** Adds the optional "thinking" setting to requests for the main service */
function forMain(url, options) {
  if (!config.llm.reasoningEffort || !url.startsWith(`${config.llm.baseUrl}/`)) return options;
  try {
    const body = JSON.parse(options.body);
    if (body.reasoning_effort === undefined) body.reasoning_effort = config.llm.reasoningEffort;
    return { ...options, body: JSON.stringify(body) };
  } catch { return options; }
}

const OVERLOADED = new Set([500, 502, 503, 504]);   // "high demand" and other short outages
const BUSY_WAITS = [1500, 4000];

async function withRetries(url, options, { retries = 3, maxWait = 65000, onWait } = {}) {
  let busy = 0;
  for (let attempt = 0; ; attempt += 1) {
    const res = await fetch(url, options);
    // overloaded for a moment (Gemini: 503 "high demand"): wait a little and ask again, twice at most
    if (OVERLOADED.has(res.status) && busy < BUSY_WAITS.length) {
      const ms = BUSY_WAITS[busy]; busy += 1;
      console.warn(`AI service answered ${res.status}. Trying again in ${ms / 1000} s`);
      await res.body?.cancel().catch(() => {});
      await sleep(ms, options.signal);
      if (options.signal?.aborted) return res;
      attempt -= 1;
      continue;
    }
    if (res.status !== 429 || attempt >= retries) return res;
    const ms = waitFor(res);
    if (ms > maxWait) return res;
    console.warn(`AI service is busy (429). Trying again in ${Math.ceil(ms / 1000)} s`);
    onWait?.(ms);
    await res.body?.cancel().catch(() => {});
    await sleep(ms + 400, options.signal);
    if (options.signal?.aborted) return res;
  }
}

/** The same request with another model of the main service (LLM_FALLBACK_MODEL), or null */
function withFallbackModel(url, options) {
  const fb = config.llm.fallbackModel;
  if (!fb || !url.startsWith(`${config.llm.baseUrl}/`)) return null;
  try {
    const body = JSON.parse(options.body);
    if (body.model === fb || JSON.stringify(body.messages || []).includes('"image_url"')) return null;
    return { ...options, body: JSON.stringify({ ...body, model: fb }) };
  } catch { return null; }
}

/** When one model is overloaded, another model of the same service usually isn't */
async function mainThenFallbackModel(url, options, opts) {
  const res = await withRetries(url, options, opts);
  if (!(OVERLOADED.has(res.status) || res.status === 429) || options.signal?.aborted) return res;
  const other = withFallbackModel(url, options);
  if (!other) return res;
  console.warn(`Main AI model answered ${res.status}: trying ${config.llm.fallbackModel}`);
  await res.body?.cancel().catch(() => {});
  return withRetries(url, other, { ...opts, retries: 1 });
}

export async function fetchLLM(url, options, opts = {}) {
  const backup = forBackup(url, options, opts.shrinkForBackup);
  if (!backup) return mainThenFallbackModel(url, forMain(url, options), opts);
  if (Date.now() >= mainPausedUntil) {
    let res = null;
    // a main service that doesn't answer at all within MAIN_WAIT counts as down (the backup is tried instead)
    const own = new AbortController();
    const outer = options.signal;
    const relay = () => own.abort(outer.reason);
    if (outer?.aborted) throw outer.reason ?? new DOMException('Aborted', 'AbortError');
    outer?.addEventListener('abort', relay, { once: true });
    let streams = false;
    try { streams = Boolean(JSON.parse(options.body).stream); } catch { /* not JSON */ }
    const limit = streams ? MAIN_WAIT : MAIN_WAIT_WHOLE;
    const slow = setTimeout(() => own.abort(new DOMException('The main AI service did not answer in time', 'TimeoutError')), limit);
    try {
      res = await fetch(url, { ...forMain(url, options), signal: own.signal });
    } catch (err) {
      if (outer?.aborted) throw err;           // the caller gave up (or its own time limit ran out)
      console.warn('Main AI service unreachable:', own.signal.aborted ? `no answer in ${limit / 1000} s` : err.message);
    } finally {
      clearTimeout(slow);
    }
    if (res && res.status !== 429 && res.status < 500) return res;
    // Out of free requests or down: pause the main service and use the backup
    const pause = res?.status === 429 ? Math.min(Math.max(waitFor(res), 60000), MAIN_PAUSE_MAX) : 60000;
    mainPausedUntil = Date.now() + pause;
    console.warn(`Main AI service ${res ? `answered ${res.status}` : 'failed'}: using the backup for ${Math.round(pause / 60000)} min`);
    await res?.body?.cancel().catch(() => {});
  }
  try {
    const out = await withRetries(backup[0], backup[1], opts);
    if (out.status === 401 || out.status === 403) console.warn(`Backup AI service refused the key (${out.status}): check LLM_BACKUP_API_KEY`);
    return out;
  } catch (err) {
    if (options.signal?.aborted) throw err;
    // a broken backup (bad key, unreachable) must not show students a technical error: say "busy", and go back to the main service
    console.warn('Backup AI service failed:', err.message);
    mainPausedUntil = 0;
    return new Response(JSON.stringify({ error: { message: 'The backup AI service failed' } }), { status: 503, headers: { 'content-type': 'application/json' } });
  }
}

/** For tests */
export const resetLLMState = () => { mainPausedUntil = 0; };

export function isGarbled(text) {
  const tail = text.slice(-260);
  if (tail.length < 160) return false;
  const letters = (tail.match(/\p{L}|\p{N}/gu) || []).length;
  return letters / tail.length < 0.25;
}
