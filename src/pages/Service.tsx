import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { visitFee } from "../data/geo";
import { LeadForm } from "../components/money/LeadForm";
import { PinnedStory } from "../components/fx/PinnedStory";
import { rich } from "../components/ui/Rich";
import { VehicleChips } from "../components/ui/AlsoVehicles";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { discountVisitFee, visitFeeDiscount } from "../config/benefits";
import { useEntitlement } from "../components/money/PremiumGate";
import { ServiceIntro } from "../components/service/ServiceIntro";
import { JobRunsScene } from "../components/service/JobRunsVisual";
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
 * columns, and the guarantee beside them instead of eight questions further down.
 * Nothing on this page scrolls sideways, and nothing shifts when a photograph
 * arrives. Presentation is in `src/styles/read.css`; the only inline value is
 * `--tone`, which no CSS can know in advance.
 */
const EXAMPLE_HOURS = 1.5;


/**
 * The five beats of "How a job runs" each carry their own drawing (JobRunsScene):
 * the message, the reply and its cost, the handoff choice, the clock that starts on the
 * bike, and the notes that stay with the rider. `howSteps` stays verbatim and indexed by
 * position, so the ordered list below keeps its length and pairing.
 */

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
            <p className="rd-who-text">
              {(() => {
                const cut = copy.service.whoBody.indexOf(" No call centre");
                if (cut === -1) return copy.service.whoBody;
                return (
                  <>
                    <strong className="rd-who-lead">{copy.service.whoBody.slice(0, cut)}</strong>{" "}
                    {copy.service.whoBody.slice(cut + 1)}
                  </>
                );
              })()}
            </p>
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
          <VerifiedModels
            className="rd-brand-vm vm--svc"
            label="Brands worked on"
            triggerLabel="Show the other brands worked on"
            align="start"
          >
            <span className="chip muted rd-brand">{copy.service.moreBrands}</span>
          </VerifiedModels>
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

          {/*
            Same fee facts as `costsBody`, split into labeled rows so the trip fee,
            drop-off rule and estimate rule are scanned rather than read as one block.
            The sentence text is taken verbatim from the copy string; if the owner
            rewords it into a different shape the block falls back to the paragraph.
          */}
          {(() => {
            const body = copy.service.costsBody;
            const m = body.match(/^(.*?)(Bring the bike to the drop-off point.*?)(I send an hours estimate.*)$/);
            if (!m) {
              return (
                <p className="rd-costs-body">
                  {body} {s.payment}.
                </p>
              );
            }
            const rows = [
              { label: "Visit fee", text: m[1].trim() },
              { label: "Drop-off", text: m[2].trim() },
              { label: "Before I start", text: m[3].trim() },
            ];
            return (
              <dl className="rd-fee-rows">
                {rows.map((r) => (
                  <div key={r.label} className="rd-fee-row">
                    <dt>{r.label}</dt>
                    <dd>{r.text}</dd>
                  </div>
                ))}
              </dl>
            );
          })()}
          <p className="muted rd-costs-note">
            Paid by {s.payment}.{" "}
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

      <ol className="sv-steps" aria-label="Three steps">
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
              <div className="sv-band-copy">
                <h2 className="t-h3 rd-band-title">{b.name}</h2>
                <p className="sv-band-line">{line}</p>
                <p className="rd-band-note">
                  {(() => {
                    if (b.id !== "battery") return b.note;
                    const cut = b.note.lastIndexOf(" For internal pack issues");
                    return cut === -1 ? b.note : b.note.slice(0, cut);
                  })()}
                </p>
              </div>
              <details className="ds-disclosure sv-band-more">
                <summary>What is covered</summary>
                <div className="ds-disclosure-body">
                  {(() => {
                    /* The battery card carries a two-sentence caveat: keep the first sentence
                       on the card (what is and is not done), move the hand-off line into the
                       disclosure so the card stays short without hiding the limit. */
                    if (b.id !== "battery") return null;
                    const cut = b.note.lastIndexOf(" For internal pack issues");
                    if (cut === -1) return null;
                    return <p className="rd-band-caveat">{b.note.slice(cut + 1)}</p>;
                  })()}
                  <ul className="rd-band-list">{b.items.map((i) => <li key={i}>{rich(i)}</li>)}</ul>
                </div>
              </details>
            </div>
          );
        })}
      </div>

      {/* Full-width pinned story: the five steps hold one stage and advance with the scroll on
          a desktop with motion on; everywhere else the same list renders stacked and static.
          The skip link jumps straight to the booking form for anyone who does not want the
          scroll sequence. */}
      <p className="rd-skip-row">
        <a className="btn btn-ghost rd-skip-link" href="#service-book">
          Skip the animation
        </a>
      </p>
      <PinnedStory
        className="rd-pinned"
        label={copy.service.howTitle}
        steps={copy.service.howSteps.map((title, i) => ({
          title,
          scene: <JobRunsScene step={i} />,
        }))}
      />

      <section className="rd-flow" id="service-book">
        <div className="rd-flow-col">
          <LeadForm context="Service page inquiry." />
          <Link to="/requests" className="btn btn-ghost rq-link">
            {copy.requests.linkCta}
          </Link>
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
