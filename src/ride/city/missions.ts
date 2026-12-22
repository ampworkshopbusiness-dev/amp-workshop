import {
  LANDMARKS,
  OPEN_STREET_EDGES,
  UNDERPASSES,
  collidesAt,
  heightAtPoint,
  surfaceAtPoint,
  underpassAt,
} from "./layout";

/**
 * What there is to do in the city: coins on the road, parts to deliver against the clock,
 * and a rolling list of objectives. No 3D and no page code here, so it can be run in Node.
 */
export interface Spot {
  x: number;
  y: number;
  z: number;
}
export interface Stop extends Spot {
  name: string;
}

const COIN_GAP = 5;
const COIN_REACH = 1.8;
const COIN_BACK_S = 90;
const STOP_REACH = 7;
const LANE = 3.2;

const mix = (n: number) => {
  const v = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Rows of coins in the right-hand lane of some streets, and down every tunnel. */
export const COINS: Spot[] = (() => {
  const out: Spot[] = [];
  const add = (x: number, z: number, hint?: number) => {
    if (surfaceAtPoint(x, z, hint) !== "road" || collidesAt(x, z, 0.8, hint)) return;
    out.push({ x, y: heightAtPoint(x, z, hint), z });
  };
  OPEN_STREET_EDGES.forEach((e, i) => {
    if (mix(i) > 0.42) return;
    const side = mix(i + 0.5) > 0.5 ? 1 : -1;
    const [mx, mz] = [(e.x1 + e.x2) / 2, (e.z1 + e.z2) / 2];
    for (let k = -2; k <= 2; k++) {
      if (Math.abs(e.x2 - e.x1) > Math.abs(e.z2 - e.z1)) add(mx + k * COIN_GAP, mz + side * LANE);
      else add(mx + side * LANE, mz + k * COIN_GAP);
    }
  });
  for (const u of UNDERPASSES) {
    for (let s = u.a + u.ramp + 10, n = 0; s < u.b - u.ramp - 10; s += COIN_GAP, n++) {
      if (n % 9 > 5) continue;
      const side = Math.floor(n / 9) % 2 ? LANE : -LANE;
      if (u.axis === "x") add(s, u.at + side, -u.depth);
      else add(u.at + side, s, -u.depth);
    }
  }
  return out;
})();

/** The road outside each landmark: where a job starts or ends. */
export const STOPS: Stop[] = LANDMARKS.map((l) => {
  let best: Stop | null = null;
  let near = Infinity;
  for (const e of OPEN_STREET_EDGES) {
    const x = (e.x1 + e.x2) / 2;
    const z = (e.z1 + e.z2) / 2;
    const d = Math.hypot(x - l.x, z - l.z);
    if (d < near && surfaceAtPoint(x, z) === "road" && !collidesAt(x, z, 1)) {
      near = d;
      best = { name: l.name, x, y: heightAtPoint(x, z), z };
    }
  }
  return best;
}).filter((s): s is Stop => s !== null);

export type ObjectiveKind = "dist" | "wheelie" | "coins" | "jobs" | "air" | "stoppie" | "tunnels" | "slide";
export interface Objective {
  id: string;
  kind: ObjectiveKind;
  goal: number;
  reward: number;
}
const BASE: [ObjectiveKind, number, number][] = [
  ["dist", 500, 10],
  ["coins", 15, 10],
  ["wheelie", 2, 15],
  ["jobs", 1, 20],
  ["tunnels", 2, 20],
  ["air", 0.6, 20],
  ["stoppie", 1, 20],
  ["slide", 1, 20],
  ["dist", 3000, 30],
  ["jobs", 3, 50],
  ["wheelie", 4, 40],
  ["tunnels", 4, 40],
];
const SHOWN = 3;

/** Every finished round makes the goals half as big again, up to double. Tunnels stop at all four. */
export function objectivesFor(round: number): Objective[] {
  const k = Math.min(2, 1 + round * 0.5);
  return BASE.map(([kind, goal, reward], i) => {
    const raised = kind === "tunnels" ? goal : goal * k;
    return {
      id: `${round}-${i}`,
      kind,
      goal: kind === "jobs" || kind === "coins" || kind === "dist" ? Math.round(raised) : Math.round(raised * 10) / 10,
      reward: Math.round(reward * k),
    };
  });
}

export interface MissionSave {
  round: number;
  done: string[];
}
export interface RiderFrame extends Spot {
  dt: number;
  speed: number;
  /** True while each trick is being held. */
  wheelie: boolean;
  stoppie: boolean;
  slide: boolean;
  air: boolean;
}
export type MissionEvent =
  | { kind: "coin" }
  | { kind: "objective"; objective: Objective }
  | { kind: "picked"; to: string; seconds: number }
  | { kind: "delivered"; to: string; pay: number }
  | { kind: "late" };
export interface Job {
  phase: "offer" | "run";
  from: Stop;
  to: Stop;
  pay: number;
  limit: number;
  left: number;
}

const blocks = (a: Spot, b: Spot) => Math.abs(a.x - b.x) + Math.abs(a.z - b.z);

export function createMissions(o: { topMps: number; save?: MissionSave; random?: () => number }) {
  const random = o.random ?? Math.random;
  let round = o.save?.round ?? 0;
  let list = objectivesFor(round);
  const done = new Set(o.save?.done ?? []);
  const stat: Record<ObjectiveKind, number> = { dist: 0, wheelie: 0, coins: 0, jobs: 0, air: 0, stoppie: 0, tunnels: 0, slide: 0 };
  const held = { wheelie: 0, stoppie: 0, slide: 0, air: 0 };
  const through = new Set<string>();
  const back = new Float32Array(COINS.length);
  let clock = 0;

  const nextJob = (at: Spot): Job => {
    const far = STOPS.filter((s) => blocks(s, at) > 40);
    const from = far.sort((a, b) => blocks(a, at) - blocks(b, at))[Math.floor(random() * 3)];
    const ends = STOPS.filter((s) => blocks(s, from) > 180);
    const to = ends[Math.floor(random() * ends.length)];
    const way = blocks(from, to);
    /* Time to get there at about half of what this bike can do, and a bit to find the way. */
    const limit = Math.round(way / Math.max(5, Math.min(o.topMps, 27) * 0.5) + 20);
    return { phase: "offer", from, to, pay: 8 + Math.round(way / 60), limit, left: limit };
  };
  let job: Job | null = null;
  const active = () => list.filter((x) => !done.has(x.id)).slice(0, SHOWN);

  return {
    /** True when coin `i` is on the road right now. */
    coinUp: (i: number) => back[i] <= clock,
    job: () => job,
    target: (): Stop | null => (job ? (job.phase === "offer" ? job.from : job.to) : null),
    objectives: () => active().map((x) => ({ ...x, value: Math.min(x.goal, stat[x.kind]) })),
    save: (): MissionSave => ({ round, done: [...done] }),
    step(f: RiderFrame): MissionEvent[] {
      const out: MissionEvent[] = [];
      clock += f.dt;
      stat.dist += f.speed * f.dt;
      for (const k of ["wheelie", "stoppie", "slide", "air"] as const) {
        held[k] = f[k] ? held[k] + f.dt : 0;
        stat[k] = Math.max(stat[k], held[k]);
      }
      const tunnel = f.y < -2 ? underpassAt(f.x, f.z) : null;
      if (tunnel) through.add(tunnel.u.id);
      stat.tunnels = through.size;

      const reach = Math.max(COIN_REACH, f.speed * f.dt);
      for (let i = 0; i < COINS.length; i++) {
        const c = COINS[i];
        if (Math.abs(c.x - f.x) > reach || Math.abs(c.z - f.z) > reach || back[i] > clock || Math.abs(c.y - f.y) > 2.5) continue;
        back[i] = clock + COIN_BACK_S;
        stat.coins++;
        out.push({ kind: "coin" });
      }

      job ??= nextJob(f);
      const at = job.phase === "offer" ? job.from : job.to;
      const there = Math.hypot(at.x - f.x, at.z - f.z) < STOP_REACH;
      if (job.phase === "offer") {
        if (there) {
          job.phase = "run";
          out.push({ kind: "picked", to: job.to.name, seconds: job.limit });
        }
      } else {
        job.left -= f.dt;
        if (there) {
          stat.jobs++;
          out.push({ kind: "delivered", to: job.to.name, pay: job.pay });
          job = nextJob(f);
        } else if (job.left <= 0) {
          out.push({ kind: "late" });
          job = nextJob(f);
        }
      }

      for (const x of active()) {
        if (stat[x.kind] < x.goal) continue;
        done.add(x.id);
        out.push({ kind: "objective", objective: x });
        /* The next one of the same kind starts from here. Tunnels count up to all four. */
        if (x.kind !== "tunnels") stat[x.kind] = 0;
      }
      if (list.every((x) => done.has(x.id))) {
        round++;
        done.clear();
        through.clear();
        list = objectivesFor(round);
      }
      return out;
    },
  };
}
export type Missions = ReturnType<typeof createMissions>;
