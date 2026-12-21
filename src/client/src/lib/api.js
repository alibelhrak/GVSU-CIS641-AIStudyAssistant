import { keepable, readCopy, saveCopy, setOffline } from './offline.js';

const TOKEN_KEY = 'study-assistant-token';

export const getToken = () => localStorage.getItem(TOKEN_KEY);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY));

let onUnauthorized = () => {};
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

// Render's free server sleeps after a quiet period and takes up to a minute to wake.
// While a request is slow, the app shows a "waking up" notice, and requests that hit
// the waking server (502/503/504, or no answer at all for reads) are tried again.
let slow = 0;
export let waking = false;
const setWaking = (v) => {
  if (v === waking) return;
  waking = v;
  window.dispatchEvent(new CustomEvent('sa-waking', { detail: v }));
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WAKE_LIMIT = 100_000;   // give the server this long to wake up

async function send(method, path, init) {
  const start = Date.now();
  // Requests that are slow on purpose (the AI writing an exam) don't show "Waking up the server"
  const timer = init.slow ? 0 : setTimeout(() => { slow += 1; setWaking(true); }, 4000);
  let counted = false;
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        const res = await fetch(`/api${path}`, init);
        // While waking, Render can answer with its own web page instead of the app's data
        const json = (res.headers.get('content-type') || '').includes('json');
        const renderPage = res.ok && res.status !== 204 && !json;
        // Only Render's own "waking up" answers are waited out; an answer from the app itself
        // (JSON, e.g. "the AI is busy") is shown right away
        const waitMore = (([502, 503, 504].includes(res.status) && !json) || renderPage) && Date.now() - start < WAKE_LIMIT;
        if (!waitMore) return res;
      } catch (err) {
        // No internet on this device: don't wait for a server that can't be reached (offline mode)
        if (navigator.onLine === false) { err.offline = true; throw err; }
        // No answer at all: the connection dropped while the server was starting
        if (method !== 'GET' || err.name === 'AbortError' || Date.now() - start >= WAKE_LIMIT) throw err;
      }
      if (!counted) { counted = true; clearTimeout(timer); slow += 1; setWaking(true); }
      await sleep(Math.min(2000 + attempt * 1000, 5000));
    }
  } finally {
    clearTimeout(timer);
    if (counted || (!init.slow && Date.now() - start >= 4000)) { slow = Math.max(0, slow - 1); if (!slow) setWaking(false); }
  }
}

async function request(method, path, body, opts = {}) {
  const isForm = body instanceof FormData;
  let res;
  try {
    res = await send(method, path, {
    method,
    slow: Boolean(opts.slow),
    headers: {
      ...(getToken() ? { Authorization: `Bearer ${getToken()}` } : {}),
      'X-Lang': document.documentElement.lang || 'en',
      ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  });
  } catch (err) {
    // Offline: show the copy kept on this device (lib/offline.js)
    if (method === 'GET' && keepable(path)) {
      const copy = await readCopy(path);
      if (copy) { setOffline(true); return copy.data; }
    }
    if (err.name === 'AbortError') throw err;
    const e = new Error(navigator.onLine === false ? 'You’re offline. This needs the internet: try again when you’re connected.' : 'The server can’t be reached. Check your connection and try again.');
    e.offline = true;
    throw e;
  }
  setOffline(false);
  if (res.status === 401 && !path.startsWith('/auth/')) onUnauthorized();
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;   // extra fields, e.g. { needsVerification, email, ticket }
    throw err;
  }
  const data = res.status === 204 ? null : await res.json();
  if (method === 'GET' && keepable(path)) saveCopy(path, data);   // for offline use
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b, o) => request('POST', p, b, o),   // o.slow: a long AI job, no "waking up" notice
  patch: (p, b) => request('PATCH', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p, b) => request('DELETE', p, b),
  /** Download a protected file and hand it to the browser. */
  async download(path, filename) {
    const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error('Could not download the file');
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};