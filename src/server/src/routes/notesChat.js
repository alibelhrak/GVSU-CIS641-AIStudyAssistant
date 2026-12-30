/**
 * Notes AI chat: the panel on the right of a note, like Notion AI.
 *
 * The browser sends the conversation and the page as a list of blocks, each with its id and its Markdown.
 * The model answers in words and can change the page with tools (edit, insert, delete a block, or rewrite
 * the page). The server checks every change and passes it on to the browser, which applies it to the
 * editor right away and keeps a copy of the page from before, so the student can Undo.
 *
 * The answer is sent as one JSON object per line:
 *   {"t":"text","v":"..."}                     words of the answer
 *   {"t":"edit","op":{...},"label":"..."}      a change to apply to the page
 *   {"t":"error","v":"..."}                    a problem after the answer started
 */
import { config, chatEnabled } from '../config.js';
import { HttpError } from '../middleware/error.js';
import { cleanAttachments, withFiles, thinkFilter } from './chat.js';
import { fetchLLM, isGarbled } from '../services/llmGuard.js';
import { langOf, replyIn, LANG_NAMES } from '../i18n.js';

const MAX_PAGE = 16000;        // characters of the page sent to the model
const MAX_MESSAGES = 16;

const SYSTEM = `You are Notes AI, the assistant inside a student's notes page in the AI Study Assistant app (like Notion AI).
You can answer questions about the page, explain, quiz, brainstorm, and you can CHANGE THE PAGE with your tools.

THE PAGE is given as blocks: "[id] markdown". Use the ids exactly as given.
- edit_block: replace one block with new Markdown (can be several blocks).
- insert_blocks: add new Markdown after a block id, or at "START" or "END".
- delete_block: remove a block.
- replace_page: rewrite the whole page. Only when the student asks to rewrite or reorganize everything, and only for
  short pages: it must keep ALL the content (never drop sections). For a long page, or to clean up tables, change the
  blocks one at a time with edit_block instead.
Rules:
- Only change the page when the student asks you to write, add, fix, format, translate, reorganize or remove something.
  For questions, just answer in the chat.
- Prefer small, precise edits to the blocks that need them. Keep everything else as it is.
- Big tables: insert them in parts, one insert_blocks call per table or about 40 rows, so no call gets too long.
- TABLES on the page are shown as "(table …)" plus their first rows. To color, bold, align or merge cells, set column
  widths, make a header row, or change the text of some cells, use edit_table with the table's id. Never rewrite a
  table with edit_block to style it (Markdown has no colors, and a long table is only partly shown).
  Rows and columns count from 0; row 0 is the first (header) row. Colors: gray, brown, red, orange, yellow, green,
  blue, purple, pink, or default to remove a color. When the student asks to "make it look nice" or "color it",
  choose a clear style yourself: e.g. a blue header row with bold text, light zebra rows (gray), and bold group rows.
- Write Markdown: # headings, - bullets, 1. lists, - [ ] to-dos, **bold**, tables, > quotes, \`\`\` code.
- Code goes in a fenced block with its language after the backticks (\`\`\`python, \`\`\`java, \`\`\`sql ...) so it is highlighted.
  For math use plain text (x^2, sqrt(x), sum over i) because the editor has no equation blocks.
- After changing the page, answer with one or two sentences saying what you changed. Do not repeat the new text.
- Answer in the student's language. Be accurate; say so when you are not sure.`;

