import { Route, Routes } from "react-router-dom";
import type { ComponentType } from "react";

/**
 * The route table, in one piece.
 *
 * Three consumers need it and were each holding their own copy: `App.tsx` (lazy,
 * for the browser), `src/ssr/render.tsx` (eager, for the pre-rendered HTML), and
 * `main.tsx` (which needs the module for the address in the URL before it mounts).
 * A fourth - `config/pages.ts` - derives the prerender and sitemap list from the
 * static entries here.
 */
export type PageName =
  | "home"
  | "diagnose"
  | "guide"
  | "library"
  | "codes"
  | "notFound"
  | "passes"
  | "account"
  | "stamps"
  | "ranking"
  | "rider"
  | "inventory"
  | "friends"
  | "achievements"
  | "service"
  | "fleet"
  | "dirt"
  | "reviews"
  | "requests"
  | "labs"
  | "legal"
  | "dev";

export interface RouteDef {
  path: string;
  page: PageName;
  /**
   * Reachable, but kept out of `STATIC_PATHS` - so no pre-rendered file, no sitemap
   * entry and no nav listing. The editing panel is the only one: it has nothing a
   * crawler should index, and a published `/dev/index.html` would advertise it.
   */
  hidden?: boolean;
}

/** Order matters: react-router picks the first match, and `*` must stay last. */
export const ROUTE_DEFS: RouteDef[] = [
  { path: "/", page: "home" },
  { path: "/diagnose", page: "diagnose" },
  { path: "/library", page: "library" },
  { path: "/codes", page: "codes" },
  { path: "/guide/:slug", page: "guide" },
  { path: "/service", page: "service" },
  { path: "/fleet", page: "fleet" },
  { path: "/electric-dirt-bike-repair", page: "dirt" },
  { path: "/labs", page: "labs" },
  /*
   * Listed, not hidden: the reviews are the shop's social proof and a customer sent a
   * link to them should land on a real page with a real title, not on the catch-all.
   */
  { path: "/reviews", page: "reviews" },
  { path: "/passes", page: "passes" },
  { path: "/requests", page: "requests" },
  /*
   * The three policy documents share one page component and pick their content from the
   * pathname. They are listed rather than hidden: a customer looking for the refund policy
   * from a search engine should find it, and a checkout link that 404s is worse than none.
   */
  { path: "/terms", page: "legal" },
  { path: "/privacy", page: "legal" },
  { path: "/refund", page: "legal" },
  { path: "/account", page: "account", hidden: true },
  { path: "/stamps", page: "stamps", hidden: true },
  { path: "/ranking", page: "ranking", hidden: true },
  { path: "/rider", page: "rider", hidden: true },
  { path: "/inventory", page: "inventory", hidden: true },
  { path: "/friends", page: "friends", hidden: true },
  { path: "/achievements", page: "achievements", hidden: true },
  { path: "/dev", page: "dev", hidden: true },
  { path: "*", page: "notFound" },
];

/** Concrete, publishable paths - the `*` catch-all has no address, `:slug` needs a value. */
export const STATIC_PATHS = ROUTE_DEFS.filter((r) => !r.hidden).map((r) => r.path).filter(
  (p) => p !== "*" && !p.includes(":"),
);

/** Routes that exist in the app but must stay out of the index; feeds robots.txt. */
export const HIDDEN_PATHS = ROUTE_DEFS.filter((r) => r.hidden).map((r) => r.path);

/** Which page a URL renders, mirroring the matcher above without needing a router. */
export function pageForPath(path: string): PageName {
  const clean = path.replace(/\/+$/, "") || "/";
  const exact = ROUTE_DEFS.find((r) => r.path === clean);
  if (exact) return exact.page;
  if (clean.startsWith("/guide/")) return "guide";
  return ROUTE_DEFS[ROUTE_DEFS.length - 1].page;
}

export function RouteTable({ pages }: { pages: Record<PageName, ComponentType> }) {
  return (
    <Routes>
      {ROUTE_DEFS.map((r) => {
        const Page = pages[r.page];
        return <Route key={r.path} path={r.path} element={<Page />} />;
      })}
    </Routes>
  );
}
