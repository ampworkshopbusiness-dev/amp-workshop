/**
 * Traffic AI cost profile (Node, no rendering).
 *
 *   ./node_modules/.bin/esbuild scripts/perf/profile_traffic.ts --bundle --platform=node --format=esm --outfile=<tmp>/profile_traffic.mjs
 *   node <tmp>/profile_traffic.mjs [seconds] [density]
 *
 * Steps the traffic simulation at 60 Hz and reports per-frame step cost per 10 s window,
 * actor counts, moving/stopped counts and heap growth. It uses the same stub scene context
 * as scripts/city/audit_traffic.ts.
 */
import * as THREE from "three";
import { createTraffic } from "../../src/ride/city/traffic";
import { SPAWN } from "../../src/ride/city/layout";

const SECONDS = Number(process.argv[2] ?? 300);
const DENSITY = Number(process.argv[3] ?? 1);
const DT = 1 / 60;
const SEED = 1;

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
traffic.setDensity(DENSITY);

let logs = 0;
const origLog = console.log;
console.log = (...a: unknown[]) => {
  logs += 1;
  origLog(...a);
};

const WINDOW = 10;
let sum = 0;
let max = 0;
let n = 0;
let winStart = 0;
let heap0 = 0;
const t0 = performance.now();
const frames = Math.round(SECONDS / DT);
let last = performance.now();
for (let i = 0; i < frames; i++) {
  const now = i * DT;
  const a = performance.now();
  traffic.step(now, SPAWN.x, SPAWN.z);
  const b = performance.now();
  sum += b - a;
  if (b - a > max) max = b - a;
  n += 1;
  if (now - winStart >= WINDOW - 1e-6) {
    const dbg = traffic.debug();
    const heap = process.memoryUsage().heapUsed / 1048576;
    if (heap0 === 0) heap0 = heap;
    const moving = dbg.movingCars + dbg.cyclists;
    const stoppedLong = dbg.stoppedLong;
    origLog(
      `t=${winStart.toFixed(0).padStart(3)}s  step avg=${(sum / n).toFixed(2)}ms max=${max.toFixed(2)}ms  ` +
        `cars=${dbg.movingCars} cyc=${dbg.cyclists} peds=${dbg.peds} parked=${dbg.parked} stopped>25s=${stoppedLong} ` +
        `ramps=${dbg.onRamps} fwy=${dbg.onFreeway} heap=+${(heap - heap0).toFixed(1)}MB`,
    );
    void moving;
    sum = 0;
    max = 0;
    n = 0;
    winStart += WINDOW;
  }
  const nowReal = performance.now();
  if (nowReal - last > 5000) {
    origLog(`  (wall ${((nowReal - t0) / 1000).toFixed(1)}s, sim t=${now.toFixed(0)}s)`);
    last = nowReal;
  }
}
origLog(`logs=${logs} totalWall=${((performance.now() - t0) / 1000).toFixed(1)}s`);
