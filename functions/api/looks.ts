import { clientKey, gated, json, readJson, throttle, type Env } from "../lib";
import { looksOpen } from "../looks";

/** Checks a looks code. The garage asks again on each visit, so a lapsed membership's code closes. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const room = await throttle(env, `looks:${await clientKey(request, "looks")}`, 40, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  let body: { code?: unknown };
  try {
    body = await readJson<{ code?: unknown }>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  return json({ ok: await looksOpen(env, body?.code) }, 200, { "cache-control": "no-store" });
};
