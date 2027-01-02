import { CODE, cleanGift, cleanSetup, newCode } from "../../src/config/rooms";
import { accountKey } from "../coins";
import { giftMembership } from "../gifts";
import { allowed, clientKey, denied, gated, json, readGUser, readJson, throttle, type Env } from "../lib";

/** PUT sends a gift from the owner's console to one rider in a room. Nobody else can. */
export const onRequestPut: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await allowed(request, env))) return denied();
  if (!env.ROOMS) return json({ error: "Rooms are not set up yet." }, 503);
  const ask = await readJson<{ code?: unknown; to?: unknown; gift?: unknown }>(request).catch(() => null);
  const gift = cleanGift(ask?.gift);
  if (!gift || typeof ask?.code !== "string" || !CODE.test(ask.code) || !Number.isInteger(ask.to)) return json({ error: "That gift isn't right." }, 400);
  const room = env.ROOMS.get(env.ROOMS.idFromName(ask.code));
  if (gift.kind === "member") {
    /* A membership belongs to a Google account, so the rider has to be signed in to one. */
    const found = await room.fetch("https://room/who", { method: "POST", body: JSON.stringify({ to: ask.to }) });
    if (!found.ok) return json({ error: "They left." }, 404);
    const { who } = (await found.json()) as { who: string };
    if (!who) return json({ error: "They aren't signed in with Google." }, 409);
    await giftMembership(env, who, gift.n);
  }
  const sent = await room.fetch("https://room/gift", { method: "POST", body: JSON.stringify({ to: ask.to, gift }) });
  return sent.ok ? json({ ok: true }) : json({ error: "They left." }, 404);
};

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
  /* Who they are comes from their sign-in, never from the page. Always set, so a page can't send its own. */
  const user = await readGUser(request, env);
  const headers = new Headers(request.headers);
  headers.set("x-rider", user ? await accountKey(user.email) : "");
  return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(new Request(request, { headers }));
};
