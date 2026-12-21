/**
 * StudyPilot as an MCP server, so Claude, ChatGPT and other AI apps can use the student's planner,
 * notes and papers (like the Notion connector). Address: https://<site>/mcp  (Streamable HTTP, stateless).
 * Sign-in is OAuth (routes/oauth.js); a connection allowed "read only" sees no tools that change anything.
 *
 * search and fetch follow the shape ChatGPT expects for connectors (results: [{id, title, url}] and
 * {id, title, text, url, metadata}); the other tools are ordinary MCP tools.
 * The writing tools reuse Ask AI's tools (services/chatTools.js), so both behave the same.
 */
import { Router } from 'express';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { Card, Course, Deck, Material, Note, Paper, StudyLog, StudySession, Task, User } from '../models/index.js';
import { baseUrl, checkAccess } from '../services/oauth.js';
import { runTool } from '../services/chatTools.js';
import { toMarkdown } from '../services/backup.js';
import { eventsBetween } from '../services/eventMoves.js';

const VERSION = '1.0.0';
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/* ---------- small helpers ---------- */
const dayIn = (tz, d = new Date()) => {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch { return d.toISOString().slice(0, 10); }
};
const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekday = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
const words = (q) => String(q || '').toLowerCase().match(/[\p{L}\p{N}][\p{L}\p{N}+.#-]*/gu)?.filter((w) => w.length > 1).slice(0, 8) || [];
function scoreOf(ws, title, body) {
  const t = String(title || '').toLowerCase(); const b = String(body || '').toLowerCase();
  let s = 0;
  for (const w of ws) { if (t.includes(w)) s += 6; const n = b.split(w).length - 1; s += Math.min(n, 12); }
  return s;
}
const snippet = (text, ws, len = 320) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  const at = Math.max(0, ...ws.map((w) => t.toLowerCase().indexOf(w)).filter((i) => i >= 0).slice(0, 1));
  const from = Math.max(0, at - 80);
  return (from ? '…' : '') + t.slice(from, from + len) + (t.length > from + len ? '…' : '');
};
const json = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj, null, 1) }] });
const fail = (msg) => ({ content: [{ type: 'text', text: msg }], isError: true });
const noteText = (n) => [toMarkdown(n.content || []), n.markdown || ''].filter((x) => x.trim()).join('\n\n') || n.text || '';
const authorsOf = (p) => (p.authors || []).map((a) => [a.given, a.family].filter(Boolean).join(' ')).join(', ');

/* ---------- tools ---------- */
const READ = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };
const courseArg = { type: 'string', description: 'Course code or name, for example "CIS 641"' };
const dateArg = { type: 'string', description: 'Date as YYYY-MM-DD' };

