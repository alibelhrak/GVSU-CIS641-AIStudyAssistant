/**
 * Messages: private chats between two people (from a profile's "Message" button).
 *  - Contacts chat right away.
 *  - Someone who isn't a contact starts a message request: it waits in the other person's "Requests",
 *    and they get an email (at most one a day per conversation). They reply or accept to open it, or
 *    delete it. Until then the sender can send up to 3 messages and doesn't see "Seen".
 *  - Blocking (on the profile) stops messages both ways.
 *
 * GET    /api/messages                       { chats, requests, unread }
 * GET    /api/messages/unread                { unread }  (sidebar badge)
 * GET    /api/messages/with/:userId          { thread | null, person }
 * POST   /api/messages/with/:userId          { text } → first message (creates the conversation)
 * GET    /api/messages/:id                   the conversation, with the other person
 * GET    /api/messages/:id/messages          messages (same shape as the group chat)
 * POST   /api/messages/:id/messages          { text }
 * POST   /api/messages/:id/messages/:mid/react
 * DELETE /api/messages/:id/messages/:mid     my own message
 * POST   /api/messages/:id/accept            accept a request
 * DELETE /api/messages/:id                   delete a request I received (decline)
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { ChatRead, DirectMessage, DmThread, User, ChatFile } from '../models/index.js';
import { listMessages, messageView, toggleReaction } from '../services/chat.js';
import { attachFiles, deleteFilesOf, filesLabel } from './chatFiles.js';
import { notifyDirectMessage } from '../services/invites.js';
import { reachable } from './people.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const str = (v) => String(v);
const keyOf = (a, b) => [str(a), str(b)].sort().join(':');
const PENDING_MAX = 3;       // messages someone can send before the other person answers a request
const DAY = 24 * 3600 * 1000;
const sentRecently = new Map();   // per sender: timestamps of messages in the last minute (no flooding)

/** Until when `me` muted this chat (a Date in the future), or null */
const mutedUntil = (t, me) => {
  const m = (t.muted || []).find((x) => str(x.user) === str(me));
  return m && new Date(m.until) > new Date() ? m.until : null;
};
const FOREVER = new Date('9999-12-31T00:00:00Z');
const other = (t, me) => t.users.find((u) => str(u) !== str(me));
const isIncomingRequest = (t, me) => t.status === 'request' && str(t.requester) !== str(me);

function rateLimit(me) {
  const now = Date.now();
  const list = (sentRecently.get(str(me)) || []).filter((x) => now - x < 60000);
  if (list.length >= 30) throw new HttpError(429, 'You are sending messages very fast. Wait a moment.');
  list.push(now); sentRecently.set(str(me), list);
  if (sentRecently.size > 5000) sentRecently.delete(sentRecently.keys().next().value);
}

async function myThread(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Conversation not found');
  const t = await DmThread.findOne({ _id: req.params.id, users: req.userId });
  if (!t) throw new HttpError(404, 'Conversation not found');
  return t;
}

async function summaries(me, threads) {
  const ids = [...new Set(threads.map((t) => str(other(t, me))))];
  const [people, reads] = await Promise.all([
    User.find({ _id: { $in: ids } }).select('name avatar').lean(),
    ChatRead.find({ kind: 'dm', user: me, ref: { $in: threads.map((t) => t._id) } }).lean(),
  ]);
  const byId = new Map(people.map((u) => [str(u._id), u]));
  const readAt = new Map(reads.map((x) => [str(x.ref), x.at]));
  return threads.map((t) => {
    const o = byId.get(str(other(t, me)));
    const seen = readAt.get(str(t._id));
    return {
      id: str(t._id), status: t.status, incoming: isIncomingRequest(t, me),
      person: { id: str(other(t, me)), name: o?.name || 'Former member', avatar: o?.avatar || '' },
      lastText: t.lastText, lastAt: t.lastAt, lastFromMe: str(t.lastFrom) === str(me),
      unread: Boolean(t.lastFrom && str(t.lastFrom) !== str(me) && (!seen || new Date(seen) < new Date(t.lastAt))),
      muted: mutedUntil(t, me),
    };
  });
}

async function unreadCount(me) {
  const threads = await DmThread.find({ users: me, lastFrom: { $ne: null } }).select('lastAt lastFrom status requester users muted').sort({ lastAt: -1 }).limit(200).lean();
  return (await summaries(me, threads)).filter((x) => x.unread && !x.muted).length;   // muted chats don't count
}

