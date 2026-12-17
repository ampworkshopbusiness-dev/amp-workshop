import { useEffect } from "react";
import { absolute, seoLive } from "../config/seo";

function upsertMeta(attr: "name" | "property", key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute("content", content);
}

function upsertLink(rel: string, href: string) {
  let el = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
  if (!el) {
    el = document.createElement("link");
    el.rel = rel;
    document.head.appendChild(el);
  }
  el.href = href;
}

/**
 * Per-route title, description, canonical and Open Graph tags.
 *
 * `scripts/prerender.mjs` already writes these into the HTML for the address you
 * landed on, using the same `pageMeta()` values, so crawlers and no-JS visitors
 * get them without running anything. This hook is what keeps them correct for the
 * rest of the session, since client-side navigation never reloads the document.
 *
 * `noindex` is only written when true. Absent means the default `index,follow`, and
 * stating it on every page would give the tag something to contradict later - a
 * staging deploy wanting the whole site out of the index, for instance.
 */
export function useSeo({
  title,
  description,
  path,
  image,
  type = "website",
  noindex = false,
}: {
  title: string;
  description: string;
  path: string;
  image?: string;
  type?: "website" | "article";
  noindex?: boolean;
}) {
  useEffect(() => {
    document.title = title;
    upsertMeta("name", "description", description);
    upsertMeta("property", "og:title", title);
    upsertMeta("property", "og:description", description);
    upsertMeta("property", "og:type", type);
    if (image) upsertMeta("property", "og:image", image);
    if (noindex) upsertMeta("name", "robots", "noindex,nofollow");
    /* Clearing it matters: after visiting a noindex route the SPA keeps the same <head>,
       and a robots tag left behind would mark every later public page noindex too. */
    else document.head.querySelector('meta[name="robots"]')?.remove();

    const canonical = absolute(path);
    if (seoLive && canonical) {
      upsertMeta("property", "og:url", canonical);
      upsertLink("canonical", canonical);
    }
  }, [title, description, path, image, type, noindex]);
}
