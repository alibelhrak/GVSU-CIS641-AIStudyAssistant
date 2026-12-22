/**
 * POST /api/contact — the "Contact us" form (pages/Contact.jsx). Anyone can send one, signed in or not.
 * The message is emailed to the owner (REPORT_EMAIL on Render), whose address is never shown on the site.
 * Replies go to the sender's address (Reply-To in the email text).
 */
import { Router } from 'express';
import { config } from '../config.js';
import { sendMail } from '../services/mailer.js';
import { HttpError } from '../middleware/error.js';

const r = Router();
const hits = new Map();
const TOPICS = ['Question', 'Problem with the app', 'Privacy or my data', 'Copyright', 'Report content', 'Idea or feedback'];
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i;

r.post('/', async (req, res, next) => {
  try {
    const ip = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 3_600_000);
    if (list.length >= 5) throw new HttpError(429, 'You sent several messages already. Please try again in an hour.');
    const b = req.body || {};
    if (b.website) return res.json({ ok: true });                 // a hidden field only bots fill in
    const name = String(b.name || '').trim().slice(0, 100);
    const email = String(b.email || '').trim().slice(0, 200);
    const topic = TOPICS.includes(b.topic) ? b.topic : 'Question';
    const message = String(b.message || '').trim().slice(0, 5000);
    if (!EMAIL.test(email)) throw new HttpError(400, 'Enter your email address, so we can answer you');
    if (message.length < 10) throw new HttpError(400, 'Write a little more, so we can help');
    if (!config.reportEmail) throw new HttpError(503, 'Messages can’t be sent right now. Please try again later.');
    list.push(now); hits.set(ip, list);
    if (hits.size > 5000) hits.clear();
    await sendMail({
      to: config.reportEmail,
      subject: `StudyPilot · ${topic}${name ? ` from ${name}` : ''}`,
      text: `${message}\n\n— ${name || 'No name given'} <${email}>\nTopic: ${topic}${req.userId ? `\nSigned in (account ${req.userId})` : ''}\n\nReply to: ${email}`,
    });
    res.json({ ok: true });
  } catch (err) { next(err); }
});

export default r;
