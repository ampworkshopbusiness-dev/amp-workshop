/**
 * The two paid plan ids, shared by the page, the checkout call and the entitlement
 * response. Prices and bullets deliberately live in `copy.passes.tiers` instead: they are
 * business facts the owner edits from a phone, while these ids are structure the code
 * matches on (and `STRUCTURAL_KEYS` keeps them out of the editor).
 */
export type PlanId = "monthly" | "yearly";

export const isPlanId = (value: unknown): value is PlanId =>
  value === "monthly" || value === "yearly";
