/**
 * Connect Blackboard (or Canvas, Moodle, D2L…) with the calendar link every student already has.
 *
 * Blackboard: Calendar › Calendar settings › Share calendar › copy the link (it ends in .ics).
 * StudyPilot reads that iCalendar feed and turns each deadline into a course + assignment / quiz / exam,
 * then reads it again every few hours: new deadlines are added, moved ones are updated, nothing is
 * added twice (each item keeps the feed's UID), and an item the student deleted doesn't come back.
 *
 * Safety: the link is a private key to the student's calendar, so it is stored encrypted (AES-256-GCM)
 * and never sent back to the browser. The server only fetches public https addresses (no local or
 * private network addresses, checked again after every redirect), with a time and size limit.
 */
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { config } from '../config.js';
import { Course, Task, User } from '../models/index.js';

const MAX_BYTES = 5 * 1024 * 1024;
const PALETTE = ['#2383e2', '#e0782e', '#2f9e6f', '#9c36b5', '#d6336c', '#0c8599', '#f59f00', '#5c7cfa'];
export const SYNC_EVERY = 3 * 3600 * 1000;   // read the feed again after 3 hours

/* ---------- The stored link is encrypted ---------- */
const key = () => crypto.createHash('sha256').update(`lms-link:${process.env.LMS_SECRET || config.jwtSecret}`).digest();
export function seal(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}
export function unseal(box) {
  const [iv, tag, data] = String(box || '').split('.').map((s) => Buffer.from(s, 'base64url'));
  const d = crypto.createDecipheriv('aes-256-gcm', key(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}

/** Which service a link belongs to, for the label in the app */
export function serviceOf(url) {
  const h = (() => { try { return new URL(url).hostname; } catch { return ''; } })();
  const path = (() => { try { return new URL(url).pathname; } catch { return ''; } })();
  if (/instructure\.com$|canvas/i.test(h) || /\/feeds\/calendars\//.test(path)) return 'Canvas';
  if (/moodle/i.test(h) || /\/calendar\/export_execute\.php/.test(path)) return 'Moodle';
  if (/d2l|brightspace/i.test(h)) return 'Brightspace';
  return 'Blackboard';
}

/* ---------- Fetching the feed safely ---------- */
function privateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80');
}

export function checkLink(raw) {
  let url;
  try { url = new URL(String(raw || '').trim().replace(/^webcals?:\/\//i, 'https://')); } catch { throw new Error('That doesn’t look like a link. Copy the whole calendar link from Blackboard.'); }
  if (url.protocol !== 'https:') throw new Error('The calendar link must start with https://');
  if (url.username || url.password || (url.port && url.port !== '443')) throw new Error('That link can’t be used.');
  if (net.isIP(url.hostname) || /^(localhost|.*\.local|.*\.internal)$/i.test(url.hostname)) throw new Error('That link can’t be used.');
  return url;
}

async function safeHost(url) {
  const addrs = await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!addrs.length) throw new Error('The calendar’s website could not be found. Check the link.');
  if (addrs.some((a) => privateIp(a.address))) throw new Error('That link can’t be used.');
}

export async function fetchFeed(raw) {
  let url = checkLink(raw);
  for (let hop = 0; hop < 4; hop += 1) {
    await safeHost(url);
    const res = await fetch(url, {
      redirect: 'manual',
      headers: { Accept: 'text/calendar, text/plain;q=0.8, */*;q=0.1', 'User-Agent': 'StudyPilot calendar sync' },
      signal: AbortSignal.timeout(20000),
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel().catch(() => {});
      url = checkLink(new URL(res.headers.get('location'), url).href);
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 404) throw new Error('Blackboard refused the link (it may have been reset). Copy a new link from your Blackboard calendar.');
    if (!res.ok) throw new Error(`The calendar could not be read (error ${res.status}). Try again later.`);
    // Read at most MAX_BYTES
    const reader = res.body.getReader();
    const parts = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_BYTES) { await reader.cancel(); throw new Error('That calendar is too big to import.'); }
      parts.push(value);
    }
    const text = Buffer.concat(parts).toString('utf8');
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link isn’t a calendar. In Blackboard, use Calendar › Calendar settings › Share calendar and copy that link.');
    return text;
  }
  throw new Error('The link redirects too many times.');
}

/* ---------- Reading iCalendar ---------- */
const unescape = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** The events of an .ics file: [{ uid, summary, description, categories, location, url, start, end, allDay, tzid, rrule }] */
export function parseIcs(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { ev = {}; continue; }
    if (/^END:VEVENT/i.test(line)) { if (ev) events.push(ev); ev = null; continue; }
    if (!ev) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const [name, ...params] = line.slice(0, i).split(';');
    const value = line.slice(i + 1);
    const p = Object.fromEntries(params.map((x) => x.split('=')).map(([k, v]) => [k.toUpperCase(), (v || '').replace(/^"|"$/g, '')]));
    switch (name.toUpperCase()) {
      case 'UID': ev.uid = value.trim(); break;
      case 'SUMMARY': ev.summary = unescape(value).trim(); break;
      case 'DESCRIPTION': ev.description = unescape(value).trim(); break;
      case 'CATEGORIES': ev.categories = unescape(value).trim(); break;
      case 'LOCATION': ev.location = unescape(value).trim(); break;
      case 'URL': ev.url = value.trim(); break;
      case 'RRULE': ev.rrule = value; break;
      case 'STATUS': ev.status = value.trim().toUpperCase(); break;
      case 'DTSTART': ev.start = value.trim(); ev.allDay = p.VALUE === 'DATE' || /^\d{8}$/.test(value.trim()); ev.tzid = p.TZID || ''; break;
      case 'DTEND': ev.end = value.trim(); break;
      case 'DUE': ev.due = value.trim(); ev.tzid ||= p.TZID || ''; break;
      default: break;
    }
  }
  return events;
}

/** iCalendar time -> "YYYY-MM-DD HH:MM" in the student's time zone */
export function localTime(value, tzid, zone) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || ''));
  if (!m) return null;
  const [, y, mo, d, hh, mi, , z] = m;
  if (!hh) return { date: `${y}-${mo}-${d}`, time: '' };
  let when;
  if (z) when = new Date(Date.UTC(+y, mo - 1, +d, +hh, +mi));
  else if (tzid) {
    // The wall time in TZID -> an instant: guess UTC, then correct by that zone's offset
    const guess = Date.UTC(+y, mo - 1, +d, +hh, +mi);
    const off = offsetMinutes(new Date(guess), tzid);
    when = new Date(guess - off * 60000);
  } else return { date: `${y}-${mo}-${d}`, time: `${hh}:${mi}` };   // floating time: already local
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(when).map((x) => [x.type, x.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
function offsetMinutes(date, zone) {
  try {
    const s = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(date).find((x) => x.type === 'timeZoneName')?.value || 'GMT';
    const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(s);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
  } catch { return 0; }
}

/* ---------- Turning events into courses and tasks ---------- */
const CODE = /(?:^|[^A-Za-z])([A-Z]{2,5})[\s_.-]?(\d{3,4}[A-Z]?)(?![\d])/;
const codeKey = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** "CIS 641" and a name, from the event's text, or null */
export function courseOf(ev) {
  for (const field of [ev.categories, ev.summary, ev.location, ev.description]) {
    const text = String(field || '');
    const m = CODE.exec(text);
    if (!m || ['PM', 'AM', 'ID', 'UTC', 'GMT', 'EST', 'EDT'].includes(m[1])) continue;
    const code = `${m[1]} ${m[2]}`;
    // A name after the code: "CIS 641 01 - Software Engineering (Fall 2026)"
    const after = text.slice(m.index + m[0].length).replace(/^[\s.\d]*[-–:·|]\s*/, '');
    const name = (/^[^[\]()\n|]{3,60}/.exec(after)?.[0] || '').replace(/\s+(Fall|Winter|Spring|Summer)\b.*$/i, '').trim();
    return { code, name: /[a-z]/i.test(name) ? name : '' };
  }
  return null;
}

export function typeOf(title) {
  const t = String(title).toLowerCase();
  if (/\b(midterm|final exam|exam|test)\b/.test(t)) return 'Exam';
  if (/\bquiz/.test(t)) return 'Quiz';
  if (/\b(project|presentation|proposal|capstone)\b/.test(t)) return 'Project';
  if (/\b(read|reading|chapter|ch\.)\b/.test(t)) return 'Reading';
  return 'Assignment';
}

const DUE_WORDS = /\b(due|assignment|homework|hw|exam|midterm|final|quiz|test|project|paper|essay|lab|report|discussion|journal|presentation|submission|submit|reading|problem set|ps\d)\b/i;
/** A deadline, not a class meeting or office hours */
function isDeadline(ev) {
  if (ev.status === 'CANCELLED' || !ev.summary || !(ev.start || ev.due)) return false;
  if (ev.rrule) return false;
  if (/\b(office hours?|lecture|class meeting|course schedule)\b/i.test(ev.summary)) return false;
  if (ev.due || ev.allDay || !ev.end || ev.end === ev.start) return true;
  return DUE_WORDS.test(ev.summary);
}

/** Cleans Blackboard's title: drops the course part in brackets */
function cleanTitle(summary, course) {
  let t = String(summary).replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s*\((?:[A-Z]{2,5}[\s-]?\d{3}[^)]*)\)\s*/g, ' ');
  if (course) t = t.replace(new RegExp(`^${course.code.replace(' ', '[\\s-]?')}[^-–:]*[-–:]\\s*`, 'i'), '');
  t = t.replace(/^(due|deadline)\s*[:-]\s*/i, '').replace(/\s+(is )?due\s*$/i, '').replace(/\s+/g, ' ').trim();
  return t.slice(0, 200) || 'Untitled deadline';
}

