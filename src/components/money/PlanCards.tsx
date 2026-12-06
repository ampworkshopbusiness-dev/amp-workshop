import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import type { PlanId } from "../../config/membership";

/**
 * The membership tier cards, drawn from `copy.passes.tiers`.
 *
 * One component, two pages: `/passes` sells the membership, and `/account` shows the
 * same boxes to a visitor who has no running plan - because a signed-in visitor asked
 * "what are my options" should meet the same vibrant answer, not a stripped-down
 * button row. The card colors and wording live in the copy leaves, so the owner edits
 * them once and both places follow.
 */

/** Which card is which plan is a rendering decision: index 0 is the free tier. */
const FREE_TIER = 0;
const PAID_PLANS: (PlanId | null)[] = [null, "monthly", "yearly"];

export function PlanCards({
  configured,
  unlocked,
  busyPlan,
  onBuy,
}: {
  /** From the server probe: null while asking, true when checkout can open. */
  configured: boolean | null;
  /** Whether this browser is already a member - paid cards become a manage link. */
  unlocked: boolean;
  /** The plan whose checkout is opening, so its card says so. */
  busyPlan: PlanId | null;
  onBuy: (plan: PlanId) => void;
}) {
  return (
    <div style={{ display: "grid", gap: 13, gridTemplateColumns: "repeat(auto-fill, minmax(272px, 1fr))" }}>
      {copy.passes.tiers.map((t, i) => {
        const forever = i === FREE_TIER;
        const plan = PAID_PLANS[i] ?? null;
        return (
          <div
            key={t.name}
            className="card-tint"
            style={{ "--tint": t.tone, display: "grid", gap: 12 } as CSSProperties}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
              <h2 className="t-h3" style={{ color: t.tone }}>
                {t.name}
              </h2>
              <span className="t-num" style={{ fontSize: 14.5, color: forever ? "var(--muted)" : t.tone }}>
                {t.price}
              </span>
            </div>
            <p className="t-sm" style={{ margin: 0, maxWidth: "none" }}>
              {t.line}
            </p>
            <ul className="list" style={{ "--tone": t.tone, margin: 0, maxWidth: "none" } as CSSProperties}>
              {t.includes.map((item) => (
                <li key={item}>{item}</li>
              ))}
              {t.exclude.map((item) => (
                <li key={item} className="muted">
                  <span aria-hidden>{copy.passes.notWord} </span>
                  {item}
                </li>
              ))}
            </ul>
            {forever ? (
              <Link to="/diagnose" className="btn btn-ghost" style={{ marginTop: "auto" }}>
                {t.cta}
              </Link>
            ) : unlocked ? (
              <Link to="/account" className="btn btn-ghost" style={{ marginTop: "auto" }}>
                {copy.passes.manageCta}
              </Link>
            ) : (
              <button
                type="button"
                className="btn btn-primary"
                style={{ marginTop: "auto" }}
                disabled={configured !== true || busyPlan !== null || !plan}
                onClick={() => plan && onBuy(plan)}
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
