/**
 * Rides the real city height map and course with the real physics.
 *
 *   npx esbuild scripts/ride/check_physics.ts --bundle --platform=node --format=esm --outfile=<tmp>/physics.mjs && node <tmp>/physics.mjs
 *
 * Fails when a bump stops launching the bike, when a ramp can be entered through its back or
 * side, when holding the throttle holds a wheelie, when the tunnel is blocked, when a freeway
 * ramp comes down in a live street, or when the computer racers cannot finish.
 */
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as L from "../../src/ride/city/layout";
import * as C from "../../src/ride/course/layout";
import { createRivals, stepRivals } from "../../src/ride/course/rivals";
import * as M from "../../src/ride/rideModel";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(pass ? "ok  " : "FAIL", what);
};

/** Ride straight for `len` metres. Stops at a wall, the way the game does. */
function ride(x: number, z: number, dx: number, dz: number, len: number, v: number, throttle = 0.6, brake = 0, fps = 60) {
  const dt = 1 / fps;
  let vert = M.createVerticalState(L.heightAtPoint(x, z, 0.6));
  let tip: M.Tip = { angle: 0, rate: 0 };
  let air = 0;
  let high = 0;
  let minTip = 0;
  let maxTip = 0;
  let step = 0;
  const ends: string[] = [];
  for (let d = 0; d < len; d += v * dt) {
    const h: M.HeightAt = (a, b) => (L.lowDeckAt(a, b, vert.y) ? vert.y + 4 : L.heightAtPoint(a, b, vert.y + 0.6));
    const from = { x: x + dx * d, z: z + dz * d };
    if (M.wallAhead(from, dx, dz, v * dt + 0.45, vert.y, h)) return { air, high, minTip, maxTip, step, wall: d, y: vert.y, ends };
    const to = { x: from.x + dx * v * dt, z: from.z + dz * v * dt };
    const before = vert;
    const r = M.rideGround(from, to, vert, h, dt, v);
    vert = r.state;
    if (vert.grounded && before.grounded) step = Math.max(step, vert.y - before.y);
    const slope = M.groundPitch(to.x, to.z, dx, dz, h);
    if (vert.grounded) {
      if (!before.grounded && r.landing) ends.push(M.judgeLanding(tip.angle, slope, r.landing));
      const a = tip.angle + (slope - tip.angle) * Math.min(1, dt * 16);
      tip = { angle: a, rate: Math.max(-1.6, Math.min(1.6, (a - tip.angle) / dt)) };
    } else {
      tip = M.stepTip(tip, throttle, brake, vert.vy, v, dt);
      air += dt;
      high = Math.max(high, vert.y - L.heightAtPoint(to.x, to.z, vert.y + 0.6));
      minTip = Math.min(minTip, tip.angle);
      maxTip = Math.max(maxTip, tip.angle);
    }
  }
  return { air, high, minTip, maxTip, step, wall: null as number | null, y: vert.y, ends };
}
const V = 12.5;
const f = (n: number) => n.toFixed(2);

