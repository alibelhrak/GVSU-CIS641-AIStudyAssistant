/**
 * Messages: private chats, like iMessage or GroupMe direct messages.
 * Left: your chats, and "Requests" (messages from people who aren't your contacts yet).
 * Right: one conversation. /messages/:id opens a chat; /messages/new/:userId starts one from a profile.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useData } from '../lib/store.jsx';
import { t } from '../lib/i18n.jsx';
import { Icon } from '../icons.jsx';
import { Face } from './NoteShare.jsx';
import { ReactButton, Reactions, SeenLine, useChatFeed } from './chatKit.jsx';
import { ReportDialog } from './Report.jsx';

const timeOf = (iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayOf = (iso) => new Date(iso).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
const FAR = 9000;   // a year after this means "until I turn it back on"
const mutedText = (until) => {
  if (!until) return '';
  const d = new Date(until);
  if (d.getFullYear() > FAR) return t('Muted');
  return t('Muted until {when}', { when: d.toDateString() === new Date().toDateString() ? timeOf(until) : d.toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' }) });
};
const MUTE_OPTIONS = [['1h', 'For 1 hour'], ['8h', 'For 8 hours'], ['1d', 'For 1 day'], ['1w', 'For 1 week'], ['forever', 'Until I turn it back on']];

/** The bell in a chat's header: mute for a while, or unmute */
function MuteButton({ id, muted, onChange }) {
  const { notify } = useData();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);
  const mute = async (key) => {
    setOpen(false);
    try { const r = await api.post(`/messages/${id}/mute`, { for: key }); onChange(r.muted); notify(t('Chat muted. You won’t get notifications for it.')); } catch (err) { notify(err.message); }
  };
  const unmute = async () => {
    try { await api.del(`/messages/${id}/mute`); onChange(null); notify(t('Chat unmuted')); } catch (err) { notify(err.message); }
  };
  if (muted) {
    return <button type="button" className="btn sm dm-muted" onClick={unmute} title={t('Unmute')}><Icon name="bellOff" size={14} /> {mutedText(muted)} · {t('Unmute')}</button>;
  }
  return (
    <span className="menu-wrap" ref={ref}>
      <button type="button" className="icon-btn" onClick={() => setOpen((v) => !v)} aria-label={t('Mute this chat')} title={t('Mute this chat')} aria-expanded={open}><Icon name="bell" size={17} /></button>
      {open && (
        <span className="people-menu dm-mute-menu" role="menu">
          <span className="dm-mute-h">{t('Mute notifications')}</span>
          {MUTE_OPTIONS.map(([k, label]) => <button key={k} type="button" role="menuitem" onClick={() => mute(k)}>{t(label)}</button>)}
        </span>
      )}
    </span>
  );
}

const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const days = Math.floor((Date.now() - d) / 86400000);
  if (d.toDateString() === new Date().toDateString()) return timeOf(iso);
  return days < 7 ? d.toLocaleDateString([], { weekday: 'short' }) : d.toLocaleDateString([], { month: 'short', day: 'numeric' });
};

