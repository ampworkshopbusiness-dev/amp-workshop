import {
  MEMBER_TTL_S,
  SUB_PREFIX,
  clientKey,
  gated,
  googleConfigured,
  isOwner,
  json,
  memberCookie,
  membershipConfigured,
  mintMember,
  readGUser,
  readJson,
  readMember,
  throttle,
  type Env,
  validSession,
} from "../lib";
import {
  getSubscription,
  subscriptionPeriodEnd,
  subscriptionPlan,
  updateSubscription,
  type StripeSubscription,
} from "../stripe";
import { giftedUntil } from "../gifts";
import { looksCode } from "../looks";

/**
 * What the member sees on `/account`, and the three things they can do about it.
 *
 * Identity is the signed `ampmember` cookie handed over after a completed checkout.
 * There is no password and no account row to steal: the subscription id inside the
 * cookie is the reference, and every read goes back to Stripe for the live status, so a
 * cancellation that happened in the dashboard shows up here without a cache to clear.
 *
 * Cancelling means *at period end* - the member keeps what they paid for until the
 * renewal date, and can undo it with one tap. A plan change is prorated on the next
 * invoice rather than charged immediately, which is the least surprising option for a
 * one-person shop.
 *
 * When Stripe is unreachable the page falls back to the webhook's record in KV instead
 * of locking a paying member out over a temporary API failure.
 */
interface View {
  configured: boolean;
  /** Whether Google sign-in is wired on this deployment, so the button never lies. */
  google: boolean;
  /** The Google-verified identity on this browser, member or not. Display only. */
  signedInAs: string;
  signedInName: string;
  active: boolean;
  status: string;
  plan: string;
  email: string;
  periodEnd: number;
  cancelAtPeriodEnd: boolean;
  canChange: boolean;
}

const ACTIVE = new Set(["active", "trialing", "past_due"]);

const view = (patch: Partial<View>): View => ({
  configured: true,
  google: false,
  signedInAs: "",
  signedInName: "",
  active: false,
  status: "none",
  plan: "unknown",
  email: "",
  periodEnd: 0,
  cancelAtPeriodEnd: false,
  canChange: false,
  ...patch,
});

async function cached(env: Env, id: string): Promise<{
  status?: string;
  plan?: string;
  email?: string;
  periodEnd?: number;
  cancelAtPeriodEnd?: boolean;
} | null> {
  const raw = await env.AMP_DEV.get(SUB_PREFIX + id, "text");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as {
      status?: string;
      plan?: string;
      email?: string;
      periodEnd?: number;
      cancelAtPeriodEnd?: boolean;
    };
  } catch {
    return null;
  }
}

function fromStripe(env: Env, member: { email: string; plan: string }, sub: StripeSubscription): View {
  const status = String(sub.status ?? "unknown");
  return view({
    active: ACTIVE.has(status),
    status,
    plan: subscriptionPlan(env, sub),
    email: member.email,
    /* New API versions keep the period end on the item, not the subscription. */
    periodEnd: subscriptionPeriodEnd(sub) * 1000,
    cancelAtPeriodEnd: sub.cancel_at_period_end === true,
    canChange: Boolean(env.STRIPE_PRICE_MONTHLY && env.STRIPE_PRICE_YEARLY),
  });
}

