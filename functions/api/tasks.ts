import { TASKS_KEY, allowed, denied, json, noToken, readJson, type Env } from "../lib";

/**
 * The request list - the part of "ask AI to make changes" that a browser tab can
 * honestly do.
 *
 * Adding an animation means writing a component and rebuilding the site, which no
 * static page can do to itself. So the panel captures the ask with its context
 * (the address you were on, the edits staged at the time) and hands it to Qoder,
 * where the change actually happens.
 */
interface Task {
  id: string;
  at: number;
  title: string;
  detail: string;
  page: string;
  status: "open" | "done";
}

async function all(env: Env): Promise<Task[]> {
  const raw = await env.AMP_DEV.get(TASKS_KEY, "text");
  if (!raw) return [];
  try {
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

const text = (v: unknown, max: number) => String(v ?? "").slice(0, max);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  return json(await all(env), 200, { "cache-control": "no-store" });
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<Partial<Task>>(request);
  const title = text(body.title, 160).trim();
  if (!title) return json({ error: "Give the request a title." }, 400);

  const task: Task = {
    id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    at: Date.now(),
    title,
    detail: text(body.detail, 4000),
    page: text(body.page, 200),
    status: "open",
  };
  const list = [task, ...(await all(env))].slice(0, 200);
  await env.AMP_DEV.put(TASKS_KEY, JSON.stringify(list));
  return json(list, 200, { "cache-control": "no-store" });
};

export const onRequestPatch: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const body = await readJson<{ id?: string; status?: string; detail?: string }>(request);
  const list = await all(env);
  const next = list.map((t) =>
    t.id === body.id
      ? {
          ...t,
          ...(body.status === "open" || body.status === "done" ? { status: body.status as Task["status"] } : {}),
          ...(typeof body.detail === "string" ? { detail: text(body.detail, 4000) } : {}),
        }
      : t,
  );
  await env.AMP_DEV.put(TASKS_KEY, JSON.stringify(next));
  return json(next, 200, { "cache-control": "no-store" });
};

export const onRequestDelete: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  const id = new URL(request.url).searchParams.get("id") ?? "";
  const next = (await all(env)).filter((t) => t.id !== id);
  await env.AMP_DEV.put(TASKS_KEY, JSON.stringify(next));
  return json(next, 200, { "cache-control": "no-store" });
};
