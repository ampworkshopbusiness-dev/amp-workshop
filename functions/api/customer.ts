import { tellOwner } from "../alert";
import {
  CUST_PREFIX,
  CUST_TTL_S,
  CODE_RE,
  captchaConfigured,
  captchaDenied,
  captchaOk,
  clipText as clip,
  clientKey,
  gated,
  json,
  newCode,
  normalizeCode,
  readJson,
  throttle,
  type Env,
} from "../lib";

/**
 * A reader's saved bike and message thread - the one part of this site that a
 * visitor writes to.
 *
 * There are no passwords here. The record code is the credential: it is generated
 * server-side from a 31-character alphabet, and whoever holds it is treated as that
 * customer. That is a deliberate trade against the alternative - a real account
 * system on a site whose whole purpose is getting a bike fixed - and it is why the
 * panel tells people plainly that the code is the only thing between a stranger and
 * their notes, and why nothing here expires longer than a season.
 *
 * Free-tier KV allows 1,000 writes a day, and every save is a write, so this endpoint
 * throttles per record and keeps the payload small rather than trusting the client to.
 */
interface Message {
  id: string;
  at: number;
  from: "them" | "shop";
  text: string;
}

interface Customer {
  code: string;
  createdAt: number;
  updatedAt: number;
  /** Lab settings by lab id. Shape owned by the app; validated as nested primitives. */
  bike: Record<string, Record<string, string | number | boolean>>;
  contact: { email: string; place: string };
  thread: Message[];
  /** Everything the reader has already seen, so "new reply" needs no extra write. */
  seenAt: number;
  lastWrite: number;
}

const empty = (code: string): Customer => ({
  code,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  bike: {},
  contact: { email: "", place: "" },
  thread: [],
  seenAt: 0,
  lastWrite: 0,
});

const MAX_LABS = 6;
const MAX_FIELDS = 60;
const MAX_MESSAGES = 40;
/** Two saves per code per window is plenty for a person moving a slider. */
const WRITE_GAP_MS = 8_000;
/**
 * Creating records is the only thing here a stranger can do without a credential, so
 * it gets a bot check and a per-address budget. Twenty bikes an hour is more than any
 * real customer needs and far below what it takes to fill a namespace with junk.
 */
const CREATE_LIMIT = 20;
const CREATE_WINDOW_S = 60 * 60;
/** Deletes need no proof of life beyond the code, so cap the guessing rate per address. */
const DELETE_LIMIT = 10;
/**
 * Guessing a code: the only thing between a stranger and a saved bike is six characters,
 * so every lookup is metered, not just the misses. One address gets 10 lookups a minute;
 * the 11th puts it on a 15-minute lockout. Saves that carry a code get a looser bucket
 * (the client spaces saves by 8 seconds), and a two-character prefix gets its own budget
 * across addresses so a distributed sweep of one prefix is stopped too.
 */
const LOOKUP_LIMIT = 10;
const LOOKUP_WINDOW_S = 60;
const SAVE_LOOKUP_LIMIT = 30;
const PREFIX_LIMIT = 40;
const PREFIX_WINDOW_S = 10 * 60;
const LOCKOUT_S = 15 * 60;
/**
 * Two levels of primitives, keys from a narrow alphabet.
 *
 * The client sends its own lab state, which means this body is untrusted structure as
 * well as untrusted text: without the depth limit a post could park an arbitrarily
 * nested blob in the namespace and have it echoed back to the dev inbox.
 */
