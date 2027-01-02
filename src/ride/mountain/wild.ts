/**
 * What is off the road on the mountain: hummocks to jump, sandy clearings, lakes and the creeks
 * that run out of them. All made up, always the same, and laid over the real hills. No three.js
 * here, so the checks can ride it in Node.
 */
export interface Blob {
  x: number;
  z: number;
  r: number;
}
export interface Lake extends Blob {
  /** Water level. */
  y: number;
  /** How far its shore reaches, when it is not an ordinary one. */
  shore?: number;
}
/** A creek is shallow the whole way: it slows a bike and splashes, and never stops one. */
export interface Creek {
  points: { x: number; z: number }[];
}
interface Site {
  length: number;
  pointAt(s: number, d: number): { x: number; z: number };
  /** Metres to the nearest piece of road, or 99 when it is further. */
  roadGap(x: number, z: number): number;
  hill(x: number, z: number): number;
  /** The big one, put where a viewpoint looks out. */
  big: Lake;
}

/** Half the width of the water in a creek, and how far its banks reach. */
export const CREEK_HALF = 1.9;
const CREEK_BANK = 8;
/** From the water's edge to where the shore has melted into the hill. */
const SHORE = 13;
export const LAKE_DEEP = 1.5;
/** A beach this wide and nearly level, before the shore starts to climb. Only a big lake has one. */
const BEACH = 7;
const shoreWide = (l: Lake) => l.shore ?? SHORE;
const ease = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};
/** A lake edge that is not a circle. */
export const shoreOf = (l: Blob, a: number) => l.r * (1 + 0.1 * Math.sin(a * 2 + l.x) + 0.07 * Math.sin(a * 5 + l.z));

