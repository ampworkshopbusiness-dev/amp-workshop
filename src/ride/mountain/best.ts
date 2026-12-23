import type { LevelId } from "./layout";

/** What this rider has done on each level, kept on this device only. */
export interface LevelBest {
  /** Fastest finish, seconds. */
  time?: number;
  /** Furthest reached, 0 to 100. */
  pct: number;
  tries: number;
}
const KEY = "amp.bigbasin.best.v1";

const read = (): Partial<Record<LevelId, LevelBest>> => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<Record<LevelId, LevelBest>>) ?? {};
  } catch {
    return {};
  }
};
export const levelBest = (id: LevelId): LevelBest => {
  const b = read()[id];
  return { time: typeof b?.time === "number" && b.time > 0 ? b.time : undefined, pct: Math.min(100, Math.max(0, Number(b?.pct) || 0)), tries: Math.max(0, Number(b?.tries) || 0) };
};
/** One attempt is over. `time` only when it was finished. */
export function noteTry(id: LevelId, pct: number, time?: number): { best: LevelBest; record: boolean } {
  const old = levelBest(id);
  const record = time !== undefined && (old.time === undefined || time < old.time);
  const best = { time: record ? time : old.time, pct: Math.max(old.pct, Math.floor(pct)), tries: old.tries + 1 };
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: best }));
  } catch {
    /* Private mode: the run still counts for this ride. */
  }
  return { best, record };
}
