/**
 * Connections: StudyPilot inside AI apps (MCP connector, server routes/mcp.js + routes/oauth.js),
 * with one-click "Add to …" buttons wherever the app allows it:
 *   Claude      a link that opens "Add custom connector" with the name and address filled in
 *   ChatGPT     no pre-filling exists: the address is copied and ChatGPT's "create" form opens, ready to paste
 *   Cursor      cursor:// install link;  VS Code: vscode:mcp/install link;  Claude Code: a command to copy
 * Used in Settings › Connections and on the Dashboard.
 */
import { useEffect, useState } from 'react';
import { api } from './api.js';
import { locale, t } from './i18n.jsx';
import { Icon } from '../icons.jsx';

export const mcpUrl = () => `${window.location.origin}/mcp`;
const NAME = 'StudyPilot';
const b64 = (s) => btoa(unescape(encodeURIComponent(s)));

export const AI_APPS = [
  { id: 'claude', name: 'Claude', icon: 'spark', main: true,
    desc: 'Web, desktop and phone',
    link: () => `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=${encodeURIComponent(NAME)}&connectorUrl=${encodeURIComponent(mcpUrl())}`,
    after: 'Claude opened with StudyPilot filled in: press Add, then Connect, and Allow here.' },
  { id: 'chatgpt', name: 'ChatGPT', icon: 'chat', main: true, copy: true,
    desc: 'Web, desktop and phone',
    link: () => 'https://chatgpt.com/plugins#settings/Connectors?create-connector=true&redirectAfter=%2Fplugins',
    after: 'Address copied. In ChatGPT, paste it as the server address, name it StudyPilot, choose OAuth and press Create. (If you see no form, turn on Developer mode in ChatGPT’s Settings › Security and login.)' },
  { id: 'cursor', name: 'Cursor', icon: 'code',
    desc: 'Code editor',
    link: () => `cursor://anysphere.cursor-deeplink/mcp/install?name=${NAME}&config=${encodeURIComponent(b64(JSON.stringify({ url: mcpUrl() })))}`,
    after: 'Cursor asks to install StudyPilot: confirm, then sign in here when it asks.' },
  { id: 'vscode', name: 'VS Code', icon: 'code',
    desc: 'Copilot chat',
    link: () => `https://vscode.dev/redirect?url=${encodeURIComponent(`vscode:mcp/install?${JSON.stringify({ name: NAME, type: 'http', url: mcpUrl() })}`)}`,
    after: 'VS Code asks to install StudyPilot: confirm, then sign in here when it asks.' },
  { id: 'claude-code', name: 'Claude Code', icon: 'terminal', copy: true, command: true,
    desc: 'Terminal',
    text: () => `claude mcp add --transport http studypilot ${mcpUrl()}`,
    after: 'Command copied: paste it in your terminal, then run /mcp in Claude Code to sign in.' },
];

async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* not allowed */ } ta.remove(); return ok;
  }
}

/** Runs the "Add to …" action; returns the hint to show */
export async function addTo(app) {
  if (app.command) { await copyText(app.text()); return app.after; }
  if (app.copy) await copyText(mcpUrl());
  const url = app.link();
  if (url.startsWith('http')) window.open(url, '_blank', 'noopener');
  else window.location.href = url;   // cursor:// opens the app
  return app.after;
}

