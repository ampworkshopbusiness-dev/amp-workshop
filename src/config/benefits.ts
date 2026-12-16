import type { PlanId } from "./membership";

export const VISIT_FEE_DISCOUNT: Record<PlanId, number> = {
  monthly: 0.1,
  yearly: 0.15,
};

export function visitFeeDiscount(plan?: string | null): number {
  if (plan !== "monthly" && plan !== "yearly") return 0;
  return VISIT_FEE_DISCOUNT[plan];
}

/**
 * Whole dollars, rounded down. Rounding to nearest would make the two plans the same
 * number on the fee most jobs actually pay: on the $10 floor, 10% and 15% both land on
 * $9, and the yearly plan silently stops existing on the page.
 */
export function discountVisitFee(fee: number, plan?: string | null): number {
  return Math.floor(fee * (1 - visitFeeDiscount(plan)));
}
