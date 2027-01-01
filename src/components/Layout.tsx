import { Link, NavLink, useLocation } from "react-router-dom";
import { WorthBadge, useNetWorth, usePlayed } from "./ui/Rating";
import { lazy, Suspense, useEffect, useState, type ComponentType } from "react";
import { SettingsDock } from "./ui/SettingsDock";
import { MessageDock } from "./ui/MessageDock";
import { FxLayer } from "./ui/FxLayer";
import { EasterEggs } from "./fx/EasterEggs";
import type { CSSProperties, ReactNode } from "react";
import { site } from "../data/categories";
import { TOWNS } from "../data/geo";
import { copy } from "../data/copy";
import { Prose } from "./ui/Prose";
import { BrandMark } from "./ui/BrandMark";
import { AlsoVehiclesLine } from "./ui/AlsoVehicles";
import { absolute, seoLive } from "../config/seo";
import { livePage } from "../lib/live";
import { trackView } from "../lib/membership";
import { pageForPath } from "../routes";
import { useScrollFade } from "./home/useScrollFade";
import { useSiteTranslation } from "../lib/useSiteTranslation";

/**
 * Key written by `src/dev/store.ts` when the editing panel is opened with the passcode.
 *
 * Read as a literal rather than imported: the store depends on the content graph, and
 * `Layout` is in the shell chunk, so importing it here would put the whole corpus into
 * what every visitor downloads before first paint - the exact cost the route splitting
 * in `App.tsx` exists to avoid. A duplicated key string is the cheaper failure, and
 * `src/dev/store.ts` names the same one.
 */
const DEV_UNLOCKED_KEY = "amp.dev.unlocked";

/**
 * The page editor, loaded only for an unlocked session.
 *
 * It pulls in the content graph, which is the whole corpus, so it cannot sit in
 * the shell chunk every visitor downloads. A visitor never sees it: the panel
 * session flag has to be set first.
 */
const InlineEditor = lazy(() => import("./ui/InlineEditor").then((m) => ({ default: m.InlineEditor })));

/**
 * The comment layer: underlines over marked words, the composer, and the dock.
 *
 * Same reason as the editor - it is owner-only code, and none of it belongs in the
 * bundle a visitor downloads before first paint.
 */
const NotesLayer = lazy(() => import("./ui/NotesLayer").then((m) => ({ default: m.NotesLayer })));

const devUnlocked = () => {
  try {
    return typeof sessionStorage !== "undefined" && sessionStorage.getItem(DEV_UNLOCKED_KEY) === "1";
  } catch {
    // Private mode can throw on access rather than returning null. Unlisted is right there.
    return false;
  }
};

/**
 * Service-area business markup - the format "e-bike repair near me" actually
 * reads. Deliberately has no streetAddress: this is a mobile bench with no shop
 * premises, and inventing an address to chase the local pack is how listings get
 * suspended. `areaServed` plus the radius is the truthful equivalent.
 *
 * Telephone is published because `categories.ts` carries the shop's real number, and the
 * header offers the same number as a tap-to-call action: on a phone, a rider with a dead
 * motor three miles out is better served by a call than by a form.
 */
function localBusinessJsonLd() {
  const s = site.service;
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${absolute("/")}#business`,
    name: site.brand,
    description: `Mobile e-bike diagnosis and repair within ${s.radiusMiles} miles of ${s.from}.`,
    email: site.contactEmail,
    ...(site.contactPhone ? { telephone: site.contactPhone } : {}),
    url: absolute("/") || undefined,
    ...(site.instagram ? { sameAs: [`https://instagram.com/${site.instagram}`] } : {}),
    priceRange: `$${s.hourlyRateUsd}/hr + $${s.calloutUsd} minimum visit fee`,
    areaServed: [...new Set([s.from, ...TOWNS.map((t) => t.name), ...s.hotspots])].map((city) => ({
      "@type": "City",
      name: city,
    })),
    serviceArea: {
      "@type": "GeoCircle",
      geoMidpoint: { "@type": "GeoName", name: s.from },
      geoRadius: `${s.radiusMiles} mi`,
    },
    knowsAbout: [
      "e-bike repair",
      "hub motors",
      "battery testing and replacement",
      "electric bike electrical faults",
      "pedal assist sensors",
      "hydraulic brake service",
    ],
  };
}

/**
 * The handset mark for the two places a reader can start a call.
 *
 * Drawn here rather than from an icon set: it is one path, it inherits `currentColor` so
 * it follows the accent the reader picked, and it never has to load.
 */
