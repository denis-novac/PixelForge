import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level React error boundary with a calm studio recovery screen.
 * Keeps IndexedDB data safe by default and offers an optional explicit cache reset.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('PixelForge encountered an unexpected error:', error, info.componentStack);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleResetPrefsAndReload = (): void => {
    try {
      window.localStorage.removeItem('pixelforge_prefs');
    } catch {
      // Ignore storage access errors in private contexts.
    }
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="flex h-dvh w-screen items-center justify-center bg-[#111318] p-6 text-[#e5e9f0]">
        <div className="w-full max-w-md rounded-xl border border-[#2d3444] bg-[#191c24] p-6 shadow-2xl">
          <div className="mb-3 flex items-center gap-2.5 text-[#f59e0b]">
            <AlertTriangle className="h-5 w-5 shrink-0" />
            <h1 className="text-base font-semibold text-[#e5e9f0]">Something went wrong</h1>
          </div>
          <p className="mb-3 text-xs leading-relaxed text-[#9aa5b8]">
            PixelForge hit an unexpected error. Your auto-saved projects in IndexedDB are untouched.
          </p>
          <p className="mb-5 rounded border border-[#2d3444] bg-[#111318] px-3 py-2 font-mono text-[11px] text-[#fca5a5]">
            {this.state.message}
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex flex-1 items-center justify-center gap-1.5 rounded bg-[#f59e0b] px-3 py-2 text-xs font-semibold text-[#111318] transition-colors hover:bg-[#fbbf24]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reload Studio
            </button>
            <button
              type="button"
              onClick={this.handleResetPrefsAndReload}
              className="flex items-center justify-center gap-1.5 rounded border border-[#2d3444] bg-[#212631] px-3 py-2 text-xs font-medium text-[#c8d0de] transition-colors hover:bg-[#2a3140] hover:text-[#e5e9f0]"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Reset UI Prefs
            </button>
          </div>
        </div>
      </div>
    );
  }
}
