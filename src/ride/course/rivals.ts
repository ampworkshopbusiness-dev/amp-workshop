import { START_SECS, STARTS, kickOf, rollStart, type Start } from "../burnout";
import type { RideSpec, Tip, VerticalState } from "../rideModel";
import { createVerticalState, stepTip, stepVertical } from "../rideModel";
import { DIRT, EXTRAS, SOLIDS, SPLIT } from "./layout";
import { BOOST, type Spot } from "./extras";
import type { Track } from "./track";

/**
 * The computer racers. No three.js here, so scripts/ride/check_course.ts can race them.
 * They ride the same ramps with the same vertical physics as the player. How quick a race is comes
 * from the player's own build, so any build gets one; how each racer rides it comes from RIDERS.
 */
export interface Rival {
  /** Which of RIDERS this is. */
  who: number;
  /** The boss of the day: quicker, and it makes no mistakes. */
  boss?: boolean;
  /** Metres since the line. Starts below zero on the grid. */
  s: number;
  /** Metres right of the centre line, and how fast that is changing. */
  d: number;
  vd: number;
  speed: number;
  vert: VerticalState;
  tip: Tip;
  /** Right is positive, for the lean and the bars. */
  lean: number;
  leanRate: number;
  bars: number;
  /** The tail stepping out, radians. */
  twist: number;
  /** Nose down under the brakes, up on the throttle. */
  dive: number;
  /** How far the suspension is squashed, metres. */
  sag: number;
  sagRate: number;
  /** Front wheel in the air. */
  nose: number;
  /** Shaking the bars after a scare, 0 to 1. */
  shake: number;
  /** How hard a peg is on the road, 0..1. */
  peg: number;
  /** Seconds left on the ground after a crash, and which side it is lying on. */
  down: number;
  fall: number;
  /** Seconds of push left from a boost pad. */
  boost: number;
  /** What the burnout on the line was worth. */
  start: Start;
  /** Late off the line by this much. */
  react: number;
  /** Keeps two racers from ever moving in step. */
  phase: number;
  /** Where in the race this racer will slip up or show off. */
  crashAt: number[];
  wideAt: number[];
  wheelieAt: number[];
  /** How far the race is, and its time once there. */
  goal: number;
  finish: number | null;
}

interface Rider {
  /** Top speed, pull, corner speed and brakes against the player's bike. Never more than `CLOSE` apart. */
  top: number;
  torque: number;
  nerve: number;
  late: number;
  /** The rest is riding style. How much the tail hangs out, 1 is normal. */
  slide: number;
  /** Goes hard early (1) or saves it for the end (-1). */
  surge: number;
  /** Slowest it gets away from the line, seconds. */
  react: number;
  /** Goes out of its way for boost pads. */
  pads?: boolean;
  /** Side of the track they like, and how far they drift about on it. */
  line: number;
  wander: number;
  /** Chance per lap of a crash, and of each missed corner. */
  crash: number;
  wide: number;
  /** Wheelies per lap. */
  show: number;
  /** How often a burnout on the line comes out perfect. */
  burn: number;
  /** Moves over in front of whoever is right behind. */
  blocks?: boolean;
}

/**
 * Six riders in the order of `npcBuilds`. Their bikes are all but level with the player's, so what
 * tells them apart is how they ride. Four are drawn for each race.
 */
