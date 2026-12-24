/**
 * The dirt race: one closed lap with ramps, humps and banked turns. The lap itself is worked out in
 * track.ts. No three.js here, so scripts/ride/check_course.ts can ride it in Node.
 */
import { coinRow, type ExtrasSpec } from "./extras";
import { createTrack, type Piece, type Segment, type Solid } from "./track";

export { newRun, type Run, type RunPhase, type Solid } from "./track";

export const HALF_WIDTH = 6;
/** The dirt slopes back to the grass over this much beyond the edge. */
export const SKIRT = 0.9;

const PIECES: Piece[] = [
  { len: 120, name: "start" },
  { turn: 90, r: 14 },
  { len: 130, name: "table" },
  { turn: 180, r: 10.5 },
  { len: 98, name: "whoops" },
  { turn: -180, r: 10.5 },
  { len: 14 },
  { turn: 42, r: 15 },
  { turn: -84, r: 15 },
  { turn: 42, r: 15 },
  { len: 100, name: "step" },
  { turn: -90, r: 11 },
  { len: 74, name: "rhythm" },
  { turn: 180, r: 11 },
  { len: 0, solve: true, name: "gap" },
  { turn: 90, r: 11 },
  { len: 44, name: "sweep" },
  { turn: 90, r: 10 },
  { len: 66, name: "climb" },
  { turn: -90, r: 10 },
  { len: 38, name: "ridge" },
  { turn: -90, r: 10 },
  { len: 66, name: "drop" },
  { turn: 90, r: 10 },
  { len: 0, solve: true, name: "slalom" },
  { turn: 90, r: 11 },
  { len: 24, name: "finish" },
];

/** The ramps are placed by name, so they are only worked out once the lap has been laid. */
export const DIRT = createTrack({
  id: "dirt",
  pieces: PIECES,
  half: HALF_WIDTH,
  skirt: SKIRT,
  height: (s, d, segments) => dirtHeight(s, d, segments),
  gates: ["start", "table", "whoops", "step", "rhythm", "gap", "sweep", "ridge", "drop", "slalom"],
  pad: 13,
  drag: 11,
  crawl: 4.5,
});
export const { SEGMENTS, LAP, GATES, BOUNDS, START, heightOn, pointAt, locate, courseHeight, onTrack, stepRun } = DIRT;
const { at, lenOf } = DIRT;

/* ---------------------------------------------------------------- obstacles in the dirt */

/** Height keys along the lap, joined by straight lines. Equal `s` makes a clean lip. */
type Profile = [number, number][];
interface Jump {
  profile: Profile;
  wood: [number, number];
  /** Only on the left of the split. */
  left?: boolean;
}
/** Small wooden ramp that lands on the flat. */
const kicker = (s: number): Jump => ({ profile: [[s, 0], [s + 2.4, 0.38], [s + 4.5, 1.25], [s + 4.5, 0]], wood: [s, s + 4.5] });
/** Clear the deck or land on it. */
const tabletop = (s: number): Jump => ({
  profile: [[s, 0], [s + 3, 0.65], [s + 5.5, 1.9], [s + 5.5, 1.45], [s + 12, 1.45], [s + 18, 0]],
  wood: [s, s + 5.5],
});
/** Short of it, the bike drops in and climbs out. */
const gap = (s: number): Jump => ({
  profile: [[s, 0], [s + 3.3, 0.7], [s + 6, 2.05], [s + 6, 0], [s + 9.5, 0], [s + 11.5, 1.1], [s + 13, 1.1], [s + 19, 0]],
  wood: [s, s + 6],
});
/** Jump up onto a raised deck, ride along it, then drop off the end. */
const stepUp = (s: number, deck: number): Jump => ({
  profile: [[s, 0], [s + 3, 0.6], [s + 5.5, 1.7], [s + 5.5, 1.2], [s + deck, 1.2], [s + deck + 2.5, 1.55], [s + deck + 2.5, 0]],
  wood: [s, s + 5.5],
});

/** Where the track splits: a raised deck on the left, the low road through the mud on the right. */
export const SPLIT = { s0: at("drop") + 6, s1: at("drop") + 44, d: -1 };

const JUMPS: Jump[] = [
  { ...stepUp(SPLIT.s0, SPLIT.s1 - SPLIT.s0 - 2.5), left: true },
  kicker(at("start") + 44),
  tabletop(at("table") + 14),
  gap(at("table") + 78),
  stepUp(at("step") + 16, 30),
  gap(at("gap") + 16),
  tabletop(at("gap") + 62),
  gap(at("gap") + 112),
  stepUp(at("gap") + 152, 14),
  tabletop(at("climb") + 22),
  kicker(at("ridge") + 10),
];
export const RAMP_FACES = JUMPS.map((p) => ({ from: p.wood[0], to: p.wood[1], left: p.left ?? false }));

/** Rounded humps in a row: [start, count, length of one, height]. */
const HUMPS: [number, number, number, number][] = [
  [at("whoops") + 12, 9, 4, 0.42],
  [at("rhythm") + 8, 4, 9, 0.95],
  [at("sweep") + 10, 5, 4.6, 0.45],
];

