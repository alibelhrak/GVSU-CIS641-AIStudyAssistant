/**
 * Pictures and files in chats (study groups, shared pages, private messages): photos from the camera,
 * images, PDFs, slides, audio, video, any file.
 *
 *   POST /api/chat-files            (login) form-data: kind (group|note|dm), ref (its id), file, w?, h?
 *                                   → { id, url, name, mimeType, size, w, h }
 *   GET  /api/chat-files/:id?k=…    (no login) the file, by its signed address
 *
 * The upload is checked against the chat (you must be in it), and counts toward the same 100 MB per
 * student as files in notes. It is linked to a message when that message is sent (attachFiles below).
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { config } from '../config.js';
import { ChatFile, DmThread, Group, NoteFile, User } from '../models/index.js';
import { noteAccess, isShared } from '../services/access.js';
import { h, HttpError } from '../middleware/error.js';

export const MAX_CHAT_FILE = 10 * 1024 * 1024;     // 10 MB per file
const MAX_USER_FILES = 100 * 1024 * 1024;          // shared with files in notes (the free database is 512 MB)
export const MAX_FILES_PER_MESSAGE = 10;

const sign = (id) => crypto.createHmac('sha256', config.jwtSecret).update(`chat-file:${id}`).digest('hex').slice(0, 32);
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
export const chatFileUrl = (id) => `/api/chat-files/${id}?k=${sign(String(id))}`;
const INLINE = /^(application\/pdf|image\/(png|jpe?g|gif|webp|avif|bmp)|audio\/[\w.+-]+|video\/[\w.+-]+|text\/plain)$/;

/** How a file is described inside a message */
export const fileView = (f) => ({ id: String(f.id || f._id), url: chatFileUrl(f.id || f._id), name: f.name, mimeType: f.mimeType, size: f.size, ...(f.w ? { w: f.w, h: f.h } : {}) });

