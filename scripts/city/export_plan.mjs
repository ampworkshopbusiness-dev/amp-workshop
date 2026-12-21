/* Dumps the revision 2 city layout to scripts/city/out/plan.json for the Blender road-plan
   builder and the PIL label overlay. Usage: node scripts/city/export_plan.mjs */
import { build } from "esbuild";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const here = resolve(import.meta.dirname);
const root = resolve(here, "../..");
const dir = mkdtempSync(join(tmpdir(), "amplan-"));
const out = join(dir, "layout.mjs");
await build({
  entryPoints: [join(root, "src/ride/city/layout.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  outfile: out,
  logLevel: "silent",
});
const L = await import(pathToFileURL(out).href);
rmSync(dir, { recursive: true, force: true });

const blocks = [];
for (let bx = 0; bx < L.BLOCKS; bx++) {
  for (let bz = 0; bz < L.BLOCKS; bz++) {
    const p = L.blockPlan(bx, bz);
    blocks.push({
      bx, bz, kind: p.kind,
      parcels: p.parcels, trees: p.trees, parking: p.parking ?? null,
      parkedCars: p.parkedCars, colliders: p.colliders, rocks: p.rocks,
    });
  }
}

/* Terrain heightfield for the Blender ground mesh (covers -560..560). */
const T0 = -560, T1 = 560, TS = 20;
const terrain = [];
for (let z = T0; z <= T1 + 1e-6; z += TS) {
  const row = [];
  for (let x = T0; x <= T1 + 1e-6; x += TS) row.push(+L.terrainHeight(x, z).toFixed(3));
  terrain.push(row);
}

const plan = {
  meta: {
    title: "Amp City - Road Plan v2b",
    subtitle: "15 x 15 tiles of 64 m = 960 m x 960 m; Jump Yard 3x3, Raceway 3x2, superblocks, long curves + diagonal",
    date: "2026-12-19",
    tiles: L.TILES, tile: L.CHUNK_SIZE, size: L.CITY_SIZE, blocks: L.BLOCKS,
    bound: L.CITY_BOUND, fence: L.FENCE, gridMin: L.GRID_MIN, worldHalf: 560,
  },
  lines: L.CITY_LINES,
  belt: L.BELT,
  crosstown: L.CROSSTOWN,
  beltCenter: L.BELT_CENTER,
  crosstownProfile: Array.from({ length: 113 }, (_, i) => {
    const x = -448 + i * 8;
    return { x, y: +L.crosstownY(x).toFixed(3) };
  }),
  ramps: L.FWY_RAMPS.map((r) => ({
    id: r.id, name: r.name, kind: r.kind, system: r.system, destination: r.destination,
    halfW: r.halfW, pts: r.pts.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(3) })),
    x: +r.x.toFixed(2), z: +r.z.toFixed(2), yaw: +r.yaw.toFixed(3),
    surfaceX: +r.surfaceX.toFixed(2), surfaceZ: +r.surfaceZ.toFixed(2),
    divergesFrom: r.divergesFrom ?? null, mergesInto: r.mergesInto ?? null,
  })),
  lanes: L.FREEWAY_LANES.map((l) => ({
    id: l.id, name: l.name, kind: l.kind, laneHalf: l.laneHalf, speed: l.speed,
    closed: !!l.closed, mergesInto: l.mergesInto ?? null, divergesFrom: l.divergesFrom ?? null,
    pts: l.pts.map((p) => ({ x: +p.x.toFixed(2), z: +p.z.toFixed(2), y: +p.y.toFixed(3) })),
  })),
  info: L.FREEWAY_INFO,
  landmarks: L.LANDMARKS,
  spawn: L.SPAWN,
  signals: L.SIGNAL_JUNCTIONS,
  stops: L.STOP_JUNCTIONS,
  curvedRoads: L.CURVED_ROADS,
  straightRoads: L.STRAIGHT_ROADS,
  surfaceRoads: L.SURFACE_ROADS,
  streetRuns: L.STREET_RUNS,
  closedStreets: L.CLOSED_STREETS,
  superblocks: L.allSuperblocks(),
  jumpYard: L.JUMP_YARD,
  racetrack: L.RACETRACK,
  racetrackPath: L.RACETRACK_PATH,
  dirtLots: L.DIRT_LOTS,
  sandRamps: L.RAMPS,
  columns: L.freewayColumns().map((c) => ({ x: +c.x.toFixed(2), z: +c.z.toFixed(2), y: +c.y.toFixed(3), h: +c.h.toFixed(2), r: c.r })),
  terrain: { min: T0, max: T1, step: TS, rows: terrain },
  blocks,
};

mkdirSync(join(here, "out"), { recursive: true });
writeFileSync(join(here, "out", "plan.json"), JSON.stringify(plan));
const parcels = blocks.reduce((a, b) => a + b.parcels.length, 0);
const parked = blocks.reduce((a, b) => a + b.parkedCars.length, 0);
const trees = blocks.reduce((a, b) => a + b.trees.length, 0);
console.log(JSON.stringify({
  out: "scripts/city/out/plan.json",
  ramps: plan.ramps.length, lanes: plan.lanes.length, signals: plan.signals.length, stops: plan.stops.length,
  landmarks: plan.landmarks.length, parcels, parked, trees, columns: plan.columns.length,
  terrainGrid: `${terrain[0].length}x${terrain.length}`,
  rampsOnOff: plan.ramps.filter((r) => r.kind !== "link").length, rampsLink: plan.ramps.filter((r) => r.kind === "link").length,
}, null, 1));
