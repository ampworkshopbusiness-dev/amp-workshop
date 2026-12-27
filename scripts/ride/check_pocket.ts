/** Net worth across devices: coins, items and sales end up the same everywhere, whoever signs in. */
import { sumPockets, cleanPocket, syncPocket, type DevicePocket } from "../../functions/pocket";
import { NO_LINKS, linkUp, takeIn, type Links, type Pocket } from "../../src/lib/pocketSync";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const server: Record<string, Record<string, DevicePocket>> = {};
let clock = 1000;
let made = 0;
class Phone {
  links: Links = NO_LINKS;
  p: Pocket = { earned: 0, skins: [], sold: [] };
  earn = (n: number) => (this.p = { ...this.p, earned: this.p.earned + n });
  win = (id: string) => (this.p = { ...this.p, skins: [...this.p.skins, id] });
  sell = (id: string, n: number) => (this.p = { earned: this.p.earned + n, skins: this.p.skins.filter((s) => s !== id), sold: [...this.p.sold, id] });
  /** `lost`: the answer never arrives. `during`: earned while waiting. */
  sync(who: string, lost = false, during = 0) {
    clock += 10;
    const sent = this.p;
    this.links = linkUp(this.links, sent, who, clock, () => `device${++made}xxxxxx`);
    const { device, n, log } = this.links.of[who];
    (server[who] ??= {})[device] = cleanPocket(JSON.parse(JSON.stringify({ n, log })), clock);
    this.earn(during);
    if (lost) return;
    const next = takeIn(this.links, this.p, sent, sumPockets(Object.values(server[who])));
    this.links = next.links;
    this.p = next.pocket;
  }
}
const [a, b] = [new Phone(), new Phone()];
a.earn(500);
a.win("m-5000");
a.sync("ann");
b.earn(100);
b.win("b-20");
b.sync("ann");
a.sync("ann");
ok(a.p.earned === 600 && b.p.earned === 600 && a.p.skins.join() === "b-20,m-5000", "what was earned signed out joins the account, and both phones match");
a.earn(-250);
a.sync("ann");
b.earn(40);
b.sync("ann");
a.sync("ann");
ok(a.p.earned === 390 && b.p.earned === 390, "spending on one phone and earning on the other both count, once");
a.earn(10);
a.sync("ann", true);
a.sync("ann", true, 5);
a.sync("ann");
ok(a.p.earned === 405, "a lost answer never counts anything twice, and coins earned while waiting stay");
a.sell("m-5000", 140);
a.sync("ann");
b.sync("ann");
ok(!b.p.skins.includes("m-5000") && b.p.earned === 545 && b.p.sold.includes("m-5000"), "a sale takes the item off every phone and pays once");
b.win("m-5000");
b.sync("ann");
a.sync("ann");
ok(a.p.skins.includes("m-5000"), "won again, it is back everywhere");
/* Someone else on Ann's phone. */
a.earn(20);
a.sync("bob");
ok(a.p.earned === 20 && a.p.skins.length === 0, `another account on the same phone gets only what was picked up since (${a.p.earned})`);
a.earn(7);
a.sync("ann");
ok(a.p.earned === 552 && a.p.skins.includes("b-20"), "and the first account comes back whole");
b.sync("ann");
ok(b.p.earned === 552, "both phones still agree");
const junk = cleanPocket({ n: 1e99, log: { "m-5000": 9e15, nope: 5, "__proto__": 3, "b-20": "x" } }, 5000);
ok(junk.n === 20_000_000 && junk.log["m-5000"] === 5000 && Object.keys(junk.log).length === 1, "made-up numbers and names are cut down to size");
ok(sumPockets([cleanPocket({ n: -50 }, 1)]).earned === 0, "an account never goes below zero");
/* The real thing against a stand-in store: it writes only when something changed, and stops at 40 devices. */
const kv = new Map<string, string>();
let writes = 0;
const env = { AMP_DEV: {
  get: async (k: string) => kv.get(k) ?? null,
  put: async (k: string, v: string) => void (writes++, kv.set(k, v)),
  list: async ({ prefix, limit }: { prefix: string; limit: number }) => ({ keys: [...kv.keys()].filter((k) => k.startsWith(prefix)).slice(0, limit).map((name) => ({ name })) }),
} } as unknown as Parameters<typeof syncPocket>[0];
await syncPocket(env, "acct", "phone1phone1", { n: 100, log: { "m-5000": 5 } });
await syncPocket(env, "acct", "phone1phone1", { n: 100, log: { "m-5000": 5 } });
const both = await syncPocket(env, "acct", "phone2phone2", { n: 50, log: {} });
const other = await syncPocket(env, "acct2", "phone1phone1", { n: 7, log: {} });
ok(both?.earned === 150 && both.skins.join() === "m-5000" && other?.earned === 7 && writes === 3, `the store adds up, keeps accounts apart, and writes only on change (${writes} writes)`);
for (let i = 0; i < 45; i++) await syncPocket(env, "acct", `extra${String(i).padStart(8, "0")}`, { n: 1, log: {} });
ok([...kv.keys()].filter((k) => k.startsWith("coins:acct:dev:")).length === 40, "no more than 40 devices for one account");
console.log(bad ? `POCKET: ${bad} FAILED` : "POCKET: ALL OK");
process.exit(bad ? 1 : 0);
