/**
 * Reading attached files in the browser, so the AI can use them.
 *
 * Files never leave the student's device as files: their text (or a picture) is taken here
 * and sent with the question. Supported:
 *  - Pictures: PNG, JPG, WebP, GIF, BMP, SVG, AVIF, and HEIC where the browser can open it
 *  - PDF (scanned PDFs are sent as pictures of their first pages)
 *  - Word (.docx), PowerPoint (.pptx), Excel (.xlsx), OpenDocument (.odt .odp .ods), RTF, EPUB
 *  - ZIP files: the text and code files inside
 *  - Any text or code file, whatever its extension
 * The big readers (PDF, Word, ZIP) load only when they are first needed.
 */

export const MAX_FILES = 5;
export const MAX_IMAGES = 3;
export const MAX_TEXT = 16000;          // characters of text taken from one message's files
export const MAX_FILE_MB = 20;

let nextId = 1;
/** A new id for an attachment made somewhere else (for example a note sent to the AI) */
export const newAttachmentId = () => nextId++;
export const fmtSize = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const ext = (name) => (/\.([a-z0-9]+)$/i.exec(name || '')?.[1] || '').toLowerCase();
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const tidy = (s) => s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();

// ---------- Pictures ----------

/** Draws a picture on a canvas, longest side `max` px, as JPEG */
function toJpeg(source, width, height, max = 1280) {
  const scale = Math.min(1, max / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** Opens any picture the browser understands (SVG and HEIC through an <img> if needed) */
async function shrinkImage(file) {
  try {
    const bitmap = await createImageBitmap(file);
    return toJpeg(bitmap, bitmap.width, bitmap.height);
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = reject;
        el.src = url;
      });
      return toJpeg(img, img.naturalWidth || 1024, img.naturalHeight || 1024);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

// ---------- PDF ----------

async function openPdf(file) {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  return pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
}

async function pdfText(doc) {
  let text = '';
  for (let p = 1; p <= doc.numPages && text.length < MAX_TEXT; p += 1) {
    const content = await (await doc.getPage(p)).getTextContent();
    text += `\n[Page ${p}]\n${content.items.map((it) => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('')}`;
  }
  return text.trim();
}

/** A scanned PDF has no text: its first pages are sent as pictures instead */
async function pdfPages(doc, count) {
  const out = [];
  for (let p = 1; p <= Math.min(count, doc.numPages); p += 1) {
    const page = await doc.getPage(p);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: Math.min(2, 1600 / Math.max(base.width, base.height)) });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    out.push(toJpeg(canvas, canvas.width, canvas.height, 1600));
  }
  return out;
}

// ---------- Office, OpenDocument and EPUB files (all are ZIP files of XML) ----------

const loadZip = async (file) => {
  const JSZip = (await import('jszip')).default;
  return JSZip.loadAsync(await file.arrayBuffer());
};
const xml = (s) => new DOMParser().parseFromString(s, 'application/xml');
/** All elements with this local name, whatever their namespace prefix */
const all = (node, name) => [...node.getElementsByTagNameNS('*', name)];
const byNumber = (a, b) => Number(/(\d+)\.xml$/.exec(a)?.[1] || 0) - Number(/(\d+)\.xml$/.exec(b)?.[1] || 0);

async function wordText(file) {
  const mammoth = (await import('mammoth/mammoth.browser.min.js')).default;
  const { value } = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return tidy(value);
}

async function slidesText(file) {
  const zip = await loadZip(file);
  const names = Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort(byNumber);
  const parts = [];
  for (const [i, name] of names.entries()) {
    const doc = xml(await zip.file(name).async('string'));
    const lines = all(doc, 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).filter((l) => l.trim());
    const notesName = `ppt/notesSlides/notesSlide${/(\d+)\.xml$/.exec(name)[1]}.xml`;
    let notes = '';
    if (zip.file(notesName)) {
      const nd = xml(await zip.file(notesName).async('string'));
      notes = all(nd, 'p').map((p) => all(p, 't').map((t) => t.textContent).join('')).filter((l) => l.trim() && !/^\d+$/.test(l.trim())).join('\n');
    }
    parts.push(`[Slide ${i + 1}]\n${lines.join('\n')}${notes ? `\nSpeaker notes: ${notes}` : ''}`);
  }
  return { text: tidy(parts.join('\n\n')), info: `PowerPoint · ${plural(names.length, 'slide')}` };
}

