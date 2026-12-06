/**
 * Hero tracer: turns the owner's reference picture into the `SILHOUETTE` path in
 * `src/components/anim/hero.tsx`. Run it only when that picture changes - the path in the
 * component is generated output, so editing its numbers by hand is the wrong move.
 *
 *   node scripts/trace-hero.mjs [epsilon]      # defaults to 2.2; bigger = fewer points
 *
 * Not part of the build and needs no dependencies. It prints the geometry the component needs
 * (scale, both hub positions, the tyre radius, how well the path matches the picture) and writes
 * the path data to /tmp/hero-body.txt, which is what you paste into `SILHOUETTE`. A bare run with
 * the shipped picture reproduces the path in the component byte for byte, so any diff you get
 * after changing it is yours and not drift in the tool.
 *
 * The wheels are deliberately not traced: a traced tyre would carry the fork and the swingarm
 * inside it, so both tyre discs are cut out of the body and `hero.tsx` draws them instead.
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const SRC = path.join(import.meta.dirname, "fixtures", "hero-source.png");
/** The reference picture has its own drop shadow baked in; everything at or below this row is it. */
const SHADOW_TOP = 257;

/* ---------------------------------- decode --------------------------------- */
const buf = fs.readFileSync(SRC);
let o = 8;
const idat = [];
let w = 0;
let h = 0;
let ch = 4;
while (o < buf.length) {
  const len = buf.readUInt32BE(o);
  const type = buf.toString("ascii", o + 4, o + 8);
  const d = buf.subarray(o + 8, o + 8 + len);
  if (type === "IHDR") {
    w = d.readUInt32BE(0);
    h = d.readUInt32BE(4);
    ch = { 0: 1, 2: 3, 4: 2, 6: 4 }[d[9]];
  }
  if (type === "IDAT") idat.push(d);
  o += 12 + len;
}
const raw = zlib.inflateSync(Buffer.concat(idat));
const stride = w * ch;
const px = Buffer.alloc(h * stride);
let p = 0;
for (let y = 0; y < h; y++) {
  const f = raw[p++];
  for (let x = 0; x < stride; x++) {
    const cur = raw[p + x];
    const la = x >= ch ? px[y * stride + x - ch] : 0;
    const up = y > 0 ? px[(y - 1) * stride + x] : 0;
    const ul = x >= ch && y > 0 ? px[(y - 1) * stride + x - ch] : 0;
    let v;
    if (f === 0) v = cur;
    else if (f === 1) v = cur + la;
    else if (f === 2) v = cur + up;
    else if (f === 3) v = cur + ((la + up) >> 1);
    else {
      const qa = Math.abs(up - ul);
      const qb = Math.abs(la - ul);
      const qc = Math.abs(la - up);
      v = cur + (qa <= qb && qa <= qc ? la : qb <= qc ? up : la);
    }
    px[y * stride + x] = v & 255;
  }
  p += stride;
}
const M = new Uint8Array(w * h);
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++)
    M[y * w + x] = px[y * stride + x * ch + (ch === 4 ? 3 : 0)] >= 128 && y < SHADOW_TOP ? 1 : 0;
const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : M[y * w + x]);

/* --------------------------------- tyre fit --------------------------------- */
/* A tyre's outer edge is ink at r and air just past it, so a circle floating in the
   middle of a solid mass cannot win. Score = ink(r) * ink(r-4) * air(r+8). */
const ring = (cx, cy, r, n = 72) => {
  let k = 0;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    k += at(Math.round(cx + r * Math.cos(a)), Math.round(cy + r * Math.sin(a)));
  }
  return k / n;
};
let best = { score: -1 };
const cands = [];
for (let cx = 20; cx <= 340; cx += 2)
  for (let cy = 190; cy <= 236; cy += 2)
    for (let R = 30; R <= 62; R += 2) {
      const a = ring(cx, cy, R);
      if (a < 0.85) continue;
      const score = a * ring(cx, cy, R - 4) * (1 - ring(cx, cy, R + 8));
      if (score > 0.7) cands.push({ cx, cy, R, score });
    }
