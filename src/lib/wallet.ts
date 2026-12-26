import { useSyncExternalStore } from "react";
import { COIN_FRAMES, unlockPrice, type CoinPackId } from "../config/coins";
import { RECHARGE_COINS, batteryPart, controllerPart, motorPart, partGoal, partPrice } from "../config/parts";
import { localStats } from "./rideStats";

/**
 * Coins and what they unlocked. `skins` holds every unlock, skins and parts alike.
 *
 * Coins picked up in the ride live on this device. Coins that were bought live on the
 * server, tied to the Google account that bought them, so they follow the rider to a new
 * phone. Earned coins are always spent first.
 */
interface Pocket {
  earned: number;
  skins: string[];
}
export interface Account {
  /** Checkout is open on this deployment. */
  open: boolean;
  signedIn: boolean;
  google: boolean;
  /** The shop owner's own account: never runs out. */
  unlimited: boolean;
  coins: number;
  skins: string[];
}
export interface Wallet {
  coins: number;
  /** The part of `coins` picked up in the ride, not bought. */
  earned: number;
  unlimited: boolean;
  skins: string[];
  account: Account | null;
}

const KEY = "amp.coins";
const GUEST: Account = { open: false, signedIn: false, google: false, unlimited: false, coins: 0, skins: [] };

/** The Light frame is gone. Whoever bought it has Short instead, and gets back what it cost on top. */
export function withoutLight(p: Pocket): Pocket {
  if (!p.skins.includes("frame-light")) return p;
  const had = p.skins.includes("frame-short");
  return { earned: p.earned + 2000 - (had ? 0 : COIN_FRAMES["frame-short"]), skins: [...new Set(p.skins.map((s) => (s === "frame-light" ? "frame-short" : s)))] };
}

function read(): Pocket {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Pocket> | null;
    const earned = Number(raw?.earned);
    return withoutLight({
      earned: Number.isFinite(earned) && earned > 0 ? Math.floor(earned) : 0,
      skins: Array.isArray(raw?.skins) ? raw.skins.filter((s): s is string => typeof s === "string") : [],
    });
  } catch {
    return { earned: 0, skins: [] };
  }
}

const EMPTY: Wallet = { coins: 0, earned: 0, unlimited: false, skins: [], account: null };
let pocket: Pocket | null = null;
let account: Account | null = null;
let shown = EMPTY;
let asked = false;
const listeners = new Set<() => void>();

function publish() {
  const p = (pocket ??= read());
  shown = {
    coins: p.earned + (account?.coins ?? 0),
    earned: p.earned,
    unlimited: account?.unlimited === true,
    skins: [...new Set([...p.skins, ...(account?.skins ?? [])])],
    account,
  };
  for (const l of listeners) l();
}

function store(next: Pocket) {
  pocket = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* Private mode: the coins last until the tab closes. */
  }
  publish();
}

export function earnCoins(n: number) {
  const p = (pocket ??= read());
  store({ ...p, earned: p.earned + n });
}

/** What a crash costs. Only coins picked up in the ride can be lost, never bought ones. Returns what was taken. */
export function loseCoins(n: number): number {
  const p = (pocket ??= read());
  if (shown.unlimited) return 0;
  const lost = Math.min(p.earned, Math.max(0, Math.round(n)));
  if (lost) store({ ...p, earned: p.earned - lost });
  return lost;
}

/** Takes coins that were picked up in the ride, never bought ones. False when there are not enough. */
export function spendEarned(n: number): boolean {
  const p = (pocket ??= read());
  if (shown.unlimited) return true;
  if (p.earned < n) return false;
  store({ ...p, earned: p.earned - n });
  return true;
}

/** Keeps something won at the junkyard, in a race or built from blueprints. It lives on this device, like earned coins. */
export function keepPrize(id: string) {
  const p = (pocket ??= read());
  if (!p.skins.includes(id)) store({ ...p, skins: [...p.skins, id] });
}

/**
 * Prizes already rolled but not yet kept or salvaged. They are written down the moment they
 * are rolled, so a refresh or a closed tab in the middle of the show never costs one.
 */
