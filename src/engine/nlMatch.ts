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
import { dangerIn, toEnglish, type Danger } from "./intent";
import { categoryById } from "../data/categories";
import type { Cause, CategoryId, Symptom } from "../data/types";

/* ------------------------------------------------------------ word handling */

/**
 * Filler a rider types that says nothing about the machine.
 *
 * `and`, `are`, `all` and `so` belong here as much as `the` does: they were missing, and
 * one path hit on a title was enough to clear `MIN_SIGNAL`, so "so and" used to render a
 * full power-cuts card off the word "and". Two-letter fillers (`no`, `go`, `it`) never
 * reach this set - `tokens` already drops anything two characters or shorter.
 *
 * The negators and the words that trail them (`dont`, `anymore`, `still`) are here too.
 * `negated` reads the raw sentence and needs them, but once a word has done its reversing
 * it is not evidence about the bike, and leaving it in gave "my brakes dont squeak" a
 * scoring term called `dont`.
 */
const STOP = new Set(
  `about after again against all also and any are because been before being between bike bikes both but
   came come could does doing done down each even every feel feels few find first from get got had has
   have he her here him his how into its just like little made make many may might more most
   much must my near none not now off often once only onto other our out over really same
   seem she some such than that the their them then there these they thing think this those
   though    through too up upon us very was way well were what when where which while will with
   within would you your enough
   aint anymore did dont does doesnt had have isnt longer never none still wasnt were
   without yet`
    .split(/\s+/)
    .filter(Boolean),
);

/**
 * Singular-ish form used for both sides of every comparison, so the word lists below
 * can be authored the way they read ("noise", "brake") rather than as stems.
 *
 * The `-ing` and `-ed` strips are what make an urgent word urgent. This function used to
 * remove only a trailing `s` or `e`, so "smoking" never became "smoke", "burning" never
 * became "burn" and "melted" never became "melt" - a rider describing a burning smell was
 * not flagged stop-riding. Both strips demand a stem of at least four letters, which is
 * what keeps `spring` from collapsing to `spr` and prefix-matching `sprocket`, and `speed`
 * from collapsing to `spee`.
 */
function canon(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length > 3 && w.endsWith("s") && !w.endsWith("ss")) w = w.slice(0, -1);
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  if (w.length > 5 && w.endsWith("ing") && w.length - 3 >= 4) w = w.slice(0, -3);
  else if (w.length > 4 && w.endsWith("ed") && w.length - 2 >= 4) w = w.slice(0, -2);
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

/* ------------------------------------------------------------ typos and slang */

/** Spellings that are real words, so a typo check can never catch them. */
const SLANG: [RegExp, string][] = [
  [/\bbreaks?\b(?=\s+(?:lever|pads?|fluid|rotor|disc|line|light|dont|doesnt|wont|are|is|squeal|squeak|squeek|feel|rub|grind|make|not|stopped|cable)\w*)/g, "brakes"],
  [/\b(?<=(?:my|front|rear|back|the) )breaks?\b(?!\s+(?:off|down|in|when))/g, "brakes"],
  [/\btyre(s?)\b/g, "tire$1"],
  [/\bpeddle|\bpeddal/g, "pedal"],
  [/\bbatts?\b/g, "battery"],
  [/\bspeedo\b/g, "speedometer"],
  [/\bderailer\b/g, "derailleur"],
  [/\b(?:km ?h|kph|kmh|kms?|kilometers?|kilometres?)\b/g, "kilometers"],
];

