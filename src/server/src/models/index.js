import mongoose from 'mongoose';
import { cleanCloudOnDelete } from '../services/cloud.js';

const { Schema, model } = mongoose;
// File records also remove their cloud copy when deleted (services/cloud.js)
const fileModel = (name, schema) => { cleanCloudOnDelete(schema); return model(name, schema); };

// A link to another record (for example, the course a task belongs to)
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name, required: true, index: true });

// Dates are stored as text like "2026-11-24"
const isoDate = { type: String, required: true, match: [/^\d{4}-\d{2}-\d{2}$/, 'Dates must be YYYY-MM-DD'] };

// When a record is sent to the browser: use `id` instead of `_id`,
// and never send the password hash or the owner id
const opts = {
  timestamps: true,
  toJSON: {
    virtuals: true,
    versionKey: false,
    transform: (_doc, ret) => {
      delete ret._id;
      delete ret.user;
      delete ret.passwordHash;
      if (ret.lms) ret.lms = { connected: Boolean(ret.lms.link), service: ret.lms.service, lastSync: ret.lms.lastSync, lastError: ret.lms.lastError, items: ret.lms.items };   // never the private calendar link
      delete ret.storedName;
      delete ret.resetTokenHash;
      delete ret.resetExpires;
      delete ret.verifyCodeHash;
      delete ret.verifyTicketHash;
      delete ret.tokenVersion;
      delete ret.verifyExpires;
      delete ret.verifyAttempts;
      delete ret.verifySentAt;
      delete ret.verifySends;
      return ret;
    },
  },
};

export const TASK_TYPES = ['Assignment', 'Exam', 'Quiz', 'Project', 'Reading'];
export const PRIORITIES = ['high', 'med', 'low'];
export const PROFILE_YEARS = ['', 'Freshman', 'Sophomore', 'Junior', 'Senior', 'Graduate', 'PhD', 'Faculty', 'Staff', 'Alumni', 'Other'];

export const User = model('User', new Schema({
  name: { type: String, required: [true, 'Name is required'], trim: true },
  email: { type: String, required: [true, 'Email is required'], unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  // "Forgot password": a fingerprint of the emailed reset code, and when it stops working
  resetTokenHash: { type: String, index: true },
  resetExpires: Date,
  // Email check at sign-up: false until the 6-digit code is entered.
  // Accounts made before this existed have no value and count as verified.
  emailVerified: Boolean,
  // When the student confirmed being 13 or older and agreed to the Terms of Service (at sign-up)
  termsAcceptedAt: Date,
  verifyCodeHash: String,          // fingerprint of the emailed code, never the code itself
  verifyTicketHash: String,        // fingerprint of the private ticket held by the device that signed up
  verifyExpires: Date,
  verifyAttempts: { type: Number, default: 0 },
  verifySentAt: Date,
  verifySends: { type: [Date], default: undefined },   // when codes were sent (limits resends)
  tokenVersion: { type: Number, default: 0 },   // raised to sign out every device
  avatar: { type: String, default: '', maxlength: 120_000 },   // profile picture: a small square JPEG/WebP as a data URL
  // Public profile (People page): what classmates at the same school can see
  profile: {
    bio: { type: String, default: '', trim: true, maxlength: 300 },
    major: { type: String, default: '', trim: true, maxlength: 80 },
    year: { type: String, enum: PROFILE_YEARS, default: '' },
    school: { type: String, default: '', trim: true, maxlength: 80 },   // shown name; the school itself comes from the email
    discoverable: { type: Boolean, default: true },   // people at my school can find me and see me in suggestions
    showCourses: { type: Boolean, default: false },   // show my course codes on my profile ("in CIS 641 with you")
    cover: { type: String, default: '', maxlength: 400_000 },   // profile background: a gradient name, or a wide JPEG/WebP as a data URL
  },
  blocked: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: undefined },
  // Connect Blackboard: the private calendar link (encrypted, never sent to the browser) and the last sync
  lms: {
    link: { type: String, default: '' },
    service: { type: String, default: '' },
    connectedAt: Date,
    lastSync: Date,
    lastError: { type: String, default: '' },
    items: { type: Number, default: 0 },
    ignored: { type: [String], default: undefined },   // imported items the student deleted: not added again
  },   // people who can't see or add me
  pendingEmail: { type: String, lowercase: true, trim: true },   // new email waiting for its code
  // Look and feel, saved to the account so it follows the student to every device
  prefs: {
    theme: { type: String, enum: ['system', 'light', 'dark', 'paper', 'midnight'] },
    accent: { type: String, enum: ['blue', 'purple', 'green', 'orange', 'pink'] },
    font: { type: String, enum: ['default', 'system', 'serif', 'mono', 'readable'] },
    density: { type: String, enum: ['comfy', 'compact'] },   // spacing: roomy, or more on screen
    width: { type: String, enum: ['normal', 'full'] },       // pages centered, or using the whole window
    size: { type: String, enum: ['s', 'm', 'l', 'xl'] },
    motion: { type: String, enum: ['system', 'reduce'] },
    weekStart: { type: String, enum: ['mon', 'sun'] },
    startPage: { type: String, enum: ['dashboard', 'chat', 'notes', 'schedule', 'tasks'] },
    codeAI: { type: String, enum: ['on', 'off'] },   // AI code suggestions in Notes
    codeTheme: { type: String, enum: ['auto', 'github-dark', 'github-light', 'dracula', 'monokai', 'one-dark-pro', 'one-light', 'tokyo-night', 'nord', 'catppuccin-mocha', 'catppuccin-latte', 'night-owl', 'solarized-dark', 'solarized-light', 'rose-pine', 'ayu-dark'] },   // colors of code blocks in Notes
  },
  // App language (also used for emails sent later)
  language: { type: String, enum: ['en', 'fr', 'es', 'ar', 'zh', 'hi'], default: 'en' },
  // Reminders the student turned on (all off until they choose), and how to send them
  // Weekly backup by email (services/backup.js)
  backup: { weekly: { type: Boolean, default: false }, lastAt: { type: Date, default: null } },
  reminders: {
    daily: { type: Boolean, default: false },       // morning summary
    deadlines: { type: Boolean, default: false },   // due today / due tomorrow
    sessions: { type: Boolean, default: false },    // a study session starts soon
    weekly: { type: Boolean, default: false },      // Sunday evening progress
    email: { type: Boolean, default: true },
    push: { type: Boolean, default: false },
    hour: { type: Number, default: 7, min: 0, max: 23 },             // local hour for the morning reminders
    timezone: { type: String, default: 'America/Detroit', maxlength: 60 },
  },
}, opts));

