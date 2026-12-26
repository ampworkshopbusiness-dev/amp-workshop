/**
 * The friends list in Node, on a stand-in for the site's storage: adding, removing, invites and who
 * can see what. Run: npx esbuild scripts/ride/check_friend_list.ts --bundle --platform=node
 * --format=esm --outfile=/tmp/f.mjs && node /tmp/f.mjs
 */
import { onRequestGet, onRequestPost } from "../../functions/api/friends";
import { mintGUser, type Env } from "../../functions/lib";

let bad = 0;
const ok = (yes: boolean, what: string) => {
  if (!yes) bad++;
  console.log(`${yes ? "ok  " : "FAIL"} ${what}`);
};
const store = new Map<string, string>();
let writes = 0;
const env = {
  MEMBER_TOKEN: "test",
  AMP_DEV: { get: async (k: string) => store.get(k) ?? null, put: async (k: string, v: string) => (writes++, void store.set(k, v)), delete: async (k: string) => void store.delete(k), list: async () => ({ keys: [] }) },
} as unknown as Env;
interface View { code: string; error?: string; ok?: boolean; friends: { id: string; card: { name: string; gear: number; pic: string } }[]; invites: { id: string; name: string; map: string; room: string }[] }
const call = async (who: string, body: object | string) => {
  const cookie = who ? `ampguser=${await mintGUser(env, { email: `${who}@example.com`, name: who } as never)}` : "";
  const get = typeof body === "string";
  const request = new Request(`https://x.test/api/friends${get ? `?code=${body}` : ""}`, { method: get ? "GET" : "POST", headers: { cookie, ...(get ? {} : { "content-type": "application/json" }) }, body: get ? undefined : JSON.stringify(body) });
  const res = await (get ? onRequestGet : onRequestPost)({ request, env } as never);
  const text = await res.text();
  return { status: res.status, text, v: JSON.parse(text) as View };
};
const open = (who: string, card: object = { name: who, gear: 900 }) => call(who, { action: "open", card });

ok((await call("", { action: "open" })).status === 401 && (await call("", "ABCDEFGHJK")).status === 401, "signed out sees nothing");
const ann = (await open("ann", { name: "Ann<script>", gear: 1e9, pic: "data:image/jpeg;base64,xx", stats: { topMph: 9999 } })).v;
ok(ann.friends.length === 0 && ann.code.length === 10, "a new rider gets an empty list and a link");
const before = writes;
await open("ann", { name: "Ann<script>", gear: 1e9, pic: "data:image/jpeg;base64,xx", stats: { topMph: 9999 } });
ok(writes === before, "opening the list again writes nothing");
await open("bob");
const named = await call("bob", ann.code);
ok(named.status === 200 && (named.v as unknown as { name: string }).name === "Annscript", "the link names its owner, with the name cleaned");
const bob = await call("bob", { action: "add", code: ann.code, card: { name: "bob", gear: 900 } });
ok(bob.v.friends.length === 1 && bob.v.friends[0].card.gear === 0 && bob.v.friends[0].card.pic === "", "added from the link, with impossible numbers and own photos dropped");
ok((await open("ann")).v.friends[0]?.card.name === "bob", "the other rider has them too");
ok((await call("bob", { action: "add", code: ann.code, card: { name: "bob" } })).v.friends.length === 1, "adding twice changes nothing");
ok((await call("ann", { action: "add", code: ann.code, card: {} })).v.error === "self" && (await call("bob", { action: "add", code: "ZZZZZZZZZZ", card: {} })).v.error === "gone", "own link and dead links are refused");
ok(!/@|example/.test(bob.text) && ![...store.keys()].some((k) => k.startsWith("friends:") && bob.text.includes(k.slice(8))), "no email and no account key ever reaches the page");
const bobId = (await open("ann")).v.friends[0].id;
ok((await call("ann", { action: "invite", id: bobId, map: "drag", room: "ABC234" })).v.ok === true && (await open("bob")).v.invites[0]?.room === "ABC234", "an invite arrives");
ok((await call("ann", { action: "invite", id: bobId, map: "drag", room: "<b>" })).status === 400 && (await call("cat", { action: "invite", id: bobId, map: "drag", room: "ABC234" })).status === 404, "bad rooms and strangers can't invite");
const gone = await call("ann", { action: "remove", id: bobId });
ok(gone.v.friends.length === 0 && gone.v.code !== ann.code && (await open("bob")).v.friends.length === 0 && (await open("bob")).v.invites.length === 0, "removing works on both sides, and takes the invite with it");
ok((await call("bob", { action: "add", code: ann.code, card: {} })).v.error === "gone", "the old link no longer lets them back in");
const fresh = (await call("ann", { action: "renew" })).v.code;
await call("bob", { action: "add", code: fresh, card: { name: "bob" } });
await call("bob", { action: "forget" });
ok((await open("ann")).v.friends.length === 0 && ![...store.values()].some((v) => v.includes('"bob"')), "forgetting leaves nothing behind");
let last = 200;
for (let i = 0; i < 70; i++) last = (await call("dan", { action: "renew" })).status;
ok(last === 429, "a flood is turned away");
console.log(bad ? `${bad} FAIL` : "FRIEND LIST OK");
process.exit(bad ? 1 : 0);
