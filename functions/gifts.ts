import { accountKey } from "./coins";
import type { Env } from "./lib";

/**
 * A membership the owner gave away from the ride console. It is a date on a Google account and nothing
 * else: no card, no subscription, and Stripe never hears of it. KV drops the key when the time is up.
 */
const GIFT_PREFIX = "gift:member:";
const DAY_MS = 86_400_000;
/** Stands in for a subscription id wherever one is needed, such as the looks code. */
export const GIFT_SUB = "gift:";

async function until(env: Env, account: string): Promise<number> {
  const end = Number(await env.AMP_DEV.get(GIFT_PREFIX + account, "text"));
  return end > Date.now() ? end : 0;
}

/** When a gifted membership runs out, or 0. Only ever ask with an address Google has verified. */
export async function giftedUntil(env: Env, verifiedEmail: string | undefined): Promise<{ end: number; sub: string }> {
  const account = verifiedEmail ? await accountKey(verifiedEmail) : "";
  return { end: account ? await until(env, account) : 0, sub: GIFT_SUB + account };
}
export const giftRuns = async (env: Env, sub: string): Promise<boolean> => (await until(env, sub.slice(GIFT_SUB.length))) > 0;

/** A second gift adds on to the first. */
export async function giftMembership(env: Env, account: string, days: number): Promise<void> {
  const end = ((await until(env, account)) || Date.now()) + days * DAY_MS;
  await env.AMP_DEV.put(GIFT_PREFIX + account, String(end), { expirationTtl: Math.ceil((end - Date.now()) / 1000) });
}
