/**
 * How big a file can be (server: GET /api/note-files/limits). Bigger when the server keeps files in cloud
 * storage (Cloudflare R2 / Backblaze B2): 50 MB instead of 15 MB in notes and 10 MB in chats.
 */
import { api } from './api.js';

let cached = null;
export function fileLimits() {
  if (!cached) cached = api.get('/note-files/limits').catch(() => { cached = null; return { note: 15 * 1048576, chat: 10 * 1048576 }; });
  return cached;
}
export const mb = (n) => Math.round(n / 1048576);
