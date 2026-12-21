/**
 * Weekly backup by email: for students who turn it on (Settings → Account), a .zip of their pages
 * (Markdown), flashcards, courses, assignments and study time, once a week. Pictures and files are
 * linked, not attached, so the email stays small. A full download (with files) is in Settings.
 *
 * Sent by the 15-minute scheduler (routes/reminders.js), a few students per run (Brevo's free plan
 * allows 300 emails a day).
 */
import JSZip from 'jszip';
import { config } from '../config.js';
import { Card, Course, Deck, Note, StudyLog, StudySession, Task, User } from '../models/index.js';
import { sendMail } from './mailer.js';

const WEEK = 7 * 86400_000;
const MAX_ATTACH = 8 * 1024 * 1024;
const safe = (s, max = 80) => (String(s || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, ' ').trim().slice(0, max) || 'Untitled');
const cell = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const csv = (rows, cols) => `\uFEFF${[cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, f]) => cell(typeof f === 'function' ? f(r) : r[f])).join(','))].join('\r\n')}\r\n`;

function inline(c) {
  if (typeof c === 'string') return c;
  if (!Array.isArray(c)) return '';
  return c.map((x) => {
    if (x?.type === 'link') return `[${inline(x.content)}](${x.href})`;
    if (x?.type === 'inlineMath') return `$${x.props?.latex || ''}$`;
    if (x?.type === 'mention') return `@${x.props?.label || ''}`;
    let t = x?.text || '';
    if (t.trim()) { if (x.styles?.code) t = `\`${t}\``; if (x.styles?.bold) t = `**${t}**`; if (x.styles?.italic) t = `_${t}_`; }
    return t;
  }).join('');
}
const abs = (u) => (String(u || '').startsWith('/') ? `${config.appUrl}${u}` : String(u || ''));

/** Editor blocks → Markdown (pictures and files become links) */
export function toMarkdown(blocks, depth = 0) {
  if (!Array.isArray(blocks)) return '';
  const pad = '  '.repeat(depth); let n = 0; const out = [];
  for (const b of blocks) {
    const t = inline(b?.content);
    if (b?.type !== 'numberedListItem') n = 0;
    let line;
    switch (b?.type) {
      case 'heading': line = `${'#'.repeat(Math.min(6, (Number(b.props?.level) || 1) + 1))} ${t}`; break;
      case 'bulletListItem': case 'toggleListItem': line = `${pad}- ${t}`; break;
      case 'numberedListItem': n += 1; line = `${pad}${n}. ${t}`; break;
      case 'checkListItem': line = `${pad}- [${b.props?.checked ? 'x' : ' '}] ${t}`; break;
      case 'quote': line = `> ${t}`; break;
      case 'callout': line = `> ${b.props?.emoji || '💡'} ${t}`; break;
      case 'codeBlock': line = `\`\`\`${String(b.props?.language || '').replace(/[^\w+#-]/g, '')}\n${t}\n\`\`\``; break;
      case 'math': line = `$$\n${b.props?.latex || ''}\n$$`; break;
      case 'divider': line = '---'; break;
      case 'image': line = b.props?.url ? (String(b.props.url).startsWith('data:') ? '[picture]' : `![${b.props?.caption || 'picture'}](${abs(b.props.url)})`) : ''; break;
      case 'file': case 'video': case 'audio': case 'pdf': line = b.props?.url && !String(b.props.url).startsWith('data:') ? `[📎 ${b.props?.name || 'file'}](${abs(b.props.url)})` : ''; break;
      case 'embed': case 'bookmark': line = b.props?.url ? `[${b.props?.title || b.props.url}](${b.props.url})` : ''; break;
      case 'table': {
        const rows = (b.content?.rows || []).map((r) => (r.cells || []).map((c) => inline(Array.isArray(c) ? c : c?.content).replace(/\|/g, '\\|').replace(/\n/g, ' ')));
        if (!rows.length) { line = ''; break; }
        const w = Math.max(...rows.map((r) => r.length));
        const fill = (r) => `| ${[...r, ...Array(w - r.length).fill('')].join(' | ')} |`;
        line = [fill(rows[0]), `|${' --- |'.repeat(w)}`, ...rows.slice(1).map(fill)].join('\n');
        break;
      }
      default: line = t;
    }
    out.push(line);
    if (b?.children?.length) out.push(toMarkdown(b.children, depth + 1));
  }
  return out.filter((x, i) => x !== '' || (i > 0 && out[i - 1] !== '')).join(depth ? '\n' : '\n\n');
}

