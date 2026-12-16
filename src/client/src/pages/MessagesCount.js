import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';

/** The unread count for the sidebar: checked every 30 s while the app is visible */
export function useMessagesCount() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let stop = false;
    const check = () => { if (document.visibilityState === 'visible') api.get('/messages/unread').then((d) => { if (!stop) setN(d.unread); }).catch(() => {}); };
    check();
    const timer = setInterval(check, 30000);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('sa-messages', check);
    return () => { stop = true; clearInterval(timer); document.removeEventListener('visibilitychange', check); window.removeEventListener('sa-messages', check); };
  }, []);
  return n;
}
