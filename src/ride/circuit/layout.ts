/**
 * The race circuit: flat asphalt with a front straight, thirteen turns and a hairpin, and two harder ones after it. Made up, not copies of real tracks. The lap engine is the dirt race's own.
 */
import { coinRow, type ExtrasSpec } from "../course/extras";
import { createTrack, type Piece, type Segment, type Solid, type Track } from "../course/track";

export const CIRCUIT = createTrack({
  id: "circuit",
  pieces: [
    { len: 170, name: "start" },
    { turn: 90, r: 30 },
    { len: 46, name: "ess" },
    { turn: 110, r: 24 },
    { len: 36, name: "dip" },
    { turn: -90, r: 20 },
    { len: 58, name: "link" },
    { turn: 150, r: 17 },
    { len: 46, name: "cut" },
    { turn: -140, r: 24 },
    { len: 72, name: "rise" },
    { turn: 150, r: 17 },
    { len: 90, name: "flat" },
    { turn: -110, r: 20 },
    { len: 28, name: "climb" },
    { turn: 75, r: 40 },
    { len: 0, solve: true, name: "kink" },
    { turn: 90, r: 30 },
    { len: 46, name: "bowl" },
    { turn: -60, r: 40 },
    { len: 72, name: "back" },
    { turn: 130, r: 20 },
    { len: 90, name: "lower" },
    { turn: 90, r: 20 },
    { len: 90, name: "west" },
    { turn: -125, r: 24 },
    { len: 0, solve: true, name: "last" },
  ],
  half: 7,
  /* The kerbs are part of the road, then it drops to the grass. */
  skirt: 2,
  /* Flat, with the edge of the asphalt a finger above the grass. */
  height: (_s, d) => 0.05 * Math.min(1, Math.max(0, 1 - (Math.abs(d) - 8.2) / 0.8)),
  gates: ["start", "dip", "cut", "flat", "kink", "back", "west"],
  pad: 27,
  kerb: 1.2,
  drag: 8,
  crawl: 6,
  side: 15,
  /* Braking is the slow way round: dragging them from corner to corner cooks them. */
  brakes: { heat: 9, fade: 0.8 },
});

/** Each corner as [degrees, radius], each straight as its length. "fit" straights close the lap. */
type Draw = ([number, number] | number | "fit")[];
const pieces = (draw: Draw): Piece[] =>
  draw.map((q, i) => (Array.isArray(q) ? { turn: q[0], r: q[1] } : { len: q === "fit" ? 0 : q, solve: q === "fit" || undefined, name: i ? `s${i}` : "start" }));
const asphalt = { skirt: 2, pad: 27, kerb: 1.2, drag: 8, crawl: 6 };
const flat = (half: number) => (_s: number, d: number) => 0.05 * Math.min(1, Math.max(0, 1 - (Math.abs(d) - half - 1.2) / 0.8));

/** Seventeen turns, most of them past a right angle. */
const SERPENT = createTrack({
  ...asphalt,
  id: "serpent",
  pieces: pieces([170, [90, 22], 33, [110, 22], 44, [-60, 23], 37, [-150, 14], 63, [50, 15], 18, [150, 16], 23, [-100, 18], 33, [50, 20], 25, [150, 17], 37, [-90, 21], 27, [-80, 25], 47, [90, 16], 49, [70, 22], 34, [110, 24], 27, [-50, 24], 34, [-150, 19], "fit", [170, 20], "fit"]),
  half: 6.4,
  height: flat(6.4),
  gates: ["start", "s6", "s12", "s18", "s24", "s28", "s34"],
  side: 15,
  brakes: { heat: 10, fade: 0.8 },
});
/** Twenty-two turns, narrower and tighter again, with hardly a straight between them. */
const NEEDLE = createTrack({
  ...asphalt,
  id: "needle",
  pieces: pieces([170, [90, 19], 26, [100, 11], 20, [-170, 12], 22, [80, 15], 16, [-90, 17], 21, [140, 13], 25, [90, 15], 15, [-80, 12], 31, [-150, 13], 42, [180, 11], 41, [-70, 16], 15, [150, 11], 15, [-170, 13], 14, [150, 13], 26, [-170, 12], 18, [170, 13], 45, [100, 12], 43, [-120, 13], 19, [-50, 17], 24, [160, 13], 25, [-100, 13], "fit", [120, 13], "fit"]),
  half: 6,
  height: flat(6),
  gates: ["start", "s8", "s14", "s20", "s26", "s32", "s36", "s42"],
  side: 15,
  brakes: { heat: 11, fade: 0.8 },
});

