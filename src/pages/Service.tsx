import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { visitFee } from "../data/geo";
import { LeadForm } from "../components/money/LeadForm";
import { Scene } from "../components/anim/Scene";
import { PinnedStory } from "../components/fx/PinnedStory";
import { rich } from "../components/ui/Rich";
import { VehicleChips } from "../components/ui/AlsoVehicles";
import type { AnimationKey } from "../data/types";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { discountVisitFee, visitFeeDiscount } from "../config/benefits";
import { useEntitlement } from "../components/money/PremiumGate";
import { ServiceIntro } from "../components/service/ServiceIntro";

/** The owner's own listing - the source of the bench photo and the lead flow. */
const MARKETPLACE_URL = site.service.marketplaceUrl;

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
 * The page is read on a phone by someone whose bike is dead right now. So the price
 * is a work order: the rate, the two worked examples as arithmetic in aligned
 * columns, and the guarantee beside them instead of eight questions further down.
 * Nothing on this page scrolls sideways, and nothing shifts when a photograph
 * arrives. Presentation is in `src/styles/read.css`; the only inline value is
 * `--tone`, which no CSS can know in advance.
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

/**
 * The five beats of "How a job runs", each paired with the strip that already illustrates
 * that part of the work. The words are `copy.service.howSteps` verbatim and the labels are
 * the existing `strip*` strings, so the drawing cannot drift from the copy panel. The
 * panel edits a step by position, so the list keeps its length and index pairing.
 */
const HOW_SCENES: { animation: AnimationKey; fault?: string; label: string }[] = [
  { animation: "signal-trace", label: copy.service.stripSignal },
  { animation: "connector-corrosion", fault: "corroded", label: copy.service.stripElectrical },
  { animation: "axle-socket", label: copy.service.stripAxle },
  { animation: "brake-hydraulic", label: copy.service.stripBrake },
  { animation: "battery-pack", label: copy.service.stripBattery },
];

/**
 * The warranty question, found by its subject rather than by its position.
 *
 * It is authored as one of `copy.service.faq`'s entries, and the answer is the
 * owner's sentence - imported, never retyped, never trimmed. It used to only exist
 * under the booking form, below the field a rider is deciding whether to fill in.
 * Matching on the question rather than the index means a reworded FAQ cannot
 * silently move a different answer into the price block, and the entry stays in the
 * list below exactly where the copy panel edits it.
 */
