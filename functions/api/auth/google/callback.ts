import { tellOwner } from "../../../alert";
import { BACK_COOKIE, STATE_COOKIE } from "../google";
import {
  PAY_TTL_S,
  googleConfigured,
  guserCookie,
  isOwner,
  mailConfigured,
  memberCookie,
  mintGUser,
  mintMember,
  type Env,
} from "../../../lib";
import { exchangeCode, stateOk, verifyIdToken } from "../../../google";
import { subscriptionByEmail, subscriptionPlan } from "../../../stripe";
import { sendMail, welcomeEmail, type ShopEmail } from "../../../mail";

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

export const onRequestGet: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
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

  /* A sign-in started from the race or the coin shop goes back to it. The addresses are fixed
     here; the cookie only picks between them, so it can never send anyone somewhere else. */
  const from = (request.headers.get("cookie") ?? "").split(/;\s*/);
  const back = from.includes(`${BACK_COOKIE}=course`) ? "/labs/?lab=build&ride=course" : from.includes(`${BACK_COOKIE}=build`) ? "/labs/?lab=build" : from.includes(`${BACK_COOKIE}=friends`) ? "/friends" : from.includes(`${BACK_COOKIE}=inventory`) ? "/inventory" : "";
  const landing = (result: string) => `${url.origin}${back || `/account?google=${result}`}`;

  const found = await subscriptionByEmail(env, identity.email);

  /*
   * The welcome goes out the moment someone signs up, not just when they pay - an
   * account with nothing running still deserves the hello, worded for what they
   * actually have. One key per email, shared with the purchase path, so a member who
   * signed up first is not welcomed twice when the payment lands.
   */
  const welcomeKey = `pay:welcomed:email:${identity.email}`;
  const joinedKey = `pay:joined:email:${identity.email}`;
  const [welcomed, joined] = await Promise.all([welcomeKey, joinedKey].map((k) => env.AMP_DEV.get(k, "text")));
  /* Someone welcomed before this list existed is not new. */
  if (!welcomed && !joined && !isOwner(env, identity.email)) {
    await env.AMP_DEV.put(joinedKey, "1", { expirationTtl: PAY_TTL_S });
    tellOwner(ctx, "signup", "New account", [["Name", identity.name], ["Email", identity.email], ["Member", found.ok ? "Yes" : "Not yet"]]);
  }
  if (mailConfigured(env) && !welcomed) {
    await env.AMP_DEV.put(welcomeKey, "1", { expirationTtl: PAY_TTL_S });
    const welcome = welcomeEmail(url.origin, found.ok);
    const mail: ShopEmail = { to: identity.email, subject: "Welcome to the bench", text: welcome.text, html: welcome.html };
    if (!(await sendMail(env, mail))) await sendMail(env, mail);
  }

  if (!found.ok) {
    return redirect(landing("nomember"), who ? [clearState, who] : [clearState]);
  }

  const plan = subscriptionPlan(env, found.sub);
  const member = await mintMember(env, { email: identity.email, plan, sub: found.sub.id });
  if (!member) {
    return redirect(`${url.origin}/account?google=unconfigured`, who ? [clearState, who] : [clearState]);
  }

  const cookies = [clearState, memberCookie(member, secure)];
  if (who) cookies.push(who);
  return redirect(landing("signedin"), cookies);
};
