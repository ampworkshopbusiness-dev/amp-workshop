import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { visitFee } from "../data/geo";
import { LeadForm } from "../components/money/LeadForm";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";
import { VehicleChips } from "../components/ui/AlsoVehicles";
import type { AnimationKey } from "../data/types";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { discountVisitFee, visitFeeDiscount } from "../config/benefits";
import { useEntitlement } from "../components/money/PremiumGate";

/** The owner's own listing - the source of the bench photo and the lead flow. */
const MARKETPLACE_URL = "https://www.facebook.com/marketplace/item/2758751707890862";

/** Only the brands shown on the service page; the rest collapse into "+10 others".
 *  The full list stays in the data for the footer, photos and structured data. */
const FEATURED_BRANDS = new Set(["surron", "talaria", "eride-pro", "bonnell", "mototec", "tuttio"]);

/**
 * What a visit covers, described by the work rather than by an invented flat
 * price. Billing is hourly (`site.service`), so the honest number is the rate
 * plus a realistic time - and time is the one figure only the bench can confirm.
 * The bands and the questions live in `copy.service`, where the owner can edit them;
 * add a `typical` duration there once enough jobs are logged to mean it.
 *
 * The page is read on a phone by someone whose bike is dead right now, so the two
 * worked examples are arithmetic in a table rather than two sentences with a sum
 * pasted into them, and the drawings are cropped strips that sit under the words.
 */
const EXAMPLE_HOURS = 1.5;

/**
 * The strip each band earns, keyed by the band's `id` rather than its `name` -
 * `name` is prose the owner rewords from a phone, and a renamed band would
 * silently lose its drawing.
 */
const BAND_STRIP: Record<string, { animation: AnimationKey; fault?: string; label: string }> = {
  electrical: { animation: "connector-corrosion", fault: "corroded", label: copy.service.stripElectrical },
  mechanical: { animation: "brake-hydraulic", label: copy.service.stripBrake },
  battery: { animation: "battery-pack", label: copy.service.stripBattery },
};

