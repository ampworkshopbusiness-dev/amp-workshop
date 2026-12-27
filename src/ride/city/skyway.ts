/**
 * The Neon Skyway: raised roads over the city, with nobody on them but the rider.
 *
 * A ring at 14 m, two decks across town at 21 m that meet it, four street ramps up to the ring,
 * one downtown ramp, and a corkscrew out of the park. Everything follows a street line, so the
 * decks hang over streets and never through a building. No three.js and no imports from the
 * layout here: ./layout.ts asks this file for heights and walls.
 */
export interface DeckPoint {
  x: number;
  y: number;
  z: number;
}
export interface Deck {
  id: string;
  halfW: number;
  pts: DeckPoint[];
  /** Metres to each point from the start. */
  cum: number[];
}

const RING = 448;
export const RING_Y = 14;
export const CROSS_Y = 21;
const MAIN = 7;
const RAMP = 4.6;
/** Corner radius. Any wider and the inside edge would reach the buildings. */
const TURN = 24;
const STEP = 4;
export const PARAPET = 1.1;

export type XZ = [number, number];
/** Rounds the corners of a line of streets and gives it a point every few metres. */
export function trace(corners: XZ[], closed = false): XZ[] {
  const out: XZ[] = [];
  const n = corners.length;
  const line = (a: XZ, b: XZ) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (!out.length) out.push(a);
    if (len < 0.01) return;
    const k = Math.max(1, Math.round(len / STEP));
    for (let i = 1; i <= k; i++) out.push([a[0] + ((b[0] - a[0]) * i) / k, a[1] + ((b[1] - a[1]) * i) / k]);
  };
  const dir = (a: XZ, b: XZ): XZ => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  };
  let at: XZ = corners[0];
  const first = closed ? dir(corners[0], corners[1]) : null;
  if (first) at = [at[0] + first[0] * TURN, at[1] + first[1] * TURN];
  for (let i = 1; i < (closed ? n + 1 : n); i++) {
    const c = corners[i % n];
    if (!closed && i === n - 1) {
      line(at, c);
      break;
    }
    const d0 = dir(corners[i - 1], c);
    const d1 = dir(c, corners[(i + 1) % n]);
    line(at, [c[0] - d0[0] * TURN, c[1] - d0[1] * TURN]);
    const [cx, cz] = [c[0] - d0[0] * TURN + d1[0] * TURN, c[1] - d0[1] * TURN + d1[1] * TURN];
    const k = 10;
    for (let q = 1; q <= k; q++) {
      const a = ((Math.PI / 2) * q) / k;
      out.push([cx - d1[0] * TURN * Math.cos(a) + d0[0] * TURN * Math.sin(a), cz - d1[1] * TURN * Math.cos(a) + d0[1] * TURN * Math.sin(a)]);
    }
    at = [c[0] + d1[0] * TURN, c[1] + d1[1] * TURN];
  }
  return out;
}

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const ease = (t: number) => {
  const k = clamp01(t);
  return k * k * (3 - 2 * k);
};
function deck(id: string, halfW: number, xz: XZ[], height: (s: number, total: number) => number): Deck {
  const cum = [0];
  for (let i = 1; i < xz.length; i++) cum.push(cum[i - 1] + Math.hypot(xz[i][0] - xz[i - 1][0], xz[i][1] - xz[i - 1][1]));
  const total = cum[cum.length - 1];
  return { id, halfW, cum, pts: xz.map(([x, z], i) => ({ x, z, y: height(cum[i], total) })) };
}
/** From one height to another between two distances. */
const climb = (s: number, s0: number, s1: number, y0: number, y1: number) => y0 + (y1 - y0) * ease((s - s0) / (s1 - s0));
/** A ramp off the street: a steady grade, eased at the foot and at the top. */
const rampUp = (grade: number, top: number) => (s: number) => {
  const soft = 12;
  const run = top / grade + soft;
  if (s <= 0) return 0;
  if (s < soft) return (grade * s * s) / (2 * soft);
  if (s < run - soft) return grade * (s - soft / 2);
  return s < run ? top - (grade * (run - s) ** 2) / (2 * soft) : top;
};
/** The two rounded corners where a road ends against another. `sx`, `sz` point back down the road. */
function corners(id: string, halfW: number, x: number, z: number, sx: number, sz: number, y: number): Deck[] {
  return [1, -1].map((side) => {
    const to: XZ = [x + (sz ? side * TURN : 0), z + (sx ? side * TURN : 0)];
    return deck(`${id}${side > 0 ? "a" : "b"}`, halfW, trace([[x + sx * TURN, z + sz * TURN], [x, z], to]), () => y);
  });
}

