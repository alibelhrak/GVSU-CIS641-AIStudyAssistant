import { useEffect, useState } from 'react';
import { waking as wakingNow } from './api.js';

/**
 * A small notice at the bottom of the screen while the server is waking up.
 * Render's free server sleeps after about 15 quiet minutes; the first visit after that
 * waits up to a minute, and this tells the student the app is not stuck.
 */
export default function WakeNotice() {
  const [waking, setWaking] = useState(wakingNow);
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const fn = (e) => setWaking(e.detail);
    window.addEventListener('sa-waking', fn);
    return () => window.removeEventListener('sa-waking', fn);
  }, []);
  useEffect(() => {
    if (!waking) { setSeconds(0); return undefined; }
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [waking]);
  if (!waking) return null;
  return (
    <div className="wake-notice" role="status" aria-live="polite">
      <span className="splash-spin small" aria-hidden="true" />
      <div>
        <strong>Waking up the server…</strong>
        <span className="muted">{seconds > 40 ? 'Almost there. Thanks for waiting.' : 'After a quiet period this can take up to a minute.'}</span>
      </div>
    </div>
  );
}
