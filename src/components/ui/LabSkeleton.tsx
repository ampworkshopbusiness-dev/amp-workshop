import type { CSSProperties } from "react";

/**
 * A skeleton loader shaped like the thing it stands in for: a lab plate with a
 * head, a readout strip, and slider rows at their real 44px hit height — so the
 * panel does not jump when the lab lands.
 *
 * Pure CSS (the sheet's own `.skeleton-line` pulse), no JavaScript, respects the
 * site's motion switches. `src/App.tsx` currently passes a plain "loading…"
 * string at the route level; wiring this in there is the orchestrator's call.
 */
export function LabSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="panel lab-skeleton" role="status" aria-busy="true" aria-label="Loading lab">
      <div className="lab-skeleton-head">
        <div className="skeleton-line" style={{ width: "58%", height: 22 }} />
        <div className="skeleton-line" style={{ width: "82%", height: 14 }} />
      </div>
      <div className="lab-headplate" style={{ "--lab-tone": "var(--text)" } as CSSProperties}>
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="skeleton-line" style={{ height: 46 }} />
        ))}
      </div>
      <div className="lab-skeleton-sliders">
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="lab-skeleton-slider">
            <div className="skeleton-line" style={{ width: "40%", height: 12 }} />
            <div className="skeleton-line lab-skeleton-track" />
          </div>
        ))}
      </div>
    </div>
  );
}
