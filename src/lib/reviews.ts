import { solve } from "./captcha";
import type { SubmitResult } from "./suggestions";

/**
 * The public half of the review box.
 *
 * Same split as suggestions: the owner half lives in `src/dev/store.ts` because it
 * needs the panel session, and this one must not have it. A review submitted here
 * is held for approval - it is never rendered on the site on its own.
 */

export interface ReviewDraft {
  name: string;
  rating: number;
  text: string;
  subject: string;
  email: string;
  /** The honeypot. A person never fills it; a form-filler does. */
  website: string;
}

export async function submitReview(draft: ReviewDraft): Promise<SubmitResult> {
  let token = "";
  try {
    token = await solve("review", 15_000);
  } catch {
    token = "";
  }
  try {
    const res = await fetch("/api/reviews", {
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