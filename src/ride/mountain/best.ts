import type { StartId } from "./layout";

/** Best run from each start, kept on this device only. */
const KEY = "amp.mountain.best.v1";
type Bests = Partial<Record<StartId, number>>;

const read = (): Bests => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Bests) ?? {};
  } catch {
    return {};
  }
};
export function climbBest(start: StartId): number | null {
  const v = read()[start];
  return typeof v === "number" && v > 0 ? v : null;
}
/** Saves the time when it beats the stored one. Returns whether it did. */
export function keepClimb(start: StartId, time: number): boolean {
  const old = climbBest(start);
  if (old !== null && old <= time) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [start]: time }));
  } catch {
    /* Private mode: the run still counts for this ride. */
  }
  return true;
}
