/* Sanity checks for src/ride/city/layout.ts (revision 2). Bundles the TS with esbuild,
   imports it, and checks lane continuity, layer selection, collisions and block plans.
   Usage: node scripts/city/check_layout.mjs */
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../..");
const dir = mkdtempSync(join(tmpdir(), "amplayout-"));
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

let fails = 0;
const ok = (cond, msg) => {
  if (!cond) {
    fails += 1;
    console.log("FAIL:", msg);
  }
};
const near = (a, b, eps = 0.09) => Math.abs(a - b) <= eps;

console.log("grid", { BLOCKS: L.BLOCKS, GRID_N: L.GRID_N, GRID_MIN: L.GRID_MIN, lines: L.CITY_LINES.length, first: L.CITY_LINES[0], last: L.CITY_LINES[14], bound: L.CITY_BOUND, fence: L.FENCE });
ok(L.BLOCKS === 14 && L.GRID_N === 15 && L.CITY_LINES.length === 15 && L.CITY_LINES[7] === 0, "grid constants");

/* Lanes */
const lanes = L.FREEWAY_LANES;
const byId = new Map(lanes.map((l) => [l.id, l]));
console.log("lanes", lanes.length, "ring", lanes.filter((l) => l.kind === "ring").length, "crosstown", lanes.filter((l) => l.kind === "crosstown").length, "ramps", lanes.filter((l) => l.kind.startsWith("ramp")).length);
for (const l of lanes) {
  ok(l.pts.length >= 4, `lane ${l.id} has few points`);
  for (const p of l.pts) ok(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z), `lane ${l.id} non-finite point`);
  if (l.mergesInto) {
    const t = byId.get(l.mergesInto);
    ok(!!t, `lane ${l.id} mergesInto missing ${l.mergesInto}`);
    if (t) {
      const e = l.pts[l.pts.length - 1];
      let best = Infinity;
      for (const q of t.pts) best = Math.min(best, Math.hypot(q.x - e.x, q.z - e.z));
      ok(best < 0.25 && Number.isFinite(best), `lane ${l.id} end is ${best.toFixed(2)} m from ${l.mergesInto}`);
      const q = t.pts.reduce((a, b) => (Math.hypot(b.x - e.x, b.z - e.z) < Math.hypot(a.x - e.x, a.z - e.z) ? b : a));
      ok(Math.abs(q.y - e.y) < 0.25, `lane ${l.id} merge height ${e.y.toFixed(2)} vs ${q.y.toFixed(2)}`);
    }
  }
  if (l.divergesFrom) {
    const t = byId.get(l.divergesFrom);
    ok(!!t, `lane ${l.id} divergesFrom missing ${l.divergesFrom}`);
    if (t) {
      const e = l.pts[0];
      let best = Infinity;
      for (const q of t.pts) best = Math.min(best, Math.hypot(q.x - e.x, q.z - e.z));
      ok(best < 0.25, `lane ${l.id} start is ${best.toFixed(2)} m from ${l.divergesFrom}`);
    }
  }
}
const stepStats = (l) => {
  let mn = Infinity, mx = 0;
  for (let i = 0; i < l.pts.length - 1; i++) {
    const d = Math.hypot(l.pts[i + 1].x - l.pts[i].x, l.pts[i + 1].z - l.pts[i].z);
    mn = Math.min(mn, d); mx = Math.max(mx, d);
  }
  return [mn, mx];
};
for (const l of lanes) {
  const [mn, mx] = stepStats(l);
  ok(mn > 1 && mx < 14, `lane ${l.id} step range ${mn.toFixed(1)}..${mx.toFixed(1)} m`);
}
const ringIds = ["belt-cw-outer", "belt-cw-inner", "belt-ccw-outer", "belt-ccw-inner"];
for (const id of ringIds) {
  const l = byId.get(id);
  let len = 0;
  for (let i = 0; i < l.pts.length; i++) {
    const a = l.pts[i], b = l.pts[(i + 1) % l.pts.length];
    len += Math.hypot(b.x - a.x, b.z - a.z);
  }
  console.log("ring lane", id, "pts", l.pts.length, "len", len.toFixed(1), "closed", l.closed);
  ok(len > 1700 && len < 2000, `ring lane ${id} length ${len.toFixed(0)}`);
}

