import { BLOCKS, BUS_STOPS, CHUNK_SIZE, CITY_LINES, ROAD_HALF, WALK_TOP, blockIndex, blockPlan, surfaceAtPoint, terrainHeight, underpassAt } from "./layout";

/**
 * Everything on the sidewalk that a bike can knock over: bins, benches, meters, hydrants,
 * mailboxes, garden fences and lamps. Worked out block by block the first time a block is near.
 */
export type PropKind = "bin" | "planter" | "bench" | "hydrant" | "meter" | "news" | "mailbox" | "fence" | "lamp";
export const PROP_KINDS: PropKind[] = ["bin", "planter", "bench", "hydrant", "meter", "news", "mailbox", "fence", "lamp"];

export interface StreetProp {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  color: number;
  broken: boolean;
}

export interface PropSpec {
  /** Half length and half depth of its footprint, and its height. */
  hx: number;
  hz: number;
  h: number;
  what: "metal" | "wood" | "glass" | "stone";
  /** Share of the bike's speed it takes. */
  drag: number;
  /** Fast enough into this one and the bike goes down too, m/s. */
  stops?: number;
  bits: number[];
}
export const PROP_SPECS: Record<PropKind, PropSpec> = {
  bin: { hx: 0.3, hz: 0.3, h: 1, what: "metal", drag: 0.1, bits: [0x9aa3ab, 0xe8e2d2, 0x3a6ea8, 0xc9582e] },
  planter: { hx: 0.65, hz: 0.3, h: 0.7, what: "stone", drag: 0.35, stops: 12, bits: [0xd8d4cc, 0x3a2c20, 0x5f9440, 0x6ca448] },
  bench: { hx: 0.85, hz: 0.3, h: 0.9, what: "wood", drag: 0.28, stops: 15, bits: [0xe0b98a, 0xb98a56, 0x2a2d31] },
  hydrant: { hx: 0.18, hz: 0.18, h: 0.8, what: "metal", drag: 0.45, stops: 11, bits: [0xd2362a, 0xbfe6ff, 0xe8f6ff] },
  meter: { hx: 0.1, hz: 0.1, h: 1.4, what: "metal", drag: 0.12, bits: [0x9aa3ab, 0xffd166, 0x3a4048] },
  news: { hx: 0.28, hz: 0.24, h: 1.1, what: "glass", drag: 0.14, bits: [0xdfeaf2, 0xf4f1e6, 0xbfe0f0, 0xd2362a] },
  mailbox: { hx: 0.16, hz: 0.26, h: 1.2, what: "wood", drag: 0.08, bits: [0xe8e2d2, 0x8a6238, 0xf4f1e6] },
  fence: { hx: 1.2, hz: 0.06, h: 1.05, what: "wood", drag: 0.16, bits: [0xf0ece2, 0xd8d2c4, 0xb9b2a2] },
  lamp: { hx: 0.12, hz: 0.12, h: 3.6, what: "glass", drag: 0.3, stops: 10, bits: [0xfff0c0, 0x20252b, 0xdfeaf2] },
};

const mix = (a: number, b: number, c: number): number => {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const TOWN: [PropKind, number][] = [["bin", 0.15], ["bench", 0.29], ["planter", 0.42], ["hydrant", 0.51], ["meter", 0.7], ["news", 0.8], ["lamp", 1]];
const HOMES: [PropKind, number][] = [["bin", 0.22], ["hydrant", 0.36], ["lamp", 0.72]];
const INKS = [0x7a8590, 0x6f9a78, 0xa58560, 0x6d7f8c];

const cache = new Map<number, StreetProp[]>();
/** The breakable things that belong to one block. */
export function propsOf(bx: number, bz: number): StreetProp[] {
  if (bx < 0 || bz < 0 || bx >= BLOCKS || bz >= BLOCKS) return [];
  const key = bx * 100 + bz;
  const known = cache.get(key);
  if (known) return known;
  const out: StreetProp[] = [];
  cache.set(key, out);
  const plan = blockPlan(bx, bz);
  const homes = plan.kind === "homes";
  const [x0, z0] = [CITY_LINES[bx], CITY_LINES[bz]];
  const put = (kind: PropKind, x: number, z: number, yaw: number, color: number, lift: number) =>
    out.push({ id: `${key}:${out.length}`, kind, x, y: terrainHeight(x, z) + lift, z, yaw, color, broken: false });
  const edge = ROAD_HALF + 0.5;
  for (let side = 0; side < 4; side++)
    for (const [k, slot] of [15.5, 26.5, 37.5, 48.5].entries()) {
      const r = mix(bx * 5 + side, bz * 7 + k, 41);
      const kind = (homes ? HOMES : TOWN).find(([, upTo]) => r < upTo)?.[0];
      if (!kind || mix(bx + k, bz * 3 + side, 42) > 0.74) continue;
      const t = slot + (mix(bx * 3, bz + side, 43 + k) - 0.5) * 3;
      const near = side % 2 ? CHUNK_SIZE - edge : edge;
      const [x, z] = side < 2 ? [x0 + t, z0 + near] : [x0 + near, z0 + t];
      if (surfaceAtPoint(x, z) !== "walk" || underpassAt(x, z, 3)) continue;
      if (BUS_STOPS.some((b) => Math.hypot(b.x - x, b.z - z) < 6)) continue;
      /* Seats, doors and faces look at the buildings. */
      put(kind, x, z, [0, Math.PI, Math.PI / 2, -Math.PI / 2][side], kind === "hydrant" || kind === "lamp" ? 0xffffff : INKS[Math.floor(r * 97) % 4], WALK_TOP);
    }
  for (const m of plan.mailboxes ?? []) put("mailbox", m.x, m.z, m.yaw, 0xffffff, WALK_TOP);
  for (const f of plan.fences ?? []) put("fence", f.x, f.z, f.yaw, f.color, 0);
  return out;
}

/** Whatever the bike's front wheel is touching. */
export function propHit(x: number, y: number, z: number, pad: number): StreetProp | null {
  for (const p of propsOf(blockIndex(x), blockIndex(z))) {
    if (p.broken) continue;
    const [dx, dz] = [x - p.x, z - p.z];
    if (dx * dx + dz * dz > 9) continue;
    const s = PROP_SPECS[p.kind];
    if (y > p.y + s.h || y < p.y - 1.5) continue;
    const [c, n] = [Math.cos(p.yaw), Math.sin(p.yaw)];
    if (Math.abs(dx * c - dz * n) < s.hx + pad && Math.abs(dx * n + dz * c) < s.hz + pad) return p;
  }
  return null;
}

/** Benches still standing within `r` of a point. Three.js turns the other way round from a rider, so the yaw is turned here. */
export const benchesNear = (x: number, z: number, r: number) =>
  [-r, r].flatMap((a) => [-r, r].map((b) => [blockIndex(x + a), blockIndex(z + b)] as const))
    .filter(([a, b], i, all) => all.findIndex(([p, q]) => p === a && q === b) === i)
    .flatMap(([a, b]) => propsOf(a, b))
    .filter((p) => p.kind === "bench" && !p.broken && Math.abs(p.x - x) < r && Math.abs(p.z - z) < r)
    .map((p) => ({ x: p.x, y: p.y, z: p.z, yaw: Math.PI - p.yaw }));

/** Put everything back, for the next ride. */
export function mendProps(): void {
  for (const list of cache.values()) for (const p of list) p.broken = false;
}
