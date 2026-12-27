import { packOfCoins, unlockPrice } from "../../src/config/coins";
import { RECHARGE_COINS } from "../../src/config/parts";
import { accountKey, creditCoins, readCoins, recordSkin, recordSpend, type CoinAccount } from "../coins";
import { DEVICE_RE, syncPocket } from "../pocket";
import {
  MEMBER_SESSION_RE,
  captchaConfigured,
  captchaDenied,
  captchaOk,
  clientKey,
  gated,
  googleConfigured,
  isOwner,
  json,
  readGUser,
  readJson,
  throttle,
  validSession,
  type Env,
} from "../lib";
import { stripeRequest } from "../stripe";

/**
 * The signed-in rider's coins: read the balance, buy a pack, unlock a skin or a part, recharge.
 * The owner's dev password (the sandbox code in the ride) opens everything for that session.
 *
 * An account here is a Google-verified address and nothing else. Skins are paint in a game,
 * so the coins a rider says they picked up on the road are taken at their word; the coins
 * they paid for are not.
 */
const NO_STORE = { "cache-control": "no-store" };
const SIGN_IN = "Sign in with Google first, so your coins are kept with your account.";

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const user = await readGUser(request, env);
  const base = { open: Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET), google: googleConfigured(env) };
  const dev = await validSession(request, env);
  if (!user) return json({ ...base, signedIn: false, unlimited: dev, coins: 0, skins: [] }, 200, NO_STORE);

  const account = await accountKey(user.email);
  const out: CoinAccount = await readCoins(env, account);
  const session = new URL(request.url).searchParams.get("session_id") ?? "";
  if (MEMBER_SESSION_RE.test(session)) {
    /* Back from Stripe. The webhook records the same purchase under the same key, so
       whichever arrives first counts and the other changes nothing. */
    const seen = await env.AMP_DEV.list({ prefix: `coins:${account}:buy:${session}`, limit: 1 });
    const paid = await stripeRequest<Record<string, unknown>>(env, "GET", `checkout/sessions/${session}`);
    const mine = (paid.data?.metadata as { account?: unknown } | undefined)?.account === account;
    if (paid.ok && paid.data && mine) {
      const added = await creditCoins(env, paid.data);
      if (!seen.keys.length) out.coins += added;
    }
  }
  /* `who` tells the page whose coins these are. It is a one-way code, not an address. */
  return json({ ...base, signedIn: true, who: account.slice(0, 12), unlimited: dev || isOwner(env, user.email), ...out }, 200, NO_STORE);
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const user = await readGUser(request, env);
  if (!user) return json({ error: SIGN_IN }, 401, NO_STORE);
  let body: { action?: unknown; pack?: unknown; skin?: unknown; earned?: unknown; turnstile?: unknown; device?: unknown; pocket?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  /* Keeping the pocket in step happens in the background, so it has its own allowance. */
  const what = body.action === "sync" ? "pocket" : "coins";
  const room = await throttle(env, `${what}:${await clientKey(request, what)}`, body.action === "sync" ? 80 : 40, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);
  const account = await accountKey(user.email);
  if (body.action === "sync") {
    if (typeof body.device !== "string" || !DEVICE_RE.test(body.device)) return json({ error: "Unknown device." }, 400);
    const total = await syncPocket(env, account, body.device, body.pocket);
    return total ? json(total, 200, NO_STORE) : json({ error: "Too many devices." }, 409, NO_STORE);
  }
  const unlimited = isOwner(env, user.email) || (await validSession(request, env));
  const open = Boolean(env.STRIPE_SECRET_KEY && env.STRIPE_WEBHOOK_SECRET);
  /** Coins the rider says they picked up on the road, up to the price. */
  const earnedFor = (price: number) => {
    const claimed = Number(body.earned);
    return Number.isFinite(claimed) ? Math.min(price, Math.max(0, Math.floor(claimed))) : 0;
  };

  if (body.action === "recharge") {
    const now = await readCoins(env, account);
    const owed = unlimited ? 0 : RECHARGE_COINS - earnedFor(RECHARGE_COINS);
    if (now.coins < owed) return json({ error: `You need ${owed - now.coins} more coins.` }, 402, NO_STORE);
    await recordSpend(env, account, "recharge", owed);
    now.coins -= owed;
    return json({ open, google: true, signedIn: true, unlimited, ...now }, 200, NO_STORE);
  }

  if (body.action === "unlock") {
    const skin = typeof body.skin === "string" ? body.skin : "";
    const price = unlockPrice(skin);
    if (price === undefined) return json({ error: "There is nothing to unlock under that name." }, 400);
    const now = await readCoins(env, account);
    if (!now.skins.includes(skin)) {
      const owed = unlimited ? 0 : price - earnedFor(price);
      if (now.coins < owed) return json({ error: `You need ${owed - now.coins} more coins.` }, 402, NO_STORE);
      await recordSkin(env, account, skin, owed);
      now.coins -= owed;
      now.skins.push(skin);
    }
    return json({ open, google: true, signedIn: true, unlimited, ...now }, 200, NO_STORE);
  }

  if (body.action !== "buy") return json({ error: "Unknown action." }, 400);
  const pack = packOfCoins(body.pack);
  if (!pack) return json({ error: "Pick a coin pack." }, 400);
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) return json({ error: "Coin packs aren't on sale yet." }, 503);
  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) return captchaDenied();

  const origin = new URL(request.url).origin;
  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(pack.cents),
    "line_items[0][price_data][product_data][name]": `${pack.coins.toLocaleString("en-US")} ride coins`,
    customer_email: user.email,
    "metadata[pack]": pack.id,
    "metadata[account]": account,
    success_url: `${origin}/labs/?lab=build&coins={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/labs/?lab=build`,
  });
  const out = await stripeRequest<{ url?: string }>(env, "POST", "checkout/sessions", form);
  if (!out.ok || !out.data?.url) return json({ error: "Stripe refused the checkout. Try again in a minute." }, 502);
  return json({ url: out.data.url }, 200, NO_STORE);
};