export default function Messages() {
  const { id, userId } = useParams();
  const [lists, setLists] = useState(null);
  const [tab, setTab] = useState('chats');

  const load = useCallback(() => api.get('/messages').then((d) => { setLists(d); window.dispatchEvent(new Event('sa-messages')); }).catch(() => setLists({ chats: [], requests: [] })), []);
  useEffect(() => { load(); const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 8000); return () => clearInterval(timer); }, [load]);
  // Opening a request from an email or the Inbox shows the Requests tab
  useEffect(() => { if (id && lists?.requests.some((r) => r.id === id)) setTab('requests'); }, [id, lists]);

  const list = lists ? (tab === 'chats' ? lists.chats : lists.requests) : null;
  const open = Boolean(id || userId);

  return (
    <div className={`dm ${open ? 'dm-open' : ''}`}>
      <aside className="dm-side">
        <div className="dm-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'chats'} className={tab === 'chats' ? 'on' : ''} onClick={() => setTab('chats')}>{t('Chats')}</button>
          <button type="button" role="tab" aria-selected={tab === 'requests'} className={tab === 'requests' ? 'on' : ''} onClick={() => setTab('requests')}>
            {t('Requests')}{lists?.requests.length > 0 && <span className="count">{lists.requests.length}</span>}
          </button>
        </div>
        {tab === 'requests' && <p className="note dm-note">{t('Messages from people who aren’t your contacts. They don’t know you’ve read them until you reply or accept.')}</p>}
        <div className="dm-list">
          {list === null ? <div className="skeleton" style={{ height: 160 }} />
            : list.length === 0 ? (
              <p className="dm-empty muted">{tab === 'chats'
                ? <>{t('No messages yet.')} <Link to="/people">{t('Find someone on the People page')}</Link> {t('and press Message.')}</>
                : t('No message requests.')}</p>)
              : list.map((c) => (
                <Link key={c.id} to={`/messages/${c.id}`} className={`dm-item ${c.id === id ? 'on' : ''} ${c.unread ? 'unread' : ''}`}>
                  <Face person={c.person} size={40} />
                  <span className="dm-item-text">
                    <span className="dm-item-top"><b data-no-translate>{c.person.name}</b>{c.muted && <Icon name="bellOff" size={12} />}<span className="dm-when">{when(c.lastAt)}</span></span>
                    <span className="dm-last" data-no-translate>{c.lastFromMe ? `${t('You')}: ` : ''}{c.lastText}</span>
                  </span>
                  {c.unread && <span className={`dm-dot ${c.muted ? 'muted' : ''}`} aria-label={t('Unread')} />}
                </Link>
              ))}
        </div>
      </aside>
      <section className="dm-main">
        {id ? <Conversation key={id} id={id} onChanged={load} />
          : userId ? <NewConversation key={userId} userId={userId} onChanged={load} />
            : <div className="dm-blank"><Icon name="mail" size={34} /><p>{t('Choose a chat, or open someone’s profile and press Message.')}</p></div>}
      </section>
    </div>
  );
}

function Header({ person, sub, children }) {
  return (
    <header className="dm-head">
      <Link to="/messages" className="icon-btn dm-back" aria-label={t('Back to chats')}><Icon name="back" size={16} /></Link>
      <Link to={`/people/${person.id}`} className="dm-who">
        <Face person={person} size={34} />
        <span><b data-no-translate>{person.name}</b>{sub && <em>{sub}</em>}</span>
      </Link>
      <span className="dm-head-actions">{children}</span>
    </header>
  );
}

function Composer({ onSend, disabled, placeholder }) {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const send = async (e) => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try { if (await onSend(body)) setText(''); } finally { setSending(false); }
  };
  return (
    <form className="gchat-compose dm-compose" onSubmit={send}>
      <textarea rows={1} value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder || t('Message…')} maxLength={2000} aria-label={t('Message')} disabled={disabled}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} autoFocus />
      <button className="btn primary" type="submit" disabled={disabled || !text.trim() || sending} aria-label={t('Send')}><Icon name="send" size={16} /></button>
    </form>
  );
}

/** A first message to someone, from their profile */
function NewConversation({ userId, onChanged }) {
  const navigate = useNavigate();
  const { notify } = useData();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get(`/messages/with/${userId}`).then((d) => (d.thread ? navigate(`/messages/${d.thread}`, { replace: true }) : setInfo(d))).catch((err) => setError(err.message));
  }, [userId, navigate]);
  if (error) return <div className="dm-blank"><p className="error-box">{error}</p></div>;
  if (!info) return <div className="dm-blank"><div className="skeleton" style={{ height: 120, width: '60%' }} /></div>;
  const send = async (text) => {
    try {
      const r = await api.post(`/messages/with/${userId}`, { text });
      await onChanged();
      navigate(`/messages/${r.thread}`, { replace: true });
      return true;
    } catch (err) { notify(err.message); return false; }
  };
  return (
    <>
      <Header person={info.person} sub={info.contact ? t('Contact') : ''} />
      <div className="dm-scroll">
        <div className="dm-start">
          <Face person={info.person} size={72} />
          <b data-no-translate>{info.person.name}</b>
          <p className="muted">{info.contact ? t('Say hi 👋') : t('You aren’t contacts yet, so this will be a message request: they get an email and see it in their Requests. You can send up to 3 messages until they answer.')}</p>
        </div>
      </div>
      <Composer onSend={send} placeholder={t('Write your first message…')} />
    </>
  );
}

