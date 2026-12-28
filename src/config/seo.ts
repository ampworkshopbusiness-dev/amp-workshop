/**
 * Single source of truth for the public origin.
 *
 * Set VITE_SITE_URL in the environment (and .env.production) once the domain is
 * bought - canonical tags, OG URLs, sitemap and robots all read from here, so
 * going live is a one-line change rather than a search-and-replace.
 */
const raw = (import.meta.env.VITE_SITE_URL as string | undefined) ?? "";

export const siteUrl = raw.replace(/\/+$/, "");

/** The address the host really answers. Pages sends `/service` to `/service/`, so a page needs the slash; a file does not. */
export const served = (path: string): string => (path.endsWith("/") || /\.\w+$/.test(path) ? path : `${path}/`);

/** Absolute URL for a path, or "" when no domain is configured yet. */
export function absolute(path: string): string {
  if (!siteUrl) return "";
  return `${siteUrl}${served(path.startsWith("/") ? path : `/${path}`)}`;
}

/** True once a real origin is configured - gates canonical/OG emission so previews don't leak localhost. */
export const seoLive = siteUrl.length > 0;
