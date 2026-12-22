import { mergeStats } from "../../src/config/rating";
import { accountKey } from "../coins";
import { clientKey, gated, json, readGUser, readJson, throttle, type Env } from "../lib";

/**
 * A signed-in rider's bests from the ride game. The page sends what it has, the better of the
 * two is kept, and the result comes back. It is a personal scoreboard and nothing else, so the
 * numbers are taken at their word within sane limits, and nobody else can read them.
 */
const NO_STORE = { "cache-control": "no-store" };

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await readGUser(request, env);
  if (!user) return json({ error: "Not signed in." }, 401, NO_STORE);
  const room = await throttle(env, `ridestats:${await clientKey(request, "ridestats")}`, 60, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  let body: unknown;
  try {
    body = await readJson<unknown>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  const key = `ridestats:${await accountKey(user.email)}`;
  let had: unknown = null;
  try {
    had = JSON.parse((await env.AMP_DEV.get(key, "text")) ?? "null");
  } catch {
    /* A torn record is replaced below. */
  }
  const best = mergeStats(had, body);
  if (JSON.stringify(best) !== JSON.stringify(had)) await env.AMP_DEV.put(key, JSON.stringify(best));
  return json(best, 200, NO_STORE);
};
