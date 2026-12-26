/**
 * Files kept in the database (StoredFile): material files and paper PDFs. Render's free disk is wiped
 * on every redeploy, so a file saved there would disappear; the database keeps it.
 * Each student has up to MAX_STORED (150 MB) for these, on top of the 100 MB for files in notes and chats.
 */
import mongoose from 'mongoose';
import { StoredFile } from '../models/index.js';
import { HttpError } from '../middleware/error.js';
import { cloudPut, maxFile, sendFile, userQuota } from './cloud.js';

// In the database: 150 MB per student, 15 MB per file (a record holds 16 MB at most).
// With cloud storage (services/cloud.js): about 1 GB per student, 50 MB per file.
export const MAX_STORED = Number(process.env.MAX_STORED_MB || 150) * 1024 * 1024;
export const MAX_STORED_FILE = 15 * 1024 * 1024;

export async function storedBytes(userId) {
  const r = await StoredFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(userId)) } }, { $group: { _id: null, n: { $sum: '$size' } } }]);
  return r[0]?.n || 0;
}

/** Saves files ([{ name, mimeType, buffer }]) after checking the space left. Returns the StoredFile docs (without data). */
export async function storeFiles(userId, kind, files) {
  const most = maxFile(MAX_STORED_FILE);
  const big = files.find((f) => f.buffer.length > most);
  if (big) throw new HttpError(413, `${big.name} is larger than ${Math.round(most / 1048576)} MB. Put a link to it instead (Google Drive, OneDrive…).`);
  const used = await storedBytes(userId);
  const quota = userQuota(MAX_STORED);
  const adding = files.reduce((s, f) => s + f.buffer.length, 0);
  if (used + adding > quota) throw new HttpError(413, `Your materials and papers already use ${Math.round(used / 1048576)} MB of ${Math.round(quota / 1048576)} MB. Delete some files, or add big ones as links.`);
  const rows = [];
  for (const f of files) {
    const mimeType = (f.mimeType || 'application/octet-stream').slice(0, 150);
    let cloud = null;
    try { cloud = await cloudPut(f.buffer, { mimeType, kind }); } catch (err) { throw new HttpError(err.status || 502, err.message); }
    rows.push({ user: userId, kind, name: f.name.slice(0, 255), mimeType, size: f.buffer.length, ...(cloud ? { cloud } : { data: f.buffer }) });
  }
  const docs = await StoredFile.insertMany(rows);
  return docs.map((d) => ({ _id: d._id, name: d.name, size: d.size, mimeType: d.mimeType }));
}

/** Sends a stored file (inline for PDFs and pictures, so the viewer can open it) */
export async function sendStored(res, id, userId, { name, download = false, req } = {}) {
  const f = await StoredFile.findOne({ _id: id, user: userId }).lean();
  if (!f) throw new HttpError(404, 'File not found');
  const inline = !download && /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/.test(f.mimeType);
  await sendFile(req || { headers: {} }, res, f, {
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name || f.name || 'file')}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
  });
}

export const deleteStored = (ids) =>   // their cloud copies go too (hook in models/index.js)
  StoredFile.deleteMany({ _id: { $in: ids.filter(Boolean) } });
