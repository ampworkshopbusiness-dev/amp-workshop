import { BRIDGE, COLUMNS, skywayAt } from "../../src/ride/city/skyway";
import { kickOf, launchSpec, startOf, START_SECS, type Start } from "../../src/ride/burnout";
import { cleanTires, grimeLoss, spinClean, stepGrime } from "../../src/ride/tireGrime";
import { TUNE_STOCK } from "../../src/data/tunes";
import * as THREE from "three";
import { cliffHeight } from "../../src/ride/drag/land";
import { createRiderFall } from "../../src/ride/riderFall";
import { createCrashBody } from "../../src/ride/crashBody";
/**
 * Rides the real city height map and course with the real physics.
 *
 *   npx esbuild scripts/ride/check_physics.ts --bundle --platform=node --format=esm --outfile=<tmp>/physics.mjs && node <tmp>/physics.mjs
 *
 * Fails when a bump stops launching the bike, when a ramp can be entered through its back or
 * side, when holding the throttle holds a wheelie, when a tunnel is blocked, when open
 * road crashes a bike.
 */
import { chassisList } from "../../src/data/chassis";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as L from "../../src/ride/city/layout";
import * as C from "../../src/ride/course/layout";
import { createRivals, stepRivals } from "../../src/ride/course/rivals";
import * as D from "../../src/ride/drag/layout";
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
    const h: M.HeightAt = (a, b) => L.heightAtPoint(a, b, vert.y + 0.6);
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
for (const u of L.UNDERPASSES) {
  /* With one ramp the line ends in a junction hall, so stop short of its far wall. */
  const len = u.b - u.a + (u.rampA && u.rampB ? 12 : -8);
  const run = (side: number, from: number, dir: number) =>
    u.axis === "x" ? ride(from, u.at + side, dir, 0, len, 14) : ride(u.at + side, from, 0, dir, len, 14);
  /* A line without a ramp at one end starts underground, against its end wall. */
  const both = [u.rampA ? run(2.5, u.a - 6, 1) : null, u.rampB ? run(-2.5, u.b + 6, -1) : null].filter((r) => r !== null);
  /* Lines that only join other tunnels are ridden end to end by scripts/city/check_layout.mjs. */
  if (both.length) ok(both.every((r) => r.wall === null && r.high < 0.4), `${u.name} is clear from the street`);
  const mid = (u.a + u.b) / 2;
  const [x, z] = u.axis === "x" ? [mid, u.at] : [u.at, mid];
  /* An entrance is one ramp long: its covered part is the last stretch before the junction. */
  if (u.b - u.a > 90) ok(L.inTunnel(x, z, -4) && L.heightAtPoint(x, z, 0.6) > -0.1 && !L.collidesAt(x, z, 0.42, -4), `  with a street on top of it`);
  const s = u.rampA ? u.a + u.ramp * 0.8 : u.b - u.ramp * 0.8;
  const edge = u.at + u.halfW;
  if (u.rampA || u.rampB) ok(L.collidesAt(u.axis === "x" ? s : edge, u.axis === "x" ? edge : s, 0.42, 0.6), `  and a wall beside the way down`);
}
/* Open pavement must never crash a bike: probe every street and crossing. */
{
  let hits = 0;
  let walls = 0;
  for (let x = L.GRID_MIN; x <= -L.GRID_MIN; x += 2)
    for (let z = L.GRID_MIN; z <= -L.GRID_MIN; z += 2) {
      if (L.surfaceAtPoint(x, z) !== "road") continue;
      if (L.openCutAt(x, z, 1) || L.RAIL_PILLARS.some((p) => Math.hypot(p.x - x, p.z - z) < 2)) continue;
      /* Skyway ramps and columns stand in plain sight, and check_skyway.ts rides them. */
      if (Math.abs(x - BRIDGE.x) < 9 && [96, 224].some((t) => Math.abs(z - t) < 3)) continue;
      if (COLUMNS.some((c) => Math.hypot(c.x - x, c.z - z) < 2.5) || [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => (skywayAt(x + a, z + b, 40) ?? 9) < 3)) continue;
      if (L.collidesAt(x, z, 0.42, 0.6)) hits++;
      if (L.obstaclesNear(x, z, 0.4).some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.4)) walls++;
    }
  ok(hits === 0 && walls === 0, `no invisible crash or post on open road (${hits}, ${walls})`);
}
/* A crashed bike stays out of walls and off the far side of the floor, wherever it goes down. */
{
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const solid = (x: number, z: number, y: number) =>
    L.collidesAt(x, z, 0.06, y) || (y > -1.6 && L.obstaclesNear(x, z, 0.2).some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.05));
  let worst = 0;
  let runs = 0;
  let moving = 0;
  const fall = { deep: 0, low: 9, over: 0, upside: 0, rolling: 0, bad: 0, spin: 0 };
  for (let i = 0; i < 9000 && runs < 260; i++) {
    const x = L.GRID_MIN + rand() * -2 * L.GRID_MIN;
    const z = L.GRID_MIN + rand() * -2 * L.GRID_MIN;
    const yaw = rand() * 6.283;
    /* Only bikes that can get there, close to something and heading for it. */
    const y = L.heightAtPoint(x, z, 0.6);
    const [fx, fz] = [Math.sin(yaw), -Math.cos(yaw)];
    if (solid(x, z, y + 0.6) || solid(x - fx * 1.9, z - fz * 1.9, y + 0.6) || !solid(x + fx * 1.6, z + fz * 1.6, y + 0.6)) continue;
    const body = createCrashBody(THREE, { floor: (a, b, c) => L.heightAtPoint(a, b, c), solid });
    const root = new THREE.Object3D();
    root.position.set(x, y, z);
    root.rotation.set(0, -yaw, 0);
    body.start(root, { x: -fx, z: -fz });
    if (body.depth() > 0.3) continue;
    runs++;
    const v = 6 + rand() * 40;
    /* The way a crash hands over: most of the speed kept, some of it sideways, and a tumble. */
    const [keep, side] = [0.85 + rand() * 0.1, (rand() - 0.5) * v * 0.5];
    body.vel.set(fx * v * keep - fz * side, 1 + rand() * 2.4, fz * v * keep + fx * side);
    body.ang.set((rand() - 0.5) * 11, (rand() - 0.5) * 6, (rand() - 0.5) * 11);
    for (let t = 0; t < 3.2; t += 1 / 60) {
      body.step(1 / 60);
      worst = Math.max(worst, body.depth());
    }
    if (body.vel.length() > 2.5) moving++;
    /* The same crash from the rider's own eyes: thrown off, and never inside anything either. */
    const rider = createRiderFall(THREE, { floor: (a, b, c) => L.heightAtPoint(a, b, c), solid });
    const ahead = new THREE.Vector3(fx, 0, fz);
    const look = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -yaw);
    rider.start(new THREE.Vector3(x - fx * 0.4, y + 1.58, z - fz * 0.4), look, ahead, new THREE.Vector3(fx * v * keep - fz * side, 1.5, fz * v * keep + fx * side), 1 + rand() * 4, (rand() - 0.5) * 8);
    const top = new THREE.Vector3();
    const last = look.clone();
    let flat = 1;
    for (let t = 0; t < 3.2; t += 1 / 60) {
      rider.step(1 / 60, body.pos);
      const { head, quat } = rider;
      if (!Number.isFinite(head.x + head.y + head.z + quat.x + quat.w)) fall.bad++;
      if (rider.depth() > fall.deep) fall.deep = rider.depth();
      fall.low = Math.min(fall.low, head.y - L.heightAtPoint(head.x, head.z, head.y));
      fall.spin = Math.max(fall.spin, last.angleTo(quat) * 60);
      last.copy(quat);
      flat = Math.min(flat, top.set(0, 1, 0).applyQuaternion(quat).y);
    }
    if (flat < 0.6) fall.over++;
    if (rider.speed() < 1 && top.y < 0) fall.upside++;
    if (rider.speed() > 2.5) fall.rolling++;
  }
  ok(fall.bad === 0 && fall.deep < 0.03 && fall.low > 0.2, `first person: ${runs} falls, never inside a wall or the ground (${f(fall.deep)} m), and the view stays ${f(fall.low)} m off it`);
  ok(fall.over > runs * 0.8 && fall.rolling < runs * 0.1 && fall.upside < runs * 0.03, `  it tumbles like a body (${fall.over} go right over) and comes to rest (${fall.rolling} still moving, ${fall.upside} left upside down), turning at most ${f(fall.spin)} rad/s`);
  ok(runs > 100 && worst < 0.12 && moving < runs * 0.05, `a crashed bike never goes into a wall or the ground (${runs} crashes, ${worst.toFixed(2)} m at worst, ${moving} still sliding)`);
}
/* A crashed bike and traffic hit each other: it bounces off a parked car, and a moving one throws it. */
{
  const crashInto = (car: { v: number; from: number; light?: boolean }, bike: number) => {
    const m = { id: 1, x: 0, y: 0, z: car.from, yaw: Math.PI / 2, halfLen: 1.3, radius: 0.9, tall: 1.35, vx: 0, vz: car.v, light: !!car.light };
    let [hits, hardest, deep] = [0, 0, 0];
    const body = createCrashBody(THREE, {
      floor: () => 0,
      solid: () => false,
      movers: () => [m],
      struck: (_m, _x, _y, _z, _nx, _nz, closing) => {
        hits++;
        hardest = Math.max(hardest, closing);
      },
    });
    const root = new THREE.Object3D();
    body.start(root, { x: 0, z: 1 });
    body.vel.set(0, 1, -bike);
    body.ang.set(0.6, 0.4, 2);
    let far = 0;
    for (let t = 0; t < 3; t += 1 / 60) {
      m.z += m.vz / 60;
      m.vz *= hits ? 0.95 : 1;
      body.step(1 / 60);
      far = Math.max(far, body.pos.z);
      const d = Math.hypot(body.pos.x - m.x, body.pos.z - Math.max(m.z - 1.3, Math.min(m.z + 1.3, body.pos.z)));
      deep = Math.max(deep, t > 0.5 ? m.radius - d : 0);
    }
    return { hits, hardest, deep, far };
  };
  const slid = crashInto({ v: 0, from: -9 }, 14);
  ok(slid.hits > 0 && slid.hardest > 6 && slid.deep < 0.05, `a sliding bike hits a stopped car and bounces off (${slid.hardest.toFixed(1)} m/s, ${slid.deep.toFixed(2)} m inside)`);
  const run = crashInto({ v: 11, from: -14 }, 0);
  ok(run.hits > 0 && run.far > 2 && run.deep < 0.05, `a moving car hits a bike that is down and throws it ${run.far.toFixed(1)} m (${run.deep.toFixed(2)} m inside)`);
}
/* No part of either tyre goes under the road, however the bike lands: checked on a dense ring of
   points the crash itself does not use. */
