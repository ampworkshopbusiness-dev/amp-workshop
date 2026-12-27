/** Police chases, run without a browser: getting away, getting caught, and never driving off the rider's own line. */
import { CHASE_S, createChase, type ChaseEvent } from "../../src/ride/city/police";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const DT = 1 / 60;
/** Rides round city blocks at `mps`, then does whatever `after` says. */
function ride(top: number, mps: (t: number) => number, crashAt = Infinity) {
  const c = createChase();
  const said: ChaseEvent[] = [];
  let [x, z, dir, leg] = [0, 0, 0, 0];
  let worst = 0;
  let cars = 0;
  let closest = Infinity;
  const line: [number, number][] = [];
  let end = -1;
  for (let t = 0; t < 120 && end < 0; t += DT) {
    const v = mps(t);
    leg += v * DT;
    if (leg > 128) [leg, dir] = [0, (dir + (Math.floor(t) % 3 ? 1 : 3)) % 4];
    x += [0, 1, 0, -1][dir] * v * DT;
    z += [-1, 0, 1, 0][dir] * v * DT;
    line.push([x, z]);
    const e = c.step(DT, { x, y: 0, z, speed: v, top, crashed: t > crashAt });
    if (e) said.push(e);
    if (c.ready()) (c.start(), said.push("start"));
    for (const u of c.cars()) {
      worst = Math.max(worst, Math.min(...line.slice(-1800).map(([a, b]) => Math.hypot(a - u.x, b - u.z))));
      closest = Math.min(closest, Math.hypot(u.x - x, u.z - z));
    }
    cars = Math.max(cars, c.cars().length);
    if (e === "lost" || e === "busted") end = t;
  }
  return { said, worst, cars, closest, end };
}
const flat = ride(28, () => 27);
ok(flat.said.at(-1) === "lost", `flat out round the blocks gets away after ${flat.end.toFixed(0)} s (${flat.cars} cars)`);
ok(flat.worst < 1.6, `the cars stay on the rider's line, ${flat.worst.toFixed(2)} m off at most`);
const slow = ride(28, (t) => (t < 25 ? 20 : 0));
ok(slow.said.at(-1) === "busted", `stopping gets you caught (${slow.end.toFixed(0)} s)`);
ok(slow.closest > 3.6, `a car never drives into the back of the bike: ${slow.closest.toFixed(1)} m`);
const starter = ride(12.5, () => 12);
ok(starter.said.includes("start") && starter.end <= 13 + CHASE_S + 8, `a 28 mph starter bike can be chased too, and ends it: ${starter.said.at(-1)}`);
const down = ride(28, () => 24, 40);
ok(down.said.at(-1) === "busted", "crashing in front of them gets you caught");
console.log(bad ? `POLICE: ${bad} FAILED` : "POLICE: ALL OK");
process.exit(bad ? 1 : 0);