/** A browser or phone that accepts push notifications for this student */
export const PushSub = model('PushSub', new Schema({
  user: ref('User'),
  endpoint: { type: String, required: true, unique: true, maxlength: 2000 },
  keys: { p256dh: { type: String, required: true }, auth: { type: String, required: true } },
  device: { type: String, default: '', maxlength: 120 },
}, opts));

/** Reminders already sent, so the same one is never sent twice */
export const ReminderLog = model('ReminderLog', new Schema({
  user: ref('User'),
  key: { type: String, required: true, maxlength: 200 },
}, opts).index({ user: 1, key: 1 }, { unique: true }));

export const Course = model('Course', new Schema({
  user: ref('User'),
  code: { type: String, required: [true, 'Course code is required'], trim: true },
  name: { type: String, required: [true, 'Course name is required'], trim: true },
  weeklyGoalHours: { type: Number, default: 5, min: 0, max: 168 },   // null = no weekly goal
  color: { type: String, default: '#2b4fd8' },
  // Grade tracker: what counts toward the final grade, and the student's scores so far
  grading: {
    items: { type: [{ _id: false,
      id: { type: String, maxlength: 40 },
      name: { type: String, trim: true, maxlength: 120 },
      category: { type: String, trim: true, maxlength: 60, default: '' },
      weight: { type: Number, min: 0, max: 100, default: 0 },     // % of the final grade
      score: { type: Number, min: 0, default: null },              // null = not graded yet
      max: { type: Number, min: 0.01, default: 100 },
      task: { type: Schema.Types.ObjectId, ref: 'Task', default: null },
    }], default: [] },
    target: { type: String, maxlength: 4, default: 'A' },
    scale: { type: [{ _id: false, letter: { type: String, maxlength: 4 }, min: { type: Number, min: 0, max: 100 } }], default: undefined },
  },
}, opts));

export const Task = model('Task', new Schema({
  user: ref('User'),
  course: ref('Course'),
  title: { type: String, required: [true, 'Title is required'], trim: true },
  type: { type: String, enum: TASK_TYPES, default: 'Assignment' },
  dueDate: isoDate,
  priority: { type: String, enum: PRIORITIES, default: 'med' },
  hoursNeeded: { type: Number, default: 0, min: 0 },
  done: { type: Boolean, default: false },
  // Imported from Blackboard (or another school calendar): the feed's id for it, and the title it had there
  extUid: { type: String, maxlength: 300 },
  extSource: { type: String, maxlength: 30 },
  extTitle: { type: String, maxlength: 200 },
  extDue: { type: String, default: '' },   // the due date at the source when last synced; a date the student moved stays until the source moves it
  extCal: { type: Schema.Types.ObjectId, ref: 'CalendarLink' },
}, opts).index({ user: 1, extUid: 1 }));

export const StudySession = model('StudySession', new Schema({
  user: ref('User'),
  course: ref('Course'),
  date: isoDate,
  startTime: { type: String, default: '18:00', match: [/^\d{2}:\d{2}$/, 'Time must be HH:MM'] },
  hours: { type: Number, required: true, min: [0.25, 'A session is at least 15 minutes'] },
  note: { type: String, default: '', trim: true },
  done: { type: Boolean, default: false },
}, opts));

export const StudyLog = model('StudyLog', new Schema({
  user: ref('User'),
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null, index: true },   // null: general study (focus timer)
  date: isoDate,
  hours: { type: Number, required: true, min: [0.25, 'Log at least 15 minutes'] },
}, opts));

export const Material = model('Material', new Schema({
  user: ref('User'),
  course: ref('Course'),
  name: { type: String, required: [true, 'Name is required'], trim: true },
  kind: { type: String, enum: ['file', 'link'], required: true },
  url: String,
  storedName: String,
  size: Number,
  mimeType: String,
  blob: { type: Schema.Types.ObjectId, ref: 'StoredFile', default: null },   // the file itself, in the database (Render's disk is wiped on redeploy)
}, opts));

export const Recommendation = model('Recommendation', new Schema({
  user: ref('User'),
  task: ref('Task'),
  course: ref('Course'),
  key: { type: String, required: true },   // identifies "the same advice" so it isn't shown twice
  message: String,
  reason: String,
  source: { type: String, enum: ['llm', 'rules'], default: 'rules' },
  lang: { type: String, default: 'en' },   // language the text was written in
  daysLeft: Number,
  studiedHours: Number,
  plannedHours: Number,
  neededHours: Number,
  gapHours: Number,
  score: Number,
  plan: [{ _id: false, date: String, hours: Number }],
  status: { type: String, enum: ['pending', 'accepted', 'dismissed'], default: 'pending' },
}, opts));

// Ask AI conversations. Messages are stored as sent by the browser (checked in routes/conversations.js)
export const Conversation = model('Conversation', new Schema({
  user: ref('User'),
  title: { type: String, default: 'New chat', trim: true, maxlength: 120 },
  messages: { type: [Schema.Types.Mixed], default: [] },
}, opts));

// Notes (Notion-style pages). `content` holds the editor's blocks; `parent` makes sub-pages.
export const Note = model('Note', new Schema({
  user: ref('User'),
  parent: { type: Schema.Types.ObjectId, ref: 'Note', default: null, index: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  folder: { type: Schema.Types.ObjectId, ref: 'Folder', default: null },   // the student's own folder in the notes list
  wide: { type: Boolean, default: false },                                  // full-width page
  textSize: { type: String, enum: ['s', 'm', 'l'], default: 'm' },          // small, default or large text
  title: { type: String, default: '', trim: true, maxlength: 200 },
  icon: { type: String, default: '', maxlength: 16 },
  cover: { type: String, default: '', maxlength: 1_500_000 },   // a preset name or a picture (data URL)
  coverY: { type: Number, default: 50, min: 0, max: 100 },       // which part of the picture shows (top 0 - bottom 100)
  favorite: { type: Boolean, default: false },
  content: { type: [Schema.Types.Mixed], default: [] },
  text: { type: String, default: '' },   // plain text of the content, for search and for the AI
  markdown: { type: String, default: '' },   // a note written by Ask AI; the editor turns it into blocks when first opened
  // Sharing: people invited by email (viewer or editor), study groups (members can edit), and a public read-only link
  shares: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, role: { type: String, enum: ['viewer', 'editor'], default: 'editor' }, at: { type: Date, default: Date.now } }],
  groups: { type: [{ type: Schema.Types.ObjectId, ref: 'Group' }], default: [] },
  publicId: { type: String, default: undefined },   // set when "Share to web" is on
  links: { type: [{ type: Schema.Types.ObjectId, ref: 'Note' }], default: [] },      // pages this page links to (@page mentions and links), for backlinks
  mentions: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },  // people @mentioned on the page
  locked: { type: Boolean, default: false },                                         // the owner locked the page: nobody can edit it
  // Databases (services/database.js): a database page has `db` (properties and views); its rows are pages with `inDb` and `props`
  db: { type: Schema.Types.Mixed, default: undefined },
  inDb: { type: Schema.Types.ObjectId, ref: 'Note', default: undefined },
  props: { type: Schema.Types.Mixed, default: undefined },
  rank: { type: Number, default: undefined },                                        // a row's place in the database (manual order)
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: undefined },      // a row added by someone the database is shared with
}, opts).index({ 'shares.user': 1 }).index({ groups: 1 }).index({ links: 1 }).index({ inDb: 1, rank: 1 }).index({ publicId: 1 }, { unique: true, sparse: true }));


/** Thumbs up / down on an AI answer, so the team can see what works */
export const Feedback = model('Feedback', new Schema({
  user: ref('User'),
  where: { type: String, default: 'notes-ai', maxlength: 30 },
  rating: { type: String, enum: ['up', 'down'], required: true },
  prompt: { type: String, default: '', maxlength: 2000 },
  answer: { type: String, default: '', maxlength: 4000 },
}, opts));

/** A folder the student made in the notes list (pages can be put inside) */
export const Folder = model('Folder', new Schema({
  user: ref('User'),
  name: { type: String, required: [true, 'Name the folder'], trim: true, maxlength: 60 },
  color: { type: String, default: '', maxlength: 20 },
  order: { type: Number, default: 0 },
}, opts));

export const TRASH_KINDS = ['course', 'task', 'session', 'log', 'material', 'note', 'chat'];

/**
 * Something the student deleted, kept for 30 days so it can be restored.
 * `items` holds copies of every record that was removed with it (a course takes its tasks, sessions ...).
 * Uploaded files stay on disk until the item is deleted for good.
 */
