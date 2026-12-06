/**
 * Shared origin resolution for the build scripts.
 *
 * Vite only substitutes `%VAR%` for variables it actually sees defined, so the
 * placeholder survives into `dist/index.html` when the env var is unset and both
 * scripts have to do the replacement themselves. Kept here so `og:image`, the
 * sitemap and the canonical URLs are all written from one value.
 */
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvFile(file) {
  if (!existsSync(file)) return {};
  const out = {};
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#")) out[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return out;
}

/** Trailing-slash-free public origin, or "" when no domain is configured yet. */
export function resolveOrigin(root) {
  const fileEnv = {
    ...loadEnvFile(resolve(root, ".env")),
    ...loadEnvFile(resolve(root, ".env.production")),
    ...loadEnvFile(resolve(root, ".env.local")),
  };
  return (process.env.VITE_SITE_URL ?? fileEnv.VITE_SITE_URL ?? "").replace(/\/+$/, "");
}
