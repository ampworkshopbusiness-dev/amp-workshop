/**
 * The race circuit: flat asphalt with a front straight, thirteen turns and a hairpin. Made up, not a copy of a real track. The lap engine is the dirt race's own.
 */
import { coinRow, type ExtrasSpec } from "../course/extras";
import { createTrack, type Segment, type Solid } from "../course/track";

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
  brakes: { heat: 9, fade: 0.55 },
});

/** Where each corner starts and which way it goes, for the kerbs, the gravel and the brake boards. */
export const CORNERS: Segment[] = CIRCUIT.SEGMENTS.filter((q) => q.r !== 0);
/** Gravel on the outside of a corner, from the kerb to the tire wall. */
export const GRAVEL = { from: 8.2, to: 14.8 };
const TIRES = 15.5;

/** The pits, inside the front straight: a wall along the track and the garages behind it. */
export const PIT = { x1: 24, x2: 34, z1: -152, z2: -52 };
export const PIT_WALL = { x1: 11, x2: 11.4, z1: -160, z2: -40 };

/** Is a point this far from every other part of the lap? Keeps the run-off of one corner off the next. */
export const clearOfTrack = (x: number, z: number, room: number): boolean => Math.abs(CIRCUIT.locate(x, z).d) >= room;

/** Tire walls around the outside of every real corner. */
export const SOLIDS: Solid[] = CORNERS.flatMap((q) => {
  if (Math.abs(q.r) > 60) return [];
  const out = -Math.sign(q.r);
  const reach = Math.abs(q.r) + TIRES;
  const n = Math.floor((q.len / Math.abs(q.r)) * reach / 1.25);
  return Array.from({ length: n + 1 }, (_, i): Solid => {
    const p = CIRCUIT.pointAt(q.s0 + (q.len * i) / n, out * TIRES);
    return { x: p.x, z: p.z, r: 0.62, h: 1.1, kind: "tires", yaw: p.yaw };
  }).filter((o) => clearOfTrack(o.x, o.z, TIRES - 0.5));
});

/** The grandstand, on the outside of the front straight. */
export const STAND = { x1: -37, x2: -23, z1: -146, z2: -36 };

/** The pit wall, the garages and the grandstand are the only square things a bike can hit. */
export const hitsBuilding = (x: number, z: number, r: number): boolean =>
  [PIT, PIT_WALL, STAND].some((b) => x > b.x1 - r && x < b.x2 + r && z > b.z1 - r && z < b.z2 + r);

/** Pads off the racing line, coins where the line runs, and a target on the inside of every corner. */
export const EXTRAS: ExtrasSpec = {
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
  apexes: CORNERS.map((q) => ({ s: q.s0 + q.len / 2, d: Math.sign(q.r) * (CIRCUIT.HALF_WIDTH - 1.1) })),
  mud: [],
};
