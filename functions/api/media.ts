import { MEDIA_PREFIX, allowed, denied, json, noToken, readJson, type Env } from "../lib";

/**
 * Photo upload, held in KV rather than R2.
 *
 * R2 needs enabling in the dashboard before a single object can land there, and
 * the point of this panel is to work from a phone with nothing else open. A KV
 * value holds 25 MB and the client re-encodes to 1600px JPEG first, so a real
 * photo fits with room to spare. Swapping the store to R2 later means changing
 * this file and one binding.
 */
const MAX_BYTES = 4_000_000; // decoded photo ceiling
const MIME: Record<string, string> = {
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();

  const body = await readJson<{ data?: string; name?: string }>(request);
  const match = /^data:([\w/+-]+);base64,(.+)$/s.exec(body.data ?? "");
  if (!match) return json({ error: "Expected a base64 image data URL." }, 400);

  const mime = match[1];
  if (!Object.values(MIME).includes(mime)) {
    return json({ error: "Send a JPEG, PNG, WebP or GIF - not that type." }, 400);
  }
  const bytes = Math.floor((match[2].length * 3) / 4);
  if (bytes > MAX_BYTES) {
    return json({ error: `That's about ${(bytes / 1_048_576).toFixed(1)} MB. Pick a smaller shot.` }, 413);
  }

  const safe = (body.name ?? "photo").replace(/[^\w.-]/g, "").slice(0, 48) || "photo";
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}-${safe}`;
  await env.AMP_DEV.put(`${MEDIA_PREFIX}${key}`, JSON.stringify({ mime, data: match[2] }));

  return json({ key, url: `/media/${key}`, bytes, mime }, 200, { "cache-control": "no-store" });
};

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.DEV_TOKEN) return noToken();
  if (!(await allowed(request, env))) return denied();
  // Listing what's been uploaded, so an orphaned file can be found and reused.
  const keys = Object.keys(MIME);
  return json({ extensions: keys, note: "Uploads are served from /media/<key>." }, 200, {
    "cache-control": "no-store",
  });
};
