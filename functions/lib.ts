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
  put(key: string, value: string, options?: { expirationTtl?: number; metadata?: unknown }): Promise<void>;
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
  /** Live rooms for racing friends, held by the Worker in rooms/. Missing means rooms answer 503. */
  ROOMS?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(input: Request | string, init?: { method: string; body: string }): Promise<Response> };
  };
  /** The live view, held by the same Worker. Missing means nobody is counted. */
  LIVE?: {
    idFromName(name: string): unknown;
    get(id: unknown): { fetch(input: Request | string, init?: { method: string; body: string }): Promise<Response> };
  };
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

  /* ------------------------------------------------------------- membership */

  /**
   * Stripe secret key (`sk_live_…` or `sk_test_…`). Server only. Unset means
   * `/api/checkout` answers 503 and the passes page says checkout is not open, rather
   * than sending anyone to a dead button.
   */
  STRIPE_SECRET_KEY?: string;
  /** The signing secret Stripe shows for the webhook endpoint (`whsec_…`). */
  STRIPE_WEBHOOK_SECRET?: string;
  /** Price IDs created in the Stripe dashboard. The amounts must match the page copy. */
  STRIPE_PRICE_MONTHLY?: string;
  STRIPE_PRICE_YEARLY?: string;
  /**
   * Signs the member cookie `/api/entitlement` hands back after a completed checkout.
   * Separate from `DEV_TOKEN` on purpose: a customer credential must never share a key
   * with the owner credential, and rotating one must not sign the other out.
   */
  MEMBER_TOKEN?: string;
  /**
   * Google OAuth client for "sign in with Google" - the way a member reaches their
   * benefits from a new computer. Both halves are server-side; the browser only ever
   * sees the consent screen and the redirect. Unset means `/api/auth/google` says so
   * instead of drawing a dead button.
   */
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  /**
   * The Gmail relay: an Apps Script web app deployed from the shop's own Google
   * account, which sends mail from the owner's address. Unset means the webhook
   * records the purchase as always but no confirmation or welcome email is sent.
   */
  GMAIL_RELAY_URL?: string;
  GMAIL_RELAY_TOKEN?: string;
  /**
   * Google addresses, separated by commas, that get a full membership and unlimited coins
   * without paying: the shop's own account. Set it as a secret. The address is not written
   * down anywhere in this repository, because the repository is public.
   */
  OWNER_EMAILS?: string;
}

/**
 * Only ever ask this about an address Google has verified (`readGUser`). The address on a
 * member cookie was typed into a checkout form, so anyone could have put this one there.
 */
export function isOwner(env: Env, verifiedEmail: string | undefined): boolean {
  const who = verifiedEmail?.trim().toLowerCase();
  return Boolean(who) && (env.OWNER_EMAILS ?? "").toLowerCase().split(/[\s,]+/).includes(who as string);
}

/** Whether Google sign-in can run on this deployment. */
export function googleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);
}

/** Whether the shop's own emails can be sent from this deployment. */
export function mailConfigured(env: Env): boolean {
  return Boolean(env.GMAIL_RELAY_URL && env.GMAIL_RELAY_TOKEN);
}

/* ------------------------------------------------------------------ session */

export const SESSION_COOKIE = "ampdev";
/** One working session. A stolen cookie therefore has hours, not years. */
export const SESSION_TTL_S = 60 * 60 * 12;
/**
 * Logout writes the token's own string here before clearing the cookie. Sessions are
 * stateless HMAC values, so clearing the cookie in one browser proves nothing to a
 * stolen copy held elsewhere - without this list, logout only hides the credential.
 * Each entry expires with the session it kills, so the list never grows past the
 * sessions that are still alive.
 */
export const SESSION_DENY_PREFIX = "sess:deny:";
export const MEMBER_DENY_PREFIX = "member:deny:";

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
export { hmac };

/** `<expiry>.<signature>` - nothing in it is trusted until the signature checks out. */
export async function mintSession(env: Env): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_S;
  return `${exp}.${await hmac(env.DEV_TOKEN ?? "", String(exp))}`;
}

export async function validSession(req: Request, env: Env): Promise<boolean> {
  if (!env.DEV_TOKEN) return false;
  const hit = cookieValue(req, SESSION_COOKIE);
  if (!hit) return false;
  const [exp, sig] = hit.split(".");
  if (!exp || !sig || !/^\d+$/.test(exp)) return false;
  if (Number(exp) * 1000 < Date.now()) return false;
  const expect = await hmac(env.DEV_TOKEN, exp);
  if (!timingSafeEqual(expect, sig)) return false;
  return !(await revoked(env, SESSION_DENY_PREFIX + hit));
}

/**
 * Whether a logout has already killed this token. A KV outage must not lock the owner
 * out of their own panel, so a read error counts as "not revoked" - the exposure window
 * is the outage, not the life of the session.
 */
async function revoked(env: Env, key: string): Promise<boolean> {
  try {
    return Boolean(await env.AMP_DEV.get(key, "text"));
  } catch {
    return false;
  }
}

