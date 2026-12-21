/**
 * Connected calendars: Blackboard, Canvas, Moodle, Google Calendar, Outlook, Apple Calendar or any .ics link.
 * Each one can add its deadlines (assignments, quizzes, exams) to the planner and/or show its events
 * (classes, meetings, work) in Study Schedule, and is kept up to date (see server/src/services/lms.js).
 */
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useData } from './store.jsx';
import { t } from './i18n.jsx';
import { Icon } from '../icons.jsx';

export const SOURCES = [
  { id: 'Blackboard', school: true, color: '#262626', letter: 'Bb', placeholder: 'https://mybb.gvsu.edu/…/learn.ics',
    steps: ['Open Blackboard and click **Calendar**.', 'Click **⚙ Calendar settings**, then **Share calendar**.', 'Copy the link (it ends in .ics).'] },
  { id: 'Google Calendar', color: '#1a73e8', letter: 'G', placeholder: 'https://calendar.google.com/calendar/ical/…/basic.ics',
    steps: ['On a computer, open **calendar.google.com** and click **⚙ › Settings**.', 'On the left, under **Settings for my calendars**, click your calendar.', 'Scroll to **Integrate calendar** and copy **Secret address in iCal format**.'] },
  { id: 'Outlook', color: '#0f6cbd', letter: 'O', placeholder: 'https://outlook.office365.com/owa/calendar/…/calendar.ics',
    steps: ['In Outlook on the web, open **⚙ Settings › Calendar › Shared calendars**.', 'Under **Publish a calendar**, choose your calendar and **Can view all details**, then **Publish**.', 'Copy the **ICS** link.'] },
  { id: 'Apple Calendar', color: '#ff3b30', letter: '', placeholder: 'webcal://p01-caldav.icloud.com/published/2/…',
    steps: ['In the Calendar app on a Mac, right-click (Control-click) your calendar and choose **Share Calendar…**.', 'Tick **Public Calendar**, then copy the link (webcal://…).', 'On iPhone: Calendars › ⓘ next to the calendar › Public Calendar › Share Link.'] },
  { id: 'Canvas', school: true, color: '#e13f2b', letter: 'C', placeholder: 'https://school.instructure.com/feeds/calendars/user_….ics',
    steps: ['In Canvas, open **Calendar**.', 'At the bottom right, click **Calendar Feed**.', 'Copy the link.'] },
  { id: 'Other', color: '#6b6b6b', letter: '…', placeholder: 'https://…/calendar.ics',
    steps: ['Find your calendar’s **export**, **share**, **subscribe** or **iCal / ICS** link (Moodle: Calendar › Export calendar › Get calendar URL).', 'Copy the private link. It usually ends in .ics or starts with webcal://.'] },
];
const srcOf = (service) => SOURCES.find((s) => s.id === service) || (['Moodle', 'Brightspace'].includes(service) ? { ...SOURCES[5], id: service, school: true } : SOURCES[5]);

const bold = (text) => text.split(/\*\*(.+?)\*\*/g).map((x, i) => (i % 2 ? <b key={i}>{x}</b> : x));
const ago = (d) => {
  if (!d) return '';
  const m = Math.round((Date.now() - new Date(d)) / 60000);
  if (m < 1) return t('just now');
  if (m < 60) return t('{n} min ago', { n: m });
  const h = Math.round(m / 60);
  return h < 24 ? t('{n} h ago', { n: h }) : new Date(d).toLocaleDateString();
};
function summary(r) {
  if (!r) return '';
  const bits = [];
  if (r.courses) bits.push(r.courses === 1 ? t('1 new course') : t('{n} new courses', { n: r.courses }));
  bits.push(r.added === 1 ? t('1 new deadline') : t('{n} new deadlines', { n: r.added }));
  if (r.updated) bits.push(r.updated === 1 ? t('1 date changed') : t('{n} dates changed', { n: r.updated }));
  if (r.events) bits.push(t('{n} events in your schedule', { n: r.events }));
  return bits.join(' · ');
}

function Logo({ service }) {
  const s = srcOf(service);
  return <span className="cal-logo" style={{ background: s.color }} aria-hidden="true">{s.id === 'Apple Calendar' ? <Icon name="calendar" size={15} /> : s.letter}</span>;
}

