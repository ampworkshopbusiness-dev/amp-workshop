import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { townFees, visitFee } from "../data/geo";
import { LeadForm } from "../components/money/LeadForm";
import { rich } from "../components/ui/Rich";
import { VehicleChips } from "../components/ui/AlsoVehicles";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { discountVisitFee, visitFeeDiscount } from "../config/benefits";
import { useEntitlement } from "../components/money/PremiumGate";
import { VerifiedModels } from "../components/ui/VerifiedModels";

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
 * columns.
 * Nothing on this page scrolls sideways, and nothing shifts when a photograph
 * arrives. Presentation is in `src/styles/read.css`; the only inline value is
 * `--tone`, which no CSS can know in advance.
 */
const EXAMPLE_HOURS = 1.5;

/** Sample jobs: hours are rough ranges at the posted hourly rate, not quotes. Parts are bought by the customer. */
const PACKAGES: { name: string; price: string; note: string }[] = [
  { name: "Diagnosis", price: "$59", note: "Find out what is wrong and what it takes to fix it." },
  { name: "Safety check", price: "$59", note: "Brakes, tires, wiring, bolts and a test ride." },
  { name: "Flat repair", price: "$65 + parts", note: "Tube or tire, fitted and checked." },
  { name: "Tune-up", price: "$99", note: "Safety check plus drivetrain, brakes and settings." },
];

const SAMPLE_JOBS: { job: string; lo: number; hi: number }[] = [
  { job: "Brake adjustment or pad swap", lo: 0.5, hi: 1 },
  { job: "Chain and drivetrain service", lo: 1, hi: 1 },
  { job: "Display or Bluetooth problem", lo: 0.5, hi: 1 },
  { job: "Wiring or connector diagnosis", lo: 1, hi: 2 },
  { job: "Controller or motor troubleshooting", lo: 1.5, hi: 2.5 },
];