function PhoneMark() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M6.6 3.6h2.7l1.4 3.9-2 1.4a11.6 11.6 0 0 0 5.4 5.4l1.4-2 3.9 1.4v2.7a2.1 2.1 0 0 1-2.3 2.1A16.6 16.6 0 0 1 4.5 5.9 2.1 2.1 0 0 1 6.6 3.6Z" />
    </svg>
  );
}

/** An addressed letter, for the one contact route that is not a call. */
function MailMark() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3.2" y="5.4" width="17.6" height="13.2" rx="1.4" />
      <path d="M3.8 6.6 12 13l8.2-6.4" />
    </svg>
  );
}

/** The frame-and-lens mark, so `@amp.workshops` reads as Instagram at a glance. */
function GramMark() {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="3.6" y="3.6" width="16.8" height="16.8" rx="4.6" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="16.9" cy="7.1" r="1.05" fill="currentColor" stroke="none" />
    </svg>
  );
}

/** Line icons for the account menu, by address. */
const CORNER_ICONS: Record<string, string> = {
  "/account": "M12 4.2a3.6 3.6 0 1 0 .1 0M4.6 20.4c1.7-3.8 4.3-5.6 7.4-5.6s5.7 1.8 7.4 5.6",
  "/rider": "M12 2l8 3.5v7c0 5-4 7.5-8 9.5-4-2-8-4.5-8-9.5v-7zM8.5 12l2.5 2.5 4.5-5",
  "/inventory": "M4 8.5h16v11H4zM4 8.5l2-4h12l2 4M9.5 12.5h5",
  "/friends": "M9 4.5a3.2 3.2 0 1 0 .1 0M2.8 19.5c1.2-3.6 3.4-5.2 6.2-5.2s5 1.6 6.2 5.2M16.5 6a2.6 2.6 0 1 1 .1 5M17.6 14.6c1.8.5 3 1.9 3.7 4.4",
  "/ranking": "M4 20V12h5v8M9 20V5h6v15M15 20v-6h5v6M3 20h18",
  "/achievements": "M12 3a5.5 5.5 0 1 0 .1 0M8.5 13.5L7 21.5l5-2.5 5 2.5-1.5-8",
  "/stamps": "M13 2L5 13.5h5.5L9 22l10-12h-6z",
  "/passes": "M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM3 10h18",
};

