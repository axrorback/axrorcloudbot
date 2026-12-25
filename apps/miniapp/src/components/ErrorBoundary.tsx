import { Component, type ReactNode } from "react";
import { translate } from "@/i18n";
import { usePreferences } from "@/stores/preferences";

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const { language } = usePreferences.getState();
    return (
      <div role="alert" className="mx-auto max-w-sm px-5 py-24 text-center">
        <p className="text-lg font-semibold">{translate(language, "error.crash")}</p>
        <button className="button-primary mt-5" onClick={() => window.location.reload()}>
          {translate(language, "error.reload")}
        </button>
      </div>
    );
  }
}
