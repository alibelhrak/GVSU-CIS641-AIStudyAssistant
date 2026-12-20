/**
 * POST /api/client-errors  { kind, message, stack?, where?, status? }
 * The browser reports a crash in the page or a save that failed (lib/errorReport.js).
 * Login is optional (a crash on the sign-in page counts too). 30 reports an hour per address.
 */
import { Router } from 'express';
import { userFromToken } from '../middleware/auth.js';
import { reportError } from '../services/alerts.js';
import { h } from '../middleware/error.js';

const r = Router();
const seen = new Map();   // ip -> [times]

r.post('/', h(async (req, res) => {
  const ip = req.ip || 'x';
  const now = Date.now();
  const times = (seen.get(ip) || []).filter((t) => now - t < 3600_000);
  if (times.length >= 30) return res.status(202).json({ ok: false });
  seen.set(ip, [...times, now]);
  if (seen.size > 5000) seen.clear();
  const b = req.body || {};
  const message = String(b.message || '').trim();
  if (!message) return res.status(202).json({ ok: false });
  const header = req.headers.authorization || '';
  const user = header.startsWith('Bearer ') ? await userFromToken(header.slice(7)).catch(() => null) : null;
  const kind = String(b.kind || 'crash').replace(/[^a-z-]/g, '').slice(0, 20);
  await reportError({
    source: 'browser',
    message: `${kind === 'save' ? 'Save failed: ' : kind === 'live' ? 'Live editing: ' : ''}${message}`.slice(0, 600),
    stack: String(b.stack || '').slice(0, 4000),
    where: String(b.where || '').slice(0, 300),
    status: Number.isFinite(Number(b.status)) ? Number(b.status) : undefined,
    userId: user?._id || user?.id,
  });
  res.status(202).json({ ok: true });
}));

export default r;
