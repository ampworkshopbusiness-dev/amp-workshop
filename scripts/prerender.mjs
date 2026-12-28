/**
 * Writes one real HTML file per route into dist/, with the page's own content and
 * head tags, from the built SPA shell.
 *
 * Why this exists: the site is client-rendered, so without it a crawler fetching
 * /guide/ebike-hub-motor-noise gets `<div id="root"></div>` plus the generic home
 * page title - on exactly the pages built for search traffic. Facebook behaves the
 * same way with og:description, so shares of a guide read as shares of the site.
 *
 * The route list and the head values come from `src/config/pages.ts`, which the
 * pages themselves use at runtime, so a pre-rendered `<title>` cannot drift from
 * the title the app sets five seconds later in the browser.
 *
 * Run after `vite build` (it rewrites dist/index.html) and before
 * `generate-seo.mjs`, which reads the origin the same way via site-url.mjs.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createServer } from "vite";
import { resolveOrigin } from "./site-url.mjs";

const root = process.cwd();
const origin = resolveOrigin(root);

const shellPath = resolve(root, "dist/index.html");
if (!existsSync(shellPath)) {
  console.error("[prerender] dist/index.html is missing - run `vite build` first.");
  process.exit(1);
}
const shell = readFileSync(shellPath, "utf8");

const server = await createServer({
  root,
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let renderRoute;
let routes;
let hiddenRoutes;
let pageMeta;
let notFound;
let served;
try {
  const ssr = await server.ssrLoadModule("/src/ssr/render.tsx");
  const pages = await server.ssrLoadModule("/src/config/pages.ts");
  served = (await server.ssrLoadModule("/src/config/seo.ts")).served;
  renderRoute = ssr.renderRoute;
  routes = pages.ROUTES;
  hiddenRoutes = pages.NO_INDEX;
  pageMeta = pages.pageMeta;
  notFound = pages.notFoundMeta;
} finally {
  await server.close();
}

const attr = (s) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Swap the shell's static title/description and append the per-page tags.
 *
 * og:url and canonical stay out while `origin` is empty for the same reason
 * `useSeo` gates them: a preview deploy must not publish a localhost canonical.
 */
function applyHead(html, meta) {
  const injected = [
    `<meta property="og:title" content="${attr(meta.title)}" />`,
    `<meta property="og:description" content="${attr(meta.description)}" />`,
  ];
  if (meta.noindex) {
    // The hidden routes ship as files but stay out of the index: robots.txt
    // disallows them, and the page itself has to agree.
    injected.push(`<meta name="robots" content="noindex" />`);
  }
  if (origin) {
    const url = `${origin}${served(meta.path)}`;
    injected.push(
      `<meta property="og:url" content="${attr(url)}" />`,
      `<link rel="canonical" href="${attr(url)}" />`,
    );
  }

  let out = html
    .replace(/<title>[\s\S]*?<\/title>/, () => `<title>${attr(meta.title)}</title>`)
    .replace(
      /<meta property="og:type"[^>]*>/,
      () => `<meta property="og:type" content="${attr(meta.type)}" />`,
    )
    .replace(/<meta\s+name="description"[\s\S]*?\/>/, () => `<meta name="description" content="${attr(meta.description)}" />`)
    .replace("</head>", `    ${injected.join("\n    ")}\n  </head>`);

  return out.replaceAll("%VITE_SITE_URL%", origin);
}

let written = 0;
for (const path of routes) {
  const markup = renderRoute(path);
  if (!markup.includes("<main")) {
    console.error(`[prerender] ${path} rendered no layout - aborting instead of shipping empty pages.`);
    process.exit(1);
  }
  // Only an unknown address may render the not-found body. Hitting this means a
  // path is listed for publishing but does not match a route, which would otherwise
  // ship a friendly 404 as if it were the page.
  if (markup.includes("Nothing at that address")) {
    console.error(`[prerender] ${path} matched the not-found route - check src/routes.tsx.`);
    process.exit(1);
  }

  const meta = pageMeta(path);
  // A route with no entry in the registry would otherwise ship the library's title
  // and description on a different URL, which reads as duplicated content.
  if (meta.path !== path) {
    console.error(`[prerender] ${path} has no entry in src/config/pages.ts (got ${meta.path}).`);
    process.exit(1);
  }
  const page = applyHead(shell, meta).replace(
    /<div id="root"><\/div>/,
    () => `<div id="root">${markup}</div>`,
  );

  const target = path === "/" ? shellPath : resolve(root, "dist", path.slice(1), "index.html");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, page);
  written += 1;
}

/*
 * The hidden client-only routes as real files. A _redirects rewrite to
 * /index.html answers these with a 308 chain to "/" on Cloudflare Pages - the
 * Account link opening the home page, again - so they get prerendered instead:
 * the file answers 200 with the signed-out shell, and React takes over from
 * there exactly as it did under the SPA catch-all.
 */
for (const path of hiddenRoutes) {
  const markup = renderRoute(path);
  if (!markup.includes("<main") || markup.includes("Nothing at that address")) {
    console.error(`[prerender] ${path} did not render its own page - check src/routes.tsx.`);
    process.exit(1);
  }
  const meta = pageMeta(path);
  if (meta.path !== path) {
    console.error(`[prerender] ${path} has no entry in src/config/pages.ts (got ${meta.path}).`);
    process.exit(1);
  }
  const page = applyHead(shell, meta).replace(
    /<div id="root"><\/div>/,
    () => `<div id="root">${markup}</div>`,
  );
  const target = resolve(root, "dist", path.slice(1), "index.html");
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, page);
  written += 1;
}

/*
 * The 404 file. Cloudflare Pages serves dist/404.html - with a real 404 status -
 * for any address that matches no file, which is what lets public/_redirects drop
 * its SPA catch-all: a mistyped URL now answers 404 instead of the home page
 * wearing a 200.
 */
const missing = renderRoute("/definitely-not-a-real-page");
if (!missing.includes("Nothing at that address")) {
  console.error("[prerender] the not-found route did not render - check src/routes.tsx.");
  process.exit(1);
}
let missingPage = applyHead(shell, notFound()).replace(
  /<div id="root"><\/div>/,
  () => `<div id="root">${missing}</div>`,
);
if (origin) {
  // A 404 has no address of its own, so the canonical and og:url that every real
  // page gets would here point at a URL that does not exist. Strip both.
  missingPage = missingPage
    .replace(/\s*<link rel="canonical"[^>]*>/, "")
    .replace(/\s*<meta property="og:url"[^>]*>/, "");
}
writeFileSync(resolve(root, "dist/404.html"), missingPage);
written += 1;

const leftovers = routes.filter((path) => {
  const file = path === "/" ? shellPath : resolve(root, "dist", path.slice(1), "index.html");
  return readFileSync(file, "utf8").includes("%VITE_SITE_URL%");
});

console.log(
  `[prerender] wrote ${written} pages (${origin || "no VITE_SITE_URL - relative OG/canonical skipped"})`,
);
if (leftovers.length) {
  console.error(`[prerender] unresolved placeholder in: ${leftovers.join(", ")}`);
  process.exit(1);
}
