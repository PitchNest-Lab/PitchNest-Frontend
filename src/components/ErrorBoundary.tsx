import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * React Error Boundary component.
 * Catches runtime errors in child components and displays a friendly
 * recovery UI instead of a blank white screen.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error("🚨 ErrorBoundary caught an error:", error, errorInfo);
  }

  handleGoBack = () => {
    this.setState({ hasError: false, error: null });
    window.location.href = '/';
  };

  handleRetry = () => {
    this.setState({ hasError: false, error: null });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-ink-50 dark:bg-ink-950 p-6">
          <div className="max-w-md w-full text-center">
            <div className="w-16 h-16 mx-auto mb-6 rounded-2xl bg-clay-100 dark:bg-clay-900/30 flex items-center justify-center">
              <AlertTriangle className="w-8 h-8 text-clay-500" />
            </div>
            
            <h1 className="text-2xl font-bold text-ink-900 dark:text-ink-100 mb-3">
              Something went wrong
            </h1>
            <p className="text-ink-500 dark:text-ink-400 mb-8 leading-relaxed">
              An unexpected error occurred. You can try this screen again or
              return to the home page.
            </p>

            {import.meta.env.DEV && this.state.error && (
              <div className="mb-6 p-4 bg-ink-100 dark:bg-ink-900 rounded-xl text-left">
                <p className="text-xs font-mono text-ink-500 dark:text-ink-500 break-all">
                  {this.state.error.message}
                </p>
              </div>
            )}

            <div className="flex gap-3 justify-center">
              <button
                onClick={this.handleRetry}
                className="px-6 py-3 bg-ink-200 dark:bg-ink-800 text-ink-700 dark:text-ink-300 font-bold rounded-xl hover:bg-ink-300 dark:hover:bg-ink-700 transition-colors"
              >
                Try Again
              </button>
              <button
                onClick={this.handleGoBack}
                className="px-6 py-3 bg-brand-500 text-white font-bold rounded-xl hover:bg-brand-600 transition-colors"
              >
                Return home
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
