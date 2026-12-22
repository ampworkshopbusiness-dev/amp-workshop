/* Grade-separation check for the traffic lane graph.
   Rebuilds the traffic lanes from layout.ts (same tables traffic.ts uses), then reports every
   pair of lanes that comes closer than a car width (2.3 m) while the height gap is under
   2.2 m, except lanes that meet at a junction node or a merge / diverge mouth.
   Usage: node scripts/city/check_crossings.mjs */
import { build } from "esbuild";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "../..");
const dir = mkdtempSync(join(tmpdir(), "ampx-"));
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

const STREET_LANE = 2.6;
const surfY = (x, z) => L.baseHeightAt(x, z) + 0.012;
const nodeKeyAt = (x, z) => {
  const ix = Math.min(L.GRID_N - 1, Math.max(0, Math.round((x - L.GRID_MIN) / 64)));
  const iz = Math.min(L.GRID_N - 1, Math.max(0, Math.round((z - L.GRID_MIN) / 64)));
  return `${ix},${iz}`;
};
const offsetSurface = (pts, d) => {
  const outp = [];
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const q = pts[Math.min(n - 1, i + 1)];
    const r = pts[Math.max(0, i - 1)];
    let tx = q.x - r.x;
    let tz = q.z - r.z;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    const ox = p.x + -tz * d;
    const oz = p.z + tx * d;
    outp.push({ x: ox, z: oz, y: surfY(ox, oz) });
  }
  return outp;
};

/* Build lanes like traffic.ts buildLanes(). */
const lanes = [];
const add = (id, pts, extra = {}) => lanes.push({ id, pts, ...extra });
for (let j = 0; j < L.GRID_N; j++) {
  for (let i = 0; i < L.BLOCKS; i++) {
    if (j === 7 && (i === 0 || i === L.BLOCKS - 1)) continue;
    if (!L.hEdgeOpen(i, j)) continue;
    const x0 = L.CITY_LINES[i];
    const x1 = L.CITY_LINES[i + 1];
    const z = L.CITY_LINES[j];
    const eb = [];
    const wb = [];
    for (let x = x0; x <= x1 + 0.01; x += 8) {
      const xc = Math.min(x1, x);
      eb.push({ x: xc, z: z + STREET_LANE, y: surfY(xc, z + STREET_LANE) });
    }
    for (let x = x1; x >= x0 - 0.01; x -= 8) {
      const xc = Math.max(x0, x);
      wb.push({ x: xc, z: z - STREET_LANE, y: surfY(xc, z - STREET_LANE) });
    }
    add(`h:${i}:${j}:e`, eb, { fromNode: `${i},${j}`, toNode: `${i + 1},${j}`, fwy: false });
    add(`h:${i}:${j}:w`, wb, { fromNode: `${i + 1},${j}`, toNode: `${i},${j}`, fwy: false });
  }
}
for (let i = 0; i < L.GRID_N; i++) {
  for (let j = 0; j < L.BLOCKS; j++) {
    if (!L.vEdgeOpen(i, j)) continue;
    const x = L.CITY_LINES[i];
    const z0 = L.CITY_LINES[j];
    const z1 = L.CITY_LINES[j + 1];
    const sb = [];
    const nb = [];
    for (let z = z0; z <= z1 + 0.01; z += 8) {
      const zc = Math.min(z1, z);
      sb.push({ x: x - STREET_LANE, z: zc, y: surfY(x - STREET_LANE, zc) });
    }
    for (let z = z1; z >= z0 - 0.01; z -= 8) {
      const zc = Math.max(z0, z);
      nb.push({ x: x + STREET_LANE, z: zc, y: surfY(x + STREET_LANE, zc) });
    }
    add(`v:${i}:${j}:s`, sb, { fromNode: `${i},${j}`, toNode: `${i},${j + 1}`, fwy: false });
    add(`v:${i}:${j}:n`, nb, { fromNode: `${i},${j + 1}`, toNode: `${i},${j}`, fwy: false });
  }
}
for (const sr of L.SURFACE_ROADS) {
  const a = nodeKeyAt(sr.pts[0].x, sr.pts[0].z);
  const b = nodeKeyAt(sr.pts[sr.pts.length - 1].x, sr.pts[sr.pts.length - 1].z);
  add(`${sr.id}:f`, offsetSurface(sr.pts, STREET_LANE), { fromNode: a, toNode: b, fwy: false });
  add(`${sr.id}:r`, offsetSurface([...sr.pts].reverse(), STREET_LANE), { fromNode: b, toNode: a, fwy: false });
}
/* The city has no freeways any more; the loop stays for a layout that brings lanes back. */
for (const fl of L.FREEWAY_LANES ?? []) {
  let fromNode = null;
  let toNode = null;
  const pts = fl.pts.map((p) => ({ x: p.x, z: p.z, y: p.y + 0.012 }));
  if (fl.kind === "ramp-on") fromNode = nodeKeyAt(pts[0].x, pts[0].z);
  else if (fl.kind === "ramp-off") toNode = nodeKeyAt(pts[pts.length - 1].x, pts[pts.length - 1].z);
  else if (fl.kind === "crosstown") {
    const east = pts[0].x < pts[pts.length - 1].x;
    fromNode = east ? "0,7" : `${L.GRID_N - 1},7`;
    toNode = east ? `${L.GRID_N - 1},7` : "0,7";
  }
  add(fl.id, pts, {
    fromNode, toNode, closed: !!fl.closed, fwy: true,
    mergesInto: fl.mergesInto, divergesFrom: fl.divergesFrom,
    mergeGore: fl.mergeGore, divergeGore: fl.divergeGore,
  });
}

