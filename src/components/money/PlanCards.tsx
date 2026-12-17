import { useState } from "react";
import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import type { PlanId, RenewalConsent } from "../../config/membership";

/**
 * The membership tier cards, drawn from `copy.passes.tiers`.
 *
 * One component, two pages: `/passes` sells the membership, and `/account` shows the
 * same boxes to a visitor who has no running plan - because a signed-in visitor asked
 * "what are my options" should meet the same vibrant answer, not a stripped-down
 * button row. The card colors and wording live in the copy leaves, so the owner edits
 * them once and both places follow.
 *
 * The renewal consent lives here too, deliberately: it is the one gate that has to hold
 * on *every* surface that can take money, and `/account` is a second buy button that
 * shows fewer words than `/passes` does. Putting the box inside the shared component is
 * what stops the two pages from drifting apart again.
 */

/** Which card is which plan is a rendering decision: index 0 is the free tier. */
const FREE_TIER = 0;
const PAID_PLANS: (PlanId | null)[] = [null, "monthly", "yearly"];

export function PlanCards({
  configured,
  unlocked,
  busyPlan,
  onBuy,
  compact = false,
}: {
  /** From the server probe: null while asking, true when checkout can open. */
  configured: boolean | null;
  /** Whether this browser is already a member - paid cards become a manage link. */
  unlocked: boolean;
  /** The plan whose checkout is opening, so its card says so. */
  busyPlan: PlanId | null;
  onBuy: (plan: PlanId, consent: RenewalConsent) => void;
  /** One small 1x3 row without the bullet lists - the account page's buy strip. */
  compact?: boolean;
}) {
  const [agreed, setAgreed] = useState(false);

  /* Shown whenever a paid card could actually be tapped. While the probe is still in
     flight the block is drawn as well, so it never appears underneath a finger. */
  const selling = configured !== false && !unlocked;
  const prices = copy.passes.tiers
    .filter((_, i) => i !== FREE_TIER)
    .map((t) => t.price)
    .join(copy.consent.priceJoin);

  /** The moment of the tick, not of the render: a timestamp has to mean a click. */
  const consent = (): RenewalConsent => ({ at: Date.now(), version: copy.consent.version });

  return (
    <div style={{ display: "grid", gap: compact ? 10 : 13, gridTemplateColumns: compact ? "repeat(3, minmax(0, 1fr))" : "repeat(auto-fill, minmax(272px, 1fr))" }}>
      {selling && (
        <div
          className="panel"
          style={{
            gridRow: 1,
            gridColumn: "1 / -1",
            padding: 14,
            display: "grid",
            gap: 7,
            borderColor: "color-mix(in oklab, var(--ds-cyan) 34%, var(--line))",
          }}
        >
          <strong style={{ fontSize: 13.5, letterSpacing: "0.02em" }}>{copy.consent.heading}</strong>
          <label
            style={{
              display: "flex",
              gap: 9,
              alignItems: "flex-start",
              fontSize: 14.2,
              lineHeight: 1.6,
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              style={{ marginTop: 3, width: 17, height: 17, accentColor: "var(--volt)", flex: "0 0 auto" }}
            />
            <span>{copy.consent.box}</span>
          </label>
          {!agreed && (
            <p
              id="plan-consent-hint"
              style={{ margin: 0, fontSize: 13, lineHeight: 1.55, color: "var(--ds-cyan-hi)" }}
            >
              {copy.consent.error}
            </p>
          )}
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.62 }}>
            {copy.consent.chargedBefore}
            {prices}
            {copy.consent.chargedAfter}
          </p>
          <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.62 }}>
            {copy.consent.cancelLine}{" "}
            <span>
              {copy.consent.docsBefore}
              <Link to="/terms" style={{ color: "var(--volt)" }}>{copy.legal.termsLink}</Link>
              {", "}
              <Link to="/privacy" style={{ color: "var(--volt)" }}>{copy.legal.privacyLink}</Link>
              {", "}
              <Link to="/refund" style={{ color: "var(--volt)" }}>{copy.legal.refundLink}</Link>.
            </span>
          </p>
        </div>
      )}

      {copy.passes.tiers.map((t, i) => {
        const forever = i === FREE_TIER;
        const plan = PAID_PLANS[i] ?? null;
        return (
          <div
            key={t.name}
            className="card-tint"
            style={{ "--tint": t.tone, display: "grid", gap: compact ? 8 : 12 } as CSSProperties}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
              <h2 className="t-h3" style={{ color: t.tone, fontSize: compact ? 14.5 : undefined }}>
                {t.name}
              </h2>
              <span
                className="t-num"
                style={{ fontSize: compact ? 12.5 : 14.5, color: forever ? "var(--muted)" : t.tone }}
              >
                {t.price}
              </span>
            </div>
            <p className="t-sm" style={{ margin: 0, maxWidth: "none", fontSize: compact ? 12.8 : undefined }}>
              {t.line}
            </p>
            {!compact && (
              <ul className="list" style={{ "--tone": t.tone, margin: 0, maxWidth: "none" } as CSSProperties}>
                {t.includes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
                {t.exclude.map((item) => (
                  <li key={item} className="muted">
                    {/* Not aria-hidden: `notWord` is the literal word "Not:", the only thing
                        marking this line as excluded. Hidden from a screen reader, the free
                        plan reads as listing the paid plan's benefits - on the page where
                        someone decides whether to pay. */}
                    {copy.passes.notWord} {item}
                  </li>
                ))}
              </ul>
            )}
            {forever ? (
              <Link to="/diagnose" className="btn btn-ghost" style={{ marginTop: "auto", padding: compact ? "6px 10px" : undefined, fontSize: compact ? 12.5 : undefined }}>
                {t.cta}
              </Link>
            ) : unlocked ? (
              <Link to="/account" className="btn btn-ghost" style={{ marginTop: "auto", padding: compact ? "6px 10px" : undefined, fontSize: compact ? 12.5 : undefined }}>
                {copy.passes.manageCta}
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: "auto", padding: compact ? "6px 10px" : undefined, fontSize: compact ? 12.5 : undefined }}
                /* No consent tick, no checkout. The server asks for the same record, so a
                   browser that skips this cannot be talked into a subscription either. */
                disabled={configured !== true || busyPlan !== null || !plan || !agreed}
                aria-describedby={!agreed ? "plan-consent-hint" : undefined}
                onClick={() => plan && onBuy(plan, consent())}
              >
                {plan && busyPlan === plan ? copy.passes.opening : t.cta}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
