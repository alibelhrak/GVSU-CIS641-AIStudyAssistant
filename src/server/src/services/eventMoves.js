/**
 * Moves the student made to connected-calendar events (see EventMove), laid over the synced events.
 */
import { CalendarEvent, EventMove } from '../models/index.js';

export const moveKey = (e, fromDate = e.date) => `${String(e.uid || e.title).slice(0, 400)}|${fromDate}`;

/** The events from `from` to `to` (dates), with the student's moves applied: [{...event, moved, fromDate}] */
export async function eventsBetween(userId, from, to, limit = 1000) {
  const [events, moves] = await Promise.all([
    CalendarEvent.find({ user: userId, date: { $gte: from, $lte: to } }).sort({ date: 1, start: 1 }).limit(limit).lean(),
    EventMove.find({ user: userId, $or: [{ date: { $gte: from, $lte: to } }, { fromDate: { $gte: from, $lte: to } }] }).lean(),
  ]);
  if (!moves.length) return events;
  const byKey = new Map(moves.map((m) => [`${m.cal}|${m.key}`, m]));
  // events moved INTO this range from another week
  const outside = moves.filter((m) => m.fromDate < from || m.fromDate > to);
  const extra = outside.length ? await CalendarEvent.find({ user: userId, $or: outside.map((m) => ({ cal: m.cal, date: m.fromDate })) }).lean() : [];
  const out = [];
  const seen = new Set();
  for (const e of [...events, ...extra]) {
    if (seen.has(String(e._id))) continue;
    seen.add(String(e._id));
    const m = byKey.get(`${e.cal}|${moveKey(e)}`);
    if (!m) { if (e.date >= from && e.date <= to) out.push(e); continue; }
    if (m.date < from || m.date > to) continue;
    out.push({ ...e, date: m.date, start: m.start, end: m.end, moved: true, fromDate: e.date, fromStart: e.start });
  }
  return out.sort((a, b) => (a.date + (a.start || '')).localeCompare(b.date + (b.start || '')));
}
