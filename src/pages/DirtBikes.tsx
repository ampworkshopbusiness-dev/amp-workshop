import { Link } from "react-router-dom";
import { site } from "../data";
import { copy } from "../data/copy";
import { LeadForm } from "../components/money/LeadForm";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/** Electric dirt bikes get their own page: riders search for the bike, not for "e-bike repair". */
export function DirtBikes() {
  useSeo(pageMeta("/electric-dirt-bike-repair"));
  const c = copy.dirt;
  const s = site.service;
  return (
    <div className="page sv-page">
      <header className="pg-head">
        <h1 className="t-page">{c.h1}</h1>
        <p className="t-lead">
          {c.ledeBefore} {s.radiusMiles} miles of {s.from}. {c.ledeAfter}
        </p>
        <div className="pg-acts">
          <a className="btn btn-primary" href="#dirt-book">
            {c.bookCta}
          </a>
          <Link to="/service" className="btn btn-ghost">
            {c.priceCta}
          </Link>
        </div>
      </header>

      <section>
        <h2 className="t-h1">{c.jobsTitle}</h2>
        <p className="muted">{c.jobsNote}</p>
        <div className="rd-more">
          {c.jobs.map((j) => (
            <Link key={j.slug} to={`/guide/${j.slug}`} className="panel-flat rd-more-link">
              {j.title}
            </Link>
          ))}
        </div>
      </section>

      <div className="sv-price">
        <section className="neon box">
          <h2 className="t-h2">{c.costTitle}</h2>
          <p>
            <strong>${s.hourlyRateUsd}</strong> {c.costRate}
          </p>
          <p>
            {c.costVisitBefore} <strong>${s.calloutUsd}</strong>, {c.costVisitAfter}
          </p>
          <h3 className="t-h3">{c.brandsTitle}</h3>
          <div className="sv-brands">
            {site.brands
              .filter((b) => /dirt|pit/i.test(b.kind))
              .map((b) => (
                <span key={b.id} className="chip">
                  {b.name}
                </span>
              ))}
          </div>
        </section>
        <section className="box">
          <h2 className="t-h2">{c.batteryTitle}</h2>
          <p>{c.batteryBody}</p>
        </section>
      </div>

      <section className="neon box" id="dirt-book">
        <h2 className="t-h2">{c.bookTitle}</h2>
        <LeadForm context="Electric dirt bike page inquiry." />
      </section>
    </div>
  );
}