/** The menu that opens under the account button, or under net worth. */
function CornerMenu({ of }: { of: { title: string; items: { to: string; label: string }[] } }) {
  return (
    <div className="awsh-account-menu" role="menu" aria-label={of.title}>
      <span className="awsh-account-menu-kicker">{of.title}</span>
      {of.items.map((n) => (
        <Link key={n.to} to={n.to} role="menuitem">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
            <path d={CORNER_ICONS[n.to]} />
          </svg>
          {n.label}
        </Link>
      ))}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [editing, setEditing] = useState(devUnlocked);
  const [scrolled, setScrolled] = useState(false);
  /* Fades and shrinks a block slightly once it has left the top of the screen; restores it
     on the way back up. Off with reduced motion. */
  useScrollFade(pathname);
  /* Applies the language picked in Settings through the browser's own translator. */
  useSiteTranslation();

  /* Site achievements need the bike's data, so they load once the page is up and never slow it down. */
  const [Watch, setWatch] = useState<ComponentType | null>(null);
  useEffect(() => {
    const t = window.setTimeout(() => void import("./ui/DeedWatch").then((m) => setWatch(() => m.DeedWatch)).catch(() => {}), 1200);
    return () => window.clearTimeout(t);
  }, []);

  /* The auction is gone. Coins still held for a bid go back in the purse. */
  useEffect(() => {
    try {
      if (!localStorage.getItem("amp.auction")) return;
    } catch {
      return;
    }
    void import("../lib/blueprints").then((b) => b.closeAuction());
  }, []);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    /* The owner's own screens are not traffic, and neither is the member's private page. */
    const own = pathname.startsWith("/dev") || pathname.startsWith("/account");
    if (!own) trackView(pathname);
    livePage(own ? "" : pathname);
  }, [pathname]);

  /*
   * Whether the page has moved under the sticky bar - the only thing here that needs a
   * scroll listener, and the only shell state that is not in the pre-rendered HTML. It is
   * read inside an effect, so first paint is the unscrolled bar on the server and on the
   * client alike, and writing the same boolean back costs React nothing.
   */
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  /*
   * Scroll reveals, installed once per page. Content is never hidden by CSS - a
   * section that has not been observed yet simply arrives already visible, and the
   * observer adds a class that plays a one-off entrance. If scripting is off, or the
   * reader asked for calm motion, nothing changes at all.
   */
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (document.documentElement.getAttribute("data-motion") === "off") return;
    const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!nodes.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-visible");
          io.unobserve(entry.target);
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" },
    );
    for (const node of nodes) io.observe(node);
    return () => io.disconnect();
  }, [pathname]);

  // The nav item only exists once the passcode has been entered, so a first-time
  // visitor never sees a link to a login they can't use. The flag lives in session
  // storage, so a new tab is a normal visitor again.
  useEffect(() => {
    const sync = () => setEditing(devUnlocked());
    window.addEventListener("amp:dev", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("amp:dev", sync);
      window.removeEventListener("storage", sync);
    };
  }, [pathname]);

  /* The editing panel never appears in the nav, signed in or not: the owner opens /dev
     directly, and a stranger never sees a link to a login they cannot use. */
  const items = copy.nav.items;

  /*
   * One filled button in the header. It books a visit everywhere except on the booking page
   * itself, where it points at the troubleshooter instead.
   * The booking wording is the owner's own `copy.home.heroCtaBook`, not new copy.
   */
  const here = pageForPath(pathname);
  const booking = here === "service";
  const cta = booking ? { to: "/diagnose", label: copy.nav.cta } : { to: "/service", label: copy.home.heroCtaBook };

  const rating = useNetWorth();
  const played = usePlayed();
  const telHref = site.contactPhone ? `tel:${site.contactPhone.replace(/\D/g, "")}` : "";

  return (
    <div className="awsh-shell">
      {seoLive && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd()).replace(/</g, "\\u003c") }}
        />
      )}
      {/*
        Opaque surface, a `--line-strong` rule, and a hard `--shade` offset once the page
        has moved under it. The 14px blur is gone: it was the frosted-glass tell, it cost
        GPU time on every scroll of every page, and it gave the reader nothing. See
        `.awsh-header` in `src/styles/shell.css`.
      */}
      <header className="amp-header awsh-header" data-scrolled={scrolled ? "1" : undefined}>
        <div className="amp-header-inner awsh-bar">
          <Link to="/" className="amp-brand awsh-brand">
            <BrandMark size={24} />
            <span className="awsh-brand-word">{site.brand}</span>
          </Link>
          <nav className="tabbox is-nav amp-nav awsh-nav">
            {items.map((n) => (
              <NavLink
                key={n.to}
                to={n.to}
                className="tab"
                style={{ "--tone": n.tone } as CSSProperties}
              >
                <span className="tab-dot" aria-hidden />
                {n.label}
              </NavLink>
            ))}
            {/*
             * The member's corner. Not one of the tabs: a person badge with a gap before
             * it, so the account reads as "who am I here" rather than one more section.
             * The label stays in copy.ts - it is the accessible name and the tooltip.
             */}
            {played ? (
              <div className="awsh-game">
                <Link to={copy.nav.ranking.to} className="awsh-rating" aria-label={`${copy.nav.ranking.label} ${rating.toLocaleString("en-US")}`}>
                  <WorthBadge worth={rating} />
                </Link>
                <CornerMenu of={copy.nav.corner.game} />
              </div>
            ) : null}
            <div className="awsh-account">
              <NavLink
                to={copy.nav.account.to}
                aria-label={`${copy.nav.account.label}: repairs, stamp card, membership`}
                title={`${copy.nav.account.label}: repairs, stamp card, membership`}
                className="tab tab-account"
                style={{ "--tone": copy.nav.account.tone } as CSSProperties}
              >
                {/* Profile mark: a circle head over a body shape. */}
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <circle cx="12" cy="7.8" r="3.6" />
                  <path d="M4.6 20.4c1.7-3.8 4.3-5.6 7.4-5.6s5.7 1.8 7.4 5.6" />
                </svg>
                {/* Hidden everywhere but the night hero, where the bar's fifth control is a
                    labelled pill. Same string as the accessible name, so nothing is invented. */}
                <span className="tab-account-label">{copy.nav.account.label}</span>
              </NavLink>
              <CornerMenu of={copy.nav.corner.account} />
            </div>
          </nav>
          {/*
            Tap to call, in the bar that follows the reader down the page. The number used
            to sit only in the footer, under three columns of disclaimer, which is the wrong
            end of a phone screen. An outlined chip, deliberately not a second filled
            button: the CTA stays the only thing in the header wearing the accent.
          */}
          {site.contactPhone && (
            <a
              className="awsh-call"
              href={telHref}
              aria-label={`Call ${site.brand}: ${site.contactPhone}`}
              title={`Call ${site.brand} - ${site.contactPhone}`}
            >
              <PhoneMark />
              <span className="awsh-call-num">{site.contactPhone}</span>
            </a>
          )}
          <Link to={cta.to} className="btn btn-primary awsh-cta">
            {cta.label}
          </Link>
        </div>
      </header>

      {Watch && pathname !== "/dev" ? <Watch /> : null}
      <main id="main" tabIndex={-1} className="fx-page amp-main awsh-main">
        {children}
        {booking || pathname === "/" ? null : (
          <aside className="book-strip" aria-label={copy.home.heroCtaBook}>
            <div>
              <p className="book-strip-title">{copy.nav.book.title}</p>
              <p>{copy.nav.book.body}</p>
            </div>
            <div className="book-strip-go">
              <Link to="/service" className="btn btn-primary">
                {copy.home.heroCtaBook}
              </Link>
              {here === "diagnose" ? null : (
                <Link to="/diagnose" className="btn btn-ghost">
                  {copy.nav.cta}
                </Link>
              )}
            </div>
          </aside>
        )}
      </main>

      {/*
        The sign-off block. It used to be four columns of 13.2-13.6px grey type with the
        shop's own contact details buried in the third one, which read as texture rather
        than as the last thing the shop says. Identity and the three ways to reach the bench
        on the left, the standing notices as ruled rows on the right, policy on its own
        ledger line below. Same copy, same destinations.
      */}
      <footer className="amp-footer awsh-foot">
        <div className="awsh-foot-inner">
          <div className="awsh-foot-id">
            <p className="awsh-foot-name">
              <BrandMark size={18} />
              {site.brand}
            </p>
            <p className="awsh-foot-identity">
              {site.tagline}. {copy.footer.note} <AlsoVehiclesLine />
            </p>
            <ul className="awsh-contact">
              {site.contactPhone && (
                <li>
                  <a className="awsh-contact-link" href={telHref}>
                    <PhoneMark />
                    {site.contactPhone}
                  </a>
                </li>
              )}
              <li>
                <a className="awsh-contact-link" href={`mailto:${site.contactEmail}`}>
                  <MailMark />
                  {site.contactEmail}
                </a>
              </li>
              {site.instagram && (
                <li>
                  <a
                    className="awsh-contact-link"
                    href={`https://instagram.com/${site.instagram}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <GramMark />@{site.instagram}
                  </a>
                </li>
              )}
            </ul>
          </div>
          <div className="awsh-foot-notes">
            <div className="awsh-foot-note">
              <strong className="awsh-foot-note-title">{copy.footer.safeTitle}</strong>
              <Prose text={copy.footer.safeBody} className="awsh-foot-note-body" />
            </div>
            <div className="awsh-foot-note">
              <strong className="awsh-foot-note-title">{copy.footer.affiliateTitle}</strong>
              <p className="awsh-foot-note-body">{copy.footer.affiliateBody}</p>
            </div>
            <div className="awsh-foot-note">
              <strong className="awsh-foot-note-title">{copy.footer.reportTitle}</strong>
              <p className="awsh-foot-note-body">{copy.footer.reportBody}</p>
              <a className="awsh-foot-suggest" href="/#suggest">
                {copy.footer.suggestCta}
              </a>
            </div>
          </div>
        </div>
        {/* The policies a customer looks for before paying, on every page rather than
            only next to the buy button - CalOPPA wants the privacy page reachable, not
            merely existing. */}
        <div className="awsh-foot-legal">
          <div className="awsh-foot-legal-inner">
            <Link to="/requests" className="awsh-legal-link">
              {copy.requests.linkCta}
            </Link>
            <Link to="/electric-dirt-bike-repair" className="awsh-legal-link">
              {copy.dirt.linkCta}
            </Link>
            <Link to="/fleet" className="awsh-legal-link">
              {copy.fleet.linkCta}
            </Link>
            <span className="awsh-legal-lead">{copy.legal.footerLead}</span>
            <Link to="/terms" className="awsh-legal-link">
              {copy.legal.termsLink}
            </Link>
            <Link to="/privacy" className="awsh-legal-link">
              {copy.legal.privacyLink}
            </Link>
            <Link to="/refund" className="awsh-legal-link">
              {copy.legal.refundLink}
            </Link>
          </div>
        </div>
      </footer>

      <div className="awsh-docks">
        <SettingsDock />
        <MessageDock />
      </div>
      <FxLayer />
      <EasterEggs />
      {editing ? (
        <Suspense fallback={null}>
          <InlineEditor />
          <NotesLayer />
        </Suspense>
      ) : null}
    </div>
  );
}
