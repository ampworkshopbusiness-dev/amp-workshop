import { symptoms } from "../../src/data";
import { captchaOk, clientKey, clipText, json, readJson, throttle, type Env } from "../lib";

/**
 * The AI fallback for the sentence matcher.
 *
 * `src/engine/nlMatch.ts` scores a rider's plain-English sentence against the shop's own
 * fault corpus in the browser, which is free and cannot invent anything. When it finds
 * nothing, this route asks a model which of the SAME pages the rider meant. That is the
 * whole job: the answer is a slug, and the slug is checked against the catalogue before it
 * leaves this file. Nothing here generates prose, and nothing here can produce a price, a
 * part, a spec or a torque, because the only thing a caller can get back is an identifier
 * that already names a page the owner wrote.
 *
 * Two things this is not: it is not a chat endpoint (one sentence in, up to three ids out,
 * no conversation), and it is not a storage endpoint (the sentence exists only inside the
 * model call; the sole write is the throttle counter, so the privacy page's promise that a
 * typed sentence is not logged still holds).
 */

/**
 * Cloudflare's decision model, not a chat model. See the note on `askClef` for why.
 *
 * DEPRECATION RISK: Cloudflare retired 24 Workers AI model ids on 2026-11-20 and calls to
 * them now fail with HTTP 410 / error 5028 — `@cf/meta/llama-3.2-1b-instruct` and the other
 * small llama ids are among the dead ones, so ignore any sample from the internet that uses
 * them. This id was checked against the model catalog and the pricing table on 2026-12-16.
 * If Cloudflare retires it the same way, this line plus `askClef`'s `model` selector is the
 * entire change; nothing else in the file is model-specific.
 */
const GUESS_MODEL = "@cf/cloudflare/clef-flash";

/** Above this the request is not a sentence, and long input is the cheapest way to bill us. */
const MAX_SENTENCE = 400;
/**
 * Eight guesses per hour per address, the low end of the range the other public writes use
 * (lead 12, checkout 20, membership 20). A real rider tries a handful of phrasings and then
 * books, so eight is above any honest session while keeping the worst-case billed spend per
 * address to a number that does not matter. Turnstile is what stops a bot; this stops a
 * script that solved one.
 */
const RATE_LIMIT = 8;
const RATE_WINDOW_S = 60 * 60;
/**
 * Below this a page is not being claimed, it is being guessed at. Fifteen options means a
 * model with no idea still hands back a distribution whose flat top is near 1/15, and local
 * runs on 2026-12-16 bore that out: "what are your opening hours" and "how do I book you to
 * come to my house" topped out at 0.13-0.18, while real faults scored 0.38-0.55. The floor
 * sits in that gap because a low-probability page shown as a "possible fault" is exactly the
 * guessing the site's brand promises not to do, and this route only runs when the free
 * matcher already found nothing — a wrong suggestion here is the only thing a rider gets.
 */
const MIN_PROBABILITY = 0.25;
const MAX_MATCHES = 3;
/** The way the model can say "none of these". Dropped by validation, so it never escapes. */
const ABSTAIN = "other";

interface Match {
  slug: string;
  confidence: number;
}

/**
 * One line per symptom page: the words the owner chose, plus the names of the suspects the
 * page actually covers, since "charger light stays red" is authored under a cause name and
 * not under the title.
 *
 * Only these fields go to the model — never `explanation`, `fix`, `costEstUsd` or `timeEst`.
 * That keeps the request at about 2.2k tokens rather than the ~170k the whole corpus would
 * cost, which is the difference between a rounding error on the free allocation and a bill.
 */
const CATALOGUE: Record<string, string> = Object.fromEntries(
  symptoms.map((s) => [
    s.slug,
    `${s.title}. ${s.blurb} Covers: ${s.causes.map((c) => c.name).join(", ")}.`,
  ]),
);

/** The guard that makes a hallucinated id impossible: the catalogue keys are the only ids. */
const KNOWN_SLUGS = new Set(Object.keys(CATALOGUE));

/**
 * What the binding is expected to answer, and nothing more than a claim: every field is
 * optional and every probability is re-checked, because Cloudflare does not guarantee the
 * shape of a model response and a rider must never see an id we did not send.
 */
interface ClefReply {
  answers?: Record<string, { type?: string; probabilities?: Record<string, unknown> } | undefined>;
}

interface GuessEnv extends Env {
  /**
   * Added in the Pages dashboard, never in `.dev.vars`. Absent means the feature is off —
   * which is the state of the site until the owner wires it, and the site must behave
   * exactly as it does today until then. Typed as the one method this route uses rather
   * than the platform's `Ai` class, because that class types `run` against a model list
   * which still carries ids retired on 2026-11-20 and no decision models at all.
   */
  AI?: { run(model: string, inputs: unknown): Promise<ClefReply> };
}

const noStore = { "cache-control": "no-store" };

