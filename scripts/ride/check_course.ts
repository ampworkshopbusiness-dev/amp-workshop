/**
 * Rides the obstacle course with the real ride physics and a simple driver.
 *
 *   npx esbuild scripts/ride/check_course.ts --bundle --platform=node --format=esm --outfile=<tmp>/course.mjs && node <tmp>/course.mjs
 *
 * Add a track name (dirt, circuit, serpent, needle) to check that one only.
 *
 * Fails when the lap does not close, when a gate is unreachable, when the default build
 * cannot finish in about two minutes, or when 30 and 60 frames a second disagree.
 */
import { chassisList } from "../../src/data/chassis";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import * as C from "../../src/ride/course/layout";
import { newRun } from "../../src/ride/course/track";
import { CIRCUITS, hitsBuilding } from "../../src/ride/circuit/layout";
import { createRideState, createVerticalState, easeSteer, rideSpec, stepRide } from "../../src/ride/rideModel";
import { CLOSE, RIDERS, createRivals, statsOf, playerSpot, stepRivals } from "../../src/ride/course/rivals";
import { BOOST, createExtras } from "../../src/ride/course/extras";
import { driveCourse } from "../../src/ride/course/physics";

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const only = process.argv[2];
const on = (id: string) => !only || only === id;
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

function lap(spec: ReturnType<typeof rideSpec>, fps: number, skill: number, loose = false) {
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
    const next = stepRide(st, input, spec, dt, "balanced", { loose });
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
/* Every frame has to be able to finish. */
const dirt: Record<string, number> = {};
for (const c of chassisList) {
  const own = rideSpec({ ...BUILD_DEFAULTS, chassisId: c.id });
  const r = lap(own, 60, 1, true);
  const quick = lap({ ...own, topSpeedMph: 45 * c.ride.top, topSpeedMps: 45 * 0.44704 * c.ride.top, accelMps2: 5 * c.ride.pull }, 60, 1, true);
  dirt[c.id] = r.time;
  console.log(`dirt race on the ${c.id} frame: ${r.done ? r.time.toFixed(1) : "DNF"}, 45 mph build ${quick.done ? quick.time.toFixed(1) : "DNF"}`);
  if (!r.done || !quick.done) fail(`the ${c.id} frame cannot finish the dirt race`);
}
if (Object.values(dirt).some((t) => t < dirt.heavy)) fail("the heavy frame should be the quickest in the dirt race");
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
/* The circuit: the same engine on asphalt, where the tires' real grip decides how fast a corner goes. */
for (const [id, { track: K, corners: CORNERS, solids: CIRCUIT_SOLIDS }] of Object.entries(CIRCUITS)) {
  if (!on(id)) continue;
  console.log(`--- ${id}`);
  const end = K.pointAt(K.LAP - 1e-6);
  if (Math.hypot(end.x, end.z) > 0.01) fail("the circuit does not close");
  for (let s = 0; s < K.LAP; s += 1)
    for (const d of [-K.HALF_WIDTH, 0, K.HALF_WIDTH]) {
      const p = K.pointAt(s, d);
      const q = K.locate(p.x, p.z);
      const gap = Math.abs(q.s - s);
      if (Math.min(gap, K.LAP - gap) > 0.8 || Math.abs(q.d - d) > 0.1) fail(`the circuit overlaps itself at s=${s} d=${d}`);
      if (hitsBuilding(p.x, p.z, 1)) fail(`a building stands on the circuit at s=${s}`);
      if (CIRCUIT_SOLIDS.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + 2)) fail(`a tire wall is too close to the circuit at s=${s}`);
    }
  const lapOf = (mph: number, treadId: string, skill: number) => {
    const spec = { ...rideSpec({ ...BUILD_DEFAULTS, treadId }), topSpeedMph: mph, topSpeedMps: mph * 0.44704, accelMps2: 2 + mph / 12 };
    const hold = (K.side ?? 0) * (spec.tread?.dry.turn ?? 1);
    const dt = 1 / 60;
    let st = createRideState(K.START.x, K.START.z, K.START.yaw);
    let vert = createVerticalState(0.06);
    const run = newRun();
    let steer = 0;
    let off = 0;
    let heat = 0;
    let hotAt = 0;
    for (let i = 0; i < 260 * 60 && run.phase !== "done"; i++) {
      const here = K.locate(st.x, st.z);
      const aim = K.pointAt(here.s + 4 + st.speedMps * 0.45);
      const err = wrap(Math.atan2(aim.x - st.x, -(aim.z - st.z)) - st.yaw);
      let limit = 200;
      for (let u = 0; u < 120; u += 2) {
        const s = (here.s + u) % K.LAP;
        const g = K.SEGMENTS.find((q) => s >= q.s0 && s <= q.s0 + q.len);
        if (g?.r) limit = Math.min(limit, Math.sqrt((Math.min(Math.sqrt(hold * Math.abs(g.r)) * 0.92, Math.abs(g.r) * 1.6) * skill) ** 2 + 2 * 6.5 * Math.max(0, u - 3)));
      }
      const go = run.phase === "run";
      steer = easeSteer(steer, err > 0.05 ? 1 : err < -0.05 ? -1 : 0, st.speedMps, dt);
      const next = stepRide(st, { throttle: go && st.speedMps < limit ? 1 : 0, brake: st.speedMps > limit + 0.6 ? 1 : 0, steer }, spec, dt, "balanced", { sideMps2: K.side, brakes: K.brakes });
      vert = driveCourse(st, next, vert, dt, K).state;
      st = next;
      heat = Math.max(heat, st.brakeHeat ?? 0, st.rearHeat ?? 0);
      if (heat > 0.95 && !hotAt) hotAt = run.time;
      if (go && !K.onTrack(st.x, st.z)) off += dt;
      K.stepRun(run, st.x, st.z, dt);
    }
    return { time: run.phase === "done" ? run.time : Infinity, off, heat, hotAt };
  };
  console.log(`circuit ${K.LAP.toFixed(0)} m, ${CORNERS.length} turns, ${K.GATES.length} gates`);
  for (const mph of [28, 45, 80, 170]) {
    const laps = ["knobby", "slick"].map((t) => lapOf(mph, t, id === "needle" ? 0.84 : 0.92));
    const spec = { ...base, ...{ topSpeedMph: mph, topSpeedMps: mph * 0.44704, accelMps2: 2 + mph / 12 } };
    const field = createRivals(() => 0.7, 1, K);
    for (let t = 0; t < 400 && field.some((r) => r.finish === null); t += 1 / 60) stepRivals(field, spec, { s: (t * K.LAP) / laps[0].time, d: 30, speed: K.LAP / laps[0].time }, t, 1 / 60, K);
    const times = field.map((r) => r.finish ?? Infinity);
    console.log(`circuit at ${mph} mph: knobby ${laps[0].time.toFixed(1)}, slick ${laps[1].time.toFixed(1)}; field ${times.map((t) => t.toFixed(1)).join(" ")}; brakes reach ${Math.round(laps[0].heat * 100)}%${laps[0].hotAt ? `, cooked at ${laps[0].hotAt.toFixed(0)} s` : ""}`);
    if (laps.some((l) => !Number.isFinite(l.time))) fail(`${mph} mph cannot finish the circuit`);
    if (laps.some((l) => l.off > 0.5)) fail(`${mph} mph cannot stay on the circuit`);
    if (laps[1].time > laps[0].time + 0.1) fail("a slick is not the quick tire on asphalt");
    if (times.some((t) => !Number.isFinite(t))) fail("a racer did not finish the circuit");
    if (Math.min(...times) < laps[1].time * 0.8 || Math.max(...times) > laps[0].time * 1.4) fail(`the field is out of step at ${mph} mph`);
  }
  /* Too fast into the hairpin runs wide, and off the asphalt a bike slows down. */
  const hair = lapOf(80, "knobby", 1.9);
  console.log(`circuit flat out past the grip: ${hair.time.toFixed(1)} s, ${hair.off.toFixed(1)} s off the track`);
  if (hair.off < 1) fail("a corner taken far too fast does not run wide");
}
for (let who = 0; who < RIDERS.length; who++)
  for (const boss of [false, true]) if (Object.values(statsOf(who, boss)).some((k) => Math.abs(k - 1) > CLOSE + 1e-9)) fail(`racer ${who} is more than 3% off the player's bike`);