cands.sort((a, b) => b.score - a.score);
const far = (c, d) => Math.hypot(c.cx - d.cx, c.cy - d.cy) > 60;
const picks = [];
for (const c of cands) if (picks.every((q) => far(c, q)) && picks.length < 4) picks.push(c);
console.log("tyre candidates:", picks.map((c) => `${c.cx},${c.cy} r${c.R} ${c.score.toFixed(3)}`).join("  "));
const inX = (c, lo, hi) => c.cx >= lo && c.cx <= hi;
const left = picks.filter((c) => inX(c, 30, 150)).sort((a, b) => b.score - a.score)[0];
const right = picks.filter((c) => inX(c, 200, 340)).sort((a, b) => b.score - a.score)[0];
if (!left || !right) throw new Error("tyre fit failed");
console.log("rear ", JSON.stringify(left));
console.log("front", JSON.stringify(right));
// one radius for both tyres: the cut disc and the drawn wheel then share an exact edge,
// so no crescent of the source tyre survives beside the graphic that replaces it.
const RT = Math.round((left.R + right.R) / 2);
left.R = RT;
right.R = RT;
console.log("common tyre radius", RT);

const inDisc = (d, x, y) => (x - d.cx) ** 2 + (y - d.cy) ** 2 <= d.R ** 2;

/* ------------------------------- body mask --------------------------------- */
const B = new Uint8Array(w * h);
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) B[y * w + x] = at(x, y) && !inDisc(left, x, y) && !inDisc(right, x, y) ? 1 : 0;

const lab = new Int32Array(w * h).fill(-1);
const comps = [];
for (let i = 0; i < w * h; i++) {
  if (!B[i] || lab[i] >= 0) continue;
  const id = comps.length;
  const q = [i];
  lab[i] = id;
  let n = 0;
  let ys = 0;
  while (q.length) {
    const c = q.pop();
    n++;
    const cx = c % w;
    const cy = (c / w) | 0;
    ys += cy;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (B[j] && lab[j] < 0) {
        lab[j] = id;
        q.push(j);
      }
    }
  }
  comps.push({ id, n, meanY: (ys / n).toFixed(0) });
}
console.log(
  "body components:",
  comps
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .map((c) => `${c.n}@y${c.meanY}`)
    .join(" "),
);
const keep = new Set(comps.filter((c) => c.n >= 300).map((c) => c.id));
for (let i = 0; i < w * h; i++) if (!keep.has(lab[i])) B[i] = 0;
/* 3x3 majority: 1px stair-steps are what make a traced path long, and they are invisible
   in the drawing, so removing them first costs nothing and shrinks every later eps run.
   Set RAW=1 to skip it and see what the picture actually contains. */
if (!process.env.RAW) {
  const read = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : B[y * w + x]);
  const C = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let k = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) k += read(x + dx, y + dy);
      C[y * w + x] = k >= 5 ? 1 : 0;
    }
  B.set(C);
}

/* ----------------------------- marching squares ---------------------------- */
const G = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : B[y * w + x]);
const adj = new Map();
const link = (a, c) => {
  for (const [u, v] of [[a, c], [c, a]]) {
    const k = `${u[0]},${u[1]}`;
    if (!adj.has(k)) adj.set(k, []);
    adj.get(k).push(v);
  }
};
const segKey = (a, c) => (a[0] < c[0] || (a[0] === c[0] && a[1] <= c[1]) ? `${a[0]},${a[1]}|${c[0]},${c[1]}` : `${c[0]},${c[1]}|${a[0]},${a[1]}`);
const used = new Set();
for (let y = 0; y < h - 1; y++)
  for (let x = 0; x < w - 1; x++) {
    const i = (G(x, y) << 3) | (G(x + 1, y) << 2) | (G(x + 1, y + 1) << 1) | G(x, y + 1);
    if (!i || i === 15) continue;
    const T = [x + 0.5, y];
    const R = [x + 1, y + 0.5];
    const Bo = [x + 0.5, y + 1];
    const L = [x, y + 0.5];
    const cases = {
      1: [[L, Bo]], 14: [[L, Bo]],
      2: [[Bo, R]], 13: [[Bo, R]],
      3: [[L, R]], 12: [[L, R]],
      4: [[R, T]], 11: [[R, T]],
      6: [[T, Bo]], 9: [[T, Bo]],
      7: [[L, T]], 8: [[L, T]],
      5: [[L, T], [Bo, R]],
      10: [[L, Bo], [R, T]],
    };
    for (const [a, c] of cases[i]) {
      if (used.has(segKey(a, c))) continue;
      used.add(segKey(a, c));
      link(a, c);
    }
  }
