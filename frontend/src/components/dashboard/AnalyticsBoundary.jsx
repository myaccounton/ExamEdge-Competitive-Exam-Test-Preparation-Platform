import React from "react";

export class AnalyticsBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div role="alert" className="p-4 text-sm">
      Chart unavailable. <button className="btn btn-outline" onClick={() => window.location.reload()}>Reload</button>
    </div>;
  }
}
