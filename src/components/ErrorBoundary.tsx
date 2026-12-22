import React from 'react';
import { AlertTriangle, RefreshCw, LogOut } from 'lucide-react';
import { clearSessionStorage } from '../services/store/storage';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const rawMsg =
      error instanceof Error
        ? error.message
        : typeof error === 'string'
          ? error
          : 'មានកំហុសបច្ចេកទេសដែលមិនបានរំពឹងទុក';
    return {
      hasError: true,
      errorMessage: rawMsg,
    };
  }

  componentDidCatch(error: unknown, info: React.ErrorInfo): void {
    console.error('[App ErrorBoundary] Unhandled UI render error:', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleResetSession = (): void => {
    clearSessionStorage();
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 shadow-lg p-6 space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" />
          </div>

          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              មានបញ្ហាក្នុងការបង្ហាញទំព័រ
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              កម្មវិធីបានរកឃើញកំហុសបច្ចេកទេសបណ្តោះអាសន្ន។ សូមចុច «ព្យាយាមម្តងទៀត» ឬចាកចេញដើម្បីចូលប្រើឡើងវិញ។
            </p>
          </div>

          {this.state.errorMessage && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-left text-xs font-mono text-slate-600 break-words">
              {this.state.errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <RefreshCw className="w-4 h-4 shrink-0" />
              <span>ព្យាយាមម្តងទៀត</span>
            </button>
            <button
              type="button"
              onClick={this.handleResetSession}
              className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              <span>ចូលគណនីម្តងទៀត</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
