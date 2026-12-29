import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentType } from "react";
import { MemoryRouter } from "react-router-dom";
import { Layout } from "../components/Layout";
import { RouteTable } from "../routes";
import type { PageName } from "../routes";
import { Diagnose } from "../pages/Diagnose";
import { Guide } from "../pages/Guide";
import { Home } from "../pages/Home";
import { Library, NotFound } from "../pages/Library";
import { ErrorCodes } from "../pages/ErrorCodes";
import { Passes } from "../pages/Passes";
import { Service } from "../pages/Service";
import { Fleet } from "../pages/Fleet";
import { DirtBikes } from "../pages/DirtBikes";
import { Requests } from "../pages/Requests";
import { Reviews } from "../pages/Reviews";
import { Labs } from "../pages/Labs";
import { Dev } from "../pages/Dev";
import { Account } from "../pages/Account";
import { Stamps } from "../pages/Stamps";
import { Ranking } from "../pages/Ranking";
import { Inventory } from "../pages/Inventory";
import { Friends } from "../pages/Friends";
import { Rider } from "../pages/Rider";
import { Achievements } from "../pages/Achievements";
import { Legal } from "../pages/Legal";

/**
 * Server-side render for the pre-render step.
 *
 * The components are imported eagerly, unlike `App.tsx`: a synchronous
 * `renderToStaticMarkup` pass resolves no promises, so a `lazy()` boundary would
 * write its "loading…" fallback into every file instead of the content. The client
 * keeps the lazy split, so a visitor from a search result still downloads one page's
 * chunk rather than the whole corpus.
 *
 * `RouteTable` is shared with `App.tsx`, so a page added to the router is
 * automatically pre-rendered at the same path with the same element.
 *
 * `MemoryRouter` rather than `StaticRouter` because react-router v7 exports it
 * unconditionally and all that is needed here is one `useLocation()` answer and one
 * `/guide/:slug` match.
 */
const PAGES: Record<PageName, ComponentType> = {
  home: Home,
  diagnose: Diagnose,
  guide: Guide,
  library: Library,
  codes: ErrorCodes,
  notFound: NotFound,
  passes: Passes,
  account: Account,
  stamps: Stamps,
  ranking: Ranking,
  rider: Rider,
  inventory: Inventory,
  friends: Friends,
  achievements: Achievements,
  service: Service,
  fleet: Fleet,
  dirt: DirtBikes,
  requests: Requests,
  reviews: Reviews,
  legal: Legal,
  labs: Labs,
  // Satisfies the exhaustive record; never actually pre-rendered, because
  // `STATIC_PATHS` drops hidden routes. A `/dev/index.html` on the live site would
  // advertise the panel to anyone who guessed the path.
  dev: Dev,
};

export function renderRoute(path: string): string {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Layout>
        <RouteTable pages={PAGES} />
      </Layout>
    </MemoryRouter>,
  );
}
