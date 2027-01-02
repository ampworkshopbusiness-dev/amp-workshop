/**
 * Racing friends: what the page and the room server say to each other. Shared by src/, functions/
 * and rooms/, so there is one place that knows the limits. No chat: names, builds and positions only.
 */
import { itemValue } from "./coins";

export const ROOM_MAX = 5;
export const ROOM_MAPS = ["city", "course", "drag", "mountain", "circuit", "serpent", "needle"] as const;
export type RoomMap = (typeof ROOM_MAPS)[number];

/** Letters and digits nobody mixes up when reading a code out loud. */
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE = new RegExp(`^[${ALPHABET}]{6}$`);
export const TAPE_ID = /^[a-z0-9]{16}$/;
export function newCode(): string {
  /* 248 is the last multiple of 31 in a byte, so every letter is as likely as the next. */
  let out = "";
  while (out.length < 6) for (const b of crypto.getRandomValues(new Uint8Array(12))) if (b < 248 && out.length < 6) out += ALPHABET[b % 31];
  return out;
}

/** Positions sent a second, and seconds from Start to "go". */
export const SEND_HZ = 10;
export const COUNTDOWN = 3;

export interface Setup {
  map: RoomMap;
  /** Lap races. */
  laps: number;
  /** Mountain level, drag distance. */
  level: string;
  distance: string;
  /** Empty places filled with computer riders. */
  bots: boolean;
}
export interface Player {
  id: number;
  name: string;
  gear: number;
  /** A build as it travels in a share link. */
  build: string;
  /** Seconds, once across the line. */
  time: number | null;
}
export interface RoomState {
  t: "room";
  you: number;
  host: number;
  racing: boolean;
  players: Player[];
  setup: Setup;
}
/** x, y, z, heading, lean, nose up, speed, bars, race progress. */
export const POSE = 9;
export type Pose = number[];
/** A computer rider: which bike, its time (0 until it finishes), then the pose. */
export const BOT = POSE + 2;

/** The hours a map can be ridden at. Their place in this list is what a room sends, so add new ones at the end. */
export const TIMES = ["night", "day", "sunrise", "sunset"] as const;
export type TimeOfDay = (typeof TIMES)[number];

/**
 * What the host's page sends so every screen shows the same place: its clock, hour, rain and traffic
 * amount, then what every car and train is doing, in whole numbers the map packs and unpacks itself.
 */
export interface Shared {
  w: [clock: number, time: number, rain: number, density: number];
  v: number[];
}
/** Times a second. Cars roll on by themselves in between. */
export const SHARE_HZ = 4;
/** Something one rider did to the place, which everyone else's page does too: what, then where and how. */
export const DEEDS = { ram: 1, prop: 2, smash: 3, parked: 4, crack: 5, tree: 6, strike: 7 } as const;

/** From the owner's console, through the server only: never passed on from a page. An item is its unlock id. */
export type Gift = { kind: Countable; n: number } | { kind: "item"; id: string };
/** What is given by the number, and the most in one gift. Member is days of membership. The console and the server both hold to it. */
export const GIFT_MOST = { coins: 100_000, loot: 20, blueprints: 100, member: 365 } as const;
export type Countable = keyof typeof GIFT_MOST;
export function cleanGift(v: unknown): Gift | null {
  const { kind, n, id } = (v ?? {}) as { kind?: unknown; n?: unknown; id?: unknown };
  if (kind === "item") return typeof id === "string" && itemValue(id) > 0 ? { kind, id } : null;
  if (typeof kind !== "string" || !Object.hasOwn(GIFT_MOST, kind)) return null;
  const what = kind as Countable;
  return typeof n === "number" && Number.isInteger(n) && n > 0 && n <= GIFT_MOST[what] ? { kind: what, n } : null;
}

export type FromServer = RoomState | { t: "go" } | { t: "gift"; gift: Gift } | ({ t: "w" } & Shared) | { t: "e"; i: number; e: number[] } | { t: "p"; i: number; p: Pose; b?: number[][] };

const LIMIT = 1e6;
const numbers = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every((x) => typeof x === "number" && Number.isFinite(x) && Math.abs(x) < LIMIT);
const upTo = (v: unknown, most: number): v is number[] => Array.isArray(v) && v.length <= most && numbers(v, v.length);
export const isShared = (m: { w?: unknown; v?: unknown }): m is Shared => numbers(m.w, 4) && upTo(m.v, 700);
export const isDeed = (v: unknown): v is number[] => upTo(v, 9) && v.length > 1;
/** A code as someone types it: any case, with spaces or a dash. */
export const readCode = (typed: string): string => typed.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 6);
export const isPose = (v: unknown): v is Pose => numbers(v, POSE);
export const areBots = (v: unknown): v is number[][] => Array.isArray(v) && v.length < ROOM_MAX && v.every((b) => numbers(b, BOT));

export function cleanName(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/[^\p{L}\p{N} _.-]/gu, "").replace(/\s+/g, " ").trim() : "";
  return [...s].slice(0, 20).join("") || "Rider";
}
export const cleanBuild = (v: unknown): string => (typeof v === "string" && /^[\w-]{0,900}$/.test(v) ? v : "");
export const cleanGear = (v: unknown): number => (typeof v === "number" && v >= 0 && v < 20000 ? Math.round(v) : 0);
const word = (v: unknown, or: string) => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : or);
export function cleanSetup(v: unknown): Setup | null {
  const s = v as Partial<Setup> | null;
  if (!s || !ROOM_MAPS.includes(s.map as RoomMap)) return null;
  return { map: s.map as RoomMap, laps: [1, 2, 3, 5].includes(s.laps as number) ? (s.laps as number) : 1, level: word(s.level, "gap"), distance: word(s.distance, "half"), bots: s.bots === true };
}

/** A run sent to a friend: five whole numbers a step, the same as the ghost bike. */
export interface Tape {
  setup: Setup;
  name: string;
  gear: number;
  build: string;
  time: number;
  /** Seconds between steps. */
  step: number;
  path: number[];
}
export const TAPE_STEPS = 4000;
export function cleanTape(v: unknown): Tape | null {
  const t = v as Partial<Tape> | null;
  const setup = cleanSetup(t?.setup);
  if (!t || !setup || typeof t.time !== "number" || !(t.time > 1 && t.time < 7200) || typeof t.step !== "number" || !(t.step >= 0.05 && t.step <= 3.2)) return null;
  const p = t.path;
  if (!Array.isArray(p) || p.length < 20 || p.length % 5 || p.length > TAPE_STEPS * 5 || !p.every((n) => Number.isInteger(n) && Math.abs(n) < 5e6)) return null;
  return { setup, name: cleanName(t.name), gear: cleanGear(t.gear), build: cleanBuild(t.build), time: t.time, step: t.step, path: p };
}
