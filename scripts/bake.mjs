/*
 * Bake the phone edits into the code files, so there is one master again.
 *
 * The editing panel never rewrites source: it stores a dotted-path overlay in KV and the
 * browser applies it on top of the bundled values. That is right for a same-day wording fix
 * and wrong for a contributor - an AI that improves a paragraph in `src/data` changes
 * nothing a visitor can see, because the overlay still wins. This closes the loop by moving
 * each published leaf into the module that already holds it, leaving the overlay free to go
 * empty.
 *
 * It only ever touches a leaf the graph already has, and only when the old text appears
 * exactly once in `src/data`. Anything ambiguous is refused and printed instead of guessed,
 * because a silently wrong replacement in a corpus file is worse than a half-finished bake.
 *
 * The previous values are written to docs/bake-report.json before the checks run, so a bad
 * bake is a copy-paste to undo rather than a hunt through the diff.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createServer } from "vite";
import { execSync } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const ORIGIN = process.env.BAKE_ORIGIN || "https://ampworkshop.pages.dev";

/**
 * Paths the owner has decided against keeping.
 *
 * `site.serviceArea` was typed on a phone as a short tagline, and the form below it glues
 * the value straight onto the next sentence, so the live string reads "...of Los Gatos!. To
 * get a real quote...". The owner's instruction was to drop it, so the longer code version
 * stays. Listing it here rather than deleting it silently keeps the decision on the record.
 */
const DROPPED = {
  "site.serviceArea": "owner chose to drop this edit - the code version is used by the inquiry form",
};

function dataFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) dataFiles(p, out);
    else if (entry.name.endsWith(".ts")) out.push(p);
  }
  return out;
}

const files = dataFiles(resolve(root, "src/data"));
const sources = new Map(files.map((f) => [f, readFileSync(f, "utf8")]));

const live = await (await fetch(`${ORIGIN}/api/content`)).json();
if (!live || typeof live.patches !== "object") {
  console.error("[bake] could not read the live overlay from " + ORIGIN + "/api/content");
  process.exit(1);
}

const server = await createServer({
  configFile: false,
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});
const { readPath, writePath } = await server.ssrLoadModule("/src/data/content.ts");

const baked = [];
const skipped = [];
const refused = [];

for (const [path, value] of Object.entries(live.patches)) {
  const current = readPath(path);

  if (DROPPED[path]) {
    skipped.push({ path, reason: DROPPED[path], code: current, live: value });
    continue;
  }
  if (current === undefined) {
    refused.push({ path, reason: "no such leaf in the code", live: value });
    continue;
  }
  if (!writePath(path, current)) {
    refused.push({ path, reason: "structural key - not editable from the panel either", live: value });
    continue;
  }
  if (current === value) {
    skipped.push({ path, reason: "already the same in the code", code: current, live: value });
    continue;
  }

  const needle = JSON.stringify(current);
  const hits = [];
  for (const [file, text] of sources) {
    let at = text.indexOf(needle);
    while (at !== -1) {
      hits.push(file);
      at = text.indexOf(needle, at + 1);
    }
  }
  if (hits.length !== 1) {
    refused.push({
      path,
      reason: `the old text appears ${hits.length} times in src/data - say which file to change`,
      code: current,
      live: value,
    });
    continue;
  }

  const file = hits[0];
  sources.set(file, sources.get(file).replace(needle, JSON.stringify(value)));
  baked.push({ path, from: current, to: value, file: relative(root, file) });
}

for (const [file, text] of sources) {
  const original = readFileSync(file, "utf8");
  if (original !== text) writeFileSync(file, text);
}

const report = {
  at: new Date().toISOString(),
  origin: ORIGIN,
  rev: live.rev,
  total: Object.keys(live.patches).length,
  baked,
  skipped,
  refused,
};
writeFileSync(resolve(root, "docs/bake-report.json"), JSON.stringify(report, null, 2) + "\n");

await server.close();

console.log(`[bake] overlay rev ${live.rev}: ${baked.length} written into src/data, ${skipped.length} skipped, ${refused.length} refused`);
for (const b of baked) console.log(`  + ${b.path} -> ${b.file}\n      ${JSON.stringify(b.from)}\n      ${JSON.stringify(b.to)}`);
for (const s of skipped) console.log(`  = ${s.path}: ${s.reason}`);
for (const r of refused) console.log(`  ! ${r.path}: ${r.reason}`);

if (refused.length) {
  console.error("\n[bake] refused edits remain unpublished in the code. Fix them by hand, then clear the overlay.");
}

try {
  for (const cmd of ["npm run typecheck", "npm run content:check", "npm run build"]) {
    console.log(`\n> ${cmd}`);
    execSync(cmd, { cwd: root, stdio: "inherit" });
  }
} catch {
  console.error("\n[bake] a check failed. The old values are in docs/bake-report.json - restore them from there.");
  process.exit(1);
}

if (!existsSync(resolve(root, "docs/bake-report.json"))) process.exit(1);
console.log("\n[bake] checks passed. Next: look at the live site, then empty the overlay in /dev so the code is the only truth.");
