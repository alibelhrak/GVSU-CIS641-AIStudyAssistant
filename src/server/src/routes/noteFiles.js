import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { NoteFile } from '../models/index.js';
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
export const MAX_NOTE_FILE = 15 * 1024 * 1024;        // 15 MB per file (one database record holds 16 MB at most)
export const MAX_USER_FILES = 100 * 1024 * 1024;      // 100 MB per student (the free database is 512 MB)

const sign = (id) => crypto.createHmac('sha256', config.jwtSecret).update(`note-file:${id}`).digest('hex').slice(0, 32);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const fileUrl = (id) => `/api/note-files/${id}?k=${sign(String(id))}`;

// Shown in the browser: types that can't run scripts. Everything else is downloaded.
const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp|avif|bmp)|audio\/[\w.+-]+|video\/[\w.+-]+|text\/plain)$/;

/** Anyone with the signed link can open the file */
export const publicNoteFiles = Router();
publicNoteFiles.get('/:id', h(async (req, res) => {
  const { id } = req.params;
  const k = String(req.query.k || '');
  if (!mongoose.isValidObjectId(id) || !same(k, sign(id))) throw new HttpError(404, 'File not found');
  const f = await NoteFile.findById(id).lean();
  if (!f) throw new HttpError(404, 'This file was deleted');
  const data = Buffer.from(f.data.buffer ?? f.data);
  const inline = INLINE.test(f.mimeType);
  res.set({
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=86400',
    'Accept-Ranges': 'bytes',
    ...(inline && f.mimeType !== 'application/pdf' ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
  });
  // Video and audio players ask for parts of the file
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (range && (range[1] || range[2])) {
    let start = range[1] ? Number(range[1]) : Math.max(0, data.length - Number(range[2]));
    let end = range[1] && range[2] ? Number(range[2]) : data.length - 1;
    end = Math.min(end, data.length - 1);
    if (start > end || start >= data.length) { res.status(416).set('Content-Range', `bytes */${data.length}`).end(); return; }
    start = Math.max(0, start);
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${data.length}`).send(data.subarray(start, end + 1));
    return;
  }
  res.send(data);
}));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_NOTE_FILE, files: 1 } });

/** Adding a file needs a login and the right to edit the page */
const r = Router();
r.post('/', (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, `Files in notes can be up to ${MAX_NOTE_FILE / 1048576} MB. For a longer video, put it on Google Drive or YouTube and add the link to the page.`));
  return next(err);
}), h(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'Choose a file');
  const { note, role } = await noteAccess(req.body.note, req.userId, '_id locked');
  if (!note || !role) throw new HttpError(404, 'Page not found');
  if (!canEdit(role) || note.locked) throw new HttpError(403, 'You can’t add files to this page');
  const [{ used = 0 } = {}] = await NoteFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(req.userId)) } }, { $group: { _id: null, used: { $sum: '$size' } } }]);
  if (used + file.size > MAX_USER_FILES) throw new HttpError(413, `Your notes already hold ${Math.round(used / 1048576)} MB of files (the limit is ${MAX_USER_FILES / 1048576} MB). Delete some, or put big files in Materials.`);
  const doc = await NoteFile.create({
    user: req.userId, note: note._id,
    name: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(0, 255) || 'file',
    mimeType: (file.mimetype || 'application/octet-stream').slice(0, 150),
    size: file.size, data: file.buffer,
  });
  res.status(201).json({ url: fileUrl(doc._id), name: doc.name, size: doc.size, mimeType: doc.mimeType });
}));

export default r;
