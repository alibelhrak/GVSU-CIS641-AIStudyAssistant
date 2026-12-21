/**
 * Sign-in for AI apps that connect over MCP (Claude, ChatGPT, …), as OAuth 2.1:
 *   discovery     GET  /.well-known/oauth-protected-resource[/mcp], /.well-known/oauth-authorization-server
 *   registration  POST /api/oauth/register   (dynamic client registration, RFC 7591)
 *   consent page  GET  /oauth/authorize      (a page of the React app: the student signs in and presses Allow)
 *                 POST /api/oauth/approve    (signed in: returns where to send the browser back to)
 *   tokens        POST /api/oauth/token      (authorization_code with PKCE S256, refresh_token with rotation)
 *   revoke        POST /api/oauth/revoke
 *   settings      GET/DELETE /api/oauth/grants   (the "Connected AI apps" list)
 */
import crypto from 'node:crypto';
import express, { Router } from 'express';
import { OAuthClient, OAuthGrant, User } from '../models/index.js';
import { HttpError } from '../middleware/error.js';
import { ACCESS_SECONDS, accessToken, baseUrl, forgetGrant, hash, secret } from '../services/oauth.js';

const h = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
export const SCOPES = ['read', 'write', 'offline_access'];   // offline_access: ChatGPT asks for it to get refresh tokens (we always give one)

/* ---------- discovery ---------- */
export const wellKnown = Router();
const resourceMeta = (req) => ({
  resource: `${baseUrl(req)}/mcp`,
  authorization_servers: [baseUrl(req)],
  scopes_supported: SCOPES,
  bearer_methods_supported: ['header'],
  resource_name: 'StudyPilot',
  resource_documentation: `${baseUrl(req)}/?settings=apps`,
});
const serverMeta = (req) => {
  const b = baseUrl(req);
  return {
    issuer: b,
    authorization_endpoint: `${b}/oauth/authorize`,
    token_endpoint: `${b}/api/oauth/token`,
    registration_endpoint: `${b}/api/oauth/register`,
    revocation_endpoint: `${b}/api/oauth/revoke`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: SCOPES,
  };
};
wellKnown.get(['/oauth-protected-resource', '/oauth-protected-resource/mcp'], (req, res) => res.json(resourceMeta(req)));
wellKnown.get(['/oauth-authorization-server', '/oauth-authorization-server/mcp', '/openid-configuration', '/openid-configuration/mcp'], (req, res) => res.json(serverMeta(req)));

/* ---------- helpers ---------- */
// a few requests a minute per address, for the endpoints anyone can call
const hits = new Map();
function slow(req, max) {
  const ip = String(req.get('x-forwarded-for') || req.ip || '').split(',')[0].trim();   // Render's proxy forwards the real address
  const k = `${req.path}|${ip}`;
  const now = Date.now();
  const list = (hits.get(k) || []).filter((t) => now - t < 60_000);
  list.push(now); hits.set(k, list);
  if (hits.size > 10_000) hits.clear();
  return list.length > max;
}
const oauthError = (res, status, error, description) => res.status(status).json({ error, error_description: description });

/**
 * https addresses; http only on this computer (Claude Code, VS Code); or an app's own scheme like cursor:// (RFC 8252).
 * Never javascript:, data: and the like.
 */
const BAD_SCHEMES = new Set(['javascript:', 'data:', 'file:', 'vbscript:', 'blob:', 'about:', 'ftp:', 'ws:', 'wss:', 'mailto:', 'tel:', 'chrome:', 'intent:']);
export function okRedirect(u) {
  try {
    const url = new URL(u);
    if (url.hash) return false;
    if (url.protocol === 'https:') return true;
    if (url.protocol === 'http:') return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    return /^[a-z][a-z0-9+.-]*:$/.test(url.protocol) && url.protocol.length > 3 && !BAD_SCHEMES.has(url.protocol);
  } catch { return false; }
}