const badRequest = () => json({ ok: false, reason: "bad-request" }, 400, noStore);
const refuse = (reason: "disabled" | "captcha" | "rate" | "model" | "empty", retryAfter = 0) =>
  json(
    { ok: false, reason },
    200,
    retryAfter > 0 ? { ...noStore, "retry-after": String(retryAfter) } : noStore,
  );

/**
 * Strictly a `choice` question over the real slugs: the option ids ARE the catalogue, so the
 * model's output space cannot contain a page, a price or a sentence we did not supply.
 *
 * A decision model beats a chat model here on the merits, not just on taste. Cloudflare
 * states plainly that a generative model is not guaranteed to return valid JSON, so a chat
 * fallback would be a parse-and-sanitise problem on every request; a `choice` answer is
 * schema-bound at the API and returns a probability per option, which is the 0..1 number the
 * contract asks for. Cloudflare pitches the Clef family at ~100 ms where the chat models it
 * now lists for smaller needs (gemma-4-26b, qwen3.8-27b) take seconds, and at 3,455 neurons
 * per million input tokens the ~2.2k-token prompt costs roughly 8 neurons — `usage.input_tokens`
 * measured 2,304 against the real catalogue — so the free 10,000/day is about 1,200 guesses.
 * The trade-off the docs warn about: constraining the options does not put the right answer
 * in them, which is why `ABSTAIN` exists and why `MIN_PROBABILITY` is applied afterwards.
 */
function askClef(sentence: string): { model: string; state: string; questions: unknown } {
  return {
    model: "clef-flash",
    state: sentence,
    questions: {
      page: {
        type: "choice",
        instructions:
          "A rider has described a problem with their electric bike in plain words. Which one " +
          "repair guide on this shop's site is the closest match to the fault they are " +
          "describing? Judge the symptom they state, not the brand of bike. Use the option " +
          `"${ABSTAIN}" when the sentence is not about a fault, is too vague to place, or fits ` +
          "none of these guides. Answer only with one of the given options: never a price, an " +
          "estimate, a part, a repair step or an explanation of your choice.",
        criteria: { ...CATALOGUE, [ABSTAIN]: "None of the guides above fits this sentence." },
      },
    },
  };
}

export const onRequestPost: PagesFunction<GuessEnv> = async ({ request, env }) => {
  let body: { sentence?: unknown; token?: unknown } = {};
  try {
    body = await readJson<typeof body>(request);
  } catch {
    return badRequest();
  }

  const raw = typeof body.sentence === "string" ? body.sentence.trim() : "";
  if (!raw || raw.length > MAX_SENTENCE) return badRequest();
  // A missing token is a malformed request; a present-but-bad one is a captcha failure.
  if (typeof body.token !== "string" || !body.token) return badRequest();
  const sentence = clipText(raw, MAX_SENTENCE);

  // Before the bot check, so a visitor never solves a challenge for an endpoint that is off,
  // and before the throttle, so a disabled feature costs zero KV writes against the daily
  // 1,000-write allowance the other routes already spend.
  const ai = env.AI;
  if (!ai || typeof ai.run !== "function") return refuse("disabled");

  // Unlike the lead form, this does not wave an unconfigured bot check through. A lead is
  // free to store; every call past this line is metered, so no Turnstile secret means no
  // model call rather than an open and billable one.
  if (!(await captchaOk(request, env, body.token))) return refuse("captcha");

  const room = await throttle(
    env,
    `ai-guess:${await clientKey(request, "ai-guess")}`,
    RATE_LIMIT,
    RATE_WINDOW_S,
  );
  if (!room.allowed) return refuse("rate", room.retryAfter);

  let reply: ClefReply;
  try {
    reply = await ai.run(GUESS_MODEL, askClef(sentence));
  } catch {
    return refuse("model");
  }

  const answer = reply?.answers?.page;
  if (!answer || answer.type !== "choice" || !answer.probabilities) {
    return refuse("model");
  }

  const matches: Match[] = [];
  for (const [slug, value] of Object.entries(answer.probabilities)) {
    // Drops `ABSTAIN` and anything else the model invented, in the same clause.
    if (!KNOWN_SLUGS.has(slug)) continue;
    if (typeof value !== "number" || !Number.isFinite(value) || value < MIN_PROBABILITY) continue;
    // `confidence` is the per-option probability, not the answer's own `confidence` field:
    // that one number describes the whole distribution, and a rider comparing two cards
    // reads these as "how likely is this my fault", which is what the distribution is for.
    matches.push({ slug, confidence: Math.min(1, Math.max(0, value)) });
  }

  matches.sort((a, b) => b.confidence - a.confidence);
  const top = matches.slice(0, MAX_MATCHES).map((m) => ({
    slug: m.slug,
    confidence: Math.round(m.confidence * 1000) / 1000,
  }));

  if (!top.length) return refuse("empty");
  return json({ ok: true, matches: top }, 200, noStore);
};