export const TrashItem = model('TrashItem', new Schema({
  user: ref('User'),
  kind: { type: String, enum: TRASH_KINDS, required: true },
  title: { type: String, default: '', maxlength: 200 },
  detail: { type: String, default: '', maxlength: 200 },
  items: [{ _id: false, model: String, docs: [Schema.Types.Mixed] }],
  files: { type: [String], default: [] },
  notes: { type: [Schema.Types.ObjectId], default: [] },   // notes that lost this course's tag (given back on restore)
}, opts).index({ user: 1, createdAt: -1 }));

/** A study group: members share deadlines, pages and a chat */
export const Group = model('Group', new Schema({
  name: { type: String, required: [true, 'Name the group'], trim: true, maxlength: 60 },
  description: { type: String, default: '', trim: true, maxlength: 300 },
  color: { type: String, default: '#2383e2', maxlength: 20 },
  owner: ref('User'),
  members: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, role: { type: String, enum: ['owner', 'member'], default: 'member' }, at: { type: Date, default: Date.now } }],
  // People asked to join who have not answered yet: they see nothing of the group until they accept
  invites: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, by: { type: Schema.Types.ObjectId, ref: 'User' }, at: { type: Date, default: Date.now } }],
}, opts).index({ 'members.user': 1 }).index({ 'invites.user': 1 }));

export const GroupMessage = model('GroupMessage', new Schema({
  group: ref('Group'),
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, default: '', trim: true, maxlength: 2000 },   // may be empty when files are attached
  files: { type: [{ _id: false, id: { type: Schema.Types.ObjectId, ref: 'ChatFile' }, name: String, mimeType: String, size: Number, w: Number, h: Number }], default: undefined },   // pictures and files
  reactions: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, emoji: { type: String, required: true } }],
}, opts).index({ group: 1, createdAt: -1 }).index({ group: 1, updatedAt: -1 }));

/** A deadline the whole group works toward (each member can copy it into their own tasks) */
export const GroupTask = model('GroupTask', new Schema({
  group: ref('Group'),
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, required: [true, 'Title is required'], trim: true, maxlength: 200 },
  type: { type: String, enum: TASK_TYPES, default: 'Assignment' },
  dueDate: isoDate,
  done: { type: Boolean, default: false },
}, opts).index({ group: 1, dueDate: 1 }));

/** A report about a shared page or a group chat message, for the app's moderator to review */
export const REPORT_REASONS = ['harassment', 'hate', 'sexual', 'violence', 'spam', 'privacy', 'cheating', 'other'];
export const Report = model('Report', new Schema({
  kind: { type: String, enum: ['page', 'message', 'note_message', 'dm'], required: true },
  note: { type: Schema.Types.ObjectId, ref: 'Note', default: null },
  message: { type: Schema.Types.ObjectId, ref: 'GroupMessage', default: null },
  noteMessage: { type: Schema.Types.ObjectId, ref: 'NoteMessage', default: null },   // a message in a page's chat
  dm: { type: Schema.Types.ObjectId, ref: 'DirectMessage', default: null },           // a private message
  group: { type: Schema.Types.ObjectId, ref: 'Group', default: null },
  author: { type: Schema.Types.ObjectId, ref: 'User', default: null },     // who wrote the reported content
  reporter: { type: Schema.Types.ObjectId, ref: 'User', default: null },   // null: someone without an account (public link)
  via: { type: String, enum: ['app', 'public'], default: 'app' },
  reason: { type: String, enum: REPORT_REASONS, required: true },
  details: { type: String, default: '', trim: true, maxlength: 1000 },
  snapshot: { type: String, default: '', maxlength: 2500 },                 // what the content said when it was reported
  status: { type: String, enum: ['open', 'removed'], default: 'open' },
}, opts).index({ reporter: 1, note: 1, message: 1, createdAt: -1 }));

/**
 * A student's linked Zoom account (only needed to START meetings; anyone can join with the link).
 * The tokens are encrypted (AES-256-GCM) and never sent to the browser.
 */
export const ZoomLink = model('ZoomLink', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  zoomUserId: { type: String, required: true, index: true },
  email: { type: String, default: '' },
  access: { type: String, required: true },     // encrypted
  refresh: { type: String, required: true },    // encrypted
  expiresAt: { type: Date, required: true },
}, { timestamps: true }));

/** A video meeting of a study group: created through Zoom, or a link a member pasted (Zoom, Teams, Meet ...) */
export const GroupMeeting = model('GroupMeeting', new Schema({
  group: ref('Group'),
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  topic: { type: String, required: [true, 'Name the meeting'], trim: true, maxlength: 120 },
  provider: { type: String, enum: ['zoom', 'link', 'jitsi'], default: 'zoom' },   // jitsi: a free video call link, no account needed to join
  start: { type: Date, required: true },        // when it starts (for "now": the moment it was made)
  duration: { type: Number, default: 60, min: 5, max: 600 },   // minutes
  joinUrl: { type: String, required: true, maxlength: 1000 },
  zoomId: { type: String, default: '' },
  passcode: { type: String, default: '', maxlength: 40 },
}, opts).index({ group: 1, start: 1 }));

