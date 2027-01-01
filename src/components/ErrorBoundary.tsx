import { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  scope?: string;
  resetKey?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Error is rendered in-place with a safe retry action; avoid noisy console dumps.
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, message: '' });
    }
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    this.props.onReset?.();
  };

  render() {
    if (this.state.hasError) {
      return (
        <section
          role="alert"
          className="w-full max-w-2xl mx-auto my-gutter-xl p-gutter-lg bg-light-surface-container-lowest border border-light-outline-variant rounded-sm flex flex-col gap-gutter-md"
        >
          <div className="flex items-start gap-gutter-sm">
            <div className="w-9 h-9 rounded-sm bg-light-error-container text-light-error inline-flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="flex flex-col gap-1 min-w-0">
              <h2 className="font-title text-title-lg text-light-on-surface">
                {this.props.scope ? `${this.props.scope} encountered an error` : 'View encountered an error'}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant break-words">
                {this.state.message}
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Your saved journal records are unaffected. Try reloading this view or switching tabs.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm bg-light-primary text-light-on-primary rounded-sm font-label text-label-lg hover:bg-light-primary-container"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              Reload View
            </button>
          </div>
        </section>
      );
    }

    return this.props.children;
  }
}
