/**
 * Diagnosis regression gate: `npm run diagnosis:check`
 *
 * Runs the real offline sentence matcher (`src/engine/nlMatch.ts`) against the real
 * content and checks the two cases from the live review plus a set of sanity queries
 * that already worked. Fails non-zero if a required ranking regresses.
 */
import { createServer } from "vite";

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let nl, cats;
try {
  [nl, cats] = await Promise.all([
    server.ssrLoadModule("/src/engine/nlMatch.ts"),
    server.ssrLoadModule("/src/data/categories.ts"),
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

function report(q, { read, suggestions }) {
  console.log(`\nQ: ${q}`);
  console.log(`   paths: ${read.paths.map((p) => `${p.symptom.id}(${p.fit.toFixed(2)}${p.weak ? ",weak" : ""})`).join(" ") || "(none)"}`);
  for (const s of suggestions) {
    console.log(`   - ${s.symptom.id}/${s.cause.id}  ${s.cause.name}  chance ${s.chance.toFixed(3)}${s.weak ? " weak" : ""}`);
  }
}

/* ---- required regression cases ---- */

{
  const q = "Talaria motor heating";
  const res = run(q);
  report(q, res);
  const top = res.suggestions[0];
  if (!top) fail(`"${q}": no suggestions`);
  else if (top.cause.id !== "thermal-cutoff") {
    fail(`"${q}": expected top cause thermal-cutoff (motor/controller heat cut-out), got ${top.symptom.id}/${top.cause.id}`);
  }
  if (!res.suggestions.some((s) => s.cause.id === "thermal-cutoff")) {
    fail(`"${q}": thermal-cutoff missing from the suggestions`);
  }
}

{
  const q = "Battery not giving enough power anymore";
  const res = run(q);
  report(q, res);
  const sagIdx = res.suggestions.findIndex(
    (s) => s.cause.id === "pack-sag" || s.symptom.id === "range-collapse",
  );
  const conflictIdx = res.suggestions.findIndex((s) => s.cause.id === "input-conflict");
  if (sagIdx === -1) fail(`"${q}": no battery sag / range-collapse suggestion`);
  if (conflictIdx !== -1 && sagIdx !== -1 && conflictIdx < sagIdx) {
    fail(`"${q}": throttle/PAS conflict (${conflictIdx}) ranked above battery sag (${sagIdx})`);
  }
  const top = res.suggestions[0];
  if (top && !(top.cause.id === "pack-sag" || top.symptom.id === "range-collapse")) {
    fail(`"${q}": expected battery sag or range-collapse first, got ${top.symptom.id}/${top.cause.id}`);
  }
  if (top && top.cause.id === "input-conflict") fail(`"${q}": throttle/PAS conflict is still the top cause`);
}

/* ---- sanity cases that already worked ---- */

const sanity = [
  ["brakes squeal when I brake", "brake-noise"],
  ["bike cuts out on bumps", "power-cuts"],
  ["throttle does nothing", "motor-dead"],
  ["display shows error code", "display-errors"],
  ["grinding noise from rear wheel", "hub-noise"],
  ["my talaria makes a strange noise when I brake", "brake-noise"],
  ["battery dies under load", "range-collapse", "motor-dead"],
  ["charger says full but range is low", "wont-charge", "range-collapse"],
  ["pas not working", "assist-lag", "motor-dead", "hub-noise"],
];

for (const [q, ...wanted] of sanity) {
  const res = run(q);
  report(q, res);
  const top = res.suggestions[0];
  if (!top) {
    fail(`"${q}": no suggestions`);
    continue;
  }
  if (!wanted.includes(top.symptom.id)) {
    fail(`"${q}": expected top symptom in [${wanted.join(", ")}], got ${top.symptom.id}`);
  }
}

{
  const q = "smoke from battery";
  const res = run(q);
  report(q, res);
  if (!res.read.urgent) fail(`"${q}": expected urgent stop-riding flag`);
}

console.log("");
if (fails.length) {
  for (const f of fails) console.log(`   FAIL  ${f}`);
  console.log("\n  diagnosis regression check failed\n");
  process.exit(1);
}
console.log("  diagnosis regression check OK\n");
