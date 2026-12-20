import { Component } from 'react';
import { reportError } from './errorReport.js';

/** If a page crashes: a calm message with Reload, instead of a blank screen (and the owner is told) */
export default class ErrorBoundary extends Component {
  constructor(props) { super(props); this.state = { error: null }; }

  static getDerivedStateFromError(error) { return { error }; }

  componentDidCatch(error, info) {
    reportError('crash', error?.message || String(error), { stack: `${error?.stack || ''}\n${info?.componentStack || ''}`.slice(0, 3000) });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="crash">
        <div className="crash-card">
          <div className="crash-icon">🛠️</div>
          <h1>Something went wrong on this page</h1>
          <p>Your saved work is safe. The problem was reported so it can be fixed. Reloading usually helps.</p>
          <div className="crash-actions">
            <button type="button" className="btn primary" onClick={() => window.location.reload()}>Reload</button>
            <a className="btn ghost" href="/">Go to the Dashboard</a>
          </div>
          <details><summary>Details</summary><pre>{String(this.state.error?.message || this.state.error)}</pre></details>
        </div>
      </div>
    );
  }
}
