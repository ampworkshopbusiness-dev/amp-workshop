import { useState } from "react";
import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { categories, coverage, site, symptoms } from "../data";
import type { Category, Symptom } from "../data/types";
import { copy } from "../data/copy";
import { AmbientReviews, parts } from "../components/money/AmbientReviews";
import { Scene } from "../components/anim/Scene";
import { CoveragePanel } from "../components/ui/CoveragePanel";
import { AlsoVehicles, AlsoVehiclesNote } from "../components/ui/AlsoVehicles";
import { LimitLab } from "../components/interactive/LimitLab";
import { Roll } from "../components/ui/Roll";
import { SuggestForm } from "../components/ui/SuggestForm";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/** One category card in the "where the problems live" grid. */
function CategoryCard({ c, list }: { c: Category; list: Symptom[] }) {
  return (
    <Link
      to={list[0] ? `/diagnose?s=${list[0].id}` : "/library"}
      className="card-tint"
      style={{ "--tint": c.accent, textDecoration: "none", color: "var(--text)", display: "grid", gap: 9 } as CSSProperties}
    >
      {/* Text first, art last: the picture is decoration on a name the reader has
          already read, not the thing they have to decode to find the card. */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
        <strong className="t-h3" style={{ color: c.accent }}>{c.name}</strong>
        <span className="t-meta t-num" style={{ whiteSpace: "nowrap" }}>
          {list.length} {list.length === 1 ? copy.home.pathsSingular : copy.home.pathsPlural}
        </span>
      </div>
      <p className="t-sm" style={{ margin: 0, color: "var(--muted)", maxWidth: "none" }}>
        {c.tagline}
      </p>
      <ul className="list" style={{ "--tone": c.accent, margin: 0, maxWidth: "none" } as CSSProperties}>
        {list.slice(0, 3).map((s) => (
          <li key={s.id} style={{ marginBottom: 3 }}>
            {s.title}
          </li>
        ))}
      </ul>
      <Scene animation={c.animation} bare thumb label={copy.home.artLabel[c.id]} />
    </Link>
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
 */
export function Home() {
  useSeo(pageMeta("/"));

  const s = site.service;

  /* The rating badge opens the quotes rather than leaving the page. A rider checking
     whether to trust a stranger with a bike wants the words on the spot; sending that
     click to the booking page made them choose before they had read anything. */
  const [reviewsOpen, setReviewsOpen] = useState(false);

  const listed = categories.map((c) => ({ c, list: symptoms.filter((x) => x.categoryId === c.id) }));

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
      <section data-reveal className="page stack stack-3 amp-hero" style={{ paddingTop: 36 }}>
        <div className="amp-hero-top">
          <div className="stack stack-3">
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span
                className="chip"
                style={{ color: "var(--volt)", borderColor: "color-mix(in oklab, var(--volt) 35%, transparent)" }}
              >
                {copy.home.badge}
              </span>
              <button
                type="button"
                className="chip"
                aria-expanded={reviewsOpen}
                aria-controls="home-reviews"
                onClick={() => setReviewsOpen((open) => !open)}
                style={{ color: "var(--volt)", cursor: "pointer", borderColor: "color-mix(in oklab, var(--volt) 35%, transparent)" }}
                title={copy.reviews.summary}
              >
                <span aria-hidden>{copy.home.ratingStar}</span> {copy.home.ratingValue} · {copy.home.reviewCount}
              </button>
            </div>
            <h1 className="t-page">{copy.home.h1}</h1>
            <p className="t-lead">
              {copy.home.ledeBefore} {s.radiusMiles} {copy.home.ledeMiddle} {s.from}
              {copy.home.ledeAfter}
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 8 }}>
              <Link to="/diagnose" className="tab" style={{ "--tone": "var(--cyan)" } as CSSProperties}>
                {copy.home.heroCtaDiagnose}
              </Link>
              <Link to="/service" className="tab" style={{ "--tone": "var(--volt)" } as CSSProperties}>
                {copy.home.heroCtaBook}
              </Link>
            </div>
            {reviewsOpen && (
              <div id="home-reviews" className="panel" style={{ padding: "16px 18px", maxWidth: 660 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 14 }}>
                  <h2 className="t-kicker" style={{ margin: 0, color: "var(--volt)" }}>
                    {copy.reviews.panelTitle}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setReviewsOpen(false)}
                    style={{ background: "none", border: 0, padding: 0, color: "var(--muted)", cursor: "pointer", fontSize: 13 }}
                  >
                    {copy.reviews.panelClose}
                  </button>
                </div>
                <p className="muted" style={{ fontSize: 13.4, margin: "8px 0 0", lineHeight: 1.6 }}>
                  {copy.reviews.summary}
                </p>
                <p className="muted" style={{ fontSize: 13.4, margin: "4px 0 0", lineHeight: 1.6 }}>
                  {copy.reviews.panelLead}
                </p>
                {/* Verbatim quotes, one per row, star string first. Nothing here is
                    composed - `copy.reviews.items` is pasted from the listing. */}
                <ul style={{ listStyle: "none", margin: "14px 0 0", padding: 0, display: "grid", gap: 9 }}>
                  {copy.reviews.items.map((line) => {
                    const { stars, note } = parts(line);
                    return (
                      <li key={line} style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                        <span
                          className="t-num"
                          aria-hidden
                          style={{ color: "var(--volt)", letterSpacing: "0.05em", whiteSpace: "nowrap" }}
                        >
                          {stars}
                        </span>
                        <span style={{ fontSize: 14.2, lineHeight: 1.6 }}>{note}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="muted" style={{ fontSize: 12.6, margin: "14px 0 0" }}>
                  {copy.reviews.items.length} {copy.reviews.panelCount}
                </p>
                <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 10 }}>
                  <a
                    href={s.marketplaceUrl}
                    target="_blank"
                    rel="nofollow noopener noreferrer"
                    style={{ color: "var(--volt)", fontSize: 13.6 }}
                  >
                    {copy.reviews.panelMarketplace}
                  </a>
                  <Link to="/service" style={{ color: "var(--text-2)", fontSize: 13.6 }}>
                    {copy.reviews.panelService}
                  </Link>
                </div>
              </div>
            )}
            {/* The wider bench belongs in the first screen a reader sees, not in a
                paragraph at the bottom: most of the people it is for arrive with a
                petrol bike and leave if the page only ever says "e-bike". */}
            <AlsoVehicles />
          </div>
          {/* The only scene on the page that runs whole: a title needs a subject. */}
          <Scene animation="wheelie" bare maxWidth={320} label={copy.home.artHero} />
        </div>

        <div className="amp-hero-cards">
          <div className="card-tint" style={{ "--tint": "var(--volt)" } as CSSProperties}>
            <h2 className="t-kicker" style={{ "--tone": "var(--volt)" } as CSSProperties}>
              {copy.home.visitTitle}
            </h2>
            <ul className="list" style={{ "--tone": "var(--volt)", marginTop: 10 } as CSSProperties}>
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
            <Link to="/service" className="tab" style={{ "--tone": "var(--volt)", marginTop: 14 } as CSSProperties}>
              {copy.home.visitCta}
            </Link>
          </div>

          <div className="card-tint" style={{ "--tint": "var(--cyan)" } as CSSProperties}>
            <h2 className="t-kicker" style={{ "--tone": "var(--cyan)" } as CSSProperties}>
              {copy.home.troubleshootTitle}
            </h2>
            <ul className="list" style={{ "--tone": "var(--cyan)", marginTop: 10 } as CSSProperties}>
              {copy.home.troubleshootPoints.map((p) => (
                <li key={p}>{p}</li>
              ))}
              <li>
                {copy.home.troubleshootPassBefore}{" "}
                <Link to="/passes" style={{ color: "var(--cyan)" }}>
                  {copy.home.troubleshootPassLink}
                </Link>
                {copy.home.troubleshootPassAfter}
              </li>
            </ul>
            <Link to="/diagnose" className="btn btn-primary" style={{ marginTop: 14 }}>
              {copy.home.troubleshootCta}
            </Link>
          </div>
        </div>

        <dl className="about-facts">
          {facts.map(([n, l]) => (
            <div key={String(l)} className="about-fact">
              {/* Arrives rather than counts: these are stated figures, so there is no
                  honest sequence to animate between. */}
              <dt>
                <Roll value={String(n)} />
              </dt>
              <dd>{l}</dd>
            </div>
          ))}
        </dl>

        {site.certifications ? (
          <p className="t-meta">
            <b style={{ color: "var(--text-2)" }}>{copy.home.trainingLabel}</b> {site.certifications}
          </p>
        ) : null}
      </section>

      {/* Wide screens: the cards float in the side gutters (the wrapper is
          display:contents, so this position does not matter). Narrow screens:
          the wrapper becomes a static three-card strip right here, below the
          hero and above the service area - never over the text. */}
      <AmbientReviews />

      <section data-reveal className="page" id="service-area" style={{ marginTop: 46 }}>
        <h2 className="t-kicker" style={{ "--tone": "var(--volt)", marginBottom: 14 } as CSSProperties}>
          {copy.home.areasKicker}
        </h2>
        <CoveragePanel />
      </section>

      <section data-reveal className="page" style={{ marginTop: 46 }}>
        <h2 className="t-kicker" style={{ "--tone": "var(--info)", marginBottom: 14 } as CSSProperties}>
          {copy.home.problemsKicker}
        </h2>
        <div className="amp-problems">
          {listed.map(({ c, list }) => (
            <CategoryCard key={c.id} c={c} list={list} />
          ))}
          <Link
            to="/codes"
            className="card-tint"
            style={{ "--tint": "var(--warn)", textDecoration: "none", color: "var(--text)", display: "grid", gap: 9 } as CSSProperties}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
              <strong className="t-h3" style={{ color: "var(--warn)" }}>
                {copy.home.codesCard.title}
              </strong>
              <span className="t-meta t-num" style={{ whiteSpace: "nowrap" }}>
                {coverage.codes} {copy.home.codesCard.listed}
              </span>
            </div>
            <p className="t-sm" style={{ margin: 0, color: "var(--muted)", maxWidth: "none" }}>
              {copy.home.codesCard.body}
            </p>
            <ul className="list" style={{ "--tone": "var(--warn)", margin: 0, maxWidth: "none" } as CSSProperties}>
              {copy.home.codesCard.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
            <Scene animation="error-code" bare thumb label={copy.home.artLabel.codes} />
          </Link>
        </div>
        <AlsoVehiclesNote />
      </section>

      <section data-reveal className="page" style={{ marginTop: 52 }}>
        <p className="t-kicker" style={{ "--tone": "var(--violet)", marginBottom: 14, fontSize: 13, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" } as CSSProperties}>
          {copy.home.labsKicker}
        </p>
        {/* The note belongs beside the thing it describes, not under it. */}
        <div className="wizard-grid">
          <LimitLab />
          <p className="t-sm" style={{ marginTop: 0 }}>
            {copy.home.labsNoteBefore}{" "}
            <Link to="/labs?lab=limits" style={{ color: "var(--volt)" }}>
              {copy.home.labsNoteLabs}
            </Link>{" "}
            {copy.home.labsNoteMiddle}{" "}
            <Link to="/diagnose" style={{ color: "var(--volt)" }}>
              {copy.home.labsNoteWizard}
            </Link>{" "}
            {copy.home.labsNoteAfter}
          </p>
        </div>
      </section>

      <section data-reveal className="page" style={{ marginTop: 52 }}>
        <div
          className="card-plain"
          style={{ display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", alignItems: "start" }}
        >
          <div>
            <h2 className="t-h2" style={{ marginBottom: 12 }}>
              {copy.home.wontTitle}
            </h2>
            <ul className="list">
              <li>
                <b>{copy.home.wontOneTitle}</b> {copy.home.wontOneBefore}{" "}
                <Link to="/codes" style={{ color: "var(--volt)" }}>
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
          <div>
            <h3 className="t-h3" style={{ marginBottom: 8, color: "var(--volt)" }}>
              {copy.home.sceneConnection}
            </h3>
            <Scene animation="circuit-flow" fault="connector" label={copy.home.sceneConnection} />
          </div>
        </div>
      </section>

      <section data-reveal className="page" style={{ marginTop: 52, marginBottom: 20 }}>
        <div
          style={{
            display: "grid",
            gap: 20,
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            alignItems: "start",
          }}
        >
          <div>
            <h2 className="t-h2" style={{ marginBottom: 10 }}>
              {copy.home.correctionsTitle}
            </h2>
            <p className="t-body">{copy.home.correctionsBody}</p>
            <ul className="list t-sm" style={{ marginTop: 12 }}>
              {copy.home.correctionsItems.map((i) => (
                <li key={i} style={{ marginBottom: 4 }}>
                  {i}
                </li>
              ))}
            </ul>
          </div>
          <div id="suggest">
            <SuggestForm />
          </div>
        </div>
      </section>
    </>
  );
}
