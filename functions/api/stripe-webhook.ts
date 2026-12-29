import { tellOwner } from "../alert";
import {
  CHECKOUT_PREFIX,
  PAY_EVENT_PREFIX,
  PAY_TTL_S,
  SUB_PREFIX,
  hmacHex,
  json,
  mailConfigured,
  timingSafeEqual,
  type Env,
} from "../lib";
import { creditCoins } from "../coins";
import { recordVideoCall } from "../videoCall";
import { confirmationEmail, sendMail, welcomeEmail, type ShopEmail } from "../mail";
import { looksCode } from "../looks";

/**
 * Stripe webhook: the only place a payment becomes a record.
 *
 * The browser returning from Checkout is not proof of payment - anyone can type a
 * success URL - so the entitlement endpoint reads the session back from Stripe, and
 * the durable record comes from here, signed by Stripe itself.
 *
 * No Stripe SDK. The signature is one HMAC over `<timestamp>.<raw body>` and the
 * object we need is a few fields, so a dependency would be more surface than help.
 *
 * KV is eventually consistent, so an event can arrive twice. Every write below is an
 * idempotent upsert and event ids are remembered for 30 days; a retry repeats work
 * rather than double-counting it.
 */
interface SubRecord {
  id: string;
  email: string;
  plan: string;
  /** Stripe's own vocabulary: active, trialing, past_due, canceled, unpaid, … */
  status: string;
  /** The amount actually charged, in the currency's smallest unit. */
  amount: number;
  currency: string;
  startedAt: number;
  /** End of the paid period, in ms. 0 until Stripe tells us. */
  periodEnd: number;
  cancelAtPeriodEnd: boolean;
  updatedAt: number;
}

const MAX_AGE_S = 300;

async function signatureOk(header: string, secret: string, payload: string): Promise<boolean> {
  const parts = header.split(",");
  const t = parts.find((p) => p.startsWith("t="))?.slice(2);
  const signatures = parts.filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  if (!t || !/^\d+$/.test(t) || !signatures.length) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - Number(t)) > MAX_AGE_S) return false;
  const expected = await hmacHex(secret, `${t}.${payload}`);
  return signatures.some((sig) => timingSafeEqual(expected, sig));
}

const str = (value: unknown): string => (typeof value === "string" ? value : "");
const num = (value: unknown): number => (typeof value === "number" && Number.isFinite(value) ? value : 0);

function planFor(env: Env, priceId: string, meta: string): string {
  if (meta === "monthly" || meta === "yearly") return meta;
  if (priceId && priceId === env.STRIPE_PRICE_MONTHLY) return "monthly";
  if (priceId && priceId === env.STRIPE_PRICE_YEARLY) return "yearly";
  return "unknown";
}

async function read<T>(env: Env, key: string): Promise<T | null> {
  const raw = await env.AMP_DEV.get(key, "text");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Merge instead of replace: separate events each know only part of the subscription. */
async function patchSub(env: Env, id: string, patch: Partial<SubRecord>): Promise<void> {
  if (!id) return;
  const prev = await read<SubRecord>(env, SUB_PREFIX + id);
  const record: SubRecord = {
    id,
    email: "",
    plan: "unknown",
    status: "incomplete",
    amount: 0,
    currency: "usd",
    startedAt: Date.now(),
    periodEnd: 0,
    cancelAtPeriodEnd: false,
    updatedAt: Date.now(),
    ...prev,
  };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null || value === "") continue;
    (record as unknown as Record<string, unknown>)[key] = value;
  }
  record.updatedAt = Date.now();
  await env.AMP_DEV.put(SUB_PREFIX + id, JSON.stringify(record), { expirationTtl: PAY_TTL_S });
}

