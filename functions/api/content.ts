import {
  LIVE_KEY,
  REVS_KEY,
  allowed,
  denied,
  json,
  noToken,
  readJson,
  sanitizePatches,
  MAX_REVISIONS,
  type Env,
} from "../lib";

/**
 * The published content overlay.
 *
 * `GET` is public and short-cached: every visitor's boot calls it, so it has to be
 * cheap, and a cold KV read must never take the site down - the client falls back
 * to the bundled values on any error.
 *
 * No KV `cacheTtl` here, deliberately. Caching the read as well as the response
 * stacks two stale windows, and the second one is invisible: publishing from the
 * panel then shows the owner the old text for a minute and reads as a broken
 * feature. One 30-second window, stated on the publish button, is the honest version.
 *
 * `PUT` replaces the whole patch document and archives what was there before, so
 * any publish can be rolled back from the history endpoint.
 */
export interface LiveDoc {
  v: 1;
  patches: Record<string, string | number | boolean>;
  rev: number;
  updatedAt: number | null;
}

const EMPTY: LiveDoc = { v: 1, patches: {}, rev: 0, updatedAt: null };

const CACHE = "public, max-age=30, stale-while-revalidate=30";

export const onRequestGet: PagesFunction<Env> = async ({ env }) => {
  const raw = await env.AMP_DEV.get(LIVE_KEY, "text");
  if (!raw) return json(EMPTY, 200, { "cache-control": CACHE });
  try {
    const doc = JSON.parse(raw) as LiveDoc;
    return json(doc, 200, { "cache-control": CACHE });
  } catch {
    // A corrupt value must not blank the site; the client treats this as "no edits".
    return json(EMPTY, 200, { "cache-control": "no-store" });
  }
};

export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  const body = await readJson<{ patches?: unknown; note?: string }>(request);
  const patches = sanitizePatches(body.patches ?? {});
  const previous = await env.AMP_DEV.get(LIVE_KEY, "text");
  const prev = previous ? (JSON.parse(previous) as LiveDoc) : EMPTY;
  const rev = prev.rev + 1;

  // Archive first: a failed write leaves the old document exactly as it was, which
  // is the only reason a botched publish is recoverable without a redeploy.
  if (previous) {
    await env.AMP_DEV.put(`content:rev:${prev.rev}`, previous);
    const list = await revisions(env);
    const next = [{ rev: prev.rev, at: Date.now(), note: (body.note ?? "").slice(0, 200), count: Object.keys(prev.patches).length }, ...list].slice(0, MAX_REVISIONS);
    const dropped = list.slice(MAX_REVISIONS - 1);
    await env.AMP_DEV.put(REVS_KEY, JSON.stringify(next));
    await Promise.all(dropped.map((r) => env.AMP_DEV.delete(`content:rev:${r.rev}`)));
  }

  const doc: LiveDoc = { v: 1, patches, rev, updatedAt: Date.now() };
  await env.AMP_DEV.put(LIVE_KEY, JSON.stringify(doc));
  return json(doc, 200, { "cache-control": "no-store" });
};

async function revisions(env: Env) {
  const raw = await env.AMP_DEV.get(REVS_KEY, "text");
  if (!raw) return [] as { rev: number; at: number; note: string; count: number }[];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