r.get('/', h(async (req, res) => {
  const me = req.userId;
  const threads = await DmThread.find({ users: me }).sort({ lastAt: -1 }).limit(200).lean();
  const all = await summaries(me, threads);
  res.json({ chats: all.filter((x) => !x.incoming), requests: all.filter((x) => x.incoming), unread: all.filter((x) => x.unread && !x.muted).length });
}));

r.get('/unread', h(async (req, res) => { res.json({ unread: await unreadCount(req.userId) }); }));

// ---------- Starting from a profile ----------
r.get('/with/:userId', h(async (req, res) => {
  const t = await DmThread.findOne({ key: keyOf(req.userId, req.params.userId) }).lean();
  const ok = await reachable(req.userId, req.params.userId);
  if (!t && !ok) throw new HttpError(404, 'You can’t message this person');
  const u = ok?.user || await User.findById(req.params.userId).select('name avatar').lean();
  res.json({ thread: t ? str(t._id) : null, person: { id: str(req.params.userId), name: u?.name || '', avatar: u?.avatar || '' }, contact: Boolean(ok?.contact) });
}));

async function post(req, t, text, { fresh = false, fileIds = [], refs = [t._id] } = {}) {
  const me = req.userId;
  const to = other(t, me);
  // Blocked since? (either way)
  const [mine, theirs] = await Promise.all([User.findById(me).select('name avatar blocked').lean(), User.findById(to).select('blocked').lean()]);
  if (!theirs || (mine.blocked || []).some((b) => str(b) === str(to)) || (theirs.blocked || []).some((b) => str(b) === str(me))) {
    throw new HttpError(403, 'You can’t message this person');
  }
  if (t.status === 'request') {
    if (isIncomingRequest(t, me)) {
      t.status = 'open';   // replying accepts the request
    } else {
      // Became contacts in the meantime? Then it's a normal chat
      const ok = await reachable(me, to);
      if (ok?.contact) t.status = 'open';
      else if (await DirectMessage.countDocuments({ thread: t._id, user: me }) >= PENDING_MAX) {
        throw new HttpError(400, 'Wait for them to answer your message request before sending more.');
      }
    }
  }
  rateLimit(me);
  const _id = new mongoose.Types.ObjectId();
  const files = await attachFiles({ ids: fileIds, userId: me, kind: 'dm', ref: refs, messageId: _id });
  if (files.length) await ChatFile.updateMany({ message: _id }, { $set: { ref: t._id } });   // a first message's files were added before the chat existed
  const m = await DirectMessage.create({ _id, thread: t._id, user: me, text, ...(files.length ? { files } : {}) });
  const emailNow = t.status === 'request' && (!t.emailedAt || Date.now() - new Date(t.emailedAt) > DAY);
  const shown = text || filesLabel(files);
  t.lastAt = new Date(); t.lastText = shown.slice(0, 140); t.lastFrom = me;
  if (emailNow) t.emailedAt = new Date();
  await t.save();
  await ChatRead.updateOne({ kind: 'dm', ref: t._id, user: me }, { $set: { at: new Date() } }, { upsert: true });
  // A request emails once a day; open chats and later request messages get a push notification
  // …unless they muted this chat (a request is never muted: they haven't accepted it yet)
  if (!mutedUntil(t, to)) notifyDirectMessage({ toId: to, fromId: me, threadId: t._id, text: shown, request: emailNow });
  return { thread: str(t._id), status: t.status, fresh, message: messageView(m.toObject(), new Map([[str(me), mine]]), me) };
}

const textOf = (b) => {
  const text = typeof b?.text === 'string' ? b.text.trim().slice(0, 2000) : '';
  if (!text && !b?.files?.length) throw new HttpError(400, 'Write a message');
  return text;
};

