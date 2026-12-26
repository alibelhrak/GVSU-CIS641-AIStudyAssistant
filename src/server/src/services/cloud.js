/**
 * Cloud file storage: Cloudflare R2 first, then Backblaze B2 when R2 is nearly full.
 * Both speak the S3 protocol, so one client works for both. Each is capped just under its free tier
 * (R2: 10 GB, free downloads; B2: 10 GB), so the app never pays. A stored file keeps { p, key } (which
 * service, which object) in its database record instead of its bytes.
 *
 * Render settings (Environment), all optional; without them files stay in the database as before:
 *   R2_ENDPOINT  https://<account id>.r2.cloudflarestorage.com      R2_BUCKET  studypilot
 *   R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY                          (R2 › Manage API tokens)
 *   B2_ENDPOINT  https://s3.<region>.backblazeb2.com                B2_BUCKET  studypilot-files
 *   B2_ACCESS_KEY_ID (keyID) / B2_SECRET_ACCESS_KEY (applicationKey) (B2 › Application Keys)
 *   R2_LIMIT_GB / B2_LIMIT_GB   how much to use of each (default 9.5, under the free 10 GB)
 */
import crypto from 'node:crypto';
import { DeleteObjectsCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

const GB = 1024 ** 3;

function provider(id, { region }) {
  const P = id.toUpperCase();
  const endpoint = process.env[`${P}_ENDPOINT`]; const bucket = process.env[`${P}_BUCKET`];
  const key = process.env[`${P}_ACCESS_KEY_ID`]; const secret = process.env[`${P}_SECRET_ACCESS_KEY`];
  if (!endpoint || !bucket || !key || !secret) return null;
  return {
    id, bucket,
    limit: Number(process.env[`${P}_LIMIT_GB`] || 9.5) * GB,
    client: new S3Client({
      region: region(endpoint), endpoint, forcePathStyle: true,
      credentials: { accessKeyId: key, secretAccessKey: secret },
      // the newest SDK adds checksum headers some S3-compatible services don't accept
      requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
    }),
  };
}

let PROVIDERS = null;
const providers = () => {
  if (!PROVIDERS) {
    PROVIDERS = [
      provider('r2', { region: () => 'auto' }),
      provider('b2', { region: (e) => (/s3\.([a-z0-9-]+)\.backblazeb2\.com/.exec(e) || [])[1] || 'us-west-004' }),
    ].filter(Boolean);
  }
  return PROVIDERS;
};
export const cloudOn = () => providers().length > 0;
export const resetCloud = () => { PROVIDERS = null; used = null; };   // tests

/* ---------- how much each service holds (from the database, cached a minute) ---------- */
let used = null; let usedAt = 0;
async function usage() {
  if (used && Date.now() - usedAt < 60_000) return used;
  const { StoredFile, NoteFile, ChatFile } = await import('../models/index.js');
  const totals = {};
  for (const M of [StoredFile, NoteFile, ChatFile]) {
    const r = await M.aggregate([{ $match: { 'cloud.p': { $exists: true } } }, { $group: { _id: '$cloud.p', n: { $sum: '$size' } } }]);
    for (const x of r) totals[x._id] = (totals[x._id] || 0) + x.n;
  }
  used = totals; usedAt = Date.now();
  return used;
}
/** { r2: { used, limit }, b2: … } for Settings / checks */
export async function cloudUsage() {
  const u = await usage();
  return Object.fromEntries(providers().map((p) => [p.id, { used: u[p.id] || 0, limit: p.limit }]));
}

/**
 * Stores bytes in the first service with room. Returns { p, key }, or null when cloud storage isn't set up.
 * Throws 507 when every service is full (so the app never goes past the free tiers).
 */
export async function cloudPut(buffer, { mimeType = 'application/octet-stream', kind = 'file' } = {}) {
  const list = providers();
  if (!list.length) return null;
  const u = await usage();
  const size = buffer.length;
  const p = list.find((x) => (u[x.id] || 0) + size <= x.limit);
  if (!p) throw Object.assign(new Error('File storage is full right now. Delete some files, or add this one as a link.'), { status: 507 });
  const key = `${kind}/${new Date().toISOString().slice(0, 7)}/${crypto.randomBytes(16).toString('hex')}`;
  await p.client.send(new PutObjectCommand({ Bucket: p.bucket, Key: key, Body: buffer, ContentType: mimeType, ContentLength: size }));
  u[p.id] = (u[p.id] || 0) + size;   // until the next count
  return { p: p.id, key };
}

/** Bytes of a stored file (a part of them for a Range request): { body: stream, length, range? } */
export async function cloudGet(ref, { start, end } = {}) {
  const p = providers().find((x) => x.id === ref?.p);
  if (!p) throw Object.assign(new Error('This file is stored in a service that is not set up any more'), { status: 503 });
  const r = await p.client.send(new GetObjectCommand({ Bucket: p.bucket, Key: ref.key, ...(start !== undefined ? { Range: `bytes=${start}-${end ?? ''}` } : {}) }));
  return { body: r.Body, length: r.ContentLength, contentRange: r.ContentRange };
}

/** Removes stored objects ([{ p, key }]); never throws (a leftover object only costs space) */
export async function cloudDelete(refs) {
  const by = {};
  for (const r of refs) if (r?.p && r?.key) (by[r.p] ||= []).push(r.key);
  for (const [id, keys] of Object.entries(by)) {
    const p = providers().find((x) => x.id === id);
    if (!p) continue;
    for (let i = 0; i < keys.length; i += 1000) {
      try { await p.client.send(new DeleteObjectsCommand({ Bucket: p.bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true } })); } catch (err) { console.warn(`Cloud delete (${id}) failed:`, err.message); }
    }
  }
  used = null;
}