async function markCheckout(
  env: Env,
  id: string,
  patch: Record<string, string | number>,
): Promise<void> {
  if (!id) return;
  const prev = await read<Record<string, unknown>>(env, CHECKOUT_PREFIX + id);
  const record = {
    id,
    at: Date.now(),
    plan: "unknown",
    status: "opened",
    email: "",
    amount: 0,
    currency: "usd",
    expiresAt: 0,
    ...prev,
    ...patch,
  };
  await env.AMP_DEV.put(CHECKOUT_PREFIX + id, JSON.stringify(record), { expirationTtl: PAY_TTL_S });
}

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
  if (!env.STRIPE_WEBHOOK_SECRET) {
    return json(
      { error: "STRIPE_WEBHOOK_SECRET is not configured on this deployment." },
      503,
    );
  }

  const payload = await request.text();
  const header = request.headers.get("stripe-signature") ?? "";
  if (!(await signatureOk(header, env.STRIPE_WEBHOOK_SECRET, payload))) {
    return json({ error: "Bad Stripe signature." }, 400);
  }

  let event: {
    id?: string;
    type?: string;
    data?: { object?: Record<string, unknown>; previous_attributes?: Record<string, unknown> };
  } = {};
  try {
    event = JSON.parse(payload) as typeof event;
  } catch {
    return json({ error: "Body is not JSON." }, 400);
  }

  if (!event.id || !event.type || !event.data?.object) {
    return json({ error: "Not a Stripe event." }, 400);
  }

  const seenKey = PAY_EVENT_PREFIX + event.id;
  if (await env.AMP_DEV.get(seenKey, "text")) return json({ received: true });

  const object = event.data.object;

  switch (event.type) {
    case "checkout.session.async_payment_succeeded":
    case "checkout.session.completed": {
      const sessionId = str(object.id);
      /* Coin packs and video calls are one-time payments: no subscription, and no membership email. */
      if (str(object.mode) === "payment") {
        const buyer = str((object.customer_details as { email?: unknown } | null)?.email);
        const paid = `$${(num(object.amount_total) / 100).toFixed(2)}`;
        if (await recordVideoCall(env, object)) {
          tellOwner(ctx, "paid", `Paid: video diagnosis call, ${paid}`, [["Email", buyer]]);
        } else {
          const coins = await creditCoins(env, object);
          if (coins) tellOwner(ctx, "paid", `Paid: ${coins.toLocaleString("en-US")} coins, ${paid}`, [["Email", buyer]]);
        }
        break;
      }
      const subId =
        typeof object.subscription === "string"
          ? object.subscription
          : str((object.subscription as { id?: unknown } | null)?.id);
      const email = str(
        (object.customer_details as { email?: unknown } | null)?.email,
      ) || str(object.customer_email);
      const plan = planFor(env, "", str((object.metadata as { plan?: unknown } | null)?.plan));
      const amount = num(object.amount_total);
      const currency = str(object.currency) || "usd";

      await markCheckout(env, sessionId, {
        status: "paid",
        email,
        amount,
        currency,
        sub: subId,
        paidAt: Date.now(),
      });
      if (subId) {
        await patchSub(env, subId, {
          id: subId,
          email,
          plan,
          status: "active",
          amount,
          currency,
          startedAt: Date.now(),
        });
      }

      /*
       * The shop's own emails. A relay outage must not fail the webhook that just
       * recorded the payment, so their failure is logged in the response only - but
       * each send gets one retry, because the first call to a cold relay is exactly
       * the one a transient drop eats. The welcome goes once per customer, not once
       * per renewal: the key is remembered alongside the payment records.
       */
      tellOwner(ctx, "", `New member: ${plan} plan, $${(amount / 100).toFixed(2)}`, [["Email", email]]);
      if (mailConfigured(env) && email) {
        const origin = new URL(request.url).origin;
        const planName = plan === "yearly" ? "yearly" : "monthly";
        const confirmation = confirmationEmail(origin, planName, amount, currency, await looksCode(env, subId));
        const confirmationMail: ShopEmail = {
          to: email,
          subject: "Your Amp Workshop membership is active",
          text: confirmation.text,
          html: confirmation.html,
        };
        if (!(await sendMail(env, confirmationMail))) await sendMail(env, confirmationMail);
        /*
         * The welcome goes once per email - the same key the Google sign-up path
         * writes - so a member who was welcomed at sign-up is not welcomed again when
         * the payment lands, and a direct buyer still gets it here.
         */
        const welcomedKey = `pay:welcomed:email:${email}`;
        if (!(await env.AMP_DEV.get(welcomedKey, "text"))) {
          await env.AMP_DEV.put(welcomedKey, "1", { expirationTtl: PAY_TTL_S });
          const welcome = welcomeEmail(origin, true);
          const welcomeMail: ShopEmail = {
            to: email,
            subject: "Welcome to the bench",
            text: welcome.text,
            html: welcome.html,
          };
          if (!(await sendMail(env, welcomeMail))) await sendMail(env, welcomeMail);
        }
      }
      break;
    }

    case "invoice.paid": {
      const subId =
        typeof object.subscription === "string"
          ? object.subscription
          : str((object.subscription as { id?: unknown } | null)?.id);
      if (!subId) break;
      const lines = (object.lines as { data?: { period?: { end?: unknown } }[] } | null)?.data;
      const periodEnd = num(lines?.[0]?.period?.end) || num(object.period_end);
      await patchSub(env, subId, {
        status: "active",
        periodEnd: periodEnd * 1000,
        amount: num(object.amount_paid),
        currency: str(object.currency) || undefined,
      });
      break;
    }

    case "invoice.payment_failed": {
      const subId =
        typeof object.subscription === "string"
          ? object.subscription
          : str((object.subscription as { id?: unknown } | null)?.id);
      await patchSub(env, subId, { status: "past_due" });
      tellOwner(ctx, "trouble", "A membership payment failed", [["Email", str(object.customer_email)], ["Note", "Stripe tries the card again by itself."]]);
      break;
    }

    /*
     * `created` belongs with `updated` rather than with the unhandled default: it is
     * the first event that carries the real price id, and the checkout record above can
     * only name a plan from session metadata. Without it, a subscription that did not
     * start at `/api/checkout` stays `"unknown"` - and an unknown plan is priced at the
     * standard visit fee on the member's own pages.
     */
    case "customer.subscription.created":
    case "customer.subscription.updated":
    case "customer.subscription.deleted": {
      const subId = str(object.id);
      const item = (object.items as { data?: { price?: { id?: unknown }; current_period_end?: unknown }[] } | null)?.data?.[0];
      const priceId = str(item?.price?.id);
      const meta = str((object.metadata as { plan?: unknown } | null)?.plan);
      const deleted = event.type === "customer.subscription.deleted";
      /* The period end may arrive on the item (new API versions) or the subscription. */
      const periodEnd = num(object.current_period_end) || num(item?.current_period_end);
      await patchSub(env, subId, {
        id: subId,
        status: deleted ? "canceled" : str(object.status),
        plan: planFor(env, priceId, meta),
        periodEnd: periodEnd * 1000,
        cancelAtPeriodEnd: deleted ? false : object.cancel_at_period_end === true,
      });
      const before = event.data.previous_attributes?.cancel_at_period_end;
      if (deleted || (object.cancel_at_period_end === true && before === false)) {
        const email = (await read<SubRecord>(env, SUB_PREFIX + subId))?.email ?? "";
        tellOwner(ctx, "trouble", deleted ? "A membership ended" : "A member canceled", [["Email", email], ["Note", deleted ? "" : "They keep it until the end of what they paid for."]]);
      }
      break;
    }

    default:
      /* Acknowledged so Stripe stops retrying an event this site does not model. */
      break;
  }

  await env.AMP_DEV.put(seenKey, "1", { expirationTtl: 60 * 60 * 24 * 30 });
  return json({ received: true });
};
