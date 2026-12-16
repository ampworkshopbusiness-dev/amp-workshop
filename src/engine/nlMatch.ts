/**
 * Reading a sentence, not a menu.
 *
 * A rider arrives with "my talaria makes a strange noise when I brake", which shares
 * no words with the authored title "Brakes squeal, squeak, or tick and rub all the
 * time". This scores free text against the corpus the site already carries - titles,
 * guide heads, suspect names, category taglines - and returns the paths whose
 * vocabulary the sentence actually touched, with the suspects inside each one.
 *
 * Two things it deliberately does not do:
 *
 * It does not call a model or an API. Everything is word overlap against content the
 * owner wrote, so the same sentence always gives the same answer, and a wrong answer
 * is a wording problem in `src/data/symptoms` rather than an opaque score from
 * somebody else's server. It also fits inside the bundle, which matters because the
 * page is read on a phone with one bar of signal.
 *
 * It does not pretend a sentence is evidence. `rank` in `diagnose.ts` moves because of
 * tests the rider performed; this moves because of words. So the percentages here are
 * *fit* - how well the sentence lands on a path, times how commonly each suspect causes
 * that path before any tests. Both are labelled as such in the UI, and both exist to be
 * replaced by the guided checks one click away.
 */

import { symptoms } from "../data";
import { categoryById } from "../data/categories";
import type { Cause, CategoryId, Symptom } from "../data/types";

/* ------------------------------------------------------------ word handling */