const HELD_KEY = "amp.spins.held";
export interface Held {
  id: string;
  kind: string;
  coins: number;
}
export function holdPrizes(list: Held[]) {
  try {
    if (list.length) localStorage.setItem(HELD_KEY, JSON.stringify(list.map(({ id, kind, coins }) => ({ id, kind, coins }))));
    else localStorage.removeItem(HELD_KEY);
  } catch {
    /* Private mode: the show still plays, it just can't survive a refresh. */
  }
}
/** Keeps what is new and pays out the rest, a second copy of the same prize included. */
export function claimHeld() {
  let list: Held[] = [];
  try {
    const raw = JSON.parse(localStorage.getItem(HELD_KEY) ?? "[]") as Held[];
    list = Array.isArray(raw) ? raw.slice(0, 20) : [];
  } catch {
    /* A torn record holds nothing. */
  }
  holdPrizes([]);
  if (shown === EMPTY) publish();
  for (const p of list) {
    if (typeof p?.id !== "string" || !Number.isFinite(p.coins)) continue;
    if (p.kind === "coins" || shown.skins.includes(p.id)) earnCoins(Math.max(0, p.coins));
    else keepPrize(p.id);
  }
}

async function call(init?: RequestInit, query = ""): Promise<Account> {
  const res = await fetch(`/api/coins${query}`, { credentials: "same-origin", headers: { "content-type": "application/json" }, ...init });
  const body = (await res.json().catch(() => null)) as (Account & { error?: string }) | null;
  if (!res.ok || typeof body?.coins !== "number") throw new Error(body?.error ?? "");
  return body;
}

/** Reads the signed-in balance. `session` is the id Stripe hands back after a purchase. */
export async function refreshWallet(session = ""): Promise<void> {
  asked = true;
  try {
    account = await call(undefined, session ? `?session_id=${encodeURIComponent(session)}` : "");
  } catch (err) {
    account ??= GUEST;
    if (session) throw err;
  } finally {
    publish();
  }
}

/** Spends earned coins first, then bought ones. Throws with a message when it can't. */
export async function unlockItem(id: string): Promise<void> {
  const price = unlockPrice(id);
  const p = (pocket ??= read());
  if (price === undefined || shown.unlimited || shown.skins.includes(id)) return;
  if (p.earned >= price) {
    store({ earned: p.earned - price, skins: [...p.skins, id] });
    return;
  }
  account = await call({ method: "POST", body: JSON.stringify({ action: "unlock", skin: id, earned: p.earned }) });
  store({ ...p, earned: 0 });
}

export async function buyCoins(pack: CoinPackId, turnstile = ""): Promise<string> {
  const res = await fetch("/api/coins", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ action: "buy", pack, turnstile: turnstile || undefined }),
  });
  const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null;
  if (!res.ok || !body?.url) throw new Error(body?.error ?? "");
  return body.url;
}

export function useWallet(): Wallet {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      if (!pocket) publish();
      if (!asked) void refreshWallet();
      return () => listeners.delete(l);
    },
    () => shown,
    () => EMPTY,
  );
}

/** Pays for a full battery, earned coins first. Throws with a message when it can't. */
export async function payRecharge(): Promise<void> {
  const p = (pocket ??= read());
  if (shown.unlimited) return;
  if (p.earned >= RECHARGE_COINS) return store({ ...p, earned: p.earned - RECHARGE_COINS });
  account = await call({ method: "POST", body: JSON.stringify({ action: "recharge", earned: p.earned }) });
  store({ ...p, earned: 0 });
}

/** Buys a frame with coins picked up in the ride. False when there are not enough. */
export function unlockFrame(item: string): boolean {
  const price = COIN_FRAMES[item];
  if (!price || shown.unlimited || shown.skins.includes(item)) return true;
  if (!spendEarned(price)) return false;
  keepPrize(item);
  return true;
}
/** The wallet right now, for code outside React. */
export function walletNow(): Wallet {
  if (!pocket) publish();
  return shown;
}
export const ownsFrame = (w: Wallet, item: string) => !item || w.unlimited || w.skins.includes(item);

export const ownsSkin = (w: Wallet, id: string) => unlockPrice(id) === undefined || w.unlimited || w.skins.includes(id);

/** City goals finished so far: what bigger parts are earned with. */
export const goalsDone = (s = localStats()) => s.jobs + s.parts + s.dailies;
/** Starter parts are everyone's. The rest are won at the junkyard or earned by riding, never bought. */
export const ownsPart = (w: Wallet, part: string) =>
  !partPrice(part) || w.unlimited || w.skins.includes(part) || goalsDone() >= partGoal(part);
/** Really built from blueprints. The shop account can fit any part, but it has only built the ones it paid for. */
export const hasBuilt = (w: Wallet, part: string) => w.skins.includes(part);
export { batteryPart, controllerPart, motorPart };
