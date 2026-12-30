/**
 * "Ask AI": a chat with a large language model that knows the student's own data.
 *
 * The browser sends the conversation; the server adds a system message with the
 * student's courses, deadlines, hours studied and study gaps, calls any
 * OpenAI-compatible /chat/completions API with stream: true, and passes the
 * answer back to the browser piece by piece, so it appears word by word.
 *
 * Messages can carry attachments: text taken from files (read in the browser, PDFs too)
 * and pictures. Only the newest attachments are sent again, to keep requests small.
 * Pictures go to VISION_MODEL, a model that can see images.
 *
 * The AI can also change the planner with tools (add courses, tasks and study sessions, log time,
 * update tasks); see services/chatTools.js. The answer is sent as one JSON object per line:
 *   {"t":"text","v":"..."}    words of the answer
 *   {"t":"action",...}        something the AI changed (shown as a card with Undo)
 *   {"t":"error","v":"..."}   a problem after the answer started
 */
import { Router } from 'express';
import { config, chatEnabled } from '../config.js';
import { eventsBetween } from '../services/eventMoves.js';
import { Course, Task, StudySession, StudyLog, Recommendation, User, Note, Material, Group, GroupTask, GroupMeeting, CalendarEvent } from '../models/index.js';
import { h, HttpError } from '../middleware/error.js';
import { addDays, buildCandidates, daysBetween } from '../services/recommendationEngine.js';
import { TOOLS, runTool } from '../services/chatTools.js';
import { buildFileContext } from '../services/fileContext.js';
import { fetchLLM, isGarbled } from '../services/llmGuard.js';
import { langOf, replyIn } from '../i18n.js';

const r = Router();
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const MAX_MESSAGES = 20;       // only the most recent part of a long conversation is sent
const MAX_CHARS = 4000;        // typed text per message
const MAX_FILE_CHARS = 800_000; // text taken from one message's files (about 400 pages); the AI gets the parts that matter
const MAX_LIBRARY = 2_000_000;  // text of all the files in one conversation
const INLINE_CHARS = 16000;     // when a file is pasted whole into a message (Notes AI)
const FILE_BUDGET = Number(process.env.LLM_FILE_CHARS) || 60000;              // file text sent with each question (Gemini)
const BACKUP_FILE_BUDGET = Number(process.env.LLM_BACKUP_FILE_CHARS) || 12000; // smaller, for the backup service's free plan
const MAX_IMAGES = 5;          // pictures per message (a scanned PDF sends its first pages as pictures)
const IMAGE_URL = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;

const PRIORITY = { high: 'high', med: 'medium', low: 'low' };

