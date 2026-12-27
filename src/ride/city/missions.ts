import { BAG, SCRAP_COINS } from "../../config/junkyard";
import { DECKS } from "./skyway";
import {
  JUNKYARD,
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
    if (surfaceAtPoint(x, z, hint) !== "road" || collidesAt(x, z, 0.8, hint ?? 0.6)) return;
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
    for (let s = u.a + (u.rampA ? u.ramp : 0) + 10, n = 0; s < u.b - (u.rampB ? u.ramp : 0) - 10; s += COIN_GAP, n++) {
      if (n % 9 > 5) continue;
      const side = Math.floor(n / 9) % 2 ? LANE : -LANE;
      if (u.axis === "x") add(s, u.at + side, -u.depth);
      else add(u.at + side, s, -u.depth);
    }
  }
  /* Along the skyway, six in a row and then a gap, first on one side and then the other. */
  for (const d of DECKS)
    d.pts.forEach((p, i) => {
      if (i % 12 < 6 && p.y > 1.5) {
        const q = d.pts[Math.min(i + 1, d.pts.length - 1)];
        const b = q === p ? d.pts[i - 1] : p;
        const side = ((Math.floor(i / 12) % 2 ? 1 : -1) * d.halfW) / 2;
        const l = Math.hypot(q.x - b.x, q.z - b.z);
        add(p.x - ((q.z - b.z) / l) * side, p.z + ((q.x - b.x) / l) * side, p.y + 0.6);
      }
    });
  return out;
})();

/** Parts lying around the map: by the curb, and on the tunnel sidewalks' side of the road. */
export const SCRAP: Spot[] = (() => {
  const out: Spot[] = [];
  const add = (x: number, z: number, hint?: number) => {
    if (surfaceAtPoint(x, z, hint) !== "road" || collidesAt(x, z, 0.9, hint ?? 0.6)) return;
    if (out.some((s) => Math.hypot(s.x - x, s.z - z) < 70)) return;
    out.push({ x, y: heightAtPoint(x, z, hint), z });
  };
  for (const u of UNDERPASSES) {
    const mid = (u.a + u.b) / 2;
    if (u.b - u.a > 150) for (const s of [mid - 60, mid + 85]) if (u.axis === "x") add(s, u.at + 6, -u.depth);
      else add(u.at + 6, s, -u.depth);
  }
  /* Worth the climb: parts up on the skyway. */
  for (const [x, z, y] of [[-128, 160, 14], [104, -64, 14], [448, 224, 9], [-448, -256, 9], [0, -320, 13]]) add(x + 2, z, y + 0.6);
  OPEN_STREET_EDGES.forEach((e, i) => {
    if (mix(i + 0.27) > 0.5) return;
    const t = 0.25 + mix(i + 0.61) * 0.5;
    const flat = Math.abs(e.x2 - e.x1) > Math.abs(e.z2 - e.z1);
    add(e.x1 + (e.x2 - e.x1) * t + (flat ? 0 : 6.4), e.z1 + (e.z2 - e.z1) * t + (flat ? 6.4 : 0));
  });
  return out;
})();
const SCRAP_REACH = 2.6;
const SCRAP_BACK_S = 240;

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

export type ObjectiveKind = "dist" | "wheelie" | "coins" | "jobs" | "air" | "stoppie" | "tunnels" | "slide" | "scrap";
export interface Objective {
  id: string;
  kind: ObjectiveKind;
  goal: number;
  reward: number;
}
const BASE: [ObjectiveKind, number, number][] = [
  ["dist", 500, 10],
  ["coins", 15, 10],
  ["wheelie", 60, 15],
  ["jobs", 1, 20],
  ["tunnels", 2, 20],
  ["air", 0.6, 20],
  ["stoppie", 20, 20],
  ["slide", 1, 20],
  ["dist", 3000, 30],
  ["jobs", 3, 50],
  ["wheelie", 150, 40],
  ["tunnels", 4, 40],
  ["scrap", 3, 40],
];
const SHOWN = 3;