/* Off the coast road: bike and rider both go all the way down the cliff, and never into it. */
{
  const floor = (x: number, z: number) => (x < 0 ? 0 : Math.max(-29, cliffHeight(x, z)));
  const cliff = { steep: true, floor, solid: () => false };
  let [short, deep, eye] = [0, 0, 0];
  for (const speed of [5, 14, 30, 60])
    for (const z of [0, 37, 81, 140]) {
      const body = createCrashBody(THREE, cliff);
      const root = new THREE.Object3D();
      root.position.set(2.8, floor(2.8, z) + 0.02, z);
      body.start(root, { x: 0, z: 1 });
      body.vel.set(5.5, 1.5, -speed);
      body.ang.set(-1, 0.5, 3);
      const fall = createRiderFall(THREE, cliff);
      const look = new THREE.Quaternion();
      fall.start(new THREE.Vector3(2.8, 1.5, z), look, new THREE.Vector3(0, 0, -1), body.vel.clone(), 2, 2);
      for (let i = 0; i < 60 * 4.4; i++) {
        body.step(1 / 60);
        fall.step(1 / 60, body.pos);
        deep = Math.max(deep, body.depth());
        eye = Math.max(eye, floor(fall.head.x, fall.head.z) - fall.head.y);
      }
      if (body.pos.y > -20 || fall.head.y > -20) short++;
    }
  ok(!short && deep < 0.3 && eye <= 0, `over the cliff ${16 - short} of 16 reach the beach, bike ${(deep * 100).toFixed(0)} cm and eyes ${(eye * 100).toFixed(0)} cm into the ground at worst`);
}
{
  let [worst, seed] = [0, 11];
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [R, W] = [0.3175, 0.045];
  const p = new THREE.Vector3();
  for (let i = 0; i < 60; i++) {
    const body = createCrashBody(THREE, { floor: () => 0, solid: () => false });
    const root = new THREE.Object3D();
    root.rotation.set((rand() - 0.3) * 1.4, rand() * 6.283, (rand() - 0.5) * 1.1);
    root.position.y = 0.2;
    body.start(root, { x: 0, z: 1 });
    body.vel.set((rand() - 0.5) * 8, 1 + rand() * 2, -4 - rand() * 26);
    body.ang.set((rand() - 0.5) * 11, (rand() - 0.5) * 6, (rand() - 0.5) * 11);
    for (let t = 0; t < 3; t += 1 / 60) {
      body.step(1 / 60);
      if (t < 0.1) continue;
      body.place(root);
      root.updateMatrixWorld(true);
      for (const z of [0, -1.27])
        for (let a = 0; a < 6.28; a += 0.13)
          for (let b = 0; b < 6.28; b += 0.7) {
            const r = R - W + Math.cos(b) * W;
            p.set(Math.sin(b) * W, R + Math.cos(a) * r, z + Math.sin(a) * r).applyMatrix4(root.matrixWorld);
            worst = Math.max(worst, -p.y);
          }
    }
  }
  ok(worst < 0.02, `a crashed bike's tyres stay on top of the road (${(worst * 100).toFixed(1)} cm under at worst)`);
}
/* Down on open road the metal drags along the ground, and it is over before the ride restarts. */
for (const mph of [15, 28, 45]) {
  const body = createCrashBody(THREE, { floor: () => 0, solid: () => false });
  body.start(new THREE.Object3D(), { x: 0, z: 1 });
  const v = mph * 0.44704;
  body.vel.set(-v * 0.14, 1 + Math.min(1.6, v * 0.07), -(v * 0.95 + 0.8));
  body.ang.set(0, -1.6, -4.2);
  let [drag, last, far] = [0, 0, 0];
  for (let t = 0; t < 3.2; t += 1 / 60) {
    body.step(1 / 60);
    if (body.rub.on && body.rub.speed > 0.7) [drag, last] = [drag + 1 / 60, t];
    far = -body.pos.z;
  }
  ok(drag > 0.5 && body.rub.y < 0.1 && far > v * 0.6, `a crash at ${mph} mph scrapes for ${drag.toFixed(2)} s, the last at ${last.toFixed(2)} s, over ${far.toFixed(1)} m`);
}
/* Brakes heat up with use, glow and lose some bite, and come back once they cool. */
{
  const spec = M.rideSpec(BUILD_DEFAULTS);
  const stop = (heat: number, mps: number, power = 1) => {
    let s = { ...M.createRideState(0, 0, 0), speedMps: mps, brakeHeat: heat, rearHeat: heat };
    let t = 0;
    for (; s.speedMps > 0.1 && t < 20; t += 1 / 60) s = M.stepRide(s, { throttle: 0, brake: 1, steer: 0 }, { ...spec, topSpeedMps: 80, brakePower: power }, 1 / 60);
    return { t, heat: s.brakeHeat, dist: s.distanceM };
  };
  /* The same hard stop over and over, straight back up to speed in between, on builds that fast. */
  const abuse = (mph: number, accel: number) => {
    const v = mph * 0.44704;
    const quick = { ...spec, topSpeedMph: mph * 1.3, topSpeedMps: v * 1.3, accelMps2: accel };
    let s = { ...M.createRideState(0, 0, 0), speedMps: v };
    let [first, glow, fade] = [0, 99, 99];
    for (let k = 1; k <= 20; k++) {
      for (let t = 0; s.speedMps > 1.5 && t < 20; t += 1 / 60) s = M.stepRide(s, { throttle: 0, brake: 1, steer: 0 }, quick, 1 / 60);
      if (k === 1) first = s.brakeHeat;
      if (s.brakeHeat > M.BRAKE_GLOW) glow = Math.min(glow, k);
      if (s.brakeHeat > M.BRAKE_FADES) fade = Math.min(fade, k);
      for (let t = 0; s.speedMps < v && t < 40; t += 1 / 60) s = M.stepRide(s, { throttle: 1, brake: 0, steer: 0 }, quick, 1 / 60);
    }
    return { first, glow, fade };
  };
  const [slow, mid, brisk, fast, wild] = [abuse(28, 3), abuse(45, 5), abuse(60, 6), abuse(100, 8), abuse(170, 12)];
  ok([slow, mid, brisk].every((r) => r.first < 0.15), `one stop from 28, 45 or 60 mph only warms the brakes (${[slow, mid, brisk].map((r) => M.brakeTempF(r.first)).join(", ")} F)`);
  ok(slow.glow === 99 && mid.glow === 99, "20 hard stops in a row from 28 or 45 mph never get them glowing");
  ok(brisk.glow >= 8 && brisk.glow <= 20 && brisk.fade === 99, `from 60 mph they glow after ${brisk.glow} stops in a row and do not fade`);
  ok(fast.first < M.BRAKE_GLOW && fast.glow >= 3, `from 100 mph they glow after ${fast.glow}`);
  ok(wild.fade >= 2 && wild.fade < 99, `only a very fast build makes them fade: ${wild.fade} stops from 170 mph`);
  const [cold, hot] = [stop(0, 20), stop(0.95, 20)];
  ok(hot.dist > cold.dist * 1.8 && hot.dist < cold.dist * 4, `red hot brakes are much weaker (${cold.dist.toFixed(0)} m cold, ${hot.dist.toFixed(0)} m hot)`);
  ok(stop(0, 20, 1.6).heat < cold.heat, "big brakes run cooler from the same speed");
  let s = { ...M.createRideState(0, 0, 0), speedMps: 10, brakeHeat: 0.9 };
  let t = 0;
  for (; s.brakeHeat > 0.5 && t < 60; t += 1 / 60) s = M.stepRide(s, { throttle: 0.6, brake: 0, steer: 0 }, spec, 1 / 60);
  ok(t > 4 && t < 45, `ride on for ${t.toFixed(0)} s and the glow is gone`);
}
/* Front and rear brakes heat up and fade on their own. */
{
  const spec = { ...M.rideSpec(BUILD_DEFAULTS), topSpeedMps: 80 };
  const slow = (only: "front" | "rear" | undefined, front = 0, rear = 0) => {
    let s: M.RideState = { ...M.createRideState(0, 0, 0), speedMps: 25, brakeHeat: front, rearHeat: rear };
    for (let t = 0; s.speedMps > 5 && t < 30; t += 1 / 60) s = M.stepRide(s, { throttle: 0, brake: 1, steer: 0 }, spec, 1 / 60, "balanced", { only });
    return { f: s.brakeHeat, r: s.rearHeat ?? 0, d: s.distanceM };
  };
  const [both, wheelie, stoppie] = [slow(undefined), slow("rear"), slow("front")];
  ok(Math.abs(both.f - both.r) < 0.01, "a normal stop warms both ends alike");
  ok(wheelie.f === 0 && wheelie.r > both.r * 1.3, "braking in a wheelie heats the rear only, and quicker");
  ok(stoppie.r === 0 && stoppie.f > both.f * 1.2, "a stoppie heats the front only, and quicker");
  ok(slow(undefined, 0.95, 0).d > slow(undefined, 0, 0.95).d, "a red hot front brake costs more stopping distance than a red hot rear");
  let burn = 0;
  for (let t = 0; t < 4; t += 1 / 60) burn = M.burnHeat(burn, 1 / 60);
  ok(burn > 0.2 && burn < M.BRAKE_GLOW, `a 4 second burnout takes the rear brake to ${M.brakeTempF(burn)} F`);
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
  let w: M.Tip = { angle: 0.95, rate: 0 };
  let t = 0;
  for (; t < 4 && w.angle > 0; t += 1 / 60) w = M.stepWheelie(w, 0, 0, 7, cap, 1 / 60);
  ok(t < 0.95, `  letting go at the balance point drops the front in ${f(t)} s`);
}
{
  /* At speed: it comes up at 90% of top speed, a quick rider can hold it, a slow one cannot. */
  const cap = 1.2;
  const ride = (share: number, lag: number) => {
    let w: M.Tip = { angle: 0, rate: M.wheelieKick(cap, 30 * share, share) };
    const seen: M.Tip[] = [];
    let peak = 0;
    for (let t = 0; t < 8; t += 1 / 60) {
      seen.push(w);
      const s = seen[Math.max(0, seen.length - 1 - Math.round(lag * 60))];
      w = M.stepWheelie(w, s.angle + s.rate * 0.35 < 0.9 ? 1 : 0, 0, 30 * share, cap, 1 / 60, share, Math.sin(t * 5.1) * 0.6 + Math.sin(t * 11.3) * 0.4);
      peak = Math.max(peak, w.angle);
      if (w.angle > M.WHEELIE_LOOP || w.angle <= 0) return { t, peak };
    }
    return { t: 8, peak };
  };
  if (process.env.WH) for (const l of [0.05, 0.1, 0.15, 0.2, 0.25, 0.3, 0.35]) console.log(l, ride(0.3, l), ride(0.6, l), ride(0.9, l));
  const [quick, slow, late] = [ride(0.9, 0.1), ride(0.3, 0.35), ride(0.9, 0.35)];
  ok(quick.peak > 0.6 && quick.t === 8, `  at 90% of top speed it comes up to ${f(quick.peak)} rad and a quick rider holds it`);
  ok(slow.t === 8 && late.t < 8, `  slow reactions hold it at 30% speed and lose it after ${f(late.t)} s at 90%`);
}
ok(M.powerLift(M.rideSpec(BUILD_DEFAULTS).accelMps2, 2, 12) < 0.03, "a commuter build never power wheelies");
ok(M.powerLift(9.5, 2, 30) > 0.15 && M.powerLift(400, 40, 220) < M.WHEELIE_BALANCE, `a strong build floats the front ${f(M.powerLift(9.5, 2, 30))} rad, and no pull loops it`);
{
  /* Suspension: better parts take a harder landing and keep more speed. */
  const stock = M.suspensionFeel(BUILD_DEFAULTS);
  const race = M.suspensionFeel({ ...BUILD_DEFAULTS, suspId: "emoto200", tune: { ...TUNE_STOCK, preload: 17, compression: 14, rebound: 14 } });
  ok(race.landing > stock.landing && M.landingScrub(9, race) < M.landingScrub(9, stock) && race.hold > stock.hold, `race suspension: ${f(M.landingScrub(9, stock))} -> ${f(M.landingScrub(9, race))} m/s lost per hard landing`);
  let sh: M.Shock = { x: 0.24, v: 0 };
  let max = 0;
  for (let i = 0; i < 120; i++) { sh = M.stepShock(sh, 0.24, i ? 0 : 9, stock, 1 / 60); max = Math.max(max, sh.x); }
  ok(max > 0.45 && Math.abs(sh.x - 0.24) < 0.02, `a landing compresses the shock to ${f(max)} and it settles again`);
}
{
  /* Handlebar height: a taller bar leans farther and turns quicker, a lower one is faster. */
  const at = (barMm: number) => M.rideSpec({ ...BUILD_DEFAULTS, tune: { ...TUNE_STOCK, barMm } });
  const [low, mid, high] = [at(-30), at(0), at(60)];
  ok(high.tread.dry.lean > mid.tread.dry.lean && high.tread.wet.turn > mid.tread.wet.turn && low.topSpeedMph > mid.topSpeedMph && mid.topSpeedMph > high.topSpeedMph, `handlebar -30/0/+60 mm: lean ${low.tread.dry.lean}/${mid.tread.dry.lean}/${high.tread.dry.lean} deg, top ${f(low.topSpeedMph)}/${f(mid.topSpeedMph)}/${f(high.topSpeedMph)} mph`);
}
/* The strip. */
for (let i = 0; i < 40; i++) {
  let seed = i * 7919 + 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const me = { gear: 900, topSpeedMph: 20 + i * 5, accelMps2: 4 };
  const foe = D.newDragRival(402.34, me, rnd);
  let t = 0;
  while (t < 90 && foe.finish === null && !(foe.down && foe.speed === 0)) D.stepDragRival(foe, 402.34, (t += 1 / 60), 1 / 60);
  const apart = Math.max(Math.abs(foe.topMph / me.topSpeedMph - 1), Math.abs(foe.accel / me.accelMps2 - 1), Math.abs(foe.gear / me.gear - 1));
  if (apart > 0.0301 || t >= 90) ok(false, `strip opponent ${foe.topMph} mph ${foe.mistake} got stuck`);
}
ok(true, "40 strip opponents are within 3% of the player and finish or crash");
/* Gear score decides: a player who holds the throttle never loses to a lower one, on any bike or distance. */
for (const { id, meters } of D.DISTANCES) {
  for (const [bike, choices] of [["starter", BUILD_DEFAULTS], ["strong", { ...BUILD_DEFAULTS, motorId: "qs200-90h", controllerId: "fardriver-nd72360", series: 20, ampHours: 40 }]] as const) {
    const spec = M.rideSpec(choices);
    /* A quarter of a second to see the light, like a person. */
    let mine = 0.25;
    let run = M.createRideState(0, 0, 0);
    const wet = bike === "strong";
    for (; -run.z < meters && mine < 400; mine += 1 / 60) run = M.stepRide(run, { throttle: 1, brake: 0, steer: 0 }, spec, 1 / 60, "balanced", { wet });
    for (const gear of [2600, 5343]) {
      let lost = 0;
      let under = 0;
      let closest = Infinity;
      for (let i = 0; i < 60; i++) {
        const foe = D.newDragRival(meters, D.dragPlayer(gear, spec, wet));
        if (foe.gear >= gear) continue;
        under++;
        foe.mistake = "none";
        for (let t = 0; t < 600 && foe.finish === null; ) D.stepDragRival(foe, meters, (t += 1 / 60), 1 / 60);
        closest = Math.min(closest, (foe.finish ?? 999) - mine);
        if ((foe.finish ?? 999) <= mine) lost++;
      }
      ok(under > 0 && lost === 0, `${id}, ${bike} bike, gear ${gear}: beats all ${under} lower opponents, by ${f(closest)} s at least`);
    }
  }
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
  /* The path has to follow the bars, not only the picture of the bike. */
  let roll = { ...M.createRideState(0, 0, 0), speedMps: V };
  for (let i = 0; i < 48; i++) roll = M.stepRide(roll, { throttle: 0, brake: 0, steer: 1 }, spec, 1 / 60, "balanced", { loose });
  ok(st.yaw > roll.yaw * 1.15, `  and turns the path ${f(st.yaw)} rad in 0.8 s, against ${f(roll.yaw)} rolling`);
  ok(out > (loose ? 0.6 : 0.4), `${loose ? "sand" : "road"}: brake and steer swings the tail ${f(out)} rad, still at ${f(st.speedMps)} m/s`);
}
/* Steering builds while the button is held: a tap is a nudge, a hold leans further and further. */
{
  const spec = M.rideSpec(BUILD_DEFAULTS);
  const turn = (speed: number, held: number) => {
    let [st, steer] = [{ ...M.createRideState(), speedMps: speed }, 0];
    const lean: number[] = [];
    for (let i = 0; i < 120; i++) {
      steer = M.easeSteer(steer, i / 60 < held ? 1 : 0, speed, 1 / 60);
      st = M.stepRide({ ...st, speedMps: speed }, { throttle: 0.2, brake: 0, steer }, spec, 1 / 60);
      lean.push((Math.abs(st.leanRad) * 180) / Math.PI);
    }
    return { yaw: (st.yaw * 180) / Math.PI, lean };
  };
  const [tap, hold] = [turn(12, 0.1), turn(12, 2)];
  const at = (s: number) => hold.lean[Math.round(s * 60)];
  ok(tap.yaw < 2.5 && Math.max(...tap.lean) < 6, `a tap at 27 mph turns ${f(tap.yaw)} degrees and leans ${f(Math.max(...tap.lean))}`);
  ok(at(0.25) < at(0.5) && at(0.5) < at(0.8) && at(0.8) < at(1.2), `held, it keeps leaning: ${[0.25, 0.5, 0.8, 1.2].map((s) => f(at(s))).join(", ")} degrees at 0.25, 0.5, 0.8 and 1.2 s`);
  ok(at(1.9) > 28, `and still gets all the way over: ${f(at(1.9))} degrees`);
  const quickest = (speed: number) => {
    let [v, n] = [0, 0];
    while (v < 0.99 && n < 200) [v, n] = [M.easeSteer(v, 1, speed, 1 / 60), n + 1];
    return n / 60;
  };
  ok(quickest(3) < 0.55 && quickest(13) < 1.1, `full steering takes ${f(quickest(3))} s at walking pace and ${f(quickest(13))} s at road speed`);
}
/* Tire treads: each surface has its own best tire, and the smoother the tread the further a bike leans on dry road. */
{
  const ids = ["knobby", "dual", "supermoto", "slick"];
  const run = (treadId: string, on: M.Grip) => {
    const spec = { ...M.rideSpec({ ...BUILD_DEFAULTS, treadId }), topSpeedMps: 30, accelMps2: 5 };
    const v = 12;
    let turn = { ...M.createRideState(0, 0, 0), speedMps: v };
    let [lean, slide] = [0, 0];
    for (let i = 0; i < 60; i++) {
      turn = M.stepRide({ ...turn, speedMps: v }, { throttle: 0.3, brake: 0, steer: 1 }, spec, 1 / 60, "balanced", on);
      lean = Math.max(lean, Math.abs(turn.leanRad));
      slide = Math.max(slide, Math.abs(turn.slideRad));
    }
    let stop = { ...M.createRideState(0, 0, 0), speedMps: v };
    for (let i = 0; i < 900 && stop.speedMps > 0.1; i++) stop = M.stepRide(stop, { throttle: 0, brake: 1, steer: 0 }, spec, 1 / 60, "balanced", on);
    return { lean, radius: v / turn.yaw, slide, stop: stop.distanceM };
  };
  const all = { dry: {}, wet: { wet: true }, loose: { loose: true } };
  const table = Object.fromEntries(Object.entries(all).map(([on, grip]) => [on, ids.map((id) => run(id, grip))]));
  for (const [on, rows] of Object.entries(table))
    console.log(`     ${on.padEnd(6)}${rows.map((r, i) => `${ids[i]} lean ${((r.lean * 180) / Math.PI).toFixed(0)} deg, ${r.radius.toFixed(1)} m circle, slides ${r.slide.toFixed(2)}, stops in ${r.stop.toFixed(1)} m`).join(" | ")}`);
  const up = (on: string, by: (r: ReturnType<typeof run>) => number) => table[on].every((r, i) => !i || by(r) > by(table[on][i - 1]));
  ok(up("dry", (r) => r.lean) && up("dry", (r) => -r.radius) && up("dry", (r) => -r.stop), "dry road: the closer to a slick, the more it leans, the tighter it turns and the shorter it stops");
  ok(up("wet", (r) => r.lean), "rain: a smoother tread still leans further, but less than in the dry");
  const deep = (treadId: string, wet: boolean) => {
    let st = { ...M.createRideState(0, 0, 0), speedMps: 18 };
    const spec = { ...M.rideSpec({ ...BUILD_DEFAULTS, treadId }), topSpeedMps: 30 };
    for (let i = 0; i < 90; i++) st = M.stepRide({ ...st, speedMps: 18 }, { throttle: 0.2, brake: 0, steer: 1 }, spec, 1 / 60, "balanced", { wet });
    return Math.round((Math.abs(st.leanRad) * 180) / Math.PI);
  };
  const leans = [deep("knobby", false), deep("slick", false), deep("knobby", true), deep("slick", true)];
  ok(leans.join() === "30,50,28,45", `full lean at road speed: ${leans[0]} to ${leans[1]} degrees dry, ${leans[2]} to ${leans[3]} in the rain`);
  ok(up("loose", (r) => r.radius) && up("loose", (r) => r.stop), "dirt: the more tread, the tighter it turns and the shorter it stops");
  ok(table.wet[3].stop > Math.max(...table.wet.slice(0, 3).map((r) => r.stop)) && table.wet[3].slide > table.wet[1].slide, "wet road: a slick stops longest and slides most");
  ok(Math.abs(table.wet[0].stop / table.dry[0].stop - 1) < 0.08, "the default knobby hardly notices the rain");
}
/* Frames. Each one has to be better and worse at what its card in the garage says. */
{
  const spec = (id: string) => M.rideSpec({ ...BUILD_DEFAULTS, chassisId: id });
  /** Feet of front wheel held up by someone who only corrects twice a second. */
  const held = (id: string) => {
    let total = 0;
    for (let n = 0; n < 12; n++) {
      let w: M.Tip = { angle: 0.8, rate: 0 };
      let on = true;
      let t = 0;
      for (let i = 0; t < 30 && w.angle > 0.25 && w.angle < M.WHEELIE_LOOP; i++, t += 1 / 60) {
        if ((i + n) % 31 === 0) on = w.angle + w.rate * 0.2 < 0.88;
        w = M.stepWheelie(w, on ? 1 : 0, 0, 9, 1, 1 / 60, 0.45, Math.sin((t + n) * 5.1) * 0.6 + Math.sin((t + n) * 11.3) * 0.4, spec(id).frame?.tippy);
      }
      total += t;
    }
    return total / 12;
  };
  const stop = (id: string) => {
    let st = { ...M.createRideState(0, 0, 0), speedMps: 11 };
    while (st.speedMps > 0.1 && st.distanceM < 200) st = M.stepRide(st, { throttle: 0, brake: 1, steer: 0 }, spec(id), 1 / 60);
    return st.distanceM;
  };
  const strip = (id: string, loose = false) => {
    let st = M.createRideState(0, 0, 0);
    let t = 0;
    for (; st.distanceM < 402 && t < 90; t += 1 / 60) st = M.stepRide(st, { throttle: 1, brake: 0, steer: 0 }, spec(id), 1 / 60, "balanced", { loose });
    return t;
  };
  const rows = Object.fromEntries(chassisList.map((c) => [c.id, { hold: held(c.id), stop: stop(c.id), strip: strip(c.id), dirt: strip(c.id, true), lean: spec(c.id).tread!.dry.lean, turn: spec(c.id).tread!.dry.turn, land: spec(c.id).suspension!.landing, top: spec(c.id).topSpeedMph }]));
  for (const [id, r] of Object.entries(rows)) console.log(`frame ${id}: ${Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`);
  const { mid, heavy, long, short } = rows;
  ok(heavy.hold > mid.hold * 1.15 && heavy.land > mid.land && heavy.top < mid.top && heavy.stop > mid.stop && heavy.lean < mid.lean && heavy.dirt < Math.min(mid.dirt, long.dirt, short.dirt), "heavy frame: quickest on dirt, holds wheelies and landings better, slower, longer stops, leans less");
  ok(long.strip < Math.min(mid.strip, heavy.strip, short.strip) && long.turn < mid.turn, "long frame: quickest down the strip, slowest to turn");
  ok(short.lean > mid.lean && short.turn > mid.turn && short.top > mid.top && short.stop < mid.stop && short.dirt > mid.dirt && short.land < mid.land && short.hold > mid.hold, "short frame: leans, turns, stops and runs quicker on pavement, holds wheelies better, worse on dirt and landings");
}
/* The race. */
{
  const spec = M.rideSpec(BUILD_DEFAULTS);
  let seed = 5;
  const field = createRivals(() => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646);
  let t = 0;
  let falls = 0;
  let clash = 0;
  for (; t < 220 && field.some((r) => r.finish === null); t += 1 / 60) {
    stepRivals(field, spec, { s: Math.min(t * 11.2, C.LAP + 50), d: 5.5, speed: 11.2 }, t, 1 / 60);
    for (const a of field) for (const b of field) if (a !== b && Math.hypot(a.s - b.s, a.d - b.d) < 0.55) clash++;
  }
  ok(field.every((r) => r.finish !== null), `racers finish: ${field.map((r) => r.finish?.toFixed(1)).join(", ")} s`);
  ok(clash < 120, `racers keep out of each other (${clash} overlapping frames)`);
}
/* Dirt on the tread: picked up off road, felt on the road, gone again after a while. */
{
  const roll = (g: ReturnType<typeof cleanTires>, on: "road" | "loose" | "mud" | "puddle", wet: boolean, m: number) => {
    let out = g;
    for (let i = 0; i < m; i++) out = stepGrime(out, on, wet, 1);
    return out;
  };
  const dusty = roll(cleanTires(), "loose", false, 60);
  const muddy = roll(cleanTires(), "loose", true, 60);
  const loss = (g: ReturnType<typeof cleanTires>, wet = false) => grimeLoss(g, "road", wet);
  ok(loss(cleanTires()) === 0 && loss(dusty) > 0.08 && loss(muddy) > loss(dusty), `off road the tires pick it up: dirt costs ${Math.round(loss(dusty) * 100)}% of the grip, mud ${Math.round(loss(muddy) * 100)}%`);
  ok(loss(roll(dusty, "road", false, 120)) < 0.01 && loss(roll(muddy, "road", false, 60)) > 0.08 && loss(roll(muddy, "road", false, 200)) < 0.01, "they roll clean again on the road, mud slowest");
  ok(loss(roll(cleanTires(), "puddle", true, 10)) > 0.05 && loss(roll(cleanTires(), "puddle", true, 10), true) === 0, "a puddle leaves them wet, which only counts on a dry road");
}
/* A burnout on the line: too little does nothing, the green is best, and too long is worse than none. */
{
  const spec = M.rideSpec(BUILD_DEFAULTS);
  const gone = (start: Start, wet = false) => {
    let r = { ...M.createRideState(0, 0, 0), speedMps: kickOf(start, spec.topSpeedMps) };
    for (let t = 0; t < START_SECS; t += 1 / 60) r = M.stepRide(r, { throttle: 1, brake: 0, steer: 0 }, launchSpec(spec, start), 1 / 60, "balanced", { wet });
    return -r.z;
  };
  const [bad4, ok4, good4, best4] = (["bad", "ok", "good", "perfect"] as const).map((k) => gone(k));
  ok(bad4 < ok4 && ok4 < good4 && good4 < best4 && gone("ok", true) < gone("perfect", true), `starts, meters after ${START_SECS} s: bad ${bad4.toFixed(1)}, ok ${ok4.toFixed(1)}, good ${good4.toFixed(1)}, perfect ${best4.toFixed(1)}`);
  ok(startOf(0) === "ok" && startOf(0.5) === "good" && startOf(1) === "perfect" && startOf(1.5) === "bad", "the meter runs from ok to good, perfect and bad");
  let filthy = { dirt: 1, mud: 1, wet: 1 };
  for (let i = 0; i < 90; i++) filthy = spinClean(filthy, 1 / 60);
  ok(grimeLoss(filthy, "road", false) === 0, "a second and a half of burnout cleans the tires");
  ok(stepGrime({ dirt: 0.5, mud: 0, wet: 0 }, "loose", false, 36).dirt === 1, "a burnout on dirt picks up more instead");
}

console.log(bad ? `PHYSICS CHECK: ${bad} FAILURES` : "PHYSICS CHECK: PASS");
process.exit(bad ? 1 : 0);
