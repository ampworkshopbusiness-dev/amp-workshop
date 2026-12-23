import { MYTHIC, batteryPart, controllerPart, motorPart } from "../config/parts";
import { mythicControllers, mythicMotors, mythicPacks } from "../data/mythics";
import { racers } from "../data/racers";
import { earnCoins, keepPrize, spendEarned } from "./wallet";

/**
 * The mythic auction: one part every five minutes, the same part for everyone, against computer
 * bidders.
 *
 * Nothing here runs on a server. A sale is worked out from its number and the bids made on this
 * device, so it can be replayed at any moment and always comes out the same: refreshing the page
 * changes nothing, and a sale that ended while the tab was closed is settled on the next visit.
 *
 * Only coins picked up in the ride can be bid. They leave the purse with the bid and come back the
 * moment somebody goes higher.
 */
export const SLOT_MS = 300_000;
/** Bidding shuts this long into a slot. A late bid pushes it back, up to `LAST_CALL`. */
export const CLOSE = 280;
const LAST_CALL = 296;
const LATE = 12;

export type LotKind = "motor" | "controller" | "battery";
export interface Lot {
  /** The unlock id, the same one the garage checks. */
  part: string;
  /** The part's id in a build. */
  id: string;
  kind: LotKind;
  value: number;
}
export const LOTS: Lot[] = [
  ...mythicMotors.map((m): Lot => ({ part: motorPart(m), id: m.id, kind: "motor", value: 0 })),
  ...mythicControllers.map((c): Lot => ({ part: controllerPart(c), id: c.id, kind: "controller", value: 0 })),
  ...mythicPacks.map((b): Lot => ({ part: batteryPart(b.series), id: b.id, kind: "battery", value: 0 })),
].map((l) => ({ ...l, value: MYTHIC[l.part] }));

/** An even random number from 0 to 1 that is always the same for the same inputs. */
const roll = (slot: number, a: number, b = 0): number => {
  let h = Math.imul(slot ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(a + 1, 0xc2b2ae35) ^ Math.imul(b + 7, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};

export const slotAt = (now: number) => Math.floor(now / SLOT_MS);
export const secondsInto = (now: number) => (now % SLOT_MS) / 1000;

/** Every part comes up once in each round of twelve, in a new order every time. */
export function lotOf(slot: number): Lot {
  const round = Math.floor(slot / LOTS.length);
  const order = LOTS.map((l, i) => ({ l, r: roll(round, i, 99) })).sort((a, b) => a.r - b.r);
  return order[slot % LOTS.length].l;
}

const to50 = (n: number) => Math.round(n / 50) * 50;
export const openingOf = (lot: Lot) => to50(lot.value * 0.3);
export const nextBid = (lot: Lot, price: number) => (price ? price + Math.max(50, to50(price * 0.05)) : openingOf(lot));

export interface Bid {
  /** Seconds into the sale. */
  at: number;
  amount: number;
  /** Null is you. */
  who: string | null;
}
export interface Sale {
  bids: Bid[];
  price: number;
  leader: Bid | null;
  /** When it shuts, in seconds, as things stand. */
  end: number;
  over: boolean;
}

/** Five bidders a sale, each with a figure they will not go past. */
const crowdOf = (slot: number, lot: Lot) =>
  Array.from({ length: 5 }, (_, i) => ({
    who: racers[Math.floor(roll(slot, i, 1) * racers.length)].name,
    cap: to50(lot.value * (0.55 + roll(slot, i, 2) ** 1.5 * 0.9)),
  }));

/** Replays a sale up to `until` seconds in, with your bids dropped in where you made them. */
export function saleOf(slot: number, mine: { at: number; amount: number }[], until: number): Sale {
  const lot = lotOf(slot);
  const crowd = crowdOf(slot, lot);
  const bids: Bid[] = [];
  let price = 0;
  let end = CLOSE;
  let next = 3 + roll(slot, 0, 3) * 8;
  let k = 0;
  const yours = [...mine].sort((a, b) => a.at - b.at);
  const put = (at: number, amount: number, who: string | null) => {
    price = amount;
    bids.push({ at, amount, who });
    if (end - at < LATE) end = Math.min(LAST_CALL, Math.max(end, at + LATE));
  };
  for (;;) {
    const you = yours[0];
    if (you && you.at <= next) {
      yours.shift();
      if (you.at > until || you.at > end) break;
      if (you.amount < nextBid(lot, price)) continue;
      put(you.at, you.amount, null);
      /* The room answers you faster than it bids against itself. */
      next = you.at + 2 + roll(slot, ++k, 4) * (end - you.at < 40 ? 5 : 12);
      continue;
    }
    if (next > until || next > end) break;
    const at = next;
    const want = nextBid(lot, price);
    const last = bids[bids.length - 1];
    const able = crowd.filter((c) => c.cap >= want && c.who !== last?.who);
    if (!able.length) {
      /* Nobody left who will pay more. Only another bid from you wakes the room. */
      if (!yours.length) break;
      next = Infinity;
      continue;
    }
    const c = able[Math.floor(roll(slot, ++k, 5) * able.length)];
    const jump = roll(slot, k, 6) < 0.16 ? to50(price * 0.12) : 0;
    put(at, Math.min(c.cap, want + jump), c.who);
    next = at + (end - at < 45 ? 3 + roll(slot, k, 7) * 7 : 7 + roll(slot, k, 7) * 24);
  }
  return { bids, price, leader: bids[bids.length - 1] ?? null, end, over: until >= end };
}

/* ---- your side of it, on this device */
const KEY = "amp.auction";
interface Ticket {
  slot: number;
  bids: { at: number; amount: number }[];
  /** Coins out of the purse right now. */
  held: number;
  done?: "won" | "lost";
}
const read = (): Ticket | null => {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null") as Ticket | null;
    return t && Number.isInteger(t.slot) && Array.isArray(t.bids) && Number.isFinite(t.held) ? t : null;
  } catch {
    return null;
  }
};
const write = (t: Ticket) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(t));
    return true;
  } catch {
    return false;
  }
};

