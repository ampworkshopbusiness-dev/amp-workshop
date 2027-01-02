import { SUB_PREFIX, hmacHex, type Env } from "./lib";
import { GIFT_SUB, giftRuns } from "./gifts";
import { getSubscription } from "./stripe";

/**
 * The code that opens the looks and skins in the garage. Every paid membership has its own, worked
 * out from the subscription so the email, the account page and the garage all show the same one.
 */
const LOOKS_PREFIX = "looks:";
/** The shop's own code. It opens looks and skins only, never the guides or the discounts. */
const SHOP_CODE = "ILOVEYOU";
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const ACTIVE = new Set(["active", "trialing", "past_due"]);

export async function looksCode(env: Env, sub: string): Promise<string> {
  if (!env.MEMBER_TOKEN || !sub) return "";
  const hex = await hmacHex("looks:" + env.MEMBER_TOKEN, sub);
  let code = "";
  for (let i = 0; i < 8; i++) code += LETTERS[parseInt(hex.slice(i * 4, i * 4 + 4), 16) % LETTERS.length];
  if ((await env.AMP_DEV.get(LOOKS_PREFIX + code, "text")) !== sub) await env.AMP_DEV.put(LOOKS_PREFIX + code, sub);
  return code;
}

/** True for the shop's code, and for a member's code while that membership is still paid for. */
export async function looksOpen(env: Env, input: unknown): Promise<boolean> {
  const code = typeof input === "string" ? input.slice(0, 40).toUpperCase().replace(/[^A-Z0-9]/g, "") : "";
  if (code === SHOP_CODE) return true;
  if (code.length !== 8) return false;
  const sub = await env.AMP_DEV.get(LOOKS_PREFIX + code, "text");
  if (!sub) return false;
  if (sub.startsWith(GIFT_SUB)) return giftRuns(env, sub);
  const live = await getSubscription(env, sub);
  if (live.ok && live.data) return ACTIVE.has(String(live.data.status ?? ""));
  /* Stripe can't be reached: go by what its last message said. */
  const saved = await env.AMP_DEV.get(SUB_PREFIX + sub, "text");
  try {
    return ACTIVE.has(String((JSON.parse(saved ?? "{}") as { status?: unknown }).status ?? ""));
  } catch {
    return false;
  }
}
