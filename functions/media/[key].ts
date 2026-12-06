import { MEDIA_PREFIX, type Env } from "../lib";

/**
 * Serves an uploaded photo at a public, cache-friendly URL.
 *
 * Keys carry a timestamp and a random suffix, so a filename never changes once a
 * page points at it - which is what makes a year of `max-age` safe here.
 */
/**
 * Raster types only, chosen here rather than trusted from the stored record.
 *
 * The upload path checks the data URL starts with `image/`, and `image/svg+xml` passes
 * that test - but an SVG served from this origin, inline, can carry a script. Whitelisting
 * at the byte-serving edge is the layer that actually has to hold, because that's where a
 * record written before the check existed, or one edited straight into the namespace, lands.
 */
const SERVEABLE: Record<string, string> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
  "image/gif": "image/gif",
};

export const onRequestGet: PagesFunction<Env> = async ({ params, env }) => {
  const key = String(params.key ?? "");
  if (!/^[\w.-]{6,120}$/.test(key)) return new Response("Not found", { status: 404 });

  const raw = await env.AMP_DEV.get(`${MEDIA_PREFIX}${key}`, "text", 300);
  if (!raw) return new Response("Not found", { status: 404 });

  let mime = "image/jpeg";
  let data = "";
  try {
    const parsed = JSON.parse(raw) as { mime?: string; data?: string };
    mime = SERVEABLE[parsed.mime ?? ""] ?? "image/jpeg";
    data = parsed.data ?? "";
  } catch {
    return new Response("Bad stored value", { status: 500 });
  }

  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);

  return new Response(bytes, {
    headers: {
      "content-type": mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
};
