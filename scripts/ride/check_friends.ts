/**
 * Racing friends without a browser: the street race can be ridden, the mountain riders make it to the
 * end in their lane at a pace like the player's, and the room rules refuse what they should.
 * Run: npx esbuild scripts/ride/check_friends.ts --bundle --platform=node --format=esm --outfile=/tmp/f.mjs && node /tmp/f.mjs
 */
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { CODE, cleanName, cleanSetup, cleanTape, isPose, newCode } from "../../src/config/rooms";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import { collidesAt, openCutAt, surfaceAtPoint } from "../../src/ride/city/layout";
import { STREET, STREET_M, STREET_START, newSprint, sprintAt, stepSprint, streetWay } from "../../src/ride/city/sprint";
import { createTape, tapeAt } from "../../src/ride/live";
import { PACK, newPack, stepPack } from "../../src/ride/mountain/pack";
import { readMountain, spanOf } from "../../src/ride/mountain/layout";
import { rideSpec } from "../../src/ride/rideModel";

let bad = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) bad++;
};

/* The street race, ridden corner to corner at 45 mph. */
{
  const s = newSprint();
  let [x, z] = [STREET_START.x, STREET_START.z];
  let blocked = 0;
  let last = -99;
  let back = 0;
  let aim = 0;
  for (let i = 0; i < 60 * 200 && s.phase !== "done"; i++) {
    stepSprint(s, x, z, 1 / 60);
    if (s.phase !== "run") continue;
    /* Down the middle of the street to each corner, not across the sidewalk. */
    if (aim < STREET.length - 1 && Math.hypot(STREET[aim][0] - x, STREET[aim][1] - z) < 0.5) aim++;
    const [gx, gz] = STREET[aim];
    /* Aim a little past the last one: it is a line, not a corner. */
    const tx = aim === STREET.length - 1 ? gx - 6 : gx;
    const d = Math.hypot(tx - x, gz - z) || 1;
    x += ((tx - x) / d) * (20 / 60);
    z += ((gz - z) / d) * (20 / 60);
    if (surfaceAtPoint(x, z, 1) !== "road" || collidesAt(x, z, 0.5, 1) || openCutAt(x, z, 1)) blocked++;
    const at = sprintAt(s, x, z);
    if (at < last - 16) back++;
    last = at;
  }
  check(s.phase === "done", `the street race finishes: ${(STREET_M / 1609.34).toFixed(2)} miles in ${s.time.toFixed(1)} s at 45 mph`);
  check(blocked === 0, `it is open road all the way (${blocked} blocked spots)`);
  check(back === 0, "progress never jumps back");
}

/* The same race by someone who has never seen it: they only ride where the arrow points. */
for (const mph of [28, 45, 60]) {
  const s = newSprint();
  let { x, z, yaw } = STREET_START;
  let off = 0;
  const v = mph * 0.44704;
  for (let i = 0; i < 60 * 260 && s.phase !== "done"; i++) {
    stepSprint(s, x, z, 1 / 60);
    if (s.phase !== "run") continue;
    const way = streetWay(s, x, z, v);
    const turn = Math.atan2(Math.sin(way - yaw), Math.cos(way - yaw));
    const slow = Math.min(1, 1 - Math.min(0.6, Math.abs(turn) * 0.9));
    yaw += Math.max(-2, Math.min(2, turn * 4)) / 60;
    x += Math.sin(yaw) * v * slow / 60;
    z -= Math.cos(yaw) * v * slow / 60;
    if (surfaceAtPoint(x, z, 1) !== "road" || collidesAt(x, z, 0.5, 1)) off++;
  }
  check(s.phase === "done" && off === 0, `following only the arrow at ${mph} mph finishes in ${s.time.toFixed(1)} s (${off} spots off the road)`);
  /* Ten meters short of the first corner it already leans into the turn. */
  const t = newSprint();
  while (t.phase !== "run") stepSprint(t, STREET_START.x, STREET_START.z, 0.1);
  check(streetWay(t, STREET[0][0] + 10, STREET[0][1], v) + Math.PI / 2 > 0.3, `at ${mph} mph the arrow swings before the corner`);
}
{
  const s = newSprint();
  while (s.phase !== "run") stepSprint(s, STREET_START.x, STREET_START.z, 0.1);
  check(Math.abs(streetWay(s, STREET_START.x + 60, STREET_START.z) + Math.PI / 2) < 0.2, "it points back at the route for a rider who went the wrong way");
}