/** A short, plain-text summary of the student's data for the model. */
async function studentContext(userId, today) {
  const [user, courses, tasks, doneTasks, sessions, logs, recs, notes, materials, groups] = await Promise.all([
    User.findById(userId).lean(),
    Course.find({ user: userId }).lean(),
    Task.find({ user: userId, done: false }).sort({ dueDate: 1 }).lean(),
    Task.find({ user: userId, done: true }).sort({ updatedAt: -1 }).limit(10).lean(),
    StudySession.find({ user: userId }).lean(),
    StudyLog.find({ user: userId }).lean(),
    Recommendation.find({ user: userId, status: 'pending' }).lean(),
    Note.find({ user: userId }).select('title course updatedAt').sort({ updatedAt: -1 }).limit(40).lean(),
    Material.find({ user: userId }).select('name kind course').sort({ createdAt: -1 }).limit(40).lean(),
    Group.find({ 'members.user': userId }).select('name members').lean(),
  ]);
  const groupIds = groups.map((g) => g._id);
  const [groupTasks, meetings] = groupIds.length ? await Promise.all([
    GroupTask.find({ group: { $in: groupIds }, done: false, dueDate: { $gte: today } }).sort({ dueDate: 1 }).limit(20).lean(),
    GroupMeeting.find({ group: { $in: groupIds }, start: { $gte: new Date(Date.now() - 3600e3) } }).sort({ start: 1 }).limit(10).lean(),
  ]) : [[], []];
  const code = new Map(courses.map((c) => [String(c._id), c.code]));
  const weekStart = addDays(today, -6);
  const hoursThisWeek = (id) =>
    sessions.filter((s) => String(s.course) === id && s.done && s.date >= weekStart && s.date <= today).reduce((t, s) => t + s.hours, 0) +
    logs.filter((l) => String(l.course) === id && l.date >= weekStart && l.date <= today).reduce((t, l) => t + l.hours, 0);

  // A small calendar, so "next Friday" or "this weekend" become the right dates
  const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const dayName = (iso) => DAYS[new Date(`${iso}T12:00:00Z`).getUTCDay()];
  const calendar = Array.from({ length: 21 }, (_, k) => addDays(today, k)).map((d) => `${dayName(d).slice(0, 3)} ${d}`).join(', ');
  const lines = [`Student: ${user?.name || 'Student'}`, `Today: ${dayName(today)} ${today}`,
    `Next 3 weeks (use these, do not compute weekdays yourself): ${calendar}`, ''];

  lines.push('Courses (hours studied in the last 7 days / weekly goal):');
  if (!courses.length) lines.push('- none yet');
  for (const c of courses) lines.push(`- ${c.code} ${c.name}: ${hoursThisWeek(String(c._id))} h / ${c.weeklyGoalHours == null ? 'no goal' : `${c.weeklyGoalHours} h`}`);

  lines.push('', 'All open tasks (assignments, exams, quizzes, projects, readings), soonest first:');
  if (!tasks.length) lines.push('- none');
  for (const t of tasks.slice(0, 40)) {
    const d = daysBetween(today, t.dueDate);
    const when = d < 0 ? `${-d} days overdue` : d === 0 ? 'due today' : d === 1 ? 'due tomorrow' : `due in ${d} days`;
    lines.push(`- ${code.get(String(t.course)) || '?'} | ${t.type}: ${t.title} | ${t.dueDate} (${when}) | ${PRIORITY[t.priority]} priority | needs about ${t.hoursNeeded} h`);
  }

  const gaps = buildCandidates({ tasks, sessions, logs, today, max: 5 });
  lines.push('', 'Study gaps computed by the app (hours still needed = needed - studied - planned):');
  if (!gaps.length) lines.push('- none, the student is on track');
  for (const g of gaps) {
    const t = tasks.find((x) => String(x._id) === g.taskId);
    lines.push(`- ${code.get(g.courseId) || '?'} ${t?.title}: needs ${g.neededHours} h, studied ${g.studiedHours} h, planned ${g.plannedHours} h, gap ${g.gapHours} h, ${g.daysLeft} days left`);
  }

  if (tasks.length > 40) lines.push(`- and ${tasks.length - 40} more due later`);
  lines.push('', 'Recently finished tasks:');
  if (!doneTasks.length) lines.push('- none');
  for (const t of doneTasks) lines.push(`- ${code.get(String(t.course)) || '?'} | ${t.type}: ${t.title} | was due ${t.dueDate}`);

  const upcoming = sessions.filter((s) => !s.done && s.date >= today && s.date <= addDays(today, 14))
    .sort((a, b) => (a.date + a.startTime).localeCompare(b.date + b.startTime));
  lines.push('', 'Planned study sessions in the next 14 days:');
  if (!upcoming.length) lines.push('- none');
  for (const s of upcoming.slice(0, 30)) lines.push(`- ${s.date} ${s.startTime}, ${s.hours} h, ${code.get(String(s.course)) || '?'}${s.note ? ` (${s.note})` : ''}`);

  lines.push('', 'Notes the student wrote (titles only; use read_note to read one):');
  if (!notes.length) lines.push('- none');
  for (const n of notes) lines.push(`- ${n.title || 'Untitled'}${n.course ? ` (${code.get(String(n.course)) || '?'})` : ''}`);

  lines.push('', 'Course materials (files and links on the Materials page):');
  if (!materials.length) lines.push('- none');
  for (const m of materials) lines.push(`- ${code.get(String(m.course)) || '?'}: ${m.name} (${m.kind})`);

  lines.push('', 'Study groups the student is in:');
  if (!groups.length) lines.push('- none');
  for (const g of groups) {
    const gid = String(g._id);
    lines.push(`- ${g.name} (${g.members.length} members)`);
    for (const t of groupTasks.filter((x) => String(x.group) === gid)) lines.push(`  - shared deadline: ${t.type} "${t.title}" due ${t.dueDate}`);
    for (const m of meetings.filter((x) => String(x.group) === gid)) lines.push(`  - meeting: ${m.topic} at ${new Date(m.start).toISOString().slice(0, 16).replace('T', ' ')} UTC`);
  }

  // Events from the student's connected calendars (classes, work…): plan study time around them
  const until = new Date(new Date(`${today}T12:00:00Z`).getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const busy = (await eventsBetween(userId, today, until, 200)).slice(0, 60);
  if (busy.length) {
    lines.push('', 'Busy times from their connected calendars (next 7 days; do not plan study sessions over these):');
    for (const e of busy) lines.push(`- ${e.date} ${e.start ? `${e.start}${e.end ? `-${e.end}` : ''}` : 'all day'}: ${e.title}`);
  }

  if (recs.length) {
    lines.push('', 'Recommendations currently shown on the dashboard:');
    for (const rec of recs) lines.push(`- ${rec.message}`);
  }
  return lines.join('\n');
}

const SYSTEM = `You are "Study Assistant", a friendly and very capable study coach built into a student planner app.
You can help with anything a strong tutor can: explain concepts step by step, give examples, quiz the student,
summarize topics, help with writing and code, and plan study time.

You have access to the student's whole planner: the data below lists their courses, every open task, recent
finished tasks, study sessions, logged hours, materials, notes and study groups. Use it to answer questions about
their own work. Never invent courses, deadlines, hours or sessions that are not in the data. If something is missing
and the student wants it, add it with your tools instead of sending them to another page.
When you suggest a plan, be concrete (days, hours, what to do in each session) and realistic.
Write in clear, simple English. Use Markdown: short paragraphs, bullet lists, **bold** for key points,
and code blocks for code. Keep answers focused; do not repeat the whole data back to the student.
When the student attaches files or pictures, read them carefully and refer to them by name. Files are under
"THE STUDENT'S FILES" in the latest message. A long file shows only some parts ("showing X of Y parts"), and each
part keeps its page or slide number: answer from those parts, say which page or slide the answer comes from, and if
the needed part is not shown, say so and ask the student to name the page, slide or topic instead of guessing.
For a summary, quiz or study guide of a long file, cover all the parts you were given, in order.
Keep answers short and easy to read on a phone: give the answer first, then a few bullets if needed.
Use a Markdown table only for real data with 2 to 4 short columns (for example deadlines or a study plan).
Never use a table to confirm what you did or to answer several requests at once; use short bullets instead.

YOU CAN CHANGE THE PLANNER with your tools: add_course, add_task, update_task, add_study_session, log_study_time, add_note, add_to_note.
You can also read the student's notes: read_note for one note, search_notes to find where a topic is written.
When the student asks about "my notes", look them up first and answer from them, naming the note you used.
- When the student asks you to add, create, plan, schedule, log, move or finish something, DO IT with the tools
  instead of explaining how to do it by hand. You may call several tools at once (for example every exam in a syllabus).
- Work out real dates (YYYY-MM-DD) from Today. If something important is missing and has no sensible default
  (for example the due date of an exam), ask one short question first. Defaults: weekly goal 5 h, task 4 h,
  priority med, session start 18:00.
- Adding a class: when the student asks to add, create or set up a class or course ("add CIS 655 Software Engineering",
  "add my cis 655 class with an assignment due Dec 15"), call add_course right away, then add_task / add_study_session
  for it in the SAME answer. Never ask "Should I add it?" when they already asked for it. Fix obvious typos in names
  ("sofwatre" = "Software"). If they gave only a code, use it as the name too.
- Match existing courses loosely: "641", "cis641" or "Software Engineering" all mean the course CIS 641. Ask about a
  course only when it really is unclear: it looks like a typo of one of their courses, or they mention a course for a
  task without asking to add the course and it is not in their planner.
- Never ask the student to confirm defaults (weekly goal, hours, priority, start time) or to confirm a request they
  already made: just do it. They can change it later or press Undo.
- Missing details are not a reason to stop: use the defaults below. A task with no title gets "<course code> <type>"
  (for example "CIS 655 Assignment"); a date with no year is the next one from Today.
- If a tool answers with ok:false, fix the problem or tell the student. Never say you did something that failed.
- Never say "I'll add..." or "I will..." for something you could do now: call the tool in this same answer.
  When one message asks for several things, do every clear one right away with tools, and ask only about the unclear ones.
- "Next Friday" means the first Friday after today; "this weekend" means the coming Saturday and Sunday. Take the dates
  from the calendar in the student data.
- After using tools, confirm in one or two short sentences what you did. Do not repeat every detail; the app shows them.
- You cannot delete anything. If the student wants to delete, tell them to use the page in the app.

HOW THE APP WORKS (use these exact names; never invent buttons or pages that are not listed here)
- Dashboard: "What to study next" shows the app's recommendations; each has "Accept and add to schedule" and "Dismiss".
  It also shows "Study progress" (hours this week against each course's goal), "Upcoming deadlines",
  "Today's sessions" and "Log study time" (pick a Course and Hours, then "Log time").
- Courses: the "Add a course" form has Course code, Course name, Weekly study goal (hrs) and Color, then "Add course".
- Assignments & Exams: the "Add an assignment, exam or task" form has Title, Course, Type (Assignment, Exam, Quiz,
  Project, Reading), Due date, Priority and Study hours needed, then "Add". Tasks are ticked off when done.
- Study Schedule: the "Add a study session" form has Course, Date, Start, Hours and Focus, then "Add session".
  Sessions are ticked off when finished.
- Materials: choose a course under "Add to a course", then "Upload files" or "Add a link".
- Notes: Notion-style pages with sub-pages. Type "/" in a page for headings, lists, to-dos, tables, code and pictures.
  Each page can have an emoji, a course tag and be a favorite. "Ask AI" on a page opens the Notes AI panel next to it,
  which can read and edit that page (with Undo). The notes list groups pages by course and into the student's own
  folders (folder icon at "Folders", or drag a page onto a folder). The "T" button on a page sets its text size and
  full width. Both sidebars can be made wider or narrower by dragging their edge.
- Sharing: the Share button on a note page invites classmates who have an account (by email) as "Can edit" or
  "Can view", shares with a study group, or turns on "Share to web" (a read-only link anyone can open). Pages shared
  with the student appear in Notes under "Shared with me". Editors see each other's changes and cursors live.
- Study groups (sidebar): a group of classmates with a group chat, shared deadlines (each member can copy one into
  their own assignments with the download button), shared pages and members (added by email; they need an account).
  Meetings panel: "Start Zoom" starts a Zoom call now, "Schedule" plans one (new Zoom meeting, or a pasted Zoom /
  Teams / Google Meet link). Everyone in the group is emailed the link. Only the person starting a Zoom meeting needs
  their Zoom account linked (Settings > Connected apps); the others click Join.
- Trash (bottom of the sidebar): deleted courses, tasks, sessions, files, pages and chats stay there 30 days and can
  be restored; after 30 days they are deleted for good. Right after deleting, "Undo" in the message also brings it back.
- Courses: the weekly study goal is optional ("None"); change it from the goal button on the course card. "Edit course" on a card changes its code, name, goal and color.
- Settings (bottom of the sidebar, or Ctrl+,): Account (name, change email or password, sign out of other devices,
  profile picture, sign out, delete account), Appearance (theme, accent color, font, text size, reduce motion), Language & region
  (language, time zone, first day of the week, start page), Notifications, Data & privacy (export all data), About.
- Reminders (Settings > Notifications > "Open reminder settings"): turn on a morning summary, deadline alerts, study
  session alerts and a weekly progress email, by Email and/or Notifications on this device ("Turn on"; on iPhone add
  the app to the Home Screen first).
- Ask AI: this chat. The student can attach files and pictures, dictate, or use Voice mode.
When the student asks you to write, summarize or save something as a note, use add_note with well-structured Markdown;
to add to a note that already exists, use add_to_note.
Inside a note, the student can also select text or press Ctrl+J (or type /ai) to have AI write or edit right in the page.

STUDENT DATA
`;

/** Keep only well-formed attachments, within the size limits. */
export function cleanAttachments(list) {
  if (!Array.isArray(list)) return [];
  let chars = 0;
  let images = 0;
  const out = [];
  for (const a of list.slice(0, 8)) {
    const name = typeof a?.name === 'string' ? a.name.slice(0, 120) : 'file';
    if (a?.type === 'text' && typeof a.text === 'string' && chars < MAX_FILE_CHARS) {
      const text = a.text.slice(0, MAX_FILE_CHARS - chars);
      chars += text.length;
      out.push({ type: 'text', name, text, cut: text.length < a.text.length, info: typeof a.info === 'string' ? a.info.slice(0, 60) : '' });
    } else if (a?.type === 'image' && typeof a.dataUrl === 'string' && images < MAX_IMAGES
      && a.dataUrl.length < 3_000_000 && IMAGE_URL.test(a.dataUrl)) {
      images += 1;
      out.push({ type: 'image', name, dataUrl: a.dataUrl });
    } else {
      out.push({ type: 'name', name });          // too big, or already sent earlier: just mention it
    }
  }
  return out;
}

/**
 * One chat message in the format the AI API expects.
 * inlineText: paste attached files into the message (short files, Notes AI). Ask AI instead sends the files once,
 * with the latest question, through withFiles() below.
 */
export function toApiMessage(m, withFiles, inlineText = true) {
  if (m.role !== 'user' || !m.attachments.length) return { role: m.role, content: m.content };
  const files = m.attachments.map((a) => {
    if (a.type === 'text' && !inlineText) return `\n\n[Attached file: ${a.name}${a.info ? ` (${a.info})` : ''}]`;
    if (withFiles && a.type === 'text') {
      const cut = a.cut || a.text.length > INLINE_CHARS;
      return `\n\n--- Attached file: ${a.name} ---\n${a.text.slice(0, INLINE_CHARS)}${cut ? '\n[... the rest of the file was cut to fit ...]' : ''}\n--- End of ${a.name} ---`;
    }
    if (withFiles && a.type === 'image') return `\n\n[Attached picture: ${a.name}]`;
    return `\n\n[The student attached "${a.name}" earlier in the conversation]`;
  }).join('');
  const text = (m.content || 'Please look at the attached file.') + files;
  const images = withFiles ? m.attachments.filter((a) => a.type === 'image') : [];
  if (!images.length) return { role: 'user', content: text };
  return {
    role: 'user',
    content: [{ type: 'text', text }, ...images.map((a) => ({ type: 'image_url', image_url: { url: a.dataUrl } }))],
  };
}

/**
 * Like ChatGPT: every file attached anywhere in the conversation stays available. With each question the
 * server sends the files whole when they fit, or else the parts that matter for it (services/fileContext.js).
 * Returns the API messages, and `shrink`, which swaps in a smaller excerpt for the backup AI service.
 */
export function withFiles(messages, budget = FILE_BUDGET, backupBudget = BACKUP_FILE_BUDGET) {
  // The newest copy of each file, newest files first until the conversation's limit
  const byName = new Map();
  for (const m of messages) for (const a of m.attachments) if (a.type === 'text') { byName.delete(a.name); byName.set(a.name, a); }
  let room = MAX_LIBRARY;
  const files = [...byName.values()].reverse().filter((f) => (room -= f.text.length) >= 0).reverse();
  // Pictures are sent again only from the newest message that has some
  let lastPictures = -1;
  messages.forEach((m, i) => { if (m.attachments.some((a) => a.type === 'image')) lastPictures = i; });
  const api = messages.map((m, i) => toApiMessage(m, i === lastPictures, false));
  if (!files.length) return { apiMessages: api, shrink: null };

  // The question to search the files with: a short follow-up ("and the second one?") borrows the one before
  const asked = messages.filter((m) => m.role === 'user').map((m) => m.content.trim());
  const q = asked.at(-1) || '';
  const query = q.length < 80 && asked.length > 1 ? `${q} ${asked.at(-2)}` : q || 'summary overview';
  const block = (b) => `\n\n=== THE STUDENT'S FILES (attached in this conversation) ===\n${buildFileContext(files, query, b)}\n=== END OF FILES ===`;
  const big = block(budget);
  const add = (m, extra) => (Array.isArray(m.content)
    ? { ...m, content: m.content.map((c, k) => (k === 0 ? { ...c, text: c.text + extra } : c)) }
    : { ...m, content: m.content + extra });
  api[api.length - 1] = add(api[api.length - 1], big);
  let small = null;
  const shrink = (msgs) => {
    small ??= block(backupBudget);
    return msgs.map((m) => (Array.isArray(m.content)
      ? { ...m, content: m.content.map((c) => (c.type === 'text' && c.text.includes(big) ? { ...c, text: c.text.replace(big, small) } : c)) }
      : typeof m.content === 'string' && m.content.includes(big) ? { ...m, content: m.content.replace(big, small) } : m));
  };
  return { apiMessages: api, shrink };
}

/** Some models "think out loud" inside <think>...</think>. Hide that part from the student. */
export function thinkFilter() {
  let inside = false;
  let buf = '';
  const partial = (s, tag) => { for (let k = Math.min(tag.length - 1, s.length); k > 0; k -= 1) if (tag.startsWith(s.slice(-k))) return k; return 0; };
  const push = (piece) => {
    buf += piece;
    let out = '';
    for (;;) {
      const tag = inside ? '</think>' : '<think>';
      const at = buf.indexOf(tag);
      if (at < 0) {
        const keep = partial(buf, tag);
        if (!inside) out += buf.slice(0, buf.length - keep);
        buf = buf.slice(buf.length - keep);
        return out;
      }
      if (!inside) out += buf.slice(0, at);
      buf = buf.slice(at + tag.length);
      inside = !inside;
    }
  };
  push.flush = () => { const rest = inside ? '' : buf; buf = ''; return rest; };
  return push;
}

r.post('/', h(async (req, res) => {
  if (!chatEnabled()) {
    throw new HttpError(503, 'The AI chat is not set up yet. The server needs LLM_BASE_URL, LLM_API_KEY and LLM_MODEL.');
  }
  const today = ISO.test(req.body?.today) ? req.body.today : new Date().toISOString().slice(0, 10);
  const incoming = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const messages = incoming
    .filter((m) => m?.role === 'user' || m?.role === 'assistant')
    .map((m) => ({
      role: m.role,
      content: typeof m.content === 'string' ? m.content.slice(0, MAX_CHARS) : '',
      attachments: m.role === 'user' ? cleanAttachments(m.attachments) : [],
    }))
    .filter((m) => m.content.trim() || m.attachments.length)
    .slice(-MAX_MESSAGES);
  if (!messages.length || messages[messages.length - 1].role !== 'user') throw new HttpError(400, 'Type a message first');

  // Files stay available for the whole conversation; pictures only from the newest message that has some
  const { apiMessages, shrink } = withFiles(messages);
  const hasImages = apiMessages.some((m) => Array.isArray(m.content));
  if (hasImages && !config.llm.visionModel) {
    throw new HttpError(400, 'Reading pictures is not set up yet. The server needs VISION_MODEL (for Groq: qwen/qwen3.8-27b). Files and text work without it.');
  }
  const model = hasImages ? config.llm.visionModel : config.llm.chatModel;
  const convo = [{ role: 'system', content: SYSTEM + replyIn(langOf(req)) + await studentContext(req.userId, today) }, ...apiMessages];

  // Stop asking the model if the student closes the page or presses Stop
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240000);
  res.on('close', () => controller.abort());

  // The answer is sent as one JSON object per line (see the top of this file)
  let started = false;
  const send = (obj) => {
    if (!started) {
      res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      started = true;
    }
    res.write(`${JSON.stringify(obj)}\n`);
  };
  const fail = (status, message) => {
    if (!started) throw new HttpError(status, message);
    send({ t: 'error', v: message });
  };

  /** Asks the model once. Returns the response, or null after reporting an error. */
  async function ask(withTools) {
    let upstream;
    try {
      upstream = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model,
          stream: true,
          temperature: 0.3,
          max_tokens: 1500,
          messages: convo,
          ...(withTools ? { tools: TOOLS, tool_choice: 'auto' } : {}),
        }),
      }, { shrinkForBackup: shrink, onWait: (ms) => send({ t: 'status', v: `The AI service is busy (free plan limit). Continuing in ${Math.ceil(ms / 1000)} s…` }) });
    } catch (err) {
      if (err.name === 'AbortError') return null;
      console.warn('Chat: could not reach the LLM:', err.message);
      fail(502, 'Could not reach the AI service. Try again in a moment.');
      return null;
    }
    if (upstream.ok && upstream.body) return upstream;
    const detail = await upstream.text().catch(() => '');
    // Some models sometimes write a broken tool call; then answer once more without tools
    if (withTools && upstream.status === 400 && /tool|function/i.test(detail)) {
      console.warn('Chat: tool call failed, answering without tools:', detail.slice(0, 200));
      return ask(false);
    }
    console.warn('Chat: LLM responded', upstream.status, detail.slice(0, 300));
    const why = {
      429: 'The AI is busy right now (rate limit). Wait a few seconds and try again.',
      413: 'That is too much text for the AI at once. Attach a shorter file or start a new chat.',
      503: "The AI is overloaded right now (high demand). Wait a minute and try again.",
    }[upstream.status];
    fail(502, why || 'The AI service returned an error. Try again in a moment.');
    return null;
  }

  // When the student asks for a change and the model answers with a question or a promise instead of
  // using its tools ("Should I add it?", "I'll add it, just confirm..."), the text is taken back and the
  // model is told once to do it now.
  const lastUser = String(messages[messages.length - 1].content || '');
  const wantsAction = /\b(add|create|plan|schedule|log|put|set ?up|make|move|mark|change|update|reschedule|rename|save)\b/i.test(lastUser)
    && !/^\s*(how|why|where|who|can i|should i|do i|is it)\b/i.test(lastUser);
  const asksInstead = (t) => /\?|confirm|let me know|should i|shall i|would you like|do you want|i['’]ll |i will |go ahead/i.test(t);
  let nudged = false;
  let usedTools = false;
  const done = [];                       // what the AI changed, for a short summary if the text goes wrong
  let garbled = false;

  try {
    let wroteText = false;
    for (let round = 0; round < 5 && !garbled; round += 1) {
      const upstream = await ask(true);
      if (!upstream) break;

      // Read the streamed answer: words go straight to the browser, tool calls are collected
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const visible = thinkFilter();
      const calls = [];
      let text = '';
      let sent = 0;                                              // characters sent to the browser in this round
      let buffer = '';
      const emit = (piece) => {
        if (!piece || garbled) return;
        if (!text && wroteText) { send({ t: 'text', v: '\n\n' }); sent += 2; }   // a new paragraph after earlier actions
        text += piece;
        wroteText = true;
        sent += piece.length;
        send({ t: 'text', v: piece });
        if (isGarbled(text)) {
          // The model got stuck repeating dots: take that text back and stop
          garbled = true;
          send({ t: 'cut', n: sent });
          reader.cancel().catch(() => {});
        }
      };
      for (;;) {
        const { value, done: finished } = await reader.read().catch(() => ({ done: true }));
        if (finished || garbled) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();                                   // keep a half-received line for later
        for (const line of lines) {
          const data = line.trim().startsWith('data:') ? line.trim().slice(5).trim() : '';
          if (!data || data === '[DONE]') continue;
          let delta;
          try { delta = JSON.parse(data).choices?.[0]?.delta; } catch { continue; }
          if (delta?.content) emit(visible(delta.content));
          for (const tc of delta?.tool_calls || []) {
            const c = (calls[tc.index ?? calls.length] ||= { id: '', name: '', args: '' });
            if (tc.id) c.id = tc.id;
            if (tc.function?.name) c.name += tc.function.name;
            if (tc.function?.arguments) c.args += tc.function.arguments;
            if (tc.extra_content) c.extra = tc.extra_content;   // Gemini: its "thought signature" must be sent back
          }
        }
      }
      emit(visible.flush());
      if (garbled) break;

      const todo = calls.filter((c) => c?.name).slice(0, 20);
      if (!todo.length && wantsAction && !usedTools && !nudged && round < 4 && asksInstead(text)) {
        nudged = true;
        send({ t: 'cut', n: sent });                             // take the question back
        if (sent === text.length) wroteText = false;
        convo.push({ role: 'assistant', content: text });
        convo.push({ role: 'user', content: 'Do it now with your tools, using the defaults for anything I did not say. '
          + 'Do not ask me to confirm; I can change it or press Undo. Only ask if a required detail with no default is missing, like a due date.' });
        continue;
      }
      if (!todo.length) break;                                   // a normal answer: finished
      usedTools = true;

      // Run the tools, show each change, and give the results back to the model
      convo.push({
        role: 'assistant',
        content: text || null,
        tool_calls: todo.map((c, k) => ({ id: c.id || `call_${round}_${k}`, type: 'function', function: { name: c.name, arguments: c.args || '{}' }, ...(c.extra ? { extra_content: c.extra } : {}) })),
      });
      for (const [k, c] of todo.entries()) {
        const { result, action } = await runTool(req.userId, c.name, c.args, today);
        if (action) { send({ t: 'action', ...action }); done.push(`${action.title.toLowerCase()} (${action.detail})`); }
        convo.push({ role: 'tool', tool_call_id: c.id || `call_${round}_${k}`, content: JSON.stringify(result) });
      }
      if (round === 4) send({ t: 'text', v: '\n\n_I stopped after several steps. Ask me to continue if something is missing._' });
    }
    if (garbled) {
      send({ t: 'text', v: done.length
        ? `Done! I ${done.length === 1 ? 'made this change' : `made ${done.length} changes`}: ${done.join('; ')}.`
        : '_The answer came out garbled, so I stopped it. Please press Retry._' });
    }
    if (!started && !controller.signal.aborted) send({ t: 'text', v: '_The AI gave an empty answer. Please try again._' });
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err.name !== 'AbortError') {
      console.warn('Chat: stream stopped:', err.message);
      fail(502, 'The answer was cut off. Please try again.');
    }
  } finally {
    clearTimeout(timer);
    if (started) res.end();
    else if (!res.headersSent && controller.signal.aborted) res.end();
  }
}));

export default r;