/* Surface ramps reach a junction at grade */
const gradePts = [];
for (const r of L.FREEWAY_INFO.ramps) {
  if (r.kind === "on" || r.kind === "off") {
    const onLineX = L.CITY_LINES.some((v) => near(v, r.surfaceX, 0.01));
    const onLineZ = L.CITY_LINES.some((v) => near(v, r.surfaceZ, 0.01));
    ok(onLineX && onLineZ, `ramp ${r.id} grade end (${r.surfaceX}, ${r.surfaceZ}) is not a junction`);
    gradePts.push([r.id, r.surfaceX, r.surfaceZ]);
  }
}
console.log("surface ramps", gradePts.length, "interchange links", L.FREEWAY_INFO.ramps.filter((r) => r.kind === "link").length);
console.log("ramps", L.FREEWAY_INFO.ramps.map((r) => `${r.id}[${r.kind}]->${r.destination} @(${r.surfaceX},${r.surfaceZ})`).join(" | "));

/* Layer selection */
const B = L.BELT.y, C = L.CROSSTOWN.y;
const tests = [
  ["belt deck east", 256, 100, 10.53, B],
  ["belt deck at merge lane", 250.4, 100, 10.53, B],
  ["street under belt east", 256, 100, 0.03, 0.03],
  ["belt under crosstown", 256, 2, 10.53, B],
  ["crosstown over belt", 256, 2, 15.53, C],
  ["street under both", 256, 2, 0.03, 0.03],
  ["crosstown mid", 0, 0, 15.53, C],
  ["crosstown mid street below", 0, 0, 0.03, 0.03],
  ["crosstown flat end", 288, 5.6, 15.53, C],
  ["crosstown sloped", 368, 5.6, L.crosstownY(368), L.crosstownY(368)],
  ["crosstown grade end", 448, 5.6, 0.03, L.ROAD_TOP + L.terrainHeight(448, 5.6)],
];
for (const [name, x, z, hint, want] of tests) {
  const got = L.heightAtPoint(x, z, hint);
  ok(near(got, want, 0.06), `heightAtPoint ${name}: got ${got.toFixed(3)} want ${want.toFixed(3)}`);
}
for (const r of L.FREEWAY_RAMPS) {
  const p = r.pts[Math.floor(r.pts.length / 2)];
  const got = L.heightAtPoint(p.x, p.z, p.y);
  ok(near(got, p.y, 0.12), `heightAtPoint ramp ${r.id} mid: got ${got.toFixed(2)} want ${p.y.toFixed(2)}`);
  ok(!L.collidesAt(p.x, p.z, 0.6, p.y), `collidesAt ramp ${r.id} mid should be free`);
}
const col = [
  ["belt edge off deck", 270, 100, 10.53, true],
  ["belt deck inside", 256, 100, 10.53, false],
  ["crosstown off deck", 100, 20, 15.53, true],
  ["crosstown deck inside", 100, 0, 15.53, false],
  ["crosstown under-viaduct street", 100, 0.03, 0.03, "base"],
  ["spawn street", 0, 112, 0.03, "base"],
];
for (const [name, x, z, hint, want] of col) {
  const got = L.collidesAt(x, z, 0.6, hint);
  if (want === "base") ok(got === L.collidesAt(x, z, 0.6), `collidesAt ${name}: deck flag differs from base (${got})`);
  else ok(got === want, `collidesAt ${name}: got ${got} want ${want}`);
}
ok(!L.collidesAt(L.SPAWN.x, L.SPAWN.z, 0.6), "spawn must be free");
const spawnSurf = L.surfaceAtPoint(L.SPAWN.x, L.SPAWN.z);
ok(spawnSurf === "road", `spawn surface ${spawnSurf}`);
for (const [id, x, z] of gradePts) ok(!L.collidesAt(x, z, 0.6), `grade junction ${id} (${x},${z}) is blocked`);
for (const r of L.FREEWAY_INFO.ramps) ok(!L.collidesAt(r.x, r.z, 0.4, L.heightAtPoint(r.x, r.z, r.kind === "link" ? (r.system === "interchange" ? 12.5 : 10) : 10.53)), `ramp mid ${r.id} blocked`);

