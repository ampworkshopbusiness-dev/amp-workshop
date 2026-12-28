import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categories, site } from "../data";
import { copy } from "../data/copy";
import { suggestFaults, readSentence } from "../engine/nlMatch";
import { shopAsk } from "../engine/intent";
import { Diorama } from "../components/diorama/Diorama";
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
 * bike, a quote from the map, the plain numbers, the common faults, who says so, then the garage.
 */
/** The three faults riders bring in most. The rest live on the bike in the symptoms library. */
const COMMON = ["battery", "motor", "electrical"] as const;

export function Home() {
  useSeo(pageMeta("/"));
  const c = copy.home;
  const t = c.sections;
  const s = site.service;
  const { choices } = useSavedBuild();
  /* Back from a ride that started on the map: land on the map, not at the top. */
  const { hash } = useLocation();
  useEffect(() => {
    if (hash !== "#service-area") return;
    const go = () => document.getElementById("service-area")?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
    /* Once the page is up, and again if the page change put it back at the top. */
    const ids = [window.setTimeout(go, 60), window.setTimeout(() => window.scrollY < 40 && go(), 700)];
    return () => ids.forEach(window.clearTimeout);
  }, [hash]);
  const facts = [
    { l: c.facts.rate, n: `$${s.hourlyRateUsd}/hr`, note: `+ $${s.calloutUsd} ${c.facts.perVisit}`, hue: "blue" },
    { l: c.facts.radius, n: `${s.radiusMiles} mi`, note: `${c.facts.from} ${s.from}`, hue: "violet" },
    {
      l: c.facts.clients,
      n: `${s.clientsServed}+`,
      note: (
        <VerifiedModels className="vm--fact" label="Brands worked on" triggerLabel={`${s.modelsWorkedOn}+ ${c.facts.models}. Show the brands.`}>
          {s.modelsWorkedOn}+ {c.facts.models}
        </VerifiedModels>
      ),
      hue: "pink",
    },
    { l: c.facts.rating, n: c.ratingValue, note: <Link to="/reviews">{c.reviewCount}</Link>, hue: "amber" },
  ];
  return (
    <div className="home">
      <Hero />

      <section className="page home-map" id="service-area">
        <header className="sec-head">
          <h2 className="t-h1">{t.reach}</h2>
          <p>{t.reachNote}</p>
        </header>
        <CoveragePanel />
      </section>

      <dl className="page home-facts">
        {facts.map((f) => (
          <div key={f.l} className="neon" style={hue(f.hue)}>
            <dt>{f.l}</dt>
            <dd>{f.n}</dd>
            <dd className="home-note">{f.note}</dd>
          </div>
        ))}
      </dl>

      <section className="page home-areas">
        <header className="sec-head">
          <h2 className="t-h1">{t.faults}</h2>
          <p>{t.faultsNote}</p>
        </header>
        <ul>
          {COMMON.map((id, i) => {
            const cat = categories.find((x) => x.id === id);
            return cat ? (
              <li key={id}>
                <Link to={`/library#${id}`} className="neon neon-tap" style={hue(HUES[i % HUES.length])}>
                  <strong>{copy.library.areas[id]}</strong>
                  <span>{cat.tagline}</span>
                </Link>
              </li>
            ) : null;
          })}
        </ul>
        <Link to="/library" className="btn btn-primary home-more">
          {t.faultsMore}
        </Link>
      </section>

      <AmbientReviews teaser />

      <section className="page home-ways">
        <header className="sec-head">
          <h2 className="t-h1">{t.ways}</h2>
          <Link to="/requests" className="btn btn-ghost">
            {t.waysCta}
          </Link>
        </header>
        <div className="grid-3">
          {(["video", "custom", "sponsor"] as const).map((id, i) => (
            <Link key={id} to="/requests" className="neon neon-tap box" style={hue(["blue", "pink", "violet"][i])}>
              <strong>{copy.requests.kinds[id].title}</strong>
              <span>{copy.requests.kinds[id].body}</span>
            </Link>
          ))}
        </div>
      </section>

      <section className="page home-play">
        <header className="sec-head">
          <h2 className="t-h1">{t.play}</h2>
          <p>{t.playNote}</p>
        </header>
        <div>
          {([["garage", "blue"], ["lab", "violet"]] as const).map(([id, h]) => (
            <Link key={id} to="/labs" className="door neon" style={hue(h)} draggable={false}>
              <Diorama kind={id} choices={choices} label={`${copy.labs.doors[id].title}. ${copy.labs.doors.look}`} />
              <span className="door-text">
                <strong>{copy.labs.doors[id].title}</strong>
                <em>{copy.labs.doors[id].cta}</em>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section className="page home-wont">
        <h2 className="t-h1">{t.honest}</h2>
        <div className="grid-3">
          {c.wont.map((w) => (
            <p key={w.title} className="box">
              <strong>{w.title}</strong>
              {w.body}
            </p>
          ))}
        </div>
      </section>

      <section className="page home-suggest box" id="suggest">
        <div>
          <h2 className="t-h2">{t.fix}</h2>
          <p>{t.fixNote}</p>
        </div>
        <SuggestForm />
      </section>
    </div>
  );
}

const HUES = ["blue", "violet", "pink", "green"];
const hue = (name: string) => ({ "--hue": `var(--n-${name})` }) as CSSProperties;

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
  const shop = useMemo(() => shopAsk(text), [text]);
  const read = useMemo(() => (text.trim() ? readSentence(shop ? shop.rest : text, site.brands) : null), [text, shop]);
  const guesses = useMemo(() => (read ? suggestFaults(read, 3) : []), [read]);
  /* With no match yet the words travel along, so nobody types their problem twice. */
  const ask = !shop && !read?.danger && guesses[0] ? `/diagnose?s=${guesses[0].symptom.id}` : text.trim() ? `/diagnose?q=${encodeURIComponent(text.trim())}` : "/diagnose";
  return (
    <section className="home-hero">
      <div className="home-stage">{bike ? <EMoto3D room scrollsPast quality={prefs.quality} choices={choices} label={copy.labs.build.panel.rigLabel} /> : null}</div>
      <div className="home-words">
        <h1>{c.hero.title}</h1>
        <p>
          {c.hero.ledeBefore} {s.radiusMiles} {c.ledeMiddle} {s.from}
          {c.hero.ledeAfter}
        </p>
        <div className="home-ask neon">
          <label htmlFor="home-symptom">{c.hero.ask}</label>
          <input id="home-symptom" className="field" type="text" value={text} autoComplete="off" placeholder={c.signPlaceholder} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") navigate(ask); }} />
          {read?.urgent ? <p className="home-urgent">{read.danger ? `${copy.diagnose.danger[read.danger].title}. ${copy.diagnose.danger[read.danger].body}` : copy.diagnose.guess.urgentTitle}</p> : null}
          {shop ? (
            <p className="home-shop">
              <Link to={ask}>{copy.diagnose.shop[shop.topic].title}</Link>
            </p>
          ) : null}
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
            ) : text.trim().length > 3 && !shop && !read?.urgent ? (
              <p>{c.emptySuspects}</p>
            ) : null}
          </div>
        </div>
        <div className="home-cta">
          <Link to={ask} className="btn btn-primary">
            {c.hero.diagnose}
          </Link>
          <Link to="/service" className="btn btn-ghost">
            {c.hero.book}
          </Link>
        </div>
      </div>
    </section>
  );
}
