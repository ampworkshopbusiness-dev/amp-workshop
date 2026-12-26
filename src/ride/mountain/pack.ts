import type { RideSpec } from "../rideModel";
import { SIDE_GRIP, spanOf, type LevelId, type Mountain } from "./layout";

/**
 * Computer riders on Big Basin Way. They set off with the player on bikes about as quick, keep to
 * the right lane, brake late, drag a peg in the tight ones, and only cut over the yellow line when
 * nothing is coming. Now and then one runs wide. No three.js here, so
 * scripts/ride/check_friends.ts can ride a whole level with them.
 */
export interface PackRider {
  /** Which of the computer bikes, and its number among the names. */
  design: number;
  who: number;
  gear: number;
  /** On less hardware than the player, so never given a push to catch up. */
  under: boolean;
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
  /** How hard it uses the tires, 0..1. Part of its style. */
  craft: number;
  /** How hard a peg is on the road, 0..1. */
  peg: number;
  /** Front wheel up, or the back wheel when it is negative, radians. */
  nose: number;
  /** Where it feels like a wheelie. */
  pops: number[];
  /** Over the yellow line on purpose. */
  over: boolean;
  finish: number | null;
}
/** The most a companion's bike differs from the player's (owner's rule). */
const CLOSE = 0.03;
/**
 * Four ways to ride the road: smooth and tidy, hard and wild, a corner cutter, and a show-off.
 * `craft` is how much of the tire it uses in a bend, `wide` how often it runs wide, `pops` its wheelies.
 */
const STYLES = [
  { craft: 0.6, line: 1.9, wide: 0.4, pops: 1.3, react: 0.5 },
  { craft: 0.95, line: 1.3, wide: 1.5, pops: 1.6, react: 0.15 },
  { craft: 0.8, line: 1.2, wide: 0.8, pops: 1.3, react: 0.3 },
  { craft: 0.5, line: 2.2, wide: 1, pops: 2.6, react: 0.25 },
];
/** Riders who come along on a normal run. A room can have more. */
export const PACK = 2;
/** One just ahead to catch and one just behind to hold off, then two more for a room. */
const SPOTS: [number, number][] = [[7, 1.1], [-6, 2.6], [13, 2.6], [-12, 1.1]];
/** A car on the road, by its lane (1 is the riders' own side). */
export interface RoadCar {
  s: number;
  dir: 1 | -1;
  speed: number;
}

export function newPack(level: LevelId, gear: number, designs: number, names: number, count = PACK, random: () => number = Math.random): PackRider[] {
  const from = spanOf(level)[0];
  const to = spanOf(level)[1];
  const first = Math.floor(random() * designs);
  const name = Math.floor(random() * names);
  const style = Math.floor(random() * STYLES.length);
  return SPOTS.slice(0, count).map(([ahead, d], i) => {
    /* One a little under the player's gear score, the next a little over, and the bike is as good as that says. */
    const gap = (i % 2 ? 1 : -1) * (0.3 + random() * 0.7) * CLOSE;
    const skill = 1 + gap;
    const theirs = i % 2 ? Math.max(gear + 1, Math.round(gear * skill)) : Math.max(0, Math.min(gear - 1, Math.round(gear * skill)));
    const how = STYLES[(style + i) % STYLES.length];
    return {
      design: (first + i) % designs,
      who: (name + i * 7) % names,
      gear: theirs,
      under: theirs < gear,
      s: Math.max(4, from + ahead),
      d,
      vd: 0,
      speed: 0,
      lean: 0,
      bars: 0,
      top: skill,
      pull: skill,
      nerve: skill,
      line: how.line + random() * 0.3,
      phase: random() * 60,
      wide: Array.from({ length: Math.round(((to - from) / 900) * how.wide) }, () => from + 60 + random() * (to - from)),
      react: how.react + random() * 0.3,
      craft: how.craft,
      peg: 0,
      nose: 0,
      pops: Array.from({ length: Math.ceil(((to - from) / 220) * how.pops) }, () => from + 40 + random() * (to - from)),
      over: false,
      finish: null,
    };
  });
}

