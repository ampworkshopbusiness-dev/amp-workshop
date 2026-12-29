import { site, symptomBySlug, symptoms } from "../data";
import { copy } from "../data/copy";
import { HIDDEN_PATHS, STATIC_PATHS } from "../routes";
import { plain } from "../components/ui/Rich";
import { absolute } from "./seo";

/**
 * Head metadata for every addressable route, in one place.
 *
 * It used to live inline in each page's `useSeo` call, which was fine while only
 * the client rendered these tags. Pre-rendered HTML now needs the same values at
 * build time, and a page can't be asked for its title without mounting it - so
 * the derivation lives here and both sides read it. One source means a page and
 * its pre-rendered `<head>` cannot disagree.
 *
 * `ROUTES` is the same list the sitemap and the pre-render loop walk, so a new
 * symptom can't be published into the library and forgotten in the sitemap the
 * way one page's own tool was.
 */
export interface PageMeta {
  title: string;
  /** Used for both `description` and `og:description`, so it stays short. */
  description: string;
  path: string;
  type: "website" | "article";
  /** Absolute OG image, or "" while no site origin is configured. */
  image: string;
  /** Set on the routed-but-unlisted pages; becomes `meta robots` and a robots.txt rule. */
  noindex?: boolean;
}

/**
 * Facebook and Google clip an over-long description mid-word, which reads worse
 * than a short one, so the authored intro is trimmed to fit. Preference order:
 * whole sentences, then the last punctuation break inside the budget, then a word.
 */
function summarize(text: string, max = 185): string {
  const clean = plain(text).trim();
  if (clean.length <= max) return clean;

  const sentences = clean.match(/[^.!?]+[.!?]+/g) ?? [];
  let whole = "";
  for (const s of sentences) {
    if (whole && (whole + s).length > max) break;
    whole += s;
  }
  // A first sentence can itself run past the budget, so "fits" means both bounds.
  if (whole.length >= 110 && whole.length <= max) return whole.trim();

  // Either one short sentence (a preview card looks empty) or one long one past
  // the budget: cut inside the limit at punctuation rather than mid-phrase.
  const window = clean.slice(0, max);
  const punct = Math.max(...[".", ";", ",", "-"].map((p) => window.lastIndexOf(p)));
  if (punct >= 110) return window.slice(0, punct + 1).trim();

  return `${window.slice(0, Math.max(0, window.lastIndexOf(" "))).trim()}…`;
}

/**
 * Built per call rather than once at import.
 *
 * `src/main.tsx` mutates the content graph with the published overlay a few hundred
 * milliseconds after these modules are evaluated, so a title composed at module scope
 * would freeze the bundle's wording: change the tagline from the panel and every
 * `<h1>` on the page updates while the tab title and the `og:title` it mirrors stay
 * behind. The library and service entries below were already functions for
 * the same reason.
 */
function homeMeta(): PageMeta {
  const s = site.service;
  return {
    title: `Mobile e-bike repair near ${s.from} - ${site.brand}`,
    // Under ~190 characters: search results and Facebook both clip past that.
    // The radius is the reach claim the page still makes by prose; the town list is
    // what the coverage panel renders, so it is not quoted here.
    description: `Interactive e-bike troubleshooting and mobile repair within ${s.radiusMiles} miles of ${s.from}. Work through the guided checks and see the likely cause, with animations.`,
    path: "/",
    type: "website",
    image: absolute("/og.png"),
  };
}

function diagnoseMeta(): PageMeta {
  return {
    title: `Diagnose my e-bike - ${site.brand}`,
    description:
      "Pick what your e-bike is doing, then follow the checks in the order that rules causes out fastest. Ranked suspects, explained with animations, parts listed.",
    path: "/diagnose",
    type: "website",
    image: absolute("/og.png"),
  };
}

/** Authored volume, so the library's snippet always states what's really there. */
function libraryMeta(): PageMeta {
  const count = symptoms.length;
  const checks = symptoms.reduce((n, s) => n + s.questions.length, 0);
  return {
    title: `E-bike symptom library - ${count} guided paths - ${site.brand}`,
    description: `${count} e-bike symptom paths, ${checks} guided checks and ${symptoms.reduce(
      (n, s) => n + s.causes.length,
      0,
    )} ranked causes. Each one is a step-by-step check.`,
    path: "/library",
    type: "website",
    image: absolute("/og.png"),
  };
}

