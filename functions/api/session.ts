/**
 * Panel sign-in: the passcode screen in `src/pages/Dev.tsx` posts here and gets a
 * short-lived, httpOnly session cookie back.
 *
 * This is what replaces the deploy token in the browser. A token typed on a phone
 * lives in `localStorage` forever and is readable by any script on the page, so it
 * was the one credential worth removing from client reach. The passcode itself stays
 * in the bundle - it was always visible there - which is why a guess has to clear a
 * bot check and a per-address throttle before it gets anything at all.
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
  sessionCookie,
  throttle,
} from "../lib";

/** The built-in gate. Set `DEV_PASSCODE` to make the screen mean something. */
const FALLBACK_PASSCODE = "3333";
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

  const want = env.DEV_PASSCODE || FALLBACK_PASSCODE;
  if (String(body.passcode ?? "").trim() !== want) {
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