/** Every finished round makes the goals half as big again, up to double. Tunnels stop at all four. */
export function objectivesFor(round: number): Objective[] {
  const k = Math.min(2, 1 + round * 0.5);
  const rows = BASE.map(([kind, goal, reward], i) => {
    const raised = kind === "tunnels" ? goal : goal * k;
    return {
      id: `${round}-${i}`,
      kind,
      goal: kind === "jobs" || kind === "coins" || kind === "dist" || kind === "scrap" ? Math.round(raised) : Math.round(raised * 10) / 10,
      reward: Math.round(reward * k),
    };
  });
  /* Shown second. It sits last in the table so goals ticked off in older saves keep their ids. */
  rows.splice(1, 0, rows.pop()!);
  return rows;
}

export interface MissionSave {
  round: number;
  done: string[];
  /** Parts on board. */
  bag?: number;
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
  | { kind: "late" }
  | { kind: "scrap"; bag: number }
  | { kind: "full" }
  | { kind: "junked"; parts: number; pay: number };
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
  const stat: Record<ObjectiveKind, number> = { dist: 0, wheelie: 0, coins: 0, jobs: 0, air: 0, stoppie: 0, tunnels: 0, slide: 0, scrap: 0 };
  let bag = Math.max(0, Math.min(BAG, Math.floor(o.save?.bag ?? 0)));
  let fullSaid = false;
  const scrapBack = new Float32Array(SCRAP.length);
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
    scrapUp: (i: number) => scrapBack[i] <= clock,
    bag: () => bag,
    /** Where to go for parts: the closest one, or the junkyard once the bag is full. */
    scrapTarget: (at: Spot): { junkyard: boolean; x: number; z: number } => {
      if (bag >= BAG) return { junkyard: true, x: JUNKYARD.drop.x, z: JUNKYARD.drop.z };
      let best = -1;
      let near = Infinity;
      SCRAP.forEach((s, i) => {
        const d = Math.hypot(s.x - at.x, s.z - at.z) + Math.abs(s.y - at.y) * 12;
        if (scrapBack[i] <= clock && d < near) [best, near] = [i, d];
      });
      return best < 0 ? { junkyard: true, x: JUNKYARD.drop.x, z: JUNKYARD.drop.z } : { junkyard: false, x: SCRAP[best].x, z: SCRAP[best].z };
    },
    job: () => job,
    target: (): Stop | null => (job ? (job.phase === "offer" ? job.from : job.to) : null),
    objectives: () => active().map((x) => ({ ...x, value: Math.min(x.goal, stat[x.kind]) })),
    save: (): MissionSave => ({ round, done: [...done], bag }),
    step(f: RiderFrame): MissionEvent[] {
      const out: MissionEvent[] = [];
      clock += f.dt;
      stat.dist += f.speed * f.dt;
      for (const k of ["wheelie", "stoppie", "slide", "air"] as const) {
        /* Wheelies and stoppies are measured in feet, the rest in seconds. */
        held[k] = f[k] ? held[k] + (k === "wheelie" || k === "stoppie" ? f.speed * f.dt * 3.28084 : f.dt) : 0;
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

      const grab = Math.max(SCRAP_REACH, f.speed * f.dt);
      let atFull = false;
      for (let i = 0; i < SCRAP.length; i++) {
        const c = SCRAP[i];
        if (Math.hypot(c.x - f.x, c.z - f.z) > grab || scrapBack[i] > clock || Math.abs(c.y - f.y) > 2.5) continue;
        if (bag >= BAG) {
          atFull = true;
          if (!fullSaid) out.push({ kind: "full" });
          continue;
        }
        scrapBack[i] = clock + SCRAP_BACK_S;
        bag++;
        out.push({ kind: "scrap", bag });
      }
      fullSaid = atFull;
      if (bag > 0 && Math.abs(f.y) < 2 && Math.hypot(JUNKYARD.drop.x - f.x, JUNKYARD.drop.z - f.z) < JUNKYARD.drop.r) {
        stat.scrap += bag;
        out.push({ kind: "junked", parts: bag, pay: bag * SCRAP_COINS });
        bag = 0;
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
