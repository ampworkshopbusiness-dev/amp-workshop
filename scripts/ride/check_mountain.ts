/**
 * Rides every level of the mountain road with the real physics and a careful driver.
 *
 *   npx esbuild scripts/ride/check_mountain.ts --bundle --platform=node --format=esm --outfile=<tmp>/mountain.mjs && node <tmp>/mountain.mjs
 *
 * Fails when a level cannot be ridden clean, when something solid or a step in the ground is in
 * the lane, or when holding the throttle flat out also gets to the end.
 */
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as M from "../../src/ride/mountain/layout";
import { createRideState, rideSpec, stepRide } from "../../src/ride/rideModel";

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

const base = rideSpec(BUILD_DEFAULTS);
const quick = { ...base, topSpeedMph: 45, topSpeedMps: 45 * 0.44704, accelMps2: 6 };
function ride(level: M.LevelId, spec: typeof base, flatOut = false) {
  const dt = 1 / 60;
  const p = M.startOf(map, level);
  const run = M.newRun(level);
  let st = createRideState(p.x, p.z, p.yaw);
  for (let i = 0; i < 60 * 2400; i++) {
    const here = map.locate(st.x, st.z);
    if (!here) return { end: "lost", at: run.at, run };
    const aim = map.pointAt(here.s + 3 + st.speedMps * 0.4, M.LANE - 0.1);
    const err = wrap(Math.atan2(aim.x - st.x, -(aim.z - st.z)) - st.yaw);
    let limit = 99;
    for (let u = 0; u < 32; u += 2) limit = Math.min(limit, Math.sqrt((map.bendSpeed(Math.min(map.length - 20, here.s + u)) * 0.95) ** 2 + 2 * 4 * Math.max(0, u - 2)));
    if (flatOut) limit = 99;
    st = stepRide(st, { throttle: st.speedMps < limit ? 1 : 0, brake: st.speedMps > limit + 0.5 ? 1 : 0, steer: err > 0.03 ? 1 : err < -0.03 ? -1 : 0 }, spec, dt, "balanced", { sideMps2: M.SIDE_GRIP });
    const e = M.stepRun(run, map, st.x, st.z, st.speedMps, dt);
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
console.log(bad ? `${bad} FAILED` : "ALL OK");
process.exit(bad ? 1 : 0);
