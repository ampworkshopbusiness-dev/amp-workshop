import { TAPE_ID, cleanTape } from "../../src/config/rooms";
import { clientKey, gated, json, throttle, type Env } from "../lib";

/** A finished run kept for a month, so a friend can race it from a link. */
const KEEP_S = 30 * 24 * 60 * 60;
const MAX_BYTES = 260_000;

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ error: "That run is too long to send." }, 413);
  const room = await throttle(env, `challenge:${await clientKey(request, "challenge")}`, 12, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  const text = await request.text();
  if (text.length > MAX_BYTES) return json({ error: "That run is too long to send." }, 413);
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    /* Refused just below. */
  }
  const tape = cleanTape(body);
  if (!tape) return json({ error: "That run can't be sent." }, 400);
  const id = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => (b % 36).toString(36)).join("");
  await env.AMP_DEV.put(`challenge:${id}`, JSON.stringify(tape), { expirationTtl: KEEP_S });
  return json({ id });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const id = new URL(request.url).searchParams.get("id") ?? "";
  if (!TAPE_ID.test(id)) return json({ error: "That link isn't right." }, 400);
  const raw = await env.AMP_DEV.get(`challenge:${id}`, "text");
  return raw ? new Response(raw, { headers: { "content-type": "application/json", "cache-control": "no-store" } }) : json({ error: "That challenge has run out." }, 404);
};
