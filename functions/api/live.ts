import { cleanPing, type LiveView } from "../../src/config/live";
import { STATS_PREFIX, allowed, clientKey, denied, json, readJson, timingSafeEqual, type Env } from "../lib";

/**
 * Who is on the site right now. Pages post here while they are open; only the owner can read it.
 *
 * The side panel reads it with a key that opens nothing else. Only the key's fingerprint is here:
 * it is 256 random bits, so the fingerprint can't be turned back into the key. To shut the panel
 * out, change this line.
 */
const KEY_SHA256 = "a175d948dd6e708e726f7f344bebbbc49666861f628666d2d8ebe5f008c7053a";

const live = (env: Env) => env.LIVE?.get(env.LIVE.idFromName("site"));

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const done = () => new Response(null, { status: 204, headers: { "cache-control": "no-store" } });
  const box = live(env);
  if (!box || request.headers.get("origin") !== new URL(request.url).origin) return done();
  if (/bot|crawl|spider|headless|lighthouse/i.test(request.headers.get("user-agent") ?? "bot")) return done();
  const ping = cleanPing(await readJson<unknown>(request).catch(() => null));
  if (!ping) return done();
  const cf = (request as { cf?: { city?: string; regionCode?: string } }).cf;
  const area = [cf?.city, cf?.regionCode].filter(Boolean).join(", ").slice(0, 60);
  await box.fetch("https://live/", { method: "POST", body: JSON.stringify({ ...ping, area, key: await clientKey(request, "live") }) });
  return done();
};

async function keyOk(request: Request): Promise<boolean> {
  const key = request.headers.get("x-live-key") ?? "";
  if (!key) return false;
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key));
  return timingSafeEqual(KEY_SHA256, Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join(""));
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await keyOk(request)) && !(await allowed(request, env))) return denied();
  const box = live(env);
  if (!box) return json({ error: "The live view is not set up yet." }, 503);
  const [view, raw] = await Promise.all([
    box.fetch("https://live/").then((r) => r.json() as Promise<LiveView>),
    env.AMP_DEV.get(STATS_PREFIX + new Date().toISOString().slice(0, 10), "text"),
  ]);
  let day: { v?: Record<string, number>; s?: Record<string, number> } = {};
  try {
    day = JSON.parse(raw ?? "{}");
  } catch {
    /* A corrupt day shows as an empty one. */
  }
  const sum = (o?: Record<string, number>) => Object.values(o ?? {}).reduce((a, b) => a + b, 0);
  return json({ ...view, today: { views: sum(day.v), forms: sum(day.s) } }, 200, { "cache-control": "no-store" });
};
