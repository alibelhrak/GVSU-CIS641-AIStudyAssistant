/**
 * Connect Blackboard (or Canvas, Moodle…) through the student's private calendar link. See services/lms.js.
 *   GET    /api/lms          status (never the link itself)
 *   POST   /api/lms          { link } connect and import now
 *   POST   /api/lms/sync     import again now
 *   DELETE /api/lms          disconnect (imported courses and tasks stay)
 */
import { Router } from 'express';
import { User } from '../models/index.js';
import { checkLink, seal, serviceOf, syncUser, SYNC_EVERY } from '../services/lms.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const busy = new Set();   // one import at a time per student

const status = (u) => ({
  connected: Boolean(u?.lms?.link), service: u?.lms?.service || '', connectedAt: u?.lms?.connectedAt || null,
  lastSync: u?.lms?.lastSync || null, lastError: u?.lms?.lastError || '', items: u?.lms?.items || 0,
});

r.get('/', h(async (req, res) => {
  const u = await User.findById(req.userId).select('lms').lean();
  const s = status(u);
  res.json(s);
  // Opening the app also refreshes an old import, in the background
  if (s.connected && !busy.has(req.userId) && (!s.lastSync || Date.now() - new Date(s.lastSync) > SYNC_EVERY)) {
    busy.add(req.userId);
    syncUser(req.userId).catch(() => {}).finally(() => busy.delete(req.userId));
  }
}));

async function run(req, res, link) {
  if (busy.has(req.userId)) throw new HttpError(429, 'An import is already running. Wait a few seconds.');
  busy.add(req.userId);
  try {
    const result = await syncUser(req.userId, { link });
    if (link) {
      await User.updateOne({ _id: req.userId }, { $set: { 'lms.link': seal(link), 'lms.service': serviceOf(link), 'lms.connectedAt': new Date(), 'lms.lastError': '' } });
    }
    const u = await User.findById(req.userId).select('lms').lean();
    res.json({ ...status(u), result });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(400, err.message || 'The calendar could not be imported.');
  } finally {
    busy.delete(req.userId);
  }
}

r.post('/', h(async (req, res) => {
  let link;
  try { link = checkLink(req.body?.link).href; } catch (err) { throw new HttpError(400, err.message); }
  await run(req, res, link);
}));

r.post('/sync', h(async (req, res) => {
  const u = await User.findById(req.userId).select('lms.link').lean();
  if (!u?.lms?.link) throw new HttpError(400, 'Blackboard isn’t connected.');
  await run(req, res, null);
}));

r.delete('/', h(async (req, res) => {
  await User.updateOne({ _id: req.userId }, { $set: { 'lms.link': '', 'lms.lastError': '' } });
  res.json({ connected: false });
}));

export default r;
