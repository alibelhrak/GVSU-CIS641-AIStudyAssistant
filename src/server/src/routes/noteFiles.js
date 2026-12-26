import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { NoteFile } from '../models/index.js';
import { cloudOn, cloudPut, maxFile, sendFile, UPLOAD_CAP, userQuota } from '../services/cloud.js';
import { h, HttpError } from '../middleware/error.js';
import { noteAccess, canEdit } from '../services/access.js';

/**
 * Files dropped into a note: PDFs, slides, audio, video, any file.
 *
 *   POST /api/note-files            (login) form-data: note, file  → { url, name, size, mimeType }
 *   GET  /api/note-files/:id?k=…    (no login) the file
 *
 * The file's address carries a signature (k), like a shared-link: everyone who can open the page can
 * open its files, including people it is shared with, and nobody can guess another file's address.
 */
// In the database: 15 MB per file (one record holds 16 MB at most), 100 MB per student (the free database is 512 MB).
// With cloud storage (services/cloud.js): 50 MB per file, about 1 GB per student.
export const MAX_NOTE_FILE = 15 * 1024 * 1024;
export const MAX_USER_FILES = 100 * 1024 * 1024;

const sign = (id) => crypto.createHmac('sha256', config.jwtSecret).update(`note-file:${id}`).digest('hex').slice(0, 32);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const fileUrl = (id) => `/api/note-files/${id}?k=${sign(String(id))}`;

// Shown in the browser: types that can't run scripts. Everything else is downloaded.
const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp|avif|bmp)|audio\/[\w.+-]+|video\/[\w.+-]+|text\/plain)$/;

/** Anyone with the signed link can open the file */
export const publicNoteFiles = Router();
/** The file limits right now (bigger when cloud storage is set up), so the app can check before uploading */
publicNoteFiles.get('/limits', (req, res) => {
  res.json({ cloud: cloudOn(), note: maxFile(MAX_NOTE_FILE), chat: maxFile(10 * 1024 * 1024) });
});
publicNoteFiles.get('/:id', h(async (req, res) => {
  const { id } = req.params;
  const k = String(req.query.k || '');
  if (!mongoose.isValidObjectId(id) || !same(k, sign(id))) throw new HttpError(404, 'File not found');
  const f = await NoteFile.findById(id).lean();
  if (!f) throw new HttpError(404, 'This file was deleted');
  const inline = INLINE.test(f.mimeType);
  // from the database or cloud storage; video and audio players ask for parts of the file (Range)
  await sendFile(req, res, f, {
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=86400',
    ...(inline && f.mimeType !== 'application/pdf' ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
  });
}));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: UPLOAD_CAP, files: 1 } });

const tooBig = () => {
  const mb = Math.round(maxFile(MAX_NOTE_FILE) / 1048576);
  return new HttpError(413, `Files in notes can be up to ${mb} MB. For a longer video, put it on Google Drive or YouTube and add the link to the page.`);
};

/** Adding a file needs a login and the right to edit the page */
const r = Router();
r.post('/', (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(tooBig());
  return next(err);
}), h(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'Choose a file');
  if (file.size > maxFile(MAX_NOTE_FILE)) throw tooBig();
  const { note, role } = await noteAccess(req.body.note, req.userId, '_id locked');
  if (!note || !role) throw new HttpError(404, 'Page not found');
  if (!canEdit(role) || note.locked) throw new HttpError(403, 'You can’t add files to this page');
  const [{ used = 0 } = {}] = await NoteFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(req.userId)) } }, { $group: { _id: null, used: { $sum: '$size' } } }]);
  const quota = userQuota(MAX_USER_FILES);
  if (used + file.size > quota) throw new HttpError(413, `Your notes already hold ${Math.round(used / 1048576)} MB of files (the limit is ${Math.round(quota / 1048576)} MB). Delete some, or put big files in Materials.`);
  const mimeType = (file.mimetype || 'application/octet-stream').slice(0, 150);
  let cloud = null;
  try { cloud = await cloudPut(file.buffer, { mimeType, kind: 'note' }); } catch (err) { throw new HttpError(err.status || 502, err.message); }
  const doc = await NoteFile.create({
    user: req.userId, note: note._id,
    name: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255) || 'file',
    mimeType, size: file.size, ...(cloud ? { cloud } : { data: file.buffer }),
  });
  res.status(201).json({ url: fileUrl(doc._id), name: doc.name, size: doc.size, mimeType: doc.mimeType });
}));

export default r;