/** The corkscrew: a turn and three quarters round a circle in the park, then out onto the south deck. */
export const HELIX = { x: -96, z: 32, r: 18, halfW: 4 };
const helix = (): Deck[] => {
  const xz: XZ[] = [];
  for (let x = -112; x < -96; x += STEP) xz.push([x, HELIX.z + HELIX.r]);
  const turns = 1.75 * Math.PI * 2;
  const n = Math.ceil((turns * HELIX.r) / 3);
  for (let i = 0; i <= n; i++) {
    const a = Math.PI / 2 - (turns * i) / n;
    xz.push([HELIX.x + Math.cos(a) * HELIX.r, HELIX.z + Math.sin(a) * HELIX.r]);
  }
  for (let i = 1; i <= 11; i++) xz.push([-114 - 11 * ease(i / 10), 32 + i * STEP]);
  const all = deck("corkscrew", HELIX.halfW, xz, (s, total) => climb(s, 0, 10, 0, 0) + CROSS_Y * (() => {
    const t = clamp01((s - 6) / (total - 52));
    /* Even climb with soft ends. */
    const e = 0.08;
    return t < e ? (t * t) / (2 * e * (1 - e)) : t > 1 - e ? 1 - (1 - t) ** 2 / (2 * e * (1 - e)) : (t - e / 2) / (1 - e);
  })());
  /* In pieces, so the turn above and the turn below are never mistaken for one road. */
  const size = Math.ceil(all.pts.length / 4);
  return [0, 1, 2, 3].map((k) => {
    /* Each piece laps the next by a stretch, so the bend has no crack at the join. */
    const [from, to] = [Math.max(0, k * size - 1), (k + 1) * size + 2];
    const pts = all.pts.slice(from, to);
    const cum = all.cum.slice(from, to);
    return { id: `corkscrew${k}`, halfW: HELIX.halfW, pts, cum: cum.map((c) => c - cum[0]) };
  });
};

const ringRamp = (id: string, from: XZ, x: number, z: number, sx: number, sz: number): Deck[] => [
  deck(id, RAMP, trace([from, [x, z]]), rampUp(0.175, RING_Y)),
  ...corners(`${id}-`, RAMP, x, z, sx, sz, RING_Y),
];
/** Where the ramps start, and the way they head. */
export const RAMP_FEET: { x: number; z: number; yaw: number; halfW: number }[] = [
  { x: 330, z: 0, yaw: 0, halfW: RAMP },
  { x: -330, z: 128, yaw: Math.PI, halfW: RAMP },
  { x: 64, z: 330, yaw: -Math.PI / 2, halfW: RAMP },
  { x: 256, z: -330, yaw: Math.PI / 2, halfW: RAMP },
  { x: 192, z: 116, yaw: Math.PI / 2, halfW: RAMP },
  { x: -112, z: 50, yaw: 0, halfW: HELIX.halfW },
];
/** Street segments a ramp stands in the middle of. Cars go round by another block. */
export const RAMP_EDGES = new Set(["h:17:12", "h:6:14", "v:13:17", "v:16:6", "v:15:13"]);
/** Where each of those ramps meets the raised road: the way back down. */
export const RAMP_TOPS: { x: number; z: number }[] = [
  { x: RING, z: 0 },
  { x: -RING, z: 128 },
  { x: 64, z: RING },
  { x: 256, z: -RING },
  { x: 192, z: -64 },
  { x: -125, z: 74 },
];
/** A ramp, and not the raised road itself. */
export const isRamp = (id: string): boolean => /ramp|downtown|corkscrew/.test(id);

