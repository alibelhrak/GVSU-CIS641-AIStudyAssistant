import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { t } from '../lib/i18n.jsx';
import { Icon } from '../icons.jsx';
import { ReportDialog } from './Report.jsx';
import { ChatThread, useChatFeed } from './chatKit.jsx';
import { ChatComposer } from '../lib/chatFiles.jsx';

const seenKey = (id) => `sa-pchat-seen-${id}`;
const readSeen = (id) => { try { return localStorage.getItem(seenKey(id)) || ''; } catch { return ''; } };
const markSeen = (id, at) => { try { if (at) localStorage.setItem(seenKey(id), at); } catch { /* private mode */ } };

/** How many messages arrived since this student last opened the page's chat (checked every 20 s while it is closed) */
export function usePageChatUnread(noteId, enabled, open) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (!enabled || open || !noteId) { setCount(0); return undefined; }
    let stop = false;
    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      const seen = readSeen(noteId);
      const list = await api.get(`/notes/${noteId}/messages${seen ? `?after=${encodeURIComponent(seen)}` : ''}`).catch(() => null);
      if (!stop && list) setCount(list.filter((m) => !m.me).length);
    };
    check();
    const timer = setInterval(check, 20000);
    return () => { stop = true; clearInterval(timer); };
  }, [noteId, enabled, open]);
  return count;
}

/** The chat on a shared page: everyone who can open the page talks here, next to it */
export default function PageChat({ note, notify, onClose }) {
  const [reporting, setReporting] = useState(null);
  const box = useRef(null);
  const stick = useRef(true);
  const input = useRef(null);

  const scroll = () => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; };
  const feed = useChatFeed(`/notes/${note.id}/messages`, { onNew: () => requestAnimationFrame(scroll), onError: (err) => notify(err.message) });
  const { msgs, reads } = feed;
  // the unread badge on the Chat button counts from the newest message seen here
  useEffect(() => { if (msgs) markSeen(note.id, msgs.at(-1)?.at || new Date().toISOString()); }, [msgs, note.id]);
  useEffect(() => { stick.current = true; }, [note.id]);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape' && !reporting) onClose(); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [reporting, onClose]);

  const send = async (text, files) => {
    try {
      const m = await api.post(`/notes/${note.id}/messages`, { text, files });
      feed.add(m);
      stick.current = true; requestAnimationFrame(scroll);
      return true;
    } catch (err) { notify(err.message); return false; }
  };
  const remove = async (m) => {
    try { await api.del(`/notes/${note.id}/messages/${m.id}`); feed.remove(m.id); } catch (err) { notify(err.message); }
  };
  const owner = note.role === 'owner' || !note.role;

  return (
    <aside className="nai pchat" aria-label="Page chat">
      <header className="nai-head">
        <span className="pchat-mark" aria-hidden="true"><Icon name="chat" size={16} /></span>
        <b>Page chat</b>
        <span className="nai-head-tools">
          <button className="icon-btn" type="button" title="Close (Esc)" aria-label="Close" onClick={onClose}><Icon name="close" size={17} /></button>
        </span>
      </header>
      <div className="gchat-list pchat-list" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {msgs === null ? <div className="chat-loading"><span className="thinking"><i /><i /><i /></span></div>
          : msgs.length === 0 ? (
            <div className="pchat-empty">
              <Icon name="chat" size={28} />
              <b>Talk about this page</b>
              <p className="muted">Everyone who can open <span data-no-translate>{note.icon} {note.title || t('Untitled')}</span> sees this chat. Ask a question, split the work, or say what you changed.</p>
            </div>
          ) : <ChatThread msgs={msgs} reads={reads} onReact={feed.react} canDelete={(m) => m.me || owner} onDelete={remove} onReport={setReporting} />}
      </div>
      <ChatComposer kind="note" chatRef={note.id} onSend={send} onError={notify} inputRef={input} className="pchat-compose" placeholder={t('Message everyone on this page…')} />
      {reporting && <ReportDialog kind="note_message" id={reporting.id} name={`${reporting.user.name}: ${(reporting.text || reporting.files?.[0]?.name || '').slice(0, 80)}`} onClose={() => setReporting(null)} />}
    </aside>
  );
}
