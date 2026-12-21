/**
 * Connections (sidebar, under Dashboard): Claude, ChatGPT and other AI apps, calendars (Blackboard, Canvas,
 * Google, Outlook, Apple…) and Zoom, in one place. The same content as Settings › Connections.
 */
import { ConnectedApps } from '../lib/settings.jsx';

export default function Connections() {
  return (
    <div className="view">
      <div className="panel conn-page">
        <ConnectedApps />
      </div>
    </div>
  );
}