export const myBids = (slot: number) => {
  const t = read();
  return t?.slot === slot ? t.bids : [];
};
/** The last sale you bid in, once it is over. */
export const lastResult = (): { lot: Lot; won: boolean; slot: number; price: number } | null => {
  const t = read();
  return t?.done ? { lot: lotOf(t.slot), won: t.done === "won", slot: t.slot, price: saleOf(t.slot, t.bids, Infinity).price } : null;
};

/** Hands back an outbid coin, or hands over the part. Safe to call as often as you like. */
export function settleAuction(now = Date.now()): void {
  const t = read();
  if (!t || t.done) return;
  const sale = saleOf(t.slot, t.bids, slotAt(now) > t.slot ? Infinity : secondsInto(now));
  const ahead = sale.leader !== null && sale.leader.who === null;
  if (!ahead && t.held) {
    const back = t.held;
    if (write({ ...t, held: 0 })) earnCoins(back);
    t.held = 0;
  }
  if (!sale.over) return;
  if (write({ ...t, held: 0, done: ahead ? "won" : "lost" }) && ahead) keepPrize(lotOf(t.slot).part);
}

/** Puts your bid in. Returns false when it came too late, was too low, or the purse is short. */
export function placeBid(amount: number, now = Date.now(), unlimited = false): boolean {
  settleAuction(now);
  const slot = slotAt(now);
  const at = secondsInto(now);
  const was = read();
  const bids = was?.slot === slot ? was.bids : [];
  const sale = saleOf(slot, bids, at);
  if (sale.over || (sale.leader && sale.leader.who === null) || amount < nextBid(lotOf(slot), sale.price)) return false;
  if (!unlimited && !spendEarned(amount)) return false;
  if (write({ slot, bids: [...bids, { at, amount }], held: unlimited ? 0 : amount })) return true;
  if (!unlimited) earnCoins(amount);
  return false;
}
