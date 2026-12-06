/**
 * Writes the contributor brief to `handoff/` as a file, so it can be carried to
 * another computer and pasted into another assistant.
 *
 * Same generator the dev panel's Handoff tab uses (`src/dev/handoff.ts`), run here
 * through Vite's SSR loader rather than rewritten in shell. A brief that is typed
 * out by hand goes stale the first time a price or a route changes; this one reads
 * the numbers out of the modules that render them.
 *
 * The published overlay comes from the live origin's public `GET /api/content`, so
 * the file states what is really serving today rather than what is in this working
 * copy. The task queue needs a session, so it is fetched only when one is reachable
 * and the document says so when it is not.
 *
 * Nothing here reads `DEV_TOKEN` or `DEV_PASSCODE`: the two endpoints it touches are
 * the ones a visitor already hits.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";
import { execSync } from "node:child_process";
import { resolveOrigin } from "./site-url.mjs";

const root = resolve(import.meta.dirname, "..");
/**
 * `resolveOrigin` is "" unless `VITE_SITE_URL` is set, and the deploy sets it inline
 * for the build rather than in a file - so the production origin is repeated here.
 * Without a fallback the fetch below resolves against nothing and the brief comes out
 * claiming rev 0, which reads exactly like an empty overlay.
 */
const origin = (process.env.AMP_ORIGIN ?? resolveOrigin(root) ?? "").replace(/\/+$/, "") || "https://ampworkshop.pages.dev";

/**
 * The brief tells a contributor where to clone from, so it has to be the real remote rather than a
 * sentence typed into the template - a URL that drifted from the repository is worse than none.
 */
let repoUrl = "";
try {
  repoUrl = execSync("git remote get-url origin", { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
} catch {
  /* No remote yet: the brief says so and points at the zip fallback. */
}

const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

const { buildHandoff } = await server.ssrLoadModule("/src/dev/handoff.ts");

let rev = 0;
let published = {};
try {
  const r = await fetch(`${origin}/api/content`, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`status ${r.status}`);
  const doc = await r.json();
  rev = doc.rev ?? 0;
  published = doc.patches ?? {};
} catch (err) {
  console.error(
    `[handoff] could not read the published overlay at ${origin}/api/content (${err.message}). ` +
      "Refusing to write a brief that would report rev 0 as if nothing were published.",
  );
  process.exitCode = 1;
  await server.close();
  throw err;
}

let tasks = [];
let queueReached = false;
try {
  const r = await fetch(`${origin}/api/tasks`, { headers: { accept: "application/json" } });
  if (r.ok) {
    tasks = await r.json();
    queueReached = Array.isArray(tasks);
  }
} catch {
  /* Same: no queue means the document says it could not read one. */
}

const md = buildHandoff({
  rev,
  published,
  draft: {},
  tasks: queueReached ? tasks : [],
  origin,
  queueReached,
  repoUrl,
  includePatches: true,
});

const dir = resolve(root, "handoff");
mkdirSync(dir, { recursive: true });
const file = resolve(dir, "ampworkshop-contributor-brief.md");
writeFileSync(file, md);

await server.close();
console.log(
  `[handoff] wrote ${file} (${md.length.toLocaleString("en-US")} chars, live rev ${rev}, ` +
    `${Object.keys(published).length} published patches, queue ${queueReached ? "read" : "unreachable"})`,
);
