/**
 * Error alerts: problems in the app are saved (ErrorLog, grouped so the same problem is one row with a
 * count) and emailed to the app owner, so they are known before students lose work.
 *
 *  - server: unexpected 500 errors and crashes (middleware/error.js, index.js)
 *  - browser: crashes in the page and failed saves (POST /api/client-errors, lib/errorReport.js)
 *
 * Email: ALERT_EMAIL, or REPORT_EMAIL / MAIL_FROM. At most one email an hour: the first problem is
 * sent at once, the next ones wait and go together. Rows older than 30 days are removed.
 */
import crypto from 'node:crypto';
import { config } from '../config.js';
import { ErrorLog } from '../models/index.js';
import { sendMail } from './mailer.js';

const HOUR = 3600_000;
const to = () => process.env.ALERT_EMAIL || config.reportEmail;
let lastEmail = 0;
let timer = null;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** The same problem gives the same key (ids, numbers and long tokens are ignored) */
export function fingerprint(source, message, where = '') {
  const norm = (s) => String(s || '').replace(/[0-9a-f]{24}/gi, ':id').replace(/\d+/g, 'N').replace(/\s+/g, ' ').slice(0, 300);
  const place = norm(where).replace(/\?.*$/, '');
  return crypto.createHash('sha1').update(`${source}|${norm(message)}|${place}`).digest('hex');
}

export async function reportError({ source, message, stack = '', where = '', status, userId }) {
  try {
    const key = fingerprint(source, message, where);
    const set = { source, message: String(message || 'Unknown error').slice(0, 600), stack: String(stack || '').slice(0, 4000), where: String(where || '').slice(0, 300), last: new Date() };
    if (status) set.status = status;
    await ErrorLog.updateOne({ key }, {
      $set: set, $inc: { count: 1 },
      ...(userId ? { $addToSet: { users: String(userId) } } : {}),
      $setOnInsert: { key, emailedCount: 0 },
    }, { upsert: true });
    if (userId) await ErrorLog.updateOne({ key, 'users.20': { $exists: true } }, { $push: { users: { $each: [], $slice: -20 } } });
    schedule();
  } catch (err) {
    console.warn('Error alerts: could not save a problem:', err.message);   // never let reporting break the app
  }
}

function schedule() {
  if (timer || !to()) return;
  const wait = Math.max(0, lastEmail + HOUR - Date.now());
  timer = setTimeout(() => { timer = null; sendDigest().catch((err) => console.warn('Error alerts: email failed:', err.message)); }, wait + 5000);
  timer.unref?.();
}

/** Emails the problems that are new or happened again since the last email */
export async function sendDigest() {
  const fresh = (await ErrorLog.find({}).sort({ last: -1 }).limit(200).lean()).filter((e) => e.count > (e.emailedCount || 0)).slice(0, 25);
  if (!fresh.length || !to()) return 0;
  lastEmail = Date.now();
  const site = config.appUrl || '';
  const rows = fresh.map((e) => {
    const n = e.count - (e.emailedCount || 0);
    return { e, n, line: `${e.source === 'server' ? 'Server' : 'Browser'}${e.status ? ` ${e.status}` : ''}: ${e.message}${e.where ? `  (${e.where})` : ''}  ×${n}${e.users?.length ? `, ${e.users.length} student${e.users.length === 1 ? '' : 's'}` : ''}` };
  });
  const subject = `StudyPilot: ${fresh.length} problem${fresh.length === 1 ? '' : 's'} in the app`;
  const text = `${rows.map((r) => `- ${r.line}`).join('\n')}\n\nDetails are in the ErrorLog collection of the database, and in the Render logs.${site ? `\n${site}` : ''}`;
  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:14px;color:#222;max-width:680px">
<h2 style="font-size:18px;margin:0 0 6px">${esc(subject)}</h2>
<p style="color:#666;margin:0 0 14px">Since the last alert. The same problem is counted once with how many times it happened.</p>
${rows.map(({ e, n }) => `<div style="border:1px solid #e5e5e5;border-radius:10px;padding:10px 12px;margin:0 0 10px">
<div style="font-size:12px;color:${e.source === 'server' ? '#b91c1c' : '#b45309'};font-weight:600">${e.source === 'server' ? 'SERVER' : 'BROWSER'}${e.status ? ` · ${e.status}` : ''} · ×${n}${e.users?.length ? ` · ${e.users.length} student${e.users.length === 1 ? '' : 's'}` : ''}</div>
<div style="font-weight:600;margin:3px 0">${esc(e.message)}</div>
${e.where ? `<div style="color:#666;font-size:12px">${esc(e.where)}</div>` : ''}
${e.stack ? `<pre style="white-space:pre-wrap;font-size:11px;color:#555;background:#f7f7f7;border-radius:6px;padding:6px 8px;margin:6px 0 0">${esc(e.stack.split('\n').slice(0, 6).join('\n'))}</pre>` : ''}
</div>`).join('')}
<p style="color:#888;font-size:12px">You get at most one of these emails an hour. Set ALERT_EMAIL on Render to send them somewhere else.</p></div>`;
  await sendMail({ to: to(), subject, text, html });
  await Promise.all(fresh.map((e) => ErrorLog.updateOne({ _id: e._id }, { $set: { emailedCount: e.count } })));
  return fresh.length;
}

export const purgeOldErrors = () => ErrorLog.deleteMany({ last: { $lt: new Date(Date.now() - 30 * 86400_000) } });

/** Server crashes outside a request */
export function watchProcess() {
  process.on('unhandledRejection', (err) => { console.error('Unhandled rejection:', err); reportError({ source: 'server', message: `Unhandled: ${err?.message || err}`, stack: err?.stack }); });
  process.on('uncaughtException', (err) => {
    console.error('Uncaught exception:', err);
    reportError({ source: 'server', message: `Crash: ${err?.message || err}`, stack: err?.stack }).finally(() => sendDigest().catch(() => {}).finally(() => process.exit(1)));
  });
}