function codesMeta(): PageMeta {
  return {
    title: `E-bike error codes explained - ${site.brand}`,
    description: summarize(
      "What an e-bike display code is reporting, which ones mean a part has failed, and the test for each. Nine fault mechanisms explained, plus the brand code formats and what can honestly be said about them.",
    ),
    path: "/codes",
    type: "website",
    image: absolute("/og.png"),
  };
}

function serviceMeta(): PageMeta {
  const s = site.service;
  return {
    title: `E-bike repair prices near ${s.from} - ${site.brand}`,
    // Grows with the hotspot list, so it goes through the same trim as the guides.
    // Kept under the trim budget with the rate rule inside it: a description that
    // says "$10 visit fee" without the trip clause is the contradiction again, only
    // in the search result. The drop-off clause earns its characters because the fee is
    // what a reader comparing towns is searching on - at 183, there is no room for both
    // unless the trip clause is allowed to say "when higher". It says "curbside" and
    // not the town because the base and the curb are the same town now, and naming
    // Cupertino twice in one line reads like a Cupertino job is free.
    description: summarize(
      `Mobile e-bike repair within ${s.radiusMiles} miles of ${s.from} - ${s.hotspots.join(", ")}. $${s.hourlyRateUsd}/hr plus a $${s.calloutUsd} visit fee, or the trip when higher. A curbside drop-off pays no visit fee.`,
    ),
    path: "/service",
    type: "website",
    image: absolute("/og.png"),
  };
}

/**
 * One hub, several labs. The active tab lives in the query, so the head metadata
 * describes the page rather than whichever lab the reader opened - the per-lab
 * titles that used to live on /tuning and /speed are the 301s in `public/_redirects`.
 */
const LABS: PageMeta = {
  title: "E-bike simulation: current limits, hypothetical speed, pack numbers, builds and tuning",
  description:
    "Interactive models: what a kit, a pack and your legs add up to in miles and dollars, what the two current limits and a cutoff actually do, what your parts would give if nothing held them back, and what each tuning change buys and costs.",
  path: "/labs",
  type: "website",
  image: absolute("/og.png"),
};

function passesMeta(): PageMeta {
  return {
    title: `E-bike repair membership - ${site.brand}`,
    description:
      "Finding out what's wrong stays free. The membership opens every paid teardown, cuts 10% off the visit fee (15% on yearly), and gets email replies on your own diagnosis. $12/month or $99/year, cancel anytime.",
    path: "/passes",
    type: "website",
    image: absolute("/og.png"),
  };
}

/**
 * The reviews page. The count is read off the same array the page renders, so a
 * snippet cannot advertise quotes the page no longer holds - the same reason the
 * library derives its own numbers instead of storing them.
 */
function reviewsMeta(): PageMeta {
  const quotes = copy.reviews.items.length;
  return {
    title: `Mobile e-bike repair reviews - ${site.brand}`,
    description: summarize(
      `What customers said after a mobile e-bike repair, quoted word for word: ${quotes} written reviews, and the form to leave one of your own.`,
    ),
    path: "/reviews",
    type: "website",
    image: absolute("/og.png"),
  };
}

/**
 * The editing panel. Listed here so its head tags come from the same registry as
 * every other page, but kept out of `ROUTES` by the route's `hidden` flag - a
 * published `/dev/index.html` would advertise the panel in every crawler's index.
 */
function devMeta(): PageMeta {
  return {
    title: `Editing panel - ${site.brand}`,
    description: "Private content studio. Not part of the site, and not for visitors.",
    path: "/dev",
    type: "website",
    image: "",
    noindex: true,
  };
}

/**
 * The member's own page. Like `/dev`, it is reached from the header but kept out of
 * `STATIC_PATHS`: it has nothing a crawler should index, and pre-rendering a page whose
 * whole body depends on a cookie would only publish the signed-out state.
 */
