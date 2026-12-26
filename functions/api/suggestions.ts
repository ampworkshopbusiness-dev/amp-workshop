import { tellOwner } from "../alert";
import {
  SUGGEST_KEY,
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
 * Reader suggestions about the site itself.
 *
 * The site is a set of claims - prices, a radius, what a controller does when it
 * browns out - and readers notice when one of those is wrong or unclear. This is
 * where they say so. The owner reads them in the panel and turns the good ones
 * into edits.
 *
 * It is deliberately **not** a public comment thread. Nothing is echoed back to
 * the poster or to other visitors, so there is nothing to deface, nothing to
 * scrape, and no way for a passer-by to be quoted without their email. What the
 * visitor gets is a receipt: it arrived, and it will be read.
 *
 * The write path is public, so it gets the same three guards as the customer
 * records: a bot check that fails closed once the secret is configured, a
 * per-address budget, and a honeypot field that real people never fill.
 */
export interface Suggestion {
  id: string;
  at: number;
  /** Which kind of change it is, from a closed list - free text would not sort. */
  kind: string;
  /** Where the visitor was when they wrote it. */
  page: string;
  text: string;
  /** Optional, and only used to reply. */
  email: string;
  status: "new" | "kept" | "done";
}

/** The kinds the form offers, in the order the owner sees them. */
export const KINDS = ["wording", "wrong-fact", "broken", "missing-problem", "other"] as const;

const KIND_LABEL: Record<string, string> = {
  wording: "Wording is confusing",
  "wrong-fact": "A fact looks wrong",
  broken: "Something is broken",
  "missing-problem": "A bike or symptom is missing",
  other: "Something else",
};

const MAX_TEXT = 2000;
const MAX_LIST = 300;
/**
 * Eight suggestions an hour from one address. Nobody sends a dozen in an
 * evening, and the cap is what keeps one bored script from filling the
 * namespace before anyone reads it.
 */
const WRITE_LIMIT = 8;
const WRITE_WINDOW_S = 60 * 60;

async function all(env: Env): Promise<Suggestion[]> {
  const raw = await env.AMP_DEV.get(SUGGEST_KEY, "text");
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/*
 * The whole box is one key, so the expiry is on the table rather than per row: it lapses
 * 180 days after the newest suggestion arrives. That is weaker than a per-row TTL, and it
 * is still a bound - before this, an unanswered suggestion with an email in it was held
 * indefinitely, which is the one store on the site that was. Making it per-row would mean
 * a key per suggestion and a rewrite of the panel's read path, for a table capped at 300.
 */
const save = (env: Env, list: Suggestion[]) =>
  env.AMP_DEV.put(SUGGEST_KEY, JSON.stringify(list.slice(0, MAX_LIST)), {
    expirationTtl: LEAD_TTL_S,
  });

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
  interface Post {
    kind?: string;
    page?: string;
    text?: string;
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

  const text = clipText(body.text, MAX_TEXT).trim();
  if (text.length < 8) {
    return json({ error: "Say a bit more - a sentence is plenty." }, 400);
  }

  const email = clipText(body.email, 160).trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email)) {
    return json({ error: "That email address does not look right." }, 400);
  }

  const kind = KINDS.includes(body.kind as (typeof KINDS)[number]) ? body.kind! : "other";

  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }
  const room = await throttle(env, `suggest:${await clientKey(request, "suggest")}`, WRITE_LIMIT, WRITE_WINDOW_S);
  if (!room.allowed) return gated(room.retryAfter);

  const suggestion: Suggestion = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    kind,
    page: clipText(body.page, 200).trim(),
    text,
    email,
    status: "new",
  };
  await save(env, [suggestion, ...(await all(env))]);
  tellOwner(ctx, "suggestion", "New suggestion", [["Suggestion", text], ["Page", suggestion.page], ["Email", email]]);
  return json({ ok: true, id: suggestion.id }, 200, { "cache-control": "no-store" });
};

/**
 * Reading, updating and deleting are the owner's, so they need the session.
 * The list is the only part that leaves the panel, and only after a sign-in.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const list = await all(env);
  return json(
    list.map((s) => ({ ...s, kindLabel: KIND_LABEL[s.kind] ?? KIND_LABEL.other })),
    200,
    { "cache-control": "no-store" },
  );
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<{ id?: string; status?: string }>(request);
  const wanted = body.status;
  const status: Suggestion["status"] | null =
    wanted === "kept" || wanted === "done" || wanted === "new" ? wanted : null;
  const list = await all(env);
  const next = list.map((s) => (s.id === body.id && status ? { ...s, status } : s));
  await save(env, next);
  return json(next, 200, { "cache-control": "no-store" });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const next = (await all(env)).filter((s) => s.id !== id);
  await save(env, next);
  return json(next, 200, { "cache-control": "no-store" });
};
