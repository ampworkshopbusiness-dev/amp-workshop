import { solve } from "./captcha";

/**
 * The public half of the suggestion box.
 *
 * The owner half lives in `src/dev/store.ts`, because that one needs the panel
 * session and this one must not have it: this endpoint is the only part of the
 * site a stranger can write to without holding anything.
 */

/** The kinds the form offers live in `copy.suggest.kinds`; the server keeps its own
 *  list of accepted ids in `functions/api/suggestions.ts`. */
export interface SuggestionDraft {
  kind: string;
  page: string;
  text: string;
  email: string;
  /** The honeypot. A person never fills it; a form-filler does. */
  website: string;
}

export interface SubmitResult {
  ok: boolean;
  error?: string;
  /** True when the endpoint is not there at all - a local build, not a live site. */
  offline?: boolean;
}

export async function submitSuggestion(draft: SuggestionDraft): Promise<SubmitResult> {
  let token = "";
  try {
    token = await solve("suggest", 15_000);
  } catch {
    token = "";
  }
  try {
    const res = await fetch("/api/suggestions", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ ...draft, turnstile: token }),
    });
    const text = await res.text();
    let body: { error?: string } = {};
    try {
      body = text ? (JSON.parse(text) as { error?: string }) : {};
    } catch {
      body = { error: text.slice(0, 200) };
    }
    if (res.ok) return { ok: true };
    return { ok: false, error: body.error ?? `That didn't send (${res.status}).` };
  } catch {
    return { ok: false, error: "Couldn't reach the server. Check your connection and try again." };
  }
}
