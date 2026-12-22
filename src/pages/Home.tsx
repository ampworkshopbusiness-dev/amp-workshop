import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { categories, site, symptoms } from "../data";
import { copy } from "../data/copy";
import { suggestFaults, readSentence } from "../engine/nlMatch";
import { DoorScene } from "../components/garage/DoorScene";
import { EMoto3D } from "../components/labs/EMoto3D";
import { AmbientReviews } from "../components/money/AmbientReviews";
import { CoveragePanel } from "../components/ui/CoveragePanel";
import { SuggestForm } from "../components/ui/SuggestForm";
import { VerifiedModels } from "../components/ui/VerifiedModels";
import { useSavedBuild } from "../lib/savedBuild";
import { usePrefs } from "../lib/usePrefs";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import "../styles/garage.css";

/**
 * The front page, in the order a stranger needs it: what this is and what is wrong with the
 * bike, what it costs, whether the shop reaches them, who says so, then the garage.
 */
export function Home() {
  useSeo(pageMeta("/"));
  const c = copy.home;
  const s = site.service;
  return (
    <div className="home">
      <Hero />

      <dl className="page home-facts">
        <div>
          <dt>{c.facts.rate}</dt>
          <dd>${s.hourlyRateUsd}/hr</dd>
          <dd className="home-note">
            + ${s.calloutUsd} {c.facts.perVisit}
          </dd>
        </div>
        <div>
          <dt>{c.facts.radius}</dt>
          <dd>{s.radiusMiles} mi</dd>
          <dd className="home-note">
            {c.facts.from} {s.from}
          </dd>
        </div>
        <div>
          <dt>{c.facts.clients}</dt>
          <dd>{s.clientsServed}+</dd>
          <dd className="home-note">
            <VerifiedModels className="vm--fact" label="Brands worked on" triggerLabel={`${s.modelsWorkedOn}+ ${c.facts.models}. Show the brands.`}>
              {s.modelsWorkedOn}+ {c.facts.models}
            </VerifiedModels>
          </dd>
        </div>
        <div>
          <dt>{c.facts.rating}</dt>
          <dd>{c.ratingValue}</dd>
          <dd className="home-note">
            <Link to="/reviews">{c.reviewCount}</Link>
          </dd>
        </div>
      </dl>

      <section className="page home-areas">
        <h2 className="t-h1">{c.problemsKicker}</h2>
        <ul>
          {categories.map((cat) => {
            const n = symptoms.filter((x) => x.categoryId === cat.id).length;
            return n ? (
              <li key={cat.id}>
                <Link to={`/library#${cat.id}`}>
                  <strong>{copy.library.areas[cat.id]}</strong>
                  <span>{cat.tagline}</span>
                </Link>
              </li>
            ) : null;
          })}
          <li>
            <Link to="/codes">
              <strong>{c.codesCard.title}</strong>
              <span>{c.codesCard.body}</span>
            </Link>
          </li>
        </ul>
      </section>

      <section className="page" id="service-area">
        <h2 className="t-h1">{c.areasKicker}</h2>
        <CoveragePanel />
      </section>

      <AmbientReviews teaser />

      <section className="page">
        <Link to="/labs" className="door home-garage is-garage">
          <DoorScene kind="garage" />
          <span className="door-text">
            <strong>{c.garage.title}</strong>
            <span>{c.garage.body}</span>
            <em>{c.garage.cta}</em>
          </span>
        </Link>
      </section>

      <section className="page home-wont">
        <h2 className="t-h1">{c.wontTitle}</h2>
        <div>
          {c.wont.map((w) => (
            <p key={w.title}>
              <strong>{w.title}</strong>
              {w.body}
            </p>
          ))}
        </div>
      </section>

      <section className="page home-suggest" id="suggest">
        <div>
          <h2 className="t-h2">{c.correctionsTitle}</h2>
          <p>{c.correctionsBody}</p>
        </div>
        <SuggestForm />
      </section>
    </div>
  );
}

/** The bike, the headline, and a box that starts guessing while you type. */
function Hero() {
  const c = copy.home;
  const s = site.service;
  const prefs = usePrefs();
  const { choices } = useSavedBuild();
  const [text, setText] = useState("");
  const [bike, setBike] = useState(false);
  /* The words come first: the 3D waits until the page has been painted and is idle. */
  const navigate = useNavigate();
  useEffect(() => {
    const id = window.setTimeout(() => setBike(true), 350);
    return () => window.clearTimeout(id);
  }, []);
  const read = useMemo(() => (text.trim() ? readSentence(text, site.brands) : null), [text]);
  const guesses = useMemo(() => (read ? suggestFaults(read, 3) : []), [read]);
  /* With no match yet the words travel along, so nobody types their problem twice. */
  const ask = guesses[0] ? `/diagnose?s=${guesses[0].symptom.id}` : text.trim() ? `/diagnose?q=${encodeURIComponent(text.trim())}` : "/diagnose";
  return (
    <section className="home-hero">
      <div className="home-stage">{bike ? <EMoto3D room quality={prefs.quality} choices={choices} label={copy.labs.build.panel.rigLabel} /> : null}</div>
      <div className="home-words">
        <h1>{c.h1}</h1>
        <p>
          {c.ledeBefore} {s.radiusMiles} {c.ledeMiddle} {s.from}
          {c.ledeAfter}
        </p>
        <div className="home-ask">
          <label htmlFor="home-symptom">{c.signLabel}</label>
          <input id="home-symptom" className="field" type="text" value={text} autoComplete="off" placeholder={c.signPlaceholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") navigate(ask); }} />
          {read?.urgent ? <p className="home-urgent">{copy.diagnose.guess.urgentTitle}</p> : null}
          <div aria-live="polite">
            {guesses.length ? (
              <ol>
                {guesses.map((g) => (
                  <li key={g.cause.id}>
                    <Link to={`/diagnose?s=${g.symptom.id}`}>
                      <b>
                        {g.cause.name}
                        <small>{g.symptom.title}</small>
                      </b>
                      <span>{g.weak ? copy.diagnose.guess.weakLabel : `${Math.round(g.chance * 100)}%`}</span>
                    </Link>
                  </li>
                ))}
              </ol>
            ) : text.trim().length > 3 ? (
              <p>{c.emptySuspects}</p>
            ) : null}
          </div>
        </div>
        <div className="home-cta">
          <Link to={ask} className="btn btn-primary">
            {c.heroCtaDiagnose}
          </Link>
          <Link to="/service" className="btn btn-ghost">
            {c.heroCtaBook}
          </Link>
        </div>
      </div>
    </section>
  );
}
