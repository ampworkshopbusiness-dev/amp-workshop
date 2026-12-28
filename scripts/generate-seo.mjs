/**
 * Emits dist/sitemap.xml and dist/robots.txt from the real authored content.
 *
 * Reads the route list from `src/config/pages.ts` through Vite's SSR module
 * loader rather than hardcoding paths here: that file is what the pages use for
 * their own head tags and what `prerender.mjs` walks to write files, so the three
 * cannot drift. (They had drifted - one route was rendered and never listed.)
 *
 * HTML placeholders belong to prerender.mjs, which runs ahead of this in
 * `npm run build`; this script only writes the two crawler files. Routes flagged
 * `hidden` in the route table are absent from `ROUTES` (so never sitemapped) and
 * arrive as `NO_INDEX`, which becomes the `Disallow:` lines below.
 *
 * Skips cleanly when VITE_SITE_URL is unset so a preview build can't publish a
 * localhost sitemap.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createServer } from "vite";
import { resolveOrigin } from "./site-url.mjs";

const root = process.cwd();
const origin = resolveOrigin(root);

if (!origin) {
  console.log("[seo] VITE_SITE_URL is empty - skipping sitemap/robots. Set it once the domain is live.");
  process.exit(0);
}

if (!/^https?:\/\//.test(origin)) {
  console.error(`[seo] VITE_SITE_URL must include the scheme, got "${origin}"`);
  process.exit(1);
}

const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let pages;
let seo;
try {
  pages = await server.ssrLoadModule("/src/config/pages.ts");
  seo = await server.ssrLoadModule("/src/config/seo.ts");
} finally {
  await server.close();
}

const escape = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const today = new Date().toISOString().slice(0, 10);

const url = (loc, priority, freq) =>
  `  <url><loc>${escape(loc)}</loc><lastmod>${today}</lastmod><changefreq>${freq}</changefreq><priority>${priority}</priority></url>`;

const urls = pages.ROUTES.map((path) => {
  const w = pages.sitemapWeight(path);
  return url(`${origin}${seo.served(path)}`, w.priority, w.freq);
});

mkdirSync(resolve(root, "dist"), { recursive: true });

writeFileSync(
  resolve(root, "dist/sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>
`,
);

const disallow = (pages.NO_INDEX ?? []).map((path) => `Disallow: ${path}`).join("\n");

writeFileSync(
  resolve(root, "dist/robots.txt"),
  `User-agent: *
Allow: /
${disallow ? `${disallow}\n` : ""}
Sitemap: ${origin}/sitemap.xml
`,
);

console.log(`[seo] wrote sitemap.xml (${urls.length} urls) and robots.txt for ${origin}`);
