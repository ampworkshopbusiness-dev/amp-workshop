/**
 * Racing friends without a browser: the street race can be ridden, the mountain riders make it to the
 * end in their lane at a pace like the player's, and the room rules refuse what they should.
 * Run: npx esbuild scripts/ride/check_friends.ts --bundle --platform=node --format=esm --outfile=/tmp/f.mjs && node /tmp/f.mjs
 */
import fs from "node:fs";
import { gunzipSync } from "node:zlib";
import { CODE, cleanName, cleanSetup, cleanTape, isDeed, isPose, isShared, newCode, readCode } from "../../src/config/rooms";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import { collidesAt, openCutAt, surfaceAtPoint } from "../../src/ride/city/layout";
import { STREET, STREET_M, STREET_START, newSprint, sprintAt, stepSprint } from "../../src/ride/city/sprint";
import { createTape, tapeAt } from "../../src/ride/live";
import { PACK, newPack, stepPack } from "../../src/ride/mountain/pack";
import { readMountain, spanOf } from "../../src/ride/mountain/layout";
import { rideSpec } from "../../src/ride/rideModel";

let bad = 0;
const check = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) bad++;
};

/* What a room passes on: whole streets from the host, single hits from anyone, nothing odd or huge. */
{
  const code = newCode();
  check(readCode(` ${code.slice(0, 3).toLowerCase()}-${code.slice(3)} `) === code, "a code can be typed in small letters, with a dash or spaces");
  check(isShared({ w: [1, 0, 1, 1], v: Array(400).fill(9) }) && !isShared({ w: [1, 0, 1], v: [] }) && !isShared({ w: [1, 0, 1, 1], v: Array(701).fill(1) }) && !isShared({ w: [1, 0, 1, NaN], v: [] }), "the host's streets are numbers, and not too many");
  check(isDeed([1, 4, 2.5]) && !isDeed(["1", 2]) && !isDeed([1]) && !isDeed(Array(10).fill(1)), "a hit is a few numbers");
}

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
/* The neon walls and the arrows lie along this line, so all of it has to be open road. */
{
  let off = 0;
  let from = [STREET_START.x, STREET_START.z] as const;
  for (const to of STREET) {
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    for (let k = 0; k <= long; k += 2) {
      const [x, z] = [from[0] + ((to[0] - from[0]) * k) / long, from[1] + ((to[1] - from[1]) * k) / long];
      if (surfaceAtPoint(x, z, 1) !== "road" || collidesAt(x, z, 0.5, 1)) off++;
    }
    from = to as unknown as typeof from;
  }
  check(off === 0, `the street race follows open road all the way (${off} spots off it)`);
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