function readBike(input: unknown): Record<string, Record<string, string | number | boolean>> | null {
  if (typeof input !== "object" || input === null || Array.isArray(input)) return null;
  const out: Customer["bike"] = {};
  let labs = 0;
  for (const [lab, fields] of Object.entries(input)) {
    if (!/^[\w-]{1,24}$/.test(lab) || typeof fields !== "object" || fields === null) return null;
    if (++labs > MAX_LABS) return null;
    const inner: Record<string, string | number | boolean> = {};
    let n = 0;
    for (const [key, value] of Object.entries(fields)) {
      if (!/^[\w.-]{1,40}$/.test(key)) continue;
      if (++n > MAX_FIELDS) return null;
      if (typeof value === "boolean") inner[key] = value;
      else if (typeof value === "number" && Number.isFinite(value)) inner[key] = value;
      else if (typeof value === "string") inner[key] = value.slice(0, 60);
    }
    out[lab] = inner;
  }
  return out;
}

async function load(env: Env, code: string): Promise<Customer | null> {
  const raw = await env.AMP_DEV.get(CUST_PREFIX + code, "text");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Customer;
    return parsed && parsed.code === code ? { ...empty(code), ...parsed } : null;
  } catch {
    return null;
  }
}

const save = (env: Env, rec: Customer) =>
  env.AMP_DEV.put(CUST_PREFIX + rec.code, JSON.stringify(rec), { expirationTtl: CUST_TTL_S });

/** Never echo the whole record to a stranger who guesses a code badly. */
const publicView = (rec: Customer) => ({
  code: rec.code,
  updatedAt: rec.updatedAt,
  bike: rec.bike,
  contact: rec.contact,
  thread: rec.thread,
  shopRepliedAt: rec.thread.filter((m) => m.from === "shop").slice(-1)[0]?.at ?? 0,
});

const bad = (msg: string) => json({ error: msg }, 400);
/* One answer for a code of the wrong shape and a code nobody holds: the public route must
   not tell a caller which guesses are the right shape. */
const noRecord = () =>
  json({ error: "No saved bike under that code. It may have expired." }, 404, { "cache-control": "no-store" });

/**
 * Rate gate for any request that carries a code. Returns a 429 response when the address
 * or the code prefix is over budget, otherwise null. A filled per-minute bucket also
 * writes a 15-minute lockout, so repeating the burst does not win a fresh window each
 * minute. KV throttling is eventually consistent, which is enough to make guessing slow.
 */
