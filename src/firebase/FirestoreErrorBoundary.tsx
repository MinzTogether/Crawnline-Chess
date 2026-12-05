import React from 'react';
import { AlertTriangle, X } from 'lucide-react';

interface FirestoreErrorBoundaryState {
  errorMessage: string | null;
}

export class FirestoreErrorBoundary extends React.Component<
  { children: React.ReactNode },
  FirestoreErrorBoundaryState
> {
  state: FirestoreErrorBoundaryState = {
    errorMessage: null,
  };

  static getDerivedStateFromError(error: unknown): FirestoreErrorBoundaryState {
    const raw = error instanceof Error ? error.message : String(error);
    try {
      const parsed = JSON.parse(raw) as { error?: string; operationType?: string; path?: string };
      if (parsed && typeof parsed.error === 'string') {
        return {
          errorMessage: `Firestore (${parsed.operationType ?? 'op'} ${parsed.path ?? ''}): ${parsed.error}`,
        };
      }
    } catch {
    }
    return { errorMessage: raw };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <div className="min-h-screen w-full bg-[var(--app-bg)] text-[var(--app-text)] flex flex-col">
          <div
            role="alert"
            data-testid="firestore-error-banner"
            className="w-full bg-[#C94A4A]/15 border-b border-[#C94A4A]/40 px-4 py-2.5 flex items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className="w-4 h-4 text-[#E04F4F] shrink-0" />
              <span className="truncate font-semibold text-[var(--app-text)]">
                {this.state.errorMessage}
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss error"
              onClick={() => this.setState({ errorMessage: null })}
              className="p-1 rounded-lg hover:bg-[var(--app-surface-hover)] text-[var(--app-text-muted)] hover:text-[var(--app-text)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          {this.props.children}
        </div>
      );
    }

    return this.props.children;
  }
}
