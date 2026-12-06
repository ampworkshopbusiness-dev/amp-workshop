/**
 * Shared helpers for the dev endpoints.
 *
 * These exist because the site is a static build on Cloudflare Pages: nothing in
 * the browser can write to the repo, so "save changes" has to land somewhere the
 * next visitor reads. That somewhere is this KV namespace, and the app merges it
 * over the bundled content at startup.
 */
/**
 * The slice of the KV API these endpoints use, declared locally so the functions
 * directory stays out of the app's typecheck (`tsconfig.app.json` includes only
 * `src`) and needs no extra dev dependency.
 */
export interface KV {
  get(key: string, type: "text", cacheTtl?: number): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
  /** Only the customer inbox needs listing; content keys are addressed directly. */
  list(opts: {
    prefix?: string;
    limit?: number;
    cursor?: string;
  }): Promise<{ keys: { name: string; metadata?: unknown }[]; cursor?: string }>;
}

export interface Env {
  AMP_DEV: KV;
  /**
   * Set with `wrangler pages secret put DEV_TOKEN`. Never shipped in the bundle.
   *
   * It has two jobs now: the fallback credential for scripts that talk to the API
   * directly, and the signing key for the short-lived session cookie the editing
   * panel uses. A browser never sees either form of it.
   */
  DEV_TOKEN?: string;
  /** The panel's gate passcode. Required: without it `/api/session` refuses every sign-in. */
  DEV_PASSCODE?: string;
  /** Turnstile secret key - the bot check on the public write path and on sign-in. */
  TURNSTILE_SECRET_KEY?: string;
}

/* ------------------------------------------------------------------ session */

export const SESSION_COOKIE = "ampdev";
/** One working session. A stolen cookie therefore has hours, not years. */
export const SESSION_TTL_S = 60 * 60 * 12;

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(key: string, value: string): Promise<string> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64url(await crypto.subtle.sign("HMAC", material, new TextEncoder().encode(value)));
}

/** `<expiry>.<signature>` - nothing in it is trusted until the signature checks out. */
export async function mintSession(env: Env): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S;
  return `${exp}.${await hmac(env.DEV_TOKEN ?? "", String(exp))}`;
}

export async function validSession(req: Request, env: Env): Promise<boolean> {
  if (!env.DEV_TOKEN) return false;
  const header = req.headers.get("cookie") ?? "";
  const hit = header
    .split(/;\s*/)
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  if (!hit) return false;
  const [exp, sig] = hit.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < Date.now()) return false;
  const expect = await hmac(env.DEV_TOKEN, exp);
  return timingSafeEqual(expect, sig);
}

export function sessionCookie(value: string): string {
  return `${SESSION_COOKIE}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_S}`;
}