function Conversation({ id, onChanged }) {
  const navigate = useNavigate();
  const { notify } = useData();
  const [info, setInfo] = useState(null);
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(null);
  const box = useRef(null);
  const stick = useRef(true);
  const scroll = () => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; };
  const feed = useChatFeed(`/messages/${id}/messages`, { onNew: () => { setTimeout(scroll, 0); onChanged(); } });
  const { msgs, reads } = feed;

  const refresh = useCallback(() => api.get(`/messages/${id}`).then(setInfo).catch((err) => setError(err.message)), [id]);
  useEffect(() => { refresh(); }, [refresh]);

  if (error) return <div className="dm-blank"><p className="error-box">{error}</p></div>;
  if (!info) return <div className="dm-blank"><div className="skeleton" style={{ height: 120, width: '60%' }} /></div>;

  const send = async (text) => {
    try {
      const m = await api.post(`/messages/${id}/messages`, { text });
      feed.add(m); stick.current = true; setTimeout(scroll, 0);
      refresh(); onChanged();
      return true;
    } catch (err) { notify(err.message); return false; }
  };
  const accept = async () => { try { await api.post(`/messages/${id}/accept`); await refresh(); onChanged(); } catch (err) { notify(err.message); } };
  const decline = async () => {
    if (!window.confirm(t('Delete this message request? The conversation is removed. To stop {name} from messaging you again, block them on their profile.', { name: info.person.name }))) return;
    try { await api.del(`/messages/${id}`); onChanged(); navigate('/messages'); } catch (err) { notify(err.message); }
  };
  const removeMsg = async (mid) => { try { await api.del(`/messages/${id}/messages/${mid}`); feed.remove(mid); onChanged(); } catch (err) { notify(err.message); } };

  let lastDay = '';
  return (
    <>
      <Header person={info.person} sub={info.contact ? t('Contact') : info.status === 'request' ? (info.incoming ? t('Message request') : t('Request sent')) : ''}>
        {!(info.status === 'request' && info.incoming) && <MuteButton id={id} muted={info.muted} onChange={(m) => { setInfo({ ...info, muted: m }); onChanged(); }} />}
      </Header>
      <div className="dm-scroll gchat-list" ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 60; }}>
        {msgs === null ? <div className="chat-loading"><span className="thinking"><i /><i /><i /></span></div>
          : msgs.map((m, i) => {
            const day = dayOf(m.at); const showDay = day !== lastDay; lastDay = day;
            const grouped = i > 0 && msgs[i - 1].user.id === m.user.id && !showDay && new Date(m.at) - new Date(msgs[i - 1].at) < 5 * 60000;
            return (
              <div key={m.id}>
                {showDay && <p className="gchat-day">{day}</p>}
                <div className={`gchat-msg ${m.me ? 'me' : ''} ${grouped ? 'grouped' : ''}`}>
                  {!m.me && !grouped && <Face person={m.user} size={28} />}
                  <div className="gchat-bubble-wrap">
                    <div className="gchat-bubble" data-no-translate>{m.text}</div>
                    <Reactions m={m} onReact={feed.react} />
                    <span className="gchat-time">{timeOf(m.at)}<ReactButton m={m} onReact={feed.react} />{m.me
                      ? <button type="button" onClick={() => removeMsg(m.id)} aria-label={t('Delete message')} title={t('Delete')}><Icon name="trash" size={11} /></button>
                      : <button type="button" onClick={() => setReporting(m)} aria-label={t('Report this message')} title={t('Report')}><Icon name="flag" size={11} /></button>}</span>
                    {!(info.status === 'request' && !info.incoming) && <SeenLine msgs={msgs} reads={reads} m={m} />}
                  </div>
                </div>
              </div>
            );
          })}
      </div>
      {reporting && <ReportDialog kind="dm" id={reporting.id} name={`${reporting.user.name}: ${reporting.text.slice(0, 80)}`} onClose={() => setReporting(null)} />}
      {info.incoming && info.status === 'request' ? (
        <div className="dm-request">
          <p><b data-no-translate>{info.person.name}</b> {t('wants to message you. They won’t know you’ve read this until you reply or accept.')}</p>
          <span className="people-actions">
            <button type="button" className="btn primary" onClick={accept}><Icon name="tick" size={14} /> {t('Accept')}</button>
            <button type="button" className="btn" onClick={decline}>{t('Delete')}</button>
            <Link className="btn ghost" to={`/people/${info.person.id}`}>{t('View profile')}</Link>
          </span>
          <Composer onSend={send} placeholder={t('Reply (this accepts the request)…')} />
        </div>
      ) : (
        <>
          {info.status === 'request' && <p className="note dm-pending">{info.pendingLeft > 0
            ? t('Message request sent. You can send {n} more until they answer.', { n: info.pendingLeft })
            : t('Message request sent. Wait for them to answer before sending more.')}</p>}
          <Composer onSend={send} disabled={!info.canSend || (info.status === 'request' && info.pendingLeft === 0)} />
        </>
      )}
    </>
  );
}