/** Earlier versions of a note page, saved automatically, so a page can be restored after a mistake */
export const NoteVersion = model('NoteVersion', new Schema({
  note: ref('Note'),
  user: { type: Schema.Types.ObjectId, ref: 'User', default: null },   // whose change came next (who "caused" the save)
  title: { type: String, default: '' },
  icon: { type: String, default: '' },
  content: { type: Schema.Types.Mixed, default: [] },
  length: { type: Number, default: 0 },                                 // characters of text, to show "1,240 characters"
  reason: { type: String, enum: ['auto', 'shrink'], default: 'auto' },  // shrink: saved just before a big part was removed
}, { timestamps: true }).index({ note: 1, createdAt: -1 }));

/** The chat on a shared note page: everyone who can open the page can read and write it */
export const NoteMessage = model('NoteMessage', new Schema({
  note: ref('Note'),
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, default: '', trim: true, maxlength: 2000 },   // may be empty when files are attached
  files: { type: [{ _id: false, id: { type: Schema.Types.ObjectId, ref: 'ChatFile' }, name: String, mimeType: String, size: Number, w: Number, h: Number }], default: undefined },   // pictures and files
  reactions: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, emoji: { type: String, required: true } }],
}, { timestamps: true }).index({ note: 1, createdAt: -1 }).index({ note: 1, updatedAt: -1 }));

/** When each person last looked at a chat (a study group's, or a shared page's): shows "Seen by …" */
export const ChatRead = model('ChatRead', new Schema({
  kind: { type: String, enum: ['group', 'note', 'dm'], required: true },
  ref: { type: Schema.Types.ObjectId, required: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  at: { type: Date, default: Date.now },
}).index({ kind: 1, ref: 1, user: 1 }, { unique: true }));

/** The notifications inbox (🔔): shares, group invites, @mentions, comments, meetings, suggestions */
export const Notification = model('Notification', new Schema({
  user: ref('User'),                                                         // who it is for
  actor: { type: Schema.Types.ObjectId, ref: 'User', default: null },       // who did it
  kind: { type: String, enum: ['share', 'group', 'invite', 'mention', 'comment', 'meeting', 'suggestion', 'contact', 'message'], required: true },
  title: { type: String, default: '', maxlength: 300 },
  body: { type: String, default: '', maxlength: 500 },
  url: { type: String, default: '', maxlength: 300 },
  read: { type: Boolean, default: false },
}, { timestamps: true }).index({ user: 1, createdAt: -1 }));

/**
 * A file dropped into a note (PDF, slides, audio, any file). Kept in the database, not on disk,
 * because the server's disk is wiped on every deploy. Pictures stay inside the note itself.
 */
export const NoteFile = fileModel('NoteFile', new Schema({
  user: ref('User'),                                                         // who added it (their storage)
  note: ref('Note'),                                                         // the page it was added to
  name: { type: String, required: true, maxlength: 255 },
  mimeType: { type: String, default: 'application/octet-stream', maxlength: 150 },
  size: { type: Number, required: true },
  data: { type: Buffer },   // the bytes, when not in cloud storage
  cloud: { type: { _id: false, p: String, key: String }, default: undefined },   // services/cloud.js: which service (r2/b2) and object
}, opts));

/** A comment thread on a piece of text in a note (the text is marked with the thread's id) */
export const NoteComment = model('NoteComment', new Schema({
  note: ref('Note'),
  quote: { type: String, default: '', maxlength: 500 },                     // the text it is about
  resolved: { type: Boolean, default: false },
  messages: [{ user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, text: { type: String, required: true, trim: true, maxlength: 2000 }, at: { type: Date, default: Date.now } }],
}, opts).index({ note: 1, createdAt: 1 }));

/** A suggested change to a page, from someone who can view it; the owner or an editor accepts or rejects it */
export const NoteSuggestion = model('NoteSuggestion', new Schema({
  note: ref('Note'),
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  message: { type: String, default: '', trim: true, maxlength: 500 },
  content: { type: [Schema.Types.Mixed], default: [] },                     // the page as suggested
  baseText: { type: String, default: '' },                                  // the page's text when the suggestion was made
  text: { type: String, default: '' },                                      // the suggested page's text
  status: { type: String, enum: ['open', 'accepted', 'rejected'], default: 'open' },
}, opts).index({ note: 1, status: 1 }));

/** Two people connected on the People page (like friends). `from` asked, `to` answers; accepted = contacts. */
export const Contact = model('Contact', new Schema({
  from: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  to: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['pending', 'accepted'], default: 'pending' },
}, { timestamps: true }).index({ from: 1, to: 1 }, { unique: true }));

/**
 * A private conversation between two people (Messages). `users` is sorted, so there is one per pair.
 * Between contacts it is 'open'. Someone who isn't a contact starts a 'request': it waits in the other
 * person's Message requests (and they get an email) until they reply or accept.
 */
export const DmThread = model('DmThread', new Schema({
  users: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], required: true },
  key: { type: String, required: true, unique: true },               // "<id>:<id>", smaller id first
  status: { type: String, enum: ['open', 'request'], default: 'open' },
  requester: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  lastAt: { type: Date, default: Date.now },
  lastText: { type: String, default: '', maxlength: 140 },
  lastFrom: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  emailedAt: { type: Date, default: null },                           // last request email (at most one a day)
  // Who muted this chat, and until when (far future = until they turn it back on): no notifications, no badge
  muted: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, until: { type: Date, required: true } }],
}, opts).index({ users: 1, lastAt: -1 }));

