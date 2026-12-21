/**
 * Traffic audit at default density (240 cars, 36 cyclists, 96 peds).
 *
 * Bundled with esbuild and run under Node:
 *   npx esbuild scripts/city/audit_traffic.ts --bundle --platform=node --format=esm --outfile=... && node ...
 *
 * Reports car-car body overlaps (oriented boxes), worst penetration, near-player teleports,
 * wrong-way ramp transitions, stuck cars, average moving speed, ramp usage and queue stats.
 */
import * as THREE from "three";
import { createTraffic } from "../../src/ride/city/traffic";
import { SPAWN } from "../../src/ride/city/layout";

const SECONDS = Number(process.argv[2] ?? 180);
const DT = 1 / 60;
const SEED = Number(process.argv[3] ?? 1);

type Near = ReturnType<typeof traffic.near>[number];
type Body = { id: number; x: number; y: number; z: number; yaw: number; hl: number; hw: number; speed: number; kind: string; near: Near };

const group = new THREE.Group();
const lambert = (color: number, extra?: Record<string, unknown>) => new THREE.MeshLambertMaterial({ color, ...extra });
const basic = (color: number, extra?: Record<string, unknown>) => new THREE.MeshBasicMaterial({ color, ...extra });
const ctx = {
  T: THREE,
  worldRoot: group,
  unitBox: new THREE.BoxGeometry(1, 1, 1),
  lambert,
  basic,
  trackGeo: <G extends { dispose(): void }>(g: G) => g,
};

const traffic = createTraffic(ctx as never, SEED);

const axes = (b: Body) => {
  const hx = Math.cos(b.yaw);
  const hz = -Math.sin(b.yaw);
  return { hx, hz, sx: -hz, sz: hx };
};

/** SAT overlap depth of two oriented rectangles (0 if separated). */
function obbPenetration(a: Body, b: Body): number {
  const A = axes(a);
  const B = axes(b);
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  let minPen = Infinity;
  const test = (ax: number, az: number) => {
    const ra = a.hl * Math.abs(A.hx * ax + A.hz * az) + a.hw * Math.abs(A.sx * ax + A.sz * az);
    const rb = b.hl * Math.abs(B.hx * ax + B.hz * az) + b.hw * Math.abs(B.sx * ax + B.sz * az);
    const pen = ra + rb - Math.abs(dx * ax + dz * az);
    if (pen < minPen) minPen = pen;
  };
  test(A.hx, A.hz);
  test(A.sx, A.sz);
  test(B.hx, B.hz);
  test(B.sx, B.sz);
  return Math.max(0, minPen);
}

const bodies: Body[] = [];
const last = new Map<number, { x: number; z: number; t: number; speed: number }>();
let overlapPairsFrames = 0;
let overlapFramePairs = new Map<string, number>();
let layerCrossFrames = 0;
let layerCrossPairs = new Map<string, string>();
let worstPen = 0;
let worstPair = "";
let nearTeleports = 0;
let nearTeleportSamples: string[] = [];
let speedSum = 0;
let movingSamples = 0;
let stoppedLongSamples = 0;
let maxStopped = 0;
let queueMax = 0;

