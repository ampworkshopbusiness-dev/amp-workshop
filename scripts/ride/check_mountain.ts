/**
 * Rides every level of the mountain road with the real physics and a careful driver.
 *
 *   npx esbuild scripts/ride/check_mountain.ts --bundle --platform=node --format=esm --outfile=<tmp>/mountain.mjs && node <tmp>/mountain.mjs
 *
 * Fails when a level cannot be ridden clean, when something solid or a step in the ground is in
 * the lane, or when holding the throttle flat out stays on the road. Then it rides off the road
 * every so often: out to 100 m, back again, with nothing in the way that cannot be seen.
 */
import { MARKS, finishChances, finishPay, markPay } from "../../src/ride/mountain/rewards";
import { newOverlean, overleanAngle, stepOverlean } from "../../src/ride/overlean";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as M from "../../src/ride/mountain/layout";
import { createRideState, createVerticalState, easeSteer, rideGround, rideSpec, stepRide, wallAhead } from "../../src/ride/rideModel";

const raw = gunzipSync(readFileSync("public/ride/big-basin.bin"));
const map = M.readMountain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length) as ArrayBuffer);
let bad = 0;
const fail = (m: string) => {
  bad++;
  console.error("FAIL", m);
};
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

let last = NaN;
for (let s = 20; s < map.length - 40; s += 1) {
  const p = map.pointAt(s, M.LANE);
  const y = map.heightAt(p.x, p.z);
  if (!Number.isFinite(y)) fail(`no ground at ${s}`);
  if (Math.abs(y - last) > 0.35) fail(`step of ${(y - last).toFixed(2)} m in the road at ${s}`);
  last = y;
  const at = map.locate(p.x, p.z);
  if (!at || Math.abs(at.d - M.LANE) > 0.5) fail(`the lane is lost at ${s}`);
  if (map.collides(p.x, p.z)) fail(`something solid in the lane at ${s}`);
}

/* Viewpoints: room to ride in, level with the road, a wall the bike cannot pass, and nothing in the view. */
for (const [n, l] of map.lots.entries()) {
  let open = 0;
  const reach = M.HALF_WIDTH + M.SHOULDER + M.LOT.deep;
  for (let u = -M.LOT.half + 2; u <= M.LOT.half - 2; u += 2)
    for (let d = 2; d < reach - 1.2; d += 1) {
      const p = map.pointAt(l.s + u, l.side * d);
      if (map.surfaceAt(p.x, p.z) !== "road") fail(`viewpoint ${n} is not paved at ${u}, ${d}`);
      if (map.collides(p.x, p.z, 0.3)) fail(`viewpoint ${n} is blocked at ${u}, ${d}`);
      if (Math.abs(map.heightAt(p.x, p.z) - map.levelAt(l.s + u)) > 0.45) fail(`viewpoint ${n} is not level at ${u}, ${d}`);
      if (map.standing(p.x, p.z).some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 1.5)) fail(`a tree stands in viewpoint ${n}`);
      open++;
    }
  for (let u = -M.LOT.half - 6; u <= M.LOT.half + 6; u += 1) {
    let stopped = false;
    for (let d = 2; d < reach + 3; d += 0.2) {
      const p = map.pointAt(l.s + u, l.side * d);
      stopped ||= map.collides(p.x, p.z, 0.3);
    }
    if (!stopped) fail(`the wall of viewpoint ${n} has a hole at ${u}`);
  }
  /* Straight out from the wall, a rider's eyes meet no tree and no hill for 400 m. */
  const yaw = map.yawAt(l.s);
  for (const a of [-0.35, 0, 0.35])
    for (let r = 6; r < 400; r += 6) {
      const [x, z] = [l.x + Math.cos(yaw + a) * l.side * r, l.z + Math.sin(yaw + a) * l.side * r];
      if (map.hill(x, z) > l.y + 1.2) fail(`a hill hides the view at viewpoint ${n}, ${r} m out`);
      if (r < 100 && map.standing(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < 4 && t.y + t.k * (t.kind === "redwood" ? 32 : 9) > l.y + 1.6)) fail(`a tree hides the view at viewpoint ${n}, ${r} m out`);
    }
  for (const to of [String(n), "start", "end"]) {
    const p = M.roamSpot(map, to);
    if (map.outOfBounds(p.x, p.z) || map.collides(p.x, p.z, 0.5) || map.surfaceAt(p.x, p.z) !== "road") fail(`free roam starts somewhere bad: ${to}`);
  }
  if (!open) fail(`viewpoint ${n} is missing`);
}
console.log(`viewpoints: ${map.lots.length}, ${map.lots.map((l) => `${Math.round(map.feetAt(l.s))} ft`).join(", ")}`);

