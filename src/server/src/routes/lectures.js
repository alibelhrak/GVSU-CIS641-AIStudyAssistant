/**
 * Lecture recording → transcript → study notes.
 *   POST   /api/lectures          form-data: audio (a recording, up to 300 MB), title?, course?, lang?
 *                                 → { id } (the work goes on in the background)
 *   GET    /api/lectures/:id      { status: working|done|failed, step, progress, transcript, notes }
 *   POST   /api/lectures/:id/notes  write the notes again from the transcript
 *   GET    /api/lectures          recent ones
 *   DELETE /api/lectures/:id
 * The audio is only kept while it is being transcribed (in a temporary folder), never in the database.
 */
import fs from 'node:fs/promises';
import os from 'node:os';
import { Router } from 'express';
import multer from 'multer';
import mongoose from 'mongoose';
import { Course, Lecture } from '../models/index.js';
import { lectureNotes, splitAudio, transcribePiece } from '../services/transcribe.js';
import { hourlyLimit } from '../services/aiJson.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 300 * 1024 * 1024, files: 1 } });
const limit = hourlyLimit(6);
let running = 0;   // the free server is small: two lectures at a time
const view = (l) => ({ id: String(l._id), title: l.title, course: l.course ? String(l.course) : null, status: l.status, step: l.step, progress: l.progress, seconds: l.seconds, transcript: l.transcript, notes: l.notes, error: l.error, createdAt: l.createdAt });

async function work(id, file, lang) {
  running += 1;
  let dir = null;
  const set = (x) => Lecture.updateOne({ _id: id }, { $set: x });
  try {
    await set({ step: 'Preparing the audio…', progress: 3 });
    const split = await splitAudio(file);
    dir = split.dir;
    await fs.rm(file, { force: true });
    if (!split.pieces.length) throw new Error('The recording is empty.');
    await set({ seconds: split.seconds, step: `Transcribing (0 of ${Math.ceil(split.seconds / 60)} min)…`, progress: 5 });
    const parts = [];
    for (let i = 0; i < split.pieces.length; i += 1) {
      parts.push(await transcribePiece(split.pieces[i], lang));
      const done = Math.min(split.seconds, (i + 1) * 600);
      await set({ transcript: parts.join('\n\n'), progress: 5 + Math.round(((i + 1) / split.pieces.length) * 75), step: `Transcribing (${Math.round(done / 60)} of ${Math.ceil(split.seconds / 60)} min)…` });
    }
    const transcript = parts.join('\n\n').trim();
    if (transcript.length < 30) throw new Error('No speech was found in the recording.');
    await set({ step: 'Writing your notes…', progress: 85 });
    const l = await Lecture.findById(id).select('title').lean();
    const notes = await lectureNotes(transcript, l?.title);
    await set({ notes, status: 'done', step: 'Done', progress: 100 });
  } catch (err) {
    const l = await Lecture.findById(id).select('transcript').lean().catch(() => null);
    await set({ status: l?.transcript ? 'done' : 'failed', error: String(err.message || 'Something went wrong').slice(0, 500), step: l?.transcript ? 'The transcript is ready, but the notes could not be written' : 'Failed', progress: 100 });
  } finally {
    running -= 1;
    await fs.rm(file, { force: true }).catch(() => {});
    if (dir) await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

r.post('/', (req, res, next) => upload.single('audio')(req, res, (err) => {
  if (err?.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'The recording is larger than 300 MB. Split it, or export it as MP3.'));
  return next(err);
}), h(async (req, res) => {
  const file = req.file?.path;
  try {
    if (!req.file) throw new HttpError(400, 'Choose or record the lecture audio');
    limit(req.userId);
    if (running >= 2) throw new HttpError(429, 'Two lectures are being turned into notes right now. Try again in a few minutes.');
    let course = null;
    if (req.body.course) {
      if (!mongoose.isValidObjectId(req.body.course) || !(await Course.exists({ _id: req.body.course, user: req.userId }))) throw new HttpError(400, 'Unknown course');
      course = req.body.course;
    }
    const lang = /^[a-z]{2}$/.test(req.body.lang || '') ? req.body.lang : '';
    const l = await Lecture.create({ user: req.userId, course, title: String(req.body.title || '').trim().slice(0, 200) || `Lecture ${new Date().toLocaleDateString('en-US')}`, step: 'Starting…' });
    work(l._id, file, lang);   // in the background
    res.status(202).json(view(l));
  } catch (err) {
    if (file) await fs.rm(file, { force: true }).catch(() => {});
    throw err;
  }
}));

r.get('/', h(async (req, res) => {
  const list = await Lecture.find({ user: req.userId }).select('-transcript -notes').sort({ createdAt: -1 }).limit(20).lean();
  res.json(list.map(view));
}));

r.get('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  const l = await Lecture.findOne({ _id: req.params.id, user: req.userId }).lean();
  if (!l) throw new HttpError(404, 'Not found');
  // The server restarted while it was working: say so instead of waiting forever
  if (l.status === 'working' && Date.now() - new Date(l.updatedAt).getTime() > 6 * 60_000) {
    await Lecture.updateOne({ _id: l._id }, { $set: { status: l.transcript ? 'done' : 'failed', error: 'The server restarted while working on it. Try again.' } });
    l.status = l.transcript ? 'done' : 'failed'; l.error = 'The server restarted while working on it. Try again.';
  }
  res.json(view(l));
}));

r.post('/:id/notes', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  const l = await Lecture.findOne({ _id: req.params.id, user: req.userId });
  if (!l?.transcript) throw new HttpError(404, 'Not found');
  limit(req.userId);
  try { l.notes = await lectureNotes(l.transcript, l.title); l.error = ''; l.status = 'done'; await l.save(); } catch (err) { throw new HttpError(502, err.message); }
  res.json(view(l));
}));

r.delete('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  await Lecture.deleteOne({ _id: req.params.id, user: req.userId });
  res.json({ ok: true });
}));

export default r;
