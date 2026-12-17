import { Link } from "react-router-dom";
import { categories, coverage, site, symptoms } from "../data";
import type { Category, Symptom } from "../data/types";
import { codeGroups, faultClasses } from "../data/codes";
import { copy } from "../data/copy";
import { AmbientReviews } from "../components/money/AmbientReviews";
import { rangeText } from "../components/money/Parts";
import { Scene } from "../components/anim/Scene";
import { IntakeSlip } from "../components/anim/hero";
import type { SlipRow } from "../components/anim/hero";
import { CoveragePanel } from "../components/ui/CoveragePanel";
import { NightHero } from "../components/home/NightHero";
import { AlsoVehicles, AlsoVehiclesNote } from "../components/ui/AlsoVehicles";
import { LimitLab } from "../components/interactive/LimitLab";
import { Roll } from "../components/ui/Roll";
import { SuggestForm } from "../components/ui/SuggestForm";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/**
 * `src/data/categories.ts` carries a tone per category so a symptom bin is the same colour
 * everywhere it appears. The page maps that value onto a rule in `src/styles/home.css`
 * rather than writing a colour into markup, which is what kept the inline styles alive.
 * A hue this sheet has never seen falls back to the accent instead of going invisible.
 */
const TONE: Record<string, string> = {
  "var(--green)": "hmp-tone--green",
  "var(--info)": "hmp-tone--info",
  "var(--warn)": "hmp-tone--warn",
  "var(--rose)": "hmp-tone--rose",
  "var(--violet)": "hmp-tone--violet",
  "var(--danger)": "hmp-tone--danger",
  "var(--cyan)": "hmp-tone--cyan",
  "var(--fluid)": "hmp-tone--fluid",
  "var(--volt)": "hmp-tone--volt",
};

const toneOf = (accent: string): string => TONE[accent] ?? "hmp-tone--volt";

/** One category card in the "where the problems live" grid. */
function CategoryCard({ c, list }: { c: Category; list: Symptom[] }) {
  return (
    <Link
      to={list[0] ? `/diagnose?s=${list[0].id}` : "/library"}
      className={`card-tint hmp-card ${toneOf(c.accent)}`}
    >
      {/* Text first, art last: the picture is decoration on a name the reader has
          already read, not the thing they have to decode to find the card. */}
      <div className="hmp-card-head">
        <strong className="t-h3 hmp-card-title">{c.name}</strong>
        <span className="t-meta t-num hmp-card-count">
          {list.length} {list.length === 1 ? copy.home.pathsSingular : copy.home.pathsPlural}
        </span>
      </div>
      <p className="t-sm hmp-card-body">{c.tagline}</p>
      <ul className="list hmp-card-list">
        {list.slice(0, 3).map((s) => (
          <li key={s.id}>{s.title}</li>
        ))}
      </ul>
      <Scene animation={c.animation} bare thumb label={copy.home.artLabel[c.id]} />
    </Link>
  );
}

/**
 * The hero's second column: an intake slip, drawn from the shop's own fault table.
 *
 * The front page used to open with a headline, a sentence, two buttons and a clip-art bike
 * doing wheelies. A one-person mobile bench does not lead with a bike doing a wheelie; it
 * leads with the fault and the reading that names it. Every value on this slip is verbatim
 * from `src/data/codes.ts` — the brand family, the fault class, the words riders use, the
 * LED pattern, the first check, the severity the code page already prints — so the drawing
 * cannot drift from the reference it is an excerpt of, and nothing here is a claim the data
 * does not already make. Only the six field names are the page's own.
 */
function HeroSlip() {
  const intake = faultClasses.find((f) => f.id === "undervoltage") ?? faultClasses[0];
  const unit = codeGroups.find((g) => g.id === "surron-talaria") ?? codeGroups[0];
  /* `ErrorCode.test` is the fault class id a code points at, so the blink shown here is the
     one the code table already links to this fault - not the nearest blink-shaped string. */
  const led =
    unit.codes.find((c) => c.test === intake.id) ??
    unit.codes.find((c) => c.code.includes("blink")) ??
    unit.codes[0];

  const rows: SlipRow[] = [
    { k: "Unit", v: unit.brand },
    { k: "Fault", v: intake.name },
    /* The alias list ends on the phrases people use out loud; the head is firmware. */
    { k: "Riders say", v: intake.aka.slice(-2).join(" · ") },
    { k: "On the LED", v: led.code, mono: true },
    /* The shared money formatter, so the figure reads exactly as it does on `/codes`. */
    { k: copy.codes.typicalCost, v: `${rangeText(intake.costEstUsd)} ${copy.diagnose.inParts}`, mono: true },
  ];

  return (
    <IntakeSlip
      shop={site.brand}
      town={site.service.from}
      rows={rows}
      read={{
        label: "First read",
        body: intake.checks[0],
        trace:
          "A line plot: pack voltage runs level at rest, sags below the dashed cutoff floor under load, then recovers once the controller has cut output.",
        line: "Loaded volts",
        floor: "Cutoff floor",
      }}
      foot={
        <>
          <Link to="/codes" className="hmp-foot-link">
            {copy.home.codesCard.title}
          </Link>
          <span className="hmp-foot-note">{copy.labels.severity[intake.severity]}</span>
        </>
      }
    />
  );
}

