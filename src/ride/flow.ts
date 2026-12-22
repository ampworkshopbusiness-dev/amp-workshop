/**
 * Style, paid in coins.
 *
 * Just riding pays a trickle. Stunts, close passes, tucking in behind traffic and big clean
 * landings pay more, and doing different things back to back raises a multiplier. All of it
 * goes into a pot that is only paid out once the rider takes a breather, so every extra
 * second of a run is a bet: a crash loses the pot. Nothing here touches how the bike rides.
 */
export type Move = "wheelie" | "stoppie" | "slide" | "scrape" | "pass" | "tow" | "landing";

const RIDE_M = 150;
const HOLD_S = 1.5;
/** What each move pays: per HOLD_S for the held ones, each time for the rest. */
const PAY: Record<Move, number> = { wheelie: 1, stoppie: 1.5, slide: 1, scrape: 2, tow: 0.5, pass: 2, landing: 3 };
export const FLOW_MAX = 4;
/** Calm seconds before the pot is paid. */
export const FLOW_LINGER_S = 3.5;

export interface FlowFrame {
  dt: number;
  speed: number;
  /** Moves being held this frame. */
  held: Move[];
}

export function createFlow() {
  let metres = 0;
  let pot = 0;
  let mult = 1;
  let calm = 0;
  let last: Move | null = null;
  const reset = () => {
    pot = 0;
    mult = 1;
    last = null;
  };
  const touch = (m: Move, share: number) => {
    /* Something new is worth more than the same thing again. */
    mult = Math.min(FLOW_MAX, mult + (m === last ? 0.12 : 0.4) * share);
    last = m;
    calm = 0;
    pot += PAY[m] * share;
  };
  return {
    state: () => ({ pot: Math.floor(pot * mult), mult, last, left: Math.max(0, 1 - calm / FLOW_LINGER_S) }),
    /** A one-off: a close pass or a landing. */
    hit: (m: Move) => touch(m, 1),
    /** Coins to pay now: the riding trickle, and `bank` when a run has just been cashed in. */
    step(f: FlowFrame): { ride: number; bank: number } {
      for (const m of f.held) touch(m, f.dt / HOLD_S);
      metres += f.speed * f.dt;
      let ride = 0;
      while (metres >= RIDE_M) {
        metres -= RIDE_M;
        ride++;
      }
      let bank = 0;
      if (last && !f.held.length && (calm += f.dt) >= FLOW_LINGER_S) {
        bank = Math.floor(pot * mult);
        reset();
      }
      return { ride, bank };
    },
    /** A crash. Returns what went with it. */
    crash(): number {
      const lost = Math.floor(pot * mult);
      reset();
      return lost;
    },
    /** End of the ride: whatever is in the pot is the rider's. */
    cashOut(): number {
      const n = Math.floor(pot * mult);
      reset();
      return n;
    },
  };
}
export type Flow = ReturnType<typeof createFlow>;