/** The apps already connected (grants), refreshed when the tab comes back into view */
export function useConnectedAI() {
  const [list, setList] = useState(null);
  useEffect(() => {
    const load = () => api.get('/oauth/grants').then(setList).catch(() => setList([]));
    load();
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  return [list, setList];
}

/** Two big buttons (Claude, ChatGPT) and a "More apps" menu: for the Dashboard card */
export function AddToAI({ onHint }) {
  const [more, setMore] = useState(false);
  const go = async (app) => { setMore(false); onHint(await addTo(app)); };
  return (
    <div className="ai-add">
      {AI_APPS.filter((a) => a.main).map((a) => (
        <button key={a.id} type="button" className="btn ai-add-btn" onClick={() => go(a)}>
          <span className={`ai-mark ${a.id}`}><Icon name={a.icon} size={14} /></span>{t('Add to')} {a.name}
        </button>
      ))}
      <span className="ai-more">
        <button type="button" className="btn ghost sm" onClick={() => setMore(!more)} aria-expanded={more}>{t('More apps')} <Icon name="chevron" size={13} /></button>
        {more && (
          <span className="ai-more-menu" role="menu">
            {AI_APPS.filter((a) => !a.main).map((a) => (
              <button key={a.id} type="button" role="menuitem" onClick={() => go(a)}>
                <Icon name={a.icon} size={14} /> {a.command ? t('Copy the command for') : t('Add to')} {a.name}
              </button>
            ))}
          </span>
        )}
      </span>
    </div>
  );
}

const when = (d) => (d ? new Date(d).toLocaleDateString(locale(), { month: 'short', day: 'numeric' }) : t('not yet'));

/** Settings › Connections: every AI app as a tile with its button, then the connected ones */
export function AIAppsSection() {
  const [grants, setGrants] = useConnectedAI();
  const [hint, setHint] = useState('');
  const [copied, setCopied] = useState(false);
  const remove = async (g) => {
    try { await api.del(`/oauth/grants/${g.id}`); setGrants((l) => l.filter((x) => x.id !== g.id)); } catch (err) { setHint(err.message); }
  };
  return (
    <section className="conn-sec">
      <h3 className="conn-h"><Icon name="spark" size={16} /> {t('AI assistants')}</h3>
      <p className="muted small conn-p">{t('Use StudyPilot inside Claude, ChatGPT and other AI apps, like Notion: they can read your deadlines, schedule, notes and papers, and add sessions, notes, tasks and flashcards for you. You sign in here and choose what they may do.')}</p>
      <div className="ai-tiles">
        {AI_APPS.map((a) => {
          const on = grants?.some((g) => g.name.toLowerCase().includes(a.name.toLowerCase().split(' ')[0]));
          return (
            <div key={a.id} className={`ai-tile ${a.main ? 'main' : ''}`}>
              <span className={`ai-mark ${a.id}`}><Icon name={a.icon} size={16} /></span>
              <div><b>{a.name}</b><span className="muted small">{on ? <><Icon name="check" size={12} /> {t('Connected')}</> : t(a.desc)}</span></div>
              <button type="button" className={`btn sm ${a.main ? 'primary' : ''}`} onClick={async () => setHint(await addTo(a))}>{a.command ? t('Copy') : on ? t('Add again') : t('Add')}</button>
            </div>
          );
        })}
      </div>
      {hint && <p className="ai-hint" role="status"><Icon name="info" size={14} /> {t(hint)}</p>}
      <details className="ai-manual">
        <summary>{t('Another app, or adding it by hand')}</summary>
        <p className="muted small">{t('Any app that supports remote MCP servers with sign-in (OAuth) can connect with this address:')}</p>
        <div className="mcp-url">
          <code data-no-translate>{mcpUrl()}</code>
          <button type="button" className="btn sm" onClick={async () => { setCopied(await copyText(mcpUrl())); setTimeout(() => setCopied(false), 1600); }}><Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? t('Copied') : t('Copy')}</button>
        </div>
      </details>
      {grants?.length > 0 && (
        <div className="mcp-grants">
          {grants.map((g) => (
            <div key={g.id} className="mcp-grant">
              <span className="mcp-grant-ic"><Icon name="spark" size={16} /></span>
              <div><b data-no-translate>{g.name}</b><span className="muted small">{g.scope.includes('write') ? t('Can read and make changes') : t('Read only')} · {t('connected')} {when(g.createdAt)} · {t('last used')} {when(g.lastUsedAt)}</span></div>
              <button type="button" className="btn sm" onClick={() => remove(g)}>{t('Disconnect')}</button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
