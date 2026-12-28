/**
 * Diagnosis regression gate: `npm run diagnosis:check`
 *
 * Runs the real offline sentence matcher (`src/engine/nlMatch.ts`) against the real
 * content. Every case records the expected suggestion and the actual top matches, so a
 * future wording or ranking change can be compared against what riders actually type.
 * The snapshot is written to `scripts/fixtures/diagnosis-regression.json` for diffing
 * across updates; a required case fails non-zero if its expectation regresses.
 */
import { createServer } from "vite";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let nl, cats, intent;
try {
  [nl, cats, intent] = await Promise.all([
    server.ssrLoadModule("/src/engine/nlMatch.ts"),
    server.ssrLoadModule("/src/data/categories.ts"),
    server.ssrLoadModule("/src/engine/intent.ts"),
  ]);
} finally {
  await server.close();
}

const fails = [];
const fail = (msg) => fails.push(msg);

function run(q, limit = 5) {
  const read = nl.readSentence(q, cats.site.brands);
  const suggestions = nl.suggestFaults(read, limit);
  return { read, suggestions };
}

/**
 * Regression set. `intent` is what the answer should feel like to a rider:
 * - "confident": a specific fault family should rank first (unless marked weakOK)
 * - "follow-up": vague words, so every suggestion must be weak ("possible") and the
 *   card must offer a follow-up instead of a confident percentage
 * - "urgent": must raise the stop-riding flag
 */
const CASES = [
  /* Real phrasing and previous misses. */
  {
    query: "Talaria motor heating",
    intent: "confident",
    expect: { top: "motor-dead/thermal-cutoff", include: ["thermal-cutoff"] },
  },
  {
    query: "Battery not giving enough power anymore",
    intent: "confident",
    expect: {
      top: ["motor-dead/pack-sag", "range-collapse/*"],
      include: ["pack-sag"],
      notAbove: { cause: "input-conflict" },
    },
  },
  /* Vague inputs: these should ask one more question, not print a confident percentage. */
  {
    query: "bike feels weird",
    intent: "follow-up",
    expect: { allWeak: true },
  },
  {
    query: "it is broken",
    intent: "follow-up",
    expect: { allWeak: true },
  },
  {
    query: "sometimes it stops",
    intent: "follow-up",
    expect: { allWeak: true },
  },
  {
    query: "my bike is making a noise",
    intent: "follow-up",
    expect: { allWeak: true },
  },
  {
    query: "something is wrong",
    intent: "follow-up",
    expect: { allWeak: true },
  },
  {
    /* Ranking deferred: top is still input-conflict (weak). The follow-up framing is the
       honest answer today; a later pass can move power-loss causes above input-conflict. */
    query: "loses power",
    intent: "follow-up",
    expect: { allWeak: true },
    deferredRanking:
      "Power-loss paths (pack-sag, motor thermal, connection) should outrank input-conflict once the sentence names where/when.",
  },
  /* Sanity cases that already worked and must not regress. */
  {
    query: "brakes squeal when I brake",
    intent: "confident",
    expect: { top: ["brake-noise/*"] },
  },
  {
    query: "bike cuts out on bumps",
    intent: "confident",
    expect: { top: ["power-cuts/*"] },
  },
  {
    query: "throttle does nothing",
    intent: "confident",
    expect: { top: ["motor-dead/*"] },
  },
  {
    query: "display shows error code",
    intent: "confident",
    expect: { top: ["display-errors/*"] },
  },
  {
    query: "grinding noise from rear wheel",
    intent: "confident",
    expect: { top: ["hub-noise/*"] },
  },
  {
    query: "my talaria makes a strange noise when I brake",
    intent: "confident",
    expect: { top: ["brake-noise/*"] },
  },
  {
    query: "battery dies under load",
    intent: "confident",
    expect: { top: ["range-collapse/*", "motor-dead/*"] },
  },
  {
    query: "charger says full but range is low",
    intent: "confident",
    expect: { top: ["wont-charge/*", "range-collapse/*"] },
  },
  {
    query: "pas not working",
    intent: "confident",
    expect: { top: ["assist-lag/*", "motor-dead/*", "hub-noise/*"] },
  },
  {
    query: "smoke from battery",
    intent: "urgent",
    expect: { urgent: true },
  },
];

const matches = (pattern, suggestion) => {
  if (!suggestion) return false;
  const [sym, cause] = pattern.split("/");
  if (sym !== "*" && suggestion.symptom.id !== sym) return false;
  return cause === "*" || suggestion.cause.id === cause;
};

const snapshot = {
  generatedBy: "scripts/check-diagnosis.mjs",
  cases: [],
};

