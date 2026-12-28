import { CODE, cleanSetup, newCode } from "../../src/config/rooms";
import { clientKey, gated, json, readJson, throttle, type Env } from "../lib";

/** POST opens a room and answers with its code. GET with `?code=` says which map a room is on, or is the live connection to it. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ROOMS) return json({ error: "Rooms are not set up yet." }, 503);
  const room = await throttle(env, `room:${await clientKey(request, "room")}`, 20, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  const setup = cleanSetup(await readJson<unknown>(request).catch(() => null));
  if (!setup) return json({ error: "Pick a map first." }, 400);
  for (let i = 0; i < 4; i++) {
    const code = newCode();
    const made = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch("https://room/", { method: "POST", body: JSON.stringify(setup) });
    if (made.status === 201) return json({ code });
  }
  return json({ error: "Try again." }, 503);
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ROOMS) return json({ error: "Rooms are not set up yet." }, 503);
  const url = new URL(request.url);
  const code = url.searchParams.get("code") ?? "";
  if (!CODE.test(code)) return json({ error: "That code isn't right." }, 400);
  if (request.headers.get("upgrade") !== "websocket") {
    /* Limited, so nobody can go fishing for rooms. */
    const ask = await throttle(env, `code:${await clientKey(request, "code")}`, 40, 10 * 60);
    if (!ask.allowed) return gated(ask.retryAfter);
    const found = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch("https://room/");
    return found.ok ? json(await found.json()) : json({ error: "No such room." }, 404);
  }
  /* Browsers let any page open a socket, so only this site's own pages get in. */
  if (request.headers.get("origin") !== url.origin) return json({ error: "Not from here." }, 403);
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
};
