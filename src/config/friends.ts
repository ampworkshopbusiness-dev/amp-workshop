import { mergeStats, type RideStats } from "./rating";
import { ROOM_MAPS, cleanGear, cleanName, type RoomMap } from "./rooms";

/** Friends: what the page and `/api/friends` say to each other. No emails, no chat, no "online now". */
export const FRIEND_MAX = 50;
/** An invite to a room lasts as long as someone is likely to wait in one. */
export const INVITE_S = 15 * 60;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
/** Ten letters from 31: far too many to guess, and it can be swapped for a new one. */
export const FRIEND_CODE = new RegExp(`^[${ALPHABET}]{10}$`);
export function newFriendCode(): string {
  let out = "";
  while (out.length < 10) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 10) out += ALPHABET[b % 31];
  return out;
}

/** The part of a rider's card friends get to see. Own photos are left out on purpose. */
export interface FriendCard {
  name: string;
  gear: number;
  exp: number;
  worth: number;
  theme: string;
  pic: string;
  member: boolean;
  stats: RideStats;
}
export interface Friend {
  id: string;
  card: FriendCard;
}
export interface Invite {
  /** Who sent it. */
  id: string;
  name: string;
  map: RoomMap;
  room: string;
}
export interface FriendsView {
  code: string;
  friends: Friend[];
  invites: Invite[];
}

const word = (v: unknown): string => (typeof v === "string" && /^[a-z]{1,12}$/.test(v) ? v : "");
const count = (v: unknown, max: number): number => (typeof v === "number" && v >= 0 ? Math.floor(Math.min(max, v)) : 0);
export function cleanFriendCard(v: unknown): FriendCard {
  const c = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { name: cleanName(c.name), gear: cleanGear(c.gear), exp: count(c.exp, 1e8), worth: count(c.worth, 1e9), theme: word(c.theme), pic: word(c.pic), member: c.member === true, stats: mergeStats(c.stats, null) };
}
export const isRoomMap = (v: unknown): v is RoomMap => (ROOM_MAPS as readonly unknown[]).includes(v);
