/**
 * Blueprints in Node: every way to earn and spend them pays exactly once, the boss is beatable, and
 * the race loot odds add up. Run: npx esbuild scripts/ride/check_builder.ts --bundle
 * --platform=node --format=esm --outfile=/tmp/a.mjs && node /tmp/a.mjs
 */
const store = new Map<string, string>();
Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
const { LOTS } = await import("../../src/lib/blueprints");
const { earnCoins } = await import("../../src/lib/wallet");
const { LAP_CHOICES, RACE_CHANCES, TIERS, luckyChances, raceChances } = await import("../../src/config/junkyard");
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

ok(LOTS.length === 12 && LOTS.every((l) => l.value > 0) && Object.keys(MYTHIC).length === 12, "twelve parts, all with a value");
ok(Object.keys(MYTHIC).every((id) => partGoal(id) === Infinity), "city goals never hand over a mythic part");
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
const { badgePrints, beatBoss, bossBeaten, bossOf, buildPart, closeAuction, earnPrints, streakPrints } = await import("../../src/lib/blueprints");
const { NO_STATS } = await import("../../src/config/rating");
const prints = () => (JSON.parse(store.get("amp.blueprints") ?? "{}") as { have?: number }).have ?? 0;
ok(LOTS.every((x) => LOTS.every((y) => x.value <= y.value || x.prints > y.prints)), `better parts take more blueprints: ${LOTS.map((l) => `${l.part} ${l.prints}+${l.fee}`).join(", ")}`);
ok(!buildPart(LOTS[0]) && owned().length === 0, "nothing is built without blueprints");
ok([1, 2, 3, 4].map(() => earnPrints("road", "2027-01-01")).join() === "2,2,1,0" && earnPrints("laps", "2027-01-02") === 1, "repeat rides stop at five a day and start again the next");
ok(beatBoss("2027-01-01") === 3 && beatBoss("2027-01-01") === 0 && bossBeaten("2027-01-01") && !bossBeaten("2027-01-02"), "the boss pays once a day");
ok(streakPrints(6, "2027-01-06") === 0 && streakPrints(7, "2027-01-07") === 3 && streakPrints(7, "2027-01-07") === 0 && streakPrints(14, "2027-01-14") === 3, "a streak pays every seventh day, once");
ok(badgePrints(NO_STATS) === 0 && badgePrints({ ...NO_STATS, wins: 1e6 }) === 2 && badgePrints({ ...NO_STATS, wins: 1e6 }) === 0, "a red badge pays once");
{
  const week = ["2027-01-01", "2027-01-02", "2027-01-03"].map((d) => bossOf(d));
  ok(week.every((b) => b.map === "circuit") && new Set(week.map((b) => b.who)).size === 3, "a new boss each day, always on the race circuit");
}
while (prints() < LOTS[0].prints) beatBoss(`d${prints()}`);
const had = prints();
ok(!buildPart(LOTS[0]) && prints() === had, "short on coins keeps the blueprints");
earnCoins(1000);
ok(buildPart(LOTS[0]) && prints() === had - LOTS[0].prints && purse() === 1000 - LOTS[0].fee && owned().includes(LOTS[0].part), "a build takes exactly its price and hands over the part");
const before = purse();
store.set("amp.auction", JSON.stringify({ slot: 1, bids: [], held: 700 }));
closeAuction();
closeAuction();
ok(purse() === before + 700, "coins held by an old auction bid come back once");

/* The boss on each track, against the field it leads and a rider on the racing line. */
const { DIRT } = await import("../../src/ride/course/layout");
const { CIRCUIT } = await import("../../src/ride/circuit/layout");
const { createRivals, stepRivals } = await import("../../src/ride/course/rivals");
const { newDragBoss, stepDragRival } = await import("../../src/ride/drag/layout");
const spec = rideSpec(BUILD_DEFAULTS);
for (const [name, track] of [["dirt", DIRT], ["circuit", CIRCUIT]] as const) {
  let firsts = 0;
  let mean = 0;
  const ride = (boss: boolean) => {
    const field = createRivals(Math.random, 1, track, boss, 0, Math.floor(Math.random() * 6));
    for (let t = 0; t < 400 && field.some((r) => r.finish === null); t += 1 / 30) stepRivals(field, spec, { s: field[0].s, d: 40, speed: field[0].speed }, t, 1 / 30, track);
    return field.map((r) => r.finish ?? 999);
  };
  if (createRivals(Math.random, 1, track, true).length !== 1 || createRivals(Math.random, 1, track).length !== 4) ok(false, `${name}: the boss races alone, everyone else four at a time`);
  if (new Set(Array.from({ length: 9 }, () => createRivals(Math.random, 1, track, true, 0, 20813)[0].who)).size !== 1) ok(false, `${name}: a rematch is against the same bike`);
  for (let race = 0; race < 12; race++) {
    const [boss] = ride(true);
    mean += boss / 12;
    if (Math.min(...ride(false)) > boss) firsts++;
  }
  ok(firsts >= 4 && Number.isFinite(mean) && mean < 300, `${name}: the boss laps in ${mean.toFixed(1)} s and would beat a full field ${firsts} times in 12`);
}
{
  const r = newDragBoss(402.34, { ...spec, gear: 200 });
  for (let t = 0; t < 120 && r.finish === null; t += 1 / 60) stepDragRival(r, 402.34, t, 1 / 60);
  ok(r.finish !== null, `drag boss on the starter bike's pace: ${r.finish?.toFixed(2)} s, ${r.topMph} mph`);
}

ok(beatBoss("2027-02-01", 2) === 5, "a boss beaten on the hardest track pays 5");
for (const hard of [0, 1, 2, 3, 4]) for (const place of [1, 2, 3, 4, 5]) {
  let was = hard ? (({ rare, epic, legendary }) => rare + epic + legendary)(raceChances(place, 1, hard - 1)) : 0;
  for (const laps of LAP_CHOICES) {
    const c = raceChances(place, laps, hard);
    const good = c.rare + c.epic + c.legendary;
    ok(Math.abs(TIERS.reduce((n, t) => n + c[t.id], 0) - 100) < 1e-6 && Object.values(c).every((v) => v > 0) && (good > was || good > 94.8), `difficulty ${hard}, place ${place}, ${laps} laps: ${TIERS.map((t) => c[t.id].toFixed(1)).join(" / ")}`);
    was = good;
  }
}
for (const [place, c] of Object.entries(RACE_CHANCES)) ok(Math.abs(TIERS.reduce((n, t) => n + c[t.id], 0) - 100) < 1e-9, `race loot chances for ${place} add up to 100%`);
for (const luck of [1, 10, 100]) {
  const c = luckyChances(RACE_CHANCES[1], luck)!;
  const base = RACE_CHANCES[1];
  ok(Math.abs(TIERS.reduce((n, t) => n + c[t.id], 0) - 100) < 1e-9 && Math.abs(c.legendary / c.common / (base.legendary / base.common) - luck) < 1e-6, `loot slider at ${luck}x: legendary ${c.legendary.toFixed(1)}%, and it adds up to 100%`);
}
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
