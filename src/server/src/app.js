import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { requireAuth } from './middleware/auth.js';
import { notFound, errorHandler } from './middleware/error.js';
import { llmEnabled, chatEnabled } from './config.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';
import taskRoutes from './routes/tasks.js';
import sessionRoutes from './routes/sessions.js';
import logRoutes from './routes/logs.js';
import materialRoutes from './routes/materials.js';
import recommendationRoutes from './routes/recommendations.js';
import chatRoutes from './routes/chat.js';
import conversationRoutes from './routes/conversations.js';
import noteRoutes from './routes/notes.js';
import folderRoutes from './routes/folders.js';
import trashRoutes from './routes/trash.js';
import groupExtraRoutes from './routes/groupExtras.js';
import groupRoutes from './routes/groups.js';
import publicRoutes from './routes/public.js';
import reportRoutes from './routes/reports.js';
import zoomRoutes, { publicZoom } from './routes/zoom.js';
import linkRoutes from './routes/links.js';
import searchRoutes from './routes/search.js';
import notificationRoutes from './routes/notifications.js';
import reminderRoutes, { publicReminders } from './routes/reminders.js';
import clientErrorRoutes from './routes/clientErrors.js';
import paperRoutes from './routes/papers.js';
import highlightRoutes from './routes/highlights.js';
import lectureRoutes from './routes/lectures.js';
import examRoutes from './routes/exams.js';
import flashcardRoutes from './routes/flashcards.js';
import noteFileRoutes, { publicNoteFiles } from './routes/noteFiles.js';
import chatFileRoutes, { publicChatFiles } from './routes/chatFiles.js';
import peopleRoutes from './routes/people.js';
import lmsRoutes from './routes/lms.js';
import messageRoutes from './routes/messages.js';
import mcpRoutes from './routes/mcp.js';
import contactRoutes from './routes/contact.js';
import noteOutlineRoutes from './routes/noteOutline.js';
import { oauthRoutes, publicOAuth, wellKnown } from './routes/oauth.js';

export function createApp() {
  const app = express();
  app.use(cors({ exposedHeaders: ['WWW-Authenticate', 'Mcp-Session-Id'] }));   // AI apps read the sign-in hint on a 401
  app.use(express.json({ limit: '24mb', verify: (req, _res, buf) => { if (req.originalUrl.startsWith('/api/zoom/webhook')) req.rawBody = buf.toString('utf8'); } }));   // room for pictures attached in Ask AI

  app.get('/api/health', (_req, res) => res.json({ ok: true, llm: llmEnabled(), chat: chatEnabled() }));
  app.use('/api/auth', authRoutes);
  // Claude, ChatGPT and other AI apps (MCP): the endpoint, how to sign in, and the sign-in itself
  app.use('/mcp', mcpRoutes);
  app.use('/.well-known', wellKnown);
  app.use('/api/oauth', publicOAuth);
  app.use('/api/contact', contactRoutes);       // the Contact us form (no login needed)           // register, token, revoke, consent-page check (no login)
  app.use('/api/reminders', publicReminders);   // the scheduler and the email unsubscribe link (no login)
  app.use('/api/public', publicRoutes);         // pages shared to the web (no login)
  app.use('/api/zoom', publicZoom);             // Zoom sends students back here after linking, and its webhook (no login)
  app.use('/api/chat-files', publicChatFiles);  // pictures and files in chats, by their signed link
  app.use('/api/note-files', publicNoteFiles);  // files in notes, by their signed link (no login)
  app.use('/api/client-errors', clientErrorRoutes);   // the browser reports crashes and failed saves (login optional)
  app.use('/api/reports', reportRoutes);       // reporting harmful content (login optional), and the moderator's link

  // Everything below under /api needs a valid login token
  app.use('/api', requireAuth);
  app.use('/api/courses', courseRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/sessions', sessionRoutes);
  app.use('/api/logs', logRoutes);
  app.use('/api/materials', materialRoutes);
  app.use('/api/recommendations', recommendationRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/note-files', noteFileRoutes);
  app.use('/api/chat-files', chatFileRoutes);
  app.use('/api/notes', noteRoutes);
  app.use('/api/folders', folderRoutes);
  app.use('/api/trash', trashRoutes);
  app.use('/api/groups/:id', groupExtraRoutes);   // meeting polls, project board, video call now
  app.use('/api/groups', groupRoutes);
  app.use('/api/people', peopleRoutes);           // profiles, suggestions and contacts
  app.use('/api/messages', messageRoutes);        // private chats between two people
  app.use('/api/calendars', lmsRoutes);           // connected calendars: Blackboard, Google, Outlook, Apple…
  app.use('/api/zoom', zoomRoutes);
  app.use('/api/links', linkRoutes);             // link previews for Web bookmark blocks
  app.use('/api/search', searchRoutes);           // Quick Find (Ctrl+K)
  app.use('/api/notifications', notificationRoutes);   // the 🔔 inbox
  app.use('/api/reminders', reminderRoutes);
  app.use('/api/flashcards', flashcardRoutes);
  app.use('/api/exams', examRoutes);
  app.use('/api/papers', paperRoutes);              // paper library: DOI/arXiv/PDF, citations, Ask AI over papers
  app.use('/api/highlights', highlightRoutes);      // highlights in PDFs (materials and papers)
  app.use('/api/lectures', lectureRoutes);         // lecture recordings → transcript → notes
  app.use('/api/oauth', oauthRoutes);             // Allow on the consent page; connected AI apps in Settings
  app.use('/api/note-outline', noteOutlineRoutes);   // summaries for the outline beside a page

  // Online (Render): also serve the built React app from client/dist.
  // Every address that is not /api gets index.html, so React Router can show the right page.
  const dist = path.resolve(process.env.CLIENT_DIST || '../client/dist');
  if (fs.existsSync(dist)) {
    // Android app link check (Google Play): Express hides folders starting with a dot unless allowed
    app.use('/.well-known', express.static(path.join(dist, '.well-known'), { dotfiles: 'allow' }));
    app.use(express.static(dist));
    app.get(/^\/(?!api(\/|$)).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }

  // These two must stay LAST
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
