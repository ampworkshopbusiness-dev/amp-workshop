/**
 * The owner's "What's new" list in Node, on a stand-in for the site's storage.
 * Run: npx esbuild scripts/check-events.ts --bundle --platform=node --format=esm --outfile=/tmp/e.mjs && node /tmp/e.mjs
 */
import { tellOwner } from "../functions/alert";
import { onRequestGet } from "../functions/api/log";
import type { Env } from "../functions/lib";
import { rowsFrom } from "../src/dev/NewsTab";

let bad = 0;
const ok = (yes: boolean, what: string) => {
  if (!yes) bad++;
  console.log(`${yes ? "ok  " : "FAIL"} ${what}`);
};
const store = new Map<string, string>();
const env = {
  DEV_TOKEN: "test-token",
  AMP_DEV: {
    get: async (k: string) => store.get(k) ?? null,
    put: async (k: string, v: string) => void store.set(k, v),
    delete: async (k: string) => void store.delete(k),
    list: async ({ prefix = "", limit = 1000 }) => ({ keys: [...store.keys()].filter((k) => k.startsWith(prefix)).sort().slice(0, limit).map((name) => ({ name })) }),
  },
} as unknown as Env;
const jobs: Promise<unknown>[] = [];
const visit = { env, request: new Request("https://x.test/"), waitUntil: (j: Promise<unknown>) => void jobs.push(j) };
const tell = async (...a: [Parameters<typeof tellOwner>[1], string, [string, string][]]) => {
  tellOwner(visit, ...a);
  await Promise.all(jobs);
  await new Promise((r) => setTimeout(r, 3));
};
await tell("signup", "New account", [["Name", "Sam"], ["Email", "sam@example.com"], ["Member", "Not yet"]]);
await tell("message", "New message from a rider", [["Message", "x".repeat(900)], ["Place", ""]]);
await tell("", "Someone started a checkout", []);
const keys = [...store.keys()].filter((k) => k.startsWith("event:"));
ok(keys.length === 2, "kept with email off, and a checkout is not written twice");

const now = Date.now();
store.set("pay:co:1", JSON.stringify({ id: "1", at: now - 9e6, plan: "monthly", status: "opened", expiresAt: now - 1e6 }));
store.set("pay:co:2", JSON.stringify({ id: "2", at: now - 5e6, plan: "yearly", status: "paid", paidAt: now - 4e6, email: "kim@example.com", amount: 9900 }));
store.set("lead:1", JSON.stringify({ id: "1", at: now - 3e6, contact: "408-555-0100", bike: "Fat tire bike", zip: "95014", message: "Cuts out", page: "/" }));
const ask = (headers: Record<string, string>) => onRequestGet({ request: new Request("https://x.test/api/log", { headers }), env } as never);
ok((await ask({})).status !== 200, "a stranger cannot read the list");
const header = ["x-dev-token", "authorization"].map((h) => ({ [h]: h === "authorization" ? "Bearer test-token" : "test-token" }));
let res = await ask(header[0]);
if (res.status !== 200) res = await ask(header[1]);
const log = (await res.json()) as Parameters<typeof rowsFrom>[0];
const rows = rowsFrom(log);
ok(rows.length === 5 && rows.every((r, i) => !i || rows[i - 1].at >= r.at), "one list, newest first");
ok(rows[0].lines[0].length === 300, "long messages are cut");
ok(rows.some((r) => r.title === "Sam made an account" && r.reach === "sam@example.com"), "a new account reads as a sentence");
ok(rows.some((r) => r.tag === "Left checkout") && rows.some((r) => r.title === "kim@example.com paid $99.00 for a yearly membership"), "left and paid checkouts are told apart");
for (let i = 0; i < 260; i++) await tell("message", "flood", []);
ok([...store.keys()].filter((k) => k.startsWith("event:")).length === 200, "a flood stops at 200 rows a day");
console.log(bad ? `${bad} FAILED` : "EVENTS OK");
process.exit(bad ? 1 : 0);