export const DirectMessage = model('DirectMessage', new Schema({
  thread: ref('DmThread'),
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  text: { type: String, default: '', trim: true, maxlength: 2000 },   // may be empty when files are attached
  files: { type: [{ _id: false, id: { type: Schema.Types.ObjectId, ref: 'ChatFile' }, name: String, mimeType: String, size: Number, w: Number, h: Number }], default: undefined },   // pictures and files
  reactions: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User', required: true }, emoji: { type: String, required: true } }],
}, opts).index({ thread: 1, createdAt: -1 }).index({ thread: 1, updatedAt: -1 }));

/**
 * A calendar the student connected by its private link (.ics): Blackboard, Canvas, Moodle, Google Calendar,
 * Outlook, Apple Calendar or any other. `deadlines`: its assignments and exams become tasks. `events`: its
 * events (classes, meetings, work) show in Study Schedule. The link is encrypted and never sent to the browser.
 */
export const CalendarLink = model('CalendarLink', new Schema({
  user: ref('User'),
  link: { type: String, required: true },
  service: { type: String, default: 'Calendar', maxlength: 30 },
  label: { type: String, default: '', trim: true, maxlength: 60 },
  deadlines: { type: Boolean, default: true },
  events: { type: Boolean, default: false },
  lastSync: Date,
  lastError: { type: String, default: '' },
  items: { type: Number, default: 0 },          // deadlines in the feed
  eventCount: { type: Number, default: 0 },     // events shown in Study Schedule
  ignored: { type: [String], default: undefined },   // imported deadlines the student deleted
}, { ...opts, toJSON: { ...opts.toJSON, transform: (doc, ret) => { opts.toJSON.transform(doc, ret); delete ret.link; delete ret.ignored; return ret; } } }));

/** An event from a connected calendar, shown (read-only) in Study Schedule. Replaced on every sync. */
export const CalendarEvent = model('CalendarEvent', new Schema({
  user: ref('User'),
  cal: ref('CalendarLink'),
  uid: { type: String, maxlength: 300 },
  title: { type: String, default: '', maxlength: 200 },
  date: isoDate,
  start: { type: String, default: '' },   // "HH:MM", '' for an all-day event
  end: { type: String, default: '' },
  location: { type: String, default: '', maxlength: 200 },
}, opts).index({ user: 1, date: 1 }));

/**
 * A connected-calendar event the student moved to another day or time. Kept apart from CalendarEvent,
 * which is rebuilt on every sync, and matched by the event's id in its feed and its original date.
 */
export const EventMove = model('EventMove', new Schema({
  user: ref('User'),
  cal: { type: Schema.Types.ObjectId, ref: 'CalendarLink', required: true },
  key: { type: String, required: true, maxlength: 420 },   // feed uid (or title) + original date
  fromDate: { type: String, required: true },
  date: isoDate,
  start: { type: String, default: '' },
  end: { type: String, default: '' },
}, opts).index({ user: 1, cal: 1, key: 1 }, { unique: true }).index({ user: 1, date: 1 }).index({ user: 1, fromDate: 1 }));

/**
 * A picture or file sent in a chat (study group, shared page, private message). Kept in the database
 * because Render's disk is wiped on every restart. `message` is set once the message is sent;
 * files never sent are removed after a day.
 */
export const ChatFile = fileModel('ChatFile', new Schema({
  user: ref('User'),
  kind: { type: String, enum: ['group', 'note', 'dm'], required: true },
  ref: { type: Schema.Types.ObjectId, required: true },
  message: { type: Schema.Types.ObjectId, default: null },
  name: { type: String, required: true, maxlength: 255 },
  mimeType: { type: String, default: 'application/octet-stream', maxlength: 150 },
  size: { type: Number, required: true },
  w: Number,
  h: Number,
  data: { type: Buffer },   // the bytes, when not in cloud storage
  cloud: { type: { _id: false, p: String, key: String }, default: undefined },   // services/cloud.js: which service (r2/b2) and object
}, opts).index({ message: 1 }).index({ kind: 1, ref: 1 }));

/** A set of flashcards (made by hand, or by the AI from a page, a file or pasted text) */
export const Deck = model('Deck', new Schema({
  user: ref('User'),
  title: { type: String, required: [true, 'Give the deck a name'], trim: true, maxlength: 120 },
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  source: { type: String, default: '', maxlength: 200 },   // "Page: Brain vessels", "File: lecture3.pdf"
}, opts));

/** One flashcard and where it is in its review schedule (services/srs.js) */
export const Card = model('Card', new Schema({
  user: ref('User'),
  deck: ref('Deck'),
  front: { type: String, required: [true, 'Write the front of the card'], trim: true, maxlength: 1000 },
  back: { type: String, required: [true, 'Write the back of the card'], trim: true, maxlength: 3000 },
  due: { type: Date, default: Date.now },
  interval: { type: Number, default: 0 },   // days until the next review
  ease: { type: Number, default: 2.5 },
  reps: { type: Number, default: 0 },       // reviews in a row answered right
  lapses: { type: Number, default: 0 },     // times forgotten after being learned
  lastAt: { type: Date, default: null },
}, opts).index({ user: 1, due: 1 }));

