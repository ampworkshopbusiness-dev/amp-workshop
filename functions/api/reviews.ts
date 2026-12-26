import { tellOwner } from "../alert";
import {
  REVIEW_KEY,
  allowed,
  captchaConfigured,
  captchaDenied,
  LEAD_TTL_S,
  captchaOk,
  clipText,
  clientKey,
  denied,
  gated,
  json,
  noToken,
  readJson,
  throttle,
  type Env,
} from "../lib";

/**
 * Reviews left by customers.
 *
 * Like suggestions this is deliberately **not** a public comment thread. A review
 * submitted here never appears anywhere on the site on its own: it waits in this
 * queue until the owner decides to publish it. That matters for two reasons.
 * A public write path that echoes text back is a defamation and moderation
 * problem the owner does not have time to staff, and the site's published quotes
 * are a set of claims a reader may rely on - they should be chosen, not accumulated.
 *
 * So the visitor gets a receipt ("it arrived, it will be read"), and the owner
 * gets a list to approve from. Publishing is a deliberate act that leaves a record
 * in the copy file, not an automatic consequence of somebody filling a form.
 *
 * The write path is public, so it gets the same three guards as the other public
 * writes: a bot check that fails closed once the secret is configured, a
 * per-address budget, and a honeypot field real people never fill.
 */
export interface Review {
  id: string;
  at: number;
  /** Who is quoted. Required - an unattributed review is not something to publish. */
  name: string;
  /** Whole stars, 1 to 5. Validated server-side; a review with no rating is not a review. */
  rating: number;
  text: string;
  /** The bike or job they are talking about, when they volunteer it. */
  subject: string;
  /** Optional, and only used to thank them. */
  email: string;
  status: "new" | "kept" | "done";
}

const MAX_TEXT = 2000;
const MAX_NAME = 60;
const MAX_SUBJECT = 120;
const MAX_LIST = 300;
/**
 * Six reviews an hour from one address. A real customer leaves one, not a dozen,
 * and the cap is what stops one bored script filling the namespace before the
 * owner has read a single real one.
 */
const WRITE_LIMIT = 6;
const WRITE_WINDOW_S = 60 * 60;

async function all(env: Env): Promise<Review[]> {
  const raw = await env.AMP_DEV.get(REVIEW_KEY, "text");
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/*
 * One key for the whole box, so the expiry is on the table rather than per row: it
 * lapses 180 days after the newest review arrives. Weaker than a per-row TTL, but
 * a bound, and a review nobody published is exactly the thing that should not be
 * held forever. Same trade-off as suggestions.
 */
const save = (env: Env, list: Review[]) =>
  env.AMP_DEV.put(REVIEW_KEY, JSON.stringify(list.slice(0, MAX_LIST)), {
    expirationTtl: LEAD_TTL_S,
  });

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
  interface Post {
    name?: string;
    rating?: unknown;
    text?: string;
    subject?: string;
    email?: string;
    /** Honeypot. A real person never sees it; a form-filler fills it in. */
    website?: string;
    turnstile?: unknown;
  }
  let body: Post = {};
  try {
    body = await readJson<Post>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }

  // A filled honeypot gets a polite receipt and no record. Answering with an
  // error would tell a bot exactly which field gave it away.
  if (clipText(body.website, 200).trim()) {
    return json({ ok: true }, 200, { "cache-control": "no-store" });
  }

  const name = clipText(body.name, MAX_NAME).trim();
  if (name.length < 2) {
    return json({ error: "Add a name or initials - a review with nobody on it can't be published." }, 400);
  }

  // Ratings arrive as strings from a form, so accept that, but nothing else. A
  // review with a rating of 0 or 40 is not a review and would publish as nonsense.
  const rating = Math.round(Number(body.rating));
  if (!Number.isFinite(rating) || rating < 1 || rating > 5) {
    return json({ error: "Pick how many stars - between 1 and 5." }, 400);
  }

  const text = clipText(body.text, MAX_TEXT).trim();
  if (text.length < 8) {
    return json({ error: "Say a bit more - a sentence is plenty." }, 400);
  }

  const email = clipText(body.email, 160).trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) {
    return json({ error: "That email address does not look right." }, 400);
  }

  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }
  const room = await throttle(env, `review:${await clientKey(request, "review")}`, WRITE_LIMIT, WRITE_WINDOW_S);
  if (!room.allowed) return gated(room.retryAfter);

  const review: Review = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    name,
    rating,
    text,
    subject: clipText(body.subject, MAX_SUBJECT).trim(),
    email,
    status: "new",
  };
  await save(env, [review, ...(await all(env))]);
  tellOwner(ctx, "review", `New ${rating}-star review from ${name}`, [["Review", text], ["About", review.subject], ["Email", email]]);
  return json({ ok: true, id: review.id }, 200, { "cache-control": "no-store" });
};

/**
 * Reading, updating and deleting are the owner's, so they need the session.
 * The list is the only part that leaves the panel, and only after a sign-in.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  return json(await all(env), 200, { "cache-control": "no-store" });
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<{ id?: string; status?: string }>(request);
  const wanted = body.status;
  const status: Review["status"] | null =
    wanted === "kept" || wanted === "done" || wanted === "new" ? wanted : null;
  const list = await all(env);
  const next = list.map((r) => (r.id === body.id && status ? { ...r, status } : r));
  await save(env, next);
  return json(next, 200, { "cache-control": "no-store" });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const next = (await all(env)).filter((r) => r.id !== id);
  await save(env, next);
  return json(next, 200, { "cache-control": "no-store" });
};