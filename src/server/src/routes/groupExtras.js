/**
 * More for study groups (mounted on /api/groups/:id with the group routes):
 *
 *  Meeting polls ("When can we meet?")
 *   GET    /:id/polls                     open and recent polls, with everyone's answers
 *   POST   /:id/polls                     { title, slots: [ISO], slotMinutes, duration }
 *   PUT    /:id/polls/:pid/me             { free: [slot index] }   my free times
 *   POST   /:id/polls/:pid/schedule       { slot, topic?, link? } → a meeting at that time (a free video link by default)
 *   DELETE /:id/polls/:pid                (whoever made it, or the group owner)
 *
 *  Project board
 *   GET    /:id/board                     cards
 *   POST   /:id/board                     { title, status?, owner?, due?, note? }
 *   PATCH  /:id/board/:cid                { title?, note?, status?, owner?, due?, rank? }
 *   DELETE /:id/board/:cid
 *
 *  Video call now
 *   POST   /:id/call                      a free video call (Jitsi) starting now, posted in the group chat
 */
import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { BoardCard, Group, GroupMeeting, GroupMessage, GroupPoll, User } from '../models/index.js';
import { notifyMeeting } from '../services/invites.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router({ mergeParams: true });
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const clean = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

async function memberOf(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Group not found');
  const group = await Group.findOne({ _id: req.params.id, 'members.user': req.userId });
  if (!group) throw new HttpError(404, 'Group not found');
  return group;
}
const isMember = (group, id) => group.members.some((m) => String(m.user) === String(id));
const names = async (ids) => new Map((await User.find({ _id: { $in: ids } }).select('name avatar').lean()).map((u) => [String(u._id), u]));

/** A free video call link (Jitsi Meet): hard to guess, readable */
export function jitsiLink(name) {
  const slug = String(name || 'study').normalize('NFKD').replace(/[^\w]+/g, '').slice(0, 24) || 'Study';
  return `https://meet.jit.si/StudyPilot-${slug}-${crypto.randomBytes(6).toString('hex')}`;
}

/* ---------- Meeting polls ---------- */
const pollView = (p, people, me) => ({
  id: String(p._id), title: p.title, slots: p.slots, slotMinutes: p.slotMinutes, duration: p.duration,
  createdAt: p.createdAt, mine: String(p.createdBy) === String(me), by: people.get(String(p.createdBy))?.name || '',
  meeting: p.meeting ? String(p.meeting) : null,
  answers: p.answers.map((a) => ({ user: String(a.user), name: people.get(String(a.user))?.name || '', avatar: people.get(String(a.user))?.avatar || '', free: a.free, me: String(a.user) === String(me) })),
});

r.get('/polls', h(async (req, res) => {
  const group = await memberOf(req);
  const list = await GroupPoll.find({ group: group._id, createdAt: { $gt: new Date(Date.now() - 30 * 86400_000) } }).sort({ createdAt: -1 }).limit(10).lean();
  const people = await names([...new Set(list.flatMap((p) => [p.createdBy, ...p.answers.map((a) => a.user)]).map(String))]);
  res.json(list.map((p) => pollView(p, people, req.userId)));
}));

r.post('/polls', h(async (req, res) => {
  const group = await memberOf(req);
  const slots = (Array.isArray(req.body?.slots) ? req.body.slots : []).map((x) => new Date(x)).filter((d) => !Number.isNaN(d.getTime()));
  if (slots.length < 2) throw new HttpError(400, 'Choose at least two times');
  if (slots.length > 400) throw new HttpError(400, 'That is too many times. Choose fewer days or a shorter range.');
  if (slots.some((d) => d.getTime() < Date.now() - 86400_000 || d.getTime() > Date.now() + 120 * 86400_000)) throw new HttpError(400, 'Choose days in the next 4 months');
  if (await GroupPoll.countDocuments({ group: group._id, meeting: null, createdAt: { $gt: new Date(Date.now() - 30 * 86400_000) } }) >= 5) throw new HttpError(400, 'This group already has 5 open polls. Close one first.');
  slots.sort((a, b) => a - b);
  const p = await GroupPoll.create({
    group: group._id, createdBy: req.userId, title: clean(req.body?.title, 120) || 'When can we meet?', slots,
    slotMinutes: Math.min(120, Math.max(15, Number(req.body?.slotMinutes) || 30)), duration: Math.min(480, Math.max(15, Number(req.body?.duration) || 60)),
  });
  const people = await names([req.userId]);
  res.status(201).json(pollView(p, people, req.userId));
}));

r.put('/polls/:pid/me', h(async (req, res) => {
  const group = await memberOf(req);
  if (!mongoose.isValidObjectId(req.params.pid)) throw new HttpError(404, 'Poll not found');
  const p = await GroupPoll.findOne({ _id: req.params.pid, group: group._id });
  if (!p) throw new HttpError(404, 'Poll not found');
  const free = [...new Set((Array.isArray(req.body?.free) ? req.body.free : []).map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < p.slots.length))].sort((a, b) => a - b);
  const mine = p.answers.find((a) => String(a.user) === String(req.userId));
  if (mine) { mine.free = free; mine.at = new Date(); } else p.answers.push({ user: req.userId, free, at: new Date() });
  await p.save();
  const people = await names([...new Set([p.createdBy, ...p.answers.map((a) => a.user)].map(String))]);
  res.json(pollView(p, people, req.userId));
}));