function accountMeta(): PageMeta {
  return {
    title: `Your account - ${site.brand}`,
    description: "See your membership, renewal date, saved bike and message thread on this browser.",
    path: "/account",
    type: "website",
    image: "",
    noindex: true,
  };
}

/**
 * The customer-facing stamp card. Its card state comes from a saved-bike code or an
 * account cookie, so it stays hidden from pre-rendering like `/account`.
 */
function stampsMeta(): PageMeta {
  return {
    title: `Your stamp card - ${site.brand}`,
    description: "Track repair stamps, available bench rewards, card status and expiry history on your digital stamp card.",
    path: "/stamps",
    type: "website",
    image: "",
    noindex: true,
  };
}

/**
 * The catch-all's own head, used only for `dist/404.html`. A mistyped URL should
 * answer 404 with a page that says so - not the home page's title wearing a 200 -
 * and a 404 file must never carry a canonical or an OG URL, because neither of
 * those addresses exists.
 */
export function notFoundMeta(): PageMeta {
  return {
    title: `Page not found - ${site.brand}`,
    description: "That address does not exist. The troubleshooter, the guides and the repair service are all one click from the home page.",
    path: "/404",
    type: "website",
    image: "",
    noindex: true,
  };
}

/**
 * The three policy documents, which share one component and differ only by pathname.
 * The descriptions are written out rather than derived from the copy because a search
 * snippet for a policy page should say what is answered there, not quote a heading.
 */
const LEGAL_META: Record<string, PageMeta> = {
  "/terms": {
    title: `Terms of use - ${site.brand}`,
    description: summarize(
      "What the site is for, what a repair costs and how it is booked, how the membership renews and cancels, and what a one-person shop can and cannot promise.",
    ),
    path: "/terms",
    type: "website",
    image: absolute("/og.png"),
  },
  "/privacy": {
    title: `Privacy - ${site.brand}`,
    description: summarize(
      "What this site holds about you, what it never collects, who else sees a piece of it, and how long each record lives before it expires on its own.",
    ),
    path: "/privacy",
    type: "website",
    image: absolute("/og.png"),
  },
  "/refund": {
    title: `Refunds and cancellations - ${site.brand}`,
    description: summarize(
      "How to stop a renewing membership, what happens to a period already paid for, and what to expect when a repair did not hold.",
    ),
    path: "/refund",
    type: "website",
    image: absolute("/og.png"),
  },
};

/** The shop's name goes on the end only when the whole title still fits in a search result. */
const named = (title: string) => (title.length + site.brand.length + 3 > 60 ? title : `${title} - ${site.brand}`);

export function guideMeta(slug: string): PageMeta | undefined {
  const symptom = symptomBySlug.get(slug);
  if (!symptom) return undefined;
  return {
    // Authored prose uses *emphasis*, which a <title> would show as asterisks.
    title: named(plain(symptom.guideTitle)),
    description: summarize(symptom.guideIntro),
    path: `/guide/${symptom.slug}`,
    type: "article",
    image: absolute("/og.png"),
  };
}