/** Every word the guides use, and the shorter list a typo may be corrected to. Read once: a word is only ever added by a new guide. */
let words: { known: Set<string>; targets: Map<string, number> } | null = null;
function vocabulary() {
  if (words) return words;
  const known = new Set<string>();
  const targets = new Map<string, number>();
  const read = (text: string, target: boolean) => {
    for (const w of text.toLowerCase().replace(/['’]/g, "").match(/[a-z]{3,}/g) ?? []) {
      known.add(canon(w));
      if (target && w.length > 3 && !STOP.has(w)) targets.set(w, (targets.get(w) ?? 0) + 1);
    }
  };
  for (const s of symptoms) {
    read([s.title, ...(s.say ?? []), ...s.causes.flatMap((c) => [c.name, ...(c.say ?? [])])].join(" "), true);
    read([s.blurb, s.guideTitle, s.guideIntro, ...s.causes.flatMap((c) => [c.summary, c.explanation]), ...s.questions.flatMap((q) => [q.prompt, q.why, ...q.answers.map((a) => a.label)])].join(" "), false);
  }
  for (const w of [...Object.keys(BRIDGE), ...Object.keys(PART_TO_CATEGORY), ...STOP]) known.add(canon(w));
  return (words = { known, targets });
}

/** How many single-letter slips apart two words are, swapped neighbors counting as one. Stops caring past `max`. */
function slips(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let [prev, row] = [[] as number[], Array.from({ length: b.length + 1 }, (_, j) => j)];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], prev[j - 2] + 1);
    }
    [prev, row] = [row, next];
  }
  return row[b.length];
}

/** The sentence with its slang and typos put right. A word the guides already use is never touched. */
export function tidy(text: string): string {
  const { known, targets } = vocabulary();
  let out = toEnglish(text);
  for (const [re, to] of SLANG) out = out.replace(re, to);
  return out.replace(/[a-z]{4,}/g, (w) => {
    if (known.has(canon(w))) return w;
    const max = w.length > 6 ? 2 : 1;
    let [best, score] = [w, max + 1];
    for (const [t, n] of targets) {
      if (t[0] !== w[0]) continue;
      const d = slips(w, t, max) - Math.min(n, 9) / 100;
      if (d < score && d <= max) [best, score] = [t, d];
    }
    return best;
  });
}

