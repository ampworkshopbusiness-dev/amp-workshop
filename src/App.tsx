import { lazy, Suspense, useEffect, useState } from "react";
import type { ComponentType } from "react";
import { BrowserRouter } from "react-router-dom";
import { Layout } from "./components/Layout";
import { MotionRoot } from "./components/fx/MotionRoot";
import { RouteStage } from "./components/fx/RouteStage";
import { LabSkeleton } from "./components/ui/LabSkeleton";
import { RouteTable, pageForPath } from "./routes";
import type { PageName } from "./routes";

/**
 * Route-level code splitting. The content corpus is the bulk of the bundle, and a
 * visitor arriving for "e-bike brake noise" has no reason to download the battery
 * section first - so each page is its own chunk and only the shell is eager.
 *
 * `main.tsx` imports these same loader functions and awaits the one for the current
 * address, so the module is in the browser's map before the first render.
 */
const LOADERS: Record<PageName, () => Promise<{ default: ComponentType }>> = {
  home: () => import("./pages/Home").then((m) => ({ default: m.Home })),
  diagnose: () => import("./pages/Diagnose").then((m) => ({ default: m.Diagnose })),
  guide: () => import("./pages/Guide").then((m) => ({ default: m.Guide })),
  library: () => import("./pages/Library").then((m) => ({ default: m.Library })),
  codes: () => import("./pages/ErrorCodes").then((m) => ({ default: m.ErrorCodes })),
  notFound: () => import("./pages/Library").then((m) => ({ default: m.NotFound })),
  passes: () => import("./pages/Passes").then((m) => ({ default: m.Passes })),
  account: () => import("./pages/Account").then((m) => ({ default: m.Account })),
  stamps: () => import("./pages/Stamps").then((m) => ({ default: m.Stamps })),
  ranking: () => import("./pages/Ranking").then((m) => ({ default: m.Ranking })),
  rider: () => import("./pages/Rider").then((m) => ({ default: m.Rider })),
  inventory: () => import("./pages/Inventory").then((m) => ({ default: m.Inventory })),
  friends: () => import("./pages/Friends").then((m) => ({ default: m.Friends })),
  achievements: () => import("./pages/Achievements").then((m) => ({ default: m.Achievements })),
  service: () => import("./pages/Service").then((m) => ({ default: m.Service })),
  fleet: () => import("./pages/Fleet").then((m) => ({ default: m.Fleet })),
  dirt: () => import("./pages/DirtBikes").then((m) => ({ default: m.DirtBikes })),
  reviews: () => import("./pages/Reviews").then((m) => ({ default: m.Reviews })),
  requests: () => import("./pages/Requests").then((m) => ({ default: m.Requests })),
  legal: () => import("./pages/Legal").then((m) => ({ default: m.Legal })),
  labs: () => import("./pages/Labs").then((m) => ({ default: m.Labs })),
  dev: () => import("./pages/Dev").then((m) => ({ default: m.Dev })),
};

export async function loadPage(path: string): Promise<Partial<Record<PageName, ComponentType>>> {
  const page = pageForPath(path);
  const mod = await LOADERS[page]();
  return { [page]: mod.default };
}

const PAGES: Record<PageName, ComponentType> = {
  home: lazy(LOADERS.home),
  diagnose: lazy(LOADERS.diagnose),
  guide: lazy(LOADERS.guide),
  library: lazy(LOADERS.library),
  codes: lazy(LOADERS.codes),
  notFound: lazy(LOADERS.notFound),
  passes: lazy(LOADERS.passes),
  account: lazy(LOADERS.account),
  stamps: lazy(LOADERS.stamps),
  ranking: lazy(LOADERS.ranking),
  rider: lazy(LOADERS.rider),
  inventory: lazy(LOADERS.inventory),
  friends: lazy(LOADERS.friends),
  achievements: lazy(LOADERS.achievements),
  service: lazy(LOADERS.service),
  fleet: lazy(LOADERS.fleet),
  dirt: lazy(LOADERS.dirt),
  reviews: lazy(LOADERS.reviews),
  requests: lazy(LOADERS.requests),
  legal: lazy(LOADERS.legal),
  labs: lazy(LOADERS.labs),
  dev: lazy(LOADERS.dev),
};

export default function App({ eager }: { eager?: Partial<Record<PageName, ComponentType>> }) {
  const pages = { ...PAGES, ...eager };

  /**
   * Repaints the page when the content graph changes under it.
   *
   * The graph is mutated in place, so nothing about the tree's props changes when
   * a line is edited - React would not know to re-render and the old text would
   * stay on screen. This counter is the only thing that changes, and it changes
   * on every `bump()`, which the editing panel and the page editor both fire.
   *
   * `key={pathname}` on `<main>` in the layout means the page is rebuilt from
   * scratch on a route change, so a route change needs no bump of its own.
   */
  const [, setVersion] = useState(0);
  useEffect(() => {
    const onContent = () => setVersion((v) => v + 1);
    window.addEventListener("amp:content", onContent);
    return () => window.removeEventListener("amp:content", onContent);
  }, []);

  return (
    <BrowserRouter>
      <MotionRoot />
      <Layout>
        <RouteStage>
          <Suspense
            fallback={
              <div className="page">
                <LabSkeleton />
              </div>
            }
          >
            <RouteTable pages={pages} />
          </Suspense>
        </RouteStage>
      </Layout>
    </BrowserRouter>
  );
}