function AddCalendar({ onDone, onCancel, first }) {
  const { notify } = useData();
  const [src, setSrc] = useState(null);
  const [link, setLink] = useState('');
  const [label, setLabel] = useState('');
  const [deadlines, setDeadlines] = useState(true);
  const [events, setEvents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pick = (s) => { setSrc(s); setDeadlines(true); setEvents(!s.school); setError(''); };

  const connect = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const r = await api.post('/calendars', { link, label: label || (src.id === 'Other' ? '' : src.id), deadlines, events });
      notify(`${src.id === 'Other' ? t('Calendar') : src.id}: ${summary(r.result)}`);
      onDone(r.calendars);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  if (!src) {
    return (
      <div className="cal-add">
        <p className="cal-add-h">{first ? t('Where are your deadlines and classes?') : t('Add another calendar')}</p>
        <div className="cal-sources">
          {SOURCES.map((s) => (
            <button key={s.id} type="button" className="cal-source" onClick={() => pick(s)}>
              <Logo service={s.id} /><span>{t(s.id)}</span>
            </button>
          ))}
        </div>
        {onCancel && <button type="button" className="btn sm ghost" onClick={onCancel}>{t('Cancel')}</button>}
      </div>
    );
  }
  return (
    <form className="cal-add" onSubmit={connect}>
      <p className="cal-add-h"><Logo service={src.id} /> {t('Connect {name}', { name: t(src.id === 'Other' ? 'a calendar' : src.id) })}
        <button type="button" className="btn sm ghost" onClick={() => setSrc(null)}>{t('Change')}</button></p>
      <ol className="lms-steps">{src.steps.map((s) => <li key={s}>{bold(t(s))}</li>)}</ol>
      <label className="lms-link">
        <span className="sr-only">{t('Calendar link')}</span>
        <input type="text" inputMode="url" autoComplete="off" spellCheck={false} required value={link} onChange={(e) => setLink(e.target.value)} placeholder={src.placeholder} autoFocus />
      </label>
      {src.id === 'Other' && <label className="cal-label">{t('Name (optional)')}<input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder={t('e.g. Work schedule')} /></label>}
      <div className="cal-opts">
        <label className="check-row"><input type="checkbox" checked={deadlines} onChange={(e) => setDeadlines(e.target.checked)} />
          <span><b>{t('Add its assignments and exams to my deadlines')}</b><span className="muted">{src.school ? t('Courses are created for you.') : t('Only items that name a course and say what they are, like “CIS 641 Quiz 3” or “MATH 201 homework due”.')}</span></span></label>
        <label className="check-row"><input type="checkbox" checked={events} onChange={(e) => setEvents(e.target.checked)} />
          <span><b>{t('Show its events in my Study Schedule')}</b><span className="muted">{t('Classes, meetings and work, so you can plan study time around them (the next 10 weeks).')}</span></span></label>
      </div>
      <p className="note"><Icon name="shield" size={13} /> {t('This link is private, like a password to your calendar. StudyPilot stores it encrypted, only reads from it, and you can disconnect anytime.')}</p>
      {error && <p className="error-box">{error}</p>}
      <span className="lms-actions">
        <button type="submit" className="btn primary" disabled={busy || !link.trim() || (!deadlines && !events)}>{busy ? t('Importing…') : t('Connect')}</button>
        <button type="button" className="btn" onClick={onCancel || (() => setSrc(null))} disabled={busy}>{t('Cancel')}</button>
      </span>
    </form>
  );
}

function CalendarRow({ cal, onChange }) {
  const { reload, notify } = useData();
  const [busy, setBusy] = useState(false);
  const call = async (fn, msg) => {
    setBusy(true);
    try { const r = await fn(); onChange(r.calendars); await reload(); if (msg) notify(msg(r)); window.dispatchEvent(new Event('sa-calendars')); } catch (err) { notify(err.message); } finally { setBusy(false); }
  };
  const name = cal.label || cal.service;
  const bits = [];
  if (cal.deadlines) bits.push(cal.items === 1 ? t('1 deadline') : t('{n} deadlines', { n: cal.items }));
  if (cal.events) bits.push(cal.eventCount === 1 ? t('1 event') : t('{n} events', { n: cal.eventCount }));
  return (
    <div className="cal-row">
      <Logo service={cal.service} />
      <div className="lms-text">
        <b data-no-translate>{name}</b>
        <span className="muted">{cal.lastError ? <span className="lms-err">{cal.lastError}</span> : `${bits.join(' · ')} · ${t('updated {when}', { when: ago(cal.lastSync) })}`}</span>
        <span className="cal-toggles">
          <button type="button" className={`chip-toggle ${cal.deadlines ? 'on' : ''}`} disabled={busy} aria-pressed={cal.deadlines}
            onClick={() => call(() => api.patch(`/calendars/${cal.id}`, { deadlines: !cal.deadlines }))}><Icon name="check" size={12} /> {t('Deadlines')}</button>
          <button type="button" className={`chip-toggle ${cal.events ? 'on' : ''}`} disabled={busy} aria-pressed={cal.events}
            onClick={() => call(() => api.patch(`/calendars/${cal.id}`, { events: !cal.events }))}><Icon name="calendar" size={12} /> {t('Events in schedule')}</button>
        </span>
      </div>
      <span className="lms-actions">
        <button type="button" className="btn sm" disabled={busy} onClick={() => call(() => api.post(`/calendars/${cal.id}/sync`), (r) => `${name}: ${summary(r.result)}`)}>
          <Icon name="refresh" size={14} /> {busy ? t('Importing…') : t('Sync now')}</button>
        <button type="button" className="btn sm ghost" disabled={busy} onClick={() => {
          if (window.confirm(t('Disconnect {name}? Imported courses and deadlines stay; its events leave your Study Schedule.', { name }))) call(() => api.del(`/calendars/${cal.id}`), () => t('{name} disconnected', { name }));
        }}>{t('Disconnect')}</button>
      </span>
    </div>
  );
}

/** The "Your calendars" panel (Courses, Study Schedule, and the first-run Dashboard) */
export function ConnectCalendars({ compact = false, bare = false }) {
  const { reload } = useData();
  const [cals, setCals] = useState(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { api.get('/calendars').then(setCals).catch(() => setCals([])); }, []);
  if (!cals) return null;
  const done = async (list) => { setCals(list); setAdding(false); await reload(); window.dispatchEvent(new Event('sa-calendars')); };

  return (
    <div className={`${bare ? '' : 'panel '}lms ${compact ? 'compact' : ''} ${bare ? 'bare' : ''}`}>
      {bare ? (
        <div className="lms-bare-add">
          {compact && <b><Icon name="calendar" size={15} /> {t('Calendars')}{!cals.length && <span className="muted small"> · {t('Blackboard, Canvas, Google, Outlook, Apple…')}</span>}</b>}
          {!adding && <button type="button" className={`btn sm ${compact && cals.length ? '' : 'primary'}`} onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {cals.length ? t('Add a calendar') : t('Connect a calendar')}</button>}
        </div>
      ) : <div className="lms-row">
        {!compact && <span className="lms-logo" aria-hidden="true"><Icon name="link" size={18} /></span>}
        <div className="lms-text">
          <b>{cals.length ? t('Your calendars') : t('Import your calendars')}</b>
          {(!compact || !cals.length) && <span className="muted">{compact
            ? t('Blackboard, Google Calendar, Outlook, Apple… Deadlines are added for you and classes show in your schedule.')
            : t('Blackboard, Canvas, Google Calendar, Outlook, Apple Calendar or any calendar link: deadlines are added for you, events show in your Study Schedule, and everything stays up to date.')}</span>}
        </div>
        {!adding && <span className="lms-actions"><button type="button" className="btn sm primary" onClick={() => setAdding(true)}><Icon name="plus" size={14} /> {cals.length ? t('Add a calendar') : t('Connect a calendar')}</button></span>}
      </div>}
      {cals.map((c) => <CalendarRow key={c.id} cal={c} onChange={setCals} />)}
      {adding && <AddCalendar first={!cals.length} onDone={done} onCancel={() => setAdding(false)} />}
    </div>
  );
}

/** Events from connected calendars for the days shown (Study Schedule) */
export function useCalendarEvents(from, to) {
  const [events, setEvents] = useState([]);
  useEffect(() => {
    let stop = false;
    const load = () => api.get(`/calendars/events?from=${from}&to=${to}`).then((e) => { if (!stop) setEvents(e); }).catch(() => {});
    load();
    window.addEventListener('sa-calendars', load);
    return () => { stop = true; window.removeEventListener('sa-calendars', load); };
  }, [from, to]);
  return events;
}