const takeEdge = (u, v) => {
  for (const [a, c] of [[u, v], [v, u]]) {
    const list = adj.get(`${a[0]},${a[1]}`);
    if (!list) continue;
    const i = list.findIndex((c2) => c2[0] === c[0] && c2[1] === c[1]);
    if (i >= 0) list.splice(i, 1);
  }
};
const loops = [];
for (const [k, list] of [...adj.entries()]) {
  while (list.length) {
    const start = k.split(",").map(Number);
    const pts = [start];
    let cur = start;
    for (;;) {
      const opts = adj.get(`${cur[0]},${cur[1]}`) ?? [];
      if (!opts.length) break;
      const nxt = opts[0];
      takeEdge(cur, nxt);
      pts.push(nxt);
      cur = nxt;
      if (cur[0] === start[0] && cur[1] === start[1]) break;
    }
    if (pts.length > 9 && pts[pts.length - 1][0] === start[0] && pts[pts.length - 1][1] === start[1]) loops.push(pts.slice(0, -1));
    else if (pts.length > 9) loops.push(pts.slice(0, -1));
  }
}
const area = (pts) => {
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
};
console.log("loops:", loops.length, loops.map((l) => `${l.length}/${Math.abs(area(l)) >> 0}`).slice(0, 8).join(" "));

/* ------------------------------- simplify ---------------------------------- */
function dp(pts, eps) {
  let max = 0;
  let idx = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px1, py1] = pts[i];
    const [ax, ay] = pts[0];
    const [bx, by] = pts[pts.length - 1];
    const d = Math.hypot(bx - ax, by - ay) || 1;
    const dd = Math.abs((px1 - ax) * (by - ay) - (py1 - ay) * (bx - ax)) / d;
    if (dd > max) {
      max = dd;
      idx = i;
    }
  }
  if (max > eps && pts.length > 2) {
    const l = dp(pts.slice(0, idx + 1), eps);
    const r = dp(pts.slice(idx), eps);
    return l.slice(0, -1).concat(r);
  }
  return [pts[0], pts[pts.length - 1]];
}
/**
 * A closed ring cannot be simplified end-to-end: its first and last point are the same
 * place, so the chord is zero length and every point measures distance 0 from it. Split at
 * the two farthest-apart points and simplify the two halves.
 */
function dpClosed(pts, eps) {
  let far = 0;
  let fi = 1;
  for (let i = 1; i < pts.length; i++) {
    const d = (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2;
    if (d > far) {
      far = d;
      fi = i;
    }
  }
  const a = dp(pts.slice(0, fi + 1), eps);
  const c = dp(pts.slice(fi).concat([pts[0]]), eps);
  return a.slice(0, -1).concat(c.slice(0, -1));
}
const EPS = Number(process.argv[2] ?? 2.2);
const simple = loops.map((l) => dpClosed(l, EPS)).filter((l) => l.length > 2);

/* ---------------------------- outer / hole nesting -------------------------- */
const insidePoly = (poly, x, y) => {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[j];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) c = !c;
  }
  return c;
};
const byArea = simple.map((pts) => ({ pts, a: Math.abs(area(pts)) })).sort((x, y) => y.a - x.a);
const parentOf = byArea.map((r) => {
  let best2 = -1;
  for (let i = 0; i < byArea.length; i++) {
    const o = byArea[i];
    if (o.a <= r.a) continue;
    if (insidePoly(o.pts, r.pts[0][0], r.pts[0][1]) && (best2 < 0 || o.a < byArea[best2].a)) best2 = i;
  }
  return best2;
});
const depthOf = byArea.map((_, i) => {
  let d = 0;
  let c = parentOf[i];
  while (c >= 0) {
    d++;
    c = parentOf[c];
  }
  return d;
});
const outers = byArea.filter((_, i) => depthOf[i] % 2 === 0);
const holesOf = (r) =>
  byArea.filter((_, i) => {
    if (depthOf[i] % 2 !== 1) return false;
    let c = parentOf[i];
    while (c >= 0 && depthOf[c] > 0) {
      if (byArea[c] === r) return true;
      c = parentOf[c];
    }
    return byArea[c] === r;
  });
console.log("outer rings:", outers.length, "areas", outers.map((r) => Math.round(r.a)).join(" "));

/* ------------------------------ png -> scene --------------------------------
   The window is fixed (viewBox 33 27 246 154 and the art box the comment in hero.tsx
   measures), so the scale is solved for: tyres on the ground line at y=175, every keyframe
   of the lift and the surge inside x 54..258 and y 30.5..178.5. */
