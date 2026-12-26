import { FRIEND_CODE, FRIEND_MAX, INVITE_S, cleanFriendCard, newFriendCode, type Friend, type FriendCard, type FriendsView, type Invite } from "../src/config/friends";
import type { RoomMap } from "../src/config/rooms";
import type { KV } from "./lib";

/**
 * Friends, kept under the same one-way account key as coins. A rider's card, their list and their
 * invites are three records, so saving a card can never undo a friend added a second earlier.
 *
 * A friend is only ever named to the page by `id`, a random word. The account key is made from an
 * email address, so it never leaves the server.
 */
interface Mine {
  id: string;
  code: string;
  card: FriendCard;
}
interface Ask extends Invite {
  at: number;
}
const cardKey = (who: string) => `friendcard:${who}`;
const listKey = (who: string) => `friends:${who}`;
const askKey = (who: string) => `friendask:${who}`;
const codeKey = (code: string) => `friendcode:${code}`;

async function read<T>(kv: KV, key: string): Promise<T | null> {
  try {
    return JSON.parse((await kv.get(key, "text")) ?? "null") as T | null;
  } catch {
    return null;
  }
}
const put = (kv: KV, key: string, value: unknown) => kv.put(key, JSON.stringify(value));
const listOf = async (kv: KV, who: string): Promise<string[]> => {
  const l = await read<string[]>(kv, listKey(who));
  return Array.isArray(l) ? l : [];
};
const newId = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => (b % 36).toString(36)).join("");

/** Saves the rider's card, making their record and link the first time. */
export async function saveCard(kv: KV, who: string, raw: unknown, may: () => Promise<boolean> = async () => true): Promise<void> {
  const card = cleanFriendCard(raw);
  const had = await read<Mine>(kv, cardKey(who));
  if (had && JSON.stringify(had.card) === JSON.stringify(card)) return;
  if (!(await may())) return;
  const next = had ? { ...had, card } : { id: newId(), code: newFriendCode(), card };
  if (!had) await kv.put(codeKey(next.code), who);
  await put(kv, cardKey(who), next);
}

export async function view(kv: KV, who: string, known?: string[]): Promise<FriendsView> {
  const [mine, list, asks] = await Promise.all([read<Mine>(kv, cardKey(who)), known ?? listOf(kv, who), read<Ask[]>(kv, askKey(who))]);
  const cards = await Promise.all(list.map((k) => read<Mine>(kv, cardKey(k))));
  const friends: Friend[] = cards.flatMap((m) => (m ? [{ id: m.id, card: m.card }] : []));
  const since = Date.now() - INVITE_S * 1000;
  const invites = (asks ?? []).filter((a) => a.at > since && friends.some((f) => f.id === a.id)).map(({ id, name, map, room }) => ({ id, name, map, room }));
  return { code: mine?.code ?? "", friends, invites };
}

/** Whose link this is, so nobody adds a rider without seeing the name first. */
export async function lookUp(kv: KV, code: string): Promise<{ who: string; name: string; gear: number } | null> {
  if (!FRIEND_CODE.test(code)) return null;
  const who = await kv.get(codeKey(code), "text");
  const m = who ? await read<Mine>(kv, cardKey(who)) : null;
  return who && m && m.code === code ? { who, name: m.card.name, gear: m.card.gear } : null;
}

/** Sharing the link is the owner's yes, so both lists get the other rider straight away. */
export async function addFriend(kv: KV, who: string, code: string): Promise<{ error: "gone" | "self" | "full" } | { list: string[] }> {
  const found = await lookUp(kv, code);
  if (!found) return { error: "gone" };
  if (found.who === who) return { error: "self" };
  const [mine, theirs] = await Promise.all([listOf(kv, who), listOf(kv, found.who)]);
  const next = mine.includes(found.who) ? mine : [found.who, ...mine];
  const back = theirs.includes(who) ? theirs : [who, ...theirs];
  if (next.length > FRIEND_MAX || back.length > FRIEND_MAX) return { error: "full" };
  await Promise.all([next === mine ? null : put(kv, listKey(who), next), back === theirs ? null : put(kv, listKey(found.who), back)]);
  return { list: next };
}

/** A new link stops the old one, so a link that got around can't be used again. */
export async function renewCode(kv: KV, who: string): Promise<void> {
  const mine = await read<Mine>(kv, cardKey(who));
  if (!mine) return;
  const code = newFriendCode();
  await kv.put(codeKey(code), who);
  await put(kv, cardKey(who), { ...mine, code });
  await kv.delete(codeKey(mine.code));
}

async function keyOf(kv: KV, who: string, id: string): Promise<{ list: string[]; key: string | null }> {
  const list = await listOf(kv, who);
  const cards = await Promise.all(list.map((k) => read<Mine>(kv, cardKey(k))));
  return { list, key: list[cards.findIndex((m) => m?.id === id)] ?? null };
}

/** Off both lists. The remover's link changes too, or the other rider could walk straight back in. */
export async function dropFriend(kv: KV, who: string, id: string): Promise<string[]> {
  const { list, key } = await keyOf(kv, who, id);
  if (!key) return list;
  const next = list.filter((k) => k !== key);
  const theirs = await listOf(kv, key);
  await Promise.all([put(kv, listKey(who), next), put(kv, listKey(key), theirs.filter((k) => k !== who)), renewCode(kv, who)]);
  return next;
}

export async function invite(kv: KV, who: string, id: string, map: RoomMap, room: string): Promise<boolean> {
  const { key } = await keyOf(kv, who, id);
  const mine = await read<Mine>(kv, cardKey(who));
  if (!key || !mine || !(await listOf(kv, key)).includes(who)) return false;
  const asks = (await read<Ask[]>(kv, askKey(key))) ?? [];
  const next = [{ id: mine.id, name: mine.card.name, map, room, at: Date.now() }, ...asks.filter((a) => a.id !== mine.id)].slice(0, 5);
  await kv.put(askKey(key), JSON.stringify(next), { expirationTtl: INVITE_S });
  return true;
}

/** Everything about friends, gone, on both sides. */
export async function forget(kv: KV, who: string): Promise<void> {
  const [mine, list] = await Promise.all([read<Mine>(kv, cardKey(who)), listOf(kv, who)]);
  await Promise.all(list.map(async (k) => put(kv, listKey(k), (await listOf(kv, k)).filter((x) => x !== who))));
  await Promise.all([kv.delete(cardKey(who)), kv.delete(listKey(who)), kv.delete(askKey(who)), mine ? kv.delete(codeKey(mine.code)) : null]);
}