export async function buildBackup(userId) {
  const zip = new JSZip();
  const [user, courses, tasks, sessions, logs, notes, decks, cards] = await Promise.all([
    User.findById(userId).select('name email').lean(),
    Course.find({ user: userId }).lean(), Task.find({ user: userId }).lean(), StudySession.find({ user: userId }).lean(), StudyLog.find({ user: userId }).lean(),
    Note.find({ user: userId, inDb: null }).select('title icon content markdown text parent updatedAt').lean(),
    Deck.find({ user: userId }).lean(), Card.find({ user: userId }).select('deck front back due interval lastAt').lean(),
  ]);
  const cname = new Map(courses.map((c) => [String(c._id), c.code]));
  const byId = new Map(notes.map((n) => [String(n._id), n]));
  const used = new Set();
  const pathOf = (n, seen = new Set()) => {
    if (n._p) return n._p;
    const parent = n.parent && byId.get(String(n.parent));
    const dir = parent && !seen.has(String(parent._id)) ? `${pathOf(parent, new Set([...seen, String(n._id)])).replace(/\.md$/, '')}/` : 'pages/';
    let p = `${dir}${safe(`${n.icon ? `${n.icon} ` : ''}${n.title}`)}.md`; let i = 2;
    while (used.has(p.toLowerCase())) { p = `${dir}${safe(n.title)} (${i}).md`; i += 1; }
    used.add(p.toLowerCase()); n._p = p; return p;
  };
  for (const n of notes) {
    const body = n.content?.length ? toMarkdown(n.content) : (n.markdown || n.text || '');
    zip.file(pathOf(n), `# ${n.icon ? `${n.icon} ` : ''}${n.title || 'Untitled'}\n\n_Last edited ${new Date(n.updatedAt).toISOString().slice(0, 16).replace('T', ' ')} UTC_\n\n${body}\n`);
  }
  for (const d of decks) {
    const mine = cards.filter((c) => String(c.deck) === String(d._id));
    zip.file(`flashcards/${safe(d.title)}.csv`, csv(mine, [['Front', 'front'], ['Back', 'back'], ['Next review', (c) => (c.lastAt ? new Date(c.due).toISOString().slice(0, 10) : 'new')], ['Interval (days)', 'interval']]));
  }
  zip.file('courses.csv', csv(courses, [['Code', 'code'], ['Name', 'name'], ['Weekly goal (h)', 'weeklyGoalHours']]));
  zip.file('assignments-and-exams.csv', csv(tasks, [['Title', 'title'], ['Course', (r) => cname.get(String(r.course)) || (r.course ? '' : 'General')], ['Type', 'type'], ['Due', 'dueDate'], ['Hours needed', 'hoursNeeded'], ['Done', (r) => (r.done ? 'yes' : 'no')]]));
  zip.file('study-sessions.csv', csv(sessions, [['Date', 'date'], ['Start', 'startTime'], ['Hours', 'hours'], ['Course', (r) => cname.get(String(r.course)) || ''], ['Done', (r) => (r.done ? 'yes' : 'no')]]));
  zip.file('study-log.csv', csv(logs, [['Date', 'date'], ['Course', (r) => cname.get(String(r.course)) || ''], ['Hours', 'hours']]));
  zip.file('README.txt', `StudyPilot weekly backup for ${user?.name || ''} <${user?.email || ''}>\r\nMade ${new Date().toUTCString()}\r\n\r\npages/: ${notes.length} pages as Markdown (pictures and files are links to the app).\r\nflashcards/: ${decks.length} decks as CSV.\r\nThe .csv files open in Excel or Google Sheets.\r\nFor a full copy with every picture and file: Settings > Account > Download all my data.\r\n`);
  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 9 } });
  return { buffer, pages: notes.length, decks: decks.length, user };
}

export async function sendBackup(userId) {
  const { buffer, pages, decks, user } = await buildBackup(userId);
  if (!user?.email) return false;
  const date = new Date().toISOString().slice(0, 10);
  const big = buffer.length > MAX_ATTACH;
  const text = `Hi ${user.name?.split(' ')[0] || ''},\n\nHere is your weekly StudyPilot backup: ${pages} pages and ${decks} flashcard decks${big ? '' : ' (attached as a .zip)'}.\n${big ? `\nYour backup is too big to attach (${Math.round(buffer.length / 1048576)} MB). Download it from Settings > Account > Download all my data.\n` : ''}\nKeep it somewhere safe (Google Drive, OneDrive, your computer). You can turn these emails off in Settings > Account.\n${config.appUrl}`;
  await sendMail({ to: user.email, toName: user.name, subject: `Your StudyPilot backup (${date})`, text, html: text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br>'), attachments: big ? [] : [{ name: `StudyPilot-backup-${date}.zip`, content: buffer }] });
  await User.updateOne({ _id: userId }, { $set: { 'backup.lastAt': new Date() } });
  return true;
}

/** Called by the scheduler: a few students whose backup is due */
export async function sendWeeklyBackups(limit = 5) {
  const due = await User.find({ 'backup.weekly': true, $or: [{ 'backup.lastAt': null }, { 'backup.lastAt': { $lt: new Date(Date.now() - WEEK) } }] }).select('_id').limit(limit).lean();
  let sent = 0;
  for (const u of due) {
    try { if (await sendBackup(u._id)) sent += 1; } catch (err) { console.warn('Weekly backup failed:', err.message); await User.updateOne({ _id: u._id }, { $set: { 'backup.lastAt': new Date(Date.now() - WEEK + 86400_000) } }); }
  }
  return sent;
}