export const DECKS: Deck[] = [
  deck("ring", MAIN, trace([[-RING, -RING], [RING, -RING], [RING, RING], [-RING, RING]], true), () => RING_Y),
  deck("crosstown", MAIN, trace([[-RING, -64], [RING, -64]]), (s, total) => climb(Math.min(s, total - s), 30, 150, RING_Y, CROSS_Y)),
  ...corners("cross-w", MAIN, -RING, -64, 1, 0, RING_Y),
  ...corners("cross-e", MAIN, RING, -64, -1, 0, RING_Y),
  deck("southbay", MAIN, trace([[-128, -64], [-128, RING]]), (s) => climb(s, 350, 480, CROSS_Y, RING_Y)),
  ...corners("south-n", MAIN, -128, -64, 0, 1, CROSS_Y),
  ...corners("south-s", MAIN, -128, RING, 0, -1, RING_Y),
  deck("northside", MAIN, trace([[0, -RING], [0, -64]]), (s) => climb(s, 30, 160, RING_Y, CROSS_Y)),
  ...corners("north-n", MAIN, 0, -RING, 0, 1, RING_Y),
  ...corners("north-s", MAIN, 0, -64, 0, -1, CROSS_Y),
  ...ringRamp("east-ramp", [330, 0], RING, 0, -1, 0),
  ...ringRamp("west-ramp", [-330, 128], -RING, 128, 1, 0),
  ...ringRamp("south-ramp", [64, 330], 64, RING, 0, -1),
  ...ringRamp("north-ramp", [256, -330], 256, -RING, 0, 1),
  deck("downtown-ramp", RAMP, trace([[192, 116], [192, -64]]), rampUp(0.155, CROSS_Y)),
  ...corners("downtown-", RAMP, 192, -64, 0, 1, CROSS_Y),
  ...helix(),
];

/* ------------------------------------------------------------------ looking a point up */

const CELL = 32;
const cells = new Map<number, [deck: number, seg: number][]>();
const cellOf = (x: number, z: number) => (Math.floor(x / CELL) + 64) * 256 + Math.floor(z / CELL) + 64;
DECKS.forEach((d, di) => {
  for (let i = 0; i + 1 < d.pts.length; i++) {
    const [a, b] = [d.pts[i], d.pts[i + 1]];
    const pad = d.halfW + 1.5;
    for (let cx = Math.floor((Math.min(a.x, b.x) - pad) / CELL); cx <= Math.floor((Math.max(a.x, b.x) + pad) / CELL); cx++)
      for (let cz = Math.floor((Math.min(a.z, b.z) - pad) / CELL); cz <= Math.floor((Math.max(a.z, b.z) + pad) / CELL); cz++) {
        const key = (cx + 64) * 256 + cz + 64;
        const list = cells.get(key);
        if (list) list.push([di, i]);
        else cells.set(key, [[di, i]]);
      }
  }
});

