import type * as THREE from "three";
import { CAR_SPEC, type CarKit, type CarVariant } from "../city/cars";
import type { TrafficNear } from "../city/layout";
import { bend, climbAt, heading, ROAD_END } from "./layout";

type Three = typeof import("three");

const CARS: [CarVariant, number][] = [["suv", 0xe9ebee], ["sedan", 0x24466f], ["pickup", 0x8c1f22], ["sports", 0xd9a62a], ["van", 0x6d7178], ["sedan", 0xc9ced6], ["suv", 0x4b5a48], ["pickup", 0x20262e]];
/** Where cars swing round and head back: short of the line, and short of the cones at the far end. */
export const TURNS = [48, ROAD_END - 170] as const;
/** The middle of each side of this wide road. A half circle that wide goes from one lane to the other. */
const LANE = 4.6;
const SWING = LANE;
const SWING_LONG = Math.PI * SWING;
/** How far off a car comes back in, deep in the haze, and how far behind it is let go. */
const [NEAR_IN, FAR_IN, GONE] = [620, 900, 940];

/**
 * A few locals on the coast road in free ride, going both ways. Places are metres from the line (`s`), and `dir` is 1
 * riding away from it. They keep to their own lane, slow for whoever is ahead, and turn round where the road ends.
 */
export const createCoastTraffic = (T: Three, parent: THREE.Object3D, kit: CarKit, groundAt: (x: number, z: number) => number) => {
  const fleet = kit.fleet(parent, CARS.length, true);
  const cars = CARS.map(([variant, paint], id) => ({
    id, variant, paint: new T.Color(paint), dir: (id % 2 ? 1 : -1) as 1 | -1, s: 120 + id * 115, speed: 16, pace: 0.85 + (id * 0.37) % 0.3,
    /** Metres round the turn, or null on the straight. */
    turn: null as number | null, held: 0, stuck: 0, beam: 0, brake: false, on: true, spin: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0,
  }));
  type Car = (typeof cars)[number];
  let density = 1;
  let shown = true;
  let way: 1 | -1 = 1;
  let was = 0;
  let clock = Number.NaN;
  let others: { s: number; d: number }[] = [];
  let words: number[] | null = null;
  let wordAge = 0;

  const pose = (c: Car) => {
    /* Across the road from the centre line, and how far the nose has come round. */
    const a = c.turn === null ? 0 : Math.min(Math.PI, c.turn / SWING);
    const across = c.dir * (LANE - SWING * (1 - Math.cos(a)));
    const z = -(c.s + c.dir * Math.sin(a) * SWING);
    const x = bend(z) + across;
    Object.assign(c, { x, z, y: groundAt(x, z), yaw: Math.PI / 2 - heading(z) + (c.dir < 0 ? Math.PI : 0) + a, pitch: Math.atan(climbAt(z)) * c.dir * Math.cos(a) });
  };

  const drive = (c: Car, me: { s: number; d: number }, dt: number) => {
    c.beam = Math.max(0, c.beam - dt);
    c.held = Math.max(0, c.held - dt);
    if (c.turn === null && [me, ...others].every((o) => Math.abs(c.s - o.s) > GONE)) {
      const near = [me, ...others][c.id % (others.length + 1)];
      const ahead = NEAR_IN + Math.random() * (FAR_IN - NEAR_IN);
      const s = [near.s + way * ahead, near.s - way * ahead].find((v) => v > TURNS[0] + 60 && v < TURNS[1] - 60);
      if (s !== undefined && ![me, ...others].some((o) => Math.abs(o.s - s) < NEAR_IN - 40) && !cars.some((o) => o !== c && Math.abs(o.s - s) < 45))
        Object.assign(c, { s, dir: Math.random() < 0.62 ? (s > near.s ? -1 : 1) : s > near.s ? 1 : -1, speed: 16, held: 0, pace: 0.85 + Math.random() * 0.3 });
    }
    const left = c.turn === null ? (c.dir > 0 ? TURNS[1] - c.s : c.s - TURNS[0]) : 0;
    let want = c.turn === null ? Math.min(20 * c.pace, 4 + Math.max(0, left) * 0.28) : 4;
    const room = (s: number, len: number) => {
      const gap = (s - c.s) * c.dir;
      if (gap > 0 && gap < 55) want = Math.min(want, Math.max(0, (gap - len) * 0.5));
    };
    for (const o of cars) if (o !== c && o.on && (o.turn !== null || o.dir === c.dir)) room(o.s, 9);
    for (const o of [me, ...others]) {
      if (c.turn !== null) {
        if (Math.hypot(o.s + c.z, o.d - (c.x - bend(c.z))) < 4.5) want = 0;
      } else if (Math.abs(o.d - c.dir * LANE) < 1.9) room(o.s, 11);
      /* Nobody is turned into: it waits until they have moved on. */
      if (c.turn === null && left < 24 && Math.abs(o.s - c.s) < 12 && Math.abs(o.d) < 9) want = 0;
    }
    /* Stuck behind somebody parked in the lane: it gives up and goes back the way it came. */
    c.stuck = c.turn === null && c.held <= 0 && c.speed < 0.3 ? c.stuck + dt : 0;
    const clear = () => cars.every((o) => o === c || !o.on || Math.abs(o.s - c.s) > (o.dir === c.dir && o.turn === null ? 7 : 45)) && [me, ...others].every((o) => Math.abs(o.s - c.s) > 9 || Math.abs(o.d) > 9);
    const back = c.stuck > 5 && clear();
    if (c.held > 0) want = 0;
    const before = c.speed;
    c.speed += Math.max(-9 * dt, Math.min(2.8 * dt, want - c.speed));
    c.brake = c.speed < before - 0.5 * dt;
    const go = c.speed * dt;
    c.spin += go;
    if (c.turn !== null) {
      c.turn += go;
      /* Round: now it is going the other way, in the other lane. */
      if (c.turn >= SWING_LONG) Object.assign(c, { turn: null, dir: -c.dir });
    } else {
      c.s += go * c.dir;
      if (left - go <= 0 || back) c.turn = 0;
    }
  };

  const follow = (c: Car, i: number, dt: number) => {
    const [dir, s10, speed10, held10, turn10] = words!.slice(i * 5, i * 5 + 5);
    c.on = !!dir;
    if (!c.on) return;
    const [speed, turn] = [speed10 / 10, turn10 < 0 ? null : turn10 / 10 + (speed10 / 10) * wordAge];
    const off = s10 / 10 + (turn === null ? speed * dir * wordAge : 0) - c.s;
    const roll = dir !== c.dir || Math.abs(off) > 20 ? off * dir : Math.max(0, speed * dt + (off * dir - speed * dt) * Math.min(1, dt * 4));
    Object.assign(c, { s: c.s + roll * dir, dir, turn, brake: speed < c.speed - 0.1, speed, held: held10 / 10, beam: Math.max(0, c.beam - dt), spin: c.spin + speed * dt });
  };

  cars.forEach(pose);
  return {
    step(x: number, z: number, now: number, sunk: boolean) {
      const dt = Number.isNaN(clock) ? 0 : Math.min(0.1, Math.max(0, now - clock));
      clock = now;
      const me = { s: -z, d: x - bend(z) };
      const moved = me.s - was;
      if (Math.abs(moved) > 0.04 && Math.abs(moved) < 8) way = moved > 0 ? 1 : -1;
      was = me.s;
      /* Gone for a race: dealt again, clear of the rider, when it is over. */
      const open = density > 0;
      if (open && !shown && !words) {
        cars.forEach((c, i) => {
          const s = Math.max(TURNS[0] + 90, Math.min(TURNS[1] - 900, me.s - 200)) + i * 118;
          Object.assign(c, { s: Math.abs(s - me.s) < 90 ? s + (me.s > ROAD_END / 2 ? -950 : 950) : s, turn: null, held: 0, speed: 16, dir: i % 2 ? 1 : -1 });
        });
      }
      shown = open;
      cars.forEach((c, i) => {
        if (words && open) follow(c, i, dt);
        else if ((c.on = i < Math.round(CARS.length * density))) drive(c, me, dt);
        if (c.on) pose(c);
      });
      fleet.begin();
      if (!sunk) for (const c of cars) if (c.on && Math.abs(c.s - me.s) < GONE) fleet.add(c, { brake: c.brake, signal: c.turn !== null ? -1 : 0, blink: (now * 1.5) % 1 < 0.5, beam: c.beam > 0 && (c.beam * 7) % 1 < 0.6 }, Math.hypot(c.x - x, c.z - z) < 150);
      fleet.end();
    },
    near: (x: number, z: number, r: number): TrafficNear[] =>
      cars
        .filter((c) => c.on && Math.hypot(c.x - x, c.z - z) < r + 3)
        .map((c) => {
          const spec = CAR_SPEC[c.variant];
          const yaw = -c.yaw;
          return { id: c.id, kind: "car", variant: c.variant, x: c.x, y: c.y, z: c.z, yaw, speed: c.speed, radius: spec.wid / 2, halfLen: Math.max(0, spec.len / 2 - spec.wid / 2), vx: Math.cos(yaw) * c.speed, vz: Math.sin(yaw) * c.speed };
        }),
    /** A driver who hits a bike, or is hit by one, brings the car to a stop. */
    ram(id: number, roll: number) {
      if (!cars[id]) return false;
      Object.assign(cars[id], { speed: cars[id].speed * roll, held: 6 });
      return true;
    },
    beam: (id: number) => cars[id] && (cars[id].beam = 1),
    crowd: (list: { x: number; z: number }[]) => void (others = list.map((o) => ({ s: -o.z, d: o.x - bend(o.z) }))),
    share: () => cars.flatMap((c) => (c.on ? [c.dir, Math.round(c.s * 10), Math.round(c.speed * 10), Math.ceil(c.held * 10), c.turn === null ? -1 : Math.round(c.turn * 10)] : [0, 0, 0, 0, -1])),
    follow: (list: number[] | null, age: number) => void ([words, wordAge] = [list, age]),
    setDensity: (k: number) => void (density = k),
    bring(_x: number, z: number, n: number): number {
      if (words) return 0;
      const s0 = -z;
      let came = 0;
      for (const c of cars.filter((q) => q.on && q.turn === null).sort((a, b) => Math.abs(b.s - s0) - Math.abs(a.s - s0))) {
        if (came >= n || Math.abs(c.s - s0) < 170) break;
        for (let far = 45; far < 170; far += 20) {
          const s = s0 + way * far * (came % 3 === 2 ? -1 : 1);
          if (s < TURNS[0] + 60 || s > TURNS[1] - 60 || cars.some((o) => o !== c && o.on && Math.abs(o.s - s) < 16)) continue;
          Object.assign(c, { s, dir: came % 2 ? way : -way, speed: 16, held: 0, stuck: 0 });
          pose(c);
          came++;
          break;
        }
      }
      return came;
    },
    cars,
  };
};