for (const m of L.DIRT_LOTS[0].mounds) {
  if (m.h < 1.2) continue;
  const r = ride(m.x - m.r - 2, m.z, 1, 0, 2 * m.r + 4, V);
  ok(r.air > 0.3, `mound (${m.x},${m.z}) launches: air ${f(r.air)} s, ${f(r.high)} m up`);
}
{
  const o = L.ROLLERS[0];
  const r = ride(o.x - Math.cos(o.yaw) * 19, o.z - Math.sin(o.yaw) * 19, Math.cos(o.yaw), Math.sin(o.yaw), 38, V);
  ok(r.air > 0.4, `rollers launch: air ${f(r.air)} s`);
}
for (const q of L.RAMPS) {
  const c = Math.cos(q.yaw);
  const s = Math.sin(q.yaw);
  const hl = q.length / 2;
  const at = (u: number, w: number): [number, number] => [q.x + c * u - s * w, q.z + s * u + c * w];
  const up = ride(...at(-hl - 1, 0), c, s, q.length + 26, V);
  ok(up.air > 0.6 && up.wall === null, `ramp (${q.x},${q.z}) h ${q.height}: air ${f(up.air)} s, tips ${f(up.minTip)}..${f(up.maxTip)} rad, lands ${up.ends.join()}`);
  ok(up.ends.every((e) => e === "ok"), `  a normal landing is safe`);
  const back = ride(...at(hl + 5, 0), -c, -s, 9, V);
  ok(back.wall !== null && back.y < 1, `  its square back is a wall`);
}
{
  const q = L.RAMPS[0];
  const dive = ride(q.x - Math.cos(q.yaw) * 14, q.z - Math.sin(q.yaw) * 14, Math.cos(q.yaw), Math.sin(q.yaw), 52, V, 0, 1);
  ok(dive.ends[0] === "nosedive", `braking all the way through a jump nosedives (${dive.ends[0]})`);
}
{
  const t = L.TRENCH;
  const r = ride(t.x, t.z0 - 1, 0, 1, t.z1 - t.z0 + 2, 9);
  ok(r.wall === null, `the tunnel is clear end to end`);
  const mid = (t.bridgeZ0 + t.bridgeZ1) / 2;
  ok(L.inTunnel(t.x, mid, -3) && L.heightAtPoint(t.x, mid, 3) > 2, "there is a hill to ride over the tunnel");
  ok(ride(t.x + 12, mid, -1, 0, 24, 9).wall === null, "the hill can be crossed");
}
{
  const R = L.RACETRACK;
  /* The grandstand and pit garage really are there. */
  const solid = L.blockPlan(L.blockIndex(R.x), L.blockIndex(R.z)).colliders;
  const drawn = (x: number, z: number) => solid.some((c) => Math.abs(x - c.x) < c.hx + 0.5 && Math.abs(z - c.z) < c.hz + 0.5);
  let hit = 0;
  for (let a = -0.8; a <= 0.8; a += 0.05) for (let b = -0.7; b <= 0.7; b += 0.05) if (!drawn(R.x + a * R.rx, R.z + b * R.rz) && L.collidesAt(R.x + a * R.rx, R.z + b * R.rz, 0.42, 0.6)) hit++;
  ok(hit === 0 && solid.length <= 2, `racetrack infield has no invisible crash (${hit})`);
}
{
  let low = 0;
  for (const r of L.FWY_RAMPS)
    for (const [i, p] of r.pts.entries()) {
      const end = r.kind === "on" ? r.pts[0] : r.kind === "off" ? r.pts[r.pts.length - 1] : null;
      if (end && Math.hypot(p.x - end.x, p.z - end.z) < 10) continue;
      if (i && p.y - L.baseHeightAt(p.x, p.z) < 4.2 && L.surfaceAtPoint(p.x, p.z) === "road") low++;
    }
  ok(low === 0, `no freeway ramp comes down in a live street (${low})`);
}
/* Open pavement must never crash a bike: probe every street and crossing. */
{
  let hits = 0;
  let walls = 0;
  for (let x = -448; x <= 448; x += 2)
    for (let z = -448; z <= 448; z += 2) {
      if (L.surfaceAtPoint(x, z) !== "road") continue;
      const near = L.freewayLayersAt(x, z).some((l) => l.y - L.baseHeightAt(x, z) < 3);
      if (near) continue;
      if (L.collidesAt(x, z, 0.42, 0.6)) hits++;
      if (L.obstaclesNear(x, z, 0.4).some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.4)) walls++;
    }
  ok(hits === 0 && walls === 0, `no invisible crash or post on open road (${hits}, ${walls})`);
}
/* Wheelies. */
for (const accel of [M.rideSpec(BUILD_DEFAULTS).accelMps2, 6]) {
  const cap = 0.7 * Math.log(1 + accel / 1.6);
  const go = (hold: boolean) => {
    let w: M.Tip = { angle: 0, rate: 0.75 + cap * 0.55 };
    let t = 0;
    for (; t < 6; t += 1 / 60) {
      w = M.stepWheelie(w, hold || w.angle + w.rate * 0.35 < 0.86 ? 1 : 0, 0, 7, cap, 1 / 60);
      if (w.angle > M.WHEELIE_LOOP) return { end: "loop", t };
      if (w.angle <= 0) return { end: "down", t };
    }
    return { end: "up", t };
  };
  const held = go(true);
  ok(held.end === "loop", `accel ${f(accel)}: holding the throttle loops out after ${f(held.t)} s`);
  ok(go(false).end === "up", `  tapping it balances for 6 s`);
}
/* Locked-wheel slide. */
for (const loose of [false, true]) {
  let st = { ...M.createRideState(0, 0, 0), speedMps: V };
  const spec = M.rideSpec(BUILD_DEFAULTS);
  let out = 0;
  for (let i = 0; i < 48; i++) {
    st = M.stepRide(st, { throttle: 0, brake: 1, steer: 1 }, spec, 1 / 60, "balanced", { loose });
    out = Math.max(out, Math.abs(st.slideRad));
  }
  ok(out > (loose ? 0.6 : 0.4), `${loose ? "sand" : "road"}: brake and steer swings the tail ${f(out)} rad, still at ${f(st.speedMps)} m/s`);
}
/* The race. */
{
  const spec = M.rideSpec(BUILD_DEFAULTS);
  const field = createRivals();
  let t = 0;
  let clash = 0;
  for (; t < 220 && field.some((r) => r.finish === null); t += 1 / 60) {
    stepRivals(field, spec, { s: Math.min(t * 11.2, C.LAP + 50), d: 5.5, speed: 11.2 }, t, 1 / 60);
    for (const a of field) for (const b of field) if (a !== b && Math.hypot(a.s - b.s, a.d - b.d) < 0.55) clash++;
  }
  ok(field.every((r) => r.finish !== null), `racers finish: ${field.map((r) => r.finish?.toFixed(1)).join(", ")} s`);
  ok(clash < 120, `racers keep out of each other (${clash} overlapping frames)`);
}
console.log(bad ? `PHYSICS CHECK: ${bad} FAILURES` : "PHYSICS CHECK: PASS");
process.exit(bad ? 1 : 0);
