/**
 * A backup, on this computer, of page changes that have not reached the server yet.
 * Kept in IndexedDB (pages with pictures are too big for localStorage) and removed once the
 * server has the change. If the tab closes, the Wi-Fi drops or the server says no, the next
 * time the page is opened the app offers to bring the changes back.
 */
const DB = 'sa-drafts';
const STORE = 'notes';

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
    tx.onabort = () => fail(tx.error);
  });
}

const key = (userId, noteId) => `${userId || 'me'}:${noteId}`;

/** Keeps the latest unsaved fields of a page ({ content, title, … }) */
export const saveDraft = (userId, noteId, body) => run('readwrite', (s) => s.put({ body, at: Date.now() }, key(userId, noteId))).catch(() => {});

/** The unsaved changes kept for a page, or null: { body, at } */
export const readDraft = (userId, noteId) => run('readonly', (s) => s.get(key(userId, noteId))).catch(() => null);

/** The server has the page: the backup is no longer needed */
export const dropDraft = (userId, noteId) => run('readwrite', (s) => s.delete(key(userId, noteId))).catch(() => {});

/**
 * Back online: sends page changes that waited on this device. A page that changed on the server in
 * the meantime (or is shared and edited live) is left for the "Bring them back" banner, so nobody's
 * newer work is replaced without asking.
 */
let syncing = false;
export async function syncDrafts(userId, api) {
  if (syncing || navigator.onLine === false) return 0;
  syncing = true;
  let sent = 0;
  try {
    const keys = await run('readonly', (s) => s.getAllKeys()).catch(() => []);
    for (const k of keys.filter((x) => String(x).startsWith(`${userId || 'me'}:`))) {
      const noteId = String(k).split(':')[1];
      const d = await readDraft(userId, noteId);
      if (!d?.body) continue;
      let note;
      try { note = await api.get(`/notes/${noteId}`); } catch (err) { if (err.status === 404) dropDraft(userId, noteId); continue; }
      if (note.shared || new Date(note.updatedAt).getTime() > d.at + 2000) continue;
      try { await api.patch(`/notes/${noteId}`, d.body); await dropDraft(userId, noteId); sent += 1; } catch { /* next time */ }
    }
  } finally { syncing = false; }
  return sent;
}