/** The pits, inside the front straight: a wall along the track and the garages behind it. */
export const PIT = { x1: 24, x2: 34, z1: -152, z2: -52 };
export const PIT_WALL = { x1: 11, x2: 11.4, z1: -160, z2: -40 };
/** The pit wall and the garages are the only square things a bike can hit. */
export const hitsBuilding = (x: number, z: number, r: number): boolean =>
  [PIT, PIT_WALL].some((b) => x > b.x1 - r && x < b.x2 + r && z > b.z1 - r && z < b.z2 + r);

/** Everything about one circuit that follows from its lap. */
function plan(track: Track, set?: Pick<ExtrasSpec, "pads" | "coins">) {
  /** Where each corner starts and which way it goes, for the kerbs, the gravel and the brake boards. */
  const corners: Segment[] = track.SEGMENTS.filter((q) => q.r !== 0);
  const H = track.HALF_WIDTH;
  /** Gravel on the outside of a corner, from the kerb to the tire wall. */
  const gravel = { from: H + 1.2, to: H + 7.8 };
  const tires = H + 8.5;
  /** Is a point this far from every other part of the lap? Keeps the run-off of one corner off the next. */
  const clearOfTrack = (x: number, z: number, room: number): boolean => Math.abs(track.locate(x, z).d) >= room;
  /** Tire walls around the outside of every real corner. */
  const solids: Solid[] = corners.flatMap((q) => {
    if (Math.abs(q.r) > 60) return [];
    const out = -Math.sign(q.r);
    const reach = Math.abs(q.r) + tires;
    const n = Math.floor((q.len / Math.abs(q.r)) * reach / 1.25);
    return Array.from({ length: n + 1 }, (_, i): Solid => {
      const p = track.pointAt(q.s0 + (q.len * i) / n, out * tires);
      return { x: p.x, z: p.z, r: 0.62, h: 1.1, kind: "tires", yaw: p.yaw };
    }).filter((o) => clearOfTrack(o.x, o.z, tires - 0.5) && !hitsBuilding(o.x, o.z, 1));
  });
  /* Straights long enough to put something on, longest first. */
  const runs = track.SEGMENTS.filter((q) => !q.r && q.len > 24).sort((a, b) => b.len - a.len);
  const side = (i: number) => (i % 2 ? -1 : 1) * (H - 2.6);
  /** Pads off the racing line, coins where the line runs, and a target on the inside of every corner. */
  const extras: ExtrasSpec = {
    pads: set?.pads ?? runs.slice(0, 7).map((q, i) => ({ s: q.s0 + q.len * 0.6, d: side(i) })),
    coins: set?.coins ?? runs.slice(0, 8).flatMap((q, i) => coinRow(q.s0 + 4, -side(i) * 0.7, 5, 4)),
    apexes: corners.map((q) => ({ s: q.s0 + q.len / 2, d: Math.sign(q.r) * (H - 1.1) })),
    mud: [],
  };
  return { track, corners, gravel, clearOfTrack, solids, extras, bridge: runs[1].s0 + runs[1].len / 2, screen: runs[2].s0 + runs[2].len / 2 };
}
export type Circuit = ReturnType<typeof plan>;

/** Each one is harder than the last, and `hard` is what that adds to the loot chances. */
export const CIRCUITS = {
  circuit: { ...plan(CIRCUIT, {
    pads: [
      { s: CIRCUIT.at("start") + 96, d: 4.4 },
      { s: CIRCUIT.at("rise") + 34, d: -4.4 },
      { s: CIRCUIT.at("flat") + 40, d: 4.4 },
      { s: CIRCUIT.at("back") + 30, d: 4.4 },
      { s: CIRCUIT.at("lower") + 40, d: -4.4 },
      { s: CIRCUIT.at("west") + 40, d: 4.4 },
    ],
    coins: [
      ...coinRow(CIRCUIT.at("start") + 60, -3, 5, 4),
      ...coinRow(CIRCUIT.at("link") + 14, 3, 5, 5),
      ...coinRow(CIRCUIT.at("flat") + 14, -3, 5, 5),
      ...coinRow(CIRCUIT.at("back") + 12, -3, 5, 5),
      ...coinRow(CIRCUIT.at("west") + 12, -3, 5, 5),
    ],
  }), bridge: CIRCUIT.at("flat") + 66, screen: CIRCUIT.at("link") + 24, hard: 0 },
  serpent: { ...plan(SERPENT), hard: 1 },
  needle: { ...plan(NEEDLE), hard: 2 },
};
export type CircuitId = keyof typeof CIRCUITS;
export const isCircuitId = (id: string): id is CircuitId => Object.hasOwn(CIRCUITS, id);
