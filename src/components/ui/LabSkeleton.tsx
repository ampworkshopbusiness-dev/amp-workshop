/**
 * A skeleton loader for lab panels.
 *
 * Shown while the lab is initializing or while heavy computations run.
 * Pure CSS, no JavaScript, respects motion preferences.
 */
export function LabSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="panel" style={{ padding: 20, display: "grid", gap: 18 }} aria-busy="true" aria-label="Loading">
      <div style={{ display: "grid", gap: 12 }}>
        <div className="skeleton-line" style={{ width: "60%", height: 24 }} />
        <div className="skeleton-line" style={{ width: "80%", height: 16 }} />
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        {Array.from({ length: lines }).map((_, i) => (
          <div key={i} className="skeleton-line" style={{ height: 40 }} />
        ))}
      </div>
    </div>
  );
}
