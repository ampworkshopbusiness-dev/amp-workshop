/** Riding over low cars and small rocks: npx esbuild scripts/ride/check_climb.ts --bundle --platform=node | node */
import { HOP, carPerch, climbs, lowCar, perchAt, rockPerch, type Perch } from "../../src/ride/climb";
import { createVerticalState, judgeLanding, rideGround, wallAhead } from "../../src/ride/rideModel";

let bad = 0;
const fail = (s: string) => (bad++, console.log("FAIL", s));
const car = (v: string, vx = 0) => carPerch("c", v, { x: 0, y: 0, z: 0, ax: 1, az: 0, vx });
const at = (p: Perch, x: number, z: number, fx: number, fz: number, speed: number, lifted = false, y = 0) => climbs(p, { x, y, z, fx, fz, speed, lifted });

for (const v of ["suv", "van", "pickup", "truck", "ambulance", "bus"]) if (lowCar(v)) fail(`${v} is too tall to climb`);
for (const v of ["sedan", "taxi", "police", "sports"]) {
  const p = car(v);
  if (!at(p, 3.8, 0, -1, 0, 8) || !at(p, -3.8, 0, 1, 0, 8)) fail(`${v}: can't climb the nose or tail`);
  if (at(p, 0, 2, 0, -1, 8)) fail(`${v}: climbs up the doors`);
  if (at(p, 3.8, 0, -1, 0, 16)) fail(`${v}: climbs at 36 mph with the front wheel down`);
  if (!at(p, 3.8, 0, -1, 0, 16, true)) fail(`${v}: a wheelie at 36 mph should get up`);
  if (at(car(v, 12), 3.8, 0, -1, 0, 8)) fail(`${v}: climbs a car coming at it`);
  for (const dir of [1, -1])
    for (const mps of [2, 4, 6, 9, 13]) {
      let x = -5 * dir;
      let vert = createVerticalState(0);
      let [top, worst, stuck] = [0, 0, false];
      const h = (a: number, b: number) => Math.max(0, perchAt(p, a, b) ?? 0);
      for (let i = 0; i < 900 && (x * dir < 9 || !vert.grounded); i++) {
        const dt = 1 / 60;
        if (wallAhead({ x, z: 0 }, dir, 0, mps * dt + 0.45, vert.y, h)) { stuck = true; break; }
        const r = rideGround({ x, z: 0 }, { x: x + dir * mps * dt, z: 0 }, vert, h, dt, mps, 0);
        x += dir * mps * dt;
        vert = !r.state.grounded && r.state.vy > HOP ? { ...r.state, vy: HOP } : r.state;
        top = Math.max(top, vert.y);
        worst = Math.max(worst, r.landing);
      }
      if (stuck) fail(`${v} at ${mps} m/s: stopped by a wall at ${x.toFixed(1)}`);
      if (top > 2.6) fail(`${v} at ${mps} m/s: thrown ${top.toFixed(1)} m up`);
      if (top < 0.8) fail(`${v} at ${mps} m/s: never got up`);
      if (judgeLanding(0, 0, worst) !== "ok") fail(`${v} at ${mps} m/s: comes down too hard, ${worst.toFixed(1)}`);
      if (v === "sedan" && dir > 0) console.log(`over a sedan at ${Math.round(mps * 2.237)} mph: up to ${top.toFixed(2)} m, lands at ${worst.toFixed(1)} m/s`);
    }
}
for (const [r, tall] of [[0.3, 0.45], [0.6, 0.6]]) {
  const p = rockPerch(0, 0, 0, r, tall)!;
  if (!at(p, -1.2, 0, 1, 0, 6)) fail(`rock ${tall}: can't roll over it`);
  if (wallAhead({ x: -1.5, z: 0 }, 1, 0, 1.5, 0, (a, b) => perchAt(p, a, b) ?? 0)) fail(`rock ${tall}: too steep`);
}
if (rockPerch(0, 0, 0, 1, 0.9)) fail("a boulder should stop the bike");
console.log(bad ? `${bad} FAILED` : "CLIMB OK");
process.exit(bad ? 1 : 0);
