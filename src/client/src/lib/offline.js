/**
 * Offline mode. The app keeps a copy of what it has loaded (pages, courses, tasks, flashcards…) in
 * this browser (IndexedDB). With no internet, those copies are shown instead of an error, and edits
 * to pages wait on this device (lib/drafts.js) and are sent when the connection is back.
 */
const DB = 'sa-offline';
const STORE = 'api';
let opening = null;
function open() {
  if (!('indexedDB' in window)) return Promise.reject(new Error('no IndexedDB'));
  opening ??= new Promise((ok, fail) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => { opening = null; fail(req.error); };
  });
  return opening;
}
async function run(mode, fn) {
  const db = await open();
  return new Promise((ok, fail) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => ok(req?.result);
    tx.onerror = () => fail(tx.error);
  });
}

/** What may be kept for offline use (reads only; nothing about other people's chats or the AI) */
const KEEP = /^\/(auth\/me|courses|tasks|sessions|logs|materials|folders|flashcards(\/summary|\/[0-9a-f]{24}\/cards)?|exams|papers|groups|notes(\/shared|\/[0-9a-f]{24})?)$/;
export const keepable = (path) => KEEP.test(String(path).split('?')[0]);

const user = () => localStorage.getItem('study-assistant-token')?.slice(-16) || 'anon';   // copies are per account
const key = (path) => `${user()}|${path}`;

export const saveCopy = (path, data) => (keepable(path) ? run('readwrite', (s) => s.put({ data, at: Date.now() }, key(path))).catch(() => {}) : Promise.resolve());
export const readCopy = (path) => run('readonly', (s) => s.get(key(path))).then((x) => x || null).catch(() => null);
export const clearCopies = () => run('readwrite', (s) => s.clear()).catch(() => {});

/* ---------- Online / offline state ---------- */
let offline = typeof navigator !== 'undefined' && navigator.onLine === false;
export const isOffline = () => offline;
export function setOffline(v) {
  if (v === offline) return;
  offline = v;
  window.dispatchEvent(new CustomEvent('sa-offline', { detail: v }));
}
if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => setOffline(true));
  window.addEventListener('online', () => setOffline(false));
}

/**
 * While online, keeps the most recently edited pages ready for offline use (one at a time, in the
 * background), so pages you haven't opened on this device can still be read on a plane.
 */
export async function warmPages(list, get, max = 40) {
  const recent = [...list].filter((n) => !n.db).sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)).slice(0, max);
  for (const n of recent) {
    if (offline || document.visibilityState === 'hidden') return;
    const have = await readCopy(`/notes/${n.id}`);
    if (have && new Date(have.data?.updatedAt) >= new Date(n.updatedAt)) continue;
    await new Promise((ok) => (window.requestIdleCallback || setTimeout)(ok, { timeout: 1500 }));
    try { await get(`/notes/${n.id}`); } catch { return; }
  }
}