/** The fixed pages; guide paths are handled by `guideMeta`. */
const STATIC: Record<string, () => PageMeta> = {
  "/": homeMeta,
  "/diagnose": diagnoseMeta,
  "/library": libraryMeta,
  "/codes": codesMeta,
  "/service": serviceMeta,
  "/fleet": () => ({
    title: `E-bike fleet maintenance for rental shops - ${site.brand}`,
    description: `Monthly on-site checks for every e-bike in your fleet, $25 a bike, with priority repairs. Mobile, within ${site.service.radiusMiles} miles of ${site.service.from}. First visit free.`,
    path: "/fleet",
    type: "website",
    image: absolute("/og.png"),
  }),
  "/electric-dirt-bike-repair": () => ({
    title: `Electric dirt bike repair near ${site.service.from} - ${site.brand}`,
    description: summarize(copy.dirt.meta),
    path: "/electric-dirt-bike-repair",
    type: "website",
    image: absolute("/og.png"),
  }),
  "/labs": () => LABS,
  "/passes": passesMeta,
  "/reviews": reviewsMeta,
  "/requests": () => ({
    title: `${copy.requests.h1} - ${site.brand}`,
    description: summarize(copy.requests.meta),
    path: "/requests",
    type: "website",
    image: absolute("/og.png"),
  }),
  "/terms": () => LEGAL_META["/terms"],
  "/privacy": () => LEGAL_META["/privacy"],
  "/refund": () => LEGAL_META["/refund"],
  "/account": accountMeta,
  "/stamps": stampsMeta,
  "/achievements": () => ({
    title: `${copy.ranking.deeds.h1} - ${site.brand}`,
    description: summarize(copy.ranking.deeds.lead),
    path: "/achievements",
    type: "website",
    image: "",
    noindex: true,
  }),
  "/inventory": () => ({
    title: `${copy.inventory.title} - ${site.brand}`,
    description: summarize(copy.inventory.lead),
    path: "/inventory",
    type: "website",
    image: "",
    noindex: true,
  }),
  "/friends": () => ({
    title: `${copy.friends.title} - ${site.brand}`,
    description: summarize(copy.friends.lead),
    path: "/friends",
    type: "website",
    image: "",
    noindex: true,
  }),
  "/rider": () => ({
    title: `${copy.ranking.editor.title} - ${site.brand}`,
    description: summarize(copy.ranking.editor.lead),
    path: "/rider",
    type: "website",
    image: "",
    noindex: true,
  }),
  "/ranking": () => ({
    title: `${copy.ranking.h1} - ${site.brand}`,
    description: summarize(copy.ranking.lead),
    path: "/ranking",
    type: "website",
    image: "",
    noindex: true,
  }),
  "/dev": devMeta,
};

/**
 * Meta for an address. Unknown guide slugs resolve to the library, matching the
 * fallback the `Guide` page renders, so no route ever ships an empty title.
 */
export function pageMeta(path: string): PageMeta {
  const clean = path.replace(/\/+$/, "") || "/";
  const staticEntry = STATIC[clean];
  if (staticEntry) return staticEntry();
  if (clean.startsWith("/guide/")) {
    return guideMeta(decodeURIComponent(clean.slice("/guide/".length))) ?? libraryMeta();
  }
  return libraryMeta();
}

/**
 * Every address that should exist as a real file. The pre-render loop and the
 * sitemap both walk this list, and the guide paths come from the corpus rather
 * than being typed out again - which is how one route once ended up in the site
 * but missing from the sitemap.
 */
export const ROUTES: string[] = [
  ...STATIC_PATHS,
  ...symptoms.map((s) => `/guide/${s.slug}`),
];

/**
 * Routed, but kept out of both crawler files. Derived from the `hidden` flag on the
 * route rather than a list here, so hiding a page from the nav cannot leave it in
 * sitemap.xml with a title meant for the library - the failure the shared registry
 * exists to prevent.
 */
export const NO_INDEX: string[] = HIDDEN_PATHS;

/** Crawler hints, keyed here so the weights stay next to the route list. */
const WEIGHTS: Record<string, { priority: string; freq: "weekly" | "monthly" }> = {
  "/": { priority: "0.9", freq: "weekly" },
  "/diagnose": { priority: "1.0", freq: "weekly" },
  "/library": { priority: "0.8", freq: "weekly" },
  "/codes": { priority: "0.9", freq: "weekly" },
  "/labs": { priority: "0.85", freq: "weekly" },
  "/service": { priority: "1.0", freq: "monthly" },
  "/fleet": { priority: "0.8", freq: "monthly" },
  "/electric-dirt-bike-repair": { priority: "0.9", freq: "monthly" },
  "/passes": { priority: "0.6", freq: "monthly" },
  /* Below the service pages: nine short quotes are a reason to trust the shop, not a
     reason to crawl it often. Left off the fallback above, which would file it with
     the primary pages. */
  "/reviews": { priority: "0.5", freq: "monthly" },
};

export function sitemapWeight(path: string) {
  return WEIGHTS[path] ?? { priority: "0.7", freq: "monthly" as const };
}
