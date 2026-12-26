import { useSyncExternalStore } from "react";
import { DEEDS, deedExp, type Deed, type DeedLog } from "../config/deeds";

/** What this device has seen done around the site. Kept here only, never sent anywhere. */
const KEY = "amp.deeds";
/** Enough for a year of days; everything else is far shorter. */
const MOST = 400;
type Log = Partial<Record<DeedLog, string[]>>;
const NONE: Log = {};
let log: Log | null = null;
const listeners = new Set<() => void>();
/** Earned since the page opened and not shown yet. */
let fresh: Deed[] = [];

function read(): Log {
  if (log) return log;
  const out: Log = {};
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    for (const on of new Set(DEEDS.map((d) => d.on))) {
      const list = raw?.[on];
      if (Array.isArray(list)) out[on] = [...new Set(list.filter((x): x is string => typeof x === "string" && x.length < 80))].slice(0, MOST);
    }
  } catch {
    /* Private mode or a torn record: start from nothing. */
  }
  return (log = out);
}
const tell = () => listeners.forEach((l) => l());
const watch = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const deedCount = (all: Log, d: Deed): number => d.mark ? Number(all[d.on]?.includes(d.mark) ?? false) : Math.min(d.goal, all[d.on]?.length ?? 0);
export const deedDone = (all: Log, d: Deed): boolean => deedCount(all, d) >= d.goal;

/** Marks one thing as done. Doing it again changes nothing. */
export function noteDeed(on: DeedLog, what = "yes"): void {
  const now = read();
  const had = now[on] ?? [];
  if (had.includes(what) || had.length >= MOST) return;
  const next = { ...now, [on]: [...had, what] };
  fresh = [...fresh, ...DEEDS.filter((d) => d.on === on && deedDone(next, d) && !deedDone(now, d))];
  log = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* It lasts until the tab closes. */
  }
  tell();
}
/** A challenge from the ride game, done for the first time. */
export const noteFeat = (id: string): void => noteDeed("feat", id);
export const useDeeds = (): Log => useSyncExternalStore(watch, read, () => NONE);
export const deedsNow = read;
export const expOfDeeds = (all: Log): number => DEEDS.reduce((n, d) => n + (deedDone(all, d) ? deedExp(d) : 0), 0);

const NO_NEWS: Deed[] = [];
export const useFreshDeeds = (): Deed[] => useSyncExternalStore(watch, () => fresh, () => NO_NEWS);
export function clearFreshDeeds(): void {
  if (!fresh.length) return;
  fresh = NO_NEWS;
  tell();
}
