"use client";

import { Component, type ReactNode } from "react";

/** A failure in one panel never takes down the page. */
export class ErrorBoundary extends Component<{ children: ReactNode; label: string }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div role="alert" className="border border-fail/40 bg-fail/5 p-6 font-mono text-[13px] text-ink-dim">
          <p className="text-fail">{this.props.label} failed to render.</p>
          <button className="mt-3 text-ink underline underline-offset-4" onClick={() => this.setState({ error: null })}>
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
