import { useEffect, useState } from "react";
import { BADGES, badgeTier } from "../config/progress";
import { BOSS_MAP, BUILD_FEE, DAY_CAP, EARN, PRINT_COINS, type BossMap } from "../config/blueprints";
import { MYTHIC, batteryPart, controllerPart, motorPart } from "../config/parts";
import type { RideStats } from "../config/rating";
import { mythicControllers, mythicMotors, mythicPacks } from "../data/mythics";
import { earnCoins, keepPrize, spendEarned } from "./wallet";

/**
 * Blueprints: earned by riding well, spent on the mythic part of your choice. They live on this
 * device, like earned coins, and nothing ever sells them.
 */
export type LotKind = "motor" | "controller" | "battery";
export interface Lot {
  /** The unlock id, the same one the garage checks. */
  part: string;
  /** The part's id in a build. */
  id: string;
  kind: LotKind;
  value: number;
  /** Blueprints it takes, and the coins to put it together. */
  prints: number;
  fee: number;
}
const lot = (part: string, id: string, kind: LotKind): Lot => ({ part, id, kind, value: MYTHIC[part], prints: Math.round(MYTHIC[part] / PRINT_COINS), fee: Math.round((MYTHIC[part] * BUILD_FEE) / 50) * 50 });
export const LOTS: Lot[] = [
  ...mythicMotors.map((m) => lot(motorPart(m), m.id, "motor")),
  ...mythicControllers.map((c) => lot(controllerPart(c), c.id, "controller")),
  ...mythicPacks.map((b) => lot(batteryPart(b.series), b.id, "battery")),
];

const KEY = "amp.blueprints";
const CHANGED = "amp:blueprints";
interface Save {
  have: number;
  /** The day `today` was counted on. */
  day: string;
  today: number;
  /** Badges already paid for reaching red, and the last day the boss and the streak paid. */
  badges: string[];
  boss: string;
  streak: string;
  /** The part being worked toward. */
  aim: string;
}
const EMPTY: Save = { have: 0, day: "", today: 0, badges: [], boss: "", streak: "", aim: "" };
let kept: Save | null = null;
const read = (): Save => {
  if (kept) return kept;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Save> | null;
    kept = { ...EMPTY, ...s };
    if (!Number.isInteger(kept.have) || kept.have < 0) kept.have = 0;
    if (!Number.isInteger(kept.today)) kept.today = 0;
    if (!Array.isArray(kept.badges)) kept.badges = [];
  } catch {
    kept = { ...EMPTY };
  }
  return kept;
};
const write = (s: Save) => {
  kept = s;
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Private mode: they last until the tab closes. */
  }
  if (typeof window !== "undefined") window.dispatchEvent(new Event(CHANGED));
};

export const today = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/** Blueprints for something that can be done again and again, up to the day's limit. Returns how many were paid. */
export function earnPrints(what: "road" | "laps" | "drag", day = today()): number {
  const s = read();
  const had = s.day === day ? s.today : 0;
  const paid = Math.max(0, Math.min(EARN[what], DAY_CAP - had));
  if (paid) write({ ...s, have: s.have + paid, day, today: had + paid });
  return paid;
}
/** Blueprints someone gave. The day's limit is for riding, so it does not count here. */
export function keepPrints(n: number): void {
  const s = read();
  write({ ...s, have: s.have + n });
}
/** A full week of dailies, paid on every seventh day in a row. */
export function streakPrints(streak: number, day = today()): number {
  const s = read();
  if (streak < 7 || streak % 7 || s.streak === day) return 0;
  write({ ...s, have: s.have + EARN.streak, streak: day });
  return EARN.streak;
}
/** Every badge that has turned red pays once. */
export function badgePrints(stats: RideStats): number {
  const s = read();
  const fresh = BADGES.filter((b) => badgeTier(b, stats) >= 6 && !s.badges.includes(b.id)).map((b) => b.id);
  if (!fresh.length) return 0;
  write({ ...s, have: s.have + EARN.badge * fresh.length, badges: [...s.badges, ...fresh] });
  return EARN.badge * fresh.length;
}

/** Today's boss: the same one for everyone, a new one each day. It waits on the race circuit, and will race on the harder ones too. */
export function bossOf(day = today()): { map: BossMap; who: number } {
  const n = Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
  return { map: BOSS_MAP, who: n };
}
export const bossBeaten = (day = today()): boolean => read().boss === day;
export function beatBoss(day = today(), harder = 0): number {
  const s = read();
  if (s.boss === day) return 0;
  write({ ...s, have: s.have + EARN.boss + harder, boss: day });
  return EARN.boss + harder;
}

export const aimAt = (part: string) => write({ ...read(), aim: part });
/** Spends the blueprints and the coins, and puts the part in the garage. */
export function buildPart(l: Lot): boolean {
  const s = read();
  if (s.have < l.prints || !spendEarned(l.fee)) return false;
  write({ ...s, have: s.have - l.prints });
  keepPrize(l.part);
  return true;
}

export interface Prints extends Save {
  /** False until the page is live, because only this device knows. */
  live: boolean;
}
export function usePrints(): Prints {
  const [s, set] = useState<Prints>({ ...EMPTY, live: false });
  useEffect(() => {
    const on = () => set({ ...read(), live: true });
    on();
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, []);
  return s;
}

/**
 * The auction these replaced could still be holding coins for a bid. They go back in the purse.
 */
export function closeAuction(): void {
  try {
    const t = JSON.parse(localStorage.getItem("amp.auction") ?? "null") as { held?: number; done?: string } | null;
    localStorage.removeItem("amp.auction");
    if (t && !t.done && Number.isFinite(t.held) && t.held! > 0) earnCoins(t.held!);
  } catch {
    /* Nothing readable, so nothing owed. */
  }
}
