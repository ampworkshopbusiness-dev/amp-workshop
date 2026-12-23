/**
 * Replays hundreds of auctions in Node: the crowd behaves, coins are never lost or doubled, and
 * the race loot odds add up. Run: npx esbuild scripts/ride/check_auction.ts --bundle
 * --platform=node --format=esm --outfile=/tmp/a.mjs && node /tmp/a.mjs
 */
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
const { LOTS, SLOT_MS, lastResult, lotOf, nextBid, placeBid, saleOf, settleAuction } = await import("../../src/lib/auction");
const { earnCoins } = await import("../../src/lib/wallet");
const { LAP_CHOICES, RACE_CHANCES, TIERS, raceChances } = await import("../../src/config/junkyard");
const { MYTHIC, partGoal } = await import("../../src/config/parts");
const { PRIZES, prizesAt, rollPrize } = await import("../../src/lib/junk");
const { BUILD_DEFAULTS, planBuild } = await import("../../src/lib/buildModel");
const { mythicControllers, mythicMotors, mythicPacks } = await import("../../src/data/mythics");
const { rideSpec } = await import("../../src/ride/rideModel");
let bad = 0;
const ok = (yes: boolean, what: string) => {
  if (!yes) bad++;
  console.log(`${yes ? "ok  " : "FAIL"} ${what}`);
};
const purse = () => (JSON.parse(store.get("amp.coins") ?? "{}") as { earned?: number }).earned ?? 0;
const owned = () => (JSON.parse(store.get("amp.coins") ?? "{}") as { skins?: string[] }).skins ?? [];

ok(LOTS.length === 12 && LOTS.every((l) => l.value > 0) && Object.keys(MYTHIC).length === 12, "twelve lots, all with a value");
ok(Object.keys(MYTHIC).every((id) => partGoal(id) === Infinity), "no mythic part can be earned any other way");
ok(PRIZES.every((p) => !(p.id in MYTHIC)), "no mythic part in the spins");
let sums = true;
for (const m of mythicMotors)
  for (const c of mythicControllers)
    for (const b of mythicPacks) {
      const choices = { ...BUILD_DEFAULTS, motorId: m.id, controllerId: c.id, batteryId: b.id, series: b.series, ampHours: b.ampHours };
      const flat = JSON.stringify([planBuild(choices), rideSpec(choices)], (_, v) => (Number.isNaN(v) ? "BAD" : v));
      if (flat.includes('"BAD"') || rideSpec(choices).topSpeedMph < 60) sums = false;
    }
ok(sums, "all 64 mythic builds work out, with no broken numbers");
const S0 = 5_900_000 - (5_900_000 % 12);
ok(new Set(Array.from({ length: 12 }, (_, i) => lotOf(S0 + i).part)).size === 12, "every part comes up once an hour");

const shares: number[] = [];
let steady = true;
let counts = 0;
for (let s = S0; s < S0 + 600; s++) {
  const full = saleOf(s, [], Infinity);
  for (let i = 1; i < full.bids.length; i++) if (full.bids[i].amount <= full.bids[i - 1].amount || full.bids[i].who === full.bids[i - 1].who || full.bids[i].at <= full.bids[i - 1].at) steady = false;
  const half = saleOf(s, [], 140);
  if (JSON.stringify(half.bids) !== JSON.stringify(full.bids.filter((b) => b.at <= 140))) steady = false;
  if (full.end > 296 || !full.over) steady = false;
  counts += full.bids.length;
  shares.push(full.price / lotOf(s).value);
}
shares.sort((a, b) => a - b);
ok(steady, "bids only climb, nobody outbids themselves, and a replay matches");
ok(shares[0] > 0.3 && shares[599] < 1.6, `ends at ${Math.round(shares[0] * 100)}% to ${Math.round(shares[599] * 100)}% of value, half above ${Math.round(shares[300] * 100)}%, ${(counts / 600).toFixed(0)} bids a sale`);

/* A bidder with a fixed limit, checking the page every second. */
let [won, lost, paid, leaks, late] = [0, 0, 0, 0, 0];
for (let s = S0; s < S0 + 240; s++) {
  store.delete("amp.auction");
  earnCoins(20000 - purse());
  const lot = lotOf(s);
  const limit = lot.value * (0.6 + (s % 9) / 10);
  const mine: { at: number; amount: number }[] = [];
  const start = purse();
  for (let t = 1; t < 299; t++) {
    const now = s * SLOT_MS + t * 1000;
    settleAuction(now);
    const sale = saleOf(s, mine, t);
    if (sale.over || sale.leader?.who === null) continue;
    const want = nextBid(lot, sale.price);
    if ((s % 2 ? t > 5 : t > 268) && want <= limit && placeBid(want, now)) mine.push({ at: t, amount: want });
  }
  settleAuction((s + 1) * SLOT_MS + 5000);
  settleAuction((s + 1) * SLOT_MS + 9000);
  const r = lastResult();
  if (r?.won) {
    won++;
    paid += (start - purse()) / lot.value;
    if (start - purse() !== r.price || !owned().includes(lot.part)) leaks++;
    if (!(s % 2)) late++;
  } else {
    lost++;
    if (purse() !== start) leaks++;
  }
}
ok(leaks === 0, `240 sales played: ${won} won (${late} by bidding only at the end), ${lost} lost, coins exact every time`);
ok(won > 40 && lost > 40, `a win costs ${Math.round((100 * paid) / won)}% of value on average`);
store.delete("amp.auction");
earnCoins(100 - purse());
ok(!placeBid(5000, S0 * SLOT_MS + 9000) && purse() === 100, "a bid the purse cannot cover is refused");

for (const place of [1, 2, 3, 4, 5]) {
  let was = 0;
  for (const laps of LAP_CHOICES) {
    const c = raceChances(place, laps);
    const good = c.rare + c.epic + c.legendary;
    ok(Math.abs(TIERS.reduce((n, t) => n + c[t.id], 0) - 100) < 1e-6 && Object.values(c).every((v) => v > 0) && good > was, `place ${place}, ${laps} laps: ${TIERS.map((t) => c[t.id].toFixed(1)).join(" / ")}`);
    was = good;
  }
}
for (const [place, c] of Object.entries(RACE_CHANCES)) ok(Math.abs(TIERS.reduce((n, t) => n + c[t.id], 0) - 100) < 1e-9, `race loot chances for ${place} add up to 100%`);
const avg = (n: number) => {
  const list = prizesAt(RACE_CHANCES[n as 1]);
  let sum = 0;
  for (let i = 0; i < 40000; i++) sum += rollPrize(Math.random, list).coins;
  return sum / 40000;
};
const pay = [1, 2, 3, 4, 5].map(avg);
ok(pay.every((v, i) => !i || v < pay[i - 1]), `better places roll better: ${pay.map((v) => v.toFixed(0)).join(", ")} coins on average if salvaged`);
console.log(bad ? `${bad} FAILED` : "ALL OK");
process.exit(bad ? 1 : 0);
