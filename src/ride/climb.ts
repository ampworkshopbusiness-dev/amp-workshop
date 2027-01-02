import type { CarVariant } from "./city/cars";

/**
 * Things low enough to ride up and over: the nose or tail of a low car, logs and small rocks. Each one
 * has a height for the wheels to follow. Anything taller is still something to run into.
 */
export interface Perch {
  key: string;
  x: number;
  y: number;
  z: number;
  /** The way it points. Both 0 for a round rock. */
  ax: number;
  az: number;
  /** Half its length and width, meters. */
  long: number;
  wide: number;
  /** Height above the ground at points along it, back to front. */
  shape: readonly (readonly [number, number])[];
  vx: number;
  vz: number;
  /** Low and rounded: it rolls under the bike at any speed, no wheelie needed. */
  low?: "rock" | "log";
}

/** Half length, half width, tail, roof and hood height. Vans, trucks, SUVs and buses are too tall. */
const LOW: Partial<Record<CarVariant, [number, number, number, number, number]>> = {
  sedan: [2, 0.88, 0.93, 1.42, 0.84],
  taxi: [2, 0.88, 0.93, 1.42, 0.84],
  police: [2.15, 0.9, 0.93, 1.42, 0.84],
  sports: [2.07, 0.94, 0.84, 1.17, 0.72],
};
/** Past this, 45 mph, a bike hits a car instead of climbing it, front wheel up or not. */
const CLIMB = 20;
/** A car is no ramp: the most upward speed a bike leaves one with, m/s. About half a meter of hop. */
export const HOP = 3.2;
/** The tallest rock or log a wheel rolls over, meters. About seat height. */
export const SEAT = 0.8;

export const lowCar = (variant?: string): boolean => !!variant && variant in LOW;

export function carPerch(key: string, variant: string, c: { x: number; y: number; z: number; ax: number; az: number; vx?: number; vz?: number }): Perch {
  const [long, wide, tail, roof, hood] = LOW[variant as CarVariant]!;
  return {
    key, ...c, long: long + 0.75, wide, vx: c.vx ?? 0, vz: c.vz ?? 0,
    shape: [[-long - 0.75, 0], [-long + 0.2, tail], [-1.45, tail], [-0.75, roof], [0.25, roof], [0.95, hood + 0.04], [long - 0.2, hood], [long + 0.75, 0]],
  };
}
export function rockPerch(x: number, y: number, z: number, r: number, tall: number, low = false): Perch | null {
  if (tall > SEAT || tall <= 0) return null;
  return { key: `r${x},${z}`, x, y, z, ax: 0, az: 0, long: r + 0.5, wide: r + 0.5, shape: [[0, tall]], vx: 0, vz: 0, low: low ? "rock" : undefined };
}
/** A log lying on the ground: a hump across its width, all the way along. */
export function logPerch(x: number, y: number, z: number, ax: number, az: number, long: number, wide: number, tall: number): Perch | null {
  if (tall > SEAT || tall <= 0) return null;
  return { key: `l${x},${z}`, x, y, z, ax, az, long, wide, shape: [[0, tall]], vx: 0, vz: 0, low: "log" };
}

/** The nearest clear spot to one that is inside something, or null when there is none within 3 m. */
export function wayOut(solid: (x: number, z: number) => boolean, x: number, z: number): { x: number; z: number } | null {
  for (let r = 0.08; r < 3; r *= 1.35)
    for (let i = 0; i < 16; i++) {
      const [a, b] = [x + r * Math.cos((i * Math.PI) / 8), z + r * Math.sin((i * Math.PI) / 8)];
      if (!solid(a, b)) return { x: a, z: b };
    }
  return null;
}

const frame = (p: Perch, x: number, z: number) => {
  const [dx, dz] = [x - p.x, z - p.z];
  return p.ax || p.az ? { along: dx * p.ax + dz * p.az, across: dx * -p.az + dz * p.ax } : { along: Math.hypot(dx, dz), across: 0 };
};
/** Is this spot on it, or within `pad` meters of it? */
export function onPerch(p: Perch, x: number, z: number, pad = 0): boolean {
  const f = frame(p, x, z);
  return Math.abs(f.along) < p.long + pad && Math.abs(f.across) < p.wide + pad;
}
/** How high its top is here, or null beside it. */
export function perchAt(p: Perch, x: number, z: number): number | null {
  if (!onPerch(p, x, z)) return null;
  const { along, across } = frame(p, x, z);
  if (p.low === "log") return p.y + p.shape[0][1] * (0.5 + 0.5 * Math.cos((across / p.wide) * Math.PI));
  if (!p.ax && !p.az) return p.y + p.shape[0][1] * (0.5 + 0.5 * Math.cos((along / p.long) * Math.PI));
  const i = Math.max(1, p.shape.findIndex(([s]) => s >= along));
  const [[s0, h0], [s1, h1]] = [p.shape[i - 1], p.shape[i]];
  return p.y + h0 + ((h1 - h0) * (along - s0)) / (s1 - s0);
}
/** Can the bike get up on it from here? Logs and low rocks always, and anything from the air. A car only with the front wheel up, end on and not too fast. */
export function climbs(p: Perch, b: { x: number; y: number; z: number; fx: number; fz: number; speed: number; lifted: boolean }): boolean {
  if (p.low) return onPerch(p, b.x, b.z, 1.4);
  const top = perchAt(p, b.x, b.z);
  if (top !== null && b.y > top - 0.35 && b.y > p.y + 0.4) return true;
  if (!b.lifted) return false;
  const [dx, dz] = [p.x - b.x, p.z - b.z];
  if (dx * b.fx + dz * b.fz <= 0 || !onPerch(p, b.x, b.z, 2.2)) return false;
  const closing = b.speed - (p.vx * b.fx + p.vz * b.fz);
  if (closing < 0.5 || closing > CLIMB) return false;
  /* How far to the side of the middle it would meet it. */
  if (!p.ax && !p.az) return Math.abs(dx * b.fz - dz * b.fx) < p.wide * 0.8;
  return Math.abs(p.ax * b.fx + p.az * b.fz) > 0.85 && Math.abs(frame(p, b.x, b.z).across) < p.wide * 0.9 && Math.abs(frame(p, b.x, b.z).along) > p.long - 1;
}
