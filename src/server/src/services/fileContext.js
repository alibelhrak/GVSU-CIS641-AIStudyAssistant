/**
 * Long files in Ask AI (PDFs, slides, Word, Excel…), like ChatGPT.
 *
 * The browser reads the whole file as text (up to about 250 pages). A free AI plan can't take all of it
 * with every question, so the server picks the parts that matter:
 *  - a file that fits is sent whole;
 *  - a question about one thing ("what is mutation testing?", "explain slide 12") gets the most relevant
 *    passages (a BM25 search over ~1,800-character pieces), plus the start of each file and any page or
 *    slide it names;
 *  - a question about the whole file ("summarize", "quiz me", "main points") gets pieces spread evenly
 *    through it, so every part is covered.
 * Every piece keeps its page or slide number, so the AI can say where an answer comes from.
 */

const CHUNK = 1800;
const STOP = new Set(('a an and are as at be but by can do does for from has have how i if in into is it its me my of on or our so '
  + 'that the their them then there these they this to was we what when where which who why will with you your about explain tell '
  + 'please file document pdf slide slides page pages le la les de des du et un une el los las y en que').split(' '));

export const words = (s) => (String(s).toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 1 && !STOP.has(w));

/** Splits a file's text into pieces of about CHUNK characters, each labelled with its page or slide */
export function chunkFile(file, fileIndex) {
  const out = [];
  let label = '';
  let buf = '';
  let bufLabel = '';
  const flush = () => {
    if (buf.trim()) out.push({ file: fileIndex, pos: out.length, label: bufLabel, text: buf.trim() });
    buf = ''; bufLabel = label;
  };
  for (const para of String(file.text).split(/\n(?=\s*\[(?:Page|Slide) \d+\])|\n{2,}/)) {
    const m = /\[(Page|Slide) (\d+)\]/.exec(para);
    if (m) label = `${m[1]} ${m[2]}`;
    if (!buf) bufLabel = label;
    if (buf.length + para.length > CHUNK && buf) flush();
    if (para.length > CHUNK * 1.5) {
      // A very long paragraph (a PDF page without blank lines): cut it into pieces
      for (let i = 0; i < para.length; i += CHUNK) { buf = para.slice(i, i + CHUNK); bufLabel = label; flush(); }
    } else {
      buf += (buf ? '\n\n' : '') + para;
    }
  }
  flush();
  return out;
}

const WHOLE = /(summar|résum|resum|overview|outline|main (points|ideas|topics)|key (points|ideas|takeaways|concepts)|tl;?dr|whole|entire|all (the )?(slides|pages|chapters|sections)|every (slide|page|section)|quiz me|flash ?cards?|study guide|practice questions|cheat ?sheet|what is (this|the) (file|document|pdf|deck|presentation) about|go through)/i;

/** The pages or slides a question names: "slide 12", "page 3", "pages 4-6" */
function namedPlaces(q) {
  const out = new Set();
  for (const m of String(q).matchAll(/\b(page|slide|p\.)\s*(\d{1,4})(?:\s*(?:-|–|to)\s*(\d{1,4}))?/gi)) {
    const kind = m[1].toLowerCase().startsWith('s') ? 'Slide' : 'Page';
    const a = Number(m[2]); const b = Math.min(Number(m[3] || a), a + 5);
    for (let n = a; n <= b; n += 1) out.add(`${kind} ${n}`);
  }
  return out;
}

/** BM25 scores of every piece for the question */
export function score(chunks, query) {
  const q = [...new Set(words(query))];
  if (!q.length) return chunks.map(() => 0);
  const docs = chunks.map((c) => words(c.text));
  const avg = docs.reduce((n, d) => n + d.length, 0) / Math.max(1, docs.length);
  const df = new Map(q.map((t) => [t, docs.filter((d) => d.includes(t)).length]));
  return docs.map((d) => {
    const tf = new Map();
    for (const w of d) if (df.has(w)) tf.set(w, (tf.get(w) || 0) + 1);
    let s = 0;
    for (const t of q) {
      const f = tf.get(t) || 0;
      if (!f) continue;
      const idf = Math.log(1 + (chunks.length - df.get(t) + 0.5) / (df.get(t) + 0.5));
      s += idf * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * d.length / avg));
    }
    return s;
  });
}

/**
 * The text of the student's files to send with this question, within `budget` characters.
 * files: [{ name, text, info }]. Returns '' when there are no files.
 */
export function buildFileContext(files, query, budget = 60000) {
  const list = files.filter((f) => f?.text?.trim());
  if (!list.length) return '';
  const total = list.reduce((n, f) => n + f.text.length, 0);
  const head = (f, note) => `--- File: ${f.name}${f.info ? ` (${f.info})` : ''}${note ? ` · ${note}` : ''} ---`;
  if (total <= budget) {
    return list.map((f) => `${head(f, 'complete')}\n${f.text}\n--- End of ${f.name} ---`).join('\n\n');
  }

  const chunks = list.flatMap((f, i) => chunkFile(f, i));
  const avg = chunks.reduce((n, c) => n + c.text.length, 0) / chunks.length + 40;
  const picked = new Set();
  let used = 0;
  const take = (c) => {
    if (picked.has(c) || used + c.text.length > budget) return false;
    picked.add(c); used += c.text.length + 40;
    return true;
  };
  // The start of each file (title, contents), and any page or slide the question names
  for (const [i] of list.entries()) take(chunks.find((c) => c.file === i));
  const places = namedPlaces(query);
  if (places.size) for (const c of chunks) if (places.has(c.label)) take(c);

  let mode;
  if (WHOLE.test(query)) {
    // Spread evenly through every file, in proportion to its size
    mode = 'pieces spread evenly through the file';
    const n = Math.max(1, Math.floor((budget - used) / avg));
    const step = chunks.length / n;
    for (let k = 0; k < n; k += 1) take(chunks[Math.min(chunks.length - 1, Math.floor(k * step + step / 2))]);
  } else {
    mode = 'the parts most relevant to the question';
    const s = score(chunks, query);
    const order = chunks.map((c, k) => [c, s[k]]).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    for (const [c] of order) {
      take(c);
      // the next piece too, so an answer that runs over a piece boundary isn't cut
      const next = chunks.find((x) => x.file === c.file && x.pos === c.pos + 1);
      if (next) take(next);
      if (used > budget - 400) break;
    }
    // Nothing matched (a vague follow-up): fall back to an even spread
    if (!order.length) {
      const n = Math.max(1, Math.floor((budget - used) / avg));
      const step = chunks.length / n;
      for (let k = 0; k < n; k += 1) take(chunks[Math.min(chunks.length - 1, Math.floor(k * step))]);
    }
  }

  return list.map((f, i) => {
    const mine = chunks.filter((c) => c.file === i);
    const shown = mine.filter((c) => picked.has(c));
    if (shown.length === mine.length) return `${head(f, 'complete')}\n${f.text}\n--- End of ${f.name} ---`;
    let last = -1;
    const body = shown.map((c) => {
      const gap = c.pos !== last + 1 ? '[…]\n' : '';
      last = c.pos;
      return `${gap}${c.label && !c.text.startsWith(`[${c.label}]`) ? `(${c.label}) ` : ''}${c.text}`;
    }).join('\n\n');
    return `${head(f, `long file: showing ${shown.length} of ${mine.length} parts, ${mode}`)}\n${body}${last < mine.length - 1 ? '\n[…]' : ''}\n--- End of ${f.name} ---`;
  }).join('\n\n');
}