/**
 * Reads one student's feed and updates their planner.
 * Returns { added, updated, courses, skipped } and stores the result on the user.
 */
export async function syncUser(userId, { link } = {}) {
  const user = await User.findById(userId).select('lms reminders').lean();
  const url = link || (user?.lms?.link ? unseal(user.lms.link) : null);
  if (!url) throw new Error('Blackboard isn’t connected.');
  const zone = user?.reminders?.timezone || 'America/Detroit';
  const ignored = new Set(user?.lms?.ignored || []);
  try {
    const events = parseIcs(await fetchFeed(url));
    const from = new Date(Date.now() - 14 * 86400000).toLocaleDateString('en-CA', { timeZone: zone });
    const until = new Date(Date.now() + 400 * 86400000).toLocaleDateString('en-CA', { timeZone: zone });

    const courses = await Course.find({ user: userId }).lean();
    const byCode = new Map(courses.map((c) => [codeKey(c.code), c]));
    const existing = new Map((await Task.find({ user: userId, extUid: { $exists: true, $ne: '' } }).lean()).map((t) => [t.extUid, t]));
    let added = 0; let updated = 0; let newCourses = 0; let skipped = 0;
    const seen = new Set();

    for (const ev of events) {
      if (!isDeadline(ev)) { skipped += 1; continue; }
      const at = localTime(ev.due || ev.start, ev.tzid, zone);
      if (!at || at.date < from || at.date > until) { skipped += 1; continue; }
      const uid = String(ev.uid || `${ev.summary}|${ev.start}`).slice(0, 300);
      if (seen.has(uid) || ignored.has(uid)) continue;
      seen.add(uid);

      // The course: an existing one with the same code, or a new one
      const found = courseOf(ev) || { code: serviceOf(url), name: 'Imported deadlines' };
      let course = byCode.get(codeKey(found.code));
      if (!course) {
        course = (await Course.create({
          user: userId, code: found.code, name: found.name || found.code,
          color: PALETTE[(courses.length + newCourses) % PALETTE.length], weeklyGoalHours: 5,
        })).toObject();
        byCode.set(codeKey(found.code), course);
        newCourses += 1;
      }
      const title = cleanTitle(ev.summary, found);
      const type = typeOf(title);
      const prev = existing.get(uid);
      if (!prev) {
        await Task.create({
          user: userId, course: course._id, title, type, dueDate: at.date,
          priority: type === 'Exam' ? 'high' : 'med', hoursNeeded: type === 'Exam' ? 6 : type === 'Project' ? 5 : type === 'Quiz' ? 2 : 3,
          extUid: uid, extSource: serviceOf(url), extTitle: title,
        });
        added += 1;
      } else if (!prev.done && (prev.dueDate !== at.date || prev.extTitle !== title)) {
        // The professor moved or renamed it. Keep the student's own changes to the title, hours and priority.
        await Task.updateOne({ _id: prev._id }, { $set: { dueDate: at.date, ...(prev.title === prev.extTitle ? { title } : {}), extTitle: title } });
        updated += 1;
      }
    }
    await User.updateOne({ _id: userId }, { $set: { 'lms.lastSync': new Date(), 'lms.lastError': '', 'lms.items': seen.size } });
    return { added, updated, courses: newCourses, skipped, items: seen.size };
  } catch (err) {
    await User.updateOne({ _id: userId }, { $set: { 'lms.lastSync': new Date(), 'lms.lastError': String(err.message).slice(0, 200) } });
    throw err;
  }
}

/** For the scheduler: re-reads the feeds that are due, a few at a time */
export async function syncDue(limit = 15) {
  const users = await User.find({ 'lms.link': { $exists: true, $ne: '' }, $or: [{ 'lms.lastSync': { $lt: new Date(Date.now() - SYNC_EVERY) } }, { 'lms.lastSync': null }] })
    .select('_id').sort({ 'lms.lastSync': 1 }).limit(limit).lean();
  let ok = 0; let failed = 0;
  for (const u of users) { try { await syncUser(u._id); ok += 1; } catch { failed += 1; } }
  return { lmsSynced: ok, lmsFailed: failed };
}
