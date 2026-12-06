import { STATE_COOKIE } from "../google";
import { googleConfigured, memberCookie, mintMember, type Env } from "../../../lib";
import { exchangeCode, stateOk, verifyIdToken } from "../../../google";
import { subscriptionByEmail, subscriptionPlan } from "../../../stripe";

/**
 * "Sign in with Google", step two: Google sends the browser back with a one-use code.
 *
 * Nothing in the query string is trusted. The code is exchanged server-to-server, the
 * id_token's RSA signature is checked against Google's published keys, and only a
 * verified email survives. That email is then looked up in Stripe: a live
 * subscription mints the same member cookie checkout would have minted, so every
 * downstream page - the gate, the account, the log - behaves identically whether the
 * member arrived from a payment on this device or a sign-in on a new one.
 *
 * A Google account with no live subscription is told so and sent to the plans page.
 * Nothing is stored about the visit: no profile, no picture, no last-seen.
 */
const backTo = (origin: string, outcome: string) =>
  new Response(null, {
    status: 302,
    headers: {
      location: `${origin}/account?google=${outcome}`,
      "cache-control": "no-store",
      "set-cookie": `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0`,
    },
  });

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!googleConfigured(env) || !env.MEMBER_TOKEN) return backTo(url.origin, "unconfigured");

  const code = url.searchParams.get("code") ?? "";
  const stateCookie = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${STATE_COOKIE}=`))
    ?.slice(STATE_COOKIE.length + 1);
  const state = url.searchParams.get("state") ?? "";

  /* Both halves must agree: the cookie we set on the way out, the state Google brought back. */
  if (!code || !stateCookie || decodeURIComponent(stateCookie) !== state || !(await stateOk(env, state))) {
    return backTo(url.origin, "state");
  }

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const exchanged = await exchangeCode(env, code, redirectUri);
  if (!exchanged.ok) return backTo(url.origin, "refused");

  const identity = await verifyIdToken(env, exchanged.idToken);
  if (!identity) return backTo(url.origin, "refused");

  const found = await subscriptionByEmail(env, identity.email);
  if (!found.ok) return backTo(url.origin, "nomember");

  const plan = subscriptionPlan(env, found.sub);
  const value = await mintMember(env, { email: identity.email, plan, sub: found.sub.id });
  if (!value) return backTo(url.origin, "unconfigured");

  return new Response(null, {
    status: 302,
    headers: {
      location: `/account?google=signedin`,
      "cache-control": "no-store",
      "set-cookie": memberCookie(value, url.protocol === "https:"),
    },
  });
};
