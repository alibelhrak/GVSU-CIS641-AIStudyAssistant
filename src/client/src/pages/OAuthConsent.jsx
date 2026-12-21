/**
 * /oauth/authorize — Claude, ChatGPT or another AI app asks to connect to StudyPilot (MCP, server routes/oauth.js).
 * The student signs in if needed, sees what the app will be able to do, and presses Allow or Deny.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Icon } from '../icons.jsx';

export const AFTER_LOGIN = 'sa-after-login';

export default function OAuthConsent() {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const q = new URLSearchParams(window.location.search);
  const req = Object.fromEntries(['client_id', 'redirect_uri', 'state', 'code_challenge', 'code_challenge_method', 'scope', 'resource', 'response_type'].map((k) => [k, q.get(k) || '']));
  const [app, setApp] = useState(null);
  const [error, setError] = useState('');
  const [write, setWrite] = useState(!req.scope || req.scope.split(' ').includes('write'));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (req.response_type && req.response_type !== 'code') { setError('This app asked for an unsupported kind of sign-in.'); return; }
    if (!req.client_id || !req.redirect_uri) { setError('This link is missing details. Start connecting again from the AI app.'); return; }
    api.get(`/oauth/client?client_id=${encodeURIComponent(req.client_id)}&redirect_uri=${encodeURIComponent(req.redirect_uri)}`).then(setApp).catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const signIn = () => { sessionStorage.setItem(AFTER_LOGIN, window.location.pathname + window.location.search); navigate('/login'); };
  const other = () => { sessionStorage.setItem(AFTER_LOGIN, window.location.pathname + window.location.search); signOut(); navigate('/login'); };
  const answer = async (allow) => {
    setBusy(true);
    try {
      const { redirect } = await api.post('/oauth/approve', { ...req, allow, write });
      window.location.assign(redirect);
    } catch (err) { setError(err.message); setBusy(false); }
  };
  const name = app?.name || 'An AI app';

  return (
    <div className="login oauth-page">
      <div className="blob b1" /><div className="blob b2" /><div className="blob b3" />
      <div className="login-card oauth-card">
        <div className="oauth-logos">
          <img src="/logo.png" alt="" width={44} height={44} />
          <span className="oauth-link"><i /><i /><i /></span>
          <span className="oauth-app"><Icon name="spark" size={22} /></span>
        </div>
        {error ? (
          <>
            <h1>Can’t connect</h1>
            <p className="muted">{error}</p>
          </>
        ) : !app ? <p className="muted">Checking…</p> : (
          <>
            <h1 data-no-translate>Connect {name} to StudyPilot</h1>
            <p className="muted">{name} (<b data-no-translate>{app.host}</b>) wants to use your StudyPilot account{user ? <> <b data-no-translate>{user.email}</b></> : ''}.</p>
            {!user ? (
              <button type="button" className="btn primary" onClick={signIn}>Sign in to continue</button>
            ) : (
              <>
                <div className="oauth-perms">
                  <div><Icon name="search" size={16} /><span><b>Read</b> your courses, deadlines, schedule and calendar events, notes, papers and flashcards</span></div>
                  <label className={write ? '' : 'off'}>
                    <input type="checkbox" checked={write} onChange={(e) => setWrite(e.target.checked)} />
                    <span><b>Make changes</b>: add courses, deadlines, study sessions, notes and flashcards, mark tasks done and log study time</span>
                  </label>
                  <div className="muted small"><Icon name="lock" size={14} /><span>It can’t see your password, messages or study groups, and it can’t delete anything.</span></div>
                </div>
                <div className="oauth-actions">
                  <button type="button" className="btn" onClick={() => answer(false)} disabled={busy}>Deny</button>
                  <button type="button" className="btn primary" onClick={() => answer(true)} disabled={busy}>{busy ? 'Connecting…' : 'Allow'}</button>
                </div>
                <p className="muted small">You can disconnect it at any time in Settings › Connected apps. <button type="button" className="linkish" onClick={other}>Not you?</button></p>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