/**
 * Sends a stored file to the browser, from the database (data) or the cloud (cloud), with Range support
 * so videos can be skipped through and PDFs open page by page. headers: Content-Type, Content-Disposition…
 */
export async function sendFile(req, res, f, headers = {}) {
  const total = f.size ?? (f.data ? (f.data.buffer ?? f.data).length : 0);
  res.set({ 'Accept-Ranges': 'bytes', ...headers });
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let start; let end;
  if (m && (m[1] || m[2])) {
    start = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    end = m[1] && m[2] ? Number(m[2]) : total - 1;
    end = Math.min(end, total - 1);
    if (start > end || start >= total) { res.status(416).set('Content-Range', `bytes */${total}`).end(); return; }
  }
  if (!f.cloud?.p) {
    const data = Buffer.from(f.data.buffer ?? f.data);
    if (start === undefined) { res.send(data); return; }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${data.length}`).send(data.subarray(start, end + 1));
    return;
  }
  const r = await cloudGet(f.cloud, start === undefined ? {} : { start, end });
  if (start !== undefined) res.status(206).set('Content-Range', `bytes ${start}-${end}/${total}`);
  res.set('Content-Length', String(r.length ?? (start === undefined ? total : end - start + 1)));
  await new Promise((resolve, reject) => {
    r.body.on('error', reject); res.on('close', resolve);
    r.body.pipe(res).on('finish', resolve);
  });
}

/**
 * Deleting file records anywhere (account deletion, trash, a group or chat removed…) also removes their
 * cloud objects. Added to the StoredFile, NoteFile and ChatFile schemas in models/index.js.
 */
export function cleanCloudOnDelete(schema) {
  const collect = async function collect() {
    try {
      const docs = await this.model.find(this.getFilter()).select('cloud').lean();
      this._cloudRefs = docs.map((d) => d.cloud).filter((c) => c?.p);
    } catch { this._cloudRefs = []; }
  };
  const remove = function remove() { if (this._cloudRefs?.length) cloudDelete(this._cloudRefs).catch(() => {}); };
  for (const op of ['deleteMany', 'deleteOne', 'findOneAndDelete']) {
    schema.pre(op, { document: false, query: true }, collect);
    schema.post(op, { document: false, query: true }, remove);
  }
}

/* ---------- limits: bigger when files go to cloud storage ---------- */
const MB = 1024 * 1024;
/** Largest single file (notes, materials, papers, chat) */
export const maxFile = (fallback = 15 * MB) => (cloudOn() ? Number(process.env.MAX_FILE_MB || 50) * MB : fallback);
/** Space for each student (in cloud storage the free 20 GB is shared by everyone, so it's still capped) */
export const userQuota = (fallback) => (cloudOn() ? Number(process.env.USER_FILES_MB || 1000) * MB : fallback);
export const UPLOAD_CAP = 50 * MB;   // what multer accepts at most; maxFile() decides the rest