export const clearSessionCookie = `${SESSION_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/**
 * Every write path checks this.
 *
 * The panel's gate passcode is not the credential - a password compiled into a
 * public bundle is readable by anyone who opens devtools, so it only decides which
 * screen you see. What protects the site is either a session cookie signed by
 * DEV_TOKEN (httpOnly, so scripts on the page cannot read it, and expiring) or, for
 * non-browser callers, the token in a header. Neither ever ships in the bundle.
 */
export function authorized(req: Request, env: Env): boolean {
  const secret = env.DEV_TOKEN;
  if (!secret) return false;
  return timingSafeEqual(secret, req.headers.get("x-dev-token") ?? "");
}

export async function allowed(req: Request, env: Env): Promise<boolean> {
  if (authorized(req, env)) return true;
  return validSession(req, env);
}

/* ----------------------------------------------------------------- bot check */

const TURNSTILE_API = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Whether the widget is wired up on the server. The client asks so it can say so honestly. */
export const captchaConfigured = (env: Env): boolean => Boolean(env.TURNSTILE_SECRET_KEY);

/**
 * A missing or bad token fails closed once the secret is set. Before the secret
 * exists, the caller decides whether to allow - the endpoints say which they did.
 */
export async function captchaOk(req: Request, env: Env, token: unknown): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (!secret) return false;
  if (typeof token !== "string" || token.length < 8) return false;
  try {
    const body = new URLSearchParams({ secret, response: token });
    const ip = clientIp(req);
    if (ip) body.set("remoteip", ip);
    const res = await fetch(TURNSTILE_API, { method: "POST", body });
    const out = (await res.json()) as { success?: boolean };
    return out.success === true;
  } catch {
    return false;
  }
}

export function clientIp(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    new URL(req.url).hostname
  );
}

/**
 * Best-effort throttling, keyed by IP.
 *
 * KV is eventually consistent by design, so a burst can slip a couple of extra
 * attempts through. That is the honest limit of what a static-hosting backend can
 * promise: it stops scripted guessing, not a determined distributed attacker -
 * which is what the bot check is for.
 */
export async function throttle(
  env: Env,
  bucket: string,
  limit: number,
  windowS: number,
): Promise<{ allowed: boolean; retryAfter: number }> {
  const key = `rl:${bucket}`;
  const now = Math.floor(Date.now() / 1000);
  const raw = await env.AMP_DEV.get(key, "text");
  let hit = { n: 0, until: now + windowS };
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as { n?: number; until?: number };
      if (typeof parsed.n === "number" && typeof parsed.until === "number" && parsed.until > now) {
        hit = { n: parsed.n, until: parsed.until };
      }
    } catch {
      /* A corrupt counter resets rather than locking anyone out. */
    }
  }
  if (hit.n >= limit) return { allowed: false, retryAfter: Math.max(1, hit.until - now) };
  await env.AMP_DEV.put(key, JSON.stringify({ n: hit.n + 1, until: hit.until }), {
    expirationTtl: Math.max(60, hit.until - now),
  });
  return { allowed: true, retryAfter: 0 };
}

export const LIVE_KEY = "content:live";
export const REVS_KEY = "content:revisions";
export const TASKS_KEY = "dev:tasks";
/** Reader suggestions about the site, collected by the public form on the home page. */
export const SUGGEST_KEY = "dev:suggestions";
/**
 * Customer records: one key per reader who saved a bike or sent a message.
 *
 * The record key doubles as the sign-in credential, so codes are generated here and
 * never chosen by the visitor - a self-chosen code would let anyone read or replace
 * somebody else's bike by guessing a word.
 */
export const CUST_PREFIX = "cust:";
/** A repair enquiry goes stale. Two seasons of riding is long enough to keep it. */
export const CUST_TTL_S = 60 * 60 * 24 * 90;
export const MEDIA_PREFIX = "media:";
export const MAX_REVISIONS = 30;

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

export const denied = () =>
  json({ error: "Not authorized. Sign in on the panel again - the session has expired." }, 401);

export const noToken = () =>
  json({ error: "DEV_TOKEN is not configured on this Pages project, so nothing can be written." }, 503);

export const captchaDenied = () =>
  json({ error: "The bot check didn't pass. Solve it and try again." }, 401);

export const gated = (retryAfterS = 900) =>
  json({ error: "Too many attempts from this address. Wait before trying again." }, 429, {
    "retry-after": String(retryAfterS),
  });

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new Error("Body must be JSON.");
  }
}

/** Only primitives, because a patch that could inject an object could inject anything. */
export function sanitizePatches(input: unknown): Record<string, string | number | boolean> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return {};
  const out: Record<string, string | number | boolean> = {};
  for (const [rawPath, value] of Object.entries(input)) {
    const path = rawPath.slice(0, 240);
    if (!/^[\w.[\]-]+$/.test(path)) continue;
    if (typeof value === "string") out[path] = value.slice(0, 20000);
    else if (typeof value === "number" || typeof value === "boolean") out[path] = value;
  }
  return out;
}

/**
 * Public text, capped and stripped of the control characters that would otherwise be
 * pasted straight into the dev inbox from a phone message.
 */
export function clipText(v: unknown, max: number): string {
  return String(v ?? "")
    .slice(0, max)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
}

/**
 * Codes a person can read aloud or type on a phone without ambiguity: no 0/O, no 1/I/L,
 * and mixed case folded on the way in, so "R7KQM2" and "r7kqm2" are the same customer.
 */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_RE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

export function normalizeCode(input: unknown): string {
  return String(input ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
}

export function newCode(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}
