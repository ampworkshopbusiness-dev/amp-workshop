import { tellOwner } from "../alert";
import {
  LEAD_PHOTO_PREFIX,
  LEAD_PREFIX,
  LEAD_TTL_S,
  captchaConfigured,
  captchaDenied,
  captchaOk,
  clientKey,
  clipText,
  allowed,
  denied,
  gated,
  json,
  readJson,
  throttle,
  type Env,
} from "../lib";

/**
 * A repair enquiry, stored where the panel can read it.
 *
 * `LeadForm` used to post to `VITE_LEAD_ENDPOINT` or fall back to a `mailto:`. Both are
 * still supported, but this endpoint is the default because it makes the enquiry a row
 * in the Log tab rather than an email that depends on the visitor having a mail client.
 *
 * Public and unauthenticated, so it gets the same two guards as the other public
 * writes: Turnstile when configured, and a per-address budget either way. A lead is a
 * potential order, which is exactly why it must not be free to flood.
 */
interface Lead {
  id: string;
  at: number;
  contact: string;
  bike: string;
  zip: string;
  message: string;
  page: string;
  symptomId: string;
  suspectId: string;
  /**
   * What the page already knew, in words: the sentence the rider typed, the symptom
   * they picked, the safety stop they hit, the distance the coverage check measured.
   * `symptomId` and `suspectId` name that state but a person reading an inbox cannot
   * resolve an id, so without this line the pre-triage is lost the moment the enquiry
   * stops going through `mailto:`.
   */
  context: string;
  photo?: true;
  status: "new";
}

const clean = (value: unknown, max: number) => clipText(value, max).trim();
/** About 1.5 MB of picture. The form sends a fifth of that. */
const PHOTO_MAX = 2_000_000;
const emailish = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export const onRequestPost: PagesFunction<Env> = async (ctx) => {
  const { request, env } = ctx;
  let body: {
    contact?: unknown;
    bike?: unknown;
    zip?: unknown;
    message?: unknown;
    page?: unknown;
    symptomId?: unknown;
    suspectId?: unknown;
    context?: unknown;
    photo?: unknown;
    turnstile?: unknown;
  } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return json({ error: "Send a JSON body." }, 400);
  }

  if (captchaConfigured(env) && !(await captchaOk(request, env, body.turnstile))) {
    return captchaDenied();
  }
  const room = await throttle(env, `lead:${await clientKey(request, "lead")}`, 12, 60 * 60);
  if (!room.allowed) return gated(room.retryAfter);

  const contact = clean(body.contact, 160);
  if (!contact || (!emailish.test(contact) && contact.replace(/\D/g, "").length < 7)) {
    return json({ error: "Add an email address or a phone number I can reply to." }, 400);
  }

  /* A photo that is too big or not a JPEG is dropped: the enquiry matters more than its picture. */
  const sent = typeof body.photo === "string" && body.photo.length < PHOTO_MAX ? body.photo : "";
  const photo = /^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]+=*)$/.exec(sent)?.[1] ?? "";

  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const lead: Lead = {
    id,
    at: Date.now(),
    contact,
    bike: clean(body.bike, 120),
    zip: clean(body.zip, 20),
    message: clean(body.message, 2000),
    page: clean(body.page, 160),
    symptomId: clean(body.symptomId, 80),
    suspectId: clean(body.suspectId, 80),
    context: clean(body.context, 600),
    ...(photo ? { photo: true as const } : {}),
    status: "new",
  };

  if (photo) await env.AMP_DEV.put(LEAD_PHOTO_PREFIX + id, photo, { expirationTtl: LEAD_TTL_S });
  await env.AMP_DEV.put(LEAD_PREFIX + id, JSON.stringify(lead), { expirationTtl: LEAD_TTL_S });
  tellOwner(ctx, "", "New request", [["Contact", lead.contact], ["Bike", lead.bike], ["ZIP", lead.zip], ["Message", lead.message], ["About", lead.context], ...(photo ? [["Photo", "Open it on /dev, under Requests"] as [string, string]] : [])]);
  return json({ ok: true, id }, 200, { "cache-control": "no-store" });
};

/** One rider's photo, for the owner's panel only. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!(await allowed(request, env))) return denied();
  const id = new URL(request.url).searchParams.get("photo") ?? "";
  const raw = /^[a-z0-9]{6,24}$/.test(id) ? await env.AMP_DEV.get(LEAD_PHOTO_PREFIX + id, "text") : null;
  if (!raw) return json({ error: "No photo." }, 404);
  return new Response(Uint8Array.from(atob(raw), (c) => c.charCodeAt(0)), {
    headers: { "content-type": "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff" },
  });
};