/* Resample every lane at 1 m and bucket samples in a 4 m grid. */
const CELL = 4;
const grid = new Map();
const samples = [];
for (let li = 0; li < lanes.length; li++) {
  const l = lanes[li];
  const pts = l.pts;
  const n = pts.length;
  const segs = l.closed ? n : n - 1;
  let s = 0;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const m = Math.max(1, Math.round(len));
    for (let k = 0; k < m; k++) {
      const t = k / m;
      const sm = { lane: li, x: a.x + dx * t, z: a.z + dz * t, y: a.y + dy * t, s: s + len * t };
      samples.push(sm);
      const key = `${Math.floor(sm.x / CELL)},${Math.floor(sm.z / CELL)}`;
      let arr = grid.get(key);
      if (!arr) grid.set(key, (arr = []));
      arr.push(sm);
    }
    s += len;
  }
  l.length = s;
}

const linked = (a, b) => {
  if (a.id === b.id) return true;
  /* All surface lanes share one road layer (they meet at junctions). */
  if (!a.fwy && !b.fwy) return true;
  if (a.fromNode && (a.fromNode === b.fromNode || a.fromNode === b.toNode)) return true;
  if (a.toNode && (a.toNode === b.fromNode || a.toNode === b.toNode)) return true;
  return false;
};
const rampRelation = (a, b) => {
  if (a.mergesInto === b.id || b.mergesInto === a.id) return "merge";
  if (a.divergesFrom === b.id || b.divergesFrom === a.id) return "diverge";
  return null;
};

const CAR_W = 2.3; /* two cars side by side overlap if their centre lines are under this */
const LAYER = 2.2;
const MERGE_MOUTH = 13;
const DIVERGE_MOUTH = 13;
/* A merge / diverge pair is only allowed inside its measured gore taper (or 13 m fallback). */
const inMouth = (a, sa, b, sb) => {
  if (a.mergesInto === b.id) return sa > a.length - (a.mergeGore ?? MERGE_MOUTH);
  if (b.mergesInto === a.id) return sb > b.length - (b.mergeGore ?? MERGE_MOUTH);
  if (a.divergesFrom === b.id) return sa < (a.divergeGore ?? DIVERGE_MOUTH);
  if (b.divergesFrom === a.id) return sb < (b.divergeGore ?? DIVERGE_MOUTH);
  return false;
};
const hit = new Map();
for (const sm of samples) {
  const cx = Math.floor(sm.x / CELL);
  const cz = Math.floor(sm.z / CELL);
  for (let gx = cx - 1; gx <= cx + 1; gx++) {
    for (let gz = cz - 1; gz <= cz + 1; gz++) {
      const arr = grid.get(`${gx},${gz}`);
      if (!arr) continue;
      for (const o of arr) {
        if (o.lane <= sm.lane) continue;
        const a = lanes[sm.lane];
        const b = lanes[o.lane];
        if (linked(a, b)) continue;
        const dx = sm.x - o.x;
        const dz = sm.z - o.z;
        const d = Math.hypot(dx, dz);
        if (d > CAR_W) continue;
        const dy = Math.abs(sm.y - o.y);
        if (dy >= LAYER) continue;
        if (inMouth(a, sm.s, b, o.s)) continue;
        const key = `${a.id} | ${b.id}`;
        let h = hit.get(key);
        if (!h) hit.set(key, (h = { a: a.id, b: b.id, rel: rampRelation(a, b), worst: -Infinity, minD: Infinity, minDy: LAYER, x: 0, z: 0, sA: 0, sB: 0, lenA: 0, lenB: 0, ya: 0, yb: 0, dAtWorst: 0 }));
        const score = (CAR_W - d) + (LAYER - dy);
        if (score > h.worst) {
          h.worst = score;
          h.minD = d;
          h.minDy = dy;
          h.dAtWorst = d;
          h.x = sm.x;
          h.z = sm.z;
          h.sA = sm.s;
          h.sB = o.s;
          h.lenA = a.length;
          h.lenB = b.length;
          h.ya = sm.y;
          h.yb = o.y;
        }
      }
    }
  }
}

const rows = [...hit.values()].sort((p, q) => p.minDy - q.minDy);
console.log(`lanes ${lanes.length}, samples ${samples.length}, crossing warnings ${rows.length}`);
for (const h of rows) {
  console.log(
    `${h.a} X ${h.b}${h.rel ? ` (${h.rel})` : ""}  d=${h.dAtWorst.toFixed(2)} dy=${h.minDy.toFixed(2)}` +
      `  y=${h.ya.toFixed(2)}/${h.yb.toFixed(2)} at(${h.x.toFixed(1)},${h.z.toFixed(1)}) s=${h.sA.toFixed(0)}/${h.lenA.toFixed(0)} vs ${h.sB.toFixed(0)}/${h.lenB.toFixed(0)}`,
  );
}
process.exitCode = rows.length ? 1 : 0;