/** Every s where the surface folds, so the drawn mesh has an edge exactly there. */
export const FOLDS = JUMPS.flatMap((p) => p.profile.map((k) => k[0]));

function profileAt(s: number, d: number): number {
  for (const { profile: p, left } of JUMPS) {
    if (left && d > SPLIT.d) continue;
    if (s < p[0][0] || s > p[p.length - 1][0]) continue;
    for (let i = 1; i < p.length; i++) {
      if (s <= p[i][0] && p[i][0] > p[i - 1][0]) {
        const t = (s - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * Math.max(0, t);
      }
    }
  }
  for (const [from, count, len, h] of HUMPS) {
    const w = s - from;
    if (w > 0 && w < count * len) return (h / 2) * (1 - Math.cos((w / len) * Math.PI * 2));
  }
  return 0;
}

const smooth = (t: number) => {
  const k = Math.min(1, Math.max(0, t));
  return k * k * (3 - 2 * k);
};

/** Banked outside edge through the turns, eased in and out along the arc. */
function bermAt(s: number, d: number, segments: Segment[]): number {
  for (const g of segments) {
    if (!g.r || s < g.s0 || s > g.s0 + g.len) continue;
    const outside = -Math.sign(g.r) * d;
    const ease = smooth(Math.min(s - g.s0, g.s0 + g.len - s) / 4);
    return 1.35 * ease * Math.pow(Math.max(0, (outside - 1.6) / (HALF_WIDTH - 1.6)), 1.7);
  }
  return 0;
}

function dirtHeight(s: number, d: number, segments: Segment[]): number {
  const edge = Math.abs(d) - HALF_WIDTH;
  if (edge >= SKIRT) return 0;
  const on = 0.06 + profileAt(s, d) + bermAt(s, Math.sign(d) * Math.min(HALF_WIDTH, Math.abs(d)), segments);
  return edge <= 0 ? on : on * (1 - smooth(edge / SKIRT));
}

/* ---------------------------------------------------------------- solid things */

export const SOLIDS: Solid[] = (() => {
  const out: Solid[] = [];
  const put = (kind: Solid["kind"], s: number, d: number) => {
    const p = pointAt(s, d);
    /* Never on another part of the lap. */
    const here = locate(p.x, p.z);
    if (kind !== "drum" && Math.abs(here.d) < HALF_WIDTH + SKIRT) return;
    out.push({ x: p.x, z: p.z, yaw: p.yaw, kind, r: kind === "bale" ? 0.62 : kind === "drum" ? 0.32 : 0.5, h: kind === "tires" ? 0.95 : 0.9 });
  };
  for (const g of SEGMENTS) {
    if (!g.r) continue;
    const out1 = -Math.sign(g.r) * (HALF_WIDTH + SKIRT + 0.75);
    const step = (1.35 * Math.abs(g.r)) / (Math.abs(g.r) + HALF_WIDTH + SKIRT + 0.75);
    for (let u = 0.5; u < g.len; u += step) put("bale", g.s0 + u, out1);
    if (Math.abs(g.r) > 6) put("tires", g.s0 + g.len / 2, Math.sign(g.r) * (HALF_WIDTH + SKIRT + 0.6));
  }
  /* Slalom: weave between the drums, with room to pass on either side. */
  const n = 5;
  const span = lenOf("slalom") - 22;
  for (let i = 0; i < n; i++) put("drum", at("slalom") + 8 + (i * span) / (n - 1), i % 2 ? -1.5 : 1.5);
  return out;
})();

/** The grandstand, just outside the fence beside the opening straight. */
export const STAND_Z = [-42, -10];

/** Coins over the jumps and up on the banks, pads off the straight line, and mud where it is easy to end up. */
export const EXTRAS: ExtrasSpec = {
  pads: [
    { s: at("start") + 84, d: 3.4 },
    { s: at("table") + 52, d: -3.4 },
    { s: at("whoops") + 70, d: 3.4 },
    { s: at("step") + 72, d: -3.4 },
    { s: at("gap") + 44, d: 3.4 },
    { s: at("gap") + 96, d: -3.4 },
    { s: SPLIT.s1 - 6, d: -3.4 },
  ],
  coins: [
    ...coinRow(at("table") + 19, 0, 5, 2.6, 1.7),
    ...coinRow(at("table") + 83, 0, 5, 2.4, 1.8),
    ...coinRow(at("whoops") + 16, -4, 6, 4),
    ...coinRow(at("gap") + 22, 3, 5, 2.4, 1.8),
    ...coinRow(SPLIT.s0 + 10, -3.4, 6, 3.4),
    /* High on the bank, where a bike carries the most speed. */
    ...SEGMENTS.filter((g) => Math.abs(g.r) >= 10.5 && g.len > 30).flatMap((g) => coinRow(g.s0 + g.len * 0.35, -Math.sign(g.r) * 4.6, 4, 2.6)),
  ],
  apexes: [],
  mud: [
    { s: SPLIT.s0 + 8, d: 2.6, len: 20, half: 2.4 },
    { s: at("rhythm") + 50, d: -2.8, len: 13, half: 2.2 },
    { s: at("ridge") + 21, d: 3, len: 10, half: 2 },
  ],
};