interface Hit {
  deck: Deck;
  /** Deck height here, and metres off its centre line. */
  h: number;
  lat: number;
}
const NONE: Hit[] = [];
function hitsAt(x: number, z: number, pad: number): Hit[] {
  const list = cells.get(cellOf(x, z));
  if (!list) return NONE;
  let out = NONE;
  let last = -1;
  let past = 0;
  for (const [di, i] of list) {
    const d = DECKS[di];
    const [a, b] = [d.pts[i], d.pts[i + 1]];
    const [ex, ez] = [b.x - a.x, b.z - a.z];
    const len2 = ex * ex + ez * ez;
    const t = ((x - a.x) * ex + (z - a.z) * ez) / len2;
    /* Segments reach past each other a little, so a bend has no cracks on its outside. */
    const slack = 0.9 / Math.sqrt(len2);
    /* The ring closes on itself, so it has no ends to stop at. */
    const loop = d.id === "ring";
    if (t < (i || loop ? -slack : 0) || t > (i + 2 < d.pts.length || loop ? 1 + slack : 1)) continue;
    const lat = Math.abs((x - a.x) * ez - (z - a.z) * ex) / Math.sqrt(len2);
    if (lat > d.halfW + pad) continue;
    const h = a.y + (b.y - a.y) * clamp01(t);
    const over = Math.abs(t - clamp01(t));
    if (last === di) {
      /* Where two segments overlap, the one this point is really beside wins. The other has already
         run out and gone flat, and changing over late made a hidden step at every joint. */
      const had = out[out.length - 1];
      if (over < past - 1e-6 || (over < past + 1e-6 && lat < had.lat)) [had.h, had.lat, past] = [h, lat, over];
      continue;
    }
    if (out === NONE) out = [];
    out.push({ deck: d, h, lat });
    past = over;
    last = di;
  }
  return out;
}

/** How far above the height it is asked about a deck may be and still be the one underfoot. */
const STEP_UP = 0.35;
const EDGE = 0.45;
const inside = (q: Hit) => q.lat < q.deck.halfW - EDGE;

/**
 * The raised road under a bike at height `hint`, or null when there is none. Along an edge it
 * answers with the top of the parapet, so the edge stops a bike the way any steep face does.
 */
export function skywayAt(x: number, z: number, hint: number): number | null {
  const hits = hitsAt(x, z, 0.6);
  if (!hits.length) return null;
  let best: number | null = null;
  for (const q of hits) {
    if (q.h > hint + STEP_UP) continue;
    const y = inside(q) ? q.h : q.h > 0.7 && !hits.some((o) => o !== q && inside(o) && Math.abs(o.h - q.h) < PARAPET) ? q.h + PARAPET : null;
    if (y !== null && (best === null || y > best)) best = y;
  }
  return best;
}
/** True where a ramp's side stands in the way of a bike at height `hint`. */
export function skywayBlocks(x: number, z: number, radius: number, hint: number): boolean {
  return hitsAt(x, z, radius).some((q) => q.h > hint + STEP_UP && q.h < hint + 2.4);
}
/** True under or on any part of it, `pad` metres clear. */
export const skywayOver = (x: number, z: number, pad = 0): boolean => hitsAt(x, z, Math.min(pad, 1.5)).length > 0;
/** True where a stretch of edge is open because another road carries on there. */
export const edgeOpen = (d: Deck, x: number, z: number, h: number): boolean => hitsAt(x, z, 0).some((q) => q.deck !== d && inside(q) && Math.abs(q.h - h) < PARAPET);

/** The cable-stayed bridge on the south deck: its towers, and the arch over the crosstown one. */
export const BRIDGE = { x: -128, towers: [96, 224], reach: 60, top: 68 };
export const ARCH = { z: -64, from: 56, to: 152, rise: 26 };

/** Where the columns stand: down the middle of the street, clear of every junction. */
export const COLUMNS: { x: number; z: number; y: number; yaw: number; halfW: number }[] = DECKS.flatMap((d) => {
  const out: { x: number; z: number; y: number; yaw: number; halfW: number }[] = [];
  let next = 14;
  for (let i = 1; i + 1 < d.pts.length; i++) {
    const p = d.pts[i];
    if (d.cum[i] < next || p.y < 4.6) continue;
    const off = (v: number) => Math.abs(v - Math.round(v / 64) * 64);
    if (!d.id.startsWith("corkscrew") && Math.max(off(p.x), off(p.z)) < 14) continue;
    if (hitsAt(p.x, p.z, 1.2).some((q) => q.deck !== d && q.h < p.y + 0.5)) continue;
    next = d.cum[i] + (d.id.startsWith("corkscrew") ? 14 : 30);
    const b = d.pts[i + 1];
    out.push({ x: p.x, z: p.z, y: p.y, yaw: Math.atan2(-(b.z - p.z), b.x - p.x), halfW: d.halfW });
  }
  return out;
});
