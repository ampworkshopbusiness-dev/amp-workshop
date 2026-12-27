/* Sanity checks for src/ride/city/layout.ts: every tunnel can be ridden through, nothing solid
   stands on a road, and the start is clear.
   Usage: node scripts/city/check_layout.mjs */
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../..");
const dir = mkdtempSync(join(tmpdir(), "amplayout-"));
const out = join(dir, "layout.mjs");
await build({ entryPoints: [join(root, "src/ride/city/layout.ts")], bundle: true, format: "esm", platform: "neutral", outfile: out, logLevel: "silent" });
const L = await import(pathToFileURL(out).href);
const sky = join(dir, "skyway.mjs");
await build({ entryPoints: [join(root, "src/ride/city/skyway.ts")], bundle: true, format: "esm", platform: "neutral", outfile: sky, logLevel: "silent" });
const { COLUMNS } = await import(pathToFileURL(sky).href);
rmSync(dir, { recursive: true, force: true });

let fails = 0;
const ok = (cond, msg) => {
  if (!cond) fails += 1;
  console.log(cond ? "ok  " : "FAIL", msg);
};

ok(L.CITY_LINES.length === L.GRID_N && L.GRID_N === L.BLOCKS + 1, `grid of ${L.BLOCKS} x ${L.BLOCKS} blocks`);

for (const u of L.UNDERPASSES) {
  let y = 0.03;
  let step = 0;
  let low = 0;
  let hits = 0;
  const s0 = u.a + (u.rampA ? -6 : 1);
  const s1 = u.b + (u.rampB ? 6 : -1);
  y = u.rampA ? y : -5.1;
  for (let s = s0; s <= s1; s += 0.3) {
    const [x, z] = u.axis === "x" ? [s, u.at + 2] : [u.at + 2, s];
    const h = L.heightAtPoint(x, z, y + 0.6);
    step = Math.max(step, Math.abs(h - y));
    low = Math.min(low, h);
    y = h;
    if (L.collidesAt(x, z, 0.42, y + 0.6)) hits += 1;
  }
  ok(hits === 0 && step < 0.35 && low < -3, `tunnel ${u.id}: ${(u.b - u.a).toFixed(0)} m, down to ${low.toFixed(1)} m, ${hits} hits`);
}

let onRoad = 0;
let count = 0;
let tall = 0;
for (let bx = 0; bx < L.BLOCKS; bx++)
  for (let bz = 0; bz < L.BLOCKS; bz++)
    for (const p of L.blockPlan(bx, bz).parcels) {
      count += 1;
      if (p.h > 60) tall += 1;
      const corners = [-1, 0, 1].flatMap((sx) => [-1, 0, 1].map((sz) => [p.x + (sx * p.w) / 2, p.z + (sz * p.d) / 2]));
      if (corners.some(([x, z]) => L.surfaceAtPoint(x, z) === "road" || L.openCutAt(x, z))) onRoad += 1;
    }
ok(onRoad === 0, `${count} buildings, ${tall} over 60 m, ${onRoad} on a road`);
/* The train's pillars are the one thing meant to stand in a road: dead center, lanes clear. */
const pillars = L.RAIL_PILLARS;
const offLine = pillars.filter((p) => Math.min(L.nearestLine(p.x).dist, L.nearestLine(p.z).dist) > 0.1);
ok(offLine.length === 0, `${pillars.length} train pillars, ${offLine.length} off the median`);
/* The raised roads stand on columns in the road below. scripts/ride/check_skyway.ts checks those. */
const isPillar = (o) => [...pillars, ...COLUMNS].some((p) => Math.hypot(p.x - o.x, p.z - o.z) < 0.01);
const blocked = L.allObstacles().filter((o) => L.surfaceAtPoint(o.x, o.z) === "road" && !isPillar(o));
ok(blocked.length === 0, `${L.allObstacles().length} posts and trees, ${blocked.length} on a road`);
ok(L.surfaceAtPoint(L.SPAWN.x, L.SPAWN.z) === "road" && !L.collidesAt(L.SPAWN.x, L.SPAWN.z, 0.5, 0), "start is on a clear road");

console.log(fails ? "LAYOUT CHECK: FAIL" : "LAYOUT CHECK: PASS");
process.exit(fails ? 1 : 0);