function findGuarantee() {
  return copy.service.faq.find((f) => /warranty/i.test(f.q));
}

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
  const guarantee = findGuarantee();
  /**
   * One row of the sheet, in the three terms a rider reads: the hours at the rate,
   * the trip fee, the total. The maths is the expression this page has always
   * printed. A drop-off has no fee term, so the fee column stays empty instead of
   * writing `+ $0` - the absent number is the point of that row.
   */
  const example = (fee: number) => ({
    hours: `${EXAMPLE_HOURS} × $${s.hourlyRateUsd}`,
    fee: fee ? `$${fee}` : "",
    total: EXAMPLE_HOURS * s.hourlyRateUsd + fee,
  });
  useSeo(pageMeta("/service"));
  return (
    <div className="page rd-prose">
      <ServiceIntro />
      <header className="rd-hero">
        <h1 className="t-h1">{copy.service.h1}</h1>
        <p className="rd-p rd-lede-row">
          {copy.service.ledeBefore} {s.from}
          {copy.service.ledeAfter}
        </p>

        <div className="rd-who">
          {/*
           * Reserved box (`aspect-ratio` + `height: auto` in `.rd-who-img`), lazy and
           * async: this used to be an unmeasured `<img>` that pushed the rate panel
           * down the screen the moment it landed.
           */}
          <img
            className="rd-who-img"
            src="/img/bench-listing.jpg"
            alt={copy.service.whoPhotoAlt}
            width={600}
            height={800}
            loading="lazy"
            decoding="async"
          />
          <div className="rd-who-body">
            <strong className="rd-who-title">{copy.service.whoTitle}</strong>
            <p className="rd-who-text">{copy.service.whoBody}</p>
            {/*
             * The home badge says "18 reviews" and the floating cards show nine
             * quotes, so the arithmetic has to be said out loud somewhere: nine of
             * the eighteen left words, and the rest were ratings only. It sits next
             * to the Marketplace link, where the whole set actually lives.
             */}
            <p className="muted rd-who-note">{copy.reviews.summary} - the written ones appear on the home page.</p>
            <div className="rd-contacts">
              <a className="rd-contact" href={`mailto:${site.contactEmail}`}>
                {site.contactEmail}
              </a>
              {site.contactPhone && (
                <a className="rd-contact" href={`tel:${site.contactPhone.replace(/\D/g, "")}`}>
                  {site.contactPhone}
                </a>
              )}
              <a className="rd-contact rd-contact--alt" href={MARKETPLACE_URL} target="_blank" rel="noopener noreferrer">
                {copy.service.marketplaceCta}
              </a>
            </div>
          </div>
        </div>

        {/*
          One wrapped row under the labels. It used to be `flexWrap: nowrap` with
          `overflowX: auto`, which is how a phone ended up scrolling sideways: the
          row could be wider than the viewport and the page followed. The names are
          short, so wrapping costs nothing and the row is now inside the page.
        */}
        <div className="rd-brands">
          <p className="muted rd-label rd-brand-kicker">{copy.service.brandsKicker}</p>
          {site.brands
            .filter((b) => FEATURED_BRANDS.has(b.id))
            .map((b) => (
              <span key={b.id} className="chip rd-brand">
                {b.name}
              </span>
            ))}
          <span className="chip muted rd-brand">{copy.service.moreBrands}</span>
        </div>

        {site.otherVehicles.length > 0 && (
          <div className="rd-also">
            <span className="muted rd-label">{copy.home.alsoKicker}</span>
            <VehicleChips tone="var(--cyan)" />
          </div>
        )}
      </header>

      {/* Four facts the bench can stand behind, ruled apart on one sheet rather than
          floated as four tiles. */}
      <div className="rd-facts">
        {[
          { n: `${s.clientsServed}+`, l: copy.service.stats.clients },
          { n: `${s.modelsWorkedOn}+`, l: copy.service.stats.models },
          { n: `${s.radiusMiles} mi`, l: `${copy.service.stats.radius} ${s.from}` },
          { n: copy.service.stats.days, l: copy.service.stats.daysNote },
        ].map((stat) => (
          <div key={stat.l} className="rd-fact">
            <div className="rd-fact-n">{stat.n}</div>
            <div className="muted rd-fact-l">{stat.l}</div>
          </div>
        ))}
      </div>

      <div className="rd-price-grid">
        <div className="panel rd-price">
          <div className="rd-price-head">
            <h2 className="t-h3">{copy.service.costsTitle}</h2>
            <span className="rd-rate">
              ${s.hourlyRateUsd}
              <span className="rd-rate-unit">{copy.service.rateUnit}</span>
            </span>
            <p className="muted rd-callout">
              {copy.service.calloutBefore} ${s.calloutUsd} {copy.service.calloutDrop} {s.dropoffTown}{" "}
              {copy.service.calloutAfter}
            </p>
          </div>

          <p className="rd-costs-body">
            {copy.service.costsBody} {s.payment}.
          </p>
          <p className="muted rd-costs-note">
            {copy.service.memberDiscount}{" "}
            <Link to="/passes" className="rd-link">
              {copy.service.memberDiscountCta}
            </Link>
            .
          </p>

          {/*
            `exampleNear` names the job in words and `EXAMPLE_HOURS` is the same job in
            arithmetic, so the two have to move together - reword the label to a
            different duration and the sum beside it needs changing here too.
          */}
          <ul className="rd-wo">
            {[
              { l: copy.service.exampleNear, fee: nearFee },
              { l: copy.service.exampleFar, fee: farFee },
              { l: copy.service.exampleDropoff, fee: 0 },
            ].map((row) => {
              const h = example(row.fee);
              return (
                <li key={row.l} className="rd-wo-row">
                  <span className="rd-wo-label">{row.l}</span>
                  <span className="rd-wo-math">
                    <span className="rd-wo-hours">{h.hours}</span>
                    <span className="rd-wo-op">{h.fee ? "+" : ""}</span>
                    <span className="rd-wo-fee">{h.fee}</span>
                    <span className="rd-wo-total">
                      <span className="rd-wo-eq">=</span> ${h.total}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="muted rd-wo-tail">{copy.service.exampleTail}</p>
          {memberDiscount && <p className="rd-member-flag">{copy.service.memberPricesShown}</p>}

          <p className="muted rd-costs-note">
            {copy.service.pastRadiusBefore} {s.radiusMiles} {copy.service.pastRadiusAfter}{" "}
            <a href="/#service-area" className="rd-link">
              {copy.service.pastRadiusMap}
            </a>{" "}
            {copy.service.pastRadiusEnd}
          </p>
        </div>

        {/*
          The 30-day re-do, moved up beside the price it answers. The words are the
          owner's FAQ entry, imported whole; `lead` bolds the opening sentence, which is
          the sentence itself rather than a label written here.
        */}
        {guarantee && (
          <aside className="rd-guarantee">
            <h2 className="t-h3 rd-guarantee-q">{guarantee.q}</h2>
            <p className="rd-guarantee-body">{rich(guarantee.a, { lead: true })}</p>
          </aside>
        )}
      </div>

      <ol className="sv-steps" aria-label="How a job runs">
        {[
          ["Book", "Pick a time"],
          ["Drop off", "Leave the bike"],
          ["Fixed", "Ride away"],
        ].map(([title, note], i) => (
          <li key={title} className="sv-step">
            <span className="sv-step-n" aria-hidden="true">{i + 1}</span>
            <strong>{title}</strong>
            <span className="sv-step-note">{note}</span>
          </li>
        ))}
      </ol>

      <div className="rd-bands">
        {copy.service.bands.map((b) => {
          const line =
            b.id === "finding"
              ? "Find the fault before paying for parts."
              : b.id === "electrical"
                ? "Wiring, connectors and controllers."
                : b.id === "mechanical"
                  ? "Brakes, wheels and drivetrain."
                  : b.id === "cosmetic"
                    ? "Scuffs, mounts and small fixes."
                    : b.id === "maintenance"
                      ? "Tune-ups and safety checks."
                      : "Pack health checks and BMS tuning.";
          return (
            <div key={b.id} className="panel rd-band sv-band">
              <span className="sv-band-icon" aria-hidden="true">
                {b.id === "electrical" ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" /></svg>
                ) : b.id === "mechanical" ? (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="6" cy="17" r="3.4" /><circle cx="18" cy="17" r="3.4" /><path d="M6 17 10 9h5l3 8M10 9l2-3h3" /></svg>
                ) : (
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="7" width="16" height="10" rx="2.5" /><path d="M21 10v4M7 10v4M11 10v4" /></svg>
                )}
              </span>
              <div className="sv-band-copy">
                <h2 className="t-h3 rd-band-title">{b.name}</h2>
                <p className="sv-band-line">{line}</p>
              </div>
              <details className="ds-disclosure sv-band-more">
                <summary>What is covered</summary>
                <div className="ds-disclosure-body">
                  <p className="muted rd-band-note">{rich(b.note)}</p>
                  <ul className="rd-band-list">{b.items.map((i) => <li key={i}>{rich(i)}</li>)}</ul>
                </div>
              </details>
              {BAND_STRIP[b.id] && (
                <Scene animation={BAND_STRIP[b.id].animation} fault={BAND_STRIP[b.id].fault} bare thumb label={BAND_STRIP[b.id].label} />
              )}
            </div>
          );
        })}
      </div>

      {/* Full-width pinned story: the five steps hold one stage and advance with the scroll on
          a desktop with motion on; everywhere else the same list renders stacked and static. */}
      <PinnedStory
        className="rd-pinned"
        label={copy.service.howTitle}
        steps={copy.service.howSteps.map((title, i) => ({
          title,
          scene: HOW_SCENES[i] ? (
            <Scene
              animation={HOW_SCENES[i].animation}
              fault={HOW_SCENES[i].fault}
              bare
              thumb
              label={HOW_SCENES[i].label}
            />
          ) : undefined,
        }))}
      />

      <section className="rd-flow">
        <div className="rd-flow-col">
          <LeadForm context="Service page inquiry." />
        </div>
        <div className="rd-flow-col">
          <div className="panel rd-faq">
            <h3 className="t-kicker rd-faq-title">{copy.service.faqTitle}</h3>
            {copy.service.faq.map((f) => (
              <details key={f.q} className="rd-faq-item">
                <summary className="rd-faq-q">{f.q}</summary>
                <p className="rd-faq-a">{rich(f.a)}</p>
              </details>
            ))}
          </div>
          <p className="muted rd-outro">
            {copy.service.notNearBefore}{" "}
            <Link to="/library" className="rd-link">
              {copy.service.notNearLibrary}
            </Link>{" "}
            {copy.service.notNearMiddle}{" "}
            <Link to="/diagnose" className="rd-link">
              {copy.service.notNearWizard}
            </Link>{" "}
            {copy.service.notNearAfter}
          </p>
        </div>
      </section>
    </div>
  );
}
