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
