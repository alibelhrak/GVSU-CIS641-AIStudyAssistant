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
import { CalendarEvent, CalendarLink, Course, Task, User } from '../models/index.js';

const MAX_BYTES = 10 * 1024 * 1024;   // a personal calendar with years of events can be a few MB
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
  let h = ''; let path = '';
  try { ({ hostname: h, pathname: path } = new URL(url)); } catch { /* not a link */ }
  if (/(^|\.)google\.com$/i.test(h)) return 'Google Calendar';
  if (/outlook\.(office365|office|live)\.com$|hotmail|(^|\.)office\.com$/i.test(h)) return 'Outlook';
  if (/icloud\.com$/i.test(h)) return 'Apple Calendar';
  if (/instructure\.com$|canvas/i.test(h) || /\/feeds\/calendars\//.test(path)) return 'Canvas';
  if (/moodle/i.test(h) || /\/calendar\/export_execute\.php/.test(path)) return 'Moodle';
  if (/d2l|brightspace/i.test(h)) return 'Brightspace';
  if (/blackboard|mybb|bb\./i.test(h) || /\/webapps\/calendar|\/learn\/api\/public\/v1\/calendars|calendarFeed/i.test(path)) return 'Blackboard';
  return 'Calendar';
}
/** School systems: their feeds are deadlines. Personal calendars mostly hold events (classes, meetings). */
export const isSchool = (service) => ['Blackboard', 'Canvas', 'Moodle', 'Brightspace'].includes(service);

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
    if (res.status === 401 || res.status === 403 || res.status === 404) throw new Error('The calendar refused the link (it may have been reset). Copy a new link from your calendar’s settings.');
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
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That link isn’t a calendar. Copy the calendar’s private link (it usually ends in .ics).');
    return text;
  }
  throw new Error('The link redirects too many times.');
}

/* ---------- Reading iCalendar ---------- */
const unescape = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

/** The events of an .ics file: [{ uid, summary, description, categories, location, start, end, tzid, endTzid, allDay, rrule, exdates, recurrenceId }] */
export function parseIcs(text) {
  const lines = String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');
  const events = [];
  let ev = null;
  for (const line of lines) {
    if (/^BEGIN:VEVENT/i.test(line)) { ev = { exdates: [] }; continue; }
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
      case 'RRULE': ev.rrule = value.trim(); break;
      case 'EXDATE': ev.exdates.push(...value.split(',').map((x) => ({ value: x.trim(), tzid: p.TZID || '' }))); break;
      case 'RECURRENCE-ID': ev.recurrenceId = { value: value.trim(), tzid: p.TZID || '' }; break;
      case 'STATUS': ev.status = value.trim().toUpperCase(); break;
      case 'TRANSP': ev.transparent = value.trim().toUpperCase() === 'TRANSPARENT'; break;
      case 'DTSTART': ev.start = value.trim(); ev.allDay = p.VALUE === 'DATE' || /^\d{8}$/.test(value.trim()); ev.tzid = p.TZID || ''; break;
      case 'DTEND': ev.end = value.trim(); ev.endTzid = p.TZID || ''; break;
      case 'DUE': ev.due = value.trim(); ev.tzid ||= p.TZID || ''; break;
      default: break;
    }
  }
  return events;
}

// Outlook writes Windows time zone names
const WINDOWS_TZ = {
  'Eastern Standard Time': 'America/New_York', 'Central Standard Time': 'America/Chicago', 'Mountain Standard Time': 'America/Denver',
  'US Mountain Standard Time': 'America/Phoenix', 'Pacific Standard Time': 'America/Los_Angeles', 'Alaskan Standard Time': 'America/Anchorage',
  'Hawaiian Standard Time': 'Pacific/Honolulu', 'Atlantic Standard Time': 'America/Halifax', 'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik', 'W. Europe Standard Time': 'Europe/Berlin', 'Romance Standard Time': 'Europe/Paris',
  'Central Europe Standard Time': 'Europe/Budapest', 'E. Europe Standard Time': 'Europe/Bucharest', 'Morocco Standard Time': 'Africa/Casablanca',
  'Egypt Standard Time': 'Africa/Cairo', 'Arabian Standard Time': 'Asia/Dubai', 'Arab Standard Time': 'Asia/Riyadh', 'India Standard Time': 'Asia/Kolkata',
  'China Standard Time': 'Asia/Shanghai', 'Tokyo Standard Time': 'Asia/Tokyo', 'AUS Eastern Standard Time': 'Australia/Sydney', UTC: 'UTC',
};
const zoneOf = (tzid) => {
  const z = String(tzid || '').replace(/^\/+/, '');
  if (!z) return '';
  if (WINDOWS_TZ[z]) return WINDOWS_TZ[z];
  try { new Intl.DateTimeFormat('en-US', { timeZone: z }); return z; } catch { return ''; }
};

