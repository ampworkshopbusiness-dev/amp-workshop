import {
  STATS_PREFIX,
  clientKey,
  json,
  readJson,
  throttle,
  type Env,
} from "../lib";

/**
 * Anonymous page and parts-click counters for the panel's Log tab.
 *
 * There are no marketing pixels and no visitor ids. The browser sends a kind and a page
 * name, the server increments a per-day counter, and that is the whole record. Nothing
 * here can identify a person: the rate-limit bucket is ten SHA-256 bytes of the address,
 * so even the throttle key is not an address.
 *
 * KV is eventually consistent, so two simultaneous increments can lose one. The counter
 * is a reach estimate, not billing data - Stripe is the record for money.
 *
 * The client de-duplicates per browser per day before sending, which keeps a popular
 * guide from spending the free plan's daily write allowance on repeat reloads.
 */
interface Day {
  /** Views by path. */
  v: Record<string, number>;
  /** Parts clicks by search term. */
  p: Record<string, number>;
  /** Lead forms started, by path. */
  s: Record<string, number>;
  /** Views tagged with a campaign source, by source name. */
  u: Record<string, number>;
}

const EMPTY = (): Day => ({ v: {}, p: {}, s: {}, u: {} });
const DAY_TTL_S = 60 * 60 * 24 * 400;

const isKind = (value: unknown): value is "view" | "parts" | "lead_start" =>
  value === "view" || value === "parts" || value === "lead_start";

const clean = (value: unknown, max: number): string =>
  String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);

const today = () => new Date().toISOString().slice(0, 10);

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: { kind?: unknown; path?: unknown; name?: unknown; source?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  if (!isKind(body.kind)) return json({ error: "Unknown event." }, 400);

  /* A path starts with "/", a parts term does not have to. */
  const path = clean(body.path, 160);
  const name = clean(body.name, 80);
  if (body.kind === "parts" ? !name : !path.startsWith("/")) {
    return json({ error: "Nothing to count." }, 400);
  }

  /*
   * Over budget answers 204 as well: a beacon has no user to tell, and a different answer
   * would just tell a scraper which requests were dropped.
   */
  const room = await throttle(env, `track:${await clientKey(request, "track")}`, 300, 60 * 60);
  if (!room.allowed) return new Response(null, { status: 204 });

  const key = STATS_PREFIX + today();
  const raw = await env.AMP_DEV.get(key, "text");
  let day: Day = EMPTY();
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<Day>;
      day = {
        v: parsed.v && typeof parsed.v === "object" ? parsed.v : {},
        p: parsed.p && typeof parsed.p === "object" ? parsed.p : {},
        s: parsed.s && typeof parsed.s === "object" ? parsed.s : {},
        u: parsed.u && typeof parsed.u === "object" ? parsed.u : {},
      };
    } catch {
      /* A corrupt day resets rather than taking the beacon down. */
    }
  }

  const bucket = body.kind === "view" ? day.v : body.kind === "parts" ? day.p : day.s;
  const target = body.kind === "parts" ? name : path;
  const current = bucket[target];
  bucket[target] = (typeof current === "number" && Number.isFinite(current) ? current : 0) + 1;

  /* A campaign source is optional and only ever counted, never stored per visitor. */
  const source = body.kind === "view" ? clean(body.source, 60).toLowerCase() : "";
  if (source) day.u[source] = (day.u[source] ?? 0) + 1;

  await env.AMP_DEV.put(key, JSON.stringify(day), { expirationTtl: DAY_TTL_S });
  return new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
};