/* Off the pavement in a lean: held it falls, let go it comes back up, upright nothing happens. */
{
  const go = (lean: number, holdFor: number, hold: number, back = 99) => {
    let o = newOverlean();
    let top = 0;
    let jump = 0;
    let was = lean;
    for (let t = 0; t < 4; t += 1 / 60) {
      const held = t < holdFor;
      o = stepOverlean(o, { loose: t < back, wasLoose: t > 0, shown: lean, normal: held ? lean * 0.6 : 0, steer: held ? -Math.sign(lean) : 0, speed: 9, grounded: true, hold }, 1 / 60);
      if (!o.dir) continue;
      const a = Math.abs(overleanAngle(o));
      jump = Math.max(jump, Math.abs(a - Math.abs(was)));
      was = a;
      top = Math.max(top, a);
      if (o.k >= 1) return { fell: t, top, jump };
    }
    return { fell: 0, top, jump, left: o.dir };
  };
  for (const side of [-1, 1])
    for (const [lean, hold] of [[0.5, 1], [0.87, 0.55]]) {
      const [held, saved, road] = [go(side * lean, 9, hold), go(side * lean, 0.6, hold), go(side * lean, 9, hold, 0.6)];
      if (held.fell < 0.9 || held.fell > 1.6) fail(`held off the road it falls after ${held.fell.toFixed(2)} s`);
      if (saved.fell || saved.left || saved.top <= lean) fail("letting go off the road does not save it");
      if (road.fell || road.left) fail("getting back on the road does not save it");
      if (Math.max(held.jump, saved.jump) > 0.08) fail(`the lean jumps ${held.jump.toFixed(2)} rad in a frame`);
      if (side > 0) console.log(`off the road at ${((lean * 180) / Math.PI).toFixed(0)} degrees: down in ${held.fell.toFixed(2)} s if held, let go at 0.6 s peaks at ${((saved.top * 180) / Math.PI).toFixed(0)}`);
    }
  if (go(0.1, 9, 1).top) fail("leaving the road upright tips the bike");
}

const base = rideSpec(BUILD_DEFAULTS);
const quick = { ...base, topSpeedMph: 45, topSpeedMps: 45 * 0.44704, accelMps2: 6 };
function ride(level: M.LevelId, spec: typeof base, flatOut = false, wet = false) {
  const dt = 1 / 60;
  const p = M.startOf(map, level);
  const run = M.newRun(level);
  let st = createRideState(p.x, p.z, p.yaw);
  let steer = 0;
  for (let i = 0; i < 60 * 2400; i++) {
    const here = map.locate(st.x, st.z);
    if (!here) return { end: "lost", at: run.at, run };
    const aim = map.pointAt(here.s + 3 + st.speedMps * 0.4, M.LANE - 0.1);
    const err = wrap(Math.atan2(aim.x - st.x, -(aim.z - st.z)) - st.yaw);
    let limit = 99;
    for (let u = 0; u < 32; u += 2) limit = Math.min(limit, Math.sqrt((map.bendSpeed(Math.min(map.length - 20, here.s + u)) * 0.95) ** 2 + 2 * 4 * Math.max(0, u - 2)));
    if (flatOut) limit = 99;
    steer = easeSteer(steer, err > 0.03 ? 1 : err < -0.03 ? -1 : 0, st.speedMps, dt);
    st = stepRide(st, { throttle: st.speedMps < limit ? 1 : 0, brake: st.speedMps > limit + 0.5 ? 1 : 0, steer }, spec, dt, "balanced", { sideMps2: M.SIDE_GRIP, steady: true, wet });
    const e = M.stepRun(run, map, st.x, st.z, st.speedMps, dt);
    if (run.where === "off" || map.collides(st.x, st.z, 0.3)) return { end: "off", at: run.at, run };
    if (e) return { end: e, at: run.at, run };
  }
  return { end: "too slow", at: run.at, run };
}
for (const level of M.LEVELS) {
  const [from, to] = M.spanOf(level);
  let tight = 0;
  for (let s = from; s < to; s += 2) tight = Math.max(tight, Math.abs(map.bendAt(s)));
  for (const [name, spec] of [["default", base], ["45 mph", quick]] as const) {
    const r = ride(level, spec);
    console.log(`${level.padEnd(12)} ${name.padEnd(8)} ${((to - from) / 1609).toFixed(1)} mi, tightest ${(1 / tight).toFixed(0)} m: ${r.end} at ${(r.at * 100).toFixed(0)}%, ${r.run.time.toFixed(1)} s, in lane ${(M.cleanShare(r.run) * 100).toFixed(0)}%`);
    if (r.end !== "finish") fail(`${level} cannot be ridden on the ${name} build`);
  }
  const wild = ride(level, quick, true);
  console.log(`${"".padEnd(12)} flat out: ${wild.end} at ${(wild.at * 100).toFixed(0)}%`);
  if (wild.end === "finish") fail(`${level} needs no braking at all`);
}
/* Every tire can finish it, in the wet too. */
for (const treadId of ["dual", "supermoto", "slick"])
  for (const wet of [false, true]) {
    const spec = rideSpec({ ...BUILD_DEFAULTS, treadId });
    const ends = M.LEVELS.map((level) => ride(level, spec, false, wet));
    console.log(`${treadId} ${wet ? "wet" : "dry"}: ${ends.map((r) => `${r.end} ${r.run.time.toFixed(0)} s`).join(", ")}`);
    if (ends.some((r) => r.end !== "finish")) fail(`${treadId} cannot finish in the ${wet ? "wet" : "dry"}`);
  }