export function Service() {
  const s = site.service;
  const { member } = useEntitlement();
  const memberPlan = member.active ? member.plan : null;
  /* An entitlement can carry a plan string the discount table does not know - "unknown"
     is what the webhook stores for a subscription that did not start at /api/checkout -
     and those numbers are billed at the standard fee. The note below has to be gated on
     a discount actually existing, not on a plan label being present, or it promises a
     saving on top of prices that have none. */
  const memberDiscount = visitFeeDiscount(memberPlan) > 0;
  // The second worked example needs the fee at the edge of the radius, so it goes
  // through the same helper the coverage card uses rather than a typed-out figure.
  const standardFarFee = visitFee(s.radiusMiles, s.calloutUsd);
  const farFee = discountVisitFee(standardFarFee, memberPlan);
  const nearFee = discountVisitFee(s.calloutUsd, memberPlan);
  /**
   * A drop-off has no fee term, so the sum drops it instead of writing `+ $0`.
   * The absent number is the point of that row.
   */
  const example = (fee: number) =>
    `${EXAMPLE_HOURS} × $${s.hourlyRateUsd}${fee ? ` + $${fee}` : ""} = $${
      EXAMPLE_HOURS * s.hourlyRateUsd + fee
    }`;
  useSeo(pageMeta("/service"));
  return (
    <div className="page">
      <header style={{ maxWidth: 680, marginBottom: 18 }}>
        <h1 className="t-h1">{copy.service.h1}</h1>
        <p className="t-body muted" style={{ marginTop: 12 }}>
          {copy.service.ledeBefore} {s.from}
          {copy.service.ledeAfter}
        </p>
        <div
          className="panel aw-rise"
          style={{
            marginTop: 16,
            padding: "14px 16px",
            display: "grid",
            gap: 6,
            borderColor: "color-mix(in oklab, var(--cyan) 30%, var(--line))",
            background: "linear-gradient(180deg, color-mix(in oklab, var(--cyan) 8%, var(--panel)), var(--panel))",
          }}
        >
          <img
            src="/img/bench-listing.jpg"
            alt={copy.service.whoPhotoAlt}
            style={{ width: "100%", maxHeight: 210, objectFit: "cover", borderRadius: 10, border: "1px solid var(--line)" }}
          />
          <strong style={{ fontSize: 14.5 }}>{copy.service.whoTitle}</strong>
          <p className="muted" style={{ margin: 0, fontSize: 13.8, lineHeight: 1.65 }}>
            {copy.service.whoBody}
          </p>
          {/*
           * The home badge says "18 reviews" and the floating cards show nine
           * quotes, so the arithmetic has to be said out loud somewhere: nine of
           * the eighteen left words, and the rest were ratings only. It sits next
           * to the Marketplace link, where the whole set actually lives.
           */}
          <p className="muted" style={{ margin: 0, fontSize: 12.6, lineHeight: 1.6 }}>
            {copy.reviews.summary} - the written ones appear on the home page.
          </p>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <a href={`mailto:${site.contactEmail}`} style={{ color: "var(--volt)", fontSize: 13.4 }}>
              {site.contactEmail}
            </a>
            {site.contactPhone && (
              <a href={`tel:${site.contactPhone.replace(/\D/g, "")}`} style={{ color: "var(--volt)", fontSize: 13.4 }}>
                {site.contactPhone}
              </a>
            )}
            <a
              href={MARKETPLACE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: "var(--info)", fontSize: 13.4 }}
            >
              {copy.service.marketplaceCta}
            </a>
          </div>
        </div>
        {/* One flush line, no leading label - the names say what they are. Narrow
            screens scroll the row sideways instead of wrapping it into two lines. */}
        <div
          className="brand-row"
          style={{ display: "flex", gap: 7, flexWrap: "nowrap", alignItems: "center", marginTop: 14, overflowX: "auto" }}
        >
          {site.brands
            .filter((b) => FEATURED_BRANDS.has(b.id))
            .map((b) => (
              <span key={b.id} className="chip" style={{ fontSize: 12.5, textTransform: "none", letterSpacing: "0.01em", padding: "5px 10px" }}>
                {b.name}
              </span>
            ))}
          <span className="chip muted" style={{ fontSize: 12.5, padding: "5px 10px" }}>
            {copy.service.moreBrands}
          </span>
        </div>
        {site.otherVehicles.length > 0 && (
          <div style={{ display: "flex", gap: 7, flexWrap: "wrap", alignItems: "center", marginTop: 10 }}>
            <span className="muted" style={{ fontSize: 12.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" }}>
              {copy.home.alsoKicker}
            </span>
            <VehicleChips tone="var(--cyan)" />
          </div>
        )}
      </header>

      <div
        style={{
          display: "grid",
          gap: 10,
          gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
          marginBottom: 18,
        }}
      >
        {[
          { n: `${s.clientsServed}+`, l: copy.service.stats.clients },
          { n: `${s.modelsWorkedOn}+`, l: copy.service.stats.models },
          { n: `${s.radiusMiles} mi`, l: `${copy.service.stats.radius} ${s.from}` },
          { n: copy.service.stats.days, l: copy.service.stats.daysNote },
        ].map((stat) => (
          <div key={stat.l} className="panel-flat" style={{ padding: "13px 15px" }}>
            <div style={{ fontSize: 21, fontWeight: 750, letterSpacing: "-0.02em", color: "var(--volt)" }}>
              {stat.n}
            </div>
            <div className="muted" style={{ fontSize: 12.5, marginTop: 3 }}>
              {stat.l}
            </div>
          </div>
        ))}
      </div>

      <div className="panel" style={{ padding: 20, marginBottom: 26 }}>
        <div style={{ display: "flex", gap: 14, alignItems: "baseline", flexWrap: "wrap" }}>
          <h2 className="t-h3">{copy.service.costsTitle}</h2>
          <span style={{ fontFamily: "var(--font-mono)", fontSize: 19, color: "var(--volt)" }}>
            ${s.hourlyRateUsd}
            {copy.service.rateUnit}
          </span>
          <span className="muted" style={{ fontSize: 14 }}>
            {copy.service.calloutBefore} ${s.calloutUsd} {copy.service.calloutDrop}{" "}
            {s.dropoffTown} {copy.service.calloutAfter}
          </span>
        </div>
        <p className="muted" style={{ fontSize: 15.5, lineHeight: 1.72, margin: "10px 0 0", maxWidth: "66ch" }}>
          {copy.service.costsBody} {s.payment}.
        </p>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.65, margin: "7px 0 0", maxWidth: "66ch" }}>
          {copy.service.memberDiscount}{" "}
          <Link to="/passes" style={{ color: "var(--volt)" }}>
            {copy.service.memberDiscountCta}
          </Link>
          .
        </p>

        {/*
          `exampleNear` names the job in words and `EXAMPLE_HOURS` is the same job in
          arithmetic, so the two have to move together - reword the label to a
          different duration and the sum beside it needs changing here too.
        */}
        <div style={{ marginTop: 14, display: "grid", gap: 8 }}>
          {[
            { l: copy.service.exampleNear, fee: nearFee },
            { l: copy.service.exampleFar, fee: farFee },
            { l: copy.service.exampleDropoff, fee: 0 },
          ].map((row) => (
            <div
              key={row.l}
              style={{
                display: "flex",
                gap: 12,
                justifyContent: "space-between",
                alignItems: "baseline",
                flexWrap: "wrap",
                borderTop: "1px solid var(--line-soft)",
                paddingTop: 8,
              }}
            >
              <span style={{ fontSize: 14.6, color: "var(--text-2)", maxWidth: "36ch" }}>{row.l}</span>
              <span style={{ fontFamily: "var(--font-mono)", fontSize: 14.5, color: "var(--volt)" }}>
                {example(row.fee)}
              </span>
            </div>
          ))}
        </div>
        <p className="muted" style={{ fontSize: 13.5, margin: "8px 0 0" }}>{copy.service.exampleTail}</p>
        {memberDiscount && (
          <p style={{ color: "var(--volt)", fontSize: 13.5, margin: "8px 0 0" }}>
            {copy.service.memberPricesShown}
          </p>
        )}

        <p className="muted" style={{ fontSize: 14.5, lineHeight: 1.7, margin: "14px 0 0", maxWidth: "66ch" }}>
          {copy.service.pastRadiusBefore} {s.radiusMiles} {copy.service.pastRadiusAfter}{" "}
          <a href="/#service-area" style={{ color: "var(--volt)" }}>
            {copy.service.pastRadiusMap}
          </a>{" "}
          {copy.service.pastRadiusEnd}
        </p>
      </div>

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fill, minmax(290px, 1fr))" }}>
        {copy.service.bands.map((b) => (
          <div key={b.id} className="panel" style={{ padding: 18, display: "grid", gap: 11, alignContent: "start" }}>
            <h2 className="t-h3" style={{ lineHeight: 1.3, margin: 0 }}>{b.name}</h2>
            <p className="muted" style={{ fontSize: 14.2, lineHeight: 1.65, margin: 0 }}>
              {rich(b.note)}
            </p>
            <ul className="mk" style={{ margin: 0, paddingLeft: 19, fontSize: 14.6, lineHeight: 1.7, color: "var(--text-2)" }}>
              {b.items.map((i) => (
                <li key={i} style={{ marginBottom: 6 }}>
                  {rich(i)}
                </li>
              ))}
            </ul>
            {BAND_STRIP[b.id] && (
              <Scene animation={BAND_STRIP[b.id].animation} fault={BAND_STRIP[b.id].fault} bare thumb label={BAND_STRIP[b.id].label} />
            )}
          </div>
        ))}
      </div>

      <section
        style={{
          marginTop: 36,
          display: "grid",
          gap: 22,
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          alignItems: "start",
        }}
      >
        <div>
          <h2 className="t-h2" style={{ margin: "0 0 12px" }}>{copy.service.howTitle}</h2>
          <ol className="mk" style={{ margin: 0, paddingLeft: 21, fontSize: 15.2, lineHeight: 1.75, color: "var(--text-2)" }}>
            {copy.service.howSteps.map((step, i) => (
              <li key={step} style={{ marginBottom: i === copy.service.howSteps.length - 1 ? 0 : 9 }}>
                {step}
              </li>
            ))}
          </ol>
          <div style={{ marginTop: 16 }}>
            <Scene animation="battery-pack" bare label={copy.service.stripBattery} />
          </div>
        </div>
        <div style={{ display: "grid", gap: 18 }}>
          <LeadForm context="Service page inquiry." />
          <div className="panel" style={{ padding: 16 }}>
            <h3 className="t-kicker" style={{ margin: "0 0 10px" }}>
              {copy.service.faqTitle}
            </h3>
            {copy.service.faq.map((f) => (
              <details key={f.q} style={{ borderBottom: "1px solid var(--line-soft)", padding: "12px 0" }}>
                <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 640, lineHeight: 1.45 }}>
                  {f.q}
                </summary>
                <p className="muted" style={{ fontSize: 14.6, lineHeight: 1.72, margin: "9px 0 0" }}>
                  {rich(f.a)}
                </p>
              </details>
            ))}
          </div>
          <p className="muted" style={{ fontSize: 14, lineHeight: 1.65 }}>
            {copy.service.notNearBefore}{" "}
            <Link to="/library" style={{ color: "var(--volt)" }}>
              {copy.service.notNearLibrary}
            </Link>{" "}
            {copy.service.notNearMiddle}{" "}
            <Link to="/diagnose" style={{ color: "var(--volt)" }}>
              {copy.service.notNearWizard}
            </Link>{" "}
            {copy.service.notNearAfter}
          </p>
        </div>
      </section>
    </div>
  );
}