/** `time` is seconds since the start. `me` is the player, on the same road. */
export function stepPack(pack: PackRider[], m: Mountain, spec: RideSpec, level: LevelId, me: { s: number; d: number; speed: number }, time: number, dt: number, cars: RoadCar[] = []): void {
  if (dt <= 0) return;
  const to = spanOf(level)[1];
  const ease = (rate: number) => Math.min(1, dt * rate);
  for (const r of pack) {
    if (time < r.react) continue;
    /* Enough give to keep company, too little to hand a place over. */
    const band = r.finish === null ? Math.min(r.under ? 1 : 1.02, Math.max(0.98, 1 + (me.s - r.s) * 0.0006)) : 0.5;
    const near = (k: number) => (r.finish === null ? Math.min(1 + CLOSE, Math.max(1 - CLOSE, k * band)) : band);
    const top = Math.max(7, Math.min(38, spec.topSpeedMps) * near(r.top));
    let limit = top;
    /* Nothing coming for as long as it takes to be back in lane, with room to spare, and nobody level on that side. */
    const clear = !cars.some((c) => c.dir < 0 && c.s > r.s - 9 && c.s - r.s < 25 + (r.speed + c.speed) * 3.5);
    const slow = cars.find((c) => c.dir > 0 && c.s > r.s && c.s - r.s < 8 + r.speed * 2 && c.speed < top);
    const brakes = 6 + 2.5 * r.craft;
    const sight = 12 + r.speed * r.speed * 0.09;
    for (let u = 0; u <= sight; u += 5) {
      const bend = Math.abs(m.bendAt(Math.min(m.length - 2, r.s + u)));
      const corner = Math.sqrt((SIDE_GRIP * (0.5 + 0.12 * r.craft)) / Math.max(1e-3, bend)) * near(r.nerve) * (r.over ? 1.05 : 1);
      limit = Math.min(limit, Math.sqrt(corner ** 2 + 2 * brakes * Math.max(0, u - 3)));
    }
    /* A car in the lane ahead: sit behind it until there is a way past. */
    if (slow && r.d > -0.2) limit = Math.min(limit, Math.max(0, slow.speed + (slow.s - r.s - 9) * 0.6));
    const was0 = r.speed;
    r.speed += r.speed < limit ? Math.min(limit - r.speed, spec.accelMps2 * r.pull * (1 - Math.min(1, r.speed / (top * 1.03)) ** 4) * dt) : -Math.min((brakes + 1) * dt, r.speed - limit);
    /* Its own line in the lane, inside a little on the bends, out past the paint when it gets one wrong. */
    const bend = m.bendAt(r.s + r.speed * 0.4);
    let want = r.line + Math.max(-0.7, Math.min(0.7, bend * 18)) + Math.sin(time * 0.5 + r.phase) * 0.25;
    if (r.wide.some((w) => r.s > w && r.s < w + 26)) want = bend < 0 ? 4.1 : 0.1;
    /* Crossing the yellow: to straighten a left-hander or to pass a car, and only with the road clear. */
    const cut = bend < -0.012 && r.craft > 0.3;
    r.over = clear && r.finish === null && r.speed > 5 && (cut || !!slow || (r.over && cars.some((c) => c.dir > 0 && Math.abs(c.s - r.s) < 7)));
    if (r.over) want = slow || !cut ? -1.5 : -0.4 - r.craft;
    for (const q of [me, ...pack]) {
      if (q === r || Math.abs(q.s - r.s) > 5 || Math.abs(q.d - r.d) > 0.9) continue;
      want += q.d > r.d || (q.d === r.d && q === me) ? -1 : 1;
      if (q.s > r.s && q.speed < r.speed) r.speed = Math.max(q.speed, r.speed - 5 * dt);
    }
    want = Math.min(4.2, Math.max(r.over ? -2.2 : 0.5, want));
    const was = r.vd;
    const reach = Math.min(r.d < 0.4 || r.over ? 3 : 1.8, r.speed * 0.3);
    r.vd += (Math.max(-reach, Math.min(reach, (want - r.d) * 1.2)) - r.vd) * ease(3);
    r.d += r.vd * dt;
    r.s = Math.min(m.length - 3, r.s + (r.speed * dt) / Math.max(0.5, 1 - r.d * m.bendAt(r.s)));
    const across = r.speed ** 2 * m.bendAt(r.s + r.speed * 0.15) + ((r.vd - was) / dt) * 0.6;
    const down = r.craft > 0.4 && r.speed > 7 && Math.abs(across) > 5.5 && r.finish === null;
    r.peg += ((down ? 1 : 0) - r.peg) * ease(down ? 4 : 8);
    r.lean += (Math.max(-0.92, Math.min(0.92, Math.atan(across / 9.8) + Math.sign(across) * 0.2 * r.peg)) - r.lean) * ease(6);
    r.bars += (Math.max(-0.5, Math.min(0.5, Math.atan(1.27 * m.bendAt(r.s)) * 1.6)) - r.bars) * ease(8);
    /* A wheelie where the road runs straight, a stoppie when the brakes go on hard, and one more over the line. */
    const straight = Math.abs(m.bendAt(r.s)) < 0.012 && Math.abs(m.bendAt(r.s + r.speed)) < 0.012;
    const pop = straight && r.speed > 4 && !slow && (r.finish !== null ? r.s < to + 40 : r.pops.some((w) => r.s > w && r.s < w + 16 + r.speed * 1.8));
    const stop = !pop && straight && r.speed > 5 && (r.speed - was0) / dt < -5 && Math.sin(r.phase + Math.floor(r.s / 90) * 2.4) > 0;
    r.nose += ((pop ? 0.4 + Math.sin(time * 3 + r.phase) * 0.06 : stop ? -0.24 : 0) - r.nose) * ease(pop ? 3.2 : 6);
    if (r.finish === null && r.s >= to) r.finish = time;
  }
}