/** iCalendar time -> the instant it means (null for an all-day date) */
function instant(value, tzid) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || ''));
  if (!m || !m[4]) return null;
  const [, y, mo, d, hh, mi, , z] = m;
  const guess = Date.UTC(+y, mo - 1, +d, +hh, +mi);
  if (z) return new Date(guess);
  const zone = zoneOf(tzid);
  if (!zone) return { floating: true, y, mo, d, hh, mi };
  const off = offsetMinutes(new Date(guess), zone);
  const first = guess - off * 60000;
  // around a daylight-saving change, check the offset again at the found instant
  return new Date(guess - offsetMinutes(new Date(first), zone) * 60000);
}

/** iCalendar time -> { date: "YYYY-MM-DD", time: "HH:MM" } in the student's time zone ('' time = all day) */
export function localTime(value, tzid, zone) {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(value || ''));
  if (!m) return null;
  const [, y, mo, d, hh, mi] = m;
  if (!hh) return { date: `${y}-${mo}-${d}`, time: '' };
  const at = instant(value, tzid);
  if (at?.floating) return { date: `${y}-${mo}-${d}`, time: `${hh}:${mi}` };   // floating time: already local
  return wall(at, zone);
}
function wall(at, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${parts.year}-${parts.month}-${parts.day}`, time: `${parts.hour}:${parts.minute}` };
}
function offsetMinutes(date, zone) {
  try {
    const s = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(date).find((x) => x.type === 'timeZoneName')?.value || 'GMT';
    const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(s);
    return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
  } catch { return 0; }
}

/* ---------- Repeating events (classes every Monday and Wednesday…) ---------- */
const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const ymd = (d) => d.toISOString().slice(0, 10);
const addDaysUtc = (d, n) => new Date(d.getTime() + n * 86400000);

/**
 * The dates (in the event's own calendar, "YYYY-MM-DD") a repeating event happens on, between from and to.
 * Supports FREQ=DAILY / WEEKLY (with BYDAY) / MONTHLY (same day) / YEARLY, INTERVAL, COUNT, UNTIL.
 */
export function occurrences(startDate, rrule, from, to, exdates = new Set()) {
  const r = Object.fromEntries(String(rrule).split(';').map((x) => x.split('=')).map(([k, v]) => [k.toUpperCase(), v]));
  const freq = r.FREQ; const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = Number(r.COUNT) || Infinity;
  const until = r.UNTIL ? `${r.UNTIL.slice(0, 4)}-${r.UNTIL.slice(4, 6)}-${r.UNTIL.slice(6, 8)}` : '9999-12-31';
  const byday = (r.BYDAY || '').split(',').map((x) => x.replace(/^[+-]?\d+/, '')).filter((x) => DAY_CODES.includes(x)).map((x) => DAY_CODES.indexOf(x));
  const start = new Date(`${startDate}T00:00:00Z`);
  const out = [];
  let n = 0;
  const take = (d) => {
    const s = ymd(d);
    if (s < startDate || s > until) return s <= until;
    n += 1;
    if (n > count) return false;
    if (s >= from && s <= to && !exdates.has(s)) out.push(s);
    return true;
  };
  if (freq === 'DAILY') {
    for (let d = start, k = 0; k < 2000 && ymd(d) <= to; d = addDaysUtc(d, interval), k += 1) if (!take(d)) break;
  } else if (freq === 'WEEKLY') {
    const days = byday.length ? byday : [start.getUTCDay()];
    const week0 = addDaysUtc(start, -start.getUTCDay());   // Sunday of the first week
    outer: for (let w = 0; w < 600; w += interval) {
      for (const dow of [...days].sort()) {
        const d = addDaysUtc(week0, w * 7 + dow);
        if (ymd(d) > to) break outer;
        if (!take(d)) break outer;
      }
    }
  } else if (freq === 'MONTHLY' || freq === 'YEARLY') {
    for (let k = 0; k < 600; k += interval) {
      const d = new Date(start);
      if (freq === 'MONTHLY') d.setUTCMonth(start.getUTCMonth() + k); else d.setUTCFullYear(start.getUTCFullYear() + k);
      if (d.getUTCDate() !== start.getUTCDate()) continue;   // no Feb 30
      if (ymd(d) > to) break;
      if (!take(d)) break;
    }
  } else {
    take(start);
  }
  return out;
}

/** Every event between from and to, in the student's time zone: [{ uid, title, date, start, end, location, ev }] */
export function expandEvents(events, from, to, zone) {
  const out = [];
  const moved = new Map();   // uid -> dates replaced by a changed single occurrence
  for (const ev of events) {
    if (ev.recurrenceId) {
      const at = localTime(ev.recurrenceId.value, ev.recurrenceId.tzid || ev.tzid, zone);
      if (at) { if (!moved.has(ev.uid)) moved.set(ev.uid, new Set()); moved.get(ev.uid).add(at.date); }
    }
  }
  for (const ev of events) {
    if (ev.status === 'CANCELLED' || !ev.start) continue;
    const s = localTime(ev.start, ev.tzid, zone);
    if (!s) continue;
    // Length of the event, to place the end on each occurrence
    let minutes = 0;
    const a = instant(ev.start, ev.tzid); const b = ev.end ? instant(ev.end, ev.endTzid || ev.tzid) : null;
    if (a instanceof Date && b instanceof Date) minutes = Math.max(0, Math.round((b - a) / 60000));
    const endOf = (date, time) => {
      if (!time || !minutes) return '';
      const [h, m] = time.split(':').map(Number);
      const t = h * 60 + m + minutes;
      return t >= 24 * 60 ? '23:59' : `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
    };
    const base = { uid: String(ev.uid || ev.summary).slice(0, 280), title: String(ev.summary || '(No title)').slice(0, 200), location: String(ev.location || '').slice(0, 200), ev };
    if (ev.rrule && !ev.recurrenceId) {
      const skip = new Set([...ev.exdates.map((x) => localTime(x.value, x.tzid || ev.tzid, zone)?.date).filter(Boolean), ...(moved.get(ev.uid) || [])]);
      // Repeat in the event's own wall time (so a 10:00 class stays at 10:00 after a time change)
      const startDay = /^\d{8}/.exec(ev.start)[0].replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
      for (const day of occurrences(startDay, ev.rrule, addDay(from, -1), to, skip)) {
        const wallStart = ev.allDay ? '' : localTime(`${day.replace(/-/g, '')}T${ev.start.slice(9, 15)}${ev.start.endsWith('Z') ? 'Z' : ''}`, ev.tzid, zone);
        const date = wallStart ? wallStart.date : day;
        if (date < from || date > to) continue;
        out.push({ ...base, uid: `${base.uid}@${day}`, date, start: wallStart?.time || '', end: endOf(date, wallStart?.time) });
      }
    } else if (s.date >= from && s.date <= to) {
      out.push({ ...base, uid: ev.recurrenceId ? `${base.uid}@${s.date}` : base.uid, date: s.date, start: s.time, end: endOf(s.date, s.time) });
    }
  }
  return out.sort((x, y) => (x.date + x.start).localeCompare(y.date + y.start));
}
const addDay = (d, n) => ymd(addDaysUtc(new Date(`${d}T00:00:00Z`), n));

