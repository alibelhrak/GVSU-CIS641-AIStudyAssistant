/**
 * People: profiles, "people you may know" and contacts (like GroupMe).
 *
 * Who can see whom:
 *  - Your school comes from your verified email (mail.gvsu.edu and gvsu.edu are the same school).
 *    People at the same school can find you, unless you turn "Let people at my school find me" off.
 *  - Contacts, people with a request between you, and members of your study groups can always see your profile.
 *  - Personal email domains (gmail.com, outlook.com…) are not a school: those people are suggested
 *    only through study groups and mutual contacts.
 *  - Blocking someone hides you from each other and removes the contact.
 * Your email is shown only to your contacts and group members. Course codes are shown only if you turn that on.
 */
import { Router } from 'express';
import mongoose from 'mongoose';
import { Contact, Course, Group, User, PROFILE_YEARS } from '../models/index.js';
import { orgOf, orgRegex } from '../services/people.js';
import { inbox } from '../services/notify.js';
import { notifyContactRequest } from '../services/invites.js';
import { sendPush } from '../services/reminders.js';
import { h, HttpError } from '../middleware/error.js';

const r = Router();
const MAX_PENDING = 50;      // requests waiting for an answer, per person
const MAX_CONTACTS = 1000;
const DAY = 24 * 3600 * 1000;
const sentAt = new Map();   // who was last sent a request email, and when (stops repeat emails)
const FIELDS = 'name email avatar profile emailVerified blocked createdAt';
const oid = (v) => new mongoose.Types.ObjectId(String(v));
const str = (v) => String(v);
const verified = (u) => u && u.emailVerified !== false;
export const COVERS = ['ocean', 'sunset', 'aurora', 'forest', 'grape', 'laker', 'peach', 'night'];
const COVER_PIC = /^data:image\/(jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
/** A gradient name, '' (none), or a picture (only sent where one person is shown, to keep lists small) */
const coverOf = (u, withPicture) => {
  const c = u.profile?.cover || '';
  if (COVERS.includes(c)) return c;
  return withPicture && c.startsWith('data:') ? c : c ? 'picture' : '';
};
const codeKey = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** "cis641" -> "CIS 641" */
const codeShown = (c) => String(c || '').trim().toUpperCase().replace(/^([A-Z]+)\s*(\d)/, '$1 $2');

/** Everything about me needed to decide what I can see */
async function circle(meId) {
  const me = await User.findById(meId).select(FIELDS).lean();
  if (!me) throw new HttpError(401, 'Account not found');
  const [links, groups] = await Promise.all([
    Contact.find({ $or: [{ from: me._id }, { to: me._id }] }).lean(),
    Group.find({ 'members.user': me._id }).select('name color members').lean(),
  ]);
  const status = new Map();   // other id -> 'contact' | 'outgoing' | 'incoming'
  for (const c of links) {
    const other = str(c.from) === str(me._id) ? str(c.to) : str(c.from);
    status.set(other, c.status === 'accepted' ? 'contact' : str(c.from) === str(me._id) ? 'outgoing' : 'incoming');
  }
  const groupmates = new Map();   // other id -> [{ id, name, color }]
  for (const g of groups) {
    for (const m of g.members) {
      if (str(m.user) === str(me._id)) continue;
      const list = groupmates.get(str(m.user)) || [];
      list.push({ id: str(g._id), name: g.name, color: g.color });
      groupmates.set(str(m.user), list);
    }
  }
  return { me, org: orgOf(me.email), status, groupmates, blocked: new Set((me.blocked || []).map(str)) };
}

const contactIds = (c) => [...c.status].filter(([, s]) => s === 'contact').map(([id]) => id);

/** Can I see this person's profile? (they are loaded with FIELDS) */
function canSee(c, u) {
  if (!verified(u) || str(u._id) === str(c.me._id)) return false;
  if (c.blocked.has(str(u._id)) || (u.blocked || []).some((b) => str(b) === str(c.me._id))) return false;
  if (c.status.has(str(u._id)) || c.groupmates.has(str(u._id))) return true;
  const theirOrg = orgOf(u.email);
  return Boolean(c.org && theirOrg && theirOrg.key === c.org.key && u.profile?.discoverable !== false);
}

/** A person as shown on a card or a profile */
function card(c, u, extra = {}) {
  const st = c.status.get(str(u._id)) || 'none';
  const close = st === 'contact' || c.groupmates.has(str(u._id));
  const org = orgOf(u.email);
  return {
    id: str(u._id), name: u.name, avatar: u.avatar || '',
    school: u.profile?.school || org?.name || '',
    major: u.profile?.major || '', year: u.profile?.year || '',
    status: st,
    cover: coverOf(u, false),
    ...(close ? { email: u.email } : {}),
    ...extra,
  };
}

async function coursesOf(ids) {
  const list = await Course.find({ user: { $in: ids } }).select('user code name').lean();
  const by = new Map();
  for (const x of list) {
    const k = str(x.user);
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(x);
  }
  return by;
}

// ---------- My profile ----------
r.get('/me', h(async (req, res) => {
  const c = await circle(req.userId);
  res.json({
    id: str(c.me._id), name: c.me.name, avatar: c.me.avatar || '', email: c.me.email,
    org: c.org, profile: { bio: '', major: '', year: '', school: '', discoverable: true, showCourses: false, ...(c.me.profile || {}) },
    years: PROFILE_YEARS,
    covers: COVERS,
  });
}));

r.patch('/me', h(async (req, res) => {
  const b = req.body || {};
  const set = {};
  const text = (k, max) => {
    if (b[k] === undefined) return;
    if (typeof b[k] !== 'string') throw new HttpError(400, `Invalid ${k}`);
    set[`profile.${k}`] = b[k].replace(k === 'bio' ? /[^\S\n]+/g : /\s+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
  };
  text('bio', 300); text('major', 80); text('school', 80);
  if (b.year !== undefined) {
    if (!PROFILE_YEARS.includes(b.year)) throw new HttpError(400, 'Choose a year from the list');
    set['profile.year'] = b.year;
  }
  for (const k of ['discoverable', 'showCourses']) if (b[k] !== undefined) set[`profile.${k}`] = Boolean(b[k]);
  if (b.cover !== undefined) {
    const ok = b.cover === '' || COVERS.includes(b.cover) || (typeof b.cover === 'string' && b.cover.length <= 400_000 && COVER_PIC.test(b.cover));
    if (!ok) throw new HttpError(400, 'That background is too big or not a picture. Try a JPG or PNG.');
    set['profile.cover'] = b.cover;
  }
  await User.updateOne({ _id: req.userId }, { $set: set }, { runValidators: true });
  const user = await User.findById(req.userId);
  res.json({ ok: true, profile: user.profile, user });
}));

// ---------- People you may know ----------
r.get('/suggestions', h(async (req, res) => {
  const c = await circle(req.userId);
  const known = new Set([...c.status.keys(), ...c.blocked, str(c.me._id)]);
  const pool = new Map();   // id -> user

  // 1. People at my school
  if (c.org) {
    const same = await User.find({ email: orgRegex(c.org.key), _id: { $ne: c.me._id } }).select(FIELDS).sort({ updatedAt: -1 }).limit(300).lean();
    for (const u of same) pool.set(str(u._id), u);
  }
  // 2. People in my study groups, and contacts of my contacts
  const mine = contactIds(c);
  const theirLinks = mine.length
    ? await Contact.find({ status: 'accepted', $or: [{ from: { $in: mine.map(oid) } }, { to: { $in: mine.map(oid) } }] }).select('from to').limit(3000).lean()
    : [];
  const mutual = new Map();   // candidate -> number of my contacts who know them
  for (const l of theirLinks) {
    for (const [a, b2] of [[str(l.from), str(l.to)], [str(l.to), str(l.from)]]) {
      if (mine.includes(a) && !known.has(b2)) mutual.set(b2, (mutual.get(b2) || 0) + 1);
    }
  }
  const extra = [...new Set([...c.groupmates.keys(), ...mutual.keys()])].filter((id) => !pool.has(id) && !known.has(id));
  if (extra.length) for (const u of await User.find({ _id: { $in: extra.slice(0, 300).map(oid) } }).select(FIELDS).lean()) pool.set(str(u._id), u);

  const candidates = [...pool.values()].filter((u) => !known.has(str(u._id)) && (canSee(c, u) || mutual.has(str(u._id))) && verified(u)
    && !(u.blocked || []).some((b) => str(b) === str(c.me._id)));
  // mutual-contact suggestions still respect "don't let people find me" unless we share a group
  const visible = candidates.filter((u) => canSee(c, u) || u.profile?.discoverable !== false);

  const courses = await coursesOf([c.me._id, ...visible.map((u) => u._id)]);
  const myCodes = new Map((courses.get(str(c.me._id)) || []).map((x) => [codeKey(x.code), x.code]));
  const scored = visible.map((u) => {
    const id = str(u._id);
    const shared = u.profile?.showCourses ? [...new Set((courses.get(id) || []).map((x) => codeKey(x.code)).filter((k) => k && myCodes.has(k)))].map((k) => myCodes.get(k)) : [];
    const groups = c.groupmates.get(id) || [];
    const m = mutual.get(id) || 0;
    const sameOrg = Boolean(c.org && orgOf(u.email)?.key === c.org.key);
    const reasons = [];
    if (groups.length) reasons.push(`In ${groups[0].name}${groups.length > 1 ? ` +${groups.length - 1}` : ''}`);
    if (shared.length) reasons.push(`In ${shared.slice(0, 2).join(', ')} with you`);
    if (m) reasons.push(m === 1 ? '1 mutual contact' : `${m} mutual contacts`);
    if (!reasons.length && sameOrg) reasons.push(`Also at ${c.org.name}`);
    if (!reasons.length && u.profile?.major && u.profile.major.toLowerCase() === (c.me.profile?.major || '').toLowerCase()) reasons.push(`Also studies ${u.profile.major}`);
    const score = groups.length * 6 + shared.length * 4 + m * 3 + (sameOrg ? 1 : 0)
      + (u.profile?.major && u.profile.major.toLowerCase() === (c.me.profile?.major || '').toLowerCase() ? 2 : 0)
      + (u.avatar ? 0.5 : 0) + (u.profile?.bio ? 0.3 : 0);
    return { u, score, reasons };
  }).sort((a, b) => b.score - a.score || String(a.u.name).localeCompare(b.u.name)).slice(0, 30);
  res.json({ org: c.org, people: scored.map(({ u, reasons }) => card(c, u, { reason: reasons.join(' · ') })) });
}));

// ---------- Search ----------
r.get('/search', h(async (req, res) => {
  const q = String(req.query.q || '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (q.length < 2) return res.json([]);
  const c = await circle(req.userId);
  const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const or = [{ _id: { $in: [...c.status.keys(), ...c.groupmates.keys()].map(oid) }, name: rx }];
  if (c.org) or.push({ email: orgRegex(c.org.key), name: rx });
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(q)) or.push({ email: q.toLowerCase() });   // an exact email finds anyone with an account
  const found = await User.find({ $or: or, _id: { $ne: c.me._id } }).select(FIELDS).limit(60).lean();
  const exact = q.toLowerCase();
  res.json(found.filter((u) => canSee(c, u) || (u.email === exact && verified(u) && !c.blocked.has(str(u._id)) && !(u.blocked || []).some((b) => str(b) === str(c.me._id))))
    .slice(0, 20).map((u) => card(c, u, u.email === exact && !canSee(c, u) ? { byEmail: exact } : {})));
}));

// ---------- Contacts and requests ----------
r.get('/contacts', h(async (req, res) => {
  const c = await circle(req.userId);
  const ids = [...c.status.keys()];
  const users = await User.find({ _id: { $in: ids.map(oid) } }).select(FIELDS).lean();
  const out = { contacts: [], incoming: [], outgoing: [] };
  for (const u of users.sort((a, b) => a.name.localeCompare(b.name))) {
    const st = c.status.get(str(u._id));
    out[st === 'contact' ? 'contacts' : st].push(card(c, u));
  }
  res.json(out);
}));

async function person(req, c) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Person not found');
  const u = await User.findById(req.params.id).select(FIELDS).lean();
  if (!u) throw new HttpError(404, 'Person not found');
  if (canSee(c, u)) return u;
  const notBlocked = !c.blocked.has(str(u._id)) && !(u.blocked || []).some((b) => str(b) === str(c.me._id));
  // Found by typing their exact email address (anyone with an account, like group invites)
  if (req.body?.email && String(req.body.email).trim().toLowerCase() === u.email && verified(u) && notBlocked) return u;
  // A contact of one of my contacts (suggested to me), if they let people find them
  const mine = contactIds(c).map(oid);
  const viaFriend = mine.length && verified(u) && u.profile?.discoverable !== false && !c.blocked.has(str(u._id))
    && !(u.blocked || []).some((b) => str(b) === str(c.me._id))
    && await Contact.exists({ status: 'accepted', $or: [{ from: u._id, to: { $in: mine } }, { to: u._id, from: { $in: mine } }] });
  if (!viaFriend) throw new HttpError(404, 'Person not found');
  return u;
}
/**
 * Can `meId` see (and so message) `otherId`? Returns { user, contact } or null.
 * Same rules as their profile: school, study groups, contacts, contacts of contacts; never when blocked.
 */
export async function reachable(meId, otherId) {
  if (!mongoose.isValidObjectId(otherId) || str(meId) === str(otherId)) return null;
  const c = await circle(meId);
  try {
    const u = await person({ params: { id: str(otherId) }, body: {} }, c);
    return { user: u, contact: c.status.get(str(u._id)) === 'contact', me: c.me };
  } catch { return null; }
}

const pair = (a, b) => ({ $or: [{ from: oid(a), to: oid(b) }, { from: oid(b), to: oid(a) }] });

r.get('/blocked', h(async (req, res) => {
  const me = await User.findById(req.userId).select('blocked').lean();
  const list = await User.find({ _id: { $in: me?.blocked || [] } }).select('name avatar').lean();
  res.json(list.map((u) => ({ id: str(u._id), name: u.name, avatar: u.avatar || '' })));
}));

// One person's profile
r.get('/:id', h(async (req, res) => {
  const c = await circle(req.userId);
  const u = await person(req, c);
  const id = str(u._id);
  const theirLinks = await Contact.find({ status: 'accepted', $or: [{ from: u._id }, { to: u._id }] }).select('from to').lean();
  const theirs = new Set(theirLinks.map((l) => (str(l.from) === id ? str(l.to) : str(l.from))));
  const mutualIds = contactIds(c).filter((x) => theirs.has(x));
  const mutual = await User.find({ _id: { $in: mutualIds.slice(0, 8).map(oid) } }).select('name avatar').lean();
  let courses = [];
  if (u.profile?.showCourses) {
    const by = await coursesOf([c.me._id, u._id]);
    const myCodes = new Set((by.get(str(c.me._id)) || []).map((x) => codeKey(x.code)));
    courses = (by.get(id) || []).map((x) => ({ code: codeShown(x.code), name: x.name, shared: myCodes.has(codeKey(x.code)) }));
  }
  res.json(card(c, u, {
    cover: coverOf(u, true),
    bio: u.profile?.bio || '',
    org: orgOf(u.email)?.name || '',
    joined: u.createdAt,
    contacts: theirs.size,
    mutual: { count: mutualIds.length, people: mutual.map((m) => ({ id: str(m._id), name: m.name, avatar: m.avatar || '' })) },
    groups: c.groupmates.get(id) || [],
    courses,
  }));
}));

async function tell(toId, fromId, title, body, url) {
  await inbox(toId, { actor: fromId, kind: 'contact', title, body, url });
  await sendPush(toId, { title, body, url, tag: `contact-${fromId}` }).catch(() => {});
}

// Add someone (sends a request; if they already asked me, we become contacts)
r.post('/:id/add', h(async (req, res) => {
  const c = await circle(req.userId);
  const u = await person(req, c);
  const st = c.status.get(str(u._id));
  if (st === 'contact') return res.json({ status: 'contact' });
  if (st === 'outgoing') return res.json({ status: 'outgoing' });
  if (contactIds(c).length >= MAX_CONTACTS) throw new HttpError(400, `You can have up to ${MAX_CONTACTS} contacts`);
  if (st === 'incoming') {
    await Contact.updateOne({ from: u._id, to: c.me._id }, { $set: { status: 'accepted' } });
    tell(u._id, c.me._id, `${c.me.name} accepted your request`, 'You are now contacts on StudyPilot.', `/people/${c.me._id}`);
    return res.json({ status: 'contact' });
  }
  if (await Contact.countDocuments({ from: c.me._id, status: 'pending' }) >= MAX_PENDING) throw new HttpError(400, 'You have too many requests waiting. Wait for some answers, or cancel a few.');
  await Contact.create({ from: c.me._id, to: u._id });
  const what = [c.me.profile?.major, c.me.profile?.year, orgOf(c.me.email)?.name].filter(Boolean).join(' · ');
  // In the app, by email and as a push notification. Cancelling and re-sending doesn't email the same person again within a day.
  const key = `${c.me._id}>${u._id}`;
  if (!(Date.now() - (sentAt.get(key) || 0) < DAY)) {
    sentAt.set(key, Date.now());
    if (sentAt.size > 5000) sentAt.delete(sentAt.keys().next().value);
    notifyContactRequest({ toId: u._id, fromId: c.me._id, about: what });
  }
  res.json({ status: 'outgoing' });
}));

r.post('/:id/accept', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Request not found');
  const me = await User.findById(req.userId).select('name').lean();
  const done = await Contact.findOneAndUpdate({ from: oid(req.params.id), to: oid(req.userId), status: 'pending' }, { $set: { status: 'accepted' } });
  if (!done) throw new HttpError(404, 'This request is no longer open');
  tell(req.params.id, req.userId, `${me?.name || 'Someone'} accepted your request`, 'You are now contacts on StudyPilot.', `/people/${req.userId}`);
  res.json({ status: 'contact' });
}));

// Decline a request, cancel mine, or remove a contact
r.delete('/:id', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Person not found');
  await Contact.deleteMany(pair(req.userId, req.params.id));
  res.json({ status: 'none' });
}));

r.post('/:id/block', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id) || str(req.params.id) === str(req.userId)) throw new HttpError(400, 'You can’t block that person');
  if (!(await User.exists({ _id: req.params.id }))) throw new HttpError(404, 'Person not found');
  await User.updateOne({ _id: req.userId }, { $addToSet: { blocked: oid(req.params.id) } });
  await Contact.deleteMany(pair(req.userId, req.params.id));
  res.json({ status: 'blocked' });
}));
r.delete('/:id/block', h(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(404, 'Person not found');
  await User.updateOne({ _id: req.userId }, { $pull: { blocked: oid(req.params.id) } });
  res.json({ status: 'none' });
}));

export default r;
