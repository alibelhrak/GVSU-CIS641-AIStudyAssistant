/**
 * Lecture audio → text → study notes.
 *
 * 1. ffmpeg turns any recording (phone .m4a, browser .webm, .mp3, .wav, video…) into small mono MP3
 *    pieces of 10 minutes (16 kHz, 32 kbps: about 2.4 MB each).
 * 2. Each piece is transcribed by Whisper on Groq when a Groq key is set (fast and free), otherwise by
 *    Gemini, which accepts audio in the same chat API. If one fails, the other is tried.
 * 3. The AI turns the transcript into structured notes (Markdown).
 */
import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { config } from '../config.js';
import { fetchLLM } from './llmGuard.js';
import { spread } from './aiJson.js';

const run = promisify(execFile);
const PIECE = 600;   // seconds per piece

async function ffmpegPath() {
  if (process.env.FFMPEG_PATH) return process.env.FFMPEG_PATH;
  try { const m = await import('ffmpeg-static'); if (m.default) return m.default; } catch { /* not installed */ }
  return 'ffmpeg';
}

/** Splits a recording into MP3 pieces in a new temporary folder. Returns { dir, pieces, seconds } */
export async function splitAudio(file) {
  const ff = await ffmpegPath();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lecture-'));
  try {
    await run(ff, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-b:a', '32k',
      '-f', 'segment', '-segment_time', String(PIECE), '-reset_timestamps', '1', path.join(dir, 'part%03d.mp3')], { timeout: 15 * 60_000, maxBuffer: 1 << 20 });
  } catch (err) {
    await fs.rm(dir, { recursive: true, force: true });
    throw new Error(/Invalid data|could not find codec|does not contain any stream/i.test(String(err.stderr || err.message)) ? 'This file has no audio the app can read. Try MP3, M4A, WAV or WebM.' : 'The recording could not be prepared. Try another file format.');
  }
  const pieces = (await fs.readdir(dir)).filter((f) => f.endsWith('.mp3')).sort().map((f) => path.join(dir, f));
  let seconds = 0;
  if (pieces.length) {
    const last = (await fs.stat(pieces.at(-1))).size;
    seconds = (pieces.length - 1) * PIECE + Math.round(last / 4000);   // 32 kbps = 4,000 bytes a second
  }
  return { dir, pieces, seconds };
}

const groq = () => {
  const cands = [{ url: config.llm.backup?.baseUrl, key: config.llm.backup?.apiKey }, { url: config.llm.baseUrl, key: config.llm.apiKey }];
  if (process.env.TRANSCRIBE_BASE_URL) cands.unshift({ url: process.env.TRANSCRIBE_BASE_URL, key: process.env.TRANSCRIBE_API_KEY });
  return cands.find((c) => c.url && c.key && (/groq\.com/.test(c.url) || c.url === process.env.TRANSCRIBE_BASE_URL));
};

async function whisper(file, lang) {
  const g = groq();
  if (!g) throw new Error('no whisper');
  const form = new FormData();
  form.append('file', new Blob([await fs.readFile(file)], { type: 'audio/mpeg' }), path.basename(file));
  form.append('model', process.env.TRANSCRIBE_MODEL || 'whisper-large-v3-turbo');
  form.append('response_format', 'json');
  form.append('temperature', '0');
  if (lang) form.append('language', lang);
  const res = await fetch(`${g.url.replace(/\/+$/, '')}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${g.key}` }, body: form, signal: AbortSignal.timeout(180_000) });
  if (!res.ok) throw new Error(`Whisper ${res.status}: ${(await res.text().catch(() => '')).slice(0, 200)}`);
  return String((await res.json())?.text || '').trim();
}

async function geminiAudio(file, lang) {
  const model = process.env.AUDIO_MODEL || config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw new Error('no AI');
  const data = (await fs.readFile(file)).toString('base64');
  // Straight to the main AI (the backup can't take audio); one retry when it is busy
  const send = () => fetch(`${config.llm.baseUrl}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(240_000),
    headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
    body: JSON.stringify({
      model, temperature: 0, max_tokens: 12000,
      messages: [{ role: 'user', content: [
        { type: 'text', text: `Transcribe this part of a university lecture word for word${lang ? ` (language: ${lang})` : ''}. Write only the transcript as plain text with paragraph breaks, no timestamps, no comments. If a part is silent or unclear, skip it.` },
        { type: 'input_audio', input_audio: { data, format: 'mp3' } },
      ] }],
    }),
  });
  let res = await send();
  if (res.status === 429 || res.status >= 500) { await new Promise((ok) => setTimeout(ok, 20_000)); res = await send(); }
  if (!res.ok) throw new Error(`AI ${res.status}`);
  const out = await res.json();
  return String(out?.choices?.[0]?.message?.content || '').trim();
}

/** One piece of audio → text (Whisper first when there is a Groq key, then Gemini) */
export async function transcribePiece(file, lang) {
  const order = groq() ? [whisper, geminiAudio] : [geminiAudio, whisper];
  let last;
  for (const fn of order) {
    try { const t = await fn(file, lang); if (t) return t; } catch (err) { last = err; }
  }
  throw new Error(last?.message?.startsWith('no ') ? 'Transcription is not set up on this server (it needs a Gemini or Groq key).' : 'The AI could not transcribe the audio right now. Try again later.');
}

const NOTES = `You turn a university lecture transcript into clear study notes for a student.
Write Markdown:
- Start with "## Summary" (3-5 sentences: what the lecture covered and why it matters).
- Then the lecture's main parts as "## " headings in the order taught, with bullet points: definitions, key ideas, steps, formulas (LaTeX between $…$), examples, and anything the lecturer stressed ("this will be on the exam", deadlines, assignments).
- Add "## Key terms" (term: short definition) and "## Questions to review" (5-8 questions a student should be able to answer).
- If the lecturer mentioned homework, readings or dates, add "## To do".
- Fix obvious speech-to-text mistakes using the context; don't invent content that wasn't said. Same language as the lecture.
Reply with the Markdown only.`;

export async function lectureNotes(transcript, title) {
  const model = config.llm.chatModel || config.llm.model;
  if (!config.llm.baseUrl || !model) throw new Error('The AI is not set up on this server');
  const user = `Lecture: ${title || 'Untitled'}\n\nTranscript:\n${spread(transcript, 150_000)}`;
  const res = await fetchLLM(`${config.llm.baseUrl}/chat/completions`, {
    method: 'POST', signal: AbortSignal.timeout(180_000),
    headers: { 'Content-Type': 'application/json', ...(config.llm.apiKey ? { Authorization: `Bearer ${config.llm.apiKey}` } : {}) },
    body: JSON.stringify({ model, temperature: 0.2, max_tokens: 8000, messages: [{ role: 'system', content: NOTES }, { role: 'user', content: user }] }),
  }, { shrinkForBackup: (msgs) => [msgs[0], { role: 'user', content: `Lecture: ${title || 'Untitled'}\n\nTranscript (parts):\n${spread(transcript, 12_000)}` }] });
  if (!res.ok) throw new Error(res.status === 429 ? 'The AI is busy. The transcript is saved; try making notes again in a minute.' : 'The AI could not write the notes. The transcript is saved; try again.');
  const out = await res.json();
  return String(out?.choices?.[0]?.message?.content || '').replace(/^```(?:markdown|md)?\s*|\s*```$/g, '').trim();
}
