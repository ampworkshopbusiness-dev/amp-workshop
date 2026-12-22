import { VIDEO_CALL_CENTS, VIDEO_CALL_MAX_HOURS } from "../../src/config/videoCall";
import { captchaConfigured, captchaDenied, captchaOk, clientKey, gated, json, readJson, throttle, type Env } from "../lib";
import { stripeRequest } from "../stripe";

/**
 * Pays for a video diagnosis call the shop has already agreed to. The price is the server's own
 * and the rider picks the hours on Stripe's page. The webhook writes the payment to the Log.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  let body: { turnstile?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_WEBHOOK_SECRET) {
    return json({ error: "Online payment isn't open yet. Reply to my message and we'll sort it out." }, 503);
  }
  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) return captchaDenied();
  const room = await throttle(env, `video:${await clientKey(request, "video")}`, 12, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);

  const origin = new URL(request.url).origin;
  const form = new URLSearchParams({
    mode: "payment",
    "line_items[0][quantity]": "1",
    "line_items[0][adjustable_quantity][enabled]": "true",
    "line_items[0][adjustable_quantity][minimum]": "1",
    "line_items[0][adjustable_quantity][maximum]": String(VIDEO_CALL_MAX_HOURS),
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(VIDEO_CALL_CENTS),
    "line_items[0][price_data][product_data][name]": "Video diagnosis call, 1 hour",
    "metadata[kind]": "video_call",
    success_url: `${origin}/requests/?paid=video`,
    cancel_url: `${origin}/requests/?pay=video`,
  });
  const out = await stripeRequest<{ url?: string }>(env, "POST", "checkout/sessions", form);
  if (!out.ok || !out.data?.url) return json({ error: "Stripe refused the checkout. Try again in a minute." }, 502);
  return json({ url: out.data.url }, 200, { "cache-control": "no-store" });
};
