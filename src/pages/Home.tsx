import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { categories, site } from "../data";
import { copy } from "../data/copy";
import { suggestFaults, readSentence } from "../engine/nlMatch";
import { shopAsk } from "../engine/intent";
import { Diorama } from "../components/diorama/Diorama";
import { EMoto3D } from "../components/labs/EMoto3D";
import { HOME } from "../components/labs/garage";
import { AmbientReviews } from "../components/money/AmbientReviews";
import { CoveragePanel } from "../components/ui/CoveragePanel";
import { SuggestForm } from "../components/ui/SuggestForm";
import { BikeSpots, SPOTS, SymptomItem, areaGroups } from "../components/ui/SymptomList";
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

/** Looks a little ahead of the middle, since the front wheel comes nearest and grows the most. */
const AHEAD: [number, number, number] = [0.17, 0.57, 0];
/**
 * While the box is open the camera swings round toward the front wheel and pushes in. The more the bike
 * faces the camera the narrower it is, so the closer it can come and still stay clear of the words, with
 * every number in reach. An area turns it from there.
 */
const closeUp = (yaw: number, pitch: number) => {
  const turned = Math.sign(yaw) * Math.max(0.6, Math.abs(yaw));
  return { ...HOME, at: AHEAD, yaw: turned, pitch, zoom: 0.98 * Math.cos(turned) };
};
const CLOSER = closeUp(0.9, 0.14);
const LOOKS = Object.fromEntries(Object.entries(SPOTS).map(([id, { view }]) => [id, closeUp(view.yaw, view.pitch)]));

