import { useSyncExternalStore } from "react";
import { NO_STATS, mergeStats, type RideStats } from "../config/rating";

/**
 * A rider's bests from the ride game. Kept on the device, and copied to the Google account when
 * there is one so they follow the rider to a new phone. Neither side ever gets worse.
 */
const KEY = "amp.ride.stats";
let known: RideStats | null = null;
const listeners = new Set<() => void>();

export function localStats(): RideStats {
  if (known) return known;
  let kept: unknown = null;
  let lap = 0;
  let circuit = 0;
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
    /* Laps were saved before this board existed. */
    circuit = Number((JSON.parse(localStorage.getItem("amp.circuit.best.v1") ?? "null") as { time?: number } | null)?.time) || 0;
    lap = Number((JSON.parse(localStorage.getItem("amp.course.best.v2") ?? "null") as { time?: number } | null)?.time) || 0;
  } catch {
    /* Private mode or a torn record: start from nothing. */
  }
  return (known = mergeStats(kept, { lapS: lap, circuitS: circuit }));
}

export function noteStats(now: Partial<RideStats>): void {
  const next = mergeStats(localStats(), now);
  if (JSON.stringify(next) === JSON.stringify(known)) return;
  known = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* Private mode: it lasts until the tab closes. */
  }
  for (const l of listeners) l();
}
export const addStat = (k: "dailies" | "jobs" | "parts" | "races" | "wins" | "miles", n = 1) => noteStats({ [k]: localStats()[k] + n });

/** Sends this device's bests up and takes back the best of both. Quietly local when signed out. */
export async function syncStats(): Promise<void> {
  try {
    const res = await fetch("/api/ride-stats", {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(localStats()),
      keepalive: true,
    });
    if (res.ok) noteStats((await res.json()) as RideStats);
  } catch {
    /* Offline: the device copy still stands. */
  }
}

export function useRideStats(): RideStats {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    localStats,
    () => NO_STATS,
  );
}