/** A problem seen in the app (server error, browser crash, failed save), grouped by kind (services/alerts.js) */
export const ErrorLog = model('ErrorLog', new Schema({
  key: { type: String, required: true, unique: true, maxlength: 64 },   // fingerprint: same problem → same row
  source: { type: String, enum: ['server', 'browser'], required: true },
  message: { type: String, maxlength: 600 },
  stack: { type: String, maxlength: 4000 },
  where: { type: String, maxlength: 300 },      // route or page
  status: Number,
  count: { type: Number, default: 1 },
  users: { type: [String], default: [] },       // a few user ids, to see how many people it hits
  last: { type: Date, default: Date.now },
  emailedCount: { type: Number, default: 0 },   // count when the last alert email went out
}, opts));

/** A practice exam the AI wrote from the student's material */
export const Exam = model('Exam', new Schema({
  user: ref('User'),
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  title: { type: String, trim: true, maxlength: 160, required: true },
  source: { type: String, maxlength: 200, default: '' },
  minutes: { type: Number, min: 0, max: 300, default: 0 },   // 0 = no time limit
  questions: { type: [{ _id: false,
    id: String,
    type: { type: String, enum: ['mc', 'short'] },
    q: { type: String, maxlength: 1500 },
    options: { type: [String], default: undefined },
    answer: Schema.Types.Mixed,          // option index (mc) or a model answer (short)
    explanation: { type: String, maxlength: 2000, default: '' },
    topic: { type: String, maxlength: 80, default: '' },
  }], default: [] },
}, opts));

/** One try at a practice exam, graded */
export const ExamAttempt = model('ExamAttempt', new Schema({
  user: ref('User'),
  exam: ref('Exam'),
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  seconds: { type: Number, default: 0 },
  score: { type: Number, default: 0 },   // 0-100
  results: { type: [{ _id: false, id: String, given: Schema.Types.Mixed, correct: Boolean, partial: Boolean, feedback: String, topic: String }], default: [] },
}, opts));

