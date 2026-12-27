/**
 * The 0-30, 0-60 and 0-100 timer. Stopping arms it, the first movement starts it, and each mark is timed
 * between frames. Pure numbers, checked by scripts/ride/check_launch.ts.
 */
export const LAUNCH_MARKS = [30, 60, 100] as const;
export type LaunchTimes = Record<(typeof LAUNCH_MARKS)[number], number>;
export interface Launch {
  on: boolean;
  t: number;
  /** Speed last time. Starts high, so only a real stop arms it. */
  was: number;
  top: number;
  times: LaunchTimes;
  /** Seconds the card has left on screen. */
  show: number;
}
/** Long enough to read. */
const STAY = 5;
/** Nobody is timing a launch after this long. */
const GIVE_UP = 45;

export const newLaunch = (): Launch => ({ on: false, t: 0, was: 99, top: 0, times: { 30: 0, 60: 0, 100: 0 }, show: 0 });

/** Moves the timer on. Returns the mark just passed, or 0. */
export function stepLaunch(l: Launch, mph: number, dt: number): number {
  l.show = Math.max(0, l.show - dt);
  let mark = 0;
  if (mph < 0.5) {
    if (l.on && !l.times[30]) l.show = 0;
    Object.assign(l, { on: false, t: 0, top: 0 });
  } else if (!l.on && l.was < 0.5) {
    Object.assign(l, { on: true, t: 0, top: 0, times: { 30: 0, 60: 0, 100: 0 } });
  }
  if (l.on) {
    for (const m of LAUNCH_MARKS)
      if (!l.times[m] && l.was < m && mph >= m) {
        l.times[m] = l.t + (dt * (m - l.was)) / (mph - l.was);
        l.show = STAY;
        mark = m;
      }
    l.t += dt;
    l.top = Math.max(l.top, mph);
    /* Braking or cruising is not a launch any more. */
    if (l.times[100] || l.t > GIVE_UP || mph < l.top * 0.7) l.on = false;
  }
  l.was = mph;
  return mark;
}

const KEY = "amp.ride.launch";
export function readLaunchBest(): LaunchTimes {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown> | null;
    const of = (m: number) => (Number(raw?.[m]) > 0 ? Number(raw![m]) : 0);
    return { 30: of(30), 60: of(60), 100: of(100) };
  } catch {
    return { 30: 0, 60: 0, 100: 0 };
  }
}
export function keepLaunchBest(b: LaunchTimes): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* Private mode: it lasts for this ride. */
  }
}
