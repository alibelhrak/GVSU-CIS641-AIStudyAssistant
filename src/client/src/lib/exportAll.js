/**
 * "Download all my data": one .zip with everything a student keeps in the app, made in the browser
 * (the server's memory is small, and the browser already has the student's login).
 *
 *   README.txt
 *   pages/…/Title.md            every page you own (sub-pages in folders) and pages shared with you
 *   pages/_files/…              the pictures and files inside those pages
 *   flashcards/Deck.csv         front, back, next review (opens in Excel; imports into Anki)
 *   courses.csv, assignments-and-exams.csv, study-sessions.csv, study-log.csv, materials.csv
 *   materials/…                 your uploaded material files (the ones still stored)
 *   account.json                your profile
 *
 * Private chats and group chats are not included (they belong to the other people too).
 */
import { api } from './api.js';

const safe = (s, max = 80) => (String(s || 'Untitled').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '').replace(/\s+/g, ' ').trim().slice(0, max) || 'Untitled');
const csvCell = (v) => {
  const s = v == null ? '' : Array.isArray(v) ? v.join('; ') : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const toCsv = (rows, cols) => `\uFEFF${[cols.map((c) => c[0]).join(','), ...rows.map((r) => cols.map(([, f]) => csvCell(typeof f === 'function' ? f(r) : r[f])).join(','))].join('\r\n')}\r\n`;

/* ---------- Pages as Markdown ---------- */
const STYLE = [['code', '`'], ['bold', '**'], ['italic', '_'], ['strike', '~~']];
function inline(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.map((x) => {
    if (x?.type === 'link') return `[${inline(x.content)}](${x.href})`;
    if (x?.type === 'inlineMath') return `$${x.props?.latex || ''}$`;
    if (x?.type === 'mention') return `@${x.props?.label || ''}`;
    if (x?.type === 'pageLink' || x?.type === 'pageMention') return `[[${x.props?.title || x.props?.label || 'page'}]]`;
    let t = x?.text || '';
    if (!t.trim()) return t;
    for (const [k, m] of STYLE) if (x.styles?.[k]) t = `${m}${t}${m}`;
    return t;
  }).join('');
}

/** Editor blocks → Markdown. fileRef(url, name) returns the path to use for a picture or file. */
export function blocksToMarkdown(blocks, fileRef = (u) => u, depth = 0) {
  if (!Array.isArray(blocks)) return '';
  const pad = '  '.repeat(depth);
  let n = 0;
  const out = [];
  for (const b of blocks) {
    const t = inline(b?.content);
    let line;
    if (b?.type !== 'numberedListItem') n = 0;
    switch (b?.type) {
      case 'heading': line = `${'#'.repeat(Math.min(6, Number(b.props?.level) || 1) + 1)} ${t}`; break;
      case 'bulletListItem': line = `${pad}- ${t}`; break;
      case 'numberedListItem': n += 1; line = `${pad}${n}. ${t}`; break;
      case 'checkListItem': line = `${pad}- [${b.props?.checked ? 'x' : ' '}] ${t}`; break;
      case 'toggleListItem': line = `${pad}- ${t}`; break;
      case 'quote': line = `> ${t}`; break;
      case 'callout': line = `> ${b.props?.emoji || '💡'} ${t}`; break;
      case 'codeBlock': line = `\`\`\`${String(b.props?.language || '').replace(/[^\w+#-]/g, '').replace(/^text$/, '')}\n${t}\n\`\`\``; break;
      case 'math': line = `$$\n${b.props?.latex || ''}\n$$`; break;
      case 'divider': line = '---'; break;
      case 'image': line = b.props?.url ? `![${b.props?.caption || b.props?.name || 'picture'}](${fileRef(b.props.url, b.props?.name || 'picture')})${b.props?.caption ? `\n_${b.props.caption}_` : ''}` : ''; break;
      case 'file': case 'video': case 'audio': case 'pdf':
        line = b.props?.url ? `[📎 ${b.props?.name || b.props?.caption || 'file'}](${fileRef(b.props.url, b.props?.name)})` : ''; break;
      case 'embed': line = b.props?.url ? `[▶ ${b.props?.title || b.props.url}](${b.props.url})` : ''; break;
      case 'bookmark': line = b.props?.url ? `[${b.props?.title || b.props.url}](${b.props.url})${b.props?.description ? ` - ${b.props.description}` : ''}` : ''; break;
      case 'toc': line = ''; break;
      case 'columns': { let cols = []; try { cols = JSON.parse(b.props?.cols || '[]'); } catch { /* none */ } line = cols.filter(Boolean).join('\n\n'); break; }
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
    if (b?.children?.length) out.push(blocksToMarkdown(b.children, fileRef, depth + 1));
  }
  return out.filter((x, i) => x !== '' || (i > 0 && out[i - 1] !== '')).join(depth ? '\n' : '\n\n');
}

/* ---------- The zip ---------- */
async function fetchBlob(url) {
  if (url.startsWith('data:')) return (await fetch(url)).blob();
  const same = new URL(url, location.href);
  if (same.origin !== location.origin) return null;   // pictures from other websites stay as links
  const token = localStorage.getItem('study-assistant-token');
  const r = await fetch(same.href, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  return r.ok ? r.blob() : null;
}
const extOf = (type) => ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'application/pdf': 'pdf' }[type] || (type?.split('/')[1] || 'bin').replace(/[^a-z0-9]/g, '').slice(0, 5));

/**
 * Builds the zip. onStep(text, done, total) reports progress. Returns { blob, name, summary }.
 */
export async function exportEverything(onStep = () => {}) {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  const notes = [];
  const summary = { pages: 0, files: 0, decks: 0, cards: 0, skipped: [] };
  const step = (t, d, n) => onStep(t, d, n);

  step('Reading your account…', 0, 1);
  const [me, courses, tasks, sessions, logs, materials, mine, shared, decks] = await Promise.all([
    api.get('/auth/me').catch(() => null), api.get('/courses').catch(() => []), api.get('/tasks').catch(() => []),
    api.get('/sessions').catch(() => []), api.get('/logs').catch(() => []), api.get('/materials').catch(() => []),
    api.get('/notes').catch(() => []), api.get('/notes/shared').catch(() => []), api.get('/flashcards').catch(() => []),
  ]);
  const user = me?.user || me || {};
  zip.file('account.json', JSON.stringify({ name: user.name, email: user.email, profile: user.profile, exportedAt: new Date().toISOString() }, null, 2));
  const courseName = new Map(courses.map((c) => [c.id, c.name]));

  // Pages: own pages keep their place (a sub-page goes in its parent's folder)
  const byId = new Map(mine.map((n) => [n.id, n]));
  const used = new Set();
  const pathOf = (n, seen = new Set()) => {
    if (n._path) return n._path;
    const parent = n.parent && byId.get(n.parent);
    const dir = parent && !seen.has(parent.id) ? `${pathOf(parent, new Set([...seen, n.id])).replace(/\.md$/, '')}/` : 'pages/';
    let base = `${dir}${safe(`${n.icon ? `${n.icon} ` : ''}${n.title}`)}`;
    let p = `${base}.md`; let i = 2;
    while (used.has(p.toLowerCase())) { p = `${base} (${i})`.concat('.md'); i += 1; }
    used.add(p.toLowerCase());
    n._path = p;
    return p;
  };
  const all = [...mine.map((n) => ({ ...n, _own: true })), ...shared.map((n) => ({ ...n, _path: null, _shared: true }))];
  let fileNo = 0;
  for (let i = 0; i < all.length; i += 1) {
    const meta = all[i];
    step(`Pages ${i + 1} of ${all.length}…`, i, all.length);
    let note;
    try { note = await api.get(`/notes/${meta.id}`); } catch { summary.skipped.push(meta.title || 'Untitled'); continue; }
    if (meta._shared) {
      let p = `pages/Shared with me/${safe(`${note.icon ? `${note.icon} ` : ''}${note.title}`)}${note.owner ? ` (${safe(note.owner, 40)})` : ''}.md`;
      while (used.has(p.toLowerCase())) p = p.replace(/\.md$/, ' (2).md');
      used.add(p.toLowerCase()); meta._path = p;
    }
    const path = meta._own ? pathOf(meta) : meta._path;
    const pending = [];
    const fileRef = (url, name) => {
      fileNo += 1;
      const target = `pages/_files/${String(fileNo).padStart(4, '0')}-${safe(name || 'file', 60).replace(/\.\w+$/, '')}`;
      const slot = { url, target, path: null };
      pending.push(slot);
      return `\u0000${pending.length - 1}\u0000`;
    };
    let md = note.content?.length ? blocksToMarkdown(note.content, fileRef) : (note.markdown || note.text || '');
    for (let k = 0; k < pending.length; k += 1) {
      const s = pending[k];
      let rel = s.url;
      try {
        const blob = await fetchBlob(s.url);
        if (blob) {
          const file = `${s.target}.${extOf(blob.type)}`;
          zip.file(file, blob);
          summary.files += 1;
          rel = encodeURI(relative(path, file));
        }
      } catch { /* keep the link */ }
      md = md.replace(`\u0000${k}\u0000`, rel);
    }
    const head = [`# ${note.icon ? `${note.icon} ` : ''}${note.title || 'Untitled'}`];
    const info = [note.course && courseName.get(note.course) ? `Course: ${courseName.get(note.course)}` : '', note.owner && meta._shared ? `Shared by ${note.owner}` : '', note.updatedAt ? `Last edited ${new Date(note.updatedAt).toLocaleString()}` : ''].filter(Boolean);
    if (info.length) head.push(`_${info.join(' · ')}_`);
    zip.file(path, `${head.join('\n\n')}\n\n${md}\n`);
    summary.pages += 1;
    notes.push(path);
  }

  // Flashcards
  for (let i = 0; i < decks.length; i += 1) {
    step(`Flashcards ${i + 1} of ${decks.length}…`, i, decks.length);
    try {
      const { cards } = await api.get(`/flashcards/${decks[i].id}/cards`);
      zip.file(`flashcards/${safe(decks[i].title)}.csv`, toCsv(cards, [['Front', 'front'], ['Back', 'back'], ['Next review', (c) => (c.isNew ? 'new' : new Date(c.due).toISOString().slice(0, 10))], ['Interval (days)', 'interval'], ['Times forgotten', 'lapses']]));
      summary.decks += 1; summary.cards += cards.length;
    } catch { summary.skipped.push(`Deck: ${decks[i].title}`); }
  }

  // Planner
  step('Courses, assignments and study time…', 0, 1);
  zip.file('courses.csv', toCsv(courses, [['Code', 'code'], ['Name', 'name'], ['Weekly goal (h)', 'weeklyGoalHours'], ['Color', 'color']]));
  zip.file('assignments-and-exams.csv', toCsv(tasks, [['Title', 'title'], ['Course', (r) => courseName.get(r.course) || ''], ['Type', 'type'], ['Due', 'dueDate'], ['Hours needed', 'hoursNeeded'], ['Priority', 'priority'], ['Done', (r) => (r.done ? 'yes' : 'no')], ['From', (r) => r.extSource || '']]));
  zip.file('study-sessions.csv', toCsv(sessions, [['Date', 'date'], ['Start', 'startTime'], ['Hours', 'hours'], ['Course', (r) => courseName.get(r.course) || ''], ['Note', 'note'], ['Done', (r) => (r.done ? 'yes' : 'no')]]));
  zip.file('study-log.csv', toCsv(logs, [['Date', 'date'], ['Course', (r) => courseName.get(r.course) || ''], ['Hours', 'hours']]));
  zip.file('materials.csv', toCsv(materials, [['Name', 'name'], ['Course', (r) => courseName.get(r.course) || ''], ['Kind', 'kind'], ['Link', (r) => (r.kind === 'link' ? r.url : '')], ['Added', 'createdAt']]));
  const files = materials.filter((m) => m.kind === 'file');
  for (let i = 0; i < files.length; i += 1) {
    step(`Material files ${i + 1} of ${files.length}…`, i, files.length);
    try {
      const blob = await fetchBlob(`/api/materials/${files[i].id}/file?download`);
      if (blob) { zip.file(`materials/${safe(courseName.get(files[i].course) || 'No course')}/${safe(files[i].name, 120)}`, blob); summary.files += 1; }
      else summary.skipped.push(`Material file: ${files[i].name}`);
    } catch { summary.skipped.push(`Material file: ${files[i].name}`); }
  }

  zip.file('README.txt', [
    'StudyPilot: all your data',
    `Exported ${new Date().toLocaleString()} for ${user.name || ''} <${user.email || ''}>`,
    '',
    `pages/        ${summary.pages} pages as Markdown (.md). Open them in any text editor, Obsidian, Notion (Import > Markdown) or VS Code.`,
    '              Sub-pages are in a folder named after their parent page. Pages shared with you are in "Shared with me".',
    `pages/_files/ ${summary.files} pictures and files from your pages and materials.`,
    `flashcards/   ${summary.decks} decks, ${summary.cards} cards as CSV (Excel, Google Sheets; Anki: File > Import).`,
    'courses.csv, assignments-and-exams.csv, study-sessions.csv, study-log.csv, materials.csv: open in Excel or Google Sheets.',
    'account.json: your profile.',
    '',
    'Not included: private messages and group chats (they belong to the other people too), and connected calendar links (they are private keys).',
    ...(summary.skipped.length ? ['', 'Could not be exported:', ...summary.skipped.map((s) => `- ${s}`)] : []),
  ].join('\r\n'));

  step('Making the zip…', 1, 1);
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const name = `StudyPilot-${safe(user.name || 'my data', 40).replace(/\s+/g, '-')}-${new Date().toISOString().slice(0, 10)}.zip`;
  return { blob, name, summary };
}

/** The path from one file in the zip to another ("pages/A/B.md" → "pages/_files/x.png" = "../_files/x.png") */
function relative(from, to) {
  const a = from.split('/').slice(0, -1); const b = to.split('/');
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i += 1;
  return `${'../'.repeat(a.length - i)}${b.slice(i).join('/')}`;
}
