import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unexpected application error',
    };
  }

  override componentDidCatch(error: Error) {
    console.error('Kirana Voice Ledger ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F6F5F0] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-3 text-rose-700">
              <AlertTriangle className="w-6 h-6 shrink-0" aria-hidden="true" />
              <h1 className="text-lg font-bold text-slate-900">
                कुछ गड़बड़ हुई · Something went wrong
              </h1>
            </div>
            <p className="text-sm text-slate-600 leading-relaxed">
              आपका खाता डेटा ब्राउज़र में सुरक्षित है। कृपया ऐप को रीलोड करें।
            </p>
            <p className="text-xs text-slate-500 font-mono-num break-words">
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full min-h-[48px] px-4 py-3 rounded-xl bg-teal-700 text-white font-semibold text-sm flex items-center justify-center gap-2 hover:bg-teal-800 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              ऐप रीलोड करें · Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
