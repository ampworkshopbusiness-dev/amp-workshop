import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { LABS, type LabId, labCopy } from "./LabTabs";
import { copy } from "../../data/copy";

/**
 * The lab's own tone, resolved from the single lab list the tab strip uses.
 *
 * Both conversion surfaces below paint with `var(--tone)`, which previously was
 * never actually set inside a lab panel - the stickers rendered in the fallback
 * grey. One lookup here keeps the tone and the tab in lockstep.
 */
const toneOf = (id: LabId) => LABS.find((l) => l.id === id)?.tone;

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
      className="panel-flat lab-cta-plate lab-in"
      style={{ "--tone": toneOf(id) } as CSSProperties}
      role="complementary"
      aria-label="Book a repair"
    >
      <h3 className="t-h3 lab-cta-title">
        {copy.labs.bookingCta.title}
      </h3>
      <p className="t-body">
        {copy.labs.bookingCta.body.replace("{lab}", labLabel)}
      </p>
      <div className="lab-cta-row">
        <Link to="/service" className="btn btn-primary">
          {copy.labs.bookingCta.bookBtn}
        </Link>
        <Link to="/labs" className="btn btn-ghost">
          {copy.labs.bookingCta.moreLabsBtn}
        </Link>
      </div>
    </div>
  );
}

/**
 * The shareable result card that appears inside a lab after interaction.
 *
 * Compact sticker-style card showing key results. Appears after the first interaction,
 * can be dismissed, reappears on next interaction. Designed to be screenshot-friendly
 * without taking up too much screen space.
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
      className="lab-sticker lab-in"
      style={{ "--tone": toneOf(id) } as CSSProperties}
      role="region"
      aria-label={`${labLabel} simulation results`}
    >
      <div className="lab-sticker-head">
        <div className="lab-sticker-dot" aria-hidden />
        <span className="t-kicker lab-sticker-kicker">{labLabel}</span>
      </div>
      <div className="lab-sticker-figs">
        {results.map((r, i) => (
          <div key={r.label} className="lab-sticker-fig">
            {r.value}
            {r.unit && <span className="lab-sticker-unit">{r.unit}</span>}
            {i < results.length - 1 && <span className="lab-sticker-sep">·</span>}
          </div>
        ))}
      </div>
      <span className="t-meta lab-sticker-mark">ampworkshop.pages.dev</span>
    </div>
  );
}
