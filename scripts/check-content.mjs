/**
 * Content gate: `npm run content:check`
 *
 * Exits non-zero on any structural problem, so it can run in CI or before a
 * deploy. Catches the failure modes that are invisible in the UI: an evidence id
 * pointing at a cause that doesn't exist, a cause no answer can ever reach,
 * duplicate ids, unknown animation keys, broken cross-links, and images whose
 * licence or file is missing.
 *
 * Loads content through Vite's SSR resolver so extensionless TS imports inside
 * the data files work without a separate build step.
 */
import { createServer } from "vite";
import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let data;
let peeks;
try {
  data = await server.ssrLoadModule("/src/data/index.ts");
  peeks = await server.ssrLoadModule("/src/data/peeks.ts");
} finally {
  await server.close();
}

const { symptoms, coverage, validateContent } = data;

const problems = validateContent(symptoms);
/* Every option that promises a picture on hover has one. */
for (const [kind, list] of Object.entries(peeks.PEEKS))
  for (const o of list)
    if (!existsSync(resolve(`public${peeks.peekFile(kind, o.id)}`))) problems.push(`no picture for ${kind} "${o.id}": run npm run peeks`);

console.log("");
console.log(
  `  ${coverage.symptoms} symptoms · ${coverage.questions} checks · ${coverage.causes} causes · ${coverage.checks} procedure steps`,
);
console.log("");

for (const s of symptoms) {
  const stops = s.questions.reduce((n, q) => n + q.answers.filter((a) => a.stop).length, 0);
  const premium = s.causes.filter((c) => c.premium).length;
  if (stops > 1) console.log(`  warn  ${s.id}: ${stops} safety stops (brief was one)`);
  if (premium > 1) console.log(`  warn  ${s.id}: ${premium} premium gates (brief was one)`);
  console.log(
    `  ${s.categoryId.padEnd(11)} ${s.id.padEnd(16)} ${String(s.questions.length).padStart(2)}q ${String(s.causes.length).padStart(2)}c  stop:${stops} premium:${premium}`,
  );
}

/**
 * Image audit. `Photo` degrades an empty slot gracefully on purpose, so a missing
 * file never breaks the page - which means the only thing that will remind you a
 * slot is still open is this list. Real-looking kinds additionally have to name
 * their provenance here, not just in the schema.
 */
const slots = [];
for (const s of symptoms) {
  for (const q of s.questions) {
    if (q.image) slots.push({ where: `${s.id}/${q.id}`, img: q.image });
  }
  for (const c of s.causes) {
    if (c.image) slots.push({ where: `${s.id}/${c.id}`, img: c.image });
    for (const step of c.fix?.steps ?? []) {
      if (step.image) slots.push({ where: `${s.id}/${c.id}/${step.title.slice(0, 22)}`, img: step.image });
    }
  }
}

let missingFiles = 0;
let oversized = 0;
if (slots.length) {
  console.log("");
  console.log(`  images - ${slots.length} slot${slots.length === 1 ? "" : "s"}`);
  for (const { where, img } of slots) {
    const file = resolve(process.cwd(), "public", img.src.replace(/^\//, ""));
    const present = existsSync(file);
    if (!present) missingFiles++;
    let size = "";
    if (present) {
      const bytes = statSync(file).size;
      size = ` ${(bytes / 1024).toFixed(0)}kB`;
      // Past ~250kB a gallery page loses the mobile race it is meant to win.
      if (bytes > 250_000) {
        oversized++;
        size += "  ⚠ heavy";
      }
    }
    const state = present ? "ok  " : "OPEN";
    const badge = img.kind === "illustrative" ? "illustrated" : `${img.kind}/${img.licence ?? "?"}`;
    console.log(`   ${state} ${where.padEnd(44)} ${badge.padEnd(24)} ${img.src}${size}`);
  }
}

console.log("");
if (missingFiles) console.log(`  ${missingFiles} image slot${missingFiles === 1 ? "" : "s"} still open - drop the file at the path shown, no content edit needed.`);
if (oversized) console.log(`  ${oversized} image${oversized === 1 ? "" : "s"} over 250kB - compress before launch.`);

if (problems.length) {
  console.log("");
  console.log(`  ${problems.length} PROBLEM${problems.length === 1 ? "" : "S"}`);
  for (const p of problems) console.log(`   - ${p}`);
  console.log("");
  process.exit(1);
}
console.log("  content OK");
console.log("");