/** Filler a rider types that says nothing about the machine. */
const STOP = new Set(
  `about after again against also any because been before being between both but came come
   could does doing done down each even every few find first from get got had has have he her
   here him his how into its just like little made make many may might more most much must my
   near none not now off often once only onto other our out over really same seem she some such
   than that the their them then there these they thing think this those though through too up
   upon us very was way well were what when where which while will with within would you your`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Singular-ish form used for both sides of every comparison, so the word lists below
 * can be authored the way they read ("noise", "brake") rather than as stems.
 */
function canon(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

/**
 * Word-form families. `canon` cannot reach a doubled consonant ("rub" vs "rubb" from
 * "rubbing") or a gerund that loses more than a suffix, so a term also counts as a hit
 * when one form simply starts with the other. Worth less than an exact match, because a
 * rider who writes "clicking" means it more precisely than one who writes "weird thing".
 */
function related(a: string, b: string): boolean {
  if (a.length < 3 || b.length < 3) return false;
  return a.startsWith(b) || b.startsWith(a);
}

function tokens(text: string): string[] {
  const found = text.toLowerCase().replace(/['’]/g, "").match(/[a-z][a-z0-9]+/g);
  if (!found) return [];
  return found.filter((w) => w.length > 2 && !STOP.has(w)).map(canon);
}

/** term -> times it appears, which is how a repeated word earns a little more. */
function lex(text: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const w of tokens(text)) out.set(w, (out.get(w) ?? 0) + 1);
  return out;
}

/**
 * The rider's words for a fault the guides name with a different word, plus the
 * irregular forms `canon` cannot collapse. Every value is vocabulary the corpus
 * genuinely contains - this table bridges phrasing, it adds no knowledge.
 */
const BRIDGE: Record<string, string[]> = {
  die: ["power", "start"],
  died: ["power", "start"],
  dying: ["power"],
  dead: ["power", "start"],
  start: ["power", "ignition"],
  power: ["assist", "motor", "start"],
  noise: ["click", "grind", "whine", "squeal", "squeak", "rub", "tick", "creak", "knock", "rattle"],
  sound: ["click", "grind", "whine", "squeal", "rattle"],
  weird: ["noise", "behav", "odd"],
  strange: ["noise", "behav", "odd"],
  funny: ["noise"],
  odd: ["noise"],
  thing: ["noise"],
  squeez: ["brake", "lever"],
  squeeze: ["brake", "lever"],
  lever: ["brake"],
  handlebar: ["bar", "steer", "grip"],
  screen: ["display", "code"],
  monitor: ["display", "code"],
  beep: ["code"],
  error: ["code", "fault"],
  fault: ["code"],
  plug: ["connector", "socket", "charg"],
  socket: ["connector", "port"],
  wire: ["connector", "harness"],
  drain: ["range", "battery", "empty"],
  range: ["far", "mile"],
  mile: ["far", "range"],
  hot: ["heat", "temp", "thermal"],
  overheat: ["heat", "temp", "cut"],
  smell: ["burn", "heat"],
  burnt: ["heat", "short"],
  smoke: ["burn", "heat", "short"],
  spark: ["short", "connector", "burn"],
  jerk: ["surge", "lag", "lurch", "cut"],
  surge: ["lag", "jerk", "engag"],
  lurch: ["surge", "lag", "assist"],
  stutter: ["lag", "cut", "jerk"],
  shak: ["wobbl", "vibrat"],
  shake: ["wobbl", "vibrat"],
  wobble: ["shak", "steer", "vibrat"],
  vibrat: ["shak", "wobbl"],
  spongy: ["soft", "lever", "brake"],
  soft: ["spong", "sink", "lever"],
  slide: ["skid", "lock"],
  skid: ["lock", "brake"],
  stop: ["brake", "cut", "die"],
  stuck: ["jam", "seiz", "stiff"],
  stiff: ["sticky", "seiz", "drag"],
  creak: ["crack", "knock", "bearing"],
  crack: ["creak", "knock", "frame"],
  slip: ["skipping", "chain", "clutch"],
  skip: ["slip", "chain", "gear"],
  gear: ["shift", "chain", "cassette"],
  chain: ["sprocket", "gear", "skipping"],
  tire: ["wheel", "pressure", "punctur"],
  wheel: ["hub", "motor", "tire", "spoke"],
  fork: ["suspension", "travel", "shock"],
  shock: ["suspension", "travel", "bottom"],
  suspension: ["fork", "shock", "travel"],
  app: ["bluetooth", "connect", "controller"],
  bluetooth: ["app", "pair", "connect"],
  slow: ["power", "assist", "drag"],
  weak: ["power", "assist", "sag"],
  full: ["charg", "percent", "volt"],
  percent: ["charg", "battery"],
  kick: ["surge", "assist", "engag"],
  turn: ["assist", "power", "start"],
};

/** A part the rider can name without naming a fault - routes to a category, never a cause. */
const PART_TO_CATEGORY: Record<string, CategoryId[]> = {
  battery: ["battery"],
  pack: ["battery"],
  charger: ["battery"],
  volt: ["battery"],
  amp: ["battery"],
  watt: ["battery"],
  range: ["battery"],
  brake: ["brakes"],
  disc: ["brakes"],
  rotor: ["brakes"],
  pad: ["brakes"],
  lever: ["brakes"],
  fluid: ["brakes"],
  motor: ["motor"],
  hub: ["motor"],
  tire: ["drivetrain", "suspension"],
  tube: ["drivetrain"],
  chain: ["drivetrain"],
  cassette: ["drivetrain"],
  pedal: ["drivetrain"],
  shifter: ["drivetrain"],
  crank: ["drivetrain"],
  display: ["display"],
  screen: ["display"],
  speedometer: ["display"],
  code: ["display"],
  wire: ["electrical"],
  connector: ["electrical"],
  fuse: ["electrical"],
  switch: ["electrical"],
  plug: ["electrical"],
  controller: ["controller"],
  tune: ["controller"],
  fork: ["suspension"],
  shock: ["suspension"],
  handlebar: ["suspension"],
  headset: ["suspension"],
  stem: ["suspension"],
};

/** Anything that says "do not ride this", whatever path it lands on. */
const URGENT = ["smoke", "burn", "spark", "fire", "melt", "shock", "zapp", "splice"];

const bridgeMap = new Map(Object.entries(BRIDGE).map(([k, v]) => [canon(k), v.map(canon)]));
const partMap = new Map(Object.entries(PART_TO_CATEGORY).map(([k, v]) => [canon(k), v]));
const urgentSet = new Set(URGENT.map(canon));

/**
 * The sentence as weighted terms: a word the rider actually wrote is worth 1, a word
 * reached through `BRIDGE` is worth a little over half, so a sentence that says
 * "clicking" outranks one that says "weird sound" without the first one being useless.
 */
function queryTerms(text: string): Map<string, number> {
  const terms = new Map<string, number>();
  for (const raw of tokens(text)) terms.set(raw, Math.max(terms.get(raw) ?? 0, 1));
  for (const [raw, w] of [...terms]) {
    for (const b of bridgeMap.get(raw) ?? []) {
      if (b === raw) continue;
      terms.set(b, Math.max(terms.get(b) ?? 0, w * 0.55));
    }
  }
  return terms;
}

/* ------------------------------------------------------------- path scoring */

interface Field {
  weight: number;
  terms: Map<string, number>;
}

/** Field weights: words a rider would recognise beat the prose underneath them. */
function fields(s: Symptom): Field[] {
  const cat = categoryById.get(s.categoryId);
  return [
    { weight: 3, terms: lex(s.title) },
    { weight: 2.2, terms: lex(s.guideTitle) },
    { weight: 2, terms: lex(s.causes.map((c) => c.name).join(" ")) },
    { weight: 1.5, terms: lex(s.blurb) },
    { weight: 0.9, terms: lex(s.causes.map((c) => c.summary).join(" ")) },
    { weight: 0.8, terms: lex(s.guideIntro) },
    { weight: 0.6, terms: lex(`${cat?.name ?? ""} ${cat?.tagline ?? ""}`) },
    { weight: 0.4, terms: lex(s.causes.flatMap((c) => c.fix?.parts.map((p) => p.name) ?? []).join(" ")) },
  ];
}

/** A suspect's own wording, which is what moves it above its siblings in the path. */
function causeFields(c: Cause): Field[] {
  return [
    { weight: 2.4, terms: lex(c.name) },
    { weight: 1.2, terms: lex(c.summary) },
    { weight: 0.5, terms: lex(c.explanation.slice(0, 400)) },
    { weight: 0.4, terms: lex((c.fix?.parts ?? []).map((p) => p.name).join(" ")) },
  ];
}

/** An exact form match pays fully; a word family pays 70% of what it would. */
function hit(field: Field, term: string, weight: number): number {
  const exact = field.terms.get(term);
  if (exact) return field.weight * weight * (1 + Math.min(exact - 1, 2) * 0.25);
  let best = 0;
  for (const [word, n] of field.terms) {
    if (Math.abs(word.length - term.length) > 3) continue;
    if (!related(word, term)) continue;
    best = Math.max(best, n);
  }
  return best ? field.weight * weight * 0.7 * (1 + Math.min(best - 1, 2) * 0.25) : 0;
}

/* ------------------------------------------------------------------ results */

export interface NlCause {
  cause: Cause;
  symptom: Symptom;
  /** 0–1 within the path: authored prior moved by the words that matched. */
  share: number;
  /** Path fit x share - the percentage the card prints. */
  chance: number;
  /** Why this suspect is on the list at all, in the rider's own words. */
  words: string[];
}

export interface NlPath {
  symptom: Symptom;
  /** 0–1 against the best-matching path, so the leader is always 1. */
  fit: number;
  causes: NlCause[];
  /** Terms from the sentence that pulled this path up. */
  words: string[];
}

export interface NlRead {
  paths: NlPath[];
  best: NlPath | null;
  /** Brand names the sentence mentioned, e.g. "Talaria". */
  brands: string[];
  /** The sentence touches something the site treats as stop-riding territory. */
  urgent: boolean;
  /** The words this reading actually used, for the "I heard you" line. */
  heard: string[];
}

/** Under this much overlap a "guess" is a coin flip dressed up as an answer. */
const MIN_SIGNAL = 2.4;
/** A path has to be within this fraction of the leader to be shown at all. */
const PATH_MARGIN = 0.34;

export function readSentence(
  text: string,
  brands: { id: string; name: string }[] = [],
): NlRead {
  const heard = tokens(text);
  const terms = queryTerms(text);
  const clean = text.toLowerCase().replace(/[^a-z0-9]/g, "");
  const brandHits = brands.filter((b) => clean.includes(b.name.toLowerCase().replace(/[^a-z0-9]/g, "")));

  if (!terms.size) return { paths: [], best: null, brands: brandHits.map((b) => b.name), urgent: false, heard };

  const scored = symptoms
    .map((s) => {
      const fs = fields(s);
      let score = 0;
      const touched: string[] = [];
      for (const [term, w] of terms) {
        let got = 0;
        for (const f of fs) got += hit(f, term, w);
        if (got > 0) {
          score += got;
          if (w >= 1) touched.push(term);
        }
        if (partMap.get(term)?.includes(s.categoryId)) score += 1.4;
      }
      return { symptom: s, score, touched };
    })
    .filter((x) => x.score >= MIN_SIGNAL)
    .sort((a, b) => b.score - a.score);

  const leader = scored[0]?.score ?? 1;
  const shown = scored.filter((x) => x.score >= leader * PATH_MARGIN).slice(0, 3);

  const paths: NlPath[] = shown.map(({ symptom, score, touched }) => {
    const raw = symptom.causes.map((c) => {
      const cs = causeFields(c);
      let boost = 0;
      const words: string[] = [];
      for (const [term, w] of terms) {
        let got = 0;
        for (const f of cs) got += hit(f, term, w);
        if (got > 0) {
          boost += got;
          if (w >= 1) words.push(term);
        }
      }
      /* Same shape as `rank` with no answers: the prior gets a floor so the words
         cannot delete a plausible suspect outright. */
      return { cause: c, score: Math.max(0.15, c.prior) + boost, words };
    });
    const total = raw.reduce((n, r) => n + Math.max(0, r.score), 0) || 1;
    const causes: NlCause[] = raw
      .map((r) => ({
        cause: r.cause,
        symptom,
        share: Math.max(0, r.score) / total,
        chance: (score / leader) * (Math.max(0, r.score) / total),
        words: r.words,
      }))
      .sort((a, b) => b.cause.prior - a.cause.prior || b.share - a.share);
    return { symptom, fit: score / leader, causes, words: touched };
  });

  const urgent = heard.some((w) => urgentSet.has(w));
  return { paths, best: paths[0] ?? null, brands: brandHits.map((b) => b.name), urgent, heard };
}

/* ------------------------------------------------ what to do about it, honestly */

export type Advice = "diy" | "try-then-shop" | "shop";

/**
 * Who should hold the wrench.
 *
 * `diyLevel` is the author's judgement of the job and `severity` is the price of
 * getting it wrong, so those two decide it alone - the sentence never tips this.
 * A dangerous or pro-only job is a bench visit whatever was typed; a no-tools job on a
 * cosmetic or minor fault is the rider's afternoon; everything between is "try the
 * cheap test, then come in", which is the honest answer for most of the library.
 */
export function advise(cause: Cause): Advice {
  if (cause.diyLevel === "pro-only" || cause.severity === "dangerous") return "shop";
  if (cause.diyLevel === "intermediate") {
    return cause.severity === "serious" ? "shop" : "try-then-shop";
  }
  if (cause.severity === "serious") return "try-then-shop";
  return "diy";
}
