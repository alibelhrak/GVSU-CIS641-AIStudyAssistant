import fs from 'node:fs/promises';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { MAX_STORED_FILE, sendStored, storeFiles } from '../services/storage.js';
import { maxFile, UPLOAD_CAP } from '../services/cloud.js';
import { config } from '../config.js';
import { Material } from '../models/index.js';
import { h, HttpError } from '../middleware/error.js';
import { assertOwnsCourse } from './crud.js';
import { moveToTrash } from '../services/trash.js';

// Files are kept in the database (services/storage.js): Render's disk is wiped on every redeploy.
// Materials uploaded before that still live on the disk (storedName) and are served from there.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: UPLOAD_CAP, files: 10 } });   // storeFiles() checks the real limit

const r = Router();

// List my materials, newest first
r.get('/', h(async (req, res) => {
  res.json(await Material.find({ user: req.userId }).sort({ createdAt: -1 }));
}));

// Save a link
r.post('/link', h(async (req, res) => {
  const { course, name, url } = req.body || {};
  await assertOwnsCourse(req.userId, course);
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) throw new HttpError(400, 'Links must start with http:// or https://');
  res.status(201).json(await Material.create({ user: req.userId, course, name, url, kind: 'link' }));
}));

// Upload files
r.post('/upload', (req, res, next) => upload.array('files', 10)(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, `A file is larger than ${Math.round(maxFile(MAX_STORED_FILE) / 1048576)} MB. Add big files as a link instead (Google Drive, OneDrive…).`));
  return next(err);
}), h(async (req, res) => {
  const files = req.files || [];
  await assertOwnsCourse(req.userId, req.body.course);
  if (!files.length) throw new HttpError(400, 'Choose at least one file');
  // keeps names with accents or Arabic letters correct
  const named = files.map((f) => ({ name: Buffer.from(f.originalname, 'latin1').toString('utf8'), mimeType: f.mimetype, buffer: f.buffer }));
  const stored = await storeFiles(req.userId, 'material', named);
  const docs = await Material.insertMany(named.map((f, i) => ({
    user: req.userId, course: req.body.course, name: f.name, kind: 'file', blob: stored[i]._id, size: f.buffer.length, mimeType: f.mimeType,
  })));
  res.status(201).json(docs);
}));

// Download a file
r.get('/:id/file', h(async (req, res) => {
  const m = await Material.findOne({ _id: req.params.id, user: req.userId, kind: 'file' });
  if (!m) throw new HttpError(404, 'File not found');
  if (m.blob) return sendStored(res, m.blob, req.userId, { name: m.name, download: req.query.download !== undefined, req });
  const file = path.join(config.uploadDir, path.basename(m.storedName || ''));
  try { await fs.access(file); } catch { throw new HttpError(410, 'This file was uploaded before files were kept in the database, and the server lost it when it restarted. Upload it again, please.'); }
  if (req.query.download === undefined && m.mimeType === 'application/pdf') { res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(m.name)}`); return res.sendFile(file); }
  return res.download(file, m.name);
}));

// Delete a file or link: it goes to the Trash (the file stays on disk until it is deleted for good)
r.delete('/:id', h(async (req, res) => {
  const m = await Material.findOne({ _id: req.params.id, user: req.userId }).lean();
  if (!m) throw new HttpError(404, 'Not found');
  res.json({ ok: true, trashId: await moveToTrash('material', m, req.userId) });
}));

export default r;