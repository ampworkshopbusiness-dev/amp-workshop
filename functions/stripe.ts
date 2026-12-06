import type { Env } from "./lib";

/**
 * The smallest slice of Stripe this site needs, over `fetch`.
 *
 * Hosted Checkout means no card data here, and the REST API is a handful of form posts.
 * Keeping it in one file means the endpoint that opens a checkout, the one that reads a
 * subscription, and the webhook all agree about which price id maps to which plan.
 */
export interface StripeSubscription {
  id: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  metadata?: { plan?: string } | null;
  items?: { data?: { id?: string; price?: { id?: string }; current_period_end?: number }[] };
}

/**
 * Where the paid-through date lives depends on the API version answering: newer
 * versions moved it off the subscription onto its items, and the top-level field
 * comes back empty. Both are read; 0 means Stripe has not said yet.
 */
export function subscriptionPeriodEnd(sub: StripeSubscription): number {
  return sub.current_period_end ?? sub.items?.data?.[0]?.current_period_end ?? 0;
}

export interface StripeResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string;
}

export const SUBSCRIPTION_RE = /^sub_[A-Za-z0-9_]{6,200}$/;

export function planForPrice(env: Env, priceId?: string, meta?: string): string {
  if (meta === "monthly" || meta === "yearly") return meta;
  if (priceId && priceId === env.STRIPE_PRICE_MONTHLY) return "monthly";
  if (priceId && priceId === env.STRIPE_PRICE_YEARLY) return "yearly";
  return "unknown";
}

export function subscriptionPlan(env: Env, sub: StripeSubscription): string {
  return planForPrice(
    env,
    sub.items?.data?.[0]?.price?.id,
    typeof sub.metadata?.plan === "string" ? sub.metadata.plan : undefined,
  );
}

export async function stripeRequest<T>(
  env: Env,
  method: "GET" | "POST" | "DELETE",
  path: string,
  form?: URLSearchParams,
): Promise<StripeResult<T>> {
  if (!env.STRIPE_SECRET_KEY) {
    return { ok: false, status: 503, data: null, error: "STRIPE_SECRET_KEY is not configured." };
  }
  let res: Response;
  try {
    res = await fetch(`https://api.stripe.com/v1/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        accept: "application/json",
        ...(form ? { "content-type": "application/x-www-form-urlencoded" } : {}),
      },
      body: form ? form.toString() : undefined,
    });
  } catch {
    return { ok: false, status: 502, data: null, error: "Could not reach Stripe." };
  }

  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* An empty or non-JSON error body is still an error. */
  }
  const message =
    typeof (data as { error?: { message?: unknown } } | null)?.error?.message === "string"
      ? String((data as { error: { message: string } }).error.message).slice(0, 200)
      : "";
  return { ok: res.ok, status: res.status, data: data as T | null, error: message };
}

export async function getSubscription(
  env: Env,
  id: string,
): Promise<StripeResult<StripeSubscription>> {
  if (!SUBSCRIPTION_RE.test(id)) {
    return { ok: false, status: 400, data: null, error: "That is not a subscription id." };
  }
  return stripeRequest<StripeSubscription>(env, "GET", `subscriptions/${id}`);
}

export async function updateSubscription(
  env: Env,
  id: string,
  form: URLSearchParams,
): Promise<StripeResult<StripeSubscription>> {
  if (!SUBSCRIPTION_RE.test(id)) {
    return { ok: false, status: 400, data: null, error: "That is not a subscription id." };
  }
  return stripeRequest<StripeSubscription>(env, "POST", `subscriptions/${id}`, form);
}

/* ------------------------------------------------------- sign-in by email ---- */

interface StripeCustomerPage {
  data?: { id?: string }[];
}

interface StripeSubscriptionPage {
  data?: StripeSubscription[];
}

/**
 * The bridge between a Google-verified email and a membership: find the Stripe
 * customer with that address, then their live subscription. Sign-in grants nothing by
 * itself - it only tells the site whose subscription to ask Stripe about, and the
 * answer is the same one checkout would have produced.
 */
export async function subscriptionByEmail(
  env: Env,
  email: string,
): Promise<{ ok: true; sub: StripeSubscription; customerId: string } | { ok: false; error: string; status: number }> {
  if (!env.STRIPE_SECRET_KEY) {
    return { ok: false, status: 503, error: "Billing is not configured on this deployment." };
  }

  const list = await stripeRequest<StripeCustomerPage>(
    env,
    "GET",
    `customers?email=${encodeURIComponent(email)}&limit=1`,
  );
  const customerId = list.data?.data?.[0]?.id;
  if (!list.ok || !list.data) {
    return { ok: false, status: list.status, error: list.error || "Could not read the Stripe customer." };
  }
  if (!customerId) {
    return { ok: false, status: 404, error: "No Stripe customer has that email." };
  }

  const subs = await stripeRequest<StripeSubscriptionPage>(
    env,
    "GET",
    `subscriptions?customer=${encodeURIComponent(customerId)}&limit=20`,
  );
  if (!subs.ok || !subs.data) {
    return { ok: false, status: subs.status, error: subs.error || "Could not read the subscriptions." };
  }
  const sub = (subs.data.data ?? []).find(
    (s) => s.status === "active" || s.status === "trialing" || s.status === "past_due",
  );
  if (!sub?.id) {
    return { ok: false, status: 404, error: "No active membership for that email." };
  }
  return { ok: true, sub, customerId };
}