const COLORS = ['default', 'gray', 'brown', 'red', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink'];
const STYLE_PROPS = {
  background: { type: 'string', enum: COLORS }, text_color: { type: 'string', enum: COLORS },
  bold: { type: 'boolean' }, align: { type: 'string', enum: ['left', 'center', 'right'] },
};

const TOOLS = [
  { type: 'function', function: { name: 'edit_block', description: 'Replace one block of the page with new Markdown.',
    parameters: { type: 'object', properties: { id: { type: 'string' }, markdown: { type: 'string' } }, required: ['id', 'markdown'] } } },
  { type: 'function', function: { name: 'insert_blocks', description: 'Insert new Markdown after a block, or at START or END of the page.',
    parameters: { type: 'object', properties: { after: { type: 'string', description: 'A block id, "START" or "END"' }, markdown: { type: 'string' } }, required: ['after', 'markdown'] } } },
  { type: 'function', function: { name: 'delete_block', description: 'Remove one block from the page.',
    parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } } },
  { type: 'function', function: { name: 'edit_table', description: 'Format or change a table: colors, bold, alignment, merged cells, header row, column widths, cell text.',
    parameters: { type: 'object', properties: {
      id: { type: 'string', description: 'The table block id' },
      header_row: { type: 'boolean', description: 'Make row 0 a header row (true) or a normal row (false)' },
      header: { type: 'object', description: 'Style of row 0', properties: STYLE_PROPS },
      zebra: { type: 'array', items: { type: 'string', enum: COLORS }, description: 'Background colors repeated over the rows after the header, e.g. ["default","gray"]' },
      rows: { type: 'array', items: { type: 'object', properties: { row: { type: 'integer' }, ...STYLE_PROPS }, required: ['row'] } },
      columns: { type: 'array', items: { type: 'object', properties: { col: { type: 'integer' }, width: { type: 'integer', description: 'pixels, 60-600' }, ...STYLE_PROPS }, required: ['col'] } },
      cells: { type: 'array', items: { type: 'object', properties: { row: { type: 'integer' }, col: { type: 'integer' }, text: { type: 'string' }, ...STYLE_PROPS }, required: ['row', 'col'] } },
      merge: { type: 'array', items: { type: 'object', properties: { row: { type: 'integer' }, from_col: { type: 'integer' }, to_col: { type: 'integer' } }, required: ['row', 'from_col', 'to_col'] }, description: 'Merge cells across one row' },
    }, required: ['id'] } } },
  { type: 'function', function: { name: 'replace_page', description: 'Rewrite the whole page with new Markdown.',
    parameters: { type: 'object', properties: { markdown: { type: 'string' } }, required: ['markdown'] } } },
];