export const RIDERS: Rider[] = [
  /* The blocker: guards the inside and never gives up a place for free. */
  { top: 0.99, torque: 1.01, nerve: 0.99, late: 1.0, slide: 1, surge: 0, react: 0.3, line: 0.6, wander: 0.2, crash: 0.15, wide: 0.15, show: 1, burn: 0.35, blocks: true },
  /* The late braker: last on the brakes, and sometimes too late. */
  { top: 1.0, torque: 1.0, nerve: 1.0, late: 1.03, slide: 1.4, surge: 0, react: 0.35, pads: true, line: -1.2, wander: 0.4, crash: 0.25, wide: 0.5, show: 1.4, burn: 0.2 },
  /* The smooth one: gives little away early, comes on strong at the end, hardly ever falls. */
  { top: 0.98, torque: 0.98, nerve: 1.02, late: 0.98, slide: 0.6, surge: -1, react: 0.45, line: 1.5, wander: 0.1, crash: 0.05, wide: 0.08, show: 0.5, burn: 0.6 },
  /* The corner rider: slow on the straights, quick through the bends. */
  { top: 0.97, torque: 1.02, nerve: 1.03, late: 1.01, slide: 1, surge: 0, react: 0.3, pads: true, line: -2.1, wander: 0.3, crash: 0.15, wide: 0.2, show: 1.2, burn: 0.4 },
  /* The drag racer: first off the line and gone on the straights, careful everywhere else. */
  { top: 1.03, torque: 1.03, nerve: 0.97, late: 0.97, slide: 0.9, surge: 1, react: 0.12, line: 0.2, wander: 0.3, crash: 0.25, wide: 0.25, show: 3, burn: 0.8 },
  /* All or nothing. */
  { top: 1.02, torque: 1.02, nerve: 1.01, late: 1.02, slide: 1.5, surge: 1, react: 0.2, pads: true, line: 2.2, wander: 0.8, crash: 0.7, wide: 0.6, show: 2.4, burn: 0.3 },
];
export const RIVALS = 4;
/** The most any racer's bike differs from the player's, the boss included (owner's rule). */
export const CLOSE = 0.03;
const near = (k: number): number => Math.min(1 + CLOSE, Math.max(1 - CLOSE, k));
/** A rider's bike against the player's. The boss has a little more of everything. */
export function statsOf(who: number, boss = false): { top: number; torque: number; nerve: number; late: number } {
  const { top, torque, nerve, late } = RIDERS[who];
  const k = boss ? 0.02 : 0;
  return { top: near(top + k), torque: near(torque + k), nerve: near(nerve + k), late: near(late + k) };
}
export const SLOTS = [0, 2.4, -2.4, 4.7, -4.7];
/** The gear score of a rider's bike, from how it compares with the player's. */
export function gearOf(who: number, mine: number, boss = false): number {
  const { top, torque, nerve, late } = statsOf(who, boss);
  return Math.round(mine * (top * 0.5 + torque * 0.3 + nerve * 0.1 + late * 0.1));
}
/** Which rider the boss is. The same all day, so a rematch is against the same bike. */
export const bossRider = (day: number): number => ((day % RIDERS.length) + RIDERS.length) % RIDERS.length;
/** Places on the grid, all level with the rider. Drawn at random each race. */
const GRID: [number, number][] = [[-3, 2.4], [-3, -2.4], [-3, 4.7], [-3, -4.7]];

const drums = SOLIDS.filter((o) => o.kind === "drum").map((o) => DIRT.locate(o.x, o.z));

const shuffled = <V,>(list: V[], random: () => number): V[] => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

/** A fresh field: four of the six riders, each with their own mistakes waiting for them. The boss races alone. */
export function createRivals(random: () => number = Math.random, laps = 1, track: Track = DIRT, boss = false, friends = 0, day = 0): Rival[] {
  const { LAP, heightOn } = track;
  const mod = (s: number) => ((s % LAP) + LAP) % LAP;
  /* The boss lines up right beside you. */
  /* Friends take the first places on the grid, and computer riders the ones left over. */
  const grid = boss ? GRID : friends ? GRID.slice(friends) : shuffled(GRID, random);
  const each = <V,>(make: (lap: number) => V[]) => Array.from({ length: laps }, (_, k) => make(k)).flat();
  const order = boss ? [bossRider(day)] : shuffled(RIDERS.map((_, i) => i), random).slice(0, RIVALS - friends);
  return order.map((who, i) => {
    const me = RIDERS[who];
    const chief = boss && i === 0;
    return {
      who,
      boss: chief,
      down: 0,
      fall: 1,
      crashAt: each((k) => (!chief && random() < me.crash ? [k * LAP + 90 + random() * (LAP - 260)] : [])),
      wideAt: each((k) => [0.1 + random() * 0.35, 0.5 + random() * 0.4].filter(() => !chief && random() < me.wide).map((q) => LAP * (k + q))),
      wheelieAt: each((k) => Array.from({ length: Math.floor(me.show + random()) }, () => LAP * (k + random()))).sort((a, b) => a - b),
      goal: LAP * laps,
      s: grid[i][0],
      d: grid[i][1],
      vd: 0,
      speed: 0,
      vert: createVerticalState(heightOn(mod(grid[i][0]), grid[i][1])),
      tip: { angle: 0, rate: 0 },
      lean: 0,
      leanRate: 0,
      bars: 0,
      twist: 0,
      dive: 0,
      sag: 0,
      sagRate: 0,
      nose: 0,
      shake: 0,
      peg: 0,
      boost: 0,
      /* The boss never cooks a tire. */
      start: chief ? (random() < 0.7 ? "perfect" : "good") : rollStart(me.burn, random),
      react: 0.05 + random() * me.react,
      phase: random() * 50,
      finish: null,
    };
  });
}