/* The mountain riders on a slow and a fast bike. */
{
  const raw = gunzipSync(fs.readFileSync("public/ride/big-basin.bin"));
  const m = readMountain(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength) as ArrayBuffer);
  for (const [name, choices] of [["starter bike", BUILD_DEFAULTS], ["fast bike", { ...BUILD_DEFAULTS, motorId: "qs200-90h", controllerId: "fardriver-nd72360", series: 20, ampHours: 40 }]] as const) {
    const spec = rideSpec(choices);
    let seed = 5;
    const pack = newPack("gap", 1200, 6, 200, PACK, () => (seed = (seed * 16807) % 2147483647) / 2147483647);
    const [from, to] = spanOf("gap");
    let out = 0;
    let steps = 0;
    let me = from;
    /* Cars both ways, as on the road: a rider over the line must never meet one. */
    const cars = [0, 1, 2, 3, 4, 5].map((i) => ({ s: from + 60 + i * 130, dir: (i % 3 === 2 ? 1 : -1) as 1 | -1, speed: 9 }));
    let [hits, over, pegs, up, down] = [0, 0, 0, 0, 0];
    for (let t = 0; t < 400 && pack.some((r) => r.finish === null); t += 1 / 60) {
      me += Math.min(spec.topSpeedMps * 0.9, 13) / 60;
      stepPack(pack, m, spec, "gap", { s: me, d: 1.9, speed: 10 }, t, 1 / 60, cars);
      for (const c of cars) {
        c.s += (c.speed * c.dir) / 60;
        if (c.s < me - 60) c.s = Math.max(...pack.map((r) => r.s)) + 300 + (c.s % 90);
        for (const r of pack) if (r.finish === null && Math.abs(c.s - r.s) < 2.8 && Math.abs(r.d - c.dir * 2) < 1.2) hits++;
      }
      for (const r of pack) if (r.finish === null) (r.d < 0 && over++, r.peg > 0.6 && pegs++, r.nose > 0.3 && up++, r.nose < -0.15 && down++);
      for (const r of pack) if (r.finish === null) (steps++, ((r.d < 0 && !r.over && r.vd <= 0) || r.d > 3.9) && out++);
    }
    const times = pack.map((r) => r.finish ?? Infinity);
    check(times.every(Number.isFinite), `${name}: all ${PACK} riders finish level 1, in ${times.map((t) => t.toFixed(0)).join(", ")} s`);
    check(up > 30, `${name}: ${(up / 60).toFixed(1)} s of wheelies and ${(down / 60).toFixed(1)} s of stoppies`);
    check(hits === 0, `${name}: no rider touches a car (${hits} frames), over the yellow ${((over / steps) * 100).toFixed(1)}% and on a peg ${((pegs / steps) * 100).toFixed(1)}% of the way`);
    check(out / steps < 0.09, `${name}: in their lane ${(100 - (out / steps) * 100).toFixed(1)}% of the way`);
    check(pack.every((r) => Math.abs(r.gear - 1200) <= 36 && Math.abs(r.top - 1) <= 0.03 && r.under === r.gear < 1200 && (r.top < 1) === r.under && Number.isFinite(r.lean)), `${name}: gear scores near 1,200: ${pack.map((r) => r.gear).join(", ")}`);
    check((to - from) / Math.min(...times) < spec.topSpeedMps * 1.1, `${name}: nobody is quicker than the bike could be`);
  }
}

/* The rules both sides share. */
check(Array.from({ length: 500 }, newCode).every((c) => CODE.test(c)), "room codes are six clear letters and digits");
check(cleanName("<b>Al</b>\u202e  x".repeat(9)).length <= 20 && !/[<>\u202e]/.test(cleanName("<b>Al\u202e")), "names lose tags and tricks");
check(cleanSetup({ map: "nope" }) === null && cleanSetup({ map: "city", laps: 99 })?.laps === 1, "a made-up race setup is refused or put right");
check(!isPose([1, 2, 3]) && !isPose(Array(9).fill(Number.NaN)) && !isPose(Array(9).fill(1e9)) && isPose(Array(9).fill(1)), "positions must be nine sane numbers");
{
  const tape = createTape();
  for (let t = 0; t < 1200; t += 1 / 30) tape.add(t, t * 10, 1, 5, 0.2, 0);
  const got = { ...tape.take(), setup: { map: "mountain" }, name: "A", gear: 5, build: "", time: 1200 };
  const kept = cleanTape(JSON.parse(JSON.stringify(got)));
  check(kept !== null && JSON.stringify(got).length < 260000, `a 20 minute run fits in a link (${(JSON.stringify(got).length / 1000).toFixed(0)} kB)`);
  const p = kept && tapeAt(kept, 600);
  check(!!p && Math.abs(p[0] - 6000) < 12, "and plays back in the right place");
  check(cleanTape({ ...got, path: ["x"] }) === null, "a broken run is refused");
}
console.log(bad ? `${bad} FAIL` : "ALL FRIENDS CHECKS PASS");
process.exit(bad ? 1 : 0);
