import { circuitLap, racers } from "../../data/racers";
import type { Track } from "./track";

/** Best course time, kept on this device only. */
export interface BestLap {
  time: number;
  /** Clock at each gate, for the plus or minus shown mid-lap. */
  splits: number[];
  topMph: number;
}

/* The course was rebuilt longer in v2: a best from the old 40-second lap cannot count here. */
const KEYS: Record<Track["id"], string> = { dirt: "amp.course.best.v2", circuit: "amp.circuit.best.v1", serpent: "amp.serpent.best.v1", needle: "amp.needle.best.v1" };

export function bestLap(track: Track["id"] = "dirt"): BestLap | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS[track]) ?? "null") as BestLap | null;
    return v && Number.isFinite(v.time) && v.time > 0 && Array.isArray(v.splits) ? v : null;
  } catch {
    return null;
  }
}

/** Saves the lap when it beats the stored one. Returns whether it did. */
export function keepBest(lap: BestLap, track: Track["id"] = "dirt"): boolean {
  const old = bestLap(track);
  if (old && old.time <= lap.time) return false;
  try {
    localStorage.setItem(KEYS[track], JSON.stringify(lap));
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

export interface BoardRow {
  name: string;
  time: number;
  you: boolean;
}

/** The computer racers' times with the rider's own best slotted in, fastest first. */
export function leaderboard(you: string, mine: number | null, track: Track["id"] = "dirt"): BoardRow[] {
  const rows: BoardRow[] = racers.map((r) => ({ name: r.name, time: track === "dirt" ? r.time : circuitLap(r, track), you: false }));
  if (mine !== null) rows.push({ name: you, time: mine, you: true });
  return rows.sort((a, b) => a.time - b.time);
}
