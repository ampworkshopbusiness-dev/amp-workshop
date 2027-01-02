/** The locals on the coast road: in their lane, clear of each other and of a stopped rider, round at each end, and gone for a race. */
import * as T from "three";
import type { CarKit } from "../../src/ride/city/cars";
import { createCoastTraffic, TURNS } from "../../src/ride/drag/traffic";
import { bend, HALF_WIDTH, LANE_X, rise } from "../../src/ride/drag/layout";

let bad = 0;
const check = (name: string, ok: boolean, note = "") => {
  if (!ok) bad++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${note ? ` (${note})` : ""}`);
};
const kit = { fleet: () => ({ begin() {}, add() {}, end() {} }) } as unknown as CarKit;
const make = () => createCoastTraffic(T, new T.Group(), kit, (_x, z) => rise(z));

for (const [name, from, speed] of [["standing at the line", 0, 0], ["riding out", 0, 24], ["stopped halfway", 2800, 0], ["at the far end", 5560, 0], ["riding back", 5500, -24]] as const) {
  const t = make();
  let [now, me, off, close, hit, jump, seen, turns] = [0, from as number, 0, 1e9, 1e9, 0, 0, 0];
  const last = t.cars.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, turning: false }));
  for (let i = 0; i < 60 * 240; i++) {
    now += 1 / 60;
    me = Math.max(0, Math.min(5560, me + speed / 60));
    const [x, z] = [bend(-me) + LANE_X, -me];
    t.step(x, z, now, false);
    if (i < 120) {
      t.cars.forEach((c, k) => (last[k] = { x: c.x, z: c.z, yaw: c.yaw, turning: false }));
      continue;
    }
    t.cars.forEach((c, k) => {
      off = Math.max(off, Math.abs(c.x - bend(c.z)) + 0.95);
      const far = Math.hypot(c.x - last[k].x, c.z - last[k].z);
      /* Coming back in from the haze is the only jump there is. */
      if (Math.abs(-c.z - me) < 560 && Math.abs(-last[k].z - me) < 560) jump = Math.max(jump, far, Math.abs(Math.sin((c.yaw - last[k].yaw) / 2)) * 4);
      if (c.turn !== null && !last[k].turning) turns++;
      if (Math.hypot(c.x - x, c.z - z) < 400) seen++;
      if (!speed) hit = Math.min(hit, Math.hypot(c.x - x, c.z - z));
      for (const o of t.cars) if (o.id > c.id) close = Math.min(close, Math.hypot(c.x - o.x, c.z - o.z));
    });
    t.cars.forEach((c, k) => (last[k] = { x: c.x, z: c.z, yaw: c.yaw, turning: c.turn !== null }));
  }
  check(`${name}: on the pavement`, off < HALF_WIDTH, off.toFixed(1));
  check(`${name}: nobody overlaps`, close > 3, close.toFixed(1));
  check(`${name}: nothing jumps in sight`, jump < 0.6, jump.toFixed(2));
  check(`${name}: some cars about`, seen / (60 * 238) > 0.8, `${(seen / (60 * 238)).toFixed(1)} within 400 m, ${turns} turns`);
  if (!speed) check(`${name}: a stopped rider is left alone`, hit > 3, hit.toFixed(1));
}
{
  const t = make();
  t.step(LANE_X, 0, 0, false);
  t.setDensity(0);
  t.step(LANE_X, 0, 0.02, false);
  check("a race has the road to itself", t.near(0, -2000, 6000).length === 0);
  t.setDensity(1);
  t.step(LANE_X, 0, 0.04, false);
  check("and they come back clear of the rider", t.cars.every((c) => c.on && Math.abs(-c.z) > 60) && t.cars.every((c) => -c.z > TURNS[0] && -c.z < TURNS[1]));
  /* A friend's page shows the same cars. */
  const u = make();
  let worst = 0;
  for (let i = 0; i < 3600; i++) {
    const now = 1 + i / 60;
    t.step(LANE_X, 0, now, false);
    u.follow(t.share(), 0);
    u.step(LANE_X, 0, now, false);
    if (i > 300) t.cars.forEach((c, k) => (worst = Math.max(worst, Math.abs(c.s) < 560 ? Math.hypot(c.x - u.cars[k].x, c.z - u.cars[k].z) : 0)));
  }
  check("a friend sees them in the same place", worst < 2.5, worst.toFixed(2));
}
process.exit(bad ? 1 : 0);
