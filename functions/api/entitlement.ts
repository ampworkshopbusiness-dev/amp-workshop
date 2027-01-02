import {
  CHECKOUT_COOKIE,
  CLEAR_GUSER_COOKIE,
  CLEAR_MEMBER_COOKIE,
  MEMBER_SESSION_RE,
  MEMBER_TTL_S,
  cookieValue,
  isOwner,
  json,
  memberCookie,
  membershipConfigured,
  mintMember,
  readGUser,
  readMember,
  revokeMemberCookie,
  type Env,
  validSession,
} from "../lib";
import { giftedUntil } from "../gifts";
import { getSubscription, subscriptionPlan } from "../stripe";

/**
 * The browser half of membership.
 *
 * `GET ?session_id=cs_…` is the return trip from Stripe Checkout: the session is read
 * back from Stripe with the secret key, and only a `complete` session mints the cookie.
 * A typed-in success URL therefore proves nothing and gets nothing.
 *
 * `GET` with no session id reports the cookie's state, which is what the guide gate and
 * the passes page ask on load. `DELETE` clears it.
 *
 * What this is not: access control. The premium guide text still ships in the bundle,
 * so this decides what the page *shows*, not what the browser can obtain. Moving the
 * paid payload behind an authenticated endpoint is the follow-up that makes the gate
 * real; until then the membership buys the teardown work, the support and the
 * discount, and the code says so rather than pretending otherwise.
 */
interface StripeSession {
  id?: string;
  status?: string;
  payment_status?: string;
  subscription?: string | { id?: string } | null;
  customer_details?: { email?: string } | null;
  customer_email?: string | null;
  metadata?: { plan?: string } | null;
}

const notConfigured = () =>
  json(
    {
      error:
        "Membership is not wired up yet. MEMBER_TOKEN and the Stripe secrets have to be set on this deployment.",
      active: false,
    },
    503,
    { "cache-control": "no-store" },
  );

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const sessionId = url.searchParams.get("session_id");

  if (sessionId) {
    if (!MEMBER_SESSION_RE.test(sessionId)) {
      return json({ error: "That is not a Stripe checkout session id.", active: false }, 400);
    }
    if (!env.STRIPE_SECRET_KEY) return notConfigured();
    if (!membershipConfigured(env)) return notConfigured();

    /*
     * The session id in the success URL is a bearer value. `/api/checkout` stamps the
     * browser that opened the session with an httpOnly cookie carrying the same id, so a
     * forwarded or photographed link is refused here unless it arrives on that browser.
     */
    if (cookieValue(request, CHECKOUT_COOKIE) !== sessionId) {
      return json(
        {
          error: "That checkout did not start on this browser. Sign in with Google to pick the membership up.",
          active: false,
        },
        403,
        { "cache-control": "no-store" },
      );
    }

    let res: Response;
    try {
      res = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sessionId}`, {
        headers: {
          authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
          accept: "application/json",
        },
      });
    } catch {
      return json({ error: "Could not reach Stripe to confirm that checkout.", active: false }, 502);
    }
    if (!res.ok) {
      return json({ error: "Stripe could not find that checkout.", active: false }, 404);
    }

    const session = (await res.json()) as StripeSession;
    const paid = session.status === "complete" && session.payment_status !== "unpaid";
    if (!paid) {
      return json(
        { active: false, status: session.status ?? "incomplete" },
        200,
        { "cache-control": "no-store" },
      );
    }

    const email = session.customer_details?.email ?? session.customer_email ?? "";
    const plan = session.metadata?.plan === "yearly" ? "yearly" : "monthly";
    const sub =
      typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id ?? "";

    const value = await mintMember(env, { email, plan, sub });
    if (!value) return notConfigured();

    const expiresAt = Date.now() + 1000 * MEMBER_TTL_S;
    return json(
      { active: true, email, plan, expiresAt },
      200,
      { "cache-control": "no-store", "set-cookie": memberCookie(value, url.protocol === "https:") },
    );
  }

  const guser = await readGUser(request, env);
  if (isOwner(env, guser?.email) || (await validSession(request, env))) {
    return json(
      { active: true, status: "owner", email: guser?.email, plan: "yearly", expiresAt: (guser?.exp ?? 0) * 1000 },
      200,
      { "cache-control": "no-store" },
    );
  }

  const gift = await giftedUntil(env, guser?.email);
  const gifted = () =>
    json({ active: true, status: "gift", email: guser?.email, plan: "gift", expiresAt: gift.end }, 200, { "cache-control": "no-store" });
  const member = await readMember(request, env);
  if (!member) {
    if (gift.end) return gifted();
    return json({ active: false }, 200, { "cache-control": "no-store" });
  }

  let active = true;
  let status = "unverified";
  let plan = member.plan;

  /*
   * A cookie proves a checkout completed once; it does not prove the subscription is
   * still alive. Asking Stripe on each gate load is one request per browser per cached
   * minute, and it is what makes a cancellation stop unlocking guides. If Stripe is
   * unreachable the cookie's word stands: a paying member should not lose access to a
   * page over an API outage.
   */
  if (member.sub) {
    const live = await getSubscription(env, member.sub);
    if (live.ok && live.data) {
      status = String(live.data.status ?? "unknown");
      active = ["active", "trialing", "past_due"].includes(status);
      plan = subscriptionPlan(env, live.data);
    }
  }

  if (!active && gift.end) return gifted();

  const headers: Record<string, string> = { "cache-control": "no-store" };
  if (active && membershipConfigured(env)) {
    const value = await mintMember(env, { email: member.email, plan, sub: member.sub });
    if (value) headers["set-cookie"] = memberCookie(value, url.protocol === "https:");
  }

  return json(
    {
      active,
      status,
      email: member.email,
      plan,
      expiresAt: member.exp * 1000,
    },
    200,
    headers,
  );
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  /* Kill the cookie server-side as well: clearing it here would not stop a copied one. */
  await revokeMemberCookie(request, env);
  /* Two identities can live on this browser - the member and the Google sign-in - and
     "sign out" has to mean both, or the page would still greet them by name. Built as
     a raw Response because two Set-Cookie lines need `append`, not a plain object. */
  const headers = new Headers({ "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  headers.append("set-cookie", CLEAR_MEMBER_COOKIE);
  headers.append("set-cookie", CLEAR_GUSER_COOKIE);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
};
