import type { Track } from "./track";

/**
 * What there is to ride for besides the line: coins, boost pads, corner targets and mud. Placed by each
 * track's layout. No three.js here, so the checks can use it in Node.
 */

/** What a boost pad does, for the player and the computer racers alike. */
export const BOOST = { secs: 1.8, top: 1.2, pull: 1.6 };

export interface Spot {
  s: number;
  d: number;
}
export interface CoinSpot extends Spot {
  /** Metres above the ground, for a coin over a jump. */
  up: number;
}
export interface Mud extends Spot {
  len: number;
  half: number;
}
export interface ExtrasSpec {
  pads: Spot[];
  coins: CoinSpot[];
  /** The inside of each corner. Clip it to keep a streak going. */
  apexes: Spot[];
  mud: Mud[];
}

/** A row of coins along the lap. `arc` lifts the middle of it, over a jump. */
export const coinRow = (s: number, d: number, n = 5, gap = 3, arc = 0): CoinSpot[] =>
  Array.from({ length: n }, (_, i) => ({ s: s + i * gap, d, up: arc * Math.sin((Math.PI * (i + 0.5)) / n) }));

export type ExtraEvent = { kind: "coin" } | { kind: "pad" } | { kind: "apex"; run: number };

const PAD = { long: 1.9, half: 1.25 };
const APEX_ROOM = 1.7;

export function createExtras(track: Track, set: ExtrasSpec) {
  const { LAP, heightOn } = track;
  let coinUp = set.coins.map(() => true);
  let run = 0;
  let left = 0;
  let was = Number.NaN;
  const hitAt = set.apexes.map(() => 0);
  const inMud = (s: number, d: number) => set.mud.some((m) => s > m.s && s < m.s + m.len && Math.abs(d - m.d) < m.half);
  return {
    set,
    coinUp: (i: number) => coinUp[i],
    /** 1 just after a corner target was clipped, fading to 0. */
    lit: (i: number) => hitAt[i],
    boosting: () => left > 0,
    inMud,
    /** Fresh coins, for a new race or a new lap. */
    refill() {
      coinUp = set.coins.map(() => true);
    },
    reset() {
      this.refill();
      run = 0;
      left = 0;
      was = Number.NaN;
    },
    /** `y` is the bike's height. Everything between the last spot and this one counts, however fast it goes by. */
    step(s: number, d: number, y: number, grounded: boolean, dt: number): ExtraEvent[] {
      const out: ExtraEvent[] = [];
      left = Math.max(0, left - dt);
      for (let i = 0; i < hitAt.length; i++) hitAt[i] = Math.max(0, hitAt[i] - dt * 0.8);
      const moved = ((s - was + LAP * 1.5) % LAP) - LAP / 2;
      const from = was;
      was = s;
      if (!Number.isFinite(moved) || Math.abs(moved) > 12 || !Number.isFinite(d)) return out;
      const passed = (at: number, room: number) => {
        const past = ((at - from + LAP * 1.5) % LAP) - LAP / 2;
        return past > -room && past < moved + room;
      };
      set.coins.forEach((c, i) => {
        if (!coinUp[i] || Math.abs(c.d - d) > 1.25 || !passed(c.s, 0.9)) return;
        if (Math.abs(heightOn(c.s, c.d) + c.up - y) > 1.7) return;
        coinUp[i] = false;
        out.push({ kind: "coin" });
      });
      if (grounded)
        for (const p of set.pads)
          if (Math.abs(p.d - d) < PAD.half && passed(p.s, PAD.long / 2)) {
            if (left < BOOST.secs - 0.5) out.push({ kind: "pad" });
            left = BOOST.secs;
          }
      if (moved > 0)
        set.apexes.forEach((a, i) => {
          const past = ((a.s - from + LAP * 1.5) % LAP) - LAP / 2;
          if (past <= 0 || past > moved) return;
          run = Math.abs(a.d - d) < APEX_ROOM ? run + 1 : 0;
          if (!run) return;
          hitAt[i] = 1;
          out.push({ kind: "apex", run });
        });
      return out;
    },
  };
}
export type Extras = ReturnType<typeof createExtras>;