function snapshot(now: number) {
  bodies.length = 0;
  for (const a of traffic.near(SPAWN.x, SPAWN.z, 5000)) {
    bodies.push({ id: a.id, x: a.x, y: a.y, z: a.z, yaw: a.yaw, hl: a.halfLen, hw: a.radius, speed: a.speed, kind: a.kind, near: a });
  }
  const pairsThisFrame = new Set<string>();
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i];
      const b = bodies[j];
      if (Math.abs(a.y - b.y) > 2.2) continue;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const lim = a.hl + b.hl + a.hw + b.hw;
      if (dx * dx + dz * dz > lim * lim) continue;
      const pen = obbPenetration(a, b);
      if (pen > 0.05) {
        if (!traffic.shareLayer(a.near, b.near)) {
          /* Cars on grade-separated lanes (ramp over/under a mainline): not on one road layer.
             Counted separately as a geometry clearance warning, not a traffic overlap. */
          layerCrossFrames += 1;
          const k = a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`;
          if (!layerCrossPairs.has(k)) {
            const la = (a.near as Near & { laneId?: string }).laneId ?? "?";
            const lb = (b.near as Near & { laneId?: string }).laneId ?? "?";
            layerCrossPairs.set(k, `@${now.toFixed(1)} pen=${pen.toFixed(2)} dy=${Math.abs(a.y - b.y).toFixed(2)} lanes=[${la}]x[${lb}] at(${a.x.toFixed(1)},${a.z.toFixed(1)})`);
          }
          continue;
        }
        pairsThisFrame.add(a.id < b.id ? `${a.id}-${b.id}` : `${b.id}-${a.id}`);
        if (pen > worstPen) {
          worstPen = pen;
          worstPair = `${a.id}-${b.id}@${now.toFixed(1)}`;
        }
      }
    }
  }
  overlapPairsFrames += pairsThisFrame.size;
  for (const k of pairsThisFrame) overlapFramePairs.set(k, (overlapFramePairs.get(k) ?? 0) + 1);

  /* Teleports only count inside the visible zone (recycling relocates at 470 m). */
  for (const b of bodies) {
    const prev = last.get(b.id);
    if (prev) {
      const jump = Math.hypot(b.x - prev.x, b.z - prev.z);
      const expected = Math.max(prev.speed, b.speed) * (now - prev.t) * 1.3 + 0.2;
      if (jump > expected && buildDist(b) < 130) {
        nearTeleports += 1;
        if (nearTeleportSamples.length < 8) nearTeleportSamples.push(`${b.id}@${now.toFixed(1)} jump=${jump.toFixed(2)} v=${b.speed.toFixed(1)}`);
      }
    }
    if (buildDist(b) < 300) last.set(b.id, { x: b.x, z: b.z, t: now, speed: b.speed });
    else last.delete(b.id);
    if (b.kind === "car") {
      speedSum += b.speed;
      movingSamples += 1;
      if (b.speed < 0.05) stoppedLongSamples += 1;
    }
  }
  /* Simple queue proxy: cars stopped close to a junction node (grid lines). */
  let queuedAtNodes = 0;
  for (const b of bodies) {
    if (b.kind !== "car" || b.speed > 0.8) continue;
    const nx = Math.round((b.x + 448) / 64) * 64 - 448;
    const nz = Math.round((b.z + 448) / 64) * 64 - 448;
    if (Math.hypot(b.x - nx, b.z - nz) < 16) queuedAtNodes += 1;
  }
  queueMax = Math.max(queueMax, queuedAtNodes);
  void stoppedLongSamples;
}

const buildDist = (b: Body) => Math.hypot(b.x - SPAWN.x, b.z - SPAWN.z);

let now = 0;
const steps = Math.round(SECONDS / DT);
let stoppedTotal = 0;
for (let k = 0; k < steps; k++) {
  now = k * DT;
  traffic.step(now, SPAWN.x, SPAWN.z);
  if (k % 3 === 0) snapshot(now);
  if (k % 60 === 0) {
    const d = traffic.debug();
    stoppedTotal += d.stoppedLong;
    maxStopped = Math.max(maxStopped, d.stoppedLong);
  }
}

const dbg = traffic.debug();
const counts = traffic.counts();
const rampEntries = dbg.rampEntries;
const rampExits = dbg.offExits;
const rampWrong = dbg.wrongWay;
const totalOverlapPairFrames = overlapPairsFrames;
console.log(
  JSON.stringify(
    {
      seconds: SECONDS,
      seed: SEED,
      counts,
      movingCars: dbg.movingCars,
      cyclists: dbg.cyclists,
      peds: dbg.peds,
      onFreeway: dbg.onFreeway,
      onRamps: dbg.onRamps,
      onStreets: dbg.onStreets,
      avgMovingCarSpeed: movingSamples ? +(speedSum / movingSamples).toFixed(2) : 0,
      overlapPairFrames: totalOverlapPairFrames,
      overlapSampleFrames: Math.round(steps / 3),
      distinctOverlappingPairs: overlapFramePairs.size,
      topOverlapPairs: [...overlapFramePairs.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8),
      layerCrossingPairFrames: layerCrossFrames,
      layerCrossingPairs: Object.fromEntries(layerCrossPairs),
      worstPenetrationM: +worstPen.toFixed(3),
      worstPair,
      nearPlayerTeleports: nearTeleports,
      nearTeleportSamples,
      rampEntries,
      rampExits,
      rampWrongWay: rampWrong,
      stoppedLongAvg: +(stoppedTotal / Math.max(1, steps / 60)).toFixed(1),
      stoppedLongMax: maxStopped,
      stoppedLongEnd: dbg.stoppedLong,
      stuckSamples: dbg.stuckSamples,
      maxQueuedAtNodes: queueMax,
      rampUseSample: Object.entries(dbg.rampUse)
        .filter(([, v]) => v.entered + v.left > 0)
        .slice(0, 6),
    },
    null,
    2,
  ),
);
process.exit(0);
