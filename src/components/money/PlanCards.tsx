import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { copy } from "../../data/copy";
import type { PlanId, RenewalConsent } from "../../config/membership";
import "../../styles/passes.css";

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
 *
 * Scanning pass: the card copy is untouched. Each tier is split into a header (name,
 * kicker, price), the tagline, then an "Included" list and (for Free) a separate "Not
 * included" list, with numbers and the money terms emphasized. Buy/consent behaviour is
 * exactly as before.
 */

/** Which card is which plan is a rendering decision: index 0 is the free tier. */
const FREE_TIER = 0;
const PAID_PLANS: (PlanId | null)[] = [null, "monthly", "yearly"];
const KICKERS = ["Free forever", "Most flexible", "Best value"];

/**
 * Which benefit leads each card. The copy strings are untouched; only their order
 * changes so the hardest benefit (the visit-fee discount, the paid guides) comes first.
 */
const BENEFIT_ORDER: Record<string, RegExp[]> = {
  free: [],
  monthly: [/visit fee/i, /paid teardown/i, /Test readings/i, /Email replies/i, /stamp card/i],
  yearly: [/15% off/i, /Everything in the monthly/i, /months free/i, /six-month cards/i, /Email replies/i],
};

function orderIncludes(key: string, items: string[]): string[] {
  const order = BENEFIT_ORDER[key] ?? [];
  if (!order.length) return items;
  const used = new Set<number>();
  const out: string[] = [];
  for (const re of order) {
    const i = items.findIndex((item, idx) => !used.has(idx) && re.test(item));
    if (i !== -1) {
      used.add(i);
      out.push(items[i]);
    }
  }
  items.forEach((item, idx) => {
    if (!used.has(idx)) out.push(item);
  });
  return out;
}

/** Emphasizes money, percentages and quantities in the existing wording. No copy changes. */
function Emph({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  const re = /(\$[\d.,]+|\d+(?:\.\d+)?\s?(?:%|months?|minutes?|hours?|days?|stamps?)\b|five-stamp|six-month)/gi;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push(text.slice(last, m.index));
    parts.push(<strong key={`${m.index}-${m[0]}`}>{m[0]}</strong>);
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

export function PlanCards({
  configured,
  unlocked,
  current,
  busyPlan,
  onBuy,
  compact = false,
}: {
  /** From the server probe: null while asking, true when checkout can open. */
  configured: boolean | null;
  /** Whether this browser is already a member - paid cards become a manage link. */
  unlocked: boolean;
  /** The plan this member is on, so its card can say so. */
  current?: string | null;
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
    <div className={`pc-grid${compact ? " pc-grid--compact" : ""}`}>
      {selling && (
        <div className="pc-consent" role="group" aria-label={copy.consent.heading}>
          <strong className="pc-consent-head">{copy.consent.heading}</strong>
          <label className="pc-consent-box">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
            />
            <span>{copy.consent.box}</span>
          </label>
          {!agreed && (
            <p id="plan-consent-hint" className="pc-consent-hint">
              {copy.consent.error}
            </p>
          )}
          <p className="pc-consent-fine">
            {copy.consent.chargedBefore}
            {prices}
            {copy.consent.chargedAfter}
          </p>
          <p className="pc-consent-fine">
            {copy.consent.cancelLine}{" "}
            <span>
              {copy.consent.docsBefore}
              <Link to="/terms">{copy.legal.termsLink}</Link>
              {", "}
              <Link to="/privacy">{copy.legal.privacyLink}</Link>
              {", "}
              <Link to="/refund">{copy.legal.refundLink}</Link>.
            </span>
          </p>
        </div>
      )}

      {copy.passes.tiers.map((t, i) => {
        const forever = i === FREE_TIER;
        const plan = PAID_PLANS[i] ?? null;
        const tierKey = plan ?? "free";
        return (
          <article
            key={t.name}
            className={`pc-card pc-card--${tierKey}${compact ? " pc-card--compact" : ""}${unlocked && plan && current === plan ? " is-yours" : ""}`}
            aria-label={`${t.name} plan, ${t.price}`}
          >
            <div className="pc-head">
              <div className="pc-name">
                {!compact && <span className="pc-kicker">{KICKERS[i] ?? ""}</span>}
                <h2>{t.name}</h2>
                {unlocked && plan && current === plan && <span className="pc-yours">{copy.passes.yourPlan}</span>}
              </div>
              <span className="pc-price tnum">{t.price}</span>
            </div>

            <p className="pc-tagline">
              <Emph text={t.line} />
            </p>

            {!compact && (
              <>
                <hr className="pc-divider" />
                <div>
                  <p className="pc-list-label">Included</p>
                  <ul className="pc-includes">
                    {orderIncludes(tierKey, t.includes).map((item, idx) => (
                      <li key={item} className={idx === 0 && tierKey !== "free" ? "pc-include-lead" : undefined}>
                        <Emph text={item} />
                      </li>
                    ))}
                  </ul>
                </div>
                {t.exclude.length > 0 && (
                  <div>
                    <p className="pc-list-label">Not included</p>
                    <ul className="pc-excludes">
                      {t.exclude.map((item) => (
                        /* Not aria-hidden: `notWord` is the literal word "Not:", the only thing
                           marking this line as excluded. Hidden from a screen reader, the free
                           plan reads as listing the paid plan's benefits - on the page where
                           someone decides whether to pay. */
                        <li key={item}>
                          {copy.passes.notWord} {item}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}

            <div className="pc-cta">
              {forever ? (
                <Link to="/diagnose" className="btn btn-ghost">
                  {t.cta}
                </Link>
              ) : unlocked ? (
                <Link to="/account" className="btn btn-ghost">
                  {copy.passes.manageCta}
                </Link>
              ) : (
                <button
                  type="button"
                  className="btn member-btn"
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
          </article>
        );
      })}
    </div>
  );
}