/**
 * The front page.
 *
 * Sections run in the order a stranger needs them: what this is, the two things you
 * can do here, whether I reach you, then the proof that the diagnosis is real. The
 * coverage panel is the only place on this page that asks for an address, and it is
 * the only place that says what a drive costs; `/service` keeps the full booking form
 * and the rate breakdown.
 *
 * Motion: one entrance sequence, in the hero, running from load. The six `data-reveal`
 * nodes this page used to carry meant most of it was blank until an observer noticed it,
 * and the observer only exists when scripting runs — a rider who arrived mid-scroll got an
 * empty page and a reason to leave. Everything below the first screen is present now.
 */
export function Home() {
  useSeo(pageMeta("/"));

  const s = site.service;

  const listed = categories.map((c) => ({ c, list: symptoms.filter((x) => x.categoryId === c.id) }));

  /* Stated figures, in reading order. The owner confirmed the counts, so they are shown as
     what they are: a line in a ledger, label and mono value, not three green tiles. */
  const facts: [string | number, string][] = [
    [`${s.clientsServed}+`, copy.home.facts.clients],
    [`${s.modelsWorkedOn}+`, copy.home.facts.models],
    [`${s.radiusMiles} mi`, copy.home.facts.radius],
    [`$${s.hourlyRateUsd}/hr`, `+ $${s.calloutUsd} ${copy.home.facts.perVisit}`],
    [coverage.symptoms, copy.home.facts.problems],
    [coverage.questions, copy.home.facts.checks],
  ];
  if (site.otherVehicles.length) facts.push([site.otherVehicles.length, copy.home.facts.kinds]);

  return (
    <>
      <NightHero />

      <section className="page stack stack-3 amp-hero hmp-hero">
        <div className="hmp-top">
          <div className="hmp-lede hmp-seq">
            <div className="hmp-chips">
              <span className="chip hmp-chip">{copy.home.badge}</span>
              {/* The rating is a route to the reviews page. It used to jump to a strip
                  further down this page, which left the shop's social proof with no
                  address of its own - nothing to link to, nothing to share, and a
                  customer who wanted the whole set had no way to ask for it. */}
              <Link to="/reviews" className="chip hmp-chip" title={copy.reviews.summary}>
                <span aria-hidden>{copy.home.ratingStar}</span> {copy.home.ratingValue} ·{" "}
                {copy.home.reviewCount}
              </Link>
            </div>
            <p className="t-lead">
              {copy.home.ledeBefore} {s.radiusMiles} {copy.home.ledeMiddle} {s.from}
              {copy.home.ledeAfter}
            </p>
            <div className="hmp-cta">
              <Link to="/diagnose" className="tab hmp-tone--cyan">
                {copy.home.heroCtaDiagnose}
              </Link>
              <Link to="/service" className="tab hmp-tone--volt">
                {copy.home.heroCtaBook}
              </Link>
            </div>
            {/* The wider bench belongs in the first screen a reader sees, not in a
                paragraph at the bottom: most of the people it is for arrive with a
                petrol bike and leave if the page only ever says "e-bike". */}
            <AlsoVehicles />
          </div>
          <div className="hmp-rail">
            <HeroSlip />
          </div>
        </div>

        <div className="amp-hero-cards">
          <div className="card-tint hmp-card hmp-tone--volt">
            <h2 className="t-kicker hmp-card-title">{copy.home.visitTitle}</h2>
            <ul className="list hmp-card-list hmp-card-list--spaced">
              <li>
                {copy.home.visitSinceBefore} {site.founded}
                {copy.home.visitSinceAfter}
              </li>
              <li>
                ${s.hourlyRateUsd}
                {copy.home.visitRateMiddle} ${s.calloutUsd} {copy.home.visitRateFee}{" "}
                {s.dropoffTown} {copy.home.visitRateAfter} {s.payment}
                {copy.home.visitRateEnd}
              </li>
              <li>
                {s.availability}
                {copy.home.visitReplyMiddle} {s.replyPromise.toLowerCase()}{" "}
                {copy.home.visitReplyAfter}
              </li>
            </ul>
            <Link to="/service" className="tab hmp-card-cta">
              {copy.home.visitCta}
            </Link>
          </div>

          <div className="card-tint hmp-card hmp-tone--cyan">
            <h2 className="t-kicker hmp-card-title">{copy.home.troubleshootTitle}</h2>
            <ul className="list hmp-card-list hmp-card-list--spaced">
              {copy.home.troubleshootPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
              <li>
                {copy.home.troubleshootPassBefore}{" "}
                {/* `/membership` has no route on this site; the pass lives at `/passes`. */}
                <Link to="/passes" className="hmp-link hmp-tone--cyan">
                  {copy.home.troubleshootPassLink}
                </Link>
                {copy.home.troubleshootPassAfter}
              </li>
            </ul>
            <Link to="/diagnose" className="btn btn-primary hmp-card-cta">
              {copy.home.troubleshootCta}
            </Link>
          </div>
        </div>

        <dl className="hmp-facts">
          {facts.map(([n, l]) => (
            <div key={String(l)} className="hmp-fact">
              {/* Arrives rather than counts: these are stated figures, so there is no
                  honest sequence to animate between. */}
              <dt className="hmp-fact-k">{l}</dt>
              <dd className="hmp-fact-v">
                <Roll value={String(n)} />
              </dd>
            </div>
          ))}
        </dl>

        {site.certifications ? (
          <p className="t-meta hmp-trust">
            <b>{copy.home.trainingLabel}</b> {site.certifications}
          </p>
        ) : null}
      </section>

      {/* A teaser, not the set. The full list and the form that feeds it live on /reviews;
          the count printed under this heading is the number of rows actually on screen, so
          a capped list cannot read as the whole thing. */}
      <AmbientReviews teaser />

      <section className="page hmp-sec" id="service-area" data-reveal="rise">
        <h2 className="t-kicker hmp-kicker hmp-tone--volt">{copy.home.areasKicker}</h2>
        <CoveragePanel />
      </section>

      <section className="page hmp-sec" data-reveal="wipe">
        <h2 className="t-kicker hmp-kicker hmp-tone--info">{copy.home.problemsKicker}</h2>
        <div className="amp-problems">
          {listed.map(({ c, list }) => (
            <CategoryCard key={c.id} c={c} list={list} />
          ))}
          <Link to="/codes" className="card-tint hmp-card hmp-tone--warn">
            <div className="hmp-card-head">
              <strong className="t-h3 hmp-card-title">{copy.home.codesCard.title}</strong>
              <span className="t-meta t-num hmp-card-count">
                {coverage.codes} {copy.home.codesCard.listed}
              </span>
            </div>
            <p className="t-sm hmp-card-body">{copy.home.codesCard.body}</p>
            <ul className="list hmp-card-list">
              {copy.home.codesCard.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Scene animation="error-code" bare thumb label={copy.home.artLabel.codes} />
          </Link>
        </div>
        <AlsoVehiclesNote />
      </section>

      <section className="page hmp-sec hmp-sec--lead" data-reveal="deep">
        <p className="t-kicker hmp-kicker hmp-tone--violet">{copy.home.labsKicker}</p>
        {/* The note belongs beside the thing it describes, not under it. */}
        <div className="wizard-grid">
          <LimitLab />
          <p className="t-sm hmp-labs-note">
            {copy.home.labsNoteBefore}{" "}
            <Link to="/labs?lab=limits" className="hmp-link hmp-tone--volt">
              {copy.home.labsNoteLabs}
            </Link>{" "}
            {copy.home.labsNoteMiddle}{" "}
            <Link to="/diagnose" className="hmp-link hmp-tone--volt">
              {copy.home.labsNoteWizard}
            </Link>{" "}
            {copy.home.labsNoteAfter}
          </p>
        </div>
      </section>

      <section className="page hmp-sec hmp-sec--lead" data-reveal="turn">
        <div className="card-plain hmp-split hmp-split-pad">
          <div className="hmp-col">
            <h2 className="t-h2 hmp-split-title">{copy.home.wontTitle}</h2>
            <ul className="list">
              <li>
                <b>{copy.home.wontOneTitle}</b> {copy.home.wontOneBefore}{" "}
                <Link to="/codes" className="hmp-link hmp-tone--volt">
                  {copy.home.wontOneLink}
                </Link>{" "}
                {copy.home.wontOneAfter}
              </li>
              <li>
                <b>{copy.home.wontTwoTitle}</b> {copy.home.wontTwoAfter}
              </li>
              <li>
                <b>{copy.home.wontThreeTitle}</b> {copy.home.wontThreeAfter}
              </li>
            </ul>
          </div>
          <div className="hmp-col">
            <h3 className="t-h3 hmp-split-h3 hmp-ink hmp-tone--volt">{copy.home.sceneConnection}</h3>
            <Scene animation="circuit-flow" fault="connector" label={copy.home.sceneConnection} />
          </div>
        </div>
      </section>

      <section className="page hmp-sec hmp-sec--end" data-reveal="rise">
        <div className="hmp-split">
          <div className="hmp-col">
            <h2 className="t-h2 hmp-split-title">{copy.home.correctionsTitle}</h2>
            <p className="t-body">{copy.home.correctionsBody}</p>
            <ul className="list t-sm hmp-corrections">
              {copy.home.correctionsItems.map((i) => (
                <li key={i}>{i}</li>
              ))}
            </ul>
          </div>
          <div id="suggest" className="hmp-col">
            <SuggestForm />
          </div>
        </div>
      </section>
    </>
  );
}