/** "B12" → column index 1 */
const colOf = (ref) => [...(/^[A-Z]+/.exec(ref || '')?.[0] || 'A')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

async function sheetsText(file) {
  const zip = await loadZip(file);
  const shared = zip.file('xl/sharedStrings.xml')
    ? all(xml(await zip.file('xl/sharedStrings.xml').async('string')), 'si').map((si) => all(si, 't').map((t) => t.textContent).join(''))
    : [];
  // Sheet names come from the workbook, in tab order
  const wb = zip.file('xl/workbook.xml') ? xml(await zip.file('xl/workbook.xml').async('string')) : null;
  const rels = zip.file('xl/_rels/workbook.xml.rels') ? xml(await zip.file('xl/_rels/workbook.xml.rels').async('string')) : null;
  const target = {};
  if (rels) all(rels, 'Relationship').forEach((r) => { target[r.getAttribute('Id')] = r.getAttribute('Target'); });
  let sheets = wb ? all(wb, 'sheet').map((s) => {
    const rid = s.getAttribute('r:id') || [...s.attributes].find((a) => a.localName === 'id')?.value;
    const t = (target[rid] || '').replace(/^\/?(xl\/)?/, '');
    return { name: s.getAttribute('name'), path: t ? `xl/${t}` : '' };
  }).filter((s) => s.path && zip.file(s.path)) : [];
  if (!sheets.length) {
    sheets = Object.keys(zip.files).filter((n) => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort(byNumber)
      .map((path, i) => ({ name: `Sheet ${i + 1}`, path }));
  }
  const parts = [];
  let length = 0;
  for (const s of sheets) {
    if (length > MAX_TEXT) break;
    const doc = xml(await zip.file(s.path).async('string'));
    const rows = all(doc, 'row').map((row) => {
      const cells = [];
      for (const c of all(row, 'c')) {
        const type = c.getAttribute('t');
        const v = all(c, 'v')[0]?.textContent ?? '';
        let value = v;
        if (type === 's') value = shared[Number(v)] ?? '';
        else if (type === 'inlineStr') value = all(c, 't').map((t) => t.textContent).join('');
        else if (type === 'b') value = v === '1' ? 'TRUE' : 'FALSE';
        cells[colOf(c.getAttribute('r'))] = String(value).replace(/\s+/g, ' ');
      }
      return Array.from(cells, (x) => x ?? '').join('\t');
    }).filter((r) => r.trim());
    const block = `[Sheet: ${s.name}]\n${rows.join('\n')}`;
    length += block.length;
    parts.push(block);
  }
  return { text: tidy(parts.join('\n\n')), info: `Excel · ${plural(sheets.length, 'sheet')}` };
}

async function openDocText(file) {
  const zip = await loadZip(file);
  if (!zip.file('content.xml')) throw new Error('no content');
  const doc = xml(await zip.file('content.xml').async('string'));
  const kind = { odt: 'Document', odp: 'Presentation', ods: 'Spreadsheet' }[ext(file.name)] || 'Document';
  if (kind === 'Spreadsheet') {
    const parts = all(doc, 'table').map((t) => `[Sheet: ${t.getAttribute('table:name') || ''}]\n${
      all(t, 'table-row').map((r) => all(r, 'table-cell').map((c) => c.textContent.replace(/\s+/g, ' ')).join('\t')).filter((r) => r.trim()).join('\n')}`);
    return { text: tidy(parts.join('\n\n')), info: 'OpenDocument spreadsheet' };
  }
  if (kind === 'Presentation') {
    const parts = all(doc, 'page').map((pg, i) => {
      const notes = all(pg, 'notes').flatMap((n) => all(n, 'p'));
      const lines = all(pg, 'p').filter((p) => !notes.includes(p)).map((p) => p.textContent).filter((l) => l.trim());
      const said = notes.map((p) => p.textContent).filter((l) => l.trim() && l !== '<number>');
      return `[Slide ${i + 1}]\n${lines.join('\n')}${said.length ? `\nSpeaker notes: ${said.join('\n')}` : ''}`;
    });
    return { text: tidy(parts.join('\n\n')), info: `OpenDocument · ${plural(parts.length, 'slide')}` };
  }
  const text = [...doc.getElementsByTagNameNS('*', '*')]
    .filter((n) => n.localName === 'p' || n.localName === 'h').map((n) => n.textContent).join('\n');
  return { text: tidy(text), info: 'OpenDocument text' };
}

async function epubText(file) {
  const zip = await loadZip(file);
  // Chapters in reading order, from the book's spine
  const container = zip.file('META-INF/container.xml') ? xml(await zip.file('META-INF/container.xml').async('string')) : null;
  const opfPath = container && all(container, 'rootfile')[0]?.getAttribute('full-path');
  let chapters = [];
  if (opfPath && zip.file(opfPath)) {
    const opf = xml(await zip.file(opfPath).async('string'));
    const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
    const items = {};
    all(opf, 'item').forEach((it) => { items[it.getAttribute('id')] = it.getAttribute('href'); });
    chapters = all(opf, 'itemref').map((r) => items[r.getAttribute('idref')]).filter(Boolean).map((h) => decodeURIComponent(dir + h));
  }
  if (!chapters.length) chapters = Object.keys(zip.files).filter((n) => /\.x?html?$/i.test(n)).sort();
  let text = '';
  for (const name of chapters) {
    if (text.length > MAX_TEXT || !zip.file(name)) continue;
    const html = new DOMParser().parseFromString(await zip.file(name).async('string'), 'text/html');
    text += `\n\n${html.body?.innerText || html.body?.textContent || ''}`;
  }
  return { text: tidy(text), info: `EPUB · ${plural(chapters.length, 'chapter')}` };
}

/** Removes RTF groups that hold settings, not text: fonts, colors, styles, pictures */
function dropRtfGroups(s) {
  let out = '';
  for (let i = 0; i < s.length; i += 1) {
    if (s[i] === '{' && /^\{\\(\*|fonttbl|colortbl|stylesheet|info|pict|listtable|listoverridetable)/.test(s.slice(i, i + 24))) {
      let depth = 0;
      for (; i < s.length; i += 1) {
        if (s[i] === '\\') { i += 1; continue; }
        if (s[i] === '{') depth += 1;
        else if (s[i] === '}' && (depth -= 1) === 0) break;
      }
      continue;
    }
    out += s[i];
  }
  return out;
}

/** RTF → plain text (good enough for notes and essays) */
function rtfText(s) {
  return tidy(dropRtfGroups(s)
    .replace(/\\'([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/\\u(-?\d+)\??/g, (_, n) => String.fromCharCode((Number(n) + 65536) % 65536))
    .replace(/\\(par|line|row)\b ?/g, '\n')
    .replace(/\\tab\b ?/g, '\t')
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, ''));
}

// ---------- Text, whatever the extension ----------

/** True when the bytes look like text (no zero bytes, almost no broken characters) */
function looksLikeText(bytes) {
  if (!bytes.length) return true;
  if (bytes.includes(0)) return false;
  const sample = new TextDecoder('utf-8').decode(bytes);
  const bad = (sample.match(/�/g) || []).length;
  return bad / sample.length < 0.02;
}

async function zipText(file) {
  const zip = await loadZip(file);
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir && !/(^|\/)(\.|__MACOSX|node_modules\/)/.test(n)).sort();
  let text = '';
  let used = 0;
  for (const name of names) {
    if (text.length > MAX_TEXT) break;
    const bytes = await zip.file(name).async('uint8array');
    if (bytes.length > 2_000_000 || !looksLikeText(bytes.slice(0, 8192))) continue;
    text += `\n\n=== ${name} ===\n${new TextDecoder('utf-8').decode(bytes)}`;
    used += 1;
  }
  if (!used) throw new Error(`${file.name}: there are no text or code files inside this ZIP to read.`);
  return { text: text.trim(), info: `ZIP · ${plural(used, 'file')} read of ${names.length}` };
}

// ---------- The one function the chats call ----------

/**
 * Reads one file. Returns a list of attachments: usually one, but a scanned PDF
 * becomes one picture per page. Throws an Error with a message for the student.
 */
export async function readFile(file, imagesSoFar = 0) {
  const name = file.name || 'pasted image';
  if (file.size > MAX_FILE_MB * 1048576) throw new Error(`${name} is larger than ${MAX_FILE_MB} MB`);
  const base = () => ({ id: nextId++, name, size: file.size });
  const asText = (text, info) => {
    if (!text || !text.trim()) throw new Error(`${name} has no text the AI can read.`);
    return [{ ...base(), type: 'text', text: text.slice(0, MAX_TEXT), info }];
  };
  const e = ext(name);
  const type = file.type || '';

  // Pictures
  if (type.startsWith('image/') || /^(png|jpe?g|webp|gif|bmp|svg|avif|heic|heif|ico|tiff?)$/.test(e)) {
    if (imagesSoFar >= MAX_IMAGES) throw new Error(`Up to ${MAX_IMAGES} pictures per message`);
    try {
      return [{ ...base(), type: 'image', dataUrl: await shrinkImage(file) }];
    } catch {
      throw new Error(`${name}: this browser can't open this picture. Save it as JPG or PNG and try again.`);
    }
  }

  // PDF
  if (type === 'application/pdf' || e === 'pdf') {
    const doc = await openPdf(file);
    const text = await pdfText(doc);
    if (text.replace(/\[Page \d+\]/g, '').trim().length > 20) {
      return asText(text, `PDF · ${plural(doc.numPages, 'page')}`);
    }
    // Scanned: send pictures of the first pages
    const room = MAX_IMAGES - imagesSoFar;
    if (room <= 0) throw new Error(`${name} is a scanned PDF, and this message already has ${MAX_IMAGES} pictures.`);
    const pages = await pdfPages(doc, room);
    return pages.map((dataUrl, i) => ({ ...base(), type: 'image', dataUrl, name: `${name} (page ${i + 1})` }));
  }

  try {
    if (e === 'docx' || e === 'docm' || e === 'dotx') return asText(await wordText(file), 'Word document');
    if (e === 'pptx' || e === 'pptm' || e === 'ppsx' || e === 'potx') { const r = await slidesText(file); return asText(r.text, r.info); }
    if (e === 'xlsx' || e === 'xlsm' || e === 'xltx') { const r = await sheetsText(file); return asText(r.text, r.info); }
    if (e === 'odt' || e === 'odp' || e === 'ods') { const r = await openDocText(file); return asText(r.text, r.info); }
    if (e === 'epub') { const r = await epubText(file); return asText(r.text, r.info); }
    if (e === 'zip') { const r = await zipText(file); return asText(r.text, r.info); }
  } catch (err) {
    if (/no text|no text or code/.test(err.message)) throw err;
    throw new Error(`${name} couldn't be read. It may be damaged or password-protected.`);
  }
  if (e === 'doc' || e === 'ppt' || e === 'xls') {
    throw new Error(`${name} is an old Office format. Save it as .${e}x or PDF, then attach it again.`);
  }
  if (e === 'rtf') return asText(rtfText(await file.text()), 'Rich text');
  if (e === 'ipynb') {
    try {
      const nb = JSON.parse(await file.text());
      const text = (nb.cells || []).map((c) => `[${c.cell_type}]\n${[].concat(c.source || []).join('')}`).join('\n\n');
      return asText(text, `Notebook · ${plural((nb.cells || []).length, 'cell')}`);
    } catch { /* read it as plain text below */ }
  }

  // Audio and video can't be read as text
  if (type.startsWith('audio/') || type.startsWith('video/')) {
    throw new Error(`${name}: audio and video can't be read yet. Attach a transcript or a screenshot instead.`);
  }

  // Anything else: read it if it's text (code, data, logs, any extension)
  const head = new Uint8Array(await file.slice(0, 8192).arrayBuffer());
  if (looksLikeText(head)) return asText(await file.text(), fmtSize(file.size));
  throw new Error(`${name}: this file type can't be read. Try a PDF, Office file, text, code or a picture.`);
}
