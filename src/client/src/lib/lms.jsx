/**
 * Connect Blackboard: paste the private calendar link once, and StudyPilot imports every course and
 * deadline, then keeps them up to date (see server/src/services/lms.js).
 */
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { useData } from './store.jsx';
import { t } from './i18n.jsx';
import { Icon } from '../icons.jsx';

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
  return bits.join(' · ');
}

export function ConnectBlackboard({ compact = false }) {
  const { reload, notify } = useData();
  const [st, setSt] = useState(null);
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { api.get('/lms').then(setSt).catch(() => setSt({ connected: false })); }, []);

  const done = async (r) => {
    setSt(r);
    await reload();
    notify(`${r.service || 'Blackboard'}: ${summary(r.result)}`);
  };
  const connect = async (e) => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await done(await api.post('/lms', { link })); setOpen(false); setLink(''); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  const sync = async () => {
    setBusy(true); setError('');
    try { await done(await api.post('/lms/sync')); } catch (err) { setError(err.message); setSt((s) => ({ ...s, lastError: err.message })); } finally { setBusy(false); }
  };
  const disconnect = async () => {
    if (!window.confirm(t('Disconnect Blackboard? Your imported courses and deadlines stay; they just stop updating.'))) return;
    try { setSt(await api.del('/lms')); notify(t('Blackboard disconnected')); } catch (err) { notify(err.message); }
  };

  if (!st) return null;

  if (st.connected) {
    return (
      <div className={`panel lms ${compact ? 'compact' : ''}`}>
        <div className="lms-row">
          <span className="lms-logo" aria-hidden="true"><Icon name="link" size={18} /></span>
          <div className="lms-text">
            <b>{t('Connected to {service}', { service: st.service || 'Blackboard' })}</b>
            <span className="muted">
              {st.lastError ? <span className="lms-err">{st.lastError}</span>
                : t('{n} deadlines · updated {when} · checks again every few hours', { n: st.items, when: ago(st.lastSync) })}
            </span>
          </div>
          <span className="lms-actions">
            <button type="button" className="btn sm" onClick={sync} disabled={busy}><Icon name="refresh" size={14} /> {busy ? t('Importing…') : t('Sync now')}</button>
            <button type="button" className="btn sm ghost" onClick={disconnect} disabled={busy}>{t('Disconnect')}</button>
          </span>
        </div>
        {error && !st.lastError && <p className="error-box">{error}</p>}
      </div>
    );
  }

  return (
    <div className={`panel lms ${compact ? 'compact' : ''}`}>
      <div className="lms-row">
        <span className="lms-logo" aria-hidden="true"><Icon name="link" size={18} /></span>
        <div className="lms-text">
          <b>{t('Import everything from Blackboard')}</b>
          <span className="muted">{t('Your courses, assignments, quizzes and exams, added for you and kept up to date. Canvas and Moodle work too.')}</span>
        </div>
        {!open && <span className="lms-actions"><button type="button" className="btn sm primary" onClick={() => setOpen(true)}>{t('Connect Blackboard')}</button></span>}
      </div>
      {open && (
        <form className="lms-form" onSubmit={connect}>
          <ol className="lms-steps">
            <li>{t('Open Blackboard and click')} <b>{t('Calendar')}</b>.</li>
            <li>{t('Click the')} <b>⚙ {t('Calendar settings')}</b> {t('button, then')} <b>{t('Share calendar')}</b>.</li>
            <li>{t('Copy the link (it ends in .ics) and paste it here.')}</li>
          </ol>
          <label className="lms-link">
            <span className="sr-only">{t('Calendar link')}</span>
            <input type="url" inputMode="url" autoComplete="off" spellCheck={false} required value={link} onChange={(e) => setLink(e.target.value)}
              placeholder="https://mybb.gvsu.edu/…/learn.ics" autoFocus />
          </label>
          <p className="note"><Icon name="shield" size={13} /> {t('This link is private, like a password to your calendar. StudyPilot stores it encrypted, only reads due dates from it, and you can disconnect anytime.')}</p>
          {error && <p className="error-box">{error}</p>}
          <span className="lms-actions">
            <button type="submit" className="btn primary" disabled={busy || !link.trim()}>{busy ? t('Importing…') : t('Import my courses')}</button>
            <button type="button" className="btn" onClick={() => { setOpen(false); setError(''); }} disabled={busy}>{t('Cancel')}</button>
          </span>
        </form>
      )}
    </div>
  );
}
