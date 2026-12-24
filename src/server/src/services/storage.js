/**
 * Files kept in the database (StoredFile): material files and paper PDFs. Render's free disk is wiped
 * on every redeploy, so a file saved there would disappear; the database keeps it.
 * Each student has up to MAX_STORED (150 MB) for these, on top of MAX_USER_FILES (200 MB) for files in notes and chats.
 * All students share one database (512 MB on the free plan), so check its size before raising these.
 */
import mongoose from 'mongoose';
import { StoredFile } from '../models/index.js';
import { HttpError } from '../middleware/error.js';

export const MAX_STORED = Number(process.env.MAX_STORED_MB || 150) * 1024 * 1024;
export const MAX_USER_FILES = Number(process.env.MAX_USER_FILES_MB || 200) * 1024 * 1024;   // notes + chats, per student
export const MAX_STORED_FILE = 15 * 1024 * 1024;   // one file (a database record holds 16 MB at most)

export async function storedBytes(userId) {
  const r = await StoredFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(userId)) } }, { $group: { _id: null, n: { $sum: '$size' } } }]);
  return r[0]?.n || 0;
}

/** Saves files ([{ name, mimeType, buffer }]) after checking the space left. Returns the StoredFile docs (without data). */
export async function storeFiles(userId, kind, files) {
  const big = files.find((f) => f.buffer.length > MAX_STORED_FILE);
  if (big) throw new HttpError(413, `${big.name} is larger than 15 MB. Put a link to it instead (Google Drive, OneDrive…).`);
  const used = await storedBytes(userId);
  const adding = files.reduce((s, f) => s + f.buffer.length, 0);
  if (used + adding > MAX_STORED) throw new HttpError(413, `Your materials and papers already use ${Math.round(used / 1048576)} MB of ${MAX_STORED / 1048576} MB. Delete some files, or add big ones as links.`);
  const docs = await StoredFile.insertMany(files.map((f) => ({ user: userId, kind, name: f.name.slice(0, 255), mimeType: (f.mimeType || 'application/octet-stream').slice(0, 150), size: f.buffer.length, data: f.buffer })));
  return docs.map((d) => ({ _id: d._id, name: d.name, size: d.size, mimeType: d.mimeType }));
}

/** Sends a stored file (inline for PDFs and pictures, so the viewer can open it) */
export async function sendStored(res, id, userId, { name, download = false } = {}) {
  const f = await StoredFile.findOne({ _id: id, user: userId }).lean();
  if (!f) throw new HttpError(404, 'File not found');
  const data = Buffer.from(f.data.buffer ?? f.data);
  const inline = !download && /^(application\/pdf|image\/(png|jpe?g|gif|webp))$/.test(f.mimeType);
  res.set({
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name || f.name || 'file')}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=3600',
  });
  res.send(data);
}

export const deleteStored = (ids) => StoredFile.deleteMany({ _id: { $in: ids.filter(Boolean) } });