/* The six riders: every one finishes, they lean into the turn they are riding, and no two ride alike. */
for (const [name, track, set, spec] of [
  ["dirt", C.DIRT, C.EXTRAS, base],
  ...Object.entries(CIRCUITS).map(([id, q]) => [id, q.track, q.extras, { ...base, topSpeedMph: 62, topSpeedMps: 27.7, accelMps2: 6 }] as const),
] as const) {
  if (!on(name)) continue;
  const times = RIDERS.map(() => [] as number[]);
  const falls = RIDERS.map(() => 0);
  const lean = [0, 0];
  const pegged = RIDERS.map(() => 0);
  const stunts = [0, 0, 0];
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let race = 0; race < 45; race++) {
    const field = createRivals(random, 1, track);
    for (let t = 0; t < 400 && field.some((r) => r.finish === null); t += 1 / 60) {
      const was = field.map((r) => r.down);
      const s = field.reduce((n, r) => n + r.s, 0) / field.length;
      stepRivals(field, spec, { s, d: 40, speed: 0 }, t, 1 / 60, track, set.pads);
      field.forEach((r, i) => {
        if (r.down > was[i]) falls[r.who]++;
        if (r.peg > 0.6) pegged[r.who]++;
        if (r.finish === null) (r.nose > 0.3 && stunts[0]++, r.nose < -0.15 && stunts[1]++, Math.abs(r.twist) > 0.3 && !r.vert.grounded && stunts[2]++);
        const at = ((r.s % track.LAP) + track.LAP) % track.LAP;
        const g = track.SEGMENTS.find((q) => at > q.s0 + q.len * 0.45 && at < q.s0 + q.len * 0.7);
        if (g?.r && !r.down && r.speed > 6 && r.finish === null) lean[Math.sign(r.lean) === Math.sign(g.r) ? 0 : 1]++;
        if (![r.s, r.d, r.lean, r.bars, r.sag, r.vert.y].every(Number.isFinite) || Math.abs(r.d) > track.HALF_WIDTH + 2) fail(`${name}: a racer is lost at d=${r.d}`);
        if (track === C.DIRT && at > C.SPLIT.s0 && at < C.SPLIT.s1 && r.vert.vy > 9) fail(`${name}: a racer was thrown up the side of the split`);
      });
    }
    for (const r of field) times[r.who].push(r.finish ?? Infinity);
  }
  const mean = times.map((q) => q.reduce((n, x) => n + x, 0) / q.length);
  console.log(`${name} racers: average ${mean.map((t) => t.toFixed(1)).join(" ")} s, falls a race ${falls.map((n, i) => (n / times[i].length).toFixed(2)).join(" ")}, leaning in ${((lean[0] / (lean[0] + lean[1])) * 100).toFixed(1)}%`);
  console.log(`${name} racers: seconds on a peg a race ${pegged.map((n, i) => (n / 60 / times[i].length).toFixed(1)).join(" ")}`);
  console.log(`${name} racers: ${stunts.map((n) => (n / 60 / 45).toFixed(1)).join(" / ")} s a race of wheelies / stoppies / whips`);
  if (!stunts[0]) fail(`${name}: nobody pops a wheelie`);
  if (name !== "dirt" ? pegged.filter((n) => n > 0).length < 4 : pegged.some((n) => n)) fail(`${name}: pegs are dragged on asphalt only`);
  if (mean.some((t) => !Number.isFinite(t))) fail(`${name}: a racer did not finish`);
  if (Math.max(...mean) > Math.min(...mean) * 1.14) fail(`${name}: the riders are too far apart to race each other`);
  if (lean[1] > lean[0] * 0.03) fail(`${name}: racers lean the wrong way`);
  /* Everything to ride for is on the track, reachable, and worth having. */
  const extras = createExtras(track, set);
  for (const q of [...set.pads, ...set.coins, ...set.apexes]) if (!track.onTrack(track.pointAt(q.s, q.d).x, track.pointAt(q.s, q.d).z)) fail(`${name}: something to pick up is off the track at s=${q.s.toFixed(0)}`);
  for (const q of [...set.pads, ...set.coins]) if (set.mud.some((m) => q.s > m.s && q.s < m.s + m.len && Math.abs(q.d - m.d) < m.half)) fail(`${name}: a coin or pad is in the mud`);
  const got = { coin: 0, pad: 0, apex: 0 };
  for (const lane of [...new Set([...set.pads, ...set.coins, ...set.apexes].map((q) => q.d))]) {
    extras.step(track.LAP - 0.5, lane, 0, true, 1 / 60);
    for (let s = 0; s < track.LAP; s += 1.4) for (const e of extras.step(s, lane, track.heightOn(s, lane), true, 1 / 60)) got[e.kind]++;
  }
  console.log(`${name} extras: ${got.coin}/${set.coins.length} coins from the ground, ${got.pad} pads, ${got.apex} corners; a pad is ${BOOST.secs} s`);
  if (got.pad < set.pads.length || got.apex < set.apexes.length || got.coin < set.coins.length * 0.6) fail(`${name}: something cannot be reached`);
}
/* A gate ridden past is called out until the rider goes back for it, and never on a clean lap. */
for (const track of [C.DIRT, ...Object.values(CIRCUITS).map((c) => c.track)]) {
  const run = newRun(1);
  run.phase = "run";
  let [wrong, seen] = [0, 0];
  for (let s = -3; s < track.LAP + 2; s += 0.5) {
    const p = track.pointAt((s + track.LAP) % track.LAP);
    track.stepRun(run, p.x, p.z, 1 / 60);
    if (track.passed(run, p.x, p.z)) wrong++;
  }
  const skip = newRun(1);
  [skip.phase, skip.next] = ["run", 2];
  for (let s = track.GATES[2] - 20; s < track.GATES[2] + 60; s += 0.5) {
    const p = track.pointAt((s + track.LAP) % track.LAP);
    if (track.passed(skip, p.x, p.z)) seen++;
  }
  if (wrong || run.phase !== "done" || seen < 90) fail(`${track.id}: the missed gate warning is wrong (${wrong} false, ${seen} seen)`);
}
process.exit(bad ? 1 : 0);
