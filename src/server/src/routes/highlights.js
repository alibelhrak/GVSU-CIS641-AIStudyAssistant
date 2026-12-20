/**
 * Highlights in PDFs (material files and papers).
 *   GET    /api/highlights?target=material|paper&ref=<id>
 *   POST   /api/highlights          { target, ref, page, rects, text, color?, note? }
 *   PATCH  /api/highlights/:id      { color?, note? }
 *   DELETE /api/highlights/:id
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { Highlight, Material, Paper } from '../models/index.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const COLORS = ['yellow', 'green', 'blue', 'pink'];
const view = (x) => ({ id: String(x._id), target: x.target, ref: String(x.ref), page: x.page, rects: (x.rects || []).map((r) => [r.x, r.y, r.w, r.h]), text: x.text, color: x.color, note: x.note, createdAt: x.createdAt });

async function owns(req, target, ref) {
  if (!['material', 'paper'].includes(target) || !mongoose.isValidObjectId(ref)) throw new HttpError(404, 'Not found');
  const ok = target === 'paper' ? await Paper.exists({ _id: ref, user: req.userId }) : await Material.exists({ _id: ref, user: req.userId, kind: 'file' });
  if (!ok) throw new HttpError(404, 'Not found');
}

r.get('/', h(async (req, res) => {
  await owns(req, req.query.target, req.query.ref);
  const list = await Highlight.find({ user: req.userId, target: req.query.target, ref: req.query.ref }).sort({ page: 1, createdAt: 1 }).lean();
  res.json(list.map(view));
}));

r.post('/', h(async (req, res) => {
  const b = req.body || {};
  await owns(req, b.target, b.ref);
  if ((await Highlight.countDocuments({ user: req.userId, target: b.target, ref: b.ref })) >= 2000) throw new HttpError(400, 'This file has too many highlights');
  const rects = (Array.isArray(b.rects) ? b.rects : []).slice(0, 200)
    .map((x) => (Array.isArray(x) ? x.slice(0, 4).map((v) => Math.round(Math.min(1, Math.max(0, Number(v) || 0)) * 10000) / 10000) : null))
    .filter((x) => x && x.length === 4 && x[2] > 0 && x[3] > 0)
    .map(([x0, y, w, hh]) => ({ x: x0, y, w, h: hh }));
  if (!rects.length) throw new HttpError(400, 'Select some text to highlight');
  const x = await Highlight.create({
    user: req.userId, target: b.target, ref: b.ref, page: Math.max(1, Math.round(Number(b.page) || 1)), rects,
    text: String(b.text || '').replace(/\s+/g, ' ').trim().slice(0, 4000), color: COLORS.includes(b.color) ? b.color : 'yellow', note: String(b.note || '').slice(0, 2000),
  });
  res.status(201).json(view(x));
}));

r.patch('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  const set = {};
  if (COLORS.includes(req.body?.color)) set.color = req.body.color;
  if (req.body?.note !== undefined) set.note = String(req.body.note || '').slice(0, 2000);
  const x = await Highlight.findOneAndUpdate({ _id: req.params.id, user: req.userId }, set, { new: true });
  if (!x) throw new HttpError(404, 'Not found');
  res.json(view(x));
}));

r.delete('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Not found');
  await Highlight.deleteOne({ _id: req.params.id, user: req.userId });
  res.json({ ok: true });
}));

export default r;
