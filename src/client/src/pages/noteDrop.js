import { codeBlockOptions } from '@blocknote/code-block';
import { api } from '../lib/api.js';

/**
 * Dropping files on a note.
 *
 * Files whose content belongs IN the page are turned into blocks:
 *   Excel / CSV / OpenDocument sheets → tables · Word → its text and headings
 *   Markdown and text → paragraphs · code files → a code block in that language
 * Every other file (PDF, slides, ZIP, audio, video…) is stored with the page and shown as
 * a file, audio or video block. Pictures are made smaller and kept inside the page.
 */

const ext = (name) => (/\.([a-z0-9+#]+)$/i.exec(name || '')?.[1] || '').toLowerCase();
const TABLES = new Set(['xlsx', 'xlsm', 'ods', 'csv', 'tsv']);
const DOCS = new Set(['docx', 'md', 'markdown', 'txt']);

/** The code-block language for a file extension (".py" → python), or null */
export function languageFor(name) {
  const e = ext(name);
  if (!e || e === 'txt' || e === 'md') return null;
  for (const [id, lang] of Object.entries(codeBlockOptions.supportedLanguages)) {
    if (id === e || (lang.aliases || []).includes(e)) return id;
  }
  const more = { h: 'c', hpp: 'cpp', cc: 'cpp', kt: 'kotlin', kts: 'kotlin', yml: 'yaml', htm: 'html', mjs: 'javascript', cjs: 'javascript', zsh: 'bash', ps1: 'powershell', m: 'matlab' };
  return more[e] && codeBlockOptions.supportedLanguages[more[e]] ? more[e] : null;
}

/** True when the file's content is put into the page as blocks (instead of as a file) */
export const goesIntoPage = (file) => TABLES.has(ext(file.name)) || DOCS.has(ext(file.name)) || Boolean(languageFor(file.name));

/** A dropped file's content as editor blocks */
export async function fileToBlocks(file, editor) {
  const e = ext(file.name);
  if (TABLES.has(e)) {
    const { readTables, sheetsToBlocks } = await import('../lib/fileReaders.js');
    return sheetsToBlocks(await readTables(file));
  }
  if (e === 'docx') {
    const mammoth = (await import('mammoth/mammoth.browser.min.js')).default;
    const { value } = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
    return editor.tryParseHTMLToBlocks(value);
  }
  if (e === 'md' || e === 'markdown') return editor.tryParseMarkdownToBlocks(await file.text());
  if (e === 'txt') return (await file.text()).split(/\r?\n/).map((line) => ({ type: 'paragraph', content: line }));
  const language = languageFor(file.name);
  if (language) {
    if (file.size > 500_000) throw new Error(`${file.name} is too long for a code block. Drop a smaller file.`);
    return [{ type: 'codeBlock', props: { language }, content: (await file.text()).replace(/\r\n/g, '\n').replace(/\n$/, '') }];
  }
  return [];
}

/** Pictures are made smaller and kept inside the note */
async function pictureDataUrl(file) {
  if (file.size > 15 * 1048576) throw new Error('That picture is larger than 15 MB');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

/** BlockNote's upload: returns the address the block shows. Pictures stay in the page; other files are stored with it. */
export function makeUploader(noteId) {
  return async (file) => {
    if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
      try { return await pictureDataUrl(file); } catch (err) { if (/15 MB/.test(err.message)) throw err; /* a picture the browser can't open: store it as a file */ }
    }
    if (file.size > 10 * 1048576) throw new Error(`${file.name} is larger than 10 MB. Put big files in Materials and link them here.`);
    const form = new FormData();
    form.append('note', noteId);
    form.append('file', file, file.name);
    const { url } = await api.post('/note-files', form);
    return url;
  };
}

/** The block for a stored file: picture, video, audio or a file to open */
export function blockTypeFor(file) {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  return 'file';
}

/**
 * Puts files into the page after `anchor` (or at the end): content as blocks, other files stored with the page.
 * An empty line at the anchor is replaced. Returns the number of files added.
 */
export async function insertFiles(editor, files, { anchor, upload, notify }) {
  let at = anchor || editor.document.at(-1);
  let added = 0;
  for (const file of files.slice(0, 10)) {
    try {
      const blocks = goesIntoPage(file)
        ? await fileToBlocks(file, editor)
        : [{ type: blockTypeFor(file), props: { name: file.name, url: await upload(file) } }];
      if (!blocks.length) continue;
      const empty = at?.type === 'paragraph' && !at.content?.length && !at.children?.length;
      const inserted = empty ? editor.replaceBlocks([at], blocks).insertedBlocks : editor.insertBlocks(blocks, at, 'after');
      at = inserted?.at(-1) || at;
      added += 1;
    } catch (err) {
      notify?.(err.message || `${file.name} couldn't be added`);
    }
  }
  return added;
}

/** Opens the computer's file picker; resolves with the chosen files (none if cancelled) */
export function pickFiles() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.style.display = 'none';
    input.onchange = () => { resolve([...(input.files || [])]); input.remove(); };
    input.oncancel = () => { resolve([]); input.remove(); };
    document.body.appendChild(input);
    input.click();
  });
}