/** Which app a connection is, from where it sends people back after sign-in (names apps give themselves vary) */
export function appOf(redirectUri, name = '') {
  let url; try { url = new URL(redirectUri); } catch { return 'other'; }
  const host = url.hostname.replace(/^www\./, '');
  const n = String(name).toLowerCase();
  if (/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/.test(host)) return 'claude';
  if (/(^|\.)(chatgpt\.com|openai\.com)$/.test(host)) return 'chatgpt';
  if (url.protocol.startsWith('cursor') || /cursor/.test(n)) return 'cursor';
  if (url.protocol.startsWith('vscode') || /(^|\.)vscode\.dev$/.test(host) || /visual studio code|vs ?code|copilot/.test(n)) return 'vscode';
  if (['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) && /claude/.test(n)) return 'claude-code';
  return 'other';
}

async function clientFor(id, redirectUri) {
  const c = await OAuthClient.findOne({ clientId: String(id || '') }).lean();
  if (!c) throw new HttpError(400, 'This app is not registered. Remove the connector and add it again.');
  if (redirectUri !== undefined && !c.redirectUris.includes(String(redirectUri))) throw new HttpError(400, 'The app sent an address that it did not register.');
  return c;
}

/* ---------- public endpoints (no StudyPilot sign-in) ---------- */
export const publicOAuth = Router();
publicOAuth.use(express.urlencoded({ extended: false, limit: '20kb' }));   // token requests are form-encoded

publicOAuth.post('/register', h(async (req, res) => {
  if (slow(req, 10)) return oauthError(res, 429, 'slow_down', 'Too many registrations. Try again in a minute.');
  const b = req.body || {};
  const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String).slice(0, 10) : [];
  if (!uris.length || !uris.every(okRedirect)) return oauthError(res, 400, 'invalid_redirect_uri', 'Redirect addresses must use https (or http on localhost).');
  const method = ['none', 'client_secret_post', 'client_secret_basic'].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : 'none';
  const clientId = `sp_${secret(18)}`;
  const clientSecret = method === 'none' ? '' : secret(32);
  const name = String(b.client_name || '').trim().slice(0, 100) || new URL(uris[0]).hostname;
  await OAuthClient.create({ clientId, secretHash: clientSecret ? hash(clientSecret) : '', name, uri: String(b.client_uri || '').slice(0, 300), redirectUris: uris });
  res.status(201).json({
    client_id: clientId, ...(clientSecret ? { client_secret: clientSecret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(Date.now() / 1000), client_name: name, redirect_uris: uris,
    grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: method,
  });
}));

/** For the consent page: is this request valid, and which app is it? */
publicOAuth.get('/client', h(async (req, res) => {
  const c = await clientFor(req.query.client_id, req.query.redirect_uri);
  res.json({ name: c.name, host: new URL(String(req.query.redirect_uri)).host });
}));

/** The client's id and secret, from the Authorization header or the form */
function clientCreds(req) {
  const auth = req.get('authorization') || '';
  if (auth.startsWith('Basic ')) {
    const [id, sec] = Buffer.from(auth.slice(6), 'base64').toString().split(':').map((x) => decodeURIComponent(x || ''));
    return { id, sec };
  }
  return { id: req.body?.client_id, sec: req.body?.client_secret };
}
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

publicOAuth.post('/token', h(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (slow(req, 60)) return oauthError(res, 429, 'slow_down', 'Too many requests');
  const b = req.body || {};
  const { id, sec } = clientCreds(req);
  const client = await OAuthClient.findOne({ clientId: String(id || '') }).lean();
  if (!client) return oauthError(res, 401, 'invalid_client', 'Unknown client');
  if (client.secretHash && !(sec && sameHash(hash(sec), client.secretHash))) return oauthError(res, 401, 'invalid_client', 'Wrong client secret');

  let grant;
  if (b.grant_type === 'authorization_code') {
    grant = await OAuthGrant.findOne({ codeHash: hash(b.code || ''), client: client.clientId });
    if (!grant) {
      // a code used twice: stop whatever it already gave out
      const used = await OAuthGrant.findOne({ usedCode: hash(b.code || '') }).lean().catch(() => null);
      if (used) await OAuthGrant.deleteOne({ _id: used._id });
      return oauthError(res, 400, 'invalid_grant', 'This sign-in code is not valid. Connect again.');
    }
    if (!grant.codeExpires || grant.codeExpires < new Date()) { await grant.deleteOne(); return oauthError(res, 400, 'invalid_grant', 'The sign-in code expired. Connect again.'); }
    if (b.redirect_uri && b.redirect_uri !== grant.redirectUri) return oauthError(res, 400, 'invalid_grant', 'Redirect address does not match');
    const verifier = String(b.code_verifier || '');
    const ok = verifier && crypto.createHash('sha256').update(verifier).digest('base64url') === grant.challenge;
    if (!ok) return oauthError(res, 400, 'invalid_grant', 'PKCE check failed');
    // connecting the same app again replaces its earlier connection
    await OAuthGrant.deleteMany({ user: grant.user, client: client.clientId, _id: { $ne: grant._id }, refreshHash: { $ne: null } });
    grant.usedCode = grant.codeHash; grant.codeHash = null; grant.codeExpires = null;
  } else if (b.grant_type === 'refresh_token') {
    grant = await OAuthGrant.findOne({ refreshHash: hash(b.refresh_token || ''), client: client.clientId });
    if (!grant) return oauthError(res, 400, 'invalid_grant', 'This connection was removed. Connect again.');
    const user = await User.findById(grant.user, 'tokenVersion').lean();
    if (!user || (user.tokenVersion || 0) !== (grant.v || 0)) { await grant.deleteOne(); return oauthError(res, 400, 'invalid_grant', 'You signed out everywhere. Connect again.'); }
  } else {
    return oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token');
  }
  const refresh = secret(32);
  grant.refreshHash = hash(refresh);   // a new refresh token each time; the old one stops working
  grant.lastUsedAt = new Date();
  await grant.save();
  forgetGrant(grant._id);
  OAuthClient.updateOne({ clientId: client.clientId }, { $set: { lastUsedAt: new Date() } }).catch(() => {});
  res.json({ access_token: accessToken(grant), token_type: 'Bearer', expires_in: ACCESS_SECONDS, refresh_token: refresh, scope: grant.scope });
}));

publicOAuth.post('/revoke', h(async (req, res) => {
  const t = String(req.body?.token || '');
  if (t) {
    const g = await OAuthGrant.findOneAndDelete({ refreshHash: hash(t) }).lean();
    if (g) forgetGrant(g._id);
  }
  res.status(200).json({});
}));

/* ---------- signed in to StudyPilot ---------- */
export const oauthRoutes = Router();

/** The student pressed Allow (or Deny) on the consent page */
oauthRoutes.post('/approve', h(async (req, res) => {
  const b = req.body || {};
  const client = await clientFor(b.client_id, b.redirect_uri);
  const back = new URL(b.redirect_uri);
  if (b.state) back.searchParams.set('state', String(b.state).slice(0, 2000));
  back.searchParams.set('iss', baseUrl(req));
  if (!b.allow) {
    back.searchParams.set('error', 'access_denied');
    return res.json({ redirect: back.href });
  }
  if (b.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(String(b.code_challenge || ''))) throw new HttpError(400, 'The app did not send a valid PKCE challenge.');
  const user = await User.findById(req.userId, 'tokenVersion').lean();
  const code = secret(32);
  // drop codes that were never used
  await OAuthGrant.deleteMany({ user: req.userId, refreshHash: null, codeExpires: { $lt: new Date() } });
  await OAuthGrant.create({
    user: req.userId, client: client.clientId, clientName: client.name, scope: b.write === false ? 'read' : 'read write',
    v: user?.tokenVersion || 0, codeHash: hash(code), codeExpires: new Date(Date.now() + 5 * 60_000),
    challenge: String(b.code_challenge), redirectUri: String(b.redirect_uri),
  });
  back.searchParams.set('code', code);
  res.json({ redirect: back.href });
}));

oauthRoutes.get('/grants', h(async (req, res) => {
  const list = await OAuthGrant.find({ user: req.userId, refreshHash: { $ne: null } }).sort({ createdAt: -1 }).lean();
  res.json(list.map((g) => ({ id: String(g._id), app: appOf(g.redirectUri, g.clientName), name: g.clientName || 'AI app', scope: g.scope, createdAt: g.createdAt, lastUsedAt: g.lastUsedAt })));
}));

/** Remove every connection of one app (the "Remove" button on its tile) */
oauthRoutes.delete('/grants', h(async (req, res) => {
  const app = String(req.query.app || '');
  const list = await OAuthGrant.find({ user: req.userId }).select('redirectUri clientName').lean();
  const gone = list.filter((g) => appOf(g.redirectUri, g.clientName) === app).map((g) => g._id);
  await OAuthGrant.deleteMany({ _id: { $in: gone }, user: req.userId });
  gone.forEach(forgetGrant);
  res.json({ ok: true, removed: gone.length });
}));

oauthRoutes.delete('/grants/:id', h(async (req, res) => {
  const g = await OAuthGrant.findOneAndDelete({ _id: req.params.id, user: req.userId }).lean().catch(() => null);
  if (!g) throw new HttpError(404, 'Connection not found');
  forgetGrant(g._id);
  res.json({ ok: true });
}));
