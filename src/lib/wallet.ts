import { useSyncExternalStore } from "react";
import { COIN_SKINS, type CoinPackId } from "../config/coins";

/**
 * Coins and unlocked skins.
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
  unlimited: boolean;
  skins: string[];
  account: Account | null;
}

const KEY = "amp.coins";
const GUEST: Account = { open: false, signedIn: false, google: false, unlimited: false, coins: 0, skins: [] };

function read(): Pocket {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Pocket> | null;
    const earned = Number(raw?.earned);
    return {
      earned: Number.isFinite(earned) && earned > 0 ? Math.floor(earned) : 0,
      skins: Array.isArray(raw?.skins) ? raw.skins.filter((s): s is string => typeof s === "string") : [],
    };
  } catch {
    return { earned: 0, skins: [] };
  }
}

const EMPTY: Wallet = { coins: 0, unlimited: false, skins: [], account: null };
let pocket: Pocket | null = null;
let account: Account | null = null;
let shown = EMPTY;
let asked = false;
const listeners = new Set<() => void>();

function publish() {
  const p = (pocket ??= read());
  shown = {
    coins: p.earned + (account?.coins ?? 0),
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
export async function unlockSkin(id: string): Promise<void> {
  const price = COIN_SKINS[id];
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

export const ownsSkin = (w: Wallet, id: string) => COIN_SKINS[id] === undefined || w.unlimited || w.skins.includes(id);
