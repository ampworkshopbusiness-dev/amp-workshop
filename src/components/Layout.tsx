import { Link, NavLink, useLocation } from "react-router-dom";
import { lazy, Suspense, useEffect, useState } from "react";
import { SettingsDock } from "./ui/SettingsDock";
import { MessageDock } from "./ui/MessageDock";
import { FxLayer } from "./ui/FxLayer";
import type { CSSProperties, ReactNode } from "react";
import { site } from "../data/categories";
import { copy } from "../data/copy";
import { Prose } from "./ui/Prose";
import { AlsoVehiclesLine } from "./ui/AlsoVehicles";
import { absolute, seoLive } from "../config/seo";
import { trackView } from "../lib/membership";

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
 * Telephone is omitted for the same reason - inquiries arrive by email and
 * Messenger until there's a real number to publish.
 */
function localBusinessJsonLd() {
  const s = site.service;
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${absolute("/")}/#business`,
    name: site.brand,
    description: `Mobile e-bike diagnosis and repair within ${s.radiusMiles} miles of ${s.from}.`,
    email: site.contactEmail,
    ...(site.contactPhone ? { telephone: site.contactPhone } : {}),
    url: absolute("/") || undefined,
    ...(site.instagram ? { sameAs: [`https://instagram.com/${site.instagram}`] } : {}),
    priceRange: `$${s.hourlyRateUsd}/hr + $${s.calloutUsd} minimum visit fee`,
    areaServed: [s.from, ...s.hotspots].map((city) => ({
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

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const [editing, setEditing] = useState(devUnlocked);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    /* The owner's own screens are not traffic, and neither is the member's private page. */
    if (pathname !== "/dev" && pathname !== "/account") trackView(pathname);
  }, [pathname]);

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

  const items = editing ? [...copy.nav.items, copy.nav.dev] : copy.nav.items;

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      {seoLive && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(localBusinessJsonLd()).replace(/</g, "\\u003c") }}
        />
      )}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          backdropFilter: "blur(14px)",
          background: "color-mix(in oklab, var(--bg) 82%, transparent)",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            padding: "12px 20px",
            display: "flex",
            alignItems: "center",
            gap: 18,
            flexWrap: "wrap",
          }}
        >
          <Link
            to="/"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              textDecoration: "none",
              color: "var(--text)",
              fontWeight: 750,
              letterSpacing: "-0.02em",
              fontSize: 16,
            }}
          >
            <svg width="21" height="21" viewBox="0 0 64 64" aria-hidden>
              <path d="M34 12 20 36h9l-3 16 18-26h-10l4-14z" fill="var(--volt)" />
            </svg>
            {site.brand}
          </Link>
          <nav className="tabbox is-nav" style={{ marginLeft: "auto", alignItems: "center" }}>
            <Link
              to="/diagnose"
              className="btn btn-primary"
              style={{ padding: "8px 14px", marginRight: 4, fontSize: 13.5 }}
            >
              {copy.nav.cta}
            </Link>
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
            <NavLink
              to={copy.nav.account.to}
              aria-label={copy.nav.account.label}
              title={copy.nav.account.label}
              className="tab tab-account"
              style={{ "--tone": copy.nav.account.tone } as CSSProperties}
            >
              <svg
                width="16"
                height="16"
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
            </NavLink>
          </nav>
        </div>
      </header>

      <main key={pathname} className="fx-page" style={{ flex: 1 }}>
        {children}
      </main>

      <footer style={{ borderTop: "1px solid var(--line)", background: "var(--well-deep)", marginTop: 80 }}>
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            padding: "28px 20px calc(82px + env(safe-area-inset-bottom))",
            display: "grid",
            gap: 18,
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          }}
        >
          <div>
            <strong style={{ fontSize: 14 }}>{site.brand}</strong>
            <p className="muted" style={{ fontSize: 13.6, lineHeight: 1.68, margin: "7px 0 0" }}>
              {site.tagline}. {copy.footer.note} <AlsoVehiclesLine />
            </p>
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>{copy.footer.safeTitle}</strong>
            <Prose text={copy.footer.safeBody} className="muted" style={{ fontSize: 13.2, lineHeight: 1.65, margin: "7px 0 0" }} />
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>{copy.footer.affiliateTitle}</strong>
            <p className="muted" style={{ fontSize: 13.2, lineHeight: 1.65, margin: "7px 0 0" }}>
              {copy.footer.affiliateBody}
            </p>
            <a
              href={`mailto:${site.contactEmail}`}
              style={{ color: "var(--volt)", fontSize: 13.6, display: "inline-block", marginTop: 8 }}
            >
              {site.contactEmail}
            </a>
            {site.contactPhone && (
              <a
                href={`tel:${site.contactPhone.replace(/\D/g, "")}`}
                style={{ color: "var(--volt)", fontSize: 13.6, display: "inline-block", marginTop: 8, marginLeft: 14 }}
              >
                {site.contactPhone}
              </a>
            )}
            {site.instagram && (
              <a
                href={`https://instagram.com/${site.instagram}`}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: "var(--volt)", fontSize: 13.6, display: "inline-block", marginTop: 8, marginLeft: 14 }}
              >
                @{site.instagram}
              </a>
            )}
          </div>
          <div>
            <strong style={{ fontSize: 13 }}>{copy.footer.reportTitle}</strong>
            <p className="muted" style={{ fontSize: 13.2, lineHeight: 1.65, margin: "7px 0 0" }}>
              {copy.footer.reportBody}
            </p>
            <a
              href="/#suggest"
              style={{ color: "var(--volt)", fontSize: 13.6, display: "inline-block", marginTop: 8 }}
            >
              {copy.footer.suggestCta}
            </a>
          </div>
        </div>
        {/* The policies a customer looks for before paying, on every page rather than
            only next to the buy button - CalOPPA wants the privacy page reachable, not
            merely existing. */}
        <div
          style={{
            maxWidth: 1080,
            margin: "0 auto",
            padding: "0 20px 26px",
            display: "flex",
            gap: 14,
            flexWrap: "wrap",
            alignItems: "center",
            borderTop: "1px solid var(--line)",
            paddingTop: 14,
          }}
        >
          <span className="muted" style={{ fontSize: 12.5 }}>
            {copy.legal.footerLead}
          </span>
          <Link to="/terms" style={{ color: "var(--volt)", fontSize: 13 }}>
            {copy.legal.termsLink}
          </Link>
          <Link to="/privacy" style={{ color: "var(--volt)", fontSize: 13 }}>
            {copy.legal.privacyLink}
          </Link>
          <Link to="/refund" style={{ color: "var(--volt)", fontSize: 13 }}>
            {copy.legal.refundLink}
          </Link>
        </div>
      </footer>

      <SettingsDock />
      <MessageDock />
      <FxLayer />
      {editing ? (
        <Suspense fallback={null}>
          <InlineEditor />
          <NotesLayer />
        </Suspense>
      ) : null}
    </div>
  );
}