async function refresh(env: Env, request: Request, member: { email: string; plan: string; sub: string }, plan: string) {
  if (!membershipConfigured(env)) return null;
  const value = await mintMember(env, { email: member.email, plan, sub: member.sub });
  return value ? memberCookie(value, new URL(request.url).protocol === "https:") : null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const configured = Boolean(env.STRIPE_SECRET_KEY) && membershipConfigured(env);
  const google = googleConfigured(env);
  /* Remembered on the Google callback even without a membership - the page shows who. */
  const guser = await readGUser(request, env);
  const signedInAs = guser?.email ?? "";
  const signedInName = guser?.name ?? "";
  if (isOwner(env, guser?.email) || (await validSession(request, env))) {
    return json(
      {
        ...view({ configured, google, signedInAs, signedInName, active: true, status: "owner", plan: "yearly", email: signedInAs }),
        expiresInDays: 0,
      },
      200,
      { "cache-control": "no-store" },
    );
  }
  /* A membership the owner gave to this Google account. A paid one is shown first while it runs. */
  const gift = await giftedUntil(env, signedInAs);
  const gifted = async () =>
    json(
      {
        ...view({ configured, google, signedInAs, signedInName, active: true, status: "gift", plan: "gift", email: signedInAs, periodEnd: gift.end }),
        expiresInDays: Math.ceil((gift.end - Date.now()) / 86_400_000),
        looksCode: await looksCode(env, gift.sub),
      },
      200,
      { "cache-control": "no-store" },
    );
  const member = await readMember(request, env);
  if (!member) {
    if (gift.end) return gifted();
    return json(
      { ...view({ configured, google, signedInAs, signedInName }), expiresInDays: 0 },
      200,
      { "cache-control": "no-store" },
    );
  }

  if (!member.sub) {
    /* A cookie from before subscriptions existed: trust it until it expires. */
    return json(
      {
        ...view({
          configured,
          google,
          active: true,
          status: "unverified",
          plan: member.plan,
          email: member.email,
          periodEnd: member.exp * 1000,
        }),
        expiresInDays: Math.max(0, Math.ceil((member.exp * 1000 - Date.now()) / 86_400_000)),
      },
      200,
      { "cache-control": "no-store" },
    );
  }

  const live = await getSubscription(env, member.sub);
  let data: View;
  if (live.ok && live.data) {
    data = fromStripe(env, member, live.data);
  } else {
    const saved = await cached(env, member.sub);
    data = saved
      ? view({
          configured,
          active: ACTIVE.has(String(saved.status ?? "")),
          status: String(saved.status ?? "unknown"),
          plan: String(saved.plan ?? member.plan),
          email: String(saved.email ?? member.email),
          periodEnd: Number(saved.periodEnd ?? 0),
          cancelAtPeriodEnd: saved.cancelAtPeriodEnd === true,
          canChange: Boolean(env.STRIPE_PRICE_MONTHLY && env.STRIPE_PRICE_YEARLY),
        })
      : view({
          configured,
          active: true,
          status: "unverified",
          plan: member.plan,
          email: member.email,
          periodEnd: member.exp * 1000,
        });
  }

  if (!data.active && gift.end) return gifted();
  data.configured = configured;
  data.google = google;
  data.signedInAs = signedInAs;
  data.signedInName = signedInName;
  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (data.active) {
    const cookie = await refresh(env, request, member, data.plan);
    if (cookie) headers["set-cookie"] = cookie;
  }
  return json(
    {
      ...data,
      expiresInDays: data.periodEnd
        ? Math.max(0, Math.ceil((data.periodEnd - Date.now()) / 86_400_000))
        : Math.max(0, Math.ceil((member.exp * 1000 - Date.now()) / 86_400_000)),
      cookieDays: MEMBER_TTL_S / 86_400,
      looksCode: data.active ? await looksCode(env, member.sub) : "",
    },
    200,
    headers,
  );
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.STRIPE_SECRET_KEY) {
    return json({ error: "Billing is not configured on this deployment.", active: false }, 503);
  }
  const member = await readMember(request, env);
  if (!member?.sub) {
    return json({ error: "No membership is signed in on this browser.", active: false }, 401);
  }

  const room = await throttle(env, `member:${await clientKey(request, "member")}`, 20, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);

  let body: { action?: unknown; plan?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }

  const action = body.action;
  if (action !== "cancel" && action !== "resume" && action !== "change") {
    return json({ error: "Unknown account action." }, 400);
  }

  const form = new URLSearchParams();

  if (action === "change") {
    if (body.plan !== "monthly" && body.plan !== "yearly") {
      return json({ error: "Pick monthly or yearly." }, 400);
    }
    const target = body.plan === "monthly" ? env.STRIPE_PRICE_MONTHLY : env.STRIPE_PRICE_YEARLY;
    if (!env.STRIPE_PRICE_MONTHLY || !env.STRIPE_PRICE_YEARLY || !target) {
      return json({ error: "Plan changes are not configured on this deployment." }, 503);
    }

    const current = await getSubscription(env, member.sub);
    if (!current.ok || !current.data) {
      return json({ error: current.error || "Could not read the subscription." }, 502);
    }
    const item = current.data.items?.data?.[0];
    if (!item?.id) return json({ error: "Stripe did not return a subscription item to change." }, 502);
    if (item.price?.id === target) {
      return json({ error: `You are already on the ${body.plan} plan.` }, 409);
    }

    form.set("items[0][id]", item.id);
    form.set("items[0][price]", target);
    /* Charge or credit the difference on the next invoice, not the card, right now. */
    form.set("proration_behavior", "create_prorations");
  } else {
    form.set("cancel_at_period_end", action === "cancel" ? "true" : "false");
  }

  const updated = await updateSubscription(env, member.sub, form);
  if (!updated.ok || !updated.data) {
    return json({ error: updated.error || "Stripe refused the change." }, 502);
  }

  const data = fromStripe(env, member, updated.data);
  const headers: Record<string, string> = { "cache-control": "no-store" };
  const cookie = await refresh(env, request, member, data.plan);
  if (cookie) headers["set-cookie"] = cookie;

  return json(
    {
      ...data,
      expiresInDays: data.periodEnd
        ? Math.max(0, Math.ceil((data.periodEnd - Date.now()) / 86_400_000))
        : 0,
    },
    200,
    headers,
  );
};