r.post('/polls/:pid/schedule', h(async (req, res) => {
  const group = await memberOf(req);
  if (!mongoose.isValidObjectId(req.params.pid)) throw new HttpError(404, 'Poll not found');
  const p = await GroupPoll.findOne({ _id: req.params.pid, group: group._id });
  if (!p) throw new HttpError(404, 'Poll not found');
  if (p.meeting) throw new HttpError(400, 'A time was already chosen for this poll');
  const i = Number(req.body?.slot);
  if (!Number.isInteger(i) || !p.slots[i]) throw new HttpError(400, 'Choose a time');
  let joinUrl; let provider = 'jitsi';
  if (req.body?.link) {
    let url;
    try { url = new URL(String(req.body.link).trim()); } catch { throw new HttpError(400, 'Paste the full meeting link, starting with https://'); }
    if (url.protocol !== 'https:') throw new HttpError(400, 'Paste the full meeting link, starting with https://');
    joinUrl = url.href.slice(0, 1000); provider = 'link';
  } else joinUrl = jitsiLink(group.name);
  const m = await GroupMeeting.create({ group: group._id, createdBy: req.userId, topic: clean(req.body?.topic, 120) || p.title || `${group.name} meeting`, provider, start: p.slots[i], duration: p.duration, joinUrl });
  p.meeting = m._id; await p.save();
  await GroupMessage.create({ group: group._id, user: req.userId, text: `📅 Meeting set from the poll: ${m.topic}. The time is in Meetings (and in your email). Join: ${joinUrl}` });
  notifyMeeting({ group, meeting: m, fromId: req.userId, toIds: group.members.map((x) => x.user).filter((u) => String(u) !== String(req.userId)), now: false });
  res.status(201).json({ meeting: String(m._id), joinUrl, start: m.start });
}));

r.delete('/polls/:pid', h(async (req, res) => {
  const group = await memberOf(req);
  if (!mongoose.isValidObjectId(req.params.pid)) throw new HttpError(404, 'Poll not found');
  const p = await GroupPoll.findOne({ _id: req.params.pid, group: group._id });
  if (!p) throw new HttpError(404, 'Poll not found');
  if (String(p.createdBy) !== String(req.userId) && String(group.owner) !== String(req.userId)) throw new HttpError(403, 'Only the person who made the poll can delete it');
  await p.deleteOne();
  res.json({ ok: true });
}));

/* ---------- Project board ---------- */
const cardView = (c) => ({ id: String(c._id), title: c.title, note: c.note, status: c.status, owner: c.owner ? String(c.owner) : null, due: c.due, rank: c.rank, createdAt: c.createdAt, updatedAt: c.updatedAt });
function cardFields(group, b = {}, partial = true) {
  const out = {};
  if (b.title !== undefined || !partial) { out.title = clean(b.title, 200); if (!out.title) throw new HttpError(400, 'Name the card'); }
  if (b.note !== undefined) out.note = String(b.note || '').trim().slice(0, 2000);
  if (b.status !== undefined) { if (!['todo', 'doing', 'done'].includes(b.status)) throw new HttpError(400, 'Unknown column'); out.status = b.status; }
  if (b.owner !== undefined) {
    if (b.owner && (!mongoose.isValidObjectId(b.owner) || !isMember(group, b.owner))) throw new HttpError(400, 'Choose someone in the group');
    out.owner = b.owner || null;
  }
  if (b.due !== undefined) { if (b.due && !ISO.test(b.due)) throw new HttpError(400, 'Choose a date'); out.due = b.due || null; }
  if (b.rank !== undefined && Number.isFinite(Number(b.rank))) out.rank = Number(b.rank);
  return out;
}

r.get('/board', h(async (req, res) => {
  const group = await memberOf(req);
  const cards = await BoardCard.find({ group: group._id }).sort({ status: 1, rank: 1, createdAt: 1 }).lean();
  res.json(cards.map(cardView));
}));

r.post('/board', h(async (req, res) => {
  const group = await memberOf(req);
  if (await BoardCard.countDocuments({ group: group._id }) >= 500) throw new HttpError(400, 'This board is full (500 cards). Delete finished ones first.');
  const data = cardFields(group, req.body, false);
  const last = await BoardCard.findOne({ group: group._id, status: data.status || 'todo' }).sort({ rank: -1 }).select('rank').lean();
  const c = await BoardCard.create({ ...data, rank: (last?.rank || 0) + 1, group: group._id, createdBy: req.userId });
  res.status(201).json(cardView(c));
}));

r.patch('/board/:cid', h(async (req, res) => {
  const group = await memberOf(req);
  if (!mongoose.isValidObjectId(req.params.cid)) throw new HttpError(404, 'Card not found');
  const c = await BoardCard.findOneAndUpdate({ _id: req.params.cid, group: group._id }, cardFields(group, req.body), { new: true, runValidators: true });
  if (!c) throw new HttpError(404, 'Card not found');
  res.json(cardView(c));
}));

r.delete('/board/:cid', h(async (req, res) => {
  const group = await memberOf(req);
  if (!mongoose.isValidObjectId(req.params.cid)) throw new HttpError(404, 'Card not found');
  const del = await BoardCard.deleteOne({ _id: req.params.cid, group: group._id });
  if (!del.deletedCount) throw new HttpError(404, 'Card not found');
  res.json({ ok: true });
}));

/* ---------- Video call now ---------- */
r.post('/call', h(async (req, res) => {
  const group = await memberOf(req);
  const joinUrl = jitsiLink(group.name);
  const m = await GroupMeeting.create({ group: group._id, createdBy: req.userId, topic: `${group.name} call`, provider: 'jitsi', start: new Date(), duration: 60, joinUrl });
  await GroupMessage.create({ group: group._id, user: req.userId, text: `📹 I started a video call. Join here: ${joinUrl}` });
  await Group.updateOne({ _id: group._id }, { $currentDate: { updatedAt: true } });
  res.status(201).json({ id: String(m._id), joinUrl });
}));

export default r;
