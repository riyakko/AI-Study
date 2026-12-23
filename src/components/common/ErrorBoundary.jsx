import { Component } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

/**
 * React Error Boundary so an unexpected runtime error in a study set or view
 * never white-screens the entire app.
 */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  handleReset = () => {
    this.setState({ error: null });
    this.props.onReset?.();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto my-12 max-w-lg px-4">
        <div className="card p-6 text-center sm:p-8" role="alert">
          <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">
            <AlertTriangle className="h-5 w-5" />
          </span>
          <h2 className="text-xl font-semibold text-stone-900 dark:text-stone-100">Something went wrong</h2>
          <p className="mt-2 text-sm text-stone-600 dark:text-stone-400">
            {this.props.message || 'Parallax ran into an unexpected error while rendering this view. Your study sets are still saved.'}
          </p>
          {this.state.error?.message && (
            <p className="mt-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 font-mono text-xs text-stone-600 dark:border-stone-800 dark:bg-stone-950 dark:text-stone-400">
              {this.state.error.message}
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" className="btn-primary" onClick={this.handleReset}>
              <RotateCcw className="h-4 w-4" /> Try again
            </button>
            <button type="button" className="btn-secondary" onClick={() => window.location.reload()}>
              Reload page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
