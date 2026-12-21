/**
 * "How to use StudyPilot": short animated tips at the bottom of the Dashboard.
 * The GIFs live in /public/tips (recorded from the real app). They load only when scrolled into view,
 * and a click shows one large. The student can hide the tips (remembered on this device).
 */
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { t } from './i18n.jsx';
import { Icon } from '../icons.jsx';

const TIPS = [
  { id: 'calendars', icon: 'link', title: 'Import your calendars', to: '/courses', go: 'Open Courses',
    steps: ['In Courses (or Settings › Connections), click Connect a calendar: Blackboard, Canvas, Google Calendar, Outlook, Apple Calendar or any link.', 'Follow the steps shown to copy its private link, and paste it.', 'Deadlines are added, classes and work show in Study Schedule, and everything stays up to date.'] },
  { id: 'plan', icon: 'spark', title: 'Plan your week', to: '/', go: 'See suggestions',
    steps: ['"What to study next" shows what needs time first.', 'Click Accept and add to schedule.', 'The sessions appear in Study Schedule. Tick them off when done.'] },
  { id: 'ask-ai', icon: 'chat', title: 'Ask AI to do it for you', to: '/chat', go: 'Open Ask AI',
    steps: ['Type what you need: "I have a quiz in STA 610 on Friday".', 'It adds it right away (press Undo if it’s wrong).', 'Drop a PDF or slides and ask about any page.'] },
  { id: 'ai-apps', icon: 'spark', title: 'Use it in Claude & ChatGPT', to: '/?settings=apps', go: 'Open Connections', pos: 'left top',
    steps: ['On the Dashboard (Connections), click Add to Claude or Add to ChatGPT.', 'In Claude press Add, then Connect (in ChatGPT paste the copied address). Then press Allow here.', 'Ask it "What should I study today?" or "Make flashcards from my notes".'] },
  { id: 'note', icon: 'note', title: 'Take notes', to: '/notes', go: 'Open Notes',
    steps: ['In Notes, click + for a new page and type a title.', 'Type / for headings, lists, tables, code and more.', 'Press Ctrl+J to write or explain with AI.'] },
  { id: 'group', icon: 'users', title: 'Make a study group', to: '/groups', go: 'Open Study groups',
    steps: ['Click New group and give it a name.', 'Invite classmates by email, or your contacts in one click.', 'Chat, share deadlines and pages, and schedule meetings.'] },
  { id: 'message', icon: 'mail', title: 'Message a classmate', to: '/people', go: 'Open People',
    steps: ['On People, open someone’s profile.', 'Click Message and write.', 'Not contacts yet? It arrives as a message request, by email too.'] },
];
const KEY = 'sa-tips-hidden';

export function Tips() {
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } });
  const [big, setBig] = useState(null);
  const toggle = (v) => { setHidden(v); try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* private mode */ } };

  useEffect(() => {
    if (!big) return undefined;
    const esc = (e) => { if (e.key === 'Escape') setBig(null); };
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [big]);

  if (hidden) {
    return <button type="button" className="btn ghost sm tips-show" onClick={() => toggle(false)}><Icon name="help" size={14} /> {t('Show tips: how to use StudyPilot')}</button>;
  }
  return (
    <section className="panel tips" aria-labelledby="tips-h">
      <div className="tips-head">
        <h3 className="card-title" id="tips-h"><Icon name="help" size={17} /> {t('How to use StudyPilot')}</h3>
        <button type="button" className="btn ghost sm" onClick={() => toggle(true)}>{t('Hide tips')}</button>
      </div>
      <div className="tips-grid">
        {TIPS.map((tip) => (
          <article key={tip.id} className="tip">
            <button type="button" className="tip-gif" onClick={() => setBig(tip)} aria-label={t('Watch "{title}" larger', { title: t(tip.title) })}>
              <img src={`/tips/${tip.id}.gif`} alt={t('Animation: {title}', { title: t(tip.title) })} loading="lazy" decoding="async" width="560" height="479" style={tip.pos ? { objectPosition: tip.pos } : undefined} />
              <span className="tip-zoom"><Icon name="expand" size={14} /></span>
            </button>
            <div className="tip-body">
              <h4><span className="tip-icon"><Icon name={tip.icon} size={15} /></span>{t(tip.title)}</h4>
              <ol>{tip.steps.map((s) => <li key={s}>{t(s)}</li>)}</ol>
              <Link className="tip-go" to={tip.to}>{t(tip.go)} <Icon name="arrow" size={13} /></Link>
            </div>
          </article>
        ))}
      </div>
      {big && createPortal(
        <div className="tip-modal" role="dialog" aria-modal="true" aria-label={t(big.title)} onClick={() => setBig(null)}>
          <figure onClick={(e) => e.stopPropagation()}>
            <img src={`/tips/${big.id}.gif`} alt={t('Animation: {title}', { title: t(big.title) })} />
            <figcaption><b>{t(big.title)}</b><button type="button" className="btn sm" onClick={() => setBig(null)}>{t('Close')}</button></figcaption>
          </figure>
        </div>, document.body,
      )}
    </section>
  );
}