async function codeGate(env: Env, request: Request, code: string, scope: "guess" | "guess-save"): Promise<Response | null> {
  const limit = scope === "guess" ? LOOKUP_LIMIT : SAVE_LOOKUP_LIMIT;
  const ipKey = await clientKey(request, scope);
  const lockKey = `lock:${scope}:${ipKey}`;
  const now = Math.floor(Date.now() / 1000);
  const lockedUntil = Number((await env.AMP_DEV.get(lockKey, "text")) ?? 0);
  if (lockedUntil > now) return gated(lockedUntil - now);
  const room = await throttle(env, `${scope}:${ipKey}`, limit, LOOKUP_WINDOW_S);
  if (!room.allowed) {
    await env.AMP_DEV.put(lockKey, String(now + LOCKOUT_S), { expirationTtl: LOCKOUT_S });
    return gated(LOCKOUT_S);
  }
  if (code.length >= 2) {
    const prefixRoom = await throttle(env, `guess-prefix:${code.slice(0, 2)}`, PREFIX_LIMIT, PREFIX_WINDOW_S);
    if (!prefixRoom.allowed) return gated(prefixRoom.retryAfter);
  }
  return null;
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const code = normalizeCode(new URL(request.url).searchParams.get("code"));
  const limited = await codeGate(env, request, code, "guess");
  if (limited) return limited;
  if (!CODE_RE.test(code)) return noRecord();
  const rec = await load(env, code);
  if (!rec) return noRecord();
  return json(publicView(rec), 200, { "cache-control": "no-store" });
};

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
  interface Post {
    code?: string;
    bike?: unknown;
    message?: string;
    contact?: { email?: string; place?: string };
    seenAt?: number;
    turnstile?: unknown;
  }
  let body: Post = {};
  try {
    body = await readJson<Post>(request);
  } catch {
    return bad("Send a JSON body.");
  }

  const wanted = normalizeCode(body.code);
  let rec: Customer | null = null;
  if (wanted) {
    const limited = await codeGate(env, request, wanted, "guess-save");
    if (limited) return limited;
    if (!CODE_RE.test(wanted)) return noRecord();
    rec = await load(env, wanted);
    if (!rec) return noRecord();
    if (Date.now() - rec.lastWrite < WRITE_GAP_MS) {
      return json({ error: "Hold on a moment between saves." }, 429, { "retry-after": "8" });
    }
  } else {
    /*
     * No code means a brand-new record, which is the one thing on this site anyone can do
     * without already holding something. The bot check is what keeps a script from opening
     * thousands of inboxes; the per-address budget is the fallback for when the widget
     * isn't configured yet, so the write path is never wide open by accident.
     */
    if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
      return captchaDenied();
    }
    const room = await throttle(env, `create:${await clientKey(request, "create")}`, CREATE_LIMIT, CREATE_WINDOW_S);
    if (!room.allowed) return gated(room.retryAfter);
  }

  const bike = body.bike === undefined ? rec?.bike ?? {} : readBike(body.bike);
  if (bike === null) return bad("That bike record is not shaped like settings.");

  const text = clip(body.message, 1200).trim();
  const email = clip(body.contact?.email, 160).trim();
  const place = clip(body.contact?.place, 160).trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) return bad("That email address does not look right.");

  if (!wanted && !text && !Object.keys(bike).length) return bad("Nothing to save.");

  const next = rec ?? empty(newCode());
  const now = Date.now();
  // A throttled client may send the same slider state dozens of times; only touch the
  // clock when something actually changed, so the inbox order means "newest news".
  const changed =
    JSON.stringify(next.bike) !== JSON.stringify(bike) ||
    (email && next.contact.email !== email) ||
    (place && next.contact.place !== place);
  next.bike = bike;
  if (email) next.contact.email = email;
  if (place) next.contact.place = place;
  if (changed) next.updatedAt = now;
  if (text) {
    next.thread = [
      ...next.thread,
      {
        id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
        at: now,
        from: "them" as const,
        text,
      },
    ].slice(-MAX_MESSAGES);
    next.updatedAt = now;
  }
  // Read receipts are a write too, so the client only sends this once it has seen a reply.
  if (typeof body.seenAt === "number" && body.seenAt > next.seenAt) next.seenAt = body.seenAt;
  next.lastWrite = now;

  await save(env, next);
  if (text || !rec) tellOwner(ctx, text ? "message" : "bike", text ? "New message from a rider" : "A rider saved their bike", [["Message", text], ["Email", next.contact.email], ["Place", next.contact.place]]);
  return json({ ...publicView(next), created: !rec }, 200, { "cache-control": "no-store" });
};

/**
 * Deleting is the customer's, not ours.
 *
 * Their bike notes and their email address sit in this namespace because they asked;
 * when they stop asking, the record goes rather than waiting out its 90 days.
 */
export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  const code = normalizeCode(new URL(request.url).searchParams.get("code"));
  /* A code of the wrong shape answers exactly like one that holds nothing: nothing to
     delete, so no reason to say which kind of miss it was. */
  /*
   * The bot check joins the delete now: the code is the only credential here, so a
   * guessed code is a stranger erasing somebody's bike notes.
   */
  let body: { turnstile?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    /* A delete with no body still has to clear the checks below. */
  }
  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }
  // The code is the credential, so the rate limit is what stands between a stranger and
  // a sweep of the eight-hundred-million possibilities. KV throttling is eventually
  // consistent, which is enough to make that arithmetic unpleasant rather than impossible.
  const room = await throttle(env, `delete:${await clientKey(request, "delete")}`, DELETE_LIMIT, CREATE_WINDOW_S);
  if (!room.allowed) return gated(room.retryAfter);
  if (CODE_RE.test(code)) await env.AMP_DEV.delete(CUST_PREFIX + code);
  return json({ ok: true }, 200, { "cache-control": "no-store" });
};
