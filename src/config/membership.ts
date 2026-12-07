/**
 * The two paid plan ids, shared by the page, the checkout call and the entitlement
 * response. Prices and bullets deliberately live in `copy.passes.tiers` instead: they are
 * business facts the owner edits from a phone, while these ids are structure the code
 * matches on (and `STRUCTURAL_KEYS` keeps them out of the editor).
 */
export type PlanId = "monthly" | "yearly";

export const isPlanId = (value: unknown): value is PlanId =>
  value === "monthly" || value === "yearly";

/**
 * What the buyer agreed to, captured here before Stripe is contacted.
 *
 * The renewal consent is recorded separately from the terms agreement because that is how
 * the rule is written: consent to an auto-renewing plan has to stand on its own. `version`
 * is the fingerprint of the wording that was on screen, so a charge a year from now can be
 * answered with the lines the customer actually saw rather than the ones live today.
 */
export interface RenewalConsent {
  /** When the box was ticked, in milliseconds since the epoch. */
  at: number;
  /** `copy.consent.version` as rendered at that moment. */
  version: string;
}
