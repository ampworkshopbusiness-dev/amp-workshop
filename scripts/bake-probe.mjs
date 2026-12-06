/*
 * Throwaway probe: for each published live patch, print what the source files say
 * versus what the site is actually showing, so the bake list is evidence and not
 * memory. Not part of the build; delete after use.
 */
import { createServer } from "vite";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const server = await createServer({
  configFile: false,
  root,
  server: { middlewareMode: true },
  appType: "custom",
  logLevel: "error",
});

const { site } = await server.ssrLoadModule("/src/data/index.ts");
const { copy } = await server.ssrLoadModule("/src/data/copy.ts");
const categories = (await server.ssrLoadModule("/src/data/categories.ts")).categories;

const source = { site, copy, categories };

function get(obj, path) {
  return path.split(".").reduce((acc, key) => {
    if (acc === undefined || acc === null) return undefined;
    return acc[key];
  }, obj);
}

const live = await fetch("https://ampworkshop.pages.dev/api/content").then((r) => r.json());
const rows = Object.entries(live.patches).map(([key, value]) => {
  const fromSource = get(source, key);
  const same = JSON.stringify(fromSource) === JSON.stringify(value);
  return { key, source: fromSource, live: value, same };
});

console.log(`live rev ${live.rev}, ${rows.length} published patches\n`);
for (const r of rows) {
  const s = typeof r.source === "string" ? r.source : JSON.stringify(r.source);
  const l = typeof r.live === "string" ? r.live : JSON.stringify(r.live);
  console.log(`${r.same ? "SAME  " : "DIFF  "}${r.key}\n   code: ${s}\n   live: ${l}\n`);
}
console.log("counts:", rows.filter((r) => r.same).length, "already in code,", rows.filter((r) => !r.same).length, "real overrides");

await server.close();
