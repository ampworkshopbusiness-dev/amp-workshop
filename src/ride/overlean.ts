/**
 * Running off the pavement while leaned over. The tire lets go, so the bike keeps falling the way
 * it was already leaning. Easing off the bars, or getting back on the road, picks it up again.
 * Holding the turn lays it down. Leaving the road upright does nothing.
 */
export const TIP_OVER = 1.12;
/** Past this the meter turns red. */
export const TIP_RISK = 0.55;
const MIN_LEAN = 0.2;
const MIN_MPS = 4.5;

export interface Overlean {
  /** Sign of the lean, 0 when the bike is riding normally. */
  dir: number;
  /** Lean it left the road with, radians. Settles to the normal lean once the rider eases off. */
  from: number;
  /** 0 to 1, where 1 is down. */
  k: number;
}
export interface OverleanInput {
  /** On dirt, sand or grass now, and on the last frame. */
  loose: boolean;
  wasLoose: boolean;
  /** Lean the bike is drawn at, and the lean plain riding would give it. Signed radians. */
  shown: number;
  normal: number;
  steer: number;
  speed: number;
  grounded: boolean;
  /** Tread grip on loose ground: a slick goes sooner. */
  hold: number;
}
export const newOverlean = (): Overlean => ({ dir: 0, from: 0, k: 0 });
export function stepOverlean(o: Overlean, i: OverleanInput, dt: number): Overlean {
  if (!o.dir) {
    if (!i.loose || i.wasLoose || !i.grounded || i.speed < MIN_MPS || Math.abs(i.shown) < MIN_LEAN) return o;
    return { dir: Math.sign(i.shown), from: Math.abs(i.shown), k: 0 };
  }
  /* A left turn is a positive lean, so steering into it has the other sign. */
  if (i.loose && i.steer * o.dir < 0 && i.speed > 2) return { ...o, k: Math.min(1, o.k + (i.grounded ? dt / (0.8 + 0.6 * Math.min(1, i.hold)) : 0)) };
  const normal = Math.max(0, i.normal * o.dir);
  const k = Math.max(0, o.k - dt * 1.6);
  const from = o.from + (normal - o.from) * Math.min(1, dt * 3.5);
  return k === 0 && Math.abs(from - normal) < 0.03 ? newOverlean() : { dir: o.dir, from, k };
}
/** Signed lean to draw. It starts slowly and drops faster, like a real fall. */
export const overleanAngle = (o: Overlean): number => o.dir * (o.from + Math.max(0, TIP_OVER - o.from) * o.k * o.k);
