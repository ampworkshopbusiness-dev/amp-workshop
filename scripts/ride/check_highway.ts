/** Highway traffic, run without a browser: cars stay on the raised road, keep off each other, and stop behind a rider in their lane. */
import { createHighway } from "../../src/ride/city/highway";
import { skywayAt } from "../../src/ride/city/skyway";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const h = createHighway();
const far = { x: 9999, y: 0, z: 0 };
let [off, near, moved] = [0, Infinity, 0];
for (let t = 0; t < 400; t += 1 / 30) {
  h.step(1 / 30, far);
  for (const [i, c] of h.cars.entries()) {
    const y = skywayAt(c.x, c.z, c.y + 0.2);
    if (y === null || Math.abs(y - c.y) > 0.25) off++;
    moved += c.speed / 30;
    for (const o of h.cars.slice(i + 1)) if (Math.abs(o.y - c.y) < 3 && Math.cos(o.yaw - c.yaw) > 0) near = Math.min(near, Math.hypot(o.x - c.x, o.z - c.z) - o.halfLen - c.halfLen);
  }
}
ok(h.cars.length <= 20, `${h.cars.length} cars, light traffic`);
ok(off === 0, `every car on the road surface the whole time (${off} times off it)`);
ok(near > 0.5, `never into each other: closest ${near.toFixed(1)} m`);
ok(moved / h.cars.length > 5000, `they keep moving: ${(moved / h.cars.length / 400).toFixed(1)} m/s on average`);
const c = h.cars[0];
const rider = { x: c.x + Math.sin(c.yaw) * 45, y: c.y, z: c.z - Math.cos(c.yaw) * 45 };
let gap = Infinity;
for (let t = 0; t < 12; t += 1 / 60) {
  h.step(1 / 60, rider);
  gap = Math.min(gap, Math.hypot(rider.x - c.x, rider.z - c.z) - c.halfLen);
}
ok(c.speed < 0.2 && gap > 1.5, `stops behind a bike parked in its lane, ${gap.toFixed(1)} m short`);
process.exit(bad ? 1 : 0);
