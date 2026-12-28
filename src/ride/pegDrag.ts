/**
 * Dragging a peg: steer-tap twice and hold, and the bike keeps going down past its normal lean
 * until the inside peg grinds on the road. Letting go picks it back up. Held too long, it falls.
 * It works like the wheelie meter, so plain cornering never throws anyone.
 */
export const PEG_DOWN = 0.458;
/** Past this the meter turns red. */
export const PEG_RISK = 0.816;
/** Speed a dragging peg costs, m/s². */
export const PEG_DRAG = 0.5;
const MIN_MPS = 6.7;

export interface PegState {
  /** -1 left, 1 right, 0 when the bike is riding normally. */
  dir: number;
  /** How far down: PEG_DOWN is the peg touching, 1 is a fall. */
  dig: number;
  /** Seconds into it. */
  t: number;
}
export interface PegInput {
  /** Side asked for by a double tap this frame, or 0. */
  ask: number;
  steer: number;
  speed: number;
  /** On hard ground, wheels down, not braking and not in another trick. */
  able: boolean;
  /** Full lean of the tire on this surface, degrees. Smoother tires give more time. */
  lean: number;
  /** What the tires hold on here, 1.2 for a dry slick. With less, the bike squirms and the meter swings. */
  grip?: number;
}
export const newPeg = (): PegState => ({ dir: 0, dig: 0, t: 0 });
export function stepPeg(p: PegState, i: PegInput, dt: number): PegState {
  const ok = i.able && i.speed > MIN_MPS;
  const dir = p.dir || (ok && i.ask && i.steer === i.ask ? i.ask : 0);
  if (!dir) return p.dig ? newPeg() : p;
  const holding = ok && i.steer === dir;
  const loose = Math.min(0.6, Math.max(0, 1.2 - (i.grip ?? 1.2)));
  const squirm = loose * (1.5 * Math.sin(p.t * 6.1) + 1.1 * Math.sin(p.t * 10.7));
  const dig = p.dig + dt * ((holding ? 0.4 * (50 / i.lean) : ok && i.steer === 0 ? -0.8 : -2.4) + squirm);
  return dig <= 0 ? newPeg() : { dir, dig: Math.min(1, dig), t: p.t + dt };
}
/** While the bike is down there a short release still steers, so the lean can be held by tapping. */
export const pegSteer = (p: PegState, steer: number): number => (p.dig > 0.2 && steer === 0 ? p.dir : steer);

/** Height of a peg over the road with the bike leaned by `angle`. `out` and `up` are where it sits with the bike upright. */
export const pegGap = (angle: number, out: number, up: number): number => up * Math.cos(angle) - out * Math.sin(angle) + TIRE_LIFT * (1 - Math.cos(angle));
/** A leaned tire stands on its shoulder, which is a little higher than its middle. */
export const TIRE_LIFT = 0.05;
/** The lean that puts the peg on the road, radians. */
export function pegAngle(out: number, up: number): number {
  let [lo, hi] = [0.3, 1.3];
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (pegGap(mid, out, up) > 0) lo = mid;
    else hi = mid;
  }
  return lo;
}
/** How far the bike is drawn leaning. Normal riding stops just short of the peg. */
export function drawnLean(lean: number, p: PegState, touch: number): number {
  const base = Math.sign(lean) * Math.min(Math.abs(lean), touch - 0.03);
  if (!p.dir) return base;
  /* From wherever the bike is leaning now, even if that is the other way, so nothing ever snaps over. */
  const k = Math.min(1, p.dig / PEG_DOWN);
  return base + (-p.dir * touch - base) * k * k * (3 - 2 * k) - p.dir * 0.06 * Math.max(0, (p.dig - PEG_DOWN) / (1 - PEG_DOWN));
}
