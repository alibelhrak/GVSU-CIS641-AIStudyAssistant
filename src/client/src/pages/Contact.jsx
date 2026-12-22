/**
 * /contact — a form to reach the StudyPilot team (server: routes/contact.js). The owner's email stays private:
 * the message is sent by the server, and the answer comes back to the address the person gives.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { Icon } from '../icons.jsx';

const TOPICS = ['Question', 'Problem with the app', 'Privacy or my data', 'Copyright', 'Report content', 'Idea or feedback'];

export default function Contact() {
  const { user } = useAuth();
  const start = new URLSearchParams(window.location.search).get('topic');
  const [f, setF] = useState({ name: user?.name || '', email: user?.email || '', topic: TOPICS.includes(start) ? start : 'Question', message: '', website: '' });
  const [state, setState] = useState('');
  const [error, setError] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => {
    e.preventDefault(); setError(''); setState('sending');
    try { await api.post('/contact', f); setState('sent'); } catch (err) { setError(err.message); setState(''); }
  };
  return (
    <div className="legal">
      <header className="legal-top">
        <Link to="/" className="btn ghost"><Icon name="back" size={16} /> StudyPilot</Link>
      </header>
      <article className="legal-body contact-body">
        <h1>Contact us</h1>
        {state === 'sent' ? (
          <div className="contact-done">
            <Icon name="check" size={22} />
            <div><b>Thanks, your message was sent.</b><p>We usually answer within a few days, by email to <b>{f.email}</b>.</p></div>
          </div>
        ) : (
          <>
            <p>Questions, problems, privacy or data requests, copyright claims, or ideas: write to us here and we’ll answer by email.</p>
            <form className="contact-form" onSubmit={send}>
              <div className="contact-row">
                <label className="fc-field">Your name<input value={f.name} onChange={set('name')} maxLength={100} autoComplete="name" /></label>
                <label className="fc-field">Your email<input type="email" value={f.email} onChange={set('email')} required maxLength={200} autoComplete="email" /></label>
              </div>
              <label className="fc-field">About<select value={f.topic} onChange={set('topic')}>{TOPICS.map((x) => <option key={x}>{x}</option>)}</select></label>
              <label className="fc-field">Message<textarea value={f.message} onChange={set('message')} required minLength={10} maxLength={5000} rows={7}
                placeholder={f.topic === 'Copyright' ? 'A link to the content, and proof that you own the work' : f.topic === 'Problem with the app' ? 'What happened, and what you expected' : ''} /></label>
              <input className="contact-hp" tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} aria-hidden="true" />
              {error && <p className="contact-err" role="alert">{error}</p>}
              <button type="submit" className="btn primary" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Send message'}</button>
            </form>
          </>
        )}
      </article>
    </div>
  );
}
