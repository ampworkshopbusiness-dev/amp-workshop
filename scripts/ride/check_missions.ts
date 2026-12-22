/**
 * City coins, jobs and objectives, run without a browser: every coin and stop is somewhere a
 * bike can reach, jobs can be finished in time, and the objective list moves on.
 *   npx esbuild scripts/ride/check_missions.ts --bundle --platform=node --format=esm --outfile=/tmp/m.mjs && node /tmp/m.mjs
 */
import { COINS, STOPS, createMissions, objectivesFor } from "../../src/ride/city/missions";
import { CITY_BOUND, collidesAt } from "../../src/ride/city/layout";

let bad = 0;
const check = (name: string, ok: boolean, note = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${note ? ` (${note})` : ""}`);
};
const under = COINS.filter((c) => c.y < -3).length;
check("coins on the streets and in the tunnels", COINS.length > 300 && under > 60, `${COINS.length}, ${under} underground`);
check("every coin can be reached", COINS.every((c) => Math.abs(c.x) < CITY_BOUND && Math.abs(c.z) < CITY_BOUND && !collidesAt(c.x, c.z, 0.8, c.y)));
check("a stop for every landmark", STOPS.length === 10, STOPS.map((s) => s.name).join(", "));

/* Rides straight along the streets to each stop at a steady share of the bike's top speed. */
const run = (share: number) => {
  let seed = 5;
  const m = createMissions({ topMps: 12.5, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647 });
  const at = { x: 16, y: 0, z: 64 };
  const got = { delivered: 0, late: 0, objective: 0, coin: 0, picked: 0 };
  for (let t = 0; t < 3600; t += 0.1) {
    const to = m.target();
    const step = 12.5 * share * 0.1;
    if (to) {
      if (Math.abs(to.x - at.x) > 1) at.x += Math.sign(to.x - at.x) * step;
      else if (Math.abs(to.z - at.z) > 1) at.z += Math.sign(to.z - at.z) * step;
    }
    for (const e of m.step({ dt: 0.1, ...at, speed: step / 0.1, wheelie: t % 20 < 6, stoppie: t % 30 < 3, slide: t % 25 < 3, air: t % 15 < 2 })) got[e.kind]++;
  }
  return { ...got, round: m.save().round };
};
const quick = run(0.7);
const slow = run(0.3);
check("a steady ride delivers on time", quick.delivered > 20 && quick.late === 0, JSON.stringify(quick));
check("dawdling misses the deadline", slow.late > slow.delivered, JSON.stringify(slow));
check("objectives pay out", quick.objective >= 8);
check("goals grow each round", objectivesFor(1)[0].goal > objectivesFor(0)[0].goal);
process.exit(bad ? 1 : 0);