/** Something that folds away and back. What it held stays inside until it has closed. */
function Fold({ open, children }: { open: boolean; children: ReactNode }) {
  const kept = useRef(children);
  if (open) kept.current = children;
  return (
    <div className="home-fold" data-open={open || undefined} inert={!open}>
      <div>{kept.current}</div>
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
  const shop = useMemo(() => shopAsk(text), [text]);
  const read = useMemo(() => (text.trim() ? readSentence(shop ? shop.rest : text, site.brands) : null), [text, shop]);
  const guesses = useMemo(() => {
    if (!read) return [];
    const all = suggestFaults(read, 30);
    return read.paths.slice(0, 3).flatMap((p) => all.find((g) => g.symptom.id === p.symptom.id) ?? []);
  }, [read]);
  /* Tapping the box puts the numbers on the bike. A number, or what is typed, picks the area. */
  const [asking, setAsking] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  /* Only the names at first. The details open when one is tapped. */
  const [openId, setOpenId] = useState<string | null>(null);
  const answers = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLInputElement>(null);
  const start = () => {
    if (asking) return;
    setAsking(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const leave = () => {
    pick(null);
    setAsking(false);
    box.current?.blur();
  };
  /* The rest of the page steps aside, footer included. The numbers stay up long enough to fade. */
  const [numbers, setNumbers] = useState(false);
  useEffect(() => {
    if (!asking) {
      const id = window.setTimeout(() => setNumbers(false), 300);
      return () => window.clearTimeout(id);
    }
    setNumbers(true);
    document.documentElement.dataset.asking = "1";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && leave();
    window.addEventListener("keydown", onKey);
    return () => {
      delete document.documentElement.dataset.asking;
      window.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asking]);
  const area = asking ? (picked ?? guesses[0]?.symptom.categoryId ?? null) : null;
  const rows = picked
    ? (areaGroups.find((g) => g.cat.id === picked)?.guides ?? []).map(({ s }) => ({ s, cause: undefined, note: undefined }))
    : guesses.map((g) => ({ s: g.symptom, cause: g.cause, note: g.weak ? copy.diagnose.guess.weakLabel : `${Math.round(g.chance * 100)}%` }));
  const pick = (id: string | null) => {
    setPicked(id);
    setOpenId(null);
    setText("");
    /* On a phone the answer lands under the bike, so it is brought into view. */
    if (id) requestAnimationFrame(() => answers.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }));
  };
  /* With no match yet the words travel along, so nobody types their problem twice. */
  const ask = openId ? `/diagnose?s=${openId}` : !shop && !read?.danger && guesses[0] ? `/diagnose?s=${guesses[0].symptom.id}` : text.trim() ? `/diagnose?q=${encodeURIComponent(text.trim())}` : "/diagnose";
  return (
    <section className="home-hero" data-asking={asking ? (rows.length ? "answers" : "open") : undefined}>
      <div className="home-stage">{bike ? <EMoto3D room scrollsPast={!asking} quality={prefs.quality} choices={choices} label={asking ? copy.library.bikeLabel : copy.labs.build.panel.rigLabel} view={area ? LOOKS[area] : asking ? CLOSER : null}>{numbers ? <BikeSpots area={area} onPick={pick} /> : null}</EMoto3D> : null}</div>
      <div className="home-words">
        <Fold open={!asking}>
          <h1>{c.hero.title}</h1>
          <p className="home-lede">
            {c.hero.ledeBefore} {s.radiusMiles} {c.ledeMiddle} {s.from}
            {c.hero.ledeAfter}
          </p>
        </Fold>
        <div className="home-ask neon">
          <div className="home-ask-top">
            <label htmlFor="home-symptom">{c.hero.ask}</label>
            {asking ? (
              <button type="button" onClick={leave}>
                {c.hero.close}
              </button>
            ) : null}
          </div>
          <Fold open={asking}>
            <p className="home-tip">{c.hero.tip}</p>
          </Fold>
          {/* The first tap on a phone opens the bike with its numbers. The keyboard waits for a second one, or it would cover them. */}
          <input ref={box} onMouseDown={(e) => { if (!asking && window.matchMedia("(pointer: coarse)").matches) (e.preventDefault(), start()); }} id="home-symptom" className="field" type="text" value={text} autoComplete="off" placeholder={c.signPlaceholder} onFocus={start} onChange={(e) => { setText(e.target.value); setPicked(null); setOpenId(null); }} onKeyDown={(e) => { if (e.key === "Enter") navigate(ask); }} />
          <Fold open={asking}>
            <div className="symp-areas" role="group" aria-label={copy.library.areasLabel}>
              {areaGroups.map(({ cat }, n) => (
                <button key={cat.id} type="button" aria-pressed={cat.id === area} onClick={() => pick(cat.id === picked ? null : cat.id)}>
                  <i>{n + 1}</i> {copy.library.areas[cat.id]}
                </button>
              ))}
            </div>
          </Fold>
          {read?.urgent ? <p className="home-urgent">{read.danger ? `${copy.diagnose.danger[read.danger].title}. ${copy.diagnose.danger[read.danger].body}` : copy.diagnose.guess.urgentTitle}</p> : null}
          {shop ? (
            <p className="home-shop">
              <Link to={ask}>{copy.diagnose.shop[shop.topic].title}</Link>
            </p>
          ) : null}
          <div className="home-answers" ref={answers} aria-live="polite">
            <Fold open={rows.length > 0}>
              {rows.map((r) => <SymptomItem key={r.s.id} s={r.s} cause={r.cause} note={r.note} open={openId === r.s.id} onToggle={() => setOpenId(openId === r.s.id ? null : r.s.id)} />)}
            </Fold>
            {!rows.length && text.trim().length > 3 && !shop && !read?.urgent ? (
              <p>{c.emptySuspects}</p>
            ) : null}
          </div>
        </div>
        <Fold open={!asking}>
          <div className="home-cta">
            <Link to={ask} className="btn btn-primary">
              {c.hero.diagnose}
            </Link>
            <Link to="/service" className="btn btn-ghost">
              {c.hero.book}
            </Link>
          </div>
          <p className="muted" style={{ marginTop: 28 }}>Pay with Zelle, cash or Apple Pay in person.</p>
        </Fold>
      </div>
    </section>
  );
}