const TOOLS = [
  { name: 'search', annotations: { title: 'Search StudyPilot', ...READ },
    description: 'Search the student\'s StudyPilot: notes, research papers (full text), assignments and exams, flashcard decks and course materials. Returns ids to read with fetch.',
    inputSchema: { type: 'object', properties: { query: { type: 'string', description: 'Words to search for' } }, required: ['query'] } },
  { name: 'fetch', annotations: { title: 'Open an item', ...READ },
    description: 'Read one item found by search or a list tool, by its id (for example "note:…", "paper:…", "task:…", "deck:…"). Notes come back as Markdown; papers with their full text.',
    inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'get_overview', annotations: { title: 'Today and this week', ...READ },
    description: 'A summary to start with: today\'s date in the student\'s time zone, their courses, overdue and upcoming deadlines, today\'s plan, study hours this week against goals, streak, and flashcards due.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'list_courses', annotations: { title: 'List courses', ...READ },
    description: 'The student\'s courses with weekly study goals, hours studied in the last 7 days and open tasks.',
    inputSchema: { type: 'object', properties: {} } },
  { name: 'get_deadlines', annotations: { title: 'Deadlines', ...READ },
    description: 'Assignments, exams, quizzes and projects: overdue ones and those due in the next days.',
    inputSchema: { type: 'object', properties: { days_ahead: { type: 'number', description: 'How many days ahead (default 14, max 120)' }, course: courseArg, include_done: { type: 'boolean' } } } },
  { name: 'get_schedule', annotations: { title: 'Schedule', ...READ },
    description: 'Planned study sessions, deadlines and events from the student\'s connected calendars (classes, work, meetings) between two dates. Use it before planning, to find free time.',
    inputSchema: { type: 'object', properties: { from: dateArg, to: { ...dateArg, description: 'Last date, YYYY-MM-DD (at most 31 days after from)' } } } },
  { name: 'list_notes', annotations: { title: 'List notes', ...READ },
    description: 'The student\'s note pages, newest first, optionally filtered by words in the title or text.',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, course: courseArg, limit: { type: 'number', description: 'Default 30, max 100' } } } },
  { name: 'list_papers', annotations: { title: 'List papers', ...READ },
    description: 'Research papers in the student\'s paper library (title, authors, year, venue, DOI, tags, read or not, notes).',
    inputSchema: { type: 'object', properties: { query: { type: 'string' }, unread_only: { type: 'boolean' } } } },
  { name: 'list_flashcard_decks', annotations: { title: 'Flashcard decks', ...READ },
    description: 'Flashcard decks with how many cards each has and how many are due for review now.',
    inputSchema: { type: 'object', properties: {} } },

  /* writing (needs the "make changes" permission) */
  { name: 'add_course', write: true, annotations: { title: 'Add a course', ...WRITE },
    description: 'Add a course (class) to the planner.',
    inputSchema: { type: 'object', properties: { code: { type: 'string', description: 'For example "CIS 641"' }, name: { type: 'string' }, weeklyGoalHours: { type: 'number', description: 'Default 5; 0 for no goal' } }, required: ['code'] } },
  { name: 'add_task', write: true, annotations: { title: 'Add a deadline', ...WRITE },
    description: 'Add an assignment, exam, quiz, project or reading with a due date to a course.',
    inputSchema: { type: 'object', properties: { course: courseArg, title: { type: 'string' }, type: { type: 'string', enum: ['Assignment', 'Exam', 'Quiz', 'Project', 'Reading', 'Other'] }, dueDate: dateArg, priority: { type: 'string', enum: ['high', 'med', 'low'] }, hoursNeeded: { type: 'number', description: 'Estimated hours of work (default 4)' } }, required: ['course', 'title', 'type', 'dueDate'] } },
  { name: 'update_task', write: true, annotations: { title: 'Change a deadline', ...WRITE },
    description: 'Change an assignment or exam by its title: due date, title, priority, hours needed, or mark it done / not done.',
    inputSchema: { type: 'object', properties: { task: { type: 'string', description: 'Its current title' }, title: { type: 'string' }, dueDate: dateArg, priority: { type: 'string', enum: ['high', 'med', 'low'] }, hoursNeeded: { type: 'number' }, done: { type: 'boolean' } }, required: ['task'] } },
  { name: 'add_study_session', write: true, annotations: { title: 'Plan a study session', ...WRITE },
    description: 'Put a study session in the student\'s Study Schedule. Check get_schedule first so it does not clash with classes or work.',
    inputSchema: { type: 'object', properties: { course: courseArg, date: dateArg, startTime: { type: 'string', description: '24-hour HH:MM (default 18:00)' }, hours: { type: 'number' }, note: { type: 'string', description: 'What to work on' } }, required: ['course', 'date', 'hours'] } },
  { name: 'create_note', write: true, annotations: { title: 'Create a note page', ...WRITE },
    description: 'Create a new page in the student\'s Notes from Markdown (# headings, - bullets, 1. lists, - [ ] to-dos, **bold**, tables, ```code```, > quotes).',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, markdown: { type: 'string' }, course: courseArg, icon: { type: 'string', description: 'One emoji' } }, required: ['title', 'markdown'] } },
  { name: 'append_to_note', write: true, annotations: { title: 'Add to a note', ...WRITE },
    description: 'Add Markdown to the end of an existing note, found by its title.',
    inputSchema: { type: 'object', properties: { title: { type: 'string', description: 'Title of the existing note' }, markdown: { type: 'string' } }, required: ['title', 'markdown'] } },
  { name: 'log_study_time', write: true, annotations: { title: 'Log study time', ...WRITE },
    description: 'Record study time already done (counts toward weekly goals and the streak).',
    inputSchema: { type: 'object', properties: { course: courseArg, hours: { type: 'number' }, date: dateArg }, required: ['course', 'hours'] } },
  { name: 'create_flashcards', write: true, annotations: { title: 'Make flashcards', ...WRITE },
    description: 'Add flashcards to a deck (made if no deck has this title). The student reviews them with spaced repetition in StudyPilot. One fact per card; short fronts.',
    inputSchema: { type: 'object', properties: { deck: { type: 'string', description: 'Deck title' }, course: courseArg, cards: { type: 'array', maxItems: 100, items: { type: 'object', properties: { front: { type: 'string' }, back: { type: 'string' } }, required: ['front', 'back'] } } }, required: ['deck', 'cards'] } },
];
const RENAMED = { create_note: 'add_note', append_to_note: 'add_to_note' };   // Ask AI's names