/** Seconds from hitting the ground to riding again. The last part is getting back up. */
const DOWN_S = 3;
const UP_S = 1.1;
/** Knock a racer over: a hard hit, or a mistake of its own. */
function knockDown(r: Rival): void {
  if (r.down > 0 || r.finish !== null) return;
  r.down = DOWN_S;
  /* The bike falls the way it was leaning and slides off the other way. */
  r.fall = Math.sign(r.lean || r.d || 1);
  r.vd = -r.fall * Math.min(2.4, 0.5 + r.speed * 0.1);
  r.nose = 0;
}

/** What a replay notes about each racer, in this order. */
export const NOTED = ["s", "d", "vd", "speed", "lean", "bars", "twist", "dive", "sag", "nose"] as const;
export const noteRival = (r: Rival): number[] => [...NOTED.map((k) => r[k]), r.vert.y, r.tip.angle];
export function readRival(r: Rival, from: number[], i: number): void {
  const n = NOTED.length + 2;
  NOTED.forEach((k, j) => (r[k] = from[i * n + j]));
  r.vert.y = from[i * n + n - 2];
  r.tip.angle = from[i * n + n - 1];
}

export interface PlayerSpot {
  s: number;
  d: number;
  speed: number;
}

/** One step for the whole field. `time` is the race clock. */
export function stepRivals(field: Rival[], spec: RideSpec, player: PlayerSpot, time: number, dt: number, track: Track = DIRT, pads: Spot[] = []): void {
  if (dt <= 0) return;
  const { LAP, SEGMENTS, HALF_WIDTH, heightOn } = track;
  const mod = (s: number) => ((s % LAP) + LAP) % LAP;
  const segAt = (s: number) => SEGMENTS.find((g) => s >= g.s0 && s <= g.s0 + g.len) ?? SEGMENTS[0];
  const ease = (rate: number) => Math.min(1, dt * rate);
  /* On asphalt the tires set the corner speed and the brakes are stronger, so they look further ahead. */
  const grip = track.side ? track.side * (spec.tread?.dry.turn ?? 1) : 0;
  field.forEach((r, i) => {
    const me = RIDERS[r.who];
    const bike = statsOf(r.who, r.boss);
    /* Hard on the brakes, but never past what a tire can do. */
    const brakes = Math.min(grip ? 9.5 : 7, (grip ? 7.4 : 5.8) * bike.late);
    /* On asphalt the good corner riders drag a peg, which lets the bike turn a little tighter. */
    const pegs = grip > 0 && me.nerve >= 0.98;
    const sight = grip ? Math.max(24, (player.speed + 20) * 3) : 24;
    const was = { speed: r.speed, vd: r.vd };
    /* The suspension is a spring: landings and bumps squash it, and it settles again. */
    r.sagRate += (-r.sag * 170 - r.sagRate * 15) * dt;
    r.sag = Math.max(-0.03, Math.min(0.1, r.sag + r.sagRate * dt));
    r.shake = Math.max(0, r.shake - dt * 1.1);
    r.boost = Math.max(0, r.boost - dt);
    if (r.crashAt.length && r.s > r.crashAt[0] && r.vert.grounded && r.speed > 6) {
      r.crashAt.shift();
      knockDown(r);
    }
    if (r.down > 0) {
      /* On its side and sliding round, then hauled up again, and away with a wobble. */
      r.down = Math.max(0, r.down - dt);
      const up = r.down < UP_S;
      r.speed = Math.max(0, r.speed - 8 * dt);
      r.s += r.speed * dt;
      r.d = Math.min(HALF_WIDTH - 0.6, Math.max(0.6 - HALF_WIDTH, r.d + r.vd * dt * Math.min(1, r.speed / 5)));
      r.vert = stepVertical(r.vert, heightOn(mod(r.s), r.d), dt, r.speed, 0).state;
      r.lean += ((up ? Math.sin(r.down * 9) * 0.1 * r.down : 1.34 * r.fall) - r.lean) * ease(up ? 3.4 : 8);
      r.leanRate = 0;
      r.twist += up ? -r.twist * ease(3.6) : r.fall * 0.35 * r.speed * dt;
      r.bars += ((up ? 0 : r.fall * 0.5) - r.bars) * ease(6);
      r.dive -= r.dive * ease(6);
      r.nose -= r.nose * ease(10);
      r.tip = { angle: r.tip.angle * Math.max(0, 1 - dt * 8), rate: 0 };
      if (r.down === 0) r.shake = 0.8;
      return;
    }
    /* Pushes a little when behind and by its own style, but the bike is never more than `CLOSE` off the player's. */
    const gap = player.s - r.s;
    const push = Math.min(0.02, Math.max(-0.02, gap * 0.0006)) + me.surge * 0.015 * (1 - (2 * r.s) / r.goal);
    const pushed = r.boost > 0 ? BOOST.top : 1;
    const top = Math.max(6, spec.topSpeedMps * (r.finish === null ? near(bike.top + push) : 0.6) * pushed);
    /* A missed braking point: in too hot, out to the edge and onto the rough, then gathering it up. */
    const slip = r.wideAt.find((w) => r.s > w && r.s < w + 34);
    const late = slip !== undefined && r.s < slip + 14;
    let limit = top;
    for (let u = 0; u < sight; u += grip ? 4 : 2) {
      const g = segAt(mod(r.s + u));
      if (!g.r) continue;
      /* Wide in, over the inside, wide out: that line is a bigger circle than the middle of the track. */
      const radius = Math.max(5, Math.abs(g.r) + HALF_WIDTH * (grip ? 0.3 : 0.1));
      const corner = (grip ? Math.sqrt(grip * 0.74 * radius) : radius * 1.12) * near(bike.nerve + (pegs ? 0.02 : 0)) * (late ? 1.16 : 1);
      limit = Math.min(limit, Math.sqrt(corner ** 2 + 2 * brakes * Math.max(0, u - 2)));
    }
    if (slip !== undefined && !late) limit *= 0.8;
    if (time < r.react) limit = 0;
    else if (time - dt < r.react) r.speed = Math.max(r.speed, kickOf(r.start, spec.topSpeedMps));
    const launch = time < START_SECS ? STARTS[r.start].pull : 1;
    const ratio = Math.min(1, r.speed / Math.max(6, top * 1.03));
    if (r.vert.grounded) {
      r.speed += r.speed < limit ? spec.accelMps2 * launch * near(bike.torque + push) * (pushed > 1 ? BOOST.pull : 1) * (1 - ratio ** 4) * dt : -Math.min(Math.max(grip ? 8 : 6, brakes * 1.1) * dt, r.speed - limit);
    }

    /* Where to be: inside for the next corner, else the favorite line, never quite the same twice. */
    const next = segAt(mod(r.s + 9 + r.speed * 0.5));
    let want = (next.r ? Math.sign(next.r) * (2.4 + me.line * 0.25) : me.line) + Math.sin(time * 0.6 + r.phase) * me.wander;
    const here = segAt(mod(r.s));
    const out = HALF_WIDTH - 1.7;
    const soon = segAt(mod(r.s + 14 + r.speed * 1.5));
    /* Past the middle of a corner, let it run out; before one, set up on the far side. */
    if (here.r && mod(r.s) > here.s0 + here.len * 0.62 && !(next.r && next !== here)) want = -Math.sign(here.r) * out;
    else if (!here.r && !next.r && soon.r) want = -Math.sign(soon.r) * out;
    let edge = HALF_WIDTH - 1;
    if (slip !== undefined) {
      const turn = next.r || segAt(mod(r.s)).r;
      if (turn) want = -Math.sign(turn) * (HALF_WIDTH + (grip ? 1.6 : -1));
      if (grip) edge = HALF_WIDTH + 1.8;
    }
    const pad = pads.find((p) => p.s - mod(r.s) > -1 && p.s - mod(r.s) < 26 && me.pads);
    if (pad && slip === undefined) want = pad.d;
    for (const p of pads) if (Math.abs(mod(r.s) - p.s) < 1.8 && Math.abs(r.d - p.d) < 1.3 && r.vert.grounded) r.boost = BOOST.secs;
    /* Guarding: across in front of a rider who is right behind on a straight. */
    if (me.blocks && !next.r && gap < -1.8 && gap > -9 && Math.abs(player.d - r.d) < 4) want = player.d;
    for (const o of track === DIRT ? drums : []) {
      const ahead = o.s - mod(r.s);
      if (ahead > -1 && ahead < 15 && Math.abs(want - o.d) < 1.5) want = o.d + (r.d >= o.d ? 1.6 : -1.6);
    }
    const others: PlayerSpot[] = [player, ...field.filter((q) => q !== r)];
    for (const q of others) {
      const ahead = q.s - r.s;
      if (ahead <= 0 || ahead > 8 || Math.abs(q.d - r.d) > 1.3) continue;
      /* Go round on the roomier side; tuck in behind when there is no way past yet. */
      want = q.d + (q.d > 0 ? -1.9 : 1.9);
      if (ahead < 2.4 && Math.abs(q.d - r.d) < 0.9) r.speed = Math.min(r.speed, Math.max(2, q.speed));
    }
    /* Level with someone: hold a bar's width of room. */
    for (const q of others) {
      const side = r.d - q.d;
      if (Math.abs(q.s - r.s) > 1.9 || Math.abs(side) > 1.15) continue;
      const away = side === 0 ? (i % 2 ? 1 : -1) : Math.sign(side);
      want = q.d + away * 1.6;
      r.d += away * (1.15 - Math.abs(side)) * ease(5);
    }
    want = Math.min(edge, Math.max(-edge, want));
    /* Where the track splits a racer takes one side of it and stays there. */
    const at = mod(r.s);
    const split = track === DIRT && at > SPLIT.s0 - 24 && at < SPLIT.s1 + 1;
    const high = r.d < SPLIT.d;
    if (split) want = high ? Math.min(want, SPLIT.d - 1.4) : Math.max(want, SPLIT.d + 1.2);
    for (const m of track === DIRT ? EXTRAS.mud : []) {
      if (at > m.s - 18 && at < m.s + m.len && Math.abs(want - m.d) < m.half + 0.3 && !(split && high)) want = m.d - Math.sign(m.d) * (m.half + 0.5);
      if (at > m.s && at < m.s + m.len && Math.abs(r.d - m.d) < m.half && r.vert.grounded && r.speed > 5) r.speed -= 3 * dt;
    }
    const reach = Math.min(3.4, r.speed * 0.4);
    const vd = r.vert.grounded ? Math.max(-reach, Math.min(reach, (want - r.d) * 1.5)) : r.vd;
    r.vd += (vd - r.vd) * ease(4);
    if (split && at > SPLIT.s0 - 1 && (high ? r.d + r.vd * dt > SPLIT.d - 0.5 : r.d + r.vd * dt < SPLIT.d + 0.5)) {
      r.d = SPLIT.d + (high ? -0.5 : 0.5);
      r.vd = 0;
    }

    const radiusHere = segAt(mod(r.s)).r;
    /* Closer to the inside of a turn, the same speed covers more of the lap. */
    const stretch = radiusHere ? radiusHere / (radiusHere - r.d) : 1;
    const slices = Math.max(1, Math.round(dt * 240));
    const h = dt / slices;
    let last = heightOn(mod(r.s), r.d);
    let landing = 0;
    for (let k = 0; k < slices; k++) {
      r.s += r.speed * stretch * h;
      r.d += r.vd * h;
      const ground = heightOn(mod(r.s), r.d);
      const step = stepVertical(r.vert, ground, h, r.speed, (ground - last) / h);
      r.vert = step.state;
      landing = Math.max(landing, step.landing);
      last = ground;
    }
    if (landing > 0.5) {
      r.sagRate += Math.min(2.2, landing * 0.3);
      if (landing > 4) r.shake = Math.max(r.shake, Math.min(0.7, landing * 0.08));
    }
    if (r.vert.grounded) {
      const slope = Math.atan2(heightOn(mod(r.s + 0.6), r.d) - heightOn(mod(r.s - 0.6), r.d), 1.2);
      const angle = r.tip.angle + (Math.max(-0.6, Math.min(0.6, slope)) - r.tip.angle) * ease(16);
      r.tip = { angle, rate: Math.max(-1.5, Math.min(1.5, (angle - r.tip.angle) / Math.max(dt, 1e-3))) };
    } else {
      r.tip = stepTip(r.tip, 0.5, 0, r.vert.vy, r.speed, dt);
    }

    /* The lean holds up the turn it is really riding: the bend, begun a little early, plus any move across
       the track. It has weight, so it rolls in and out instead of switching. */
    const bend = (s: number) => ((q) => (q ? 1 / (q - Math.sign(q) * Math.min(Math.abs(q) * 0.5, Math.sign(q) * r.d)) : 0))(segAt(mod(s)).r);
    const curve = (bend(r.s) + bend(r.s + r.speed * 0.18) + bend(r.s + r.speed * 0.36)) / 3;
    const across = r.speed ** 2 * curve + ((r.vd - was.vd) / dt) * 0.8;
    const most = grip ? 0.87 : 0.62;
    const down = pegs && r.vert.grounded && r.speed > 7 && Math.abs(across) > 9.8 && slip === undefined && r.finish === null;
    r.peg += ((down ? 1 : 0) - r.peg) * ease(down ? 4 : 8);
    const lean = Math.sign(across) * 0.1 * r.peg + Math.max(-most, Math.min(most, Math.atan(across / 9.8))) * Math.min(1, r.speed / 4);
    r.leanRate += ((lean - r.lean) * 46 - r.leanRate * 12.5) * dt;
    r.lean += r.leanRate * dt;
    /* Bars: into the bend by the wheelbase, a push the other way to tip in, and a shake after a scare. */
    const bars = Math.atan(1.27 * curve) * 1.6 - r.leanRate * 0.055 - r.twist * 0.7 + Math.sin(time * 34 + r.phase) * 0.14 * r.shake;
    r.bars += (Math.max(-0.55, Math.min(0.55, bars)) - r.bars) * ease(14);
    /* The tail steps out when a corner goes wrong, and on dirt whenever it is ridden hard. */
    const loose = (slip !== undefined ? 0.34 : grip ? 0.03 : 0.13) * me.slide;
    if (r.vert.grounded) r.twist += (Math.sign(curve) * Math.min(1, Math.abs(across) / 9) * loose - r.twist) * ease(5);
    const pull = (r.speed - was.speed) / dt;
    r.dive += (Math.max(-0.035, Math.min(0.06, -pull * 0.0075)) - r.dive) * ease(7);
    /* Showing off: the front comes up, hangs there and drops back on its springs. */
    const home = r.finish !== null && r.s < r.goal + 50;
    const showing = (home || r.wheelieAt.some((w) => r.s > w && r.s < w + 14 + r.speed * 1.5)) && !curve && r.vert.grounded && r.speed > 3 && (home || r.speed <= limit);
    /* The late brakers ride the front wheel into some corners. */
    const stoppie = !showing && r.vert.grounded && !curve && me.late >= 1 && pull < -4.5 && r.speed > 5 && Math.sin(r.phase + Math.floor(r.s / 110) * 2.4) > 0.1;
    const nose = showing ? 0.42 + Math.sin(time * 3 + r.phase) * 0.07 : stoppie ? -0.24 : 0;
    /* A whip: the bike thrown sideways over a big jump and brought back straight to land. */
    const air = r.vert.y - heightOn(mod(r.s), r.d);
    if (!r.vert.grounded && air > 0.5 && me.show >= 1) {
      const side = Math.sin(r.phase + Math.floor(r.s / 60)) > 0 ? 1 : -1;
      const flat = r.vert.vy > -1.5 ? side : 0;
      r.twist += (flat * 0.5 - r.twist) * ease(6);
      r.lean += (flat * 0.4 - r.lean) * ease(12);
    }
    if (!showing && was.speed && r.nose > 0.03 && r.nose - r.nose * ease(5) <= 0.03) r.sagRate += 0.7;
    r.nose += (nose - r.nose) * ease(showing ? 3.2 : 6);
    if (r.finish === null && r.s >= r.goal) r.finish = time;
  });
}

/** World pose of a racer. */
export function rivalPose(r: Rival, track: Track = DIRT): { x: number; y: number; z: number; yaw: number; vx: number; vz: number } {
  const p = track.pointAt(r.s, r.d);
  const yaw = p.yaw + Math.atan2(r.vd, Math.max(3, r.speed));
  return { x: p.x, y: r.vert.y, z: p.z, yaw, vx: Math.sin(yaw) * r.speed, vz: -Math.cos(yaw) * r.speed };
}

/** How far round the player is, on the same scale as `Rival.s`. */
export function playerSpot(x: number, z: number, speed: number, gate: number, done: boolean, lap = 0, { LAP, locate }: Track = DIRT): PlayerSpot {
  const at = locate(x, z);
  let s = Number.isFinite(at.d) ? at.s : 0;
  if (gate === 0 && s > LAP * 0.6) s -= LAP;
  if (done) s = LAP + Math.min(s, LAP * 0.4);
  s += lap * LAP;
  return { s, d: Number.isFinite(at.d) ? at.d : 0, speed };
}
