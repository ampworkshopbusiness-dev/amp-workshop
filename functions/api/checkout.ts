import {
  CHECKOUT_PREFIX,
  PAY_TTL_S,
  captchaConfigured,
  captchaDenied,
  captchaOk,
  checkoutConfigured,
  clientKey,
  gated,
  json,
  readJson,
  throttle,
  type Env,
} from "../lib";

/**
 * Opens a Stripe Checkout page for a membership.
 *
 * Hosted Checkout on purpose: the card form, the SCA dance and the receipt email are
 * Stripe's, so no card number ever reaches this origin and the site needs no client-side
 * payment library. What is left for us is a server-side POST with the secret key.
 *
 * The attempt is recorded *before* the redirect. That is the only way the panel can
 * show "opened checkout but did not pay" - Stripe only tells us about sessions that
 * finish. A session that is never paid simply stays `opened`, and the panel calls it
 * abandoned once `expiresAt` has passed.
 *
 * Unconfigured is a first-class answer: with any of the three secrets missing the
 * endpoint says so instead of sending a customer to a dead page.
 */
const NOT_OPEN =
  "Checkout is not open yet. The Stripe keys have not been added to this deployment.";

const isPlan = (value: unknown): value is "monthly" | "yearly" =>
  value === "monthly" || value === "yearly";

/** The slice of a Checkout Session reply this endpoint uses. */
interface CheckoutSessionReply {
  id?: string;
  url?: string;
  amount_total?: number;
  currency?: string;
  expires_at?: number;
  error?: { message?: string };
}

function priceFor(env: Env, plan: "monthly" | "yearly"): string | undefined {
  return plan === "monthly" ? env.STRIPE_PRICE_MONTHLY : env.STRIPE_PRICE_YEARLY;
}

/** The page asks this before drawing a button, so the notice can be honest on first paint. */
export const onRequestGet: PagesFunction<Env> = async ({ env }) =>
  json(
    { configured: checkoutConfigured(env), plans: ["monthly", "yearly"] },
    200,
    { "cache-control": "no-store" },
  );

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!checkoutConfigured(env)) return json({ error: NOT_OPEN, configured: false }, 503);

  let body: { plan?: unknown; turnstile?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  if (!isPlan(body.plan)) return json({ error: "Pick monthly or yearly." }, 400);

  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }

  const room = await throttle(env, `checkout:${await clientKey(request, "checkout")}`, 20, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);

  const price = priceFor(env, body.plan);
  if (!price) return json({ error: NOT_OPEN, configured: false }, 503);

  const origin = new URL(request.url).origin;
  const form = new URLSearchParams();
  form.set("mode", "subscription");
  form.set("line_items[0][price]", price);
  form.set("line_items[0][quantity]", "1");
  /*
   * `{CHECKOUT_SESSION_ID}` is a Stripe template, not something we fill in. The braces
   * are left literal because URLSearchParams would otherwise percent-encode them.
   */
  form.set("success_url", `${origin}/passes/?checkout=success&session_id={CHECKOUT_SESSION_ID}`);
  form.set("cancel_url", `${origin}/passes/?checkout=cancelled`);
  form.set("billing_address_collection", "auto");
  form.set("metadata[plan]", body.plan);
  form.set("subscription_data[metadata][plan]", body.plan);
  form.set("subscription_data[metadata][source]", "amp-workshop");

  let res: Response;
  try {
    res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: {
        authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString().replace("%7BCHECKOUT_SESSION_ID%7D", "{CHECKOUT_SESSION_ID}"),
    });
  } catch {
    return json({ error: "Could not reach Stripe. Try again in a minute." }, 502);
  }

  let out: CheckoutSessionReply | null = null;
  try {
    out = (await res.json()) as CheckoutSessionReply;
  } catch {
    /* handled below */
  }

  if (!res.ok || !out?.id || !out.url) {
    /* Stripe's message is safe to show the owner; it never contains the secret key. */
    const detail = (out?.error?.message ?? "").slice(0, 200);
    return json({ error: "Stripe refused the checkout.", detail }, 502);
  }

  await env.AMP_DEV.put(
    CHECKOUT_PREFIX + out.id,
    JSON.stringify({
      id: out.id,
      at: Date.now(),
      plan: body.plan,
      status: "opened",
      email: "",
      amount: typeof out.amount_total === "number" ? out.amount_total : 0,
      currency: out.currency ?? "usd",
      expiresAt: typeof out.expires_at === "number" ? out.expires_at * 1000 : 0,
    }),
    { expirationTtl: PAY_TTL_S },
  );

  return json({ url: out.url }, 200, { "cache-control": "no-store" });
};
