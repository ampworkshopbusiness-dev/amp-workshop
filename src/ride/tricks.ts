/**
 * Holding a trick: a timer for each one, the rider's best, and coins that grow by the second.
 * The first second pays one coin, the second pays two, and so on up to TRICK_MAX.
 */
export type Trick = "wheelie" | "stoppie" | "scrape" | "peg";
export type TrickBests = Record<Trick, number>;
export const TRICK_MAX = 8;
/** A wobble this short does not end the run. */
const GRACE_S = 0.35;
const KEY = "amp.tricks.best.v1";

export function savedBests(): TrickBests {
  let raw: Partial<TrickBests> | null = null;
  try {
    raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<TrickBests> | null;
  } catch {
    /* A torn record starts over. */
  }
  const n = (v: unknown) => (typeof v === "number" && v > 0 && v < 3600 ? v : 0);
  return { wheelie: n(raw?.wheelie), stoppie: n(raw?.stoppie), scrape: n(raw?.scrape), peg: n(raw?.peg) };
}
export function keepBests(b: TrickBests): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* Private mode: they last until the tab closes. */
  }
}

export function createTricks(best: TrickBests) {
  const time: TrickBests = { wheelie: 0, stoppie: 0, scrape: 0, peg: 0 };
  const start = { ...best };
  let held = 0;
  let idle = 0;
  let shown: Trick | null = null;
  let earned = 0;
  return {
    /** `up` is what is being held right now. Returns the coins due this frame and the combo step, or null. */
    step(dt: number, up: Record<Trick, boolean>, counts: boolean): { coins: number; combo: number } | null {
      const now: Trick | null = up.scrape ? "scrape" : up.stoppie ? "stoppie" : up.wheelie ? "wheelie" : up.peg ? "peg" : null;
      if (!now) {
        idle += dt;
        if (idle > GRACE_S) {
          held = earned = 0;
          shown = null;
          time.wheelie = time.stoppie = time.scrape = time.peg = 0;
          Object.assign(start, best);
        }
        return null;
      }
      idle = 0;
      if (shown !== now) shown = now;
      for (const t of ["wheelie", "stoppie", "scrape", "peg"] as const) {
        if (up[t]) time[t] += dt;
        if (counts && time[t] > best[t]) best[t] = time[t];
      }
      const was = Math.floor(held);
      held += dt;
      if (Math.floor(held) === was) return null;
      const combo = Math.min(TRICK_MAX, Math.floor(held));
      if (counts) earned += combo;
      return { coins: counts ? combo : 0, combo };
    },
    state: () =>
      shown && {
        trick: shown,
        time: time[shown],
        best: best[shown],
        record: start[shown] > 0.5 && time[shown] > start[shown],
        mult: Math.min(TRICK_MAX, 1 + Math.floor(held)),
        earned,
      },
    best: () => ({ ...best }),
    /** A crash ends it on the spot. */
    drop() {
      idle = GRACE_S + 1;
    },
  };
}