r.post('/with/:userId', h(async (req, res) => {
  const text = textOf(req.body);
  let t = await DmThread.findOne({ key: keyOf(req.userId, req.params.userId) });
  if (t) return res.status(201).json(await post(req, t, text, { fileIds: req.body?.files, refs: [t._id, req.params.userId] }));
  const ok = await reachable(req.userId, req.params.userId);
  if (!ok) throw new HttpError(404, 'You can’t message this person');
  try {
    t = await DmThread.create({
      users: [req.userId, req.params.userId].sort(), key: keyOf(req.userId, req.params.userId),
      status: ok.contact ? 'open' : 'request', requester: ok.contact ? null : req.userId,
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
    t = await DmThread.findOne({ key: keyOf(req.userId, req.params.userId) });   // both started at once
  }
  res.status(201).json(await post(req, t, text, { fresh: true, fileIds: req.body?.files, refs: [t._id, req.params.userId] }));
}));

// ---------- One conversation ----------
r.get('/:id', h(async (req, res) => {
  const t = await myThread(req);
  const [s] = await summaries(req.userId, [t.toObject()]);
  const ok = await reachable(req.userId, s.person.id);
  res.json({ ...s, contact: Boolean(ok?.contact), canSend: Boolean(ok) || t.status === 'open', pendingLeft: t.status === 'request' && !s.incoming
    ? Math.max(0, PENDING_MAX - await DirectMessage.countDocuments({ thread: t._id, user: req.userId })) : null });
}));

r.get('/:id/messages', h(async (req, res) => {
  const t = await myThread(req);
  // The sender of a request doesn't learn whether it was read until it is answered
  const readers = t.status === 'request' && !isIncomingRequest(t, req.userId) ? new Set() : null;
  // Reading a request doesn't mark it seen for the sender, but does clear my own unread dot
  res.json(await listMessages({ Model: DirectMessage, filter: { thread: t._id }, kind: 'dm', ref: t._id, userId: req.userId, query: req.query, readers }));
}));

r.post('/:id/messages', h(async (req, res) => {
  const t = await myThread(req);
  res.status(201).json((await post(req, t, textOf(req.body), { fileIds: req.body?.files })).message);
}));

r.post('/:id/messages/:mid/react', h(async (req, res) => {
  const t = await myThread(req);
  res.json(await toggleReaction({ Model: DirectMessage, filter: { thread: t._id }, mid: req.params.mid, userId: req.userId, emoji: req.body?.emoji }));
}));

r.delete('/:id/messages/:mid', h(async (req, res) => {
  const t = await myThread(req);
  if (!mongoose.isValidObjectId(req.params.mid)) throw new HttpError(404, 'Message not found');
  const del = await DirectMessage.deleteOne({ _id: req.params.mid, thread: t._id, user: req.userId });
  if (!del.deletedCount) throw new HttpError(404, 'Message not found');
  await deleteFilesOf([req.params.mid]);
  const last = await DirectMessage.findOne({ thread: t._id }).sort({ createdAt: -1 }).lean();
  await DmThread.updateOne({ _id: t._id }, { $set: { lastText: (last?.text || filesLabel(last?.files) || '').slice(0, 140), lastFrom: last?.user || null, ...(last ? { lastAt: last.createdAt } : {}) } });
  res.json({ ok: true });
}));

// Mute: { for: '1h' | '8h' | '1w' | 'forever' }; unmute: DELETE
const MUTE_FOR = { '1h': 3600e3, '8h': 8 * 3600e3, '1d': 24 * 3600e3, '1w': 7 * 24 * 3600e3 };
r.post('/:id/mute', h(async (req, res) => {
  const t = await myThread(req);
  const key = String(req.body?.for || 'forever');
  if (key !== 'forever' && !MUTE_FOR[key]) throw new HttpError(400, 'Choose how long to mute');
  const until = key === 'forever' ? FOREVER : new Date(Date.now() + MUTE_FOR[key]);
  t.muted = [...(t.muted || []).filter((x) => str(x.user) !== str(req.userId)), { user: req.userId, until }];
  await t.save();
  res.json({ muted: until });
}));
r.delete('/:id/mute', h(async (req, res) => {
  const t = await myThread(req);
  t.muted = (t.muted || []).filter((x) => str(x.user) !== str(req.userId));
  await t.save();
  res.json({ muted: null });
}));

r.post('/:id/accept', h(async (req, res) => {
  const t = await myThread(req);
  if (!isIncomingRequest(t, req.userId)) return res.json({ status: t.status });
  t.status = 'open';
  await t.save();
  res.json({ status: 'open' });
}));

// Delete a request I received: the conversation is removed for both
r.delete('/:id', h(async (req, res) => {
  const t = await myThread(req);
  if (!isIncomingRequest(t, req.userId)) throw new HttpError(400, 'Only message requests can be deleted');
  await DirectMessage.deleteMany({ thread: t._id });
  await ChatFile.deleteMany({ kind: 'dm', ref: t._id });
  await ChatRead.deleteMany({ kind: 'dm', ref: t._id });
  await DmThread.deleteOne({ _id: t._id });
  res.json({ ok: true });
}));

export default r;