export function growWild(m: Site) {
  let seed = 90533;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const lakes: Lake[] = [];
  const creeks: Creek[] = [];
  const sands: Blob[] = [];
  const mounds: (Blob & { h: number })[] = [];
  const clearOf = (list: Blob[], x: number, z: number, r: number) => list.every((o) => Math.hypot(o.x - x, o.z - z) > o.r + r);

  for (let s = 60; s < m.length - 60; s += 62) {
    for (let tries = 0; tries < 5; tries++) {
      const side = rand() < 0.5 ? -1 : 1;
      const r = 13 + rand() * 11;
      const p = m.pointAt(s + rand() * 40, side * (r + SHORE + 10 + rand() * 34));
      if (m.roadGap(p.x, p.z) < r + SHORE + 9 || !clearOf(lakes, p.x, p.z, r + 45)) continue;
      const rim = Array.from({ length: 12 }, (_, i) => m.hill(p.x + Math.cos(i / 1.91) * r, p.z + Math.sin(i / 1.91) * r));
      const [lo, hi] = [Math.min(...rim), Math.max(...rim)];
      if (hi - lo > r * 0.62) continue;
      const y = lo * 0.62 + hi * 0.38;
      lakes.push({ x: p.x, z: p.z, r, y });
      /* It spills over at the low side and runs down the hill until it meets the road's ditch. */
      const low = (rim.indexOf(lo) / 1.91);
      const at = { x: p.x + Math.cos(low) * r * 0.9, z: p.z + Math.sin(low) * r * 0.9 };
      const points = [{ ...at }];
      let [vx, vz] = [Math.cos(low), Math.sin(low)];
      for (let k = 0; k < 46; k++) {
        const gx = m.hill(at.x + 7, at.z) - m.hill(at.x - 7, at.z);
        const gz = m.hill(at.x, at.z + 7) - m.hill(at.x, at.z - 7);
        const l = Math.hypot(gx, gz) || 1;
        const wander = Math.sin(k * 0.55 + p.x) * 0.45;
        vx = vx * 0.8 - (gx / l) * 0.2 - (gz / l) * wander * 0.2;
        vz = vz * 0.8 - (gz / l) * 0.2 + (gx / l) * wander * 0.2;
        const n = Math.hypot(vx, vz) || 1;
        at.x += (vx / n) * 5;
        at.z += (vz / n) * 5;
        /* A dip it cannot leave: the creek sinks into the ground there instead of circling. */
        if (points.slice(0, -4).some((q) => Math.hypot(q.x - at.x, q.z - at.z) < 11)) break;
        if (m.roadGap(at.x, at.z) < 15 || !clearOf(lakes.slice(0, -1), at.x, at.z, SHORE + 3)) break;
        points.push({ ...at });
        /* Two creeks in one valley become one. */
        if (creekGap(at.x, at.z, creeks) < CREEK_HALF) break;
      }
      if (points.length > 5) creeks.push({ points });
      break;
    }
  }
  function creekGap(x: number, z: number, near: Creek[]) {
    let best = 99;
    for (const c of near)
      for (let i = 0; i + 1 < c.points.length; i++) {
        const [a, b] = [c.points[i], c.points[i + 1]];
        const [ex, ez] = [b.x - a.x, b.z - a.z];
        const t = Math.min(1, Math.max(0, ((x - a.x) * ex + (z - a.z) * ez) / (ex * ex + ez * ez || 1)));
        best = Math.min(best, Math.hypot(x - a.x - ex * t, z - a.z - ez * t));
      }
    return best;
  }
  for (let s = 40; s < m.length - 40; s += 34) {
    const side = rand() < 0.5 ? -1 : 1;
    const sandy = rand() < 0.34;
    const r = sandy ? 13 + rand() * 12 : 7 + rand() * 6;
    const p = m.pointAt(s + rand() * 20, side * (r + 14 + rand() * 58));
    if (m.roadGap(p.x, p.z) < r + 15 || !clearOf(lakes, p.x, p.z, r + SHORE)) continue;
    if (sandy) sands.push({ x: p.x, z: p.z, r });
    else if (creekGap(p.x, p.z, creeks.filter((c) => Math.hypot(c.points[0].x - p.x, c.points[0].z - p.z) < 260)) > r + CREEK_BANK) mounds.push({ x: p.x, z: p.z, r, h: 0.9 + rand() * r * 0.13 });
  }

  /* The big lake goes in last, in place of anything small that was there, so nothing elsewhere moves. */
  const { big } = m;
  const keep = <B,>(list: B[], ok: (o: B) => boolean) => list.splice(0, list.length, ...list.filter(ok));
  const away = (o: Blob, r = o.r) => Math.hypot(o.x - big.x, o.z - big.z) > big.r * 1.17 + shoreWide(big) + r * 1.2 + SHORE;
  for (const list of [lakes, sands, mounds] as Blob[][]) keep(list, (o) => away(o));
  keep(creeks, (c) => c.points.every((p) => away({ ...p, r: CREEK_BANK })));
  lakes.push(big);

  /* Everything by square, so one point looks at a handful. */
  const BOX = 48;
  type Local = { lakes: Lake[]; creeks: Creek[]; sands: Blob[]; mounds: typeof mounds };
  const boxes = new Map<string, Local>();
  const put = <K extends keyof Local>(kind: K, item: Local[K][number], x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r) / BOX); i <= Math.floor((x + r) / BOX); i++)
      for (let j = Math.floor((z - r) / BOX); j <= Math.floor((z + r) / BOX); j++) {
        const key = `${i},${j}`;
        const box = boxes.get(key) ?? { lakes: [], creeks: [], sands: [], mounds: [] };
        boxes.set(key, box);
        const list = box[kind] as unknown[];
        if (!list.includes(item)) list.push(item);
      }
  };
  for (const l of lakes) put("lakes", l, l.x, l.z, l.r * 1.2 + shoreWide(l));
  for (const l of sands) put("sands", l, l.x, l.z, l.r * 1.25);
  for (const l of mounds) put("mounds", l, l.x, l.z, l.r);
  for (const c of creeks) for (const p of c.points) put("creeks", c, p.x, p.z, CREEK_BANK + 5);
  const NONE: Local = { lakes: [], creeks: [], sands: [], mounds: [] };
  const local = (x: number, z: number) => boxes.get(`${Math.floor(x / BOX)},${Math.floor(z / BOX)}`) ?? NONE;

  return {
    lakes,
    creeks,
    sands,
    mounds,
    /** The hill with all of it dug in or heaped on. */
    land(x: number, z: number): number {
      const here = local(x, z);
      let y = m.hill(x, z);
      for (const o of here.mounds) {
        const d = Math.hypot(x - o.x, z - o.z);
        if (d < o.r) y += o.h * (0.5 + 0.5 * Math.cos((d / o.r) * Math.PI));
      }
      if (here.creeks.length) y -= 0.75 * (1 - ease(creekGap(x, z, here.creeks) / CREEK_BANK));
      for (const o of here.lakes) {
        const d = Math.hypot(x - o.x, z - o.z);
        const edge = shoreOf(o, Math.atan2(z - o.z, x - o.x));
        const wide = shoreWide(o);
        if (d > edge + wide) continue;
        if (d > edge) {
          const flat = o.shore ? BEACH : 0;
          const k = ease((d - edge - flat) / (wide - flat));
          y = (o.y + 0.25) * (1 - k) + y * k;
        } else y = o.y + 0.25 - (LAKE_DEEP + 0.25) * ease((edge - d) / 6);
      }
      return y;
    },
    /** Deep enough to swallow a bike. */
    inLake: (x: number, z: number) => local(x, z).lakes.some((o) => Math.hypot(x - o.x, z - o.z) < shoreOf(o, Math.atan2(z - o.z, x - o.x)) - 2.2),
    inCreek: (x: number, z: number) => {
      const here = local(x, z);
      return here.creeks.length > 0 && creekGap(x, z, here.creeks) < CREEK_HALF;
    },
    /** 0 to 1: how much of the ground here is sand. Every shore has a beach. */
    sandAt(x: number, z: number): number {
      const here = local(x, z);
      let k = 0;
      for (const o of here.sands) k = Math.max(k, ease((shoreOf(o, Math.atan2(z - o.z, x - o.x)) - Math.hypot(x - o.x, z - o.z)) / 4 + 0.5));
      for (const o of here.lakes) k = Math.max(k, 1 - ease((Math.hypot(x - o.x, z - o.z) - shoreOf(o, Math.atan2(z - o.z, x - o.x)) - 4) / 4));
      return k;
    },
    /** Water or bare sand: nothing grows here. */
    bare(x: number, z: number): boolean {
      const here = local(x, z);
      return this.sandAt(x, z) > 0.3 || (here.creeks.length > 0 && creekGap(x, z, here.creeks) < CREEK_HALF + 1.2);
    },
  };
}
export type Wild = ReturnType<typeof growWild>;