const WIN = { x0: 54, x1: 258, y0: 30.5, y1: 178.5 };
const LIFT = [0, -17.5, -15.5, -1.5, 0];
const SURGE = [0, 7, 8, 2, 0];
const GROUND = 175;
const WB = right.cx - left.cx;
const rot = ([x, y], hx, hy, deg) => {
  const t = (deg * Math.PI) / 180;
  const dx = x - hx;
  const dy = y - hy;
  return [hx + dx * Math.cos(t) - dy * Math.sin(t), hy + dx * Math.sin(t) + dy * Math.cos(t)];
};
const measure = (S) => {
  const hy = GROUND - RT * S;
  let x0 = 1e9;
  let x1 = -1e9;
  let y0 = 1e9;
  let y1 = -1e9;
  for (const r of outers)
    for (const [px, py] of r.pts) {
      const x = (px - left.cx) * S;
      const y = (py - left.cy) * S;
      for (let k = 0; k < LIFT.length; k++) {
        const [rx, ry] = rot([x, y + hy], 0, hy, LIFT[k]);
        x0 = Math.min(x0, rx + SURGE[k]);
        x1 = Math.max(x1, rx + SURGE[k]);
        y0 = Math.min(y0, ry);
        y1 = Math.max(y1, ry);
      }
    }
  return { x0: x0 + 88, x1: x1 + 88, y0, y1, hy };
};
let S = 0.4;
for (let t = 0.4; t <= 0.8; t += 0.002) {
  const m = measure(t);
  if (m.x1 - m.x0 <= WIN.x1 - WIN.x0 && m.y1 - m.y0 <= WIN.y1 - WIN.y0) S = t;
}
const mm = measure(S);
const hx = (WIN.x0 + WIN.x1) / 2 - (mm.x0 + mm.x1) / 2;
const hubY = mm.hy;
console.log(
  `fitted scale ${S.toFixed(4)}  art box +0.8 stroke: x ${(mm.x0 - 0.8).toFixed(1)}..${(mm.x1 + 0.8).toFixed(1)} y ${(mm.y0 - 0.8).toFixed(1)}..${(mm.y1 + 0.8).toFixed(1)}`,
);
const tf = ([x, y]) => [88 + (x - left.cx) * S, 147 + (y - left.cy) * S];
const dpath = (pts) => {
  const t = pts.map(tf).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`);
  return `M${t}Z`;
};
const groups = outers.map((r) => ({ outer: r, holes: holesOf(r) }));
let body = "";
let count = 0;
for (const g of groups) {
  if (g.outer.a < 30) continue;
  body += dpath(g.outer.pts);
  count++;
  // a three-point hole the size of an antialias seam is a pinprick in the fill, not a vent
  for (const hh of g.holes) if (hh.a >= 30) body += dpath(hh.pts);
}
fs.writeFileSync("/tmp/hero-body.txt", body);
console.log(
  `scale ${S.toFixed(4)} tyreSceneR ${(RT * S).toFixed(1)} knobs_r ${((RT * S) - 3.5).toFixed(1)}`,
);
const sceneL = tf([left.cx, left.cy]);
const sceneR = tf([right.cx, right.cy]);
console.log(`rear hub ${sceneL.map((v) => v.toFixed(1))} front hub ${sceneR.map((v) => v.toFixed(1))}`);
let mnx = 1e9;
let mxx = -1e9;
let mny = 1e9;
let mxy = -1e9;
for (const g of groups)
  for (const pt of [g.outer.pts, ...g.holes.map((hh) => hh.pts)])
    for (const [x, y] of pt.map(tf)) {
      mnx = Math.min(mnx, x);
      mxx = Math.max(mxx, x);
      mny = Math.min(mny, y);
      mxy = Math.max(mxy, y);
    }
console.log(`scene art bbox x ${mnx.toFixed(1)}..${mxx.toFixed(1)}  y ${mny.toFixed(1)}..${mxy.toFixed(1)}`);
console.log(`wrote ${count} shapes, ${body.length} chars -> /tmp/hero-body.txt`);
fs.writeFileSync("/tmp/hero-meta.txt", JSON.stringify({ S, RT, sceneL, sceneR, bbox: [mnx, mny, mxx, mxy] }, null, 1));

/* ------------------------------- score it ---------------------------------- */
const polys = groups.map((g) => ({ outer: g.outer.pts, holes: g.holes.map((hh) => hh.pts) }));
let inter = 0;
let uni = 0;
let missA = 0;
let missB = 0;
for (let y = 0; y < h; y++)
  for (let x = 0; x < w; x++) {
    if (inDisc(left, x, y) || inDisc(right, x, y)) continue;
    let t = false;
    for (const rg of polys)
      if (insidePoly(rg.outer, x + 0.5, y + 0.5) && !rg.holes.some((hh) => insidePoly(hh, x + 0.5, y + 0.5))) t = true;
    const m = !!B[y * w + x];
    if (t && m) inter++;
    if (t || m) uni++;
    if (m && !t) missA++;
    if (t && !m) missB++;
  }
console.log(`fidelity IoU=${((inter / uni) * 100).toFixed(2)}% dropped=${missA} extra=${missB}`);
