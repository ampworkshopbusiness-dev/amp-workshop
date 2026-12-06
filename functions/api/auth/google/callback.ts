import { STATE_COOKIE } from "../google";
import {
  googleConfigured,
  guserCookie,
  memberCookie,
  mintGUser,
  mintMember,
  type Env,
} from "../../../lib";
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
 * The verified identity is remembered either way, in its own display-only cookie: a
 * visitor who signs in with no running subscription should still be greeted by name
 * and offered the plans, not asked to sign in again as though nothing happened. That
 * cookie grants nothing - it is the who, not the what.
 */
const redirect = (location: string, cookies: string[]) => {
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const c of cookies) headers.append("set-cookie", c);
  return new Response(null, { status: 302, headers });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  if (!googleConfigured(env) || !env.MEMBER_TOKEN) {
    return redirect(`${url.origin}/account?google=unconfigured`, [
      `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0`,
    ]);
  }

  const code = url.searchParams.get("code") ?? "";
  const stateCookie = request.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith(`${STATE_COOKIE}=`))
    ?.slice(STATE_COOKIE.length + 1);
  const state = url.searchParams.get("state") ?? "";

  /* Both halves must agree: the cookie we set on the way out, the state Google brought back. */
  if (!code || !stateCookie || decodeURIComponent(stateCookie) !== state || !(await stateOk(env, state))) {
    return redirect(`${url.origin}/account?google=state`, [
      `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0`,
    ]);
  }

  const redirectUri = `${url.origin}/api/auth/google/callback`;
  const exchanged = await exchangeCode(env, code, redirectUri);
  if (!exchanged.ok) {
    return redirect(`${url.origin}/account?google=refused`, [
      `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0`,
    ]);
  }

  const identity = await verifyIdToken(env, exchanged.idToken);
  const clearState = `${STATE_COOKIE}=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0`;
  if (!identity) {
    return redirect(`${url.origin}/account?google=refused`, [clearState]);
  }

  const secure = url.protocol === "https:";
  const remembered = await mintGUser(env, { email: identity.email, name: identity.name });
  const who = remembered ? guserCookie(remembered, secure) : "";

  const found = await subscriptionByEmail(env, identity.email);
  if (!found.ok) {
    return redirect(`${url.origin}/account?google=nomember`, who ? [clearState, who] : [clearState]);
  }

  const plan = subscriptionPlan(env, found.sub);
  const member = await mintMember(env, { email: identity.email, plan, sub: found.sub.id });
  if (!member) {
    return redirect(`${url.origin}/account?google=unconfigured`, who ? [clearState, who] : [clearState]);
  }

  const cookies = [clearState, memberCookie(member, secure)];
  if (who) cookies.push(who);
  return redirect(`${url.origin}/account?google=signedin`, cookies);
};