/** "When can we meet?": everyone marks the times they are free (pre-filled from their calendars) */
export const GroupPoll = model('GroupPoll', new Schema({
  group: ref('Group'),
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  title: { type: String, trim: true, maxlength: 120, default: '' },
  slots: { type: [Date], default: [] },             // start of each time slot
  slotMinutes: { type: Number, default: 30, min: 15, max: 120 },
  duration: { type: Number, default: 60, min: 15, max: 480 },   // how long the meeting will be
  answers: { type: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User' }, free: { type: [Number], default: [] }, at: Date }], default: [] },
  meeting: { type: Schema.Types.ObjectId, ref: 'GroupMeeting', default: null },   // set once a time is chosen
}, opts).index({ group: 1, createdAt: -1 }));

/** A card on a group's project board (to do, doing, done) */
export const BoardCard = model('BoardCard', new Schema({
  group: ref('Group'),
  createdBy: { type: Schema.Types.ObjectId, ref: 'User' },
  title: { type: String, required: [true, 'Name the card'], trim: true, maxlength: 200 },
  note: { type: String, trim: true, maxlength: 2000, default: '' },
  status: { type: String, enum: ['todo', 'doing', 'done'], default: 'todo' },
  owner: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  due: { type: String, default: null },             // YYYY-MM-DD
  rank: { type: Number, default: 0 },               // order inside its column
}, opts).index({ group: 1, status: 1, rank: 1 }));

/** A file kept in the database: material files and paper PDFs (Render's disk is wiped on each redeploy) */
export const StoredFile = fileModel('StoredFile', new Schema({
  user: ref('User'),
  kind: { type: String, enum: ['material', 'paper'], required: true },
  name: { type: String, maxlength: 255 },
  mimeType: { type: String, maxlength: 150, default: 'application/octet-stream' },
  size: Number,
  data: { type: Buffer },   // the bytes, when not in cloud storage
  cloud: { type: { _id: false, p: String, key: String }, default: undefined },   // services/cloud.js: which service (r2/b2) and object
}, opts));

/** A paper in the student's library */
export const Paper = model('Paper', new Schema({
  user: ref('User'),
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  type: { type: String, maxlength: 40, default: 'article' },     // article, conference, book, chapter, preprint, thesis, other
  title: { type: String, trim: true, maxlength: 500, required: true },
  authors: { type: [{ _id: false, given: { type: String, maxlength: 80 }, family: { type: String, maxlength: 80 } }], default: [] },
  year: { type: Number, min: 1000, max: 3000, default: null },
  venue: { type: String, trim: true, maxlength: 300, default: '' },  // journal or conference
  volume: { type: String, maxlength: 20, default: '' },
  issue: { type: String, maxlength: 20, default: '' },
  pages: { type: String, maxlength: 30, default: '' },
  publisher: { type: String, maxlength: 200, default: '' },
  doi: { type: String, trim: true, maxlength: 200, default: '' },
  arxiv: { type: String, trim: true, maxlength: 40, default: '' },
  url: { type: String, trim: true, maxlength: 1000, default: '' },
  abstract: { type: String, maxlength: 6000, default: '' },
  tags: { type: [String], default: [] },
  notes: { type: String, maxlength: 10000, default: '' },
  read: { type: Boolean, default: false },
  pdf: { type: Schema.Types.ObjectId, ref: 'StoredFile', default: null },
  pdfName: { type: String, maxlength: 255, default: '' },
  text: { type: String, default: '' },                            // the PDF's text (with [Page N]), for Ask AI
  pageCount: { type: Number, default: 0 },
  // Notebook guide (services/rag.js): a summary, key points and questions, written once from the paper
  guide: { type: { summary: String, points: [String], questions: [String], at: Date }, default: undefined },
}, opts).index({ user: 1, createdAt: -1 }));

/** A highlight in a PDF (a material file or a paper) */
export const Highlight = model('Highlight', new Schema({
  user: ref('User'),
  target: { type: String, enum: ['material', 'paper'], required: true },
  ref: { type: Schema.Types.ObjectId, required: true },
  page: { type: Number, min: 1, required: true },
  rects: { type: [{ _id: false, x: Number, y: Number, w: Number, h: Number }], default: [] },   // boxes as a share of the page (0-1)
  text: { type: String, maxlength: 4000, default: '' },
  color: { type: String, enum: ['yellow', 'green', 'blue', 'pink'], default: 'yellow' },
  note: { type: String, maxlength: 2000, default: '' },
}, opts).index({ user: 1, target: 1, ref: 1 }));

/** A lecture recording being turned into notes (the audio is not kept) */
export const Lecture = model('Lecture', new Schema({
  user: ref('User'),
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  title: { type: String, maxlength: 200, default: 'Lecture' },
  status: { type: String, enum: ['working', 'done', 'failed'], default: 'working' },
  step: { type: String, maxlength: 200, default: '' },
  progress: { type: Number, default: 0 },           // 0-100
  seconds: { type: Number, default: 0 },            // length of the audio
  transcript: { type: String, default: '' },
  notes: { type: String, default: '' },             // Markdown
  error: { type: String, maxlength: 500, default: '' },
}, opts).index({ user: 1, createdAt: -1 }));

/** A paper cut into passages for the notebook (RAG), with their search vectors when available */
export const PaperIndex = model('PaperIndex', new Schema({
  user: ref('User'),
  paper: { type: Schema.Types.ObjectId, ref: 'Paper', required: true, unique: true },
  sig: { type: String, default: '' },                 // changes when the paper's text changes
  chunks: { type: [{ _id: false, p: Number, t: String }], default: [] },   // page, text
  dim: { type: Number, default: 0 },
  vecs: { type: Buffer, default: null },              // Float32 vectors, one per passage (dim each)
}, opts));

/** A notebook conversation over a set of papers */
export const PaperChat = model('PaperChat', new Schema({
  user: ref('User'),
  key: { type: String, required: true },              // the papers' ids, sorted, joined
  papers: [{ type: Schema.Types.ObjectId, ref: 'Paper' }],
  messages: { type: [{ _id: false, role: { type: String, enum: ['user', 'ai'] }, text: String, cites: { type: [{ _id: false, n: Number, paper: String, page: Number, quote: String }], default: [] }, at: Date }], default: [] },
}, opts).index({ user: 1, key: 1 }, { unique: true }));

/**
 * Connecting Claude, ChatGPT or another AI app (MCP, routes/oauth.js and routes/mcp.js).
 * An app registers itself (OAuthClient); a student's "Allow" creates a grant, which holds a one-time code
 * and then a refresh token (both stored hashed). Removing the grant disconnects the app.
 */
export const OAuthClient = model('OAuthClient', new Schema({
  clientId: { type: String, required: true, unique: true },
  secretHash: { type: String, default: '' },          // empty for public clients (PKCE only)
  name: { type: String, default: '', maxlength: 100 },
  uri: { type: String, default: '', maxlength: 300 },
  redirectUris: { type: [String], default: [] },
  lastUsedAt: { type: Date, default: null },
}, opts));

export const OAuthGrant = model('OAuthGrant', new Schema({
  user: ref('User'),
  client: { type: String, required: true },           // OAuthClient.clientId
  clientName: { type: String, default: '', maxlength: 100 },
  scope: { type: String, default: 'read' },           // "read" or "read write"
  v: { type: Number, default: 0 },                    // the account's session version when allowed
  codeHash: { type: String, default: null },
  usedCode: { type: String, default: null, index: true },   // the code already exchanged: if it comes back, the connection is cut
  codeExpires: { type: Date, default: null },
  challenge: { type: String, default: '' },           // PKCE S256
  redirectUri: { type: String, default: '' },
  refreshHash: { type: String, default: null, index: true },
  lastUsedAt: { type: Date, default: null },
}, opts).index({ codeHash: 1 }));   // user is indexed by ref()

/** One-line summaries of a page's sections, for the outline beside the page (routes/noteOutline.js). key = hash of the section */
export const NoteSummary = model('NoteSummary', new Schema({
  note: { type: Schema.Types.ObjectId, ref: 'Note', required: true },
  key: { type: String, required: true, maxlength: 40 },
  summary: { type: String, default: '', maxlength: 300 },
}, opts).index({ note: 1, key: 1 }, { unique: true }));
