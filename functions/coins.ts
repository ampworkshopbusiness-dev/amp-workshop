import { packOfCoins, unlockPrice } from "../src/config/coins";
import { COINS_PREFIX, type Env } from "./lib";

/**
 * Bought coins, as a list of events rather than a running total.
 *
 * KV has no transactions, so a stored balance could lose a purchase when the webhook and a
 * spend land together. Each purchase and each unlock is its own key instead, and the balance
 * is added up from them. Writing the same event twice changes nothing.
 */
export async function accountKey(email: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`coins|${email.trim().toLowerCase()}`));
  return Array.from(new Uint8Array(digest).slice(0, 16), (b) => b.toString(16).padStart(2, "0")).join("");
}

export interface CoinAccount {
  coins: number;
  skins: string[];
}

export async function readCoins(env: Env, account: string): Promise<CoinAccount> {
  const prefix = `${COINS_PREFIX}${account}:`;
  let coins = 0;
  const skins: string[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.AMP_DEV.list({ prefix, limit: 1000, cursor });
    for (const key of page.keys) {
      const [kind, id] = key.name.slice(prefix.length).split(":");
      const n = Number((key.metadata as { n?: unknown } | undefined)?.n);
      if (!Number.isFinite(n)) continue;
      if (kind === "buy") coins += n;
      else if (kind === "skin") {
        coins -= n;
        skins.push(id);
      } else if (kind === "spend") coins -= n;
    }
    cursor = page.cursor || undefined;
  } while (cursor);
  return { coins: Math.max(0, coins), skins };
}

/**
 * Records a paid coin pack from a Stripe Checkout Session. Returns the coins it added, or 0
 * when the session is not a paid coin pack. The count comes from the price list, never from
 * the session, and the amount paid has to match it.
 */
export async function creditCoins(env: Env, session: Record<string, unknown>): Promise<number> {
  const meta = (session.metadata ?? {}) as { pack?: unknown; account?: unknown };
  const pack = packOfCoins(meta.pack);
  const id = typeof session.id === "string" ? session.id : "";
  const account = typeof meta.account === "string" && /^[0-9a-f]{32}$/.test(meta.account) ? meta.account : "";
  if (!pack || !account || !/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) return 0;
  if (session.payment_status !== "paid" || session.amount_subtotal !== pack.cents) return 0;
  await env.AMP_DEV.put(`${COINS_PREFIX}${account}:buy:${id}`, JSON.stringify({ at: Date.now(), pack: pack.id, cents: pack.cents }), {
    metadata: { n: pack.coins },
  });
  return pack.coins;
}

export async function recordSkin(env: Env, account: string, skin: string, paid: number): Promise<void> {
  await env.AMP_DEV.put(`${COINS_PREFIX}${account}:skin:${skin}`, JSON.stringify({ at: Date.now(), price: unlockPrice(skin) }), {
    metadata: { n: paid },
  });
}

/** A spend that leaves nothing behind to own, such as a battery recharge. */
export async function recordSpend(env: Env, account: string, what: string, paid: number): Promise<void> {
  if (paid <= 0) return;
  await env.AMP_DEV.put(`${COINS_PREFIX}${account}:spend:${crypto.randomUUID()}`, JSON.stringify({ at: Date.now(), what }), {
    metadata: { n: paid },
  });
}