/* ---------- Turning events into courses and tasks ---------- */
const CODE = /(?:^|[^A-Za-z])([A-Z]{2,5})[\s_.-]?(\d{3,4}[A-Z]?)(?![\d])/;
const codeKey = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** "CIS 641" and a name, from the event's text, or null */
export function courseOf(ev) {
  for (const field of [ev.categories, ev.summary, ev.location, ev.description]) {
    const text = String(field || '');
    const m = CODE.exec(text);
    if (!m || ['PM', 'AM', 'ID', 'UTC', 'GMT', 'EST', 'EDT', 'CST', 'PST', 'MST', 'ZOOM', 'ROOM', 'RM'].includes(m[1])) continue;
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

const DUE_WORDS = /\b(due|deadline|assignment|homework|hw|exam|midterm|final|quiz|test|project|paper|essay|lab|report|discussion|journal|presentation|submission|submit|reading|problem set|ps\d)\b/i;
/**
 * A deadline, not a class meeting or office hours. From a school system (Blackboard…) almost every
 * one-off item is a deadline; from a personal calendar only items that say so ("Quiz", "HW 3 due")
 * and name a course code are.
 */
export function isDeadline(ev, school) {
  if (ev.status === 'CANCELLED' || !ev.summary || !(ev.start || ev.due)) return false;
  if (ev.rrule || ev.recurrenceId) return false;
  if (/\b(office hours?|lecture|class meeting|course schedule|recitation|seminar)\b/i.test(ev.summary)) return false;
  if (!school) return DUE_WORDS.test(ev.summary) && Boolean(courseOf(ev));
  if (ev.due || ev.allDay || !ev.end || ev.end === ev.start) return true;
  return DUE_WORDS.test(ev.summary);
}

/** Cleans the title: drops the course part in brackets */
export const cleanTitleForTest = (...a) => cleanTitle(...a);
function cleanTitle(summary, course) {
  let t = String(summary).replace(/\s*\[[^\]]*\]\s*/g, ' ').replace(/\s*\((?:[A-Z]{2,5}[\s-]?\d{3}[^)]*)\)\s*/g, ' ');
  if (course) {
    const code = course.code.replace(' ', '[\\s_.-]?');
    t = t.replace(new RegExp(`^${code}[^-–:]*[-–:]\\s*`, 'i'), '')       // "CIS 641 01 - Homework 5"
      .replace(new RegExp(`^${code}(?:\\.\\d+)?\\s+`, 'i'), '')          // "MATH 201 homework 8 due"
      .replace(new RegExp(`\\s*[-–(]?\\s*${code}\\)?\\s*$`, 'i'), ''); // "Homework 8 - MATH 201"
  }
  t = t.replace(/^(due|deadline)\s*[:-]\s*/i, '').replace(/^./, (c) => c.toUpperCase()).replace(/\s+(is )?due\s*$/i, '').replace(/\s+/g, ' ').trim();
  return t.slice(0, 200) || 'Untitled deadline';
}