const PRICE_FAQ: { q: string; a: string }[] = [
  { q: "How do I pay?", a: "Zelle, cash or Apple Pay in person works best for repairs." },
  { q: "Is there a deposit?", a: "Only for a mobile visit I know will take over 1.5 hours. It's a small Zelle deposit and it comes off your final bill. Small jobs, emergencies and drop-offs don't need one." },
  { q: "Who buys the parts?", a: "Usually you do. It keeps things convenient and builds trust, since you choose the part and see exactly what it costs. I'll tell you what to get." },
  {
    q: "What if the job takes longer than the estimate?",
    a: "It depends on why. If I just need more time, I charge for the extra time spent, and I tell you before going past the estimate. If I need extra time to figure out whether I can fix it, there's a small fee for that time. If I physically can't do the job, I put the bike back together and you aren't charged for the time that takes.",
  },
];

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
   * One row of the sheet, in the three terms a rider reads: the hours at the rate,
   * the trip fee, the total. The maths is the expression this page has always
   * printed. A drop-off has no fee term, so the fee column stays empty instead of
   * writing `+ $0` - the absent number is the point of that row.
   */
  const example = (fee: number, rate: number) => ({
    hours: `${EXAMPLE_HOURS} × $${rate}`,
    fee: fee ? `$${fee}` : "",
    total: EXAMPLE_HOURS * rate + fee,
  });
  useSeo(pageMeta("/service"));
  const c = copy.service;
  /* The fee facts as labeled rows. If the owner rewords them into another shape, the
     paragraph is shown whole instead. */
  const fee = c.costsBody.match(/^(.*?)(Bring the bike to the drop-off point.*?)(I send an hours estimate.*)$/);
  const rows = fee ? [c.rowVisit, c.rowDrop, c.rowBefore].map((label, i) => ({ label, text: fee[i + 1].trim() })) : null;
  const stats = [
    { n: `${s.clientsServed}+`, l: c.stats.clients },
    { n: `${s.modelsWorkedOn}+`, l: c.stats.models },
    { n: `${s.radiusMiles} mi`, l: `${c.stats.radius} ${s.from}` },
    { n: c.stats.days, l: c.stats.daysNote },
  ];
  const hue = (i: number) => ({ "--hue": `var(--n-${["blue", "violet", "pink", "green", "amber", "blue"][i % 6]})` }) as CSSProperties;
  return (
    <div className="page sv-page">
      <header className="pg-head">
        <h1 className="t-page">{c.h1}</h1>
        <p className="t-lead">
          {c.ledeBefore} {s.from}
          {c.ledeAfter}
        </p>
        <div className="pg-acts">
          <a className="btn btn-primary" href="#service-book">
            {c.bookCta}
          </a>
          <Link to="/requests" className="btn btn-ghost">
            {copy.requests.linkCta}
          </Link>
        </div>
      </header>

      {/* Money first: the rate, what a visit really adds up to. */}
      <div className="sv-price">
        <div className="sv-side">
        <section className="neon box" style={hue(0)}>
          <div className="sv-rate">
            <h2 className="t-h2">{c.costsTitle}</h2>
            <strong>
              ${s.hourlyRateUsd}
              <small>{c.rateUnit}</small>
            </strong>
            <span className="muted">
              {c.calloutBefore} ${s.calloutUsd} {c.calloutDrop} {s.dropoffTown} {c.calloutAfter}
            </span>
          </div>
          <ul className="rd-wo">
            {[
              { l: c.exampleNear, fee: nearFee, rate: s.hourlyRateUsd },
              { l: c.exampleFar, fee: farFee, rate: s.hourlyRateUsd },
              { l: c.exampleDropoff, fee: 0, rate: s.dropoffRateUsd },
            ].map((row) => {
              const h = example(row.fee, row.rate);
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
          <p className="muted">{c.exampleTail}</p>
          {memberDiscount && <p className="rd-member-flag">{c.memberPricesShown}</p>}
        </section>
        </div>
        <div className="sv-side">
          <section className="box">
            {rows ? (
              <dl className="sv-rows">
                {rows.map((r) => (
                  <div key={r.label}>
                    <dt>{r.label}</dt>
                    <dd>{r.text}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>
                {c.costsBody} {s.payment}.
              </p>
            )}
            <p className="muted">
              Paid by {s.payment}. {c.memberDiscount} <Link to="/passes">{c.memberDiscountCta}</Link>.
            </p>
            <p className="muted">
              {c.pastRadiusBefore} {s.radiusMiles} {c.pastRadiusAfter} <a href="/#service-area">{c.pastRadiusMap}</a> {c.pastRadiusEnd}
            </p>
          </section>
        </div>
      </div>

      <dl className="sv-facts">
        {stats.map((x) => (
          <div key={x.l}>
            <dt>{x.l}</dt>
            <dd>{x.n}</dd>
          </div>
        ))}
      </dl>

      <section>
        <h2 className="t-h1">{c.coverTitle}</h2>
        <div className="grid-3">
          {c.bands.map((b, i) => (
            <article key={b.id} className="neon box sv-band" style={hue(i)}>
              <h3 className="t-h3">{b.name}</h3>
              <p>{b.note}</p>
              <details className="ds-disclosure sv-band-more">
                <summary>{c.coverMore}</summary>
                <ul className="rd-band-list">
                  {b.items.map((x) => (
                    <li key={x}>{rich(x)}</li>
                  ))}
                </ul>
              </details>
            </article>
          ))}
        </div>
      </section>

      <details className="ds-disclosure sv-guide">
        <summary>Sample prices and quick answers</summary>
        <div style={{ padding: "4px 20px 20px", display: "grid", gap: 12 }}>
          <p className="muted">
            Packages are set prices. Other jobs are rough labor at ${s.hourlyRateUsd}/hr, plus the visit fee (${s.dropoffRateUsd}/hr and no visit fee for a drop-off). Parts are usually bought by you. Your hours estimate comes before I start.
          </p>
          <dl style={{ margin: 0, display: "grid", gap: 0 }}>
            {PACKAGES.map((k) => (
              <div key={k.name} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                <dt>
                  <strong>{k.name}</strong> <small className="muted">{k.note}</small>
                </dt>
                <dd style={{ margin: 0, whiteSpace: "nowrap", fontWeight: 600 }}>{k.price}</dd>
              </div>
            ))}
            {SAMPLE_JOBS.map((j) => (
              <div key={j.job} style={{ display: "flex", justifyContent: "space-between", gap: 16, padding: "10px 0", borderBottom: "1px solid rgba(255,255,255,0.08)" }}>
                <dt>{j.job}</dt>
                <dd style={{ margin: 0, whiteSpace: "nowrap", fontWeight: 600 }}>
                  {j.lo === j.hi ? `$${j.lo * s.hourlyRateUsd}` : `$${j.lo * s.hourlyRateUsd} to $${j.hi * s.hourlyRateUsd}`}
                </dd>
              </div>
            ))}
          </dl>
          <div>
            {PRICE_FAQ.map((f) => (
              <details key={f.q} className="rd-faq-item">
                <summary className="rd-faq-q">{f.q}</summary>
                <p className="rd-faq-a">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </details>

      <section>
        <h2 className="t-h1">{c.townsTitle}</h2>
        <p className="muted">{c.townsNote}</p>
        <dl className="sv-towns">
          {townFees(s.calloutUsd).map((t) => (
            <div key={t.name}>
              <dt>
                {t.name} <small className="muted">{t.zip}</small>
              </dt>
              <dd>${t.fee}</dd>
            </div>
          ))}
        </dl>
        <Link to="/electric-dirt-bike-repair" className="btn btn-ghost">
          {copy.dirt.linkCta}
        </Link>
      </section>

      <section className="sv-how">
        <h2 className="t-h1">{c.howTitle}</h2>
        <ol className="steps steps-row">
          {c.howSteps.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ol>
      </section>

      <section className="sv-book" id="service-book">
        <div className="neon box" style={hue(0)}>
          <h2 className="t-h2">{c.bookTitle}</h2>
          <LeadForm context="Service page inquiry." />
        </div>
        <div className="box sv-faq">
          <h2 className="t-h2">{c.faqTitle}</h2>
          {c.faq.map((f) => (
            <details key={f.q} className="rd-faq-item">
              <summary className="rd-faq-q">{f.q}</summary>
              <p className="rd-faq-a">{rich(f.a)}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="box sv-who">
        <img src="/img/bench-listing.jpg" alt={c.whoPhotoAlt} width={600} height={800} loading="lazy" decoding="async" />
        <div>
          <h2 className="t-h2">{c.whoTitle}</h2>
          <p>{c.whoStory}</p>
          <p className="muted">{copy.reviews.summary}</p>
          <div className="pg-acts">
            <a className="btn btn-ghost" href={`mailto:${site.contactEmail}`}>
              {site.contactEmail}
            </a>
            {site.contactPhone && (
              <a className="btn btn-ghost" href={`tel:${site.contactPhone.replace(/\D/g, "")}`}>
                {site.contactPhone}
              </a>
            )}
            <a className="btn btn-ghost" href={MARKETPLACE_URL} target="_blank" rel="noopener noreferrer">
              {c.marketplaceCta}
            </a>
          </div>
          <div className="sv-brands">
            <span className="muted">{c.brandsKicker}</span>
            {site.brands
              .filter((b) => FEATURED_BRANDS.has(b.id))
              .map((b) => (
                <span key={b.id} className="chip">
                  {b.name}
                </span>
              ))}
            <VerifiedModels className="rd-brand-vm vm--svc" label="Brands worked on" triggerLabel="Show the other brands worked on" align="start">
              <span className="chip muted">{c.moreBrands}</span>
            </VerifiedModels>
          </div>
          {site.otherVehicles.length > 0 && (
            <div className="sv-brands">
              <span className="muted">{copy.home.alsoKicker}</span>
              <VehicleChips tone="var(--cyan)" />
            </div>
          )}
          <p className="muted">
            {c.notNearBefore} <Link to="/library">{c.notNearLibrary}</Link> {c.notNearMiddle} <Link to="/diagnose">{c.notNearWizard}</Link> {c.notNearAfter}
          </p>
        </div>
      </section>
    </div>
  );
}