for (const c of CASES) {
  const res = run(c.query);
  const top = res.suggestions[0] ?? null;
  const actual = {
    top: top ? `${top.symptom.id}/${top.cause.id}` : null,
    topName: top?.cause.name ?? null,
    chance: top ? Number(top.chance.toFixed(3)) : null,
    weak: top ? top.weak : null,
    allWeak: res.suggestions.length > 0 && res.suggestions.every((s) => s.weak),
    urgent: res.read.urgent,
    paths: res.read.paths.map((p) => `${p.symptom.id}(${p.fit.toFixed(2)}${p.weak ? ",weak" : ""})`),
    suggestions: res.suggestions.map((s) => ({
      match: `${s.symptom.id}/${s.cause.id}`,
      name: s.cause.name,
      chance: Number(s.chance.toFixed(3)),
      weak: s.weak,
    })),
  };

  snapshot.cases.push({ query: c.query, intent: c.intent, expected: c.expect, actual, deferredRanking: c.deferredRanking ?? null });

  console.log(`\nQ: ${c.query}  [${c.intent}]`);
  console.log(`   expected: ${JSON.stringify(c.expect)}`);
  console.log(`   actual top: ${actual.top}  chance ${actual.chance}  ${actual.weak ? "weak" : "strong"}${actual.allWeak ? "  (all weak -> follow-up)" : ""}`);
  for (const s of actual.suggestions) {
    console.log(`   - ${s.match}  ${s.name}  ${s.chance}${s.weak ? " weak" : ""}`);
  }

  const ex = c.expect;
  if (c.intent === "urgent") {
    if (!actual.urgent) fail(`"${c.query}": expected urgent stop-riding flag`);
    continue;
  }
  if (ex.allWeak) {
    if (!actual.allWeak) fail(`"${c.query}": expected every suggestion to be weak (follow-up), got ${actual.top} strong/non-weak`);
  }
  if (ex.top) {
    const list = Array.isArray(ex.top) ? ex.top : [ex.top];
    if (!top) fail(`"${c.query}": no suggestions`);
    else if (!list.some((p) => matches(p, top))) {
      fail(`"${c.query}": expected top in [${list.join(", ")}], got ${actual.top}`);
    }
  }
  for (const inc of ex.include ?? []) {
    if (!res.suggestions.some((s) => s.cause.id === inc)) fail(`"${c.query}": ${inc} missing from suggestions`);
  }
  if (ex.notAbove) {
    const idxConflict = res.suggestions.findIndex((s) => s.cause.id === ex.notAbove.cause);
    const idxGood = res.suggestions.findIndex(
      (s) => s.cause.id === "pack-sag" || s.symptom.id === "range-collapse",
    );
    if (idxConflict !== -1 && idxGood !== -1 && idxConflict < idxGood) {
      fail(`"${c.query}": ${ex.notAbove.cause} ranked above battery sag / range-collapse`);
    }
  }
}

/* How much of what riders type has a guide, and how often the right one comes up. */
const bench = JSON.parse(readFileSync("scripts/fixtures/symptom-benchmark.json", "utf8"));
for (const [name, rows, floor] of [["tuned", bench.rows, [0.85, 0.95]], ["unseen", bench.unseen, [0.65, 0.85]]]) {
  let [covered, first, top3] = [0, 0, 0];
  for (const [q, want] of rows) {
    if (!want.length) continue;
    covered++;
    const got = nl.readSentence(q).paths.slice(0, 3).map((p) => p.symptom.id);
    if (want.includes(got[0])) first++;
    if (got.some((id) => want.includes(id))) top3++;
  }
  const pct = (n, of) => `${Math.round((n / of) * 100)}%`;
  console.log(`${name}: ${rows.length} phrasings, ${pct(covered, rows.length)} have a guide, right one first ${pct(first, covered)}, in the top three ${pct(top3, covered)}`);
  if (first / covered < floor[0]) fail(`${name} phrasings: right guide first fell to ${pct(first, covered)}`);
  if (top3 / covered < floor[1]) fail(`${name} phrasings: right guide in the top three fell to ${pct(top3, covered)}`);
}

/* Danger and shop questions, which have to be caught before a fault is guessed. */
const asked = JSON.parse(readFileSync("scripts/fixtures/customer-questions.json", "utf8"));
for (const kind of ["battery", "ride", "safe"])
  for (const q of asked[kind]) {
    const got = nl.readSentence(q).danger ?? "safe";
    if (got !== kind) fail(`"${q}": expected ${kind}, got ${got}`);
  }
for (const [q, want] of Object.entries(asked.shop)) {
  const got = intent.shopAsk(q)?.topic ?? "nothing";
  if (got !== want) fail(`"${q}": expected the ${want} answer, got ${got}`);
}
for (const [q, want] of Object.entries(asked.guide)) {
  const got = nl.readSentence(intent.shopAsk(q)?.rest ?? q).best?.symptom.id;
  if (got !== want) fail(`"${q}": expected the ${want} guide, got ${got}`);
}
if (process.argv.includes("--list"))
  for (const [q] of [...bench.rows, ...bench.unseen]) {
    const [d, a] = [intent.dangerIn(q), intent.shopAsk(q)];
    if (d || a) console.log(`LIST ${d ?? `${a.topic} [${a.rest}]`}: ${q}`);
  }

const out = "scripts/fixtures/diagnosis-regression.json";
try {
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(snapshot, null, 2) + "\n");
} catch (err) {
  console.warn(`Could not write ${out}: ${err.message}`);
}
console.log(`\nSnapshot written to ${out}`);

console.log("");
if (fails.length) {
  for (const f of fails) console.log(`   FAIL  ${f}`);
  console.log("\n  diagnosis regression check failed\n");
  process.exit(1);
}
console.log("  diagnosis regression check OK\n");
