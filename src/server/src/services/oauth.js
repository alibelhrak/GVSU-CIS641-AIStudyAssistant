/**
 * Tokens for AI apps connected over MCP (Claude, ChatGPT…). Access tokens are short JWTs for the /mcp endpoint only;
 * each names its grant, so disconnecting the app (or signing out everywhere) stops it at once.
 */
import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { OAuthGrant, User } from '../models/index.js';

export const ACCESS_SECONDS = 3600;
export const hash = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
export const secret = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const AUD = 'studypilot-mcp';

export const accessToken = (grant) => jwt.sign({ sub: String(grant.user), g: String(grant._id), scope: grant.scope, v: grant.v }, config.jwtSecret, { expiresIn: ACCESS_SECONDS, audience: AUD });

/** The public address of this server, as the app reached it (Render puts a proxy in front) */
export function baseUrl(req) {
  if (process.env.PUBLIC_URL) return process.env.PUBLIC_URL.replace(/\/+$/, '');
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
  return `${proto}://${req.get('x-forwarded-host') || req.get('host')}`;
}

// grants checked in the last 30 s (most calls then need no database read)
const seen = new Map();
export const forgetGrant = (id) => seen.delete(String(id));

/** { userId, scope, grantId } for a valid access token, or null */
export async function checkAccess(token) {
  let p;
  try { p = jwt.verify(token, config.jwtSecret, { audience: AUD }); } catch { return null; }
  const hit = seen.get(p.g);
  if (hit && Date.now() - hit.at < 30_000) return hit.ok ? { userId: p.sub, scope: p.scope, grantId: p.g } : null;
  const [grant, user] = await Promise.all([OAuthGrant.findById(p.g).select('user v refreshHash').lean().catch(() => null), User.findById(p.sub, 'tokenVersion').lean().catch(() => null)]);
  const ok = Boolean(grant && user && String(grant.user) === p.sub && grant.refreshHash && (user.tokenVersion || 0) === (grant.v || 0));
  seen.set(p.g, { ok, at: Date.now() });
  if (seen.size > 5000) seen.delete(seen.keys().next().value);
  if (ok) OAuthGrant.updateOne({ _id: p.g }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  return ok ? { userId: p.sub, scope: p.scope, grantId: p.g } : null;
}
