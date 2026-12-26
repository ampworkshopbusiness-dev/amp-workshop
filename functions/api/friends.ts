import { isRoomMap } from "../../src/config/friends";
import { CODE } from "../../src/config/rooms";
import { accountKey } from "../coins";
import { addFriend, dropFriend, forget, invite, lookUp, renewCode, saveCard, view } from "../friends";
import { clientKey, gated, json, readGUser, readJson, throttle, type Env } from "../lib";

/** The signed-in rider's friends. GET with `?code=` names the owner of a friend link. Everything else is a POST. */
const NO_STORE = { "cache-control": "no-store" };
const MAX_BYTES = 4000;
const signedOut = () => json({ error: "Not signed in." }, 401, NO_STORE);

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await readGUser(request, env);
  if (!user) return signedOut();
  const found = await lookUp(env.AMP_DEV, new URL(request.url).searchParams.get("code") ?? "");
  return found ? json({ name: found.name, gear: found.gear }, 200, NO_STORE) : json({ error: "gone" }, 404, NO_STORE);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await readGUser(request, env);
  if (!user) return signedOut();
  /* A JSON body keeps other sites' forms out, on top of the cookie's own rule. */
  if (!(request.headers.get("content-type") ?? "").startsWith("application/json")) return json({ error: "Send JSON." }, 415);
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BYTES) return json({ error: "Too long." }, 413);
  const body = await readJson<Record<string, unknown>>(request).catch(() => null);
  if (!body || typeof body !== "object") return json({ error: "Send JSON." }, 400);
  const kv = env.AMP_DEV;
  const who = await accountKey(user.email);
  const id = typeof body.id === "string" ? body.id : "";

  if (body.action === "open") {
    /* Only a card that changed is written, so opening the list costs next to nothing. */
    await saveCard(kv, who, body.card, async () => (await throttle(env, `friendcard:${await clientKey(request, "friendcard")}`, 40, 60 * 60)).allowed);
    return json(await view(kv, who), 200, NO_STORE);
  }
  const room = await throttle(env, `friends:${await clientKey(request, "friends")}`, 60, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  if (body.action === "add") {
    await saveCard(kv, who, body.card);
    const did = await addFriend(kv, who, typeof body.code === "string" ? body.code : "");
    return "error" in did ? json({ error: did.error }, 409, NO_STORE) : json(await view(kv, who, did.list), 200, NO_STORE);
  }
  if (body.action === "remove") return json(await view(kv, who, await dropFriend(kv, who, id)), 200, NO_STORE);
  if (body.action === "renew") {
    await renewCode(kv, who);
    return json(await view(kv, who), 200, NO_STORE);
  }
  if (body.action === "invite") {
    if (!isRoomMap(body.map) || typeof body.room !== "string" || !CODE.test(body.room)) return json({ error: "Open a room first." }, 400);
    return (await invite(kv, who, id, body.map, body.room)) ? json({ ok: true }, 200, NO_STORE) : json({ error: "gone" }, 404, NO_STORE);
  }
  if (body.action === "forget") {
    await forget(kv, who);
    return json({ ok: true }, 200, NO_STORE);
  }
  return json({ error: "Nothing to do." }, 400);
};
