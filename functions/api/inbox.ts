import {
  CUST_PREFIX,
  CUST_TTL_S,
  CODE_RE,
  allowed,
  clipText,
  denied,
  json,
  noToken,
  normalizeCode,
  readJson,
  type Env,
} from "../lib";

/**
 * The shop's side of the customer thread: read what came in, answer it.
 *
 * Listed rather than indexed, because the number of readers who save a bike is small
 * enough that a prefix scan is cheaper to keep correct than a second index that can
 * drift out of step with the records.
 */
interface ThreadMsg {
  id: string;
  at: number;
  from: "them" | "shop";
  text: string;
}

interface Customer {
  code: string;
  createdAt: number;
  updatedAt: number;
  bike: Record<string, unknown>;
  contact: { email: string; place: string };
  thread: ThreadMsg[];
  seenAt: number;
  lastWrite: number;
}

async function load(env: Env, code: string): Promise<Customer | null> {
  const raw = await env.AMP_DEV.get(CUST_PREFIX + code, "text");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Customer;
  } catch {
    return null;
  }
}

const summary = (c: Customer) => {
  const last = c.thread[c.thread.length - 1];
  return {
    code: c.code,
    updatedAt: c.updatedAt,
    email: c.contact.email,
    place: c.contact.place,
    labs: Object.keys(c.bike ?? {}),
    messages: c.thread.length,
    // What the shop has not read yet: their messages, after the last one I answered.
    awaiting: c.thread.filter((m) => m.from === "them" && m.at > (c.seenAt || 0)).length,
    lastFrom: last?.from ?? "",
    preview: (last?.text ?? "").slice(0, 140),
  };
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  const code = normalizeCode(new URL(request.url).searchParams.get("code"));
  if (code) {
    const one = CODE_RE.test(code) ? await load(env, code) : null;
    if (!one) return json({ error: "No record under that code." }, 404);
    return json({ ...one, thread: one.thread }, 200, { "cache-control": "no-store" });
  }

  const list: Customer[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.AMP_DEV.list({ prefix: CUST_PREFIX, limit: 1000, cursor });
    for (const key of page.keys) {
      const raw = await env.AMP_DEV.get(key.name, "text");
      if (!raw) continue;
      try {
        list.push(JSON.parse(raw) as Customer);
      } catch {
        /* A corrupt record should not take the whole inbox down. */
      }
    }
    cursor = page.cursor;
  } while (cursor);

  return json(
    list.sort((a, b) => b.updatedAt - a.updatedAt).map(summary),
    200,
    { "cache-control": "no-store" },
  );
};

/**
 * The reply, from the dev panel.
 *
 * Marking the thread read here is what lets the customer's own badge clear without the
 * customer's browser having to write anything back.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<{ code?: string; reply?: string }>(request);
  const code = normalizeCode(body.code);
  if (!CODE_RE.test(code)) return json({ error: "That code is not the shape we hand out." }, 400);
  const text = clipText(body.reply, 1200).trim();
  if (!text) return json({ error: "Write the reply first." }, 400);

  const rec = await load(env, code);
  if (!rec) return json({ error: "No record under that code." }, 404);

  const now = Date.now();
  rec.thread = [
    ...rec.thread,
    { id: `${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`, at: now, from: "shop" as const, text },
  ].slice(-40);
  rec.updatedAt = now;
  await env.AMP_DEV.put(CUST_PREFIX + code, JSON.stringify(rec), { expirationTtl: CUST_TTL_S });
  return json({ ok: true, at: now }, 200, { "cache-control": "no-store" });
};

/** Marks the shop's side read without inventing a second field to keep in sync. */
export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<{ code?: string }>(request);
  const code = normalizeCode(body.code);
  const rec = CODE_RE.test(code) ? await load(env, code) : null;
  if (!rec) return json({ error: "No record under that code." }, 404);
  const lastTheirs = rec.thread.filter((m) => m.from === "them").slice(-1)[0];
  rec.seenAt = lastTheirs ? lastTheirs.at : rec.seenAt;
  await env.AMP_DEV.put(CUST_PREFIX + code, JSON.stringify(rec), { expirationTtl: CUST_TTL_S });
  return json(summary(rec), 200, { "cache-control": "no-store" });
};