/* ---------- what each read tool does ---------- */
async function courseIdOf(userId, text) {
  if (!text) return null;
  const n = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const q = n(text);
  const list = await Course.find({ user: userId }).select('code name').lean();
  const c = list.find((x) => n(x.code) === q || n(x.name) === q) || list.find((x) => q.includes(n(x.code)) || n(x.name).includes(q));
  if (!c) throw new Error(`No course matches "${text}". Courses: ${list.map((x) => x.code).join(', ') || 'none'}`);
  return c._id;
}

function hoursByCourse(logs, sessions, from) {
  const m = new Map();
  for (const l of logs) if (l.date >= from) m.set(String(l.course || 'general'), (m.get(String(l.course || 'general')) || 0) + l.hours);
  for (const s of sessions) if (s.done && s.date >= from) m.set(String(s.course), (m.get(String(s.course)) || 0) + s.hours);
  return m;
}
function streakOf(logs, sessions, today) {
  const days = new Set([...logs.map((l) => l.date), ...sessions.filter((s) => s.done).map((s) => s.date)]);
  let d = days.has(today) ? today : addDays(today, -1); let n = 0;
  while (days.has(d)) { n += 1; d = addDays(d, -1); }
  return n;
}

const READERS = {
  async search(u, a, base) {
    const ws = words(a.query);
    if (!ws.length) return json({ results: [] });
    const [notes, papers, tasks, decks, mats, courses] = await Promise.all([
      Note.find({ user: u.id }).select('title text markdown updatedAt').lean(),
      Paper.find({ user: u.id }).select('title abstract text tags notes authors year').lean(),
      Task.find({ user: u.id }).select('title type dueDate done course').lean(),
      Deck.find({ user: u.id }).select('title').lean(),
      Material.find({ user: u.id }).select('name url course').lean(),
      Course.find({ user: u.id }).select('code').lean(),
    ]);
    const code = new Map(courses.map((c) => [String(c._id), c.code]));
    const hits = [
      ...notes.map((n) => ({ id: `note:${n._id}`, title: n.title || 'Untitled', s: scoreOf(ws, n.title, `${n.text || ''} ${n.markdown || ''}`), url: `${base}/notes/${n._id}`, text: n.text || n.markdown })),
      ...papers.map((p) => ({ id: `paper:${p._id}`, title: p.title, s: scoreOf(ws, p.title, `${authorsOf(p)} ${(p.tags || []).join(' ')} ${p.abstract || ''} ${p.notes || ''} ${String(p.text || '').slice(0, 200_000)}`) * 1.1, url: `${base}/papers/${p._id}`, text: p.abstract || p.text })),
      ...tasks.map((t) => ({ id: `task:${t._id}`, title: `${t.type}: ${t.title} (${code.get(String(t.course)) || ''}, due ${t.dueDate}${t.done ? ', done' : ''})`, s: scoreOf(ws, `${t.title} ${t.type} ${code.get(String(t.course))}`, ''), url: `${base}/tasks`, text: '' })),
      ...decks.map((d) => ({ id: `deck:${d._id}`, title: `Flashcards: ${d.title}`, s: scoreOf(ws, d.title, ''), url: `${base}/flashcards`, text: '' })),
      ...mats.map((m) => ({ id: `material:${m._id}`, title: `File: ${m.name}`, s: scoreOf(ws, m.name, '') * 0.8, url: `${base}/materials`, text: '' })),
    ].filter((x) => x.s > 0).sort((x, y) => y.s - x.s).slice(0, 15);
    return json({ results: hits.map((x) => ({ id: x.id, title: x.title, url: x.url, ...(x.text ? { snippet: snippet(x.text, ws) } : {}) })) });
  },

  async fetch(u, a, base) {
    const [kind, id] = String(a.id || '').split(':');
    if (!/^[a-f0-9]{24}$/.test(id || '')) return fail('Unknown id. Use an id from search or a list tool, like "note:…".');
    if (kind === 'note') {
      const n = await Note.findOne({ _id: id, user: u.id }).lean();
      if (!n) return fail('Note not found');
      return json({ id: a.id, title: n.title || 'Untitled', text: noteText(n).slice(0, 120_000), url: `${base}/notes/${id}`, metadata: { updated: n.updatedAt, icon: n.icon || '' } });
    }
    if (kind === 'paper') {
      const p = await Paper.findOne({ _id: id, user: u.id }).lean();
      if (!p) return fail('Paper not found');
      const head = [`Authors: ${authorsOf(p) || 'unknown'}`, p.year && `Year: ${p.year}`, p.venue && `Venue: ${p.venue}`, p.doi && `DOI: ${p.doi}`, p.arxiv && `arXiv: ${p.arxiv}`, p.tags?.length && `Tags: ${p.tags.join(', ')}`,
        p.notes && `Student's notes: ${p.notes}`, p.abstract && `\nAbstract:\n${p.abstract}`].filter(Boolean).join('\n');
      const body = p.text ? `\n\nFull text (pages marked [Page N]):\n${p.text.slice(0, 150_000)}` : '\n\n(Only the abstract is saved: no PDF was added.)';
      return json({ id: a.id, title: p.title, text: head + body, url: `${base}/papers/${id}`, metadata: { year: p.year, pages: p.pageCount, read: p.read } });
    }
    if (kind === 'task') {
      const t = await Task.findOne({ _id: id, user: u.id }).populate('course', 'code name').lean();
      if (!t) return fail('Task not found');
      return json({ id: a.id, title: t.title, text: `${t.type} for ${t.course?.code} ${t.course?.name}\nDue: ${t.dueDate} (${weekday(t.dueDate)})\nPriority: ${t.priority}\nHours needed: ${t.hoursNeeded}\nDone: ${t.done ? 'yes' : 'no'}${t.extSource ? `\nImported from ${t.extSource}` : ''}`, url: `${base}/tasks`, metadata: {} });
    }
    if (kind === 'deck') {
      const d = await Deck.findOne({ _id: id, user: u.id }).lean();
      if (!d) return fail('Deck not found');
      const cards = await Card.find({ deck: id, user: u.id }).select('front back due').limit(500).lean();
      return json({ id: a.id, title: d.title, text: cards.map((c, i) => `${i + 1}. Q: ${c.front}\n   A: ${c.back}`).join('\n'), url: `${base}/flashcards`, metadata: { cards: cards.length, due: cards.filter((c) => c.due <= new Date()).length } });
    }
    if (kind === 'material') {
      const m = await Material.findOne({ _id: id, user: u.id }).populate('course', 'code').lean();
      if (!m) return fail('File not found');
      return json({ id: a.id, title: m.name, text: `${m.kind === 'link' ? `Link: ${m.url}` : `A ${m.mimeType || 'file'} of ${Math.round((m.size || 0) / 1024)} KB`} in ${m.course?.code || 'a course'}. Its contents can be opened in StudyPilot.`, url: `${base}/materials`, metadata: {} });
    }
    return fail('Unknown id kind. Ids look like note:…, paper:…, task:…, deck:… or material:…');
  },

  async get_overview(u, a, base) {
    const today = u.today;
    const [courses, tasks, sessions, logs, due] = await Promise.all([
      Course.find({ user: u.id }).lean(), Task.find({ user: u.id, done: false }).sort({ dueDate: 1 }).lean(),
      StudySession.find({ user: u.id, date: { $gte: addDays(today, -60) } }).lean(), StudyLog.find({ user: u.id, date: { $gte: addDays(today, -60) } }).lean(),
      Card.countDocuments({ user: u.id, due: { $lte: new Date() } }),
    ]);
    const code = new Map(courses.map((c) => [String(c._id), c.code]));
    const week = hoursByCourse(logs, sessions, addDays(today, -6));
    const events = await eventsBetween(u.id, today, today, 50);
    return json({
      today: `${today} (${weekday(today)})`, timezone: u.tz,
      overdue: tasks.filter((t) => t.dueDate < today).map((t) => `${t.type}: ${t.title} (${code.get(String(t.course))}, was due ${t.dueDate})`),
      due_next_14_days: tasks.filter((t) => t.dueDate >= today && t.dueDate <= addDays(today, 14)).map((t) => `${t.dueDate} ${weekday(t.dueDate).slice(0, 3)}: ${t.type} "${t.title}" (${code.get(String(t.course))}, ${t.hoursNeeded} h, ${t.priority} priority)`),
      today_plan: [
        ...sessions.filter((s) => s.date === today).map((s) => `${s.startTime} study ${code.get(String(s.course))} ${s.hours} h${s.note ? ` – ${s.note}` : ''}${s.done ? ' (done)' : ''}`),
        ...events.map((e) => `${e.start || 'all day'}${e.end ? `–${e.end}` : ''} ${e.title}${e.location ? ` @ ${e.location}` : ''}`),
      ].sort(),
      last_7_days: courses.map((c) => `${c.code}: ${Math.round((week.get(String(c._id)) || 0) * 10) / 10} h of ${c.weeklyGoalHours || 'no'} h goal`).concat(week.get('general') ? [`General study: ${Math.round(week.get('general') * 10) / 10} h`] : []),
      streak_days: streakOf(logs, sessions, today),
      flashcards_due: due,
      open_in_app: base,
    });
  },

  async list_courses(u) {
    const today = u.today;
    const [courses, tasks, sessions, logs] = await Promise.all([Course.find({ user: u.id }).lean(), Task.find({ user: u.id, done: false }).lean(),
      StudySession.find({ user: u.id, date: { $gte: addDays(today, -6) } }).lean(), StudyLog.find({ user: u.id, date: { $gte: addDays(today, -6) } }).lean()]);
    const week = hoursByCourse(logs, sessions, addDays(today, -6));
    return json({ courses: courses.map((c) => ({ code: c.code, name: c.name, weekly_goal_hours: c.weeklyGoalHours || null, hours_last_7_days: Math.round((week.get(String(c._id)) || 0) * 10) / 10, open_tasks: tasks.filter((t) => String(t.course) === String(c._id)).length })) });
  },

  async get_deadlines(u, a) {
    const ahead = Math.min(120, Math.max(1, Number(a.days_ahead) || 14));
    const q = { user: u.id, dueDate: { $lte: addDays(u.today, ahead) } };
    if (!a.include_done) q.done = false;
    if (a.course) q.course = await courseIdOf(u.id, a.course);
    const tasks = await Task.find(q).populate('course', 'code').sort({ dueDate: 1 }).limit(200).lean();
    const view = (t) => ({ id: `task:${t._id}`, title: t.title, type: t.type, course: t.course?.code, due: t.dueDate, weekday: weekday(t.dueDate), priority: t.priority, hours_needed: t.hoursNeeded, done: t.done });
    return json({ today: u.today, overdue: tasks.filter((t) => !t.done && t.dueDate < u.today).map(view), upcoming: tasks.filter((t) => t.dueDate >= u.today).map(view) });
  },

  async get_schedule(u, a) {
    const from = ISO.test(a.from || '') ? a.from : u.today;
    let to = ISO.test(a.to || '') ? a.to : addDays(from, 6);
    if (to < from) to = from;
    if (to > addDays(from, 31)) to = addDays(from, 31);
    const [sessions, tasks, events] = await Promise.all([
      StudySession.find({ user: u.id, date: { $gte: from, $lte: to } }).populate('course', 'code').lean(),
      Task.find({ user: u.id, done: false, dueDate: { $gte: from, $lte: to } }).populate('course', 'code').lean(),
      eventsBetween(u.id, from, to, 500),
    ]);
    const days = [];
    for (let d = from; d <= to; d = addDays(d, 1)) {
      days.push({
        date: d, weekday: weekday(d),
        items: [
          ...events.filter((e) => e.date === d).map((e) => ({ time: e.start ? `${e.start}${e.end ? `–${e.end}` : ''}` : 'all day', kind: 'calendar event', title: e.title, ...(e.location ? { where: e.location } : {}) })),
          ...sessions.filter((s) => s.date === d).map((s) => ({ time: s.startTime, kind: 'study session', title: `${s.course?.code} ${s.hours} h${s.note ? ` – ${s.note}` : ''}`, done: s.done })),
          ...tasks.filter((t) => t.dueDate === d).map((t) => ({ time: 'due', kind: 'deadline', title: `${t.type}: ${t.title} (${t.course?.code})` })),
        ].sort((x, y) => String(x.time).localeCompare(String(y.time))),
      });
    }
    return json({ from, to, timezone: u.tz, days });
  },

  async list_notes(u, a, base) {
    const q = { user: u.id };
    if (a.course) q.course = await courseIdOf(u.id, a.course);
    const list = await Note.find(q).select('title icon text markdown updatedAt course').sort({ updatedAt: -1 }).limit(1000).lean();
    const ws = words(a.query);
    const hits = ws.length ? list.map((n) => ({ n, s: scoreOf(ws, n.title, `${n.text || ''} ${n.markdown || ''}`) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).map((x) => x.n) : list;
    return json({ notes: hits.slice(0, Math.min(100, Number(a.limit) || 30)).map((n) => ({ id: `note:${n._id}`, title: `${n.icon ? `${n.icon} ` : ''}${n.title || 'Untitled'}`, updated: n.updatedAt, url: `${base}/notes/${n._id}`, preview: String(n.text || n.markdown || '').replace(/\s+/g, ' ').slice(0, 160) })) });
  },

  async list_papers(u, a, base) {
    const list = await Paper.find({ user: u.id }).select('title authors year venue doi tags read notes abstract pdf').sort({ createdAt: -1 }).lean();
    const ws = words(a.query);
    let out = ws.length ? list.map((p) => ({ p, s: scoreOf(ws, p.title, `${authorsOf(p)} ${(p.tags || []).join(' ')} ${p.abstract || ''}`) })).filter((x) => x.s > 0).sort((x, y) => y.s - x.s).map((x) => x.p) : list;
    if (a.unread_only) out = out.filter((p) => !p.read);
    return json({ papers: out.slice(0, 100).map((p) => ({ id: `paper:${p._id}`, title: p.title, authors: authorsOf(p), year: p.year, venue: p.venue || undefined, doi: p.doi || undefined, tags: p.tags, read: p.read, has_full_text: Boolean(p.pdf), url: `${base}/papers/${p._id}` })) });
  },

  async list_flashcard_decks(u) {
    const [decks, cards] = await Promise.all([Deck.find({ user: u.id }).populate('course', 'code').lean(), Card.find({ user: u.id }).select('deck due').lean()]);
    const now = new Date();
    return json({ decks: decks.map((d) => { const mine = cards.filter((c) => String(c.deck) === String(d._id)); return { id: `deck:${d._id}`, title: d.title, course: d.course?.code, cards: mine.length, due_now: mine.filter((c) => c.due <= now).length }; }) });
  },

  async create_flashcards(u, a, base) {
    const title = String(a.deck || '').trim().slice(0, 120);
    if (!title) return fail('Give the deck a title');
    const cards = (Array.isArray(a.cards) ? a.cards : []).map((c) => ({ front: String(c?.front || '').trim().slice(0, 1000), back: String(c?.back || '').trim().slice(0, 3000) })).filter((c) => c.front && c.back).slice(0, 100);
    if (!cards.length) return fail('No cards: each needs a front and a back');
    const course = a.course ? await courseIdOf(u.id, a.course) : null;
    let deck = await Deck.findOne({ user: u.id, title });
    const made = !deck;
    if (!deck) deck = await Deck.create({ user: u.id, title, course, source: 'Made in an AI app' });
    const t = Date.now();
    await Card.insertMany(cards.map((c, i) => ({ ...c, user: u.id, deck: deck._id, due: new Date(t + i), createdAt: new Date(t + i) })));
    return json({ ok: true, deck: title, new_deck: made, cards_added: cards.length, open: `${base}/flashcards` });
  },
};

/* ---------- one MCP server per request (stateless) ---------- */
function buildServer(u, base) {
  const canWrite = u.scope.split(' ').includes('write');
  const server = new Server({ name: 'studypilot', title: 'StudyPilot', version: VERSION }, {
    capabilities: { tools: {} },
    instructions: `StudyPilot is the student's study planner: courses, deadlines, a study schedule with their connected calendars, notes, a research-paper library, and flashcards. Today is ${u.today} (${weekday(u.today)}) in ${u.tz}. Start with get_overview when the question is about their plans. Use search then fetch to read notes and papers. When you quote a paper, cite the page ([Page N] marks in its text).${canWrite ? ' Before adding sessions, check get_schedule for clashes. Tell the student what you added or changed.' : ' This connection is read-only.'}`,
  });
  const visible = TOOLS.filter((t) => canWrite || !t.write);
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: visible.map(({ write, ...t }) => t) }));   // eslint-disable-line no-unused-vars
  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const name = req.params.name;
    const args = req.params.arguments || {};
    const tool = TOOLS.find((t) => t.name === name);
    if (!tool) return fail(`Unknown tool ${name}`);
    if (tool.write && !canWrite) return fail('This connection is read-only. The student can allow changes by connecting StudyPilot again.');
    try {
      if (READERS[name]) return await READERS[name](u, args, base);
      const r = await runTool(u.id, RENAMED[name] || name, args, u.today);
      if (r.result?.ok === false) return fail(r.result.error);
      return json({ ...r.result, ...(r.action?.page ? { open: `${base}${r.action.page}` } : {}) });
    } catch (err) {
      if (err?.name === 'ValidationError') return fail(Object.values(err.errors)[0]?.message || 'Invalid data');
      if (err?.message?.startsWith('No course matches')) return fail(err.message);
      console.error('MCP tool failed:', name, err);
      return fail('Something went wrong in StudyPilot. Try again.');
    }
  });
  return server;
}

/* ---------- the /mcp endpoint ---------- */
const router = Router();
const calls = new Map();   // per account: at most 120 requests a minute

router.all('/', async (req, res) => {
  const base = baseUrl(req);
  const bearer = (req.get('authorization') || '').match(/^Bearer\s+(.+)$/i)?.[1];
  const access = bearer ? await checkAccess(bearer) : null;
  if (!access) {
    res.set('WWW-Authenticate', `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/mcp"${bearer ? ', error="invalid_token"' : ''}`);
    return res.status(401).json({ error: 'invalid_token', error_description: 'Connect StudyPilot again' });
  }
  if (req.method !== 'POST') return res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Use POST' }, id: null });
  const now = Date.now();
  const list = (calls.get(access.userId) || []).filter((t) => now - t < 60_000);
  list.push(now); calls.set(access.userId, list);
  if (list.length > 120) return res.status(429).json({ jsonrpc: '2.0', error: { code: -32000, message: 'Too many requests. Wait a minute.' }, id: null });

  const user = await User.findById(access.userId).select('reminders.timezone').lean();
  const tz = user?.reminders?.timezone || 'America/Detroit';
  const u = { id: access.userId, scope: access.scope || 'read', tz, today: dayIn(tz) };
  const server = buildServer(u, base);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on('close', () => { transport.close().catch(() => {}); server.close().catch(() => {}); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP request failed:', err);
    if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Internal error' }, id: null });
  }
});

export default router;