const short = (s, n = 48) => { const t = String(s || '').replace(/[#*_>`|-]+/g, ' ').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n)}…` : t; };

export default async function notesChat(req, res) {
  if (!chatEnabled()) throw new HttpError(503, 'The AI is not set up yet. The server needs LLM_BASE_URL, LLM_API_KEY and LLM_MODEL.');
  const b = req.body || {};
  const title = typeof b.title === 'string' ? b.title.slice(0, 200) : '';
  // The page: [{ id, md }]
  const blocks = (Array.isArray(b.blocks) ? b.blocks : [])
    .filter((x) => typeof x?.id === 'string' && /^[\w-]{1,64}$/.test(x.id) && typeof x.md === 'string')
    .slice(0, 400);
  const ids = new Map(blocks.map((x) => [x.id, x.md]));
  const tables = new Map(blocks.filter((x) => x.table).map((x) => [x.id, { partial: Boolean(x.partial) }]));
  const pageLength = blocks.reduce((n, x) => n + x.md.trim().length, 0);
  let pageText = '';
  let cut = false;
  let rest = '';
  for (const x of blocks) {
    const line = `[${x.id}] ${x.md.trim() || '(empty)'}\n`;
    if (!cut && pageText.length + line.length <= MAX_PAGE) { pageText += line; continue; }
    cut = true;
    if (x.table) tables.get(x.id).partial = true;   // its rows were not shown
    // Past the limit: tables and headings still get one line each, so the model can find and format them
    const first = x.md.trim().split('\n')[0];
    if ((x.table || /^#{1,3} /.test(first)) && rest.length < 4000) rest += `[${x.id}] ${first.slice(0, 160)}${x.table ? ' (rows not shown)' : ''}\n`;
  }
  if (rest) pageText += `\nFURTHER DOWN THE PAGE (only headings and tables are listed):\n${rest}`;

  const messages = (Array.isArray(b.messages) ? b.messages : [])
    .filter((m) => m?.role === 'user' || m?.role === 'assistant')
    .map((m) => ({ role: m.role, content: typeof m.content === 'string' ? m.content.slice(0, 6000) : '',
      attachments: m.role === 'user' ? cleanAttachments(m.attachments) : [] }))
    .filter((m) => m.content.trim() || m.attachments.length)
    .slice(-MAX_MESSAGES);
  if (!messages.length || messages.at(-1).role !== 'user') throw new HttpError(400, 'Type a message first');
  // Attached files stay available for the whole conversation (the parts that matter for each question)
  const { apiMessages, shrink } = withFiles(messages, 30000, 8000);
  const hasImages = apiMessages.some((m) => Array.isArray(m.content));
  if (hasImages && !config.llm.visionModel) throw new HttpError(400, 'Reading pictures is not set up yet (the server needs VISION_MODEL). Files and text work without it.');
  const model = hasImages ? config.llm.visionModel : config.llm.chatModel;
  const convo = [
    { role: 'system', content: `${SYSTEM}${replyIn(langOf(req))}${langOf(req) !== 'en' ? `Text you write into the page follows the page's own language; on an empty page use ${LANG_NAMES[langOf(req)]}.\n` : ''}\n\nPAGE TITLE: ${title || 'Untitled'}\nTHE PAGE${cut ? ' (only the first part fits; the rest is not shown)' : ''}:\n${pageText || '(the page is empty; use insert_blocks with after "START")'}${cut ? '\n\nThis page is too long to rewrite at once: do NOT use replace_page; change the blocks you need with edit_block.' : ''}` },
    ...apiMessages,
  ];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 240000);
  res.on('close', () => controller.abort());
  let started = false;
  const send = (obj) => {
    if (!started) {
      res.status(200).set({ 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      started = true;
    }
    res.write(`${JSON.stringify(obj)}\n`);
  };
  let explained = false;   // a message about a problem was already sent
  const fail = (status, message) => { if (!started) throw new HttpError(status, message); explained = true; send({ t: 'error', v: message }); };

  async function ask(withTools) {
    let upstream;
    try {
      upstream = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
        body: JSON.stringify({ model, stream: true, temperature: 0.3, max_tokens: 4000, messages: convo,
          ...(withTools ? { tools: TOOLS, tool_choice: 'auto' } : {}) }),
      }, { shrinkForBackup: shrink, onWait: (ms) => send({ t: 'status', v: `The AI service is busy (free plan limit). Continuing in ${Math.ceil(ms / 1000)} s…` }) });
    } catch (err) {
      if (err.name === 'AbortError') return null;
      fail(502, 'Could not reach the AI service. Try again in a moment.');
      return null;
    }
    if (upstream.ok && upstream.body) return upstream;
    const detail = await upstream.text().catch(() => '');
    if (withTools && upstream.status === 400 && /tool|function/i.test(detail)) return ask(false);
    console.warn('Notes chat: LLM responded', upstream.status, detail.slice(0, 300));
    fail(502, upstream.status === 429 ? 'The AI is busy right now (rate limit). Wait a few seconds and try again.'
      : upstream.status === 413 ? 'This page (with its files) is too long for the AI at once. Ask about one section, or attach a shorter file.'
        : upstream.status === 503 ? "The AI is overloaded right now (high demand). Wait a minute and try again." : 'The AI service returned an error. Try again in a moment.');
    return null;
  }

  /** Checks one change and sends it to the browser. Returns what the model is told. */
  function apply(name, rawArgs) {
    let a;
    try { a = JSON.parse(rawArgs || '{}'); } catch { return { ok: false, error: 'The arguments were not valid JSON.' }; }
    const md = typeof a.markdown === 'string' ? a.markdown.slice(0, 30000) : '';
    const known = (id) => ids.has(id);
    if (name === 'edit_table') {
      if (!tables.has(a.id)) return { ok: false, error: `No table with id "${a.id}". Use the id of a "(table …)" block.` };
      const { id, ...spec } = a;
      send({ t: 'edit', op: { type: 'table', id, spec }, label: 'Formatted the table' });
      return { ok: true };
    }
    if (name === 'edit_block') {
      if (!known(a.id)) return { ok: false, error: `No block with id "${a.id}".` };
      if (tables.get(a.id)?.partial) return { ok: false, error: 'Refused: you only see the first rows of this table, so rewriting it would lose rows. Use edit_table to style it or change cells.' };
      send({ t: 'edit', op: { type: 'edit', id: a.id, markdown: md }, label: `Edited "${short(ids.get(a.id))}"`, before: ids.get(a.id).slice(0, 600) });
      return { ok: true };
    }
    if (name === 'insert_blocks') {
      const after = a.after === 'START' || a.after === 'END' || known(a.after) ? a.after : 'END';
      if (!md.trim()) return { ok: false, error: 'Nothing to insert.' };
      const where = after === 'START' ? 'at the top' : after === 'END' ? 'at the end' : `after "${short(ids.get(after), 30)}"`;
      send({ t: 'edit', op: { type: 'insert', after, markdown: md }, label: `Added ${short(md, 34) || 'blocks'} ${where}` });
      return { ok: true };
    }
    if (name === 'delete_block') {
      if (!known(a.id)) return { ok: false, error: `No block with id "${a.id}".` };
      send({ t: 'edit', op: { type: 'delete', id: a.id }, label: `Removed "${short(ids.get(a.id))}"`, before: ids.get(a.id).slice(0, 600) });
      ids.delete(a.id);
      return { ok: true };
    }
    if (name === 'replace_page') {
      if (!md.trim()) return { ok: false, error: 'The new page is empty.' };
      // Safety: never let a rewrite lose content. A page the model could not see in full, or a "rewrite" much
      // shorter than the page, would delete the student's work, so it is refused and the model edits blocks instead.
      if (cut || [...tables.values()].some((t) => t.partial)) return { ok: false, error: 'Refused: this page is too long to rewrite at once and you only saw part of it. Use edit_block on the blocks that need changes.' };
      if (pageLength > 600 && md.trim().length < pageLength * 0.6) {
        return { ok: false, error: `Refused: the new page (${md.trim().length} characters) is much shorter than the current one (${pageLength}), so content would be lost. Keep all the content, or use edit_block on the blocks that need changes.` };
      }
      send({ t: 'edit', op: { type: 'page', markdown: md }, label: 'Rewrote the page' });
      return { ok: true };
    }
    return { ok: false, error: `Unknown tool ${name}` };
  }

  try {
    let wroteText = false;
    let garbled = false;
    let edits = 0;
    let streamError = '';
    let lastFinish = '';
    for (let round = 0; round < 6 && !garbled; round += 1) {
      const upstream = await ask(true);
      if (!upstream) break;
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      const visible = thinkFilter();
      const calls = [];
      let finish = '';
      let text = '';
      let sent = 0;
      let buffer = '';
      const emit = (piece) => {
        if (!piece || garbled) return;
        if (!text && wroteText) { send({ t: 'text', v: '\n\n' }); sent += 2; }
        text += piece;
        wroteText = true;
        sent += piece.length;
        send({ t: 'text', v: piece });
        if (isGarbled(text)) { garbled = true; send({ t: 'cut', n: sent }); reader.cancel().catch(() => {}); }
      };
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ done: true }));
        if (done || garbled) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop();
        for (const line of lines) {
          const data = line.trim().startsWith('data:') ? line.trim().slice(5).trim() : '';
          if (!data || data === '[DONE]') continue;
          let delta;
          try {
            const obj = JSON.parse(data);
            // The AI service can report a failure inside the stream (for example a tool call it could not finish)
            if (obj.error) { streamError = obj.error.message || obj.error.code || 'error'; continue; }
            const ch = obj.choices?.[0]; delta = ch?.delta; if (ch?.finish_reason) finish = ch.finish_reason;
          } catch { continue; }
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
      lastFinish = finish;
      if (garbled) break;
      const todo = calls.filter((c) => c?.name).slice(0, 40);
      if (!todo.length) break;
      // The answer hit the length limit: its changes may be cut off half-way, so none of them is applied
      if (finish === 'length') {
        explained = true;
        send({ t: 'text', v: `${wroteText ? '\n\n' : ''}_The change was too long to finish, so I did not apply it. Ask for one section at a time (for example "clean up the first table")._` });
        break;
      }
      convo.push({ role: 'assistant', content: text || null,
        tool_calls: todo.map((c, k) => ({ id: c.id || `call_${round}_${k}`, type: 'function', function: { name: c.name, arguments: (c.args || '').length > 1500 ? JSON.stringify({ note: `(${c.name} with ${c.args.length} characters of Markdown, already sent)` }) : (c.args || '{}') }, ...(c.extra ? { extra_content: c.extra } : {}) })) });
      for (const [k, c] of todo.entries()) {
        const result = apply(c.name, c.args);
        if (result.ok) edits += 1;
        convo.push({ role: 'tool', tool_call_id: c.id || `call_${round}_${k}`, content: JSON.stringify(result) });
      }
    }
    if (garbled) send({ t: 'text', v: edits ? `Done. I made ${edits} change${edits > 1 ? 's' : ''} to the page (see the steps above).` : '_The answer came out garbled, so I stopped it. Please try again._' });
    if (streamError) console.warn('Notes chat: the AI stopped with an error:', String(streamError).slice(0, 300));
    if (!wroteText && !edits && !garbled && !explained && !controller.signal.aborted) {
      console.warn('Notes chat: empty answer', { finish: lastFinish, error: String(streamError).slice(0, 120) });
      send({ t: 'text', v: streamError || lastFinish === 'length'
        ? '_This was too much for the AI to write at once, so it stopped. Ask for one part at a time. To copy a table from an Excel or CSV file exactly, use **Insert as table** on the file._'
        : '_The AI gave an empty answer. Please try again._' });
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err.name !== 'AbortError') { console.warn('Notes chat: stream stopped:', err.message); fail(502, 'The answer was cut off. Please try again.'); }
  } finally {
    clearTimeout(timer);
    if (started || controller.signal.aborted) res.end();
  }
}
