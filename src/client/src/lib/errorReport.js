/**
 * Tells the server about problems in the browser (crashes in the page, saves that failed), so the
 * app owner gets an email (server: services/alerts.js) instead of hearing it from a student.
 * The same problem is sent once every 10 minutes at most; browser-extension noise is ignored.
 */
const sent = new Map();
const NOISE = /ResizeObserver loop|Script error\.?$|chrome-extension:|moz-extension:|safari-extension:|Non-Error promise rejection|AbortError|The user aborted|Load failed$|Failed to fetch$|NetworkError when attempting|cancelled|Importing a module script failed/i;

export function reportError(kind, message, { stack = '', status, where } = {}) {
  try {
    const msg = String(message || '').slice(0, 500);
    if (!msg || NOISE.test(msg) || NOISE.test(stack || '')) return;
    const key = `${kind}|${msg}`;
    if (Date.now() - (sent.get(key) || 0) < 600_000) return;
    sent.set(key, Date.now());
    const token = localStorage.getItem('study-assistant-token');
    fetch('/api/client-errors', {
      method: 'POST',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ kind, message: msg, stack: String(stack || '').slice(0, 3000), status, where: (where || location.pathname).replace(/[0-9a-f]{24}/g, ':id').slice(0, 200) }),
    }).catch(() => {});
  } catch { /* never let reporting break the app */ }
}

let installed = false;
export function watchErrors() {
  if (installed) return;
  installed = true;
  window.addEventListener('error', (e) => {
    if (!e.error && !e.message) return;   // a picture or script that failed to load
    reportError('crash', e.message || e.error?.message, { stack: e.error?.stack || `${e.filename}:${e.lineno}` });
  });
  window.addEventListener('unhandledrejection', (e) => {
    const r = e.reason;
    if (r?.status && r.status < 500) return;   // an answer from the server the page already shows
    reportError('crash', r?.message || String(r), { stack: r?.stack });
  });
}
