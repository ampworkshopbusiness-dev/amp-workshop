import type { RideSpec } from "../rideModel";
import { SIDE_GRIP, spanOf, type LevelId, type Mountain } from "./layout";

/**
 * Computer riders on Big Basin Way. They set off with the player on bikes about as quick, keep to
 * the right lane, slow for the bends and now and then run wide. No three.js here, so
 * scripts/ride/check_friends.ts can ride a whole level with them.
 */
export interface PackRider {
  /** Which of the computer bikes, and its number among the names. */
  design: number;
  who: number;
  gear: number;
  s: number;
  d: number;
  vd: number;
  speed: number;
  lean: number;
  bars: number;
  /** Against the player's own bike. */
  top: number;
  pull: number;
  nerve: number;
  line: number;
  phase: number;
  /** Where it will run wide. */
  wide: number[];
  react: number;
  finish: number | null;
}
export const PACK = 4;
/** Two just ahead to catch and two just behind to hold off. */
const SPOTS: [number, number][] = [[7, 1.1], [13, 2.6], [-6, 2.6], [-12, 1.1]];

export function newPack(level: LevelId, gear: number, designs: number, names: number, count = PACK, random: () => number = Math.random): PackRider[] {
  const from = spanOf(level)[0];
  const to = spanOf(level)[1];
  const first = Math.floor(random() * designs);
  const name = Math.floor(random() * names);
  return SPOTS.slice(0, count).map(([ahead, d], i) => {
    const skill = 0.94 + (i / PACK) * 0.09 + random() * 0.05;
    return {
      design: (first + i) % designs,
      who: (name + i * 7) % names,
      gear: Math.max(200, Math.round(gear * (0.86 + (skill - 0.94) * 2))),
      s: Math.max(4, from + ahead),
      d,
      vd: 0,
      speed: 0,
      lean: 0,
      bars: 0,
      top: skill,
      pull: 0.9 + random() * 0.2,
      nerve: skill + random() * 0.03,
      line: 1.2 + random() * 1.1,
      phase: random() * 60,
      wide: Array.from({ length: Math.ceil((to - from) / 900) }, () => from + 60 + random() * (to - from)),
      react: 0.1 + random() * 0.6,
      finish: null,
    };
  });
}

/** `time` is seconds since the start. `me` is the player, on the same road. */
export function stepPack(pack: PackRider[], m: Mountain, spec: RideSpec, level: LevelId, me: { s: number; d: number; speed: number }, time: number, dt: number): void {
  if (dt <= 0) return;
  const to = spanOf(level)[1];
  const ease = (rate: number) => Math.min(1, dt * rate);
  for (const r of pack) {
    if (time < r.react) continue;
    /* Enough give to keep company, too little to hand a place over. */
    const band = r.finish === null ? Math.min(1.06, Math.max(0.9, 1 + (me.s - r.s) * 0.0012)) : 0.5;
    const top = Math.max(7, Math.min(38, spec.topSpeedMps) * r.top * band);
    let limit = top;
    const sight = 12 + r.speed * r.speed * 0.09;
    for (let u = 0; u <= sight; u += 5) {
      const bend = Math.abs(m.bendAt(Math.min(m.length - 2, r.s + u)));
      const corner = Math.sqrt((SIDE_GRIP * 0.5) / Math.max(1e-3, bend)) * r.nerve * band;
      limit = Math.min(limit, Math.sqrt(corner ** 2 + 2 * 5.5 * Math.max(0, u - 3)));
    }
    r.speed += r.speed < limit ? Math.min(limit - r.speed, spec.accelMps2 * r.pull * (1 - Math.min(1, r.speed / (top * 1.03)) ** 4) * dt) : -Math.min(7 * dt, r.speed - limit);
    /* Its own line in the lane, inside a little on the bends, out past the paint when it gets one wrong. */
    const bend = m.bendAt(r.s + r.speed * 0.4);
    let want = r.line + Math.max(-0.7, Math.min(0.7, bend * 18)) + Math.sin(time * 0.5 + r.phase) * 0.25;
    if (r.wide.some((w) => r.s > w && r.s < w + 26)) want = bend < 0 ? 4.1 : 0.1;
    for (const q of [me, ...pack]) {
      if (q === r || Math.abs(q.s - r.s) > 5 || Math.abs(q.d - r.d) > 0.9) continue;
      want += q.d > r.d || (q.d === r.d && q === me) ? -1 : 1;
      if (q.s > r.s && q.speed < r.speed) r.speed = Math.max(q.speed, r.speed - 5 * dt);
    }
    want = Math.min(4.2, Math.max(0.5, want));
    const was = r.vd;
    const reach = Math.min(1.8, r.speed * 0.3);
    r.vd += (Math.max(-reach, Math.min(reach, (want - r.d) * 1.2)) - r.vd) * ease(3);
    r.d += r.vd * dt;
    r.s = Math.min(m.length - 3, r.s + (r.speed * dt) / Math.max(0.5, 1 - r.d * m.bendAt(r.s)));
    const across = r.speed ** 2 * m.bendAt(r.s + r.speed * 0.15) + ((r.vd - was) / dt) * 0.6;
    r.lean += (Math.max(-0.8, Math.min(0.8, Math.atan(across / 9.8))) - r.lean) * ease(6);
    r.bars += (Math.max(-0.5, Math.min(0.5, Math.atan(1.27 * m.bendAt(r.s)) * 1.6)) - r.bars) * ease(8);
    if (r.finish === null && r.s >= to) r.finish = time;
  }
}
