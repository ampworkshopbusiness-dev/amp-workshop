import { itemValue } from "../src/config/coins";
import { COINS_PREFIX, type Env } from "./lib";

/**
 * Coins and items earned in the ride, added up over every device a rider signs in on.
 *
 * KV has no transactions, so nothing here is a shared total. Each device keeps one record of its
 * own: the coins it has added or spent in all, and when it last gained or sold each item. The
 * account is the sum of them, so two phones can never overwrite each other.
 */
export interface DevicePocket {
  /** Coins this device added, less what it spent. Can be below zero. */
  n: number;
  /** When each item was gained, or below zero when it was sold. */
  log: Record<string, number>;
}
const MOST_COINS = 20_000_000;
const MOST_ITEMS = 120;
const MOST_DEVICES = 40;
export const DEVICE_RE = /^[a-z0-9]{12,24}$/;

/** Keeps only what makes sense: known items, sane numbers, no dates from the future. */
export function cleanPocket(raw: unknown, now: number): DevicePocket {
  const from = (raw && typeof raw === "object" ? raw : {}) as { n?: unknown; log?: unknown };
  const n = Number(from.n);
  const log: Record<string, number> = {};
  for (const [id, at] of Object.entries((from.log && typeof from.log === "object" ? from.log : {}) as Record<string, unknown>).slice(0, MOST_ITEMS)) {
    const t = Number(at);
    if (itemValue(id) > 0 && Number.isFinite(t) && t !== 0) log[id] = Math.sign(t) * Math.min(now, Math.floor(Math.abs(t)));
  }
  return { n: Number.isFinite(n) ? Math.round(Math.max(-MOST_COINS, Math.min(MOST_COINS, n))) : 0, log };
}

/** The account from all of its devices: the newest word on each item wins. */
export function sumPockets(list: DevicePocket[]): { earned: number; skins: string[]; sold: string[] } {
  const last: Record<string, number> = {};
  for (const p of list) for (const [id, at] of Object.entries(p.log)) if (Math.abs(at) > Math.abs(last[id] ?? 0)) last[id] = at;
  const ids = Object.keys(last).sort();
  return {
    earned: Math.max(0, Math.min(MOST_COINS, list.reduce((sum, p) => sum + p.n, 0))),
    skins: ids.filter((id) => last[id] > 0),
    sold: ids.filter((id) => last[id] < 0),
  };
}

/** Writes this device's record when it changed, and returns the whole account. */
export async function syncPocket(env: Env, account: string, device: string, raw: unknown) {
  const prefix = `${COINS_PREFIX}${account}:dev:`;
  const mine = cleanPocket(raw, Date.now());
  const names = (await env.AMP_DEV.list({ prefix, limit: MOST_DEVICES })).keys.map((k) => k.name);
  const read = async (name: string) => {
    try {
      return cleanPocket(JSON.parse((await env.AMP_DEV.get(name, "text")) ?? "null"), Date.now());
    } catch {
      return cleanPocket(null, 0);
    }
  };
  const key = `${prefix}${device}`;
  if (!names.includes(key) && names.length >= MOST_DEVICES) return null;
  const others = await Promise.all(names.filter((name) => name !== key).map(read));
  if (JSON.stringify(await read(key)) !== JSON.stringify(mine)) await env.AMP_DEV.put(key, JSON.stringify(mine));
  return sumPockets([...others, mine]);
}
