/**
 * Connected calendars (see services/lms.js): Blackboard, Canvas, Moodle, Google Calendar, Outlook,
 * Apple Calendar or any calendar with a private .ics link.
 *   GET    /api/calendars                 the student's calendars (never the links)
 *   POST   /api/calendars                 { link, label?, deadlines?, events? } connect and import now
 *   PATCH  /api/calendars/:id             { label?, deadlines?, events? } then import again
 *   POST   /api/calendars/:id/sync        import again now
 *   DELETE /api/calendars/:id             disconnect (imported courses and tasks stay; its events leave the schedule)
 *   GET    /api/calendars/events?from&to  events to show in Study Schedule
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { CalendarEvent, CalendarLink } from '../models/index.js';
import { checkLink, fetchFeed, isSchool, migrateOld, seal, serviceOf, syncCalendar, SYNC_EVERY } from '../services/lms.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const MAX_CALENDARS = 8;
const busy = new Set();   // one import at a time per calendar
const DAY = /^\d{4}-\d{2}-\d{2}$/;

const view = (c) => ({
  id: String(c._id), service: c.service, label: c.label || '', deadlines: c.deadlines, events: c.events,
  lastSync: c.lastSync || null, lastError: c.lastError || '', items: c.items || 0, eventCount: c.eventCount || 0,
});
const list = async (userId) => (await CalendarLink.find({ user: userId }).sort({ createdAt: 1 }).lean()).map(view);

r.get('/', h(async (req, res) => {
  await migrateOld(req.userId);
  const cals = await CalendarLink.find({ user: req.userId }).sort({ createdAt: 1 });
  res.json(cals.map(view));
  // Opening the app also refreshes old imports, in the background
  for (const c of cals) {
    if (busy.has(String(c._id)) || (c.lastSync && Date.now() - c.lastSync < SYNC_EVERY)) continue;
    busy.add(String(c._id));
    syncCalendar(c).catch(() => {}).finally(() => busy.delete(String(c._id)));
  }
}));

r.get('/events', h(async (req, res) => {
  const from = String(req.query.from || ''); const to = String(req.query.to || '');
  if (!DAY.test(from) || !DAY.test(to)) throw new HttpError(400, 'from and to must be dates');
  const events = await CalendarEvent.find({ user: req.userId, date: { $gte: from, $lte: to } }).sort({ date: 1, start: 1 }).limit(1000).lean();
  const cals = new Map((await CalendarLink.find({ user: req.userId }).select('service label').lean()).map((c) => [String(c._id), c]));
  res.json(events.map((e) => ({ id: String(e._id), title: e.title, date: e.date, start: e.start, end: e.end, location: e.location,
    calendar: cals.get(String(e.cal))?.label || cals.get(String(e.cal))?.service || 'Calendar' })));
}));

async function run(req, res, cal, status = 200) {
  const id = String(cal._id);
  if (busy.has(id)) throw new HttpError(429, 'An import is already running. Wait a few seconds.');
  busy.add(id);
  try {
    const result = await syncCalendar(cal);
    res.status(status).json({ calendars: await list(req.userId), result, id });
  } catch (err) {
    throw new HttpError(400, err.message || 'The calendar could not be imported.');
  } finally {
    busy.delete(id);
  }
}

r.post('/', h(async (req, res) => {
  let link;
  try { link = checkLink(req.body?.link).href; } catch (err) { throw new HttpError(400, err.message); }
  if (await CalendarLink.countDocuments({ user: req.userId }) >= MAX_CALENDARS) throw new HttpError(400, `You can connect up to ${MAX_CALENDARS} calendars.`);
  const service = serviceOf(link);
  const school = isSchool(service);
  const cal = new CalendarLink({
    user: req.userId, link: seal(link), service,
    label: typeof req.body?.label === 'string' ? req.body.label.trim().slice(0, 60) : '',
    deadlines: req.body?.deadlines !== undefined ? Boolean(req.body.deadlines) : true,
    events: req.body?.events !== undefined ? Boolean(req.body.events) : !school,
  });
  // Try it before saving: a wrong link isn't kept
  try {
    await fetchFeed(link);
  } catch (err) { throw new HttpError(400, err.message); }
  await cal.save();
  await run(req, res, cal, 201);
}));

async function mine(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Calendar not found');
  const cal = await CalendarLink.findOne({ _id: req.params.id, user: req.userId });
  if (!cal) throw new HttpError(404, 'Calendar not found');
  return cal;
}

r.patch('/:id', h(async (req, res) => {
  const cal = await mine(req);
  if (typeof req.body?.label === 'string') cal.label = req.body.label.trim().slice(0, 60);
  if (req.body?.deadlines !== undefined) cal.deadlines = Boolean(req.body.deadlines);
  if (req.body?.events !== undefined) cal.events = Boolean(req.body.events);
  await cal.save();
  await run(req, res, cal);
}));

r.post('/:id/sync', h(async (req, res) => { await run(req, res, await mine(req)); }));

r.delete('/:id', h(async (req, res) => {
  const cal = await mine(req);
  await CalendarEvent.deleteMany({ cal: cal._id });
  await cal.deleteOne();
  res.json({ calendars: await list(req.userId) });
}));

export default r;