/** A short text for chat lists and notifications when a message has only files */
export function filesLabel(files = []) {
  if (!files.length) return '';
  const pics = files.filter((f) => /^image\//.test(f.mimeType)).length;
  if (pics === files.length) return pics === 1 ? '📷 Photo' : `📷 ${pics} photos`;
  return files.length === 1 ? `📎 ${files[0].name}` : `📎 ${files.length} files`;
}

/** Is this student in that chat? */
async function inChat(userId, kind, ref) {
  if (!mongoose.isValidObjectId(ref)) return false;
  if (kind === 'group') return Boolean(await Group.exists({ _id: ref, 'members.user': userId }));
  if (kind === 'dm') {
    // ref: the conversation, or the person (first message to someone)
    const t = await DmThread.findOne({ _id: ref, users: userId }).lean();
    let other;
    if (t) other = t.users.find((u) => String(u) !== String(userId));
    else {
      const { reachable } = await import('./people.js');
      if (!(await reachable(userId, ref))) return false;
      other = ref;
    }
    const [me, them] = await Promise.all([User.findById(userId).select('blocked').lean(), User.findById(other).select('blocked').lean()]);
    return Boolean(them) && !(me?.blocked || []).some((b) => String(b) === String(other)) && !(them.blocked || []).some((b) => String(b) === String(userId));
  }
  if (kind === 'note') {
    const { note, role } = await noteAccess(ref, userId, '_id');
    return Boolean(note && role && isShared(note));
  }
  return false;
}

/**
 * Links uploaded files to a message that is being sent. ids: from the browser. Only the sender's own,
 * unsent files of this chat are accepted. Returns what goes into the message's `files`.
 */
export async function attachFiles({ ids, userId, kind, ref, messageId }) {
  const refs = (Array.isArray(ref) ? ref : [ref]).map(String);
  const list = Array.isArray(ids) ? [...new Set(ids.map(String))].filter((x) => mongoose.isValidObjectId(x)).slice(0, MAX_FILES_PER_MESSAGE) : [];
  if (!list.length) return [];
  const files = await ChatFile.find({ _id: { $in: list }, user: userId, kind, ref: { $in: refs }, message: null }).select('-data').lean();
  if (files.length !== list.length) throw new HttpError(400, 'A file could not be attached. Try adding it again.');
  await ChatFile.updateMany({ _id: { $in: files.map((f) => f._id) } }, { $set: { message: messageId } });
  const order = new Map(list.map((x, i) => [x, i]));
  return files.sort((a, b) => order.get(String(a._id)) - order.get(String(b._id)))
    .map((f) => ({ id: f._id, name: f.name, mimeType: f.mimeType, size: f.size, ...(f.w ? { w: f.w, h: f.h } : {}) }));
}

/** Deletes the files of deleted messages */
export const deleteFilesOf = (messageIds) => ChatFile.deleteMany({ message: { $in: messageIds } });

/* ---------- Routes ---------- */
export const publicChatFiles = Router();
publicChatFiles.get('/:id', h(async (req, res) => {
  const { id } = req.params;
  const k = String(req.query.k || '');
  if (!mongoose.isValidObjectId(id) || !same(k, sign(id))) throw new HttpError(404, 'File not found');
  const f = await ChatFile.findById(id).lean();
  if (!f) throw new HttpError(404, 'This file was deleted');
  const data = Buffer.from(f.data.buffer ?? f.data);
  const inline = INLINE.test(f.mimeType);
  res.set({
    'Content-Type': inline ? f.mimeType : 'application/octet-stream',
    'Content-Disposition': `${inline && req.query.download === undefined ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(f.name)}`,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, max-age=86400',
    'Accept-Ranges': 'bytes',
    ...(inline && f.mimeType !== 'application/pdf' ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
  });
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

const r = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_CHAT_FILE, files: 1 } });

r.post('/', (req, res, next) => upload.single('file')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'That file is too big (10 MB at most).'));
  return next(err);
}), h(async (req, res) => {
  const { kind, ref } = req.body || {};
  if (!['group', 'note', 'dm'].includes(kind)) throw new HttpError(400, 'Unknown chat');
  if (!req.file) throw new HttpError(400, 'Choose a file');
  if (!(await inChat(req.userId, kind, ref))) throw new HttpError(403, 'You can’t send files in this chat');
  const [a, b] = await Promise.all([
    ChatFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(req.userId)) } }, { $group: { _id: null, n: { $sum: '$size' } } }]),
    NoteFile.aggregate([{ $match: { user: new mongoose.Types.ObjectId(String(req.userId)) } }, { $group: { _id: null, n: { $sum: '$size' } } }]),
  ]);
  if ((a[0]?.n || 0) + (b[0]?.n || 0) + req.file.size > MAX_USER_FILES) {
    throw new HttpError(413, 'You have used your 100 MB of files. Delete some old chat files or files in notes first.');
  }
  const name = String(Buffer.from(req.file.originalname || 'file', 'latin1').toString('utf8')).replace(/[\\/\0]/g, '_').slice(0, 200) || 'file';
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 && Number(v) < 20000 ? Math.round(Number(v)) : undefined);
  const f = await ChatFile.create({
    user: req.userId, kind, ref, name, size: req.file.size, data: req.file.buffer,
    mimeType: String(req.file.mimetype || 'application/octet-stream').slice(0, 150), w: num(req.body.w), h: num(req.body.h),
  });
  res.status(201).json(fileView(f));
}));

// Remove a file before sending it
r.delete('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'File not found');
  await ChatFile.deleteOne({ _id: req.params.id, user: req.userId, message: null });
  res.json({ ok: true });
}));

/** Files picked but never sent: removed after a day (called by the scheduler) */
export const cleanUnsentFiles = () => ChatFile.deleteMany({ message: null, createdAt: { $lt: new Date(Date.now() - 24 * 3600 * 1000) } });

export default r;