/** Logs a session out server-side: the token stops working everywhere, not just here. */
export async function revokeDevSession(req: Request, env: Env): Promise<void> {
  const token = cookieValue(req, SESSION_COOKIE);
  if (!token) return;
  const exp = Number(token.split(".")[0]);
  if (!Number.isFinite(exp) || exp <= 0) return;
  await deny(env, SESSION_DENY_PREFIX + token, exp);
}

export async function revokeMemberCookie(req: Request, env: Env): Promise<void> {
  const token = cookieValue(req, MEMBER_COOKIE);
  if (!token) return;
  const dot = token.lastIndexOf(".");
  if (dot < 1) return;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(b64urlDecode(token.slice(0, dot)))) as Member;
    if (typeof parsed.exp === "number" && parsed.exp > 0) await deny(env, MEMBER_DENY_PREFIX + token, parsed.exp);
  } catch {
    /* An unparseable cookie has nothing worth revoking; it expires on its own. */
  }
}

async function deny(env: Env, key: string, expSeconds: number): Promise<void> {
  const left = expSeconds - Math.floor(Date.now() / 1000);
  if (left <= 0) return;
  try {
    await env.AMP_DEV.put(key, "1", { expirationTtl: left });
  } catch {
    /* A failed revocation degrades to today's behaviour: the cookie dies at expiry. */
  }
}

export function sessionCookie(value: string): string {
  return `${SESSION_COOKIE}=${value}; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_TTL_S}`;
}

export const clearSessionCookie = `${SESSION_COOKIE}=; Path=/api; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

export function timingSafeEqual(a: string, b: string): boolean {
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
 * Reviews left by customers, held for approval.
 *
 * Nothing here is ever rendered on the site. The published quotes live in the
 * copy file, chosen by the owner; this queue is only where submissions wait.
 */
export const REVIEW_KEY = "dev:reviews";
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
/** Stamp cards outlive customer records: a card is a business loyalty record, not a bike note. */
export const LOYAL_PREFIX = "loyal:";
export const LOYAL_SUB_PREFIX = "loyal:s:";
export const LOYAL_EMAIL_PREFIX = "loyal:e:";
export const LOYAL_OP_PREFIX = "loyal:op:";
export const LOYAL_TTL_S = 60 * 60 * 24 * 3650;
export const MEDIA_PREFIX = "media:";
export const MAX_REVISIONS = 30;

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...headers },
  });
}

/**
 * The one answer every unauthenticated admin call gets: generic, and identical whether the
 * caller sent no cookie, a dead cookie, or no token on a deployment that never configured
 * one. Naming the reason or the missing secret tells a stranger about the panel's inside
 * workings and is no help to the owner, who already knows which secret is set.
 */
export const denied = () => json({ error: "Not authorized." }, 401);

/** An unconfigured deployment still answers the same generic 401, never a config hint. */
export const noToken = () => json({ error: "Not authorized." }, 401);

export const captchaDenied = () =>
  json({ error: "The bot check didn't pass. Tick the box and try again." }, 401);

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

/* ---------------------------------------------------------------- membership */

/**
 * Two credentials live on this site and they are deliberately unrelated.
 *
 * `ampdev` is the owner's: 12 hours, Path=/api, signed with DEV_TOKEN, and it can
 * publish content. `ampmember` is a customer's: 90 days, Path=/api, signed with
 * MEMBER_TOKEN, and all it proves is which Stripe session paid. Rotating one never
 * signs the other out, and a leaked customer cookie can never reach a dev endpoint.
 */
export const MEMBER_COOKIE = "ampmember";
/**
 * Set by `/api/checkout` on the browser that opened a Stripe session, and required by
 * `/api/entitlement` before it will mint a member cookie from a `session_id`. The id in
 * the success URL is a bearer value; pairing it with this cookie means a leaked link is
 * useless without the browser that started the purchase.
 */
export const CHECKOUT_COOKIE = "ampco";
export const CHECKOUT_COOKIE_TTL_S = 60 * 60 * 48;
/**
 * 90 days, refreshed on every account visit and every guide that asks for entitlement.
 * Long enough that a member does not hit a paywall while paying, short enough that a
 * forgotten browser is not a permanent credential.
 */
export const MEMBER_TTL_S = 60 * 60 * 24 * 90;
/** Stripe Checkout session ids are `cs_` plus an opaque suffix. */
export const MEMBER_SESSION_RE = /^cs_[A-Za-z0-9_]{10,200}$/;

export const CHECKOUT_PREFIX = "pay:co:";
export const SUB_PREFIX = "pay:sub:";
/** `coins:<account>:buy:<session>` and `coins:<account>:skin:<id>`, one key per event. */
export const COINS_PREFIX = "coins:";
export const PAY_EVENT_PREFIX = "pay:evt:";
export const LEAD_PREFIX = "lead:";
/** A rider's photo, kept beside its enquiry and for as long. Only the signed-in owner can open one. */
export const LEAD_PHOTO_PREFIX = "leadpic:";
/** What riders did, newest key first, for the owner's "What's new" list. */
export const EVENT_PREFIX = "event:";
export const STATS_PREFIX = "stat:";
export const LEAD_TTL_S = 60 * 60 * 24 * 180;
/** A payment record outlives the subscription it describes, so a refund is traceable. */
export const PAY_TTL_S = 60 * 60 * 24 * 400;

export interface Member {
  email: string;
  plan: string;
  sub: string;
  /** Unix seconds. */
  exp: number;
}

/** Whether the owner has wired the Stripe secrets this deployment needs. */
export function checkoutConfigured(env: Env): boolean {
  return Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_PRICE_MONTHLY && env.STRIPE_PRICE_YEARLY);
}

export function membershipConfigured(env: Env): boolean {
  return Boolean(env.MEMBER_TOKEN);
}

function b64urlDecode(value: string): Uint8Array {
  const s = value.replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(s + "=".repeat((4 - (s.length % 4)) % 4));
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

/** Hex HMAC-SHA256, which is the encoding Stripe's webhook signatures use. */
export async function hmacHex(key: string, value: string): Promise<string> {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", material, new TextEncoder().encode(value)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function mintMember(env: Env, member: Omit<Member, "exp">): Promise<string | null> {
  if (!env.MEMBER_TOKEN) return null;
  const payload: Member = { ...member, exp: Math.floor(Date.now() / 1000) + MEMBER_TTL_S };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await hmac("member:" + env.MEMBER_TOKEN, body)}`;
}

