/**
 * Publish the site whenever a source file changes.
 *
 * The site is a static build on Cloudflare Pages, so "deploying" is really
 * "build, then upload the output". Doing that by hand every time is a chore
 * that gets skipped, so this watches the source tree and does it.
 *
 * Two rules make it safe to leave running:
 *
 * 1. **A failed build never publishes.** The deploy is a single `npm run
 *    deploy`, which builds before it uploads. If the type check or the build
 *    fails, the upload never happens and the live site keeps serving the last
 *    good build.
 * 2. **One deploy at a time.** A save during an upload queues one more run
 *    rather than starting a second upload underneath the first.
 *
 * The build has to run with VITE_SITE_URL set, or the canonical tags, the
 * sitemap and robots.txt quietly switch themselves off. That is set inside the
 * `deploy` script rather than here, so there is one place that knows it.
 */

import { spawn } from "node:child_process";
import { watch } from "node:fs";
import { stat } from "node:fs/promises";
import path from "node:path";
import process from "node:process";

const ROOT = path.resolve(import.meta.dirname, "..");

/** Directories whose contents change as a side effect of building. */
const IGNORED_DIRS = new Set([
  ".git",
  "node_modules",
  "dist",
  ".wrangler",
  ".vite",
  "vibe_images",
]);

/** Files that are watched for changes. */
const WATCHED = ["src", "public", "scripts", "package.json", "vite.config.ts", "tsconfig.json"];

/** Wait this long after the last change before building. */
const SETTLE_MS = 1500;

let running = false;
/** Set when a file changes while a deploy is in flight. */
let queued = false;
let timer = null;
/** When the current build started, so stale change events can be told from real ones. */
let buildStartedAt = 0;

function log(message) {
  const time = new Date().toLocaleTimeString();
  process.stdout.write(`[auto-deploy ${time}] ${message}\n`);
}

function run(command, args) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: "inherit", shell: false });
    child.on("close", (code) => resolve(code ?? 1));
    child.on("error", () => resolve(1));
  });
}

async function deploy() {
  if (running) {
    queued = true;
    return;
  }
  running = true;
  buildStartedAt = Date.now();
  log("building and publishing…");

  const code = await run("npm", ["run", "deploy"]);

  running = false;
  if (code === 0) {
    log("published to https://ampworkshop.pages.dev");
  } else {
    log("build or upload failed - the live site was left on the last good build");
  }

  if (queued) {
    queued = false;
    schedule("changes arrived during the deploy");
  }
}

function schedule(reason) {
  if (timer) clearTimeout(timer);
  log(`change detected (${reason}), building in ${SETTLE_MS / 1000}s…`);
  timer = setTimeout(() => {
    timer = null;
    void deploy();
  }, SETTLE_MS);
}

/**
 * Decide what a filesystem event means.
 *
 * "ignore" - a directory, a path inside a build output, or a file that is gone.
 * "stale"  - the file's content is older than the build that just ran, so
 *            something only *read* it. `tsc` reads every source file on every
 *            build, and on macOS that read can come back as a change event.
 *            Acting on it would start the next build before the first one has
 *            even been written, and a broken file would rebuild forever.
 * "changed" - the file was actually written after the last build started.
 */
async function classify(fullPath) {
  const relative = path.relative(ROOT, fullPath);
  const parts = relative.split(path.sep);
  if (parts.some((part) => IGNORED_DIRS.has(part))) return "ignore";
  let info;
  try {
    info = await stat(fullPath);
  } catch {
    return "ignore";
  }
  if (info.isDirectory()) return "ignore";
  if (info.mtimeMs <= buildStartedAt) return "stale";
  return "changed";
}

function watchPath(target) {
  const full = path.join(ROOT, target);
  try {
    watch(full, { recursive: true }, (_event, filename) => {
      if (!filename) {
        schedule(`${target} changed`);
        return;
      }
      const changed = path.join(full, filename.toString());
      void classify(changed).then((verdict) => {
        if (verdict === "changed") schedule(`${target}/${filename}`);
      });
    });
  } catch (err) {
    log(`cannot watch ${target}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

for (const target of WATCHED) watchPath(target);

log("watching for changes - save a file and the site publishes itself");
log("Ctrl+C to stop");

process.on("SIGINT", () => {
  if (timer) clearTimeout(timer);
  log("stopped");
  process.exit(0);
});