/**
 * Reads one connected calendar and updates the student's planner.
 * cal: a CalendarLink (or a plain object with link, service, deadlines, events, ignored for a first try).
 * Returns { added, updated, courses, items, events }.
 */
export async function syncCalendar(cal, { save = true } = {}) {
  const userId = cal.user;
  const user = await User.findById(userId).select('reminders').lean();
  const url = cal.plainLink || unseal(cal.link);
  const zone = user?.reminders?.timezone || 'America/Detroit';
  const school = isSchool(cal.service || serviceOf(url));
  try {
    const events = parseIcs(await fetchFeed(url));
    const today = new Date().toLocaleDateString('en-CA', { timeZone: zone });
    let added = 0; let updated = 0; let newCourses = 0; const seen = new Set(); const asDeadline = new Set();

    if (cal.deadlines) {
      const ignored = new Set(cal.ignored || []);
      const from = addDay(today, -14); const until = addDay(today, 400);
      const courses = await Course.find({ user: userId }).lean();
      const byCode = new Map(courses.map((c) => [codeKey(c.code), c]));
      const existing = new Map((await Task.find({ user: userId, extUid: { $exists: true, $ne: '' } }).lean()).map((t) => [t.extUid, t]));
      for (const ev of events) {
        if (!isDeadline(ev, school)) continue;
        const at = localTime(ev.due || ev.start, ev.tzid, zone);
        if (!at || at.date < from || at.date > until) continue;
        const uid = String(ev.uid || `${ev.summary}|${ev.start}`).slice(0, 300);
        asDeadline.add(uid);
        if (seen.has(uid) || ignored.has(uid)) continue;
        seen.add(uid);
        const found = courseOf(ev) || { code: cal.service || 'Calendar', name: 'Imported deadlines' };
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
        let prev = existing.get(uid);
        if (!prev) {
          // The student may have typed this one in by hand: same course, same title (or same kind and date)
          const norm = (x) => String(x).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
          const twin = await Task.findOne({ user: userId, course: course._id, extUid: { $in: [null, ''] }, $or: [{ title: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }, { type, dueDate: at.date }] }).lean();
          if (twin && (norm(twin.title) === norm(title) || twin.dueDate === at.date)) {
            await Task.updateOne({ _id: twin._id }, { $set: { extDue: at.date, extUid: uid, extSource: cal.service || serviceOf(url), extTitle: title, ...(cal._id ? { extCal: cal._id } : {}) } });
            prev = { ...twin, extDue: at.date, extTitle: twin.title === title ? title : twin.title, title: twin.title };
            existing.set(uid, prev);
          }
        }
        if (!prev) {
          await Task.create({
            user: userId, course: course._id, title, type, dueDate: at.date, extDue: at.date,
            priority: type === 'Exam' ? 'high' : 'med', hoursNeeded: type === 'Exam' ? 6 : type === 'Project' ? 5 : type === 'Quiz' ? 2 : 3,
            extUid: uid, extSource: cal.service || serviceOf(url), extTitle: title, ...(cal._id ? { extCal: cal._id } : {}),
          });
          added += 1;
        } else {
          // Moved or renamed at the source. Keep the student's own changes (title, hours, priority, and a date they moved).
          const srcMoved = prev.extDue ? prev.extDue !== at.date : prev.dueDate !== at.date;
          if (!prev.done && (srcMoved || prev.extTitle !== title)) {
            await Task.updateOne({ _id: prev._id }, { $set: { ...(srcMoved ? { dueDate: at.date } : {}), extDue: at.date, ...(prev.title === prev.extTitle ? { title } : {}), extTitle: title } });
            updated += 1;
          } else if (prev.extDue !== at.date) await Task.updateOne({ _id: prev._id }, { $set: { extDue: at.date } });
        }
      }
    }

    // Events (classes, meetings, work) for Study Schedule: from a week ago to 10 weeks ahead
    let eventCount = 0;
    if (cal.events && cal._id) {
      const list = expandEvents(events.filter((ev) => !asDeadline.has(String(ev.uid || '').slice(0, 300)) && !ev.transparent), addDay(today, -7), addDay(today, 70), zone).slice(0, 3000);
      await CalendarEvent.deleteMany({ cal: cal._id });
      if (list.length) {
        await CalendarEvent.insertMany(list.map((e) => ({ user: userId, cal: cal._id, uid: e.uid, title: e.title, date: e.date, start: e.start, end: e.end, location: e.location })));
      }
      eventCount = list.length;
    } else if (cal._id) {
      await CalendarEvent.deleteMany({ cal: cal._id });
    }
    if (save && cal._id) await CalendarLink.updateOne({ _id: cal._id }, { $set: { lastSync: new Date(), lastError: '', items: seen.size, eventCount } });
    return { added, updated, courses: newCourses, items: seen.size, events: eventCount };
  } catch (err) {
    if (save && cal._id) await CalendarLink.updateOne({ _id: cal._id }, { $set: { lastSync: new Date(), lastError: String(err.message).slice(0, 200) } });
    throw err;
  }
}