/* Blocks */
let parcels = 0, parked = 0, trees = 0, colliders = 0, badRects = 0;
const kinds = {};
for (let bx = 0; bx < L.BLOCKS; bx++) {
  for (let bz = 0; bz < L.BLOCKS; bz++) {
    const p = L.blockPlan(bx, bz);
    kinds[p.kind] = (kinds[p.kind] ?? 0) + 1;
    parcels += p.parcels.length;
    parked += p.parkedCars.length;
    trees += p.trees.length;
    colliders += p.colliders.length;
    for (const c of p.parcels) {
      for (let i = 0; i <= 2; i++) for (let j = 0; j <= 2; j++) {
        const sx = c.x - c.w / 2 + (c.w * i) / 2, sz = c.z - c.d / 2 + (c.d * j) / 2;
        if (L.inFreewayCorridor(sx, sz, 0.3) || L.inCurvedRoadCorridor(sx, sz, 0.3)) badRects += 1;
      }
    }
  }
}
console.log("blocks", kinds);
console.log("totals", { parcels, parked, trees, colliders, badRects });
ok(badRects === 0, `${badRects} parcel corner samples inside freeway/curved corridors`);
ok(parcels > 400, `only ${parcels} building parcels`);
ok(parked > 100, `only ${parked} parked cars`);
ok(Object.values(kinds).every((n) => n > 0), "some block kind is unused: " + JSON.stringify(kinds));
const obs = L.allObstacles();
const cols = L.freewayColumns();
console.log("obstacles", obs.length, "columns", cols.length, "signals", L.SIGNAL_JUNCTIONS.length, "stops", L.STOP_JUNCTIONS.length);
ok(cols.length > 60, `only ${cols.length} freeway columns`);
ok(L.SIGNAL_JUNCTIONS.length >= 40 && L.STOP_JUNCTIONS.length >= 80, "junction counts");
/* Terrain: zero in the centre, hills in the NW and SE, gentle */
const t = [L.terrainHeight(0, 0), L.terrainHeight(-400, -400), L.terrainHeight(400, 400), L.terrainHeight(256, 100)];
console.log("terrain centre/NW-hill/SE-hill/belt", t.map((v) => v.toFixed(2)).join(" / "));
ok(t[0] === 0 && t[1] > 4.5 && t[2] > 3 && t[3] === 0, "terrain heights");
let maxSlope = 0;
for (let x = -460; x <= 460; x += 4) for (let z = -460; z <= 460; z += 4) {
  const s = Math.abs(L.terrainHeight(x + 1, z) - L.terrainHeight(x, z));
  if (s > maxSlope) maxSlope = s;
}
console.log("max terrain slope", (maxSlope * 100).toFixed(2) + "%");
ok(maxSlope < 0.07, `terrain slope ${(maxSlope * 100).toFixed(1)}%`);
/* Racetrack and jump park surfaces */
ok(L.surfaceAtPoint(L.RACETRACK.x + L.RACETRACK.rx, L.RACETRACK.z) === "road", "racetrack band surface");
ok(L.surfaceAtPoint(-32, 96) === "dirt", "jump park surface");
ok(L.surfaceAtPoint(448, 200) === "road", "perimeter street surface");
ok(L.surfaceAtPoint(320 + 128 * Math.SQRT1_2, 320 + 128 * Math.SQRT1_2) === "road", "curved corner arc surface (SE)");
/* Revision 2b: Jump Yard 3x3, Raceway 3x2, superblocks, diagonal + crescent */
ok(L.JUMP_YARD.x2 - L.JUMP_YARD.x1 === 192 && L.JUMP_YARD.z2 - L.JUMP_YARD.z1 === 192, "Jump Yard is 3 x 3 tiles");
const jyRamps = L.RAMPS.filter((r) => r.x > -128 && r.x < 64 && r.z > 64 && r.z < 256);
ok(jyRamps.length === 7 && Math.max(...jyRamps.map((r) => r.height)) >= 4, `Jump Yard ramps ${jyRamps.length}`);
for (const r of jyRamps) {
  const cs = Math.cos(r.yaw), sn = Math.sin(r.yaw);
  const lip = L.baseHeightAt(r.x + cs * (r.length / 2 - 0.4), r.z + sn * (r.length / 2 - 0.4));
  const back = L.baseHeightAt(r.x - cs * (r.length / 2 - 0.4), r.z - sn * (r.length / 2 - 0.4));
  ok(lip - back > r.height * 0.85 && Math.abs(lip - (back + r.height)) < 0.7, `Jump Yard ramp at (${r.x},${r.z}) rise ${back.toFixed(2)} -> ${lip.toFixed(2)}`);
  for (const dx of [-r.width / 2 + 0.3, r.width / 2 - 0.3]) {
    const sx = r.x + cs * (r.length / 2) - sn * dx, sz = r.z + sn * (r.length / 2) + cs * dx;
    ok(L.outOfBounds(sx, sz) === false, `ramp lip at (${sx.toFixed(1)},${sz.toFixed(1)}) inside city`);
  }
}
/* Revision 4: ramp shoulder profile, tabletop/rollers/bank/underpass, exit corridor, sidewalks */
{
  const big = L.RAMPS.find((r) => r.x === -30 && r.z === 196);
  const cs = Math.cos(big.yaw), sn = Math.sin(big.yaw);
  const at = (u, v) => ({ x: big.x + cs * u - sn * v, z: big.z + sn * u + cs * v });
  const side = L.rampSideRun(big);
  const topH = big.width / 2;
  const pMid = at(0, 0);
  const pShoulder = at(0, topH + side * 0.5);
  const pFoot = at(0, topH + side + 0.4);
  const hMid = L.baseHeightAt(pMid.x, pMid.z);
  const hShoulder = L.baseHeightAt(pShoulder.x, pShoulder.z);
  const hFoot = L.baseHeightAt(pFoot.x, pFoot.z);
  console.log("ramp side profile", { mid: hMid.toFixed(2), shoulder: hShoulder.toFixed(2), foot: hFoot.toFixed(2), sideRun: side.toFixed(2) });
  ok(near(hMid, L.LOT_TOP + big.height / 2, 0.12), `Big Air mid height ${hMid.toFixed(2)}`);
  ok(hShoulder > 0.6 && hShoulder < big.height / 2 && hFoot < 0.2, `Big Air side shoulder ${hShoulder.toFixed(2)}, foot ${hFoot.toFixed(2)}`);
  const pBase = at(-big.length / 2 + 0.4, 0);
  const pLip = at(big.length / 2 - 0.4, 0);
  ok(near(L.baseHeightAt(pBase.x, pBase.z), L.LOT_TOP, 0.1), "Big Air approach starts at sand level");
  ok(near(L.baseHeightAt(pLip.x, pLip.z), L.LOT_TOP + big.height, 0.25), "Big Air lip reaches full height");
  const pBack = at(big.length / 2 + 0.5, 0);
  const backObs = L.obstaclesNear(pBack.x, pBack.z, 0.8).filter((o) => o.kind === "prop");
  ok(backObs.length > 0, "Big Air lip back face has a blocking obstacle");
  /* A rider on the ramp near the lip is above the lip obstacle skip line. */
  ok(backObs.every((o) => L.baseHeightAt(pLip.x, pLip.z) > (o.h ?? 0) + 0.5), "lip obstacles are skipped by a rider on the ramp");

  const tt = L.TABLETOPS[0];
  const tcs = Math.cos(tt.yaw), tsn = Math.sin(tt.yaw);
  const tp = (u, v) => ({ x: tt.x + tcs * u - tsn * v, z: tt.z + tsn * u + tcs * v });
  const tTop = tp(0, 0);
  const tEnd = tp(-tt.length / 2 + 0.3, 0);
  const tFar = tp(tt.length / 2 - 0.3, 0);
  const hTop = L.baseHeightAt(tTop.x, tTop.z);
  ok(near(hTop, L.LOT_TOP + tt.height, 0.15), `tabletop top height ${hTop.toFixed(2)}`);
  ok(L.baseHeightAt(tEnd.x, tEnd.z) < L.LOT_TOP + 0.4 && L.baseHeightAt(tFar.x, tFar.z) < L.LOT_TOP + 0.4, "tabletop has ramps on both ends");

  const ro = L.ROLLERS[0];
  const rcs = Math.cos(ro.yaw), rsn = Math.sin(ro.yaw);
  const peakU = -ro.length / 2 + ro.length / (2 * ro.count);
  const rp = { x: ro.x + rcs * peakU, z: ro.z + rsn * peakU };
  const hRoll = L.baseHeightAt(rp.x, rp.z);
  const rStart = { x: ro.x - rcs * (ro.length / 2 - 0.2), z: ro.z - rsn * (ro.length / 2 - 0.2) };
  ok(near(hRoll, L.LOT_TOP + ro.height, 0.12) && L.baseHeightAt(rStart.x, rStart.z) < L.LOT_TOP + 0.15, `roller peak ${hRoll.toFixed(2)} start ${L.baseHeightAt(rStart.x, rStart.z).toFixed(2)}`);
  const rollerSample = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
    const u = -ro.length / 2 + (ro.length * i) / 7;
    return +(L.baseHeightAt(ro.x + rcs * u, ro.z + rsn * u) - L.LOT_TOP).toFixed(2);
  });
  ok(rollerSample.filter((h) => h > 0.3).length >= 3, `roller profile ${rollerSample.join(",")}`);
  console.log("roller profile", rollerSample.join(" "));

  const bn = L.BANKED_TURNS[0];
  const bankPeak = { x: bn.cx - (bn.r - bn.halfW + 1.4 * bn.halfW), z: bn.cz };
  const hBank = L.baseHeightAt(bankPeak.x, bankPeak.z);
  ok(near(hBank, L.LOT_TOP + bn.bank, 0.15), `banked turn peak ${hBank.toFixed(2)}`);
  ok(L.baseHeightAt(bn.cx - bn.r, bn.cz) > 0.5 && L.baseHeightAt(bn.cx - (bn.r + bn.halfW + 0.3), bn.cz) < L.LOT_TOP + 0.15, "banked turn rises and settles");

  const tr = L.TRENCH;
  const hIn = L.baseHeightAt(tr.x, tr.z0 + 0.2);
  const hFloor = L.baseHeightAt(tr.x, tr.z0 + tr.rampLen + 4, -1.8);
  const hBridge = L.heightAtPoint(tr.x, (tr.bridgeZ0 + tr.bridgeZ1) / 2, 0.64);
  const hUnder = L.heightAtPoint(tr.x, (tr.bridgeZ0 + tr.bridgeZ1) / 2, -1.76);
  const hOut = L.baseHeightAt(tr.x, tr.z1 - 0.2);
  console.log("underpass", { entry: hIn.toFixed(2), floor: hFloor.toFixed(2), bridge: hBridge.toFixed(2), under: hUnder.toFixed(2), exit: hOut.toFixed(2), z0: tr.z0, z1: tr.z1 });
  ok(near(hIn, L.LOT_TOP, 0.12) && near(hOut, L.LOT_TOP, 0.12), "underpass entry and exit meet sand level");
  ok(near(hFloor, L.LOT_TOP - tr.depth, 0.05) && near(hUnder, L.LOT_TOP - tr.depth, 0.05), "underpass floor depth");
  ok(near(hBridge, L.LOT_TOP, 0.1), "underpass bridge deck at ground level");
  ok(L.baseHeightAt(tr.x, tr.z0 + 6) < L.LOT_TOP - 0.8, "underpass entry slope descends");
  ok(L.obstaclesNear(tr.x + tr.halfW + 0.35, tr.z0 + 30, 0.6).some((o) => o.kind === "prop"), "underpass rim wall blocks the bike");

  /* Sand park clear of freeway exit corridor: no sand lift on any exit lane point, and no
     sand or feature inside any freeway ramp corridor. */
  const exitRamp = L.FREEWAY_RAMPS.find((r) => r.id === "r-southbank-off");
  let laneIntrusions = 0;
  let corridorIntrusions = 0;
  for (const p of exitRamp.pts) {
    if (p.x < L.JUMP_YARD.x1 || p.x > L.JUMP_YARD.x2 || p.z < L.JUMP_YARD.z1 || p.z > L.JUMP_YARD.z2) continue;
    if (L.jumpYardSandAt(p.x, p.z) || L.jumpParkLift(p.x, p.z) > 0.001 || L.rampLift(p.x, p.z) > 0.001) laneIntrusions += 1;
  }
  for (let x = -121; x <= 57; x += 2) {
    for (let z = 72; z <= 249; z += 2) {
      if (L.inFreewayRampZone(x, z, 0) && (L.jumpYardSandAt(x, z) || L.rampLift(x, z) > 0.001)) corridorIntrusions += 1;
    }
  }
  /* The underpass footprint, its walls and rim obstacles must also stay clear of every
     freeway ramp corridor (2 m margin beyond the exit lane edge). */
  let trenchIntrusions = 0;
  for (let x = tr.x - tr.halfW - 0.6; x <= tr.x + tr.halfW + 0.6; x += 0.3) {
    for (let z = tr.z0; z <= tr.z1; z += 1) {
      if (L.inFreewayRampZone(x, z, 2.0)) trenchIntrusions += 1;
    }
  }
  console.log("exit corridor", { laneIntrusions, corridorIntrusions, trenchIntrusions, trenchZ: [tr.z0, tr.z1] });
  ok(laneIntrusions === 0, `sand features intrude on the Southbank exit lane (${laneIntrusions})`);
  ok(corridorIntrusions === 0, `sand/ramp intrudes into a freeway ramp corridor (${corridorIntrusions})`);
  ok(trenchIntrusions === 0, `underpass footprint intrudes into a freeway ramp corridor (${trenchIntrusions})`);
  for (let z = tr.z0 + 0.6; z <= tr.z1 - 0.6; z += 3) {
    if (z >= tr.bridgeZ0 - 0.4 && z <= tr.bridgeZ1 + 0.4) continue;
    for (const sx of [-1, 1]) {
      const ox = tr.x + sx * (tr.halfW + 0.35);
      ok(!L.inFreewayRampZone(ox, z, 2.0), `underpass rim obstacle (${ox.toFixed(1)}, ${z.toFixed(1)}) is outside the exit lane`);
    }
  }

  /* Sidewalk runs: continuous across closed cross streets, capped ends on grid lines,
     junction corner pads connect the arms. */
  const segs = L.sidewalkSegments();
  let badEnd = 0;
  for (const s of segs) {
    for (const [open, p] of [[s.open0, s.p0], [s.open1, s.p1]]) {
      const d = Math.min(...L.CITY_LINES.map((v) => Math.abs(v - p)));
      if (open ? Math.abs(d - L.ROAD_HALF) > 0.01 : d > 0.01) badEnd += 1;
    }
  }
  ok(badEnd === 0, `sidewalk segment ends off the kerb/grid line (${badEnd})`);
  const yardSide = segs.filter((s) => s.axis === "h" && s.line === 8 && s.side === 1 && s.p0 <= -64 && s.p1 >= -64);
  ok(yardSide.length === 1, "north kerb of z = 64 runs unbroken past the closed Jump Yard cross street x = -64");
  const southSide = segs.filter((s) => s.axis === "h" && s.line === 8 && s.side === -1 && (s.p0 <= -64 && s.p1 >= -64));
  ok(southSide.length === 0, "south kerb of z = 64 breaks at the open cross street x = -64");
  const pads = L.sidewalkCornerPads();
  console.log("sidewalks", { segments: segs.length, cornerPads: pads.length });
  ok(pads.length > 400, `junction corner pads ${pads.length}`);
}
const rtBlocks = [];
for (let bz = 0; bz < L.BLOCKS; bz++) for (let bx = 0; bx < L.BLOCKS; bx++) if (L.blockPlan(bx, bz).kind === "racetrack") rtBlocks.push(`${bx},${bz}`);
ok(rtBlocks.length === 6, `Raceway spans 6 tiles (3 x 2), got ${rtBlocks.length}`);
ok(L.RACETRACK_PATH.length === 64 && L.RACETRACK.rx >= 78 && L.RACETRACK.rz >= 45, "Raceway path + 3x2 oval");
for (const p of L.RACETRACK_PATH) {
  ok(L.surfaceAtPoint(p.x, p.z) === "road", `raceway centre sample (${p.x.toFixed(0)},${p.z.toFixed(0)}) not road`);
}
ok(!L.collidesAt(L.RACETRACK.x + L.RACETRACK.rx, L.RACETRACK.z, 0.5), "raceway band must be rideable");
ok(L.collidesAt(L.RACETRACK.x, L.RACETRACK.z, 0.5), "raceway infield must block a shortcut");
ok(L.CLOSED_STREETS.length === 31, `closed streets ${L.CLOSED_STREETS.length}`);
ok(L.superblockAt(9, 12)?.tiles === 6, "Southbank superblock 2x3");
ok(L.superblockAt(12, 11)?.tiles === 2 && L.superblockAt(13, 8)?.tiles === 2, "Works / Eastgate 2x1 superblocks");
ok(L.surfaceAtPoint(128, 320) === "grass", "closed street inside Southbank superblock must not be road");
ok(!L.hEdgeOpen(8, 12) && !L.hEdgeOpen(9, 12) && L.hEdgeOpen(7, 12), "long straight cross streets closed at x = 64..192");
ok(L.vEdgeOpen(8, 11) && L.vEdgeOpen(8, 12) && L.vEdgeOpen(8, 13), "x = 64 straight runs 3 blocks");
ok(L.surfaceAtPoint(-272, 192 + 0.8 * 176) === "road", "Southbank Diagonal road surface");
ok(!L.collidesAt(-272, 192 + 0.8 * 176, 0.6), "Southbank Diagonal ridable");
const mc = { x: 128 + 320 * Math.cos(-Math.PI / 4), z: -128 + 320 * Math.sin(-Math.PI / 4) };
ok(L.surfaceAtPoint(mc.x, mc.z) === "road", "Maple Crescent road surface");
ok(!L.collidesAt(mc.x, mc.z, 0.6), "Maple Crescent ridable");
const superBlocks = L.allSuperblocks();
console.log("revision 2b", { jumpRamps: jyRamps.length, racewayTiles: rtBlocks.length, closedStreets: L.CLOSED_STREETS.length, superblocks: superBlocks.length, curbsideRamps: L.FREEWAY_RAMPS.filter((r) => r.kind !== "link").length });
const mm = L.minimapData();
console.log("minimap", { roads: mm.roads.length, bridges: mm.bridges.length, freewayRamps: mm.freewayRamps.length, exits: mm.freewayExits.length, intersections: mm.intersections.length });

rmSync(dir, { recursive: true, force: true });
console.log(fails === 0 ? "LAYOUT CHECK: PASS" : `LAYOUT CHECK: ${fails} FAILURES`);
process.exit(fails === 0 ? 0 : 1);