/*
 * The Google-signed-in identity, kept apart from membership on purpose. This cookie
 * grants nothing: it is the display name for a browser that proved an email to Google
 * but does not (yet, or anymore) have a running subscription. Without it the account
 * page would greet a signed-in visitor with the sign-in button again, which reads as
 * "nothing happened".
 */
export const GUSER_COOKIE = "ampguser";
export const GUSER_TTL_S = 60 * 60 * 24 * 30;

export interface GUser {
  email: string;
  /** What Google calls them, for the friendly line. May be empty. */
  name: string;
  /** Unix seconds. */
  exp: number;
}

export async function mintGUser(env: Env, user: Omit<GUser, "exp">): Promise<string | null> {
  if (!env.MEMBER_TOKEN) return null;
  const payload: GUser = { ...user, exp: Math.floor(Date.now() / 1000) + GUSER_TTL_S };
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  return `${body}.${await hmac("guser:" + env.MEMBER_TOKEN, body)}`;
}

export async function readGUser(req: Request, env: Env): Promise<GUser | null> {
  if (!env.MEMBER_TOKEN) return null;
  const hit = cookieValue(req, GUSER_COOKIE);
  if (!hit) return null;
  const dot = hit.lastIndexOf(".");
  if (dot < 1) return null;
  const body = hit.slice(0, dot);
  const expect = await hmac("guser:" + env.MEMBER_TOKEN, body);
  if (!timingSafeEqual(expect, hit.slice(dot + 1))) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(b64urlDecode(body))) as GUser;
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp * 1000 < Date.now()) return null;
    if (typeof parsed.email !== "string" || !parsed.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function guserCookie(value: string, secure: boolean): string {
  return `${GUSER_COOKIE}=${value}; Path=/api; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${GUSER_TTL_S}`;
}

export const CLEAR_GUSER_COOKIE = `${GUSER_COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`;

export async function readMember(req: Request, env: Env): Promise<Member | null> {
  if (!env.MEMBER_TOKEN) return null;
  const hit = cookieValue(req, MEMBER_COOKIE);
  if (!hit) return null;
  const dot = hit.lastIndexOf(".");
  if (dot < 1) return null;
  const body = hit.slice(0, dot);
  const expect = await hmac("member:" + env.MEMBER_TOKEN, body);
  if (!timingSafeEqual(expect, hit.slice(dot + 1))) return null;
  if (await revoked(env, MEMBER_DENY_PREFIX + hit)) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(b64urlDecode(body))) as Member;
    if (!parsed || typeof parsed.exp !== "number" || parsed.exp * 1000 < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function memberCookie(value: string, secure: boolean): string {
  return `${MEMBER_COOKIE}=${value}; Path=/api; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${MEMBER_TTL_S}`;
}

export function checkoutCookie(value: string, secure: boolean): string {
  return `${CHECKOUT_COOKIE}=${value}; Path=/api; HttpOnly;${secure ? " Secure;" : ""} SameSite=Lax; Max-Age=${CHECKOUT_COOKIE_TTL_S}`;
}

export const CLEAR_MEMBER_COOKIE = `${MEMBER_COOKIE}=; Path=/api; HttpOnly; SameSite=Lax; Max-Age=0`;

export function cookieValue(req: Request, name: string): string | undefined {
  return (req.headers.get("cookie") ?? "")
    .split(/;\s*/)
    .find((c) => c.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

/**
 * A one-way bucket name for throttling a public endpoint.
 *
 * The rate limiter needs some stable key, but storing the visitor's address in KV is a
 * privacy cost this site does not need to pay. Ten bytes of SHA-256 is enough to tell
 * callers apart for an hour and impossible to turn back into an address; the raw IP
 * never leaves the request.
 */
export async function clientKey(req: Request, scope: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${scope}|${clientIp(req)}`),
  );
  return Array.from(new Uint8Array(digest).slice(0, 10))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