/** The old single Blackboard connection (user.lms) becomes a CalendarLink */
export async function migrateOld(userId) {
  const u = await User.findById(userId).select('lms').lean();
  if (!u?.lms?.link) return;
  if (!(await CalendarLink.exists({ user: userId }))) {
    await CalendarLink.create({ user: userId, link: u.lms.link, service: u.lms.service || 'Blackboard', deadlines: true, events: false,
      lastSync: u.lms.lastSync, items: u.lms.items || 0, ignored: u.lms.ignored });
  }
  await User.updateOne({ _id: userId }, { $set: { 'lms.link': '' } });
}

/** For the scheduler: re-reads the calendars that are due, a few at a time */
export async function syncDue(limit = 15) {
  const old = await User.find({ 'lms.link': { $exists: true, $ne: '' } }).select('_id').limit(50).lean();
  for (const u of old) await migrateOld(u._id).catch(() => {});
  const cals = await CalendarLink.find({ $or: [{ lastSync: { $lt: new Date(Date.now() - SYNC_EVERY) } }, { lastSync: null }] }).sort({ lastSync: 1 }).limit(limit);
  let ok = 0; let failed = 0;
  for (const cal of cals) { try { await syncCalendar(cal); ok += 1; } catch { failed += 1; } }
  return { calendarsSynced: ok, calendarsFailed: failed };
}
