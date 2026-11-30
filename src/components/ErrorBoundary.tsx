import { Component, type ErrorInfo, type ReactNode } from 'react';
import { errorMessage } from './Notices';

interface Props {
  children: ReactNode;
  /** where "Back to Maintenance" goes; a full page load, so it also recovers when the router itself failed */
  homeHref?: string;
}

/**
 * Shows an error screen instead of a blank page when rendering crashes. The App wraps each page in one
 * (keyed by the URL, so navigating away recovers), and main.tsx wraps the whole app as a last resort.
 */
export class ErrorBoundary extends Component<Props, { error: unknown }> {
  state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (this.state.error === null) return this.props.children;
    return (
      <div className="crash">
        <h1>Something went wrong on this page</h1>
        <p className="crash-message">{errorMessage(this.state.error)}</p>
        <p className="muted">Showing a page doesn't change data, so what you saved before is unaffected. Try again, or go back to Maintenance.</p>
        <div className="crash-actions">
          <button type="button" className="primary" onClick={() => this.setState({ error: null })}>
            Try again
          </button>
          <a href={this.props.homeHref ?? '/data'}>Back to Maintenance</a>
        </div>
      </div>
    );
  }
}
