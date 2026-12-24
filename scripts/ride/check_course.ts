/**
 * Rides the obstacle course with the real ride physics and a simple driver.
 *
 *   npx esbuild scripts/ride/check_course.ts --bundle --platform=node --format=esm --outfile=<tmp>/course.mjs && node <tmp>/course.mjs
 *
 * Fails when the lap does not close, when a gate is unreachable, when the default build
 * cannot finish in about two minutes, or when 30 and 60 frames a second disagree.
 */
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as C from "../../src/ride/course/layout";
import { createRideState, createVerticalState, easeSteer, rideSpec, stepRide } from "../../src/ride/rideModel";
import { createRivals, playerSpot, stepRivals } from "../../src/ride/course/rivals";
import { driveCourse } from "../../src/ride/course/physics";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
let bad = 0;
const fail = (m: string) => {
  bad++;
  console.error("FAIL", m);
};

const end = C.pointAt(C.LAP - 1e-6);
if (Math.hypot(end.x, end.z) > 0.01) fail(`lap does not close: ${end.x.toFixed(2)}, ${end.z.toFixed(2)}`);
for (let s = 0; s < C.LAP; s += 0.5) {
  for (const d of [-3, 0, 3]) {
    const p = C.pointAt(s, d);
    const q = C.locate(p.x, p.z);
    const gap = Math.abs(q.s - s);
    if (Math.min(gap, C.LAP - gap) > 0.6 || Math.abs(q.d - d) > 0.1) fail(`track overlaps itself at s=${s} d=${d} -> ${q.s.toFixed(1)}, ${q.d.toFixed(2)}`);
  }
}

/** Line through the slalom: opposite side to each drum. */
const drums = C.SOLIDS.filter((o) => o.kind === "drum").map((o) => C.locate(o.x, o.z));
function lineAt(s: number): number {
  for (let i = 0; i < drums.length; i++) {
    const a = drums[i];
    const b = drums[i + 1];
    const side = (k: { d: number }) => (k.d > 0 ? -1.05 : 1.05);
    if (i === 0 && s < a.s && s > a.s - 8) return side(a);
    if (b && s >= a.s && s < b.s) return side(a) + (side(b) - side(a)) * ((s - a.s) / (b.s - a.s));
    if (!b && s >= a.s && s < a.s + 5) return side(a);
  }
  return 0;
}

function lap(spec: ReturnType<typeof rideSpec>, fps: number, skill: number) {
  const dt = 1 / fps;
  const p0 = C.START;
  let st = createRideState(p0.x, p0.z, p0.yaw);
  let vert = createVerticalState(0.06);
  const run = C.newRun();
  let hits = 0;
  let air = 0;
  let top = 0;
  let off = 0;
  let steer = 0;
  for (let i = 0; i < 240 * fps && run.phase !== "done"; i++) {
    const here = C.locate(st.x, st.z);
    const ahead = 3.2 + st.speedMps * 0.42;
    const aim = C.pointAt(here.s + ahead, lineAt((here.s + ahead) % C.LAP));
    const want = Math.atan2(aim.x - st.x, -(aim.z - st.z));
    const err = wrap(want - st.yaw);
    /* Slow for the tightest corner within braking distance. */
    let limit = 99;
    for (let u = 0; u < 16; u += 1) {
      const s = (here.s + u) % C.LAP;
      const seg = C.SEGMENTS.find((g) => s >= g.s0 && s <= g.s0 + g.len);
      if (seg?.r) limit = Math.min(limit, Math.sqrt((Math.abs(seg.r) * 1.05 * skill) ** 2 + 2 * 6 * Math.max(0, u - 1)));
    }
    const go = run.phase === "run";
    steer = easeSteer(steer, err > 0.05 ? 1 : err < -0.05 ? -1 : 0, st.speedMps, dt);
    const input = {
      throttle: go && st.speedMps < limit ? 1 : 0,
      brake: st.speedMps > limit + 0.6 ? 1 : 0,
      steer,
    };
    const next = stepRide(st, input, spec, dt, "balanced");
    const v = driveCourse(st, next, vert, dt);
    vert = v.state;
    if (!vert.grounded) air += dt;
    st = next;
    top = Math.max(top, st.speedMps);
    if (go && !C.onTrack(st.x, st.z)) off += dt;
    for (const o of C.SOLIDS) if (Math.hypot(st.x - o.x, st.z - o.z) < o.r + 0.45 && vert.y < o.h + 0.5) hits++;
    C.stepRun(run, st.x, st.z, dt);
  }
  return { time: run.time, done: run.phase === "done", hits, air, top, off, splits: run.splits };
}

