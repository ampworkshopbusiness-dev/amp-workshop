/**
 * Panel sign-in: the passcode screen in `src/pages/Dev.tsx` posts here and gets a
 * short-lived, httpOnly session cookie back.
 *
 * This is what replaces the deploy token in the browser. A token typed on a phone
 * lives in `localStorage` forever and is readable by any script on the page, so it
 * was the one credential worth removing from client reach. The passcode is a secret now:
 * with `DEV_PASSCODE` unset this endpoint refuses every sign-in, so a deployment that
 * never set one has an editing screen that cannot be opened rather than a shared default
 * that a stranger can guess. What makes the answer stick is the bot check and the
 * per-address throttle in front of it.
 */
import type { Env } from "../lib";
import {
  SESSION_TTL_S,
  allowed,
  captchaConfigured,
  captchaDenied,
  captchaOk,
  clearSessionCookie,
  clientIp,
  json,
  mintSession,
  noToken,
  readJson,
  revokeDevSession,
  sessionCookie,
  throttle,
  timingSafeEqual,
} from "../lib";

/** There is no built-in passcode. `DEV_PASSCODE` unset means the panel cannot be entered. */
const ATTEMPTS = 8;
const WINDOW_S = 15 * 60;

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const signedIn = env.DEV_TOKEN ? await allowed(request, env) : false;
  return json(
    {
      signedIn,
      captcha: captchaConfigured(env) ? "required" : "not-configured",
      expiresAt: signedIn ? Date.now() + SESSION_TTL_S * 1000 : null,
    },
    200,
    { "cache-control": "no-store" },
  );
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();

  let body: { action?: unknown; passcode?: unknown; turnstile?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Body must be JSON." }, 400);
  }

  const headers = { "cache-control": "no-store" };

  if (body.action === "logout") {
    /* Kill the token server-side too, or a copied cookie outlives the logout. */
    await revokeDevSession(request, env);
    return json({ ok: true }, 200, { ...headers, "set-cookie": clearSessionCookie });
  }

  const ip = clientIp(request);
  const room = await throttle(env, `session:${ip}`, ATTEMPTS, WINDOW_S);
  if (!room.allowed) {
    return json(
      { error: `Too many attempts from here. Try again in about ${Math.ceil(room.retryAfter / 60)} minutes.` },
      429,
      { ...headers, "retry-after": String(room.retryAfter) },
    );
  }

  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }

  /*
   * Checked after the throttle on purpose: an unconfigured deployment still burns an
   * attempt slot per guess, so a script probing a site with no passcode set cannot
   * hammer this endpoint for free.
   */
  if (!env.DEV_PASSCODE) {
    return json(
      { error: "Panel sign-in is not configured on this deployment. Set the DEV_PASSCODE secret in Cloudflare." },
      503,
      headers,
    );
  }

  const want = env.DEV_PASSCODE;
  if (!timingSafeEqual(String(body.passcode ?? "").trim(), want)) {
    return json({ error: "That passcode doesn't match." }, 401, headers);
  }

  const token = await mintSession(env);
  return json(
    {
      ok: true,
      expiresAt: Date.now() + SESSION_TTL_S * 1000,
      captcha: captchaConfigured(env) ? "required" : "not-configured",
    },
    200,
    { ...headers, "set-cookie": sessionCookie(token) },
  );
};
