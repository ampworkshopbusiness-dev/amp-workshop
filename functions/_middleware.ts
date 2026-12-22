/**
 * Edge gate for the owner's editing panel at `/dev`.
 *
 * Cloudflare Pages serves `/dev/index.html` to anyone who asks for it. The admin API
 * routes already refuse anonymous writes with a session check, but the panel page itself
 * should not be handed to strangers at all: it carries the editor shell and the owner's
 * working copy. This middleware runs before the static asset for every request whose
 * path starts with `/dev` and asks for HTTP Basic credentials, which is the same kind of
 * edge gate as Cloudflare Access or a WAF rule, held in the repo instead of the dashboard:
 *
 *   - no `DEV_PASSCODE` and no `DEV_TOKEN` configured -> 404, so there is nothing to probe;
 *   - no credentials -> 401 with a Basic challenge and no page content;
 *   - wrong password -> 401, counted per address (10 tries per 15 minutes, then 429);
 *   - right password (password field = `DEV_PASSCODE`, or `DEV_TOKEN` if no passcode is
 *     set; any username) -> the panel page loads and its own passcode + Turnstile sign-in
 *     still runs on `/api/session` as before.
 *
 * Every other path passes straight through untouched.
 */
import { clientIp, throttle, timingSafeEqual, type Env } from "./lib";

const REALM = 'Basic realm="Amp Workshop panel", charset="UTF-8"';
const ATTEMPTS = 10;
const WINDOW_S = 15 * 60;

const unauthorized = () =>
  new Response("Not authorized.", {
    status: 401,
    headers: { "www-authenticate": REALM, "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
  });

const notFound = () =>
  new Response("Not found.", {
    status: 404,
    headers: { "cache-control": "no-store", "content-type": "text/plain; charset=utf-8" },
  });

/** The password half of a Basic header, or null when there is no usable Basic header. */
function basicPassword(req: Request): string | null {
  const raw = req.headers.get("authorization") ?? "";
  const m = raw.match(/^Basic\s+(.+)$/i);
  if (!m) return null;
  try {
    const decoded = atob(m[1].trim());
    const i = decoded.indexOf(":");
    return i >= 0 ? decoded.slice(i + 1) : "";
  } catch {
    return null;
  }
}

const panelPath = (pathname: string) => pathname === "/dev" || pathname.startsWith("/dev/");

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  let pathname = "";
  try {
    pathname = new URL(request.url).pathname;
  } catch {
    return next();
  }
  if (!panelPath(pathname)) return next();

  const secret = env.DEV_PASSCODE || env.DEV_TOKEN || "";
  if (!secret) return notFound();

  const password = basicPassword(request);
  if (password !== null && timingSafeEqual(password, secret)) return next();

  if (password === null) return unauthorized();

  /* A wrong password burns an attempt so the Basic prompt cannot be used to guess fast. */
  const room = await throttle(env, `dev-gate:${clientIp(request)}`, ATTEMPTS, WINDOW_S);
  if (!room.allowed) {
    return new Response("Not authorized.", {
      status: 429,
      headers: {
        "cache-control": "no-store",
        "content-type": "text/plain; charset=utf-8",
        "retry-after": String(room.retryAfter),
      },
    });
  }
  return unauthorized();
};
