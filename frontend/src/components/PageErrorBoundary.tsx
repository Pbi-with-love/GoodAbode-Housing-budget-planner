import { Component, type ErrorInfo, type ReactNode } from "react";

type PageErrorBoundaryProps = { children: ReactNode };
type PageErrorBoundaryState = { failed: boolean };

/**
 * Catches render errors in any page so a single broken component shows a
 * readable message instead of a blank document.
 */
class PageErrorBoundary extends Component<
  PageErrorBoundaryProps,
  PageErrorBoundaryState
> {
  state: PageErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): PageErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (this.state.failed) {
      return (
        <div className="fatal-error" role="alert">
          <h1>Something went wrong</h1>
          <p>Reload the page to try again.</p>
          <button type="button" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default PageErrorBoundary;