/* The pavement: no step to trip over, and a bike that stays on it at any speed. */
for (const d of [-3.6, M.LANE, 3.6]) {
  let y = NaN;
  for (let s = 60; s < map.length - 60; s += 0.1) {
    const p = map.pointAt(s, d);
    const now = map.heightAt(p.x, p.z);
    if (Math.abs(now - y) > 0.05) fail(`a ${Math.abs(now - y).toFixed(2)} m step in the pavement at ${s.toFixed(0)}, ${d} m across`);
    y = now;
  }
}
for (const mps of [8, 12.5, 20, 30]) {
  let p = map.pointAt(60, M.LANE);
  let v = createVerticalState(map.heightAt(p.x, p.z));
  let hops = 0;
  for (let s = 60; s < map.length - 60; s += mps / 60) {
    const from = p;
    p = map.pointAt(s, M.LANE);
    v = rideGround(from, p, v, (x, z) => map.heightAt(x, z), 1 / 60, mps, M.HUG).state;
    if (!v.grounded) hops++;
  }
  console.log(`paved road at ${(mps * 2.237).toFixed(0)} mph: ${hops} frames in the air`);
  if (hops) fail("the bike hops on the pavement");
}
/* Off the road. */
{
  const ground = (x: number, z: number) => map.heightAt(x, z);
  let [rides, blocked, far, hits, hard, water] = [0, 0, 0, 0, 0, 0];
  let steps = 0;
  let [frames, air] = [0, 0];
  for (let s = 40; s < map.length - 40; s += 29)
    for (const side of [-1, 1]) {
      if ([-8, 0, 8].some((k) => map.dropAt(s + k, side))) continue;
      rides++;
      const p = map.pointAt(s, side * 3);
      let st = createRideState(p.x, p.z, p.yaw + (side * Math.PI) / 2);
      st.speedMps = 7;
      let v = createVerticalState(ground(p.x, p.z));
      let last = ground(p.x, p.z);
      let end = "";
      for (let i = 0; i < 60 * 40 && !end; i++) {
        const from = { x: st.x, z: st.z };
        /* Round the trunks and lakes, the way a rider would. */
        let steer = 0;
        for (const t of map.standing(st.x, st.z)) {
          const [dx, dz] = [t.x - st.x, t.z - st.z];
          const ahead = dx * Math.sin(st.yaw) - dz * Math.cos(st.yaw);
          const across = dx * Math.cos(st.yaw) + dz * Math.sin(st.yaw);
          if (ahead > 0 && ahead < 9 && Math.abs(across) < 1.6) steer = across > 0 ? -1 : 1;
          if (Math.hypot(dx, dz) < map.trunkOf(t) + 0.2) end = "tree";
        }
        for (const l of map.wild.lakes) {
          const [dx, dz] = [l.x - st.x, l.z - st.z];
          if (Math.hypot(dx, dz) < l.r + 14 && dx * Math.sin(st.yaw) - dz * Math.cos(st.yaw) > 0) steer = dx * Math.cos(st.yaw) + dz * Math.sin(st.yaw) > 0 ? -1 : 1;
        }
        st = stepRide(st, { throttle: st.speedMps < 7 ? 1 : 0, brake: 0, steer }, base, 1 / 60, "balanced", { sideMps2: M.SIDE_GRIP });
        if (wallAhead(st, Math.sin(st.yaw), -Math.cos(st.yaw), 0.4, v.y, ground)) end = "wall";
        const r = rideGround(from, st, v, ground, 1 / 60, st.speedMps, M.HUG);
        v = r.state;
        frames++;
        if (!v.grounded) air++;
        if (r.landing > 14.5) end = "hard";
        const y = ground(st.x, st.z);
        if (Math.abs(y - last) > 0.5) steps++;
        last = y;
        if (map.inWater(st.x, st.z)) end = "water";
        if (map.outOfBounds(st.x, st.z)) end = "edge";
        if (Math.abs(map.locate(st.x, st.z)?.d ?? 0) > M.LIMIT) end = "far";
      }
      if (end === "wall") blocked++;
      if (end === "far") far++;
      if (end === "tree") hits++;
      if (end === "hard") hard++;
      if (end === "water") water++;
    }
  const w = map.wild;
  console.log(`off road: ${rides} rides out, ${far} reached 100 m, ${hits} hit a tree or rock, ${water} a lake, ${blocked} a bank too steep, ${hard} landed too hard, ${steps} sudden steps, ${((air / frames) * 100).toFixed(1)}% of the time in the air`);
  console.log(`          ${w.lakes.length} lakes, ${w.creeks.length} creeks, ${w.sands.length} sandy patches, ${w.mounds.length} hummocks`);
  if (far < rides * 0.55) fail("too few ways out to 100 m");
  if (blocked + hard > rides * 0.1) fail("the banks are too steep to ride");
  if (steps) fail("the ground has a step in it");
  if (w.lakes.length < 20 || w.creeks.length < 12 || w.sands.length < 40) fail("not enough to find");
  for (const l of w.lakes)
    for (let a = 0; a < 6.28; a += 0.2) if (Math.abs(map.locate(l.x + Math.cos(a) * l.r, l.z + Math.sin(a) * l.r)?.d ?? 99) < 10) fail("a lake is on the road");
  const round = map.stretchesNear(map.big.x, map.big.z, 420, 48);
  const shore = [...round].flatMap((s) => map.treesIn(s)).filter((t) => Math.hypot(t.x - map.big.x, t.z - map.big.z) < map.big.r * 1.17 + 50);
  console.log(`          the big lake is ${Math.round(map.big.r * 2)} m across with ${shore.length} trees round it`);
  if (shore.length < 120 || shore.some((t) => w.inLake(t.x, t.z))) fail("the big lake needs its trees, on dry land");
  /* A bike that runs wide in a hairpin should find a tree, not slide down the hill. */
  let [wide, met, gone] = [0, 0, 0];
  for (let s = 200; s < map.length - 100; s += 3) {
    const bend = map.bendAt(s);
    if (Math.abs(bend) < 0.03 || map.onBridge(s) || M.VIEWS.some(([v]) => Math.abs(v - s) < 60) || map.sides.some((r) => Math.abs(r.s - s) < 26)) continue;
    const p = map.pointAt(s, 0);
    for (const turn of [0.1, 0.3, 0.5]) {
      const yaw = p.yaw - Math.sign(bend) * turn;
      wide++;
      for (let r = 2; r < 60; r += 0.4) {
        const [x, z] = [p.x + Math.sin(yaw) * r, p.z - Math.cos(yaw) * r];
        if (!map.standing(x, z).some((t) => Math.hypot(t.x - x, t.z - z) < map.trunkOf(t) + 0.4)) continue;
        met++;
        gone += r;
        break;
      }
    }
  }
  console.log(`hairpins: ${Math.round((met / wide) * 100)}% of bikes that run wide meet a tree, ${(gone / met).toFixed(0)} m on (${wide} tried)`);
  if (met / wide < 0.85) fail("too easy to miss the trees in a hairpin");
  /* Cutting a corner must not count: only road that was ridden does. */
  const run = M.newRun("switchbacks");
  const [from] = M.spanOf("switchbacks");
  const at = (s: number, d: number) => map.pointAt(s, d);
  for (const [s, d] of [[from, 2], [from + 5, 2], [from + 60, 40], [from + 300, 2], [from + 301, 2]] as const) M.stepRun(run, map, at(s, d).x, at(s, d).z, 8, 0.1);
  if (run.at > 0.02 || run.where !== "skipped") fail(`skipping road still counts (${run.at.toFixed(2)}, ${run.where})`);
}
{
  const total = (id: M.LevelId, clean: number) => Array.from({ length: MARKS }, (_, i) => markPay(id, i + 1)).reduce((n, v) => n + v, 0) + finishPay(id, clean);
  console.log(`rewards:  ${M.LEVELS.map((id) => `${id} ${total(id, 0.6)} to ${total(id, 1)}`).join(", ")} coins`);
  const short = Math.max(...M.LEVELS.filter((id) => id !== "full").map((id) => total(id, 1)));
  if (total("full", 0.5) < short * 6) fail("the whole road should pay far more than one level");
  const good = (id: M.LevelId, clean: number) => 100 - finishChances(id, clean).common - finishChances(id, clean).uncommon;
  if (!(good("full", 1) > good("full", 0.7) && good("full", 0.7) > good("gap", 1) && good("gap", 1) > good("gap", 0.7))) fail("the odds are in the wrong order");
  for (const id of M.LEVELS) if (Math.abs(Object.values(finishChances(id, 1)).reduce((n, v) => n + v, 0) - 100) > 0.11) fail("the odds do not add up to 100");
}
console.log(bad ? `${bad} FAILED` : "ALL OK");
process.exit(bad ? 1 : 0);