/** Tokens of each thing riders say, kept with the list they came from so an edited guide is read again. */
const spoken = new WeakMap<string[], string[][]>();
const thin = new WeakSet<string[]>();
function phrasesOf(say: string[] | undefined): string[][] {
  if (!say) return [];
  let out = spoken.get(say);
  /* "No power" boils down to one common word, so on its own it is only worth something as the whole
     sentence. A phrase that was one word to begin with ("odometer") always counts. */
  if (!out) spoken.set(say, (out = say.flatMap((p) => {
    const t = [...new Set(tokens(p))];
    if (t.length === 1 && p.includes(" ") && /^(power|work|problem|issue|battery|motor|controller)$/.test(t[0])) thin.add(t);
    return t.length ? [t] : [];
  })));
  return out;
}
/** What a sentence scores for containing one of those phrases, in any word order. Longer phrases say more. */
const PHRASE_PAY = [0, 5, 13, 18, 22];
function saidScore(say: string[] | undefined, heard: Set<string>): number {
  let best = 0;
  let hits = 0;
  for (const p of phrasesOf(say)) {
    if (!p.every((w) => heard.has(w)) || (thin.has(p) && heard.size > 1)) continue;
    hits++;
    best = Math.max(best, PHRASE_PAY[Math.min(4, p.length)]);
  }
  return best + Math.min(3, Math.max(0, hits - 1)) * 1.5;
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
  power: ["assist", "motor"],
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
  /* `burn` is here because `canon` cannot reach the irregular past: it strips a trailing -s
     then -e, and "burnt" ends in a t, so it never collapsed to "burn" and `urgentSet` never
     matched it. Counted over 631 fetched rider sentences, "burnt" is the thermal word people
     actually write - `scorched`, `melted` and `swollen` appear in none of them - and not one
     of those sentences raised the banner. `smoke` and `smell` already bridge to `burn`. */
  burnt: ["burn", "heat", "short"],
  smoke: ["burn", "heat", "short"],
  spark: ["short", "connector", "burn"],
  jerk: ["surge", "lag", "lurch", "cut"],
  surge: ["lag", "jerk", "engag"],
  lurch: ["surge", "lag", "assist"],
  stutter: ["lag", "cut", "jerk"],
  shak: ["wobbl", "vibrat", "steer"],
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
  /* Added after reading real failures: "surron stalling issue" and "cutting out on the
     hills" both scored nothing, because no key reached the words the corpus uses. */
  stall: ["power", "cut", "start"],
  cut: ["power", "assist"],
  clunk: ["knock", "rattle", "bearing"],
  /* Negative contractions are kept as terms on purpose (see `NEGATORS`): "wont go" and "cant
     start" are fault statements, and bridging them reaches the power/start vocabulary the
     guides use. `WONT`/`CANT` are out of `STOP` so these entries can fire. */
  wont: ["power", "start", "assist", "cut"],
  cant: ["power", "start", "cut"],
  sluggish: ["slow", "power", "assist", "help"],
  pas: ["assist", "pedal", "sensor"],
  fire: ["burn", "heat", "short", "melt"],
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
  pas: ["motor", "drivetrain"],
  phase: ["motor", "controller"],
  sensor: ["motor", "controller"],
  throttle: ["controller", "motor"],
  bms: ["battery"],
  cell: ["battery"],
  tire: ["wheels"],
  tube: ["wheels"],
  spoke: ["wheels"],
  rim: ["wheels"],
  derailleur: ["drivetrain"],
  headlight: ["electrical"],
  horn: ["electrical"],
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

/**
 * Anything that says "do not ride this", whatever path it lands on.
 *
 * `shock` is deliberately absent. It is also the name of a suspension part, so "my shock is
 * leaking oil" used to raise the stop-riding banner and force the booking form while the
 * fault described was an ordinary service job. It counts as urgent only beside an
 * electrical word - see `CONTEXT_URGENT`.
 */
const URGENT = ["smoke", "burn", "spark", "fire", "melt", "zapp", "splice"];

/** A word that is only dangerous in an electrical setting, plus that setting. */
const CONTEXT_URGENT: Record<string, string[]> = {
  shock: ["battery", "wire", "charger", "plug", "connector", "controller", "fuse", "pack", "current", "cable"],
};

/**
 * Words that reverse whatever comes next. Checked before `STOP`, which drops most of them.
 *
 * Deliberately narrow. "cant", "wont" and "couldnt" are NOT here, because "the bike won't
 * turn on" is not the absence of turning on - it is the single clearest statement of a
 * no-start fault there is, and deleting `turn` from that sentence sent it to the vague
 * "behaves wrong but no part is obviously at fault" path. Only plain negation removes
 * evidence; inability keeps it.
 */
const NEGATORS = new Set([
  "not", "no", "none", "never", "without", "neither", "nor", "hardly", "barely",
  "dont", "doesnt", "didnt", "isnt", "wasnt", "aint",
]);

const bridgeMap = new Map(Object.entries(BRIDGE).map(([k, v]) => [canon(k), v.map(canon)]));
const partMap = new Map(Object.entries(PART_TO_CATEGORY).map(([k, v]) => [canon(k), v]));
const urgentSet = new Set(URGENT.map(canon));
const contextUrgent = new Map(
  Object.entries(CONTEXT_URGENT).map(([k, v]) => [canon(k), new Set(v.map(canon))]),
);

/**
 * The words sitting directly after a negator: "does not squeak", "no power", "won't start".
 *
 * Nothing here used to understand negation at all, so "my brakes dont squeak anymore" came
 * back as a confident brake-noise reading of a fault the rider no longer has. Only the one
 * word immediately after the negator is reversed, because "no power but the brakes are
 * fine" still has to find the brakes.
 */
/**
 * Things a rider means are missing when they put a negator in front of them.
 *
 * "No power" and "no assist" are the commonest way to describe a dead bike, so treating
 * the word after "no" as negated deleted the one word the question was about and the
 * search answered with nothing. A symptom word after a negator ("doesn't squeak", "no
 * noise") is still dropped exactly as before; only the absence of a thing the bike needs
 * counts as a fault in its own right.
 *
 * Stored in `canon` form, because `negated` and `queryTerms` compare canonical tokens.
 */
const LACKED = new Set(
  ["power", "assist", "help", "charge", "charging", "throttle", "brake", "brakes", "start"].map(canon),
);

function negated(text: string): Set<string> {
  const words = text.toLowerCase().replace(/['’]/g, "").match(/[a-z][a-z0-9]+/g) ?? [];
  const out = new Set<string>();
  for (let i = 0; i < words.length - 1; i++) {
    if (!NEGATORS.has(words[i])) continue;
    const next = canon(words[i + 1]);
    if (!LACKED.has(next)) out.add(next);
  }
  return out;
}

/** Parts a rider can name, in `canon` form. Naming the part is a stronger signal than the
 *  incidentals a sentence also carries ("giving", "anymore"), so these earn extra weight. */
const COMPONENT_TERMS = new Set(Object.keys(PART_TO_CATEGORY).map(canon));

/**
 * Behaviour words that describe an actual observation, not a shrug.
 *
 * "Bike feels weird" and "sometimes it stops" used to produce a confident-looking top
 * cause because generic words still reached the corpus through `BRIDGE`. A sentence
 * with no part word and none of these concrete observations is vague: every path is
 * marked weak so the card prints "possible" and asks a follow-up question instead of
 * offering a percentage the words cannot support. `power` alone stays out on purpose -
 * "loses power" does not say where or when, so it also earns a follow-up.
 */
const CONCRETE_BEHAVIOUR = new Set(
  [
    "grind", "grinding", "click", "clicking", "tick", "ticking", "squeal", "squealing",
    "squeak", "squeaking", "rub", "rubbing", "rattle", "rattling", "knock", "knocking",
    "creak", "creaking", "whine", "whining", "hum", "buzz", "heat", "heating", "hot",
    "overheat", "overheating", "thermal", "smoke", "smoking", "fire", "burn", "burning",
    "spark", "sparks", "sparking", "melt", "melting", "cut", "cuts", "cutting", "die",
    "dies", "died", "dead", "stall", "stalls", "stalling", "start", "starts", "crank",
    "charge", "charges", "charging", "charger", "range", "drain", "draining", "sag",
    "volt", "voltage", "amp", "amps", "speed", "slow", "wobble", "wobbling", "shake",
    "shaking", "shakes", "vibrate", "vibrating", "stick", "sticking", "stuck", "jam",
    "jammed", "drag", "dragging", "slip", "slipping", "skip", "skipping", "leak",
    "leaking", "soft", "spongy", "stiff", "misfire", "jerk", "jerking", "surge",
    "surging", "stutter", "stuttering", "backfire", "error", "code", "blank", "flicker",
    "flickering", "flash", "flashing", "pop", "popping", "clunk", "whistle", "lurch",
  ].map(canon),
);

/** True when the words name a part or describe something observable about the bike. */
function hasConcreteSignal(heard: string[]): boolean {
  return heard.some(
    (w) => COMPONENT_TERMS.has(w) || CONCRETE_BEHAVIOUR.has(w) || /[0-9]/.test(w),
  );
}

/**
 * Whole phrases worth more than the words inside them. A rider who writes "not giving
 * enough power" is describing voltage sag under load, not the word "power" - so the
 * phrase injects the words the guides actually use for that fault (`load`, `collaps`,
 * `voltag`) on top of the raw terms. Keys are spelled in `canon` form so they compare
 * directly with `lex()` on the corpus.
 *
 * Only phrases that map to a real fault family live here, and a wrong family cannot be
 * created by a phrase: each one adds vocabulary the corpus already contains.
 */
const PHRASES: { re: RegExp; terms: [string, number][] }[] = [
  /* Losing power / not enough power. The battery-side vocabulary is only added when the
     sentence itself names the pack, a cell, a charger or the range - a weak motor alone
     must not be pulled toward battery guides. */
  {
    re: /\b(?:not (?:giving|getting|putting out|makeing|making|having|deliver(?:ing)?)|isnt giving|is not giving|no longer (?:gives|giving|has)|weak|low|less|little|poor|lacking)\b.{0,24}\b(?:power|pull|torque|assist)\b|\b(?:losing|loses|lost|lose)\s+(?:power|range)\b|\bpower\s+(?:drops?|falls?|fades?|is down|down|weak|low|gone)\b|\bnot enough power\b/,
    terms: [
      ["power", 1.3],
      ["weak", 1.1],
      ["assist", 0.9],
      ["cut", 0.5],
    ],
  },
  {
    re: /\b(?:voltage|volt)\s*(?:sag|drop|dip|falls?|drops?)|\bsag(?:s|ging)?\b/,
    terms: [
      ["voltag", 1.6],
      ["collaps", 2.0],
      ["load", 1.6],
      ["sag", 1.4],
      ["battery", 1.2],
      ["cell", 0.8],
    ],
  },
  {
    re: /\b(?:dies|dying|dead|drops?|cuts?|fades?|collapses?|quits?|stops?|(?:shuts?|turns?|switch(?:es)?) (?:it ?self )?(?:off|down))\b.{0,24}\b(?:under load|on (?:a )?(?:hill|climb)|(?:up )?hills?|climb(?:s|ing)?|slopes?|incline|uphill|accelerat\w*|pulling hard|full throttle)\b/,
    terms: [
      ["load", 1.8],
      ["hill", 2.4],
      ["collaps", 2.2],
      ["battery", 1.0],
      ["voltag", 1.2],
      ["power", 0.8],
      ["sag", 1.2],
    ],
  },
  /* Heat: a hot motor or controller points at the thermal cut-out and derating causes. */
  {
    re: /\b(?:overheat\w*|heating|runs? hot|too hot|getting hot|gets? hot|hot (?:motor|controller|pack|battery)|heat(?:s|ing)? up|thermal)\b/,
    terms: [
      ["heat", 1.2],
      ["thermal", 1.4],
      ["temperatur", 1.0],
      ["cut", 0.6],
    ],
  },
];

/** Phrase vocabularies, including the battery words that only fire on a pack sentence. */
const PACK_WORDS = /\b(?:battery|batteries|pack|cell|charger|charge|range|volt|volts|ah)\b/;
const SAG_TERMS: [string, number][] = [
  ["battery", 1.2],
  ["voltag", 1.6],
  ["collaps", 2.0],
  ["load", 1.6],
  ["sag", 1.4],
  ["cell", 0.8],
  ["resistanc", 0.8],
];

function phraseTerms(text: string): Map<string, number> {
  const flat = ` ${text.toLowerCase().replace(/['’]/g, "").replace(/[^a-z0-9]+/g, " ").trim()} `;
  const out = new Map<string, number>();
  const add = (list: [string, number][]) => {
    for (const [raw, w] of list) {
      const key = canon(raw);
      out.set(key, Math.max(out.get(key) ?? 0, w));
    }
  };
  for (const p of PHRASES) {
    if (!p.re.test(flat)) continue;
    add(p.terms);
  }
  const pack = PACK_WORDS.test(flat);
  const powerLoss = /\b(?:not (?:giving|getting|putting out|making|having|deliver(?:ing)?)|isnt giving|is not giving|no longer (?:gives|has)|weak|low|less|little|poor|lacking)\b.{0,24}\b(?:power|pull|torque)\b|\b(?:losing|loses|lost|lose)\s+power\b|\bpower\s+(?:drops?|falls?|fades?|is down|down|weak|low|gone)\b|\bnot enough power\b/.test(flat);
  if (powerLoss && pack) add(SAG_TERMS);
  return out;
}

/**
 * The sentence as weighted terms: a word the rider actually wrote is worth 1, a part
 * word the rider named ("battery", "motor", "controller") is worth 1.7, and a word
 * reached through `BRIDGE` is worth a little over half, so a sentence that says
 * "clicking" outranks one that says "weird sound" without the first one being useless.
 * Whole phrases add their own vocabulary on top (see `PHRASES`).
 *
 * A word the rider negated is not a term at all, and neither is anything only `BRIDGE`
 * would have reached from it.
 */
function queryTerms(text: string, neg: Set<string> = new Set()): Map<string, number> {
  const terms = new Map<string, number>();
  for (const raw of tokens(text)) {
    if (neg.has(raw)) continue;
    const w = COMPONENT_TERMS.has(raw) ? 1.7 : 1;
    terms.set(raw, Math.max(terms.get(raw) ?? 0, w));
  }
  for (const [raw, w] of [...terms]) {
    for (const b of bridgeMap.get(raw) ?? []) {
      if (b === raw || neg.has(b)) continue;
      terms.set(b, Math.max(terms.get(b) ?? 0, w * 0.55));
    }
  }
  for (const [term, w] of phraseTerms(text)) {
    if (neg.has(term)) continue;
    terms.set(term, (terms.get(term) ?? 0) + w);
  }
  return terms;
}

/** Whether the surviving words say stop riding, including words reached only through `BRIDGE`. */
function isUrgent(terms: Iterable<string>): boolean {
  const seen = new Set(terms);
  for (const t of seen) {
    if (urgentSet.has(t)) return true;
    const ctx = contextUrgent.get(t);
    if (ctx && [...seen].some((other) => ctx.has(other))) return true;
  }
  return false;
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
    { weight: 1.6, terms: lex((s.say ?? []).join(" ")) },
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
    { weight: 2.4, terms: lex((c.say ?? []).join(" ")) },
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
  /**
   * True when the path cleared the bar on one thin hit rather than on agreement between
   * words. The card prints a word - "possible" - instead of a percentage, because a number
   * this soft reads as evidence when it is only a shared syllable.
   */
  weak: boolean;
}

export interface NlRead {
  paths: NlPath[];
  best: NlPath | null;
  /** Brand names the sentence mentioned, e.g. "Talaria". */
  brands: string[];
  /** The sentence touches something the site treats as stop-riding territory. */
  urgent: boolean;
  /** What kind of danger the words name, when it is one that has its own first step. */
  danger: Danger | null;
  /** The words this reading actually used, for the "I heard you" line. */
  heard: string[];
  /** Typos put right before reading, as [typed, read as]. */
  fixed: [string, string][];
}

/** Under this much overlap a "guess" is a coin flip dressed up as an answer. */
const MIN_SIGNAL = 2.4;
/** A path has to be within this fraction of the leader to be shown at all. */
const PATH_MARGIN = 0.34;
/**
 * Above `MIN_SIGNAL` but below this is still only one word agreeing with one title. The
 * path is shown, but as a word rather than a percentage.
 */
const WEAK_LEADER = 3.6;
/**
 * Two or more of the rider's words, in order, at the start of a guide's own title
 * ("power cuts" in "Power cuts out over bumps...") is a direct statement about which guide
 * fits, so it pays more than a bridged word family does. Without it "power cuts" was led by
 * the motor guide, because "power" bridges to "assist" and "motor" and both sit in that
 * title; its first "Run the 5 checks" opened the motor checks, not the power-cuts guide.
 */
const TITLE_PHRASE_BONUS = 12;

export function readSentence(
  typed: string,
  brands: { id: string; name: string }[] = [],
): NlRead {
  const text = tidy(typed);
  const said = new Set(tokens(text));
  const before = toEnglish(typed).split(/\s+/);
  const after = text.split(/\s+/);
  const fixed = before.length === after.length ? before.flatMap((w, i): [string, string][] => (w !== after[i] ? [[w, after[i]]] : [])) : [];
  const neg = negated(text);
  const heard = tokens(text).filter((w) => !neg.has(w));
  const terms = queryTerms(text, neg);
  const clean = typed.toLowerCase().replace(/[^a-z0-9]/g, "");
  const brandHits = brands.filter((b) => clean.includes(b.name.toLowerCase().replace(/[^a-z0-9]/g, "")));

  const danger = dangerIn(typed);
  if (!terms.size) return { paths: [], best: null, brands: brandHits.map((b) => b.name), urgent: danger !== null, danger, heard, fixed };
  /* A word most guides use ("battery", "power") says less about which one fits than a rare one does. */
  const sheets = symptoms.map((s) => ({ s, fs: fields(s) }));
  const rarity = new Map<string, number>();
  for (const term of terms.keys()) {
    const n = sheets.filter(({ fs }) => fs.some((f) => f.weight >= 2 && f.terms.has(term))).length;
    rarity.set(term, n <= 3 ? 1 : Math.max(0.4, 1 - (n - 3) * 0.07));
  }
  /* "Replacement controller", "compatible display": shopping for a part, whatever the part is. */
  const shopping = /\b(replac(e|ing|ement)|compatib\w+|purchase|upgrad(e|ing)|aftermarket|swap(ping)?|spare|changing (the |my )?(controller|battery|motor|display|charger))\b/.test(text) && [...terms.keys()].some((t) => partMap.has(t));
  const scored = sheets
    .map(({ s, fs }) => {
      let score = 0;
      const touched: string[] = [];
      score += saidScore(s.say, said) + (shopping && s.id === "part-match" ? 8 : 0);
      /* The rider's words as a run in the guide's title, in the order they typed them. */
      if (heard.length >= 2) {
        const titleRun = ` ${tokens(s.title).join(" ")} `;
        if (titleRun.includes(` ${heard.join(" ")} `)) score += TITLE_PHRASE_BONUS;
      }
      for (const [term, w] of terms) {
        let got = 0;
        for (const f of fs) got += hit(f, term, w);
        got *= rarity.get(term) ?? 1;
        if (got > 0) {
          score += got;
          if (w >= 1) touched.push(term);
        }
        /* Naming a part is a direct statement about which guide fits, so it pays more than
           an incidental verb that happens to appear in one title. */
        if (partMap.get(term)?.includes(s.categoryId)) score += 3.2;
      }
      return { symptom: s, score, touched };
    })
    .filter((x) => x.score >= MIN_SIGNAL)
    .sort((a, b) => b.score - a.score);

  const leader = scored[0]?.score ?? 1;
  const shown = scored.filter((x) => x.score >= leader * PATH_MARGIN).slice(0, 3);
  /* Measured over the labelled corpus rather than chosen. When the runner-up sits within 20%
     of the leader, the top card is wrong 66.7% of the time; clear of it, 32.3%. Two guides
     that close means the sentence genuinely describes either, so the leader prints a word
     instead of a percentage - the number is the thing a rider would act on. */
  const AMBIGUOUS_RUNNER_UP = 0.8;
  const contested = (scored[1]?.score ?? 0) >= leader * AMBIGUOUS_RUNNER_UP;

  /* Urgency comes from the surviving terms, bridged ones included, so "smell" reaching
     `burn` counts even though the rider never typed a word on the urgent list. Read here
     because the cause loop below consults it. */
  const urgent = danger !== null || isUrgent(terms.keys());
  /* No part named and nothing observed: the words are a shrug, not a symptom. Every path
     is weak so the card asks for one more detail instead of showing a firm percentage. */
  const vague = heard.length > 0 && !hasConcreteSignal(heard) && !symptoms.some((s) => saidScore(s.say, said) > 5);
  const paths: NlPath[] = shown.map(({ symptom, score, touched }, i) => {
    /* `PART_TO_CATEGORY` exists because naming a part is not naming a fault, and the path
       scorer honours it - a part word adds 1.4 to a category and never picks a cause. The cause
       scorer did not: it ran every term against the cause names, so "motor" promoted "Motor
       phase leads chafing against the frame" and "wire" promoted "Blown, bent or chafed motor
       phase wire" purely because the rider named the part. A suspect now has to be earned by a
       word that says something about the behaviour - unless the sentence already says something
       frightening, because "charger" and "connector" are what tell a damaged charge lead from a
       dead charger, and a rider who watched it spark is not naming a part idly. Skipping the
       part words even when urgent cost five of the 22 hazard rows their severe headline. */
    const raw = symptom.causes.map((c) => {
      const cs = causeFields(c);
      let boost = saidScore(c.say, said) * 0.6;
      const words: string[] = [];
      for (const [term, w] of terms) {
        if (partMap.has(term) && !urgent) continue;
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
    return {
      symptom,
      fit: score / leader,
      causes,
      words: touched,
      /* One surviving word after filler and negation is a topic, not a description, and a
         runner-up that close means the sentence genuinely describes two faults. Either way the
         card says "possible" rather than a number a rider would act on. */
      weak: vague || score < WEAK_LEADER || heard.length < 2 || (i === 0 && contested),
    };
  });

  return { paths, best: paths[0] ?? null, brands: brandHits.map((b) => b.name), urgent, danger, heard, fixed };
}

/**
 * Things riders say that start with, or go on from, what is in the box, so a phone needs one tap
 * instead of a sentence. The last word may be half typed.
 */
export function completions(typed: string, limit = 5): string[] {
  const parts = typed.toLowerCase().replace(/['’]/g, "").split(/\s+/).filter(Boolean);
  if (!parts.length || typed.trim().length < 3) return [];
  const found: { say: string; score: number }[] = [];
  for (const s of symptoms)
    for (const say of s.say ?? []) {
      const ws = say.split(" ");
      if (ws.length < 2 || say === parts.join(" ")) continue;
      if (!parts.every((p, i) => ws.some((w) => (i === parts.length - 1 ? w.startsWith(p) : w === p)))) continue;
      found.push({ say, score: (say.startsWith(parts.join(" ")) ? 10 : 0) + (s.common ? 2 : 0) - ws.length * 0.1 });
    }
  return [...new Set(found.sort((a, b) => b.score - a.score).map((f) => f.say))].slice(0, limit);
}

export interface NlSuggestion extends NlCause {
  /** True when this fault's path cleared the bar on one thin hit rather than agreement. */
  weak: boolean;
}

/**
 * The faults a sentence points at, best first.
 *
 * A reading returns up to three paths, each with its own ranked suspects. A rider asked
 * what is wrong with the bike, not which guide to open, so the search flattens every path
 * into one list and keeps the three highest chances. `chance` is already fit x share, so
 * figures from different paths compare directly. Each row keeps its own path's `weak`
 * flag, so a thin match from one guide never borrows a percentage from another.
 */
export function suggestFaults(read: NlRead, limit = 3): NlSuggestion[] {
  const seen = new Set<string>();
  const out: NlSuggestion[] = [];
  for (const path of read.paths) {
    for (const c of path.causes) {
      if (seen.has(c.cause.id)) continue;
      seen.add(c.cause.id);
      out.push({ ...c, weak: path.weak });
    }
  }
  out.sort((a, b) => b.chance - a.chance);
  /* Under a warning the closest guide's worst faults lead, never a setting from another guide. */
  if (read.danger && read.best) {
    const grave = (s: (typeof out)[number]) => (s.cause.severity === "dangerous" ? 2 : s.cause.severity === "serious" ? 1 : 0);
    const own = out.filter((s) => s.symptom.id === read.best!.symptom.id);
    return own.sort((a, b) => grave(b) - grave(a)).slice(0, limit);
  }
  return out.slice(0, limit);
}

/**
 * Whether a rider's words say stop riding, without needing a whole sentence first.
 *
 * `asSentence` in `DiagnoseFlow` sends one-word queries to the literal filter instead of the
 * matcher, which is right for "chain" and wrong for "smoke": the banner that tells someone to
 * stop riding should not depend on them typing a second word.
 */
export function urgentIn(text: string): boolean {
  const t = tidy(text);
  return dangerIn(text) !== null || isUrgent(queryTerms(t, negated(t)).keys());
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
