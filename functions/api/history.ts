import {
  LIVE_KEY,
  REVS_KEY,
  MAX_REVISIONS,
  allowed,
  denied,
  json,
  noToken,
  readJson,
  type Env,
} from "../lib";

/**
 * Publish history, which is what makes "undo" mean something after the fact.
 *
 * Every PUT to /api/content archives the document it replaced, so rolling back is
 * a copy, not a guess. This is the safety net for the honest risk of the whole
 * feature: edits that go live without a build, a review, or a git commit behind
 * them.
 */
interface Revision {
  rev: number;
  at: number;
  note: string;
  count: number;
}

async function list(env: Env): Promise<Revision[]> {
  const raw = await env.AMP_DEV.get(REVS_KEY, "text");
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  return json(await list(env), 200, { "cache-control": "no-store" });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  const body = await readJson<{ rev: number }>(request);
  const target = await env.AMP_DEV.get(`content:rev:${Number(body.rev)}`, "text");
  if (!target) return json({ error: `No archived revision ${body.rev}.` }, 404);

  const current = await env.AMP_DEV.get(LIVE_KEY, "text");
  const prev = current ? (JSON.parse(current) as { rev: number; patches: unknown }) : { rev: 0, patches: {} };
  const restored = JSON.parse(target) as { rev: number; patches: Record<string, string | number | boolean> };
  const rev = prev.rev + 1;

  if (current) await env.AMP_DEV.put(`content:rev:${prev.rev}`, current);
  const next = [
    { rev: prev.rev, at: Date.now(), note: `auto: before rollback to r${restored.rev}`, count: Object.keys(prev.patches as object).length },
    ...(await list(env)),
  ].slice(0, MAX_REVISIONS);
  await env.AMP_DEV.put(REVS_KEY, JSON.stringify(next));

  const doc = { v: 1 as const, patches: restored.patches, rev, updatedAt: Date.now() };
  await env.AMP_DEV.put(LIVE_KEY, JSON.stringify(doc));
  return json({ ...doc, rolledBackTo: restored.rev }, 200, { "cache-control": "no-store" });
};
