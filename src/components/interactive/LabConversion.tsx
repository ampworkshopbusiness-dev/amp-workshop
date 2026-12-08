import { Link } from "react-router-dom";
import type { LabId } from "./LabTabs";
import { labCopy } from "./LabTabs";
import { copy } from "../../data/copy";

/**
 * The "book after learning" CTA that appears at the bottom of each lab.
 *
 * Contextual: it references what the visitor just learned, so it feels like a next
 * step rather than a sales pitch. The tone color matches the lab they're in, so it
 * reads as part of the flow rather than an interruption.
 */
export function LabBookingCTA({ id }: { id: LabId }) {
  const labLabel = labCopy(id).label;
  return (
    <div
      className="panel-flat"
      style={{
        padding: 20,
        display: "grid",
        gap: 12,
        marginTop: 24,
        border: "1px solid color-mix(in oklab, var(--tone) 30%, var(--line))",
        background: "linear-gradient(135deg, color-mix(in oklab, var(--tone) 6%, var(--panel)), color-mix(in oklab, var(--tone) 3%, var(--panel-2)))",
        animation: "fx-in 0.6s cubic-bezier(0.22, 0.7, 0.2, 1) both",
        transition: "border-color 0.2s ease",
      }}
      role="complementary"
      aria-label="Book a repair"
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = "color-mix(in oklab, var(--tone) 50%, var(--line))";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = "color-mix(in oklab, var(--tone) 30%, var(--line))";
      }}
    >
      <h3 className="t-h3" style={{ margin: 0, color: "var(--tone)" }}>
        {copy.labs.bookingCta.title}
      </h3>
      <p className="t-body" style={{ margin: 0 }}>
        {copy.labs.bookingCta.body.replace("{lab}", labLabel)}
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
        <Link to="/service" className="btn btn-primary" style={{ padding: "11px 18px", fontSize: 14 }}>
          {copy.labs.bookingCta.bookBtn}
        </Link>
        <Link to="/labs" className="btn btn-ghost" style={{ padding: "11px 18px", fontSize: 14 }}>
          {copy.labs.bookingCta.moreLabsBtn}
        </Link>
      </div>
    </div>
  );
}

/**
 * The shareable result card that appears inside a lab after interaction.
 *
 * Shows the key results from the visitor's session in a screenshot-friendly format.
 * High contrast, clean layout, optimized for phone screenshots. Appears after the
 * first interaction, can be dismissed, reappears on next interaction.
 */
export function LabResultCard({
  id,
  results,
  visible,
}: {
  id: LabId;
  results: { label: string; value: string; unit?: string }[];
  visible: boolean;
}) {
  if (!visible || results.length === 0) return null;

  const labLabel = labCopy(id).label;

  return (
    <div
      className="panel-flat"
      style={{
        padding: 16,
        display: "grid",
        gap: 10,
        marginBottom: 16,
        border: "1px solid color-mix(in oklab, var(--tone) 40%, var(--line))",
        background: "linear-gradient(135deg, color-mix(in oklab, var(--tone) 8%, var(--panel)), color-mix(in oklab, var(--tone) 4%, var(--panel-2)))",
        boxShadow: "0 8px 24px -12px color-mix(in oklab, var(--tone) 20%, transparent)",
        animation: "fx-in 0.5s cubic-bezier(0.22, 0.7, 0.2, 1) both",
        transition: "transform 0.2s cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 0.2s ease",
      }}
      role="region"
      aria-label={`${labLabel} simulation results`}
      onMouseEnter={(e) => {
        e.currentTarget.style.transform = "translateY(-2px)";
        e.currentTarget.style.boxShadow = "0 12px 32px -12px color-mix(in oklab, var(--tone) 30%, transparent)";
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.transform = "translateY(0)";
        e.currentTarget.style.boxShadow = "0 8px 24px -12px color-mix(in oklab, var(--tone) 20%, transparent)";
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <div
            style={{
              width: 6,
              height: 6,
              borderRadius: "999px",
              background: "var(--tone)",
              boxShadow: "0 0 8px color-mix(in oklab, var(--tone) 50%, transparent)",
            }}
          />
          <span className="t-kicker" style={{ margin: 0, fontSize: 11 }}>
            {labLabel}
          </span>
        </div>
        <span className="t-meta" style={{ fontSize: 10, opacity: 0.7 }}>
          {copy.labs.resultCard.screenshotHint}
        </span>
      </div>
      <div style={{ display: "grid", gap: 6 }}>
        {results.map((r) => (
          <div key={r.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12 }}>
            <span className="t-sm" style={{ color: "var(--muted)", margin: 0 }}>
              {r.label}
            </span>
            <span className="t-num" style={{ fontFamily: "var(--font-mono)", fontSize: 15, fontWeight: 700, color: "var(--text)" }}>
              {r.value}
              {r.unit && <span style={{ fontSize: 11, color: "var(--muted)", marginLeft: 3 }}>{r.unit}</span>}
            </span>
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 4, paddingTop: 8, borderTop: "1px solid var(--line-soft)" }}>
        <span className="t-meta" style={{ fontSize: 10, margin: 0 }}>
          Amp Workshop
        </span>
        <span className="t-meta" style={{ fontSize: 10, margin: 0, opacity: 0.6 }}>
          ampworkshop.pages.dev
        </span>
      </div>
    </div>
  );
}
