import { captchaConfigured, solve } from "./captcha";

/** One symptom guide the site already publishes, chosen by the server's model. */
export interface AiMatch {
  slug: string;
  confidence: number;
}

const ENDPOINT = "/api/guess";
/* Shorter than a form's 12s wait: an unanswered challenge here means the page says
   nothing, which is the state it is already in - not a submission the rider lost. */
const SOLVE_MS = 8_000;
/* The guess is a bonus, so a slow model must never leave a rider holding a spinner. */
const FETCH_MS = 4_000;

/**
 * Resolves to null on every failure - no widget, no token, no route, no answer, timeout -
 * because the caller's only handling for this is to stay quiet. Never throws or rejects.
 */
export async function aiGuess(sentence: string): Promise<AiMatch[] | null> {
  try {
    /* Coerced rather than trusted, because nothing upstream can turn a throw into a message.
       Capped at 200 characters, the same limit the server enforces, so a long sentence still
       gets its guess instead of a 400. */
    const text = String(sentence ?? "").trim().slice(0, 200);
    if (!text || !captchaConfigured()) return null;
    const token = await solve("guess", SOLVE_MS);
    /* With no site key this build can never produce a token, and the endpoint fails closed. */
    return token ? await post(text, token) : null;
  } catch {
    return null;
  }
}

async function post(sentence: string, token: string): Promise<AiMatch[] | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), FETCH_MS);
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      /* A guess is anonymous: same-origin defaults would ship the session cookie and the
         page URL along with a sentence nobody asked us to file. */
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ sentence, token }),
      signal: ctrl.signal,
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { ok?: unknown; matches?: unknown } | null;
    if (!body || body.ok !== true || !Array.isArray(body.matches)) return null;
    const matches = body.matches.filter(isMatch);
    return matches.length ? matches : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Anything the model returned that is not a usable slug is dropped instead of trusted. */
function isMatch(entry: unknown): entry is AiMatch {
  if (!entry || typeof entry !== "object") return false;
  const m = entry as Partial<AiMatch>;
  return typeof m.slug === "string" && m.slug.length > 0 && Number.isFinite(m.confidence);
}