console.log(`lap ${C.LAP.toFixed(0)} m, ${C.GATES.length} gates, ${C.SOLIDS.length} solid things`);
const base = rideSpec(BUILD_DEFAULTS);
const fast = { ...base, topSpeedMph: 45, topSpeedMps: 45 * 0.44704, accelMps2: 6 };
for (const [name, spec] of [["default build", base], ["45 mph build", fast]] as const) {
  for (const skill of [0.8, 1, 1.15]) {
    const r = lap(spec, 60, skill);
    const slow = lap(spec, 30, skill);
    console.log(
      `${name} ${spec.topSpeedMph.toFixed(1)} mph skill ${skill}: ${r.done ? r.time.toFixed(2) : "DNF"} s (30fps ${slow.done ? slow.time.toFixed(2) : "DNF"}), air ${r.air.toFixed(1)} s, grass ${r.off.toFixed(1)} s, hits ${r.hits}, splits ${r.splits.map((x) => x.toFixed(1)).join(" ")}`,
    );
    if (!r.done || !slow.done) fail(`${name} did not finish`);
    else if (Math.abs(r.time - slow.time) > 1) fail(`${name} depends on the frame rate`);
    if (name === "default build" && skill === 1 && (r.time < 112 || r.time > 128)) fail(`default lap is ${r.time.toFixed(1)} s, wanted about 2 minutes`);
  }
}
/* Every tire gets round, and a knobby is the quick one on dirt. */
{
  const times = ["knobby", "dual", "supermoto", "slick"].map((treadId) => lap({ ...rideSpec({ ...BUILD_DEFAULTS, treadId }), topSpeedMph: 45, topSpeedMps: 45 * 0.44704, accelMps2: 6 }, 60, 0.8));
  console.log(`treads at 45 mph: ${times.map((r) => (r.done ? r.time.toFixed(1) : "DNF")).join(", ")} s`);
  if (times.some((r) => !r.done)) fail("a tread cannot finish the race");
  if (times[0].time > Math.min(...times.map((r) => r.time)) + 0.01) fail("a knobby is not the quickest on dirt");
}
/* More than one lap: every lap is timed on its own, and the field races the same distance. */
for (const laps of [2, 3, 5]) {
  const run = C.newRun(laps);
  const field = createRivals(() => 0.7, laps);
  let at = 0;
  let last = "";
  let rounds = 0;
  for (let t = 0; t < 1500 && run.phase !== "done"; t += 1 / 30) {
    if (run.phase === "run") at += base.topSpeedMps * 0.8 / 30;
    const p = C.pointAt(at % C.LAP);
    const e = C.stepRun(run, p.x, p.z, 1 / 30);
    if (e === "lap") rounds++;
    if (e) last = e;
    const spot = playerSpot(p.x, p.z, 8, run.next, false, run.lap);
    if (run.phase === "run") {
      if (Math.abs(spot.s - at) > 6) fail(`${laps} laps: the place is worked out from ${spot.s.toFixed(0)} m, not ${at.toFixed(0)}`);
      stepRivals(field, base, spot, run.time, 1 / 30);
    }
  }
  for (let t = run.time; t < 2200 && field.some((r) => r.finish === null); t += 1 / 30) stepRivals(field, base, { s: C.LAP * laps, d: 0, speed: 0 }, t, 1 / 30);
  const sum = run.lapTimes.reduce((n, x) => n + x, 0);
  console.log(`${laps} laps: ${run.lapTimes.map((x) => x.toFixed(1)).join(" + ")} = ${run.time.toFixed(1)} s; field ${field.map((r) => r.finish?.toFixed(0) ?? "DNF").join(" ")}`);
  if (last !== "finish" || rounds !== laps - 1 || run.lapTimes.length !== laps || Math.abs(sum - run.time) > 0.01) fail(`${laps} laps are not counted right`);
  if (run.splits.length !== C.GATES.length + 1) fail(`${laps} laps: ${run.splits.length} splits in the last one`);
  if (field.some((r) => r.finish === null || r.finish < run.time * 0.5)) fail(`${laps} laps: a racer did not ride them all`);
}
process.exit(bad ? 1 : 0);
