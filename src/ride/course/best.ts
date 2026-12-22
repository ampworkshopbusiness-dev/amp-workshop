/** Best course time, kept on this device only. */
export interface BestLap {
  time: number;
  /** Clock at each gate, for the plus or minus shown mid-lap. */
  splits: number[];
  topMph: number;
}

const KEY = "amp.course.best";

export function bestLap(): BestLap | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as BestLap | null;
    return v && Number.isFinite(v.time) && v.time > 0 && Array.isArray(v.splits) ? v : null;
  } catch {
    return null;
  }
}

/** Saves the lap when it beats the stored one. Returns whether it did. */
export function keepBest(lap: BestLap): boolean {
  const old = bestLap();
  if (old && old.time <= lap.time) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(lap));
  } catch {
    /* Private mode: the lap still counts for this ride. */
  }
  return true;
}

/** 42.318 -> "42.32", 75.1 -> "1:15.10" */
export function clockOf(seconds: number): string {
  const cs = Math.floor(seconds * 100);
  const m = Math.floor(cs / 6000);
  const rest = ((cs % 6000) / 100).toFixed(2);
  return m ? `${m}:${rest.padStart(5, "0")}` : rest;
}
