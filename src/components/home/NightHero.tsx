import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { site } from "../../data";
import { ROAD_FACTOR, TRAVEL_MILES_PER_USD } from "../../data/geo";
import { InfoPop } from "../ui/InfoPop";
import { copy } from "../../data/copy";
import { readSentence, suggestFaults } from "../../engine/nlMatch";
import { VerifiedModels } from "../ui/VerifiedModels";

/**
 * The opening sentence in the window's sign board.
 *
 * It is a real value in a real input, not a picture of one: the four signs below are the
 * engine's answer to these exact words, so the first screen shows a diagnosis that already
 * happened rather than an empty form waiting for credit. Clearing the field clears the block.
 */
/** The sign starts empty: the reader types their own symptom (owner brief: no prefilled text). */
const OPEN_SENTENCE = "";

/**
 * Rolls the numeric part of a stat up once, on mount. The first render is the real
 * figure, so the static HTML never shows zero: slow scripts, crawlers and blocked JS
 * still read the true count. On mount the roll starts from part of the value (never
 * zero) and climbs to it. Reduced motion and Motion: Off show the final value at once.
 * Keeps any prefix/suffix ("+", "$", "/hr").
 */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\D*)(\d[\d,]*)(.*)$/);
  const target = m ? Number(m[2].replace(/,/g, "")) : 0;
  const [n, setN] = useState(target);
  const ref = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    if (!m) return;
    const still =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = document.documentElement.dataset.motion;
    if (still || motion === "off" || motion === "calm") {
      setN(target);
      return;
    }
    const base = Math.round(target * 0.6);
    setN(base);
    let raf = 0;
    const t0 = performance.now();
    const dur = 900;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(base + (target - base) * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    /* If a heavy 3D init stalls rAF, the final value still lands. */
    const fallback = window.setTimeout(() => setN(target), 1500);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fallback);
    };
  }, [target]);
  if (!m) return <span ref={ref}>{value}</span>;
  return (
    <span ref={ref}>
      {m[1]}
      {n.toLocaleString("en-US")}
      {m[3]}
    </span>
  );
}

/**
 * A cause summary, shortened to what the card actually has room for.
 *
 * The summaries are written for the diagnose page and average 119 characters against roughly
 * 60 lines of room here. `-webkit-line-clamp` alone cuts mid-word — "under moto…" — which
 * reads as a rendering bug on a sentence that is supposed to be the proof the tool works. So
 * the sentence is shortened here, at the last clause break that fits, and the clamp stays as
 * the backstop for a summary with no comfortable place to stop.
 */
const CARD_FIT = 64;
/** A fragment must not end on a word that needs the next one to mean anything. */
const DANGLING = /\b(and|so|but|or|nor|its|it|the|a|an|to|of|in|for|that|this|with|from|on)$/;
function clip(text: string): string {
  if (text.length <= CARD_FIT) return text;
  const head = text.slice(0, CARD_FIT + 1);
  /* A clause break is worth more than a word break: "…deliver the amps, so its…" reads as a
     bug, "…deliver the amps…" reads as a summary. Only take the space if no comma is near. */
  const punct = Math.max(head.lastIndexOf(","), head.lastIndexOf(";"));
  const at = punct > CARD_FIT * 0.45 ? punct : head.lastIndexOf(" ");
  /* A summary that runs 64 characters without a single space is not being clipped politely. */
  const cut = at > CARD_FIT * 0.5 ? at : CARD_FIT;
  let out = head.slice(0, cut).replace(/[,;:.]$/, "").trimEnd();
  if (DANGLING.test(out)) out = out.replace(DANGLING, "").trimEnd();
  return `${out}…`;
}

/** The amber run from the wordmark down to the window, and the broken segment short of it. */
function CircuitTrace() {
  return (
    <svg className="nc-circuit" viewBox="0 0 470 440" aria-hidden="true" focusable="false">
      <path className="nc-circuit-run" d="M20 4 V36 H120 V146 H350 V330" />
      <path className="nc-circuit-flow" d="M20 4 V36 H120 V146 H350 V330" />
      <path className="nc-circuit-break" d="M350 330 H462" />
      <path className="nc-circuit-break" d="M120 366 H300" />
      <path className="nc-circuit-break" d="M350 330 V424" />
      {/* Laid over the last broken leg and faded in only when the diagnosis is complete, so
          the circuit visibly closes instead of the page claiming an answer it did not get. */}
      <path className="nc-circuit-close" d="M350 330 V424" />
      <circle className="nc-node" cx="120" cy="36" r="7" />
      <circle className="nc-node" cx="120" cy="146" r="7" />
      <circle className="nc-node" cx="350" cy="146" r="7" />
      <circle className="nc-node" cx="350" cy="330" r="7" />
      <circle className="nc-node" cx="350" cy="424" r="7" />
    </svg>
  );
}

/** The workbench inside the lit window: bench, controller box, a bike, all line work. */
function Bench() {
  return (
    <svg className="nc-bench" viewBox="0 0 260 120" aria-hidden="true" focusable="false">
      <g className="nc-bench-line">
        <path d="M18 78 H150 M30 78 V104 M138 78 V104 M18 62 H150 V78" />
        <rect x="58" y="40" width="46" height="22" rx="4" />
        <path d="M64 46 H98 M64 52 H86" />
        <circle cx="196" cy="82" r="20" />
        <circle cx="248" cy="82" r="20" />
        <path d="M196 82 L216 56 H238 L248 82 M210 56 H226" />
      </g>
    </svg>
  );
}

/**
 * The homepage heading, laid out as a shallow arch on desktop and as ordinary wrapped
 * text on narrow screens. Every word is a real text span, so the heading stays
 * selectable, searchable, translatable and readable by a screen reader - it is not an
 * image and no letter is stretched. Each word is lifted and tilted a little along a
 * parabola; the CSS flattens the transforms below 720px where an arch would crowd.
 */
const ARCH_SPLIT = (text: string): [string[], string[]] => {
  const words = text.trim().split(/\s+/);
  if (words.length < 4) return [words, []];
  let best = Math.floor(words.length / 2);
  let bestDiff = Infinity;
  let upTo = 0;
  const total = text.trim().length;
  for (let i = 1; i < words.length; i++) {
    upTo += words[i - 1].length + 1;
    const diff = Math.abs(upTo - total / 2);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best), words.slice(best)];
};

function ArchHeading({ text }: { text: string }) {
  const [top, bottom] = ARCH_SPLIT(text);
  const lines = bottom.length ? [top, bottom] : [top];
  return (
    <span className="nc-h1-lines">
      {lines.map((words, li) => (
        <Fragment key={li}>
          <span className="nc-h1-line">
            {words.map((word, i) => (
              <Fragment key={`${word}-${i}`}>
                <span
                  className="nc-h1-word"
                  style={{ "--nc-arch-y": `${(-(1 - ((words.length > 1 ? (i + 0.5) / words.length * 2 - 1 : 0) ** 2)) * 0.3).toFixed(3)}em`, "--nc-arch-r": `${((words.length > 1 ? (i + 0.5) / words.length * 2 - 1 : 0) * 5.5).toFixed(2)}deg` } as CSSProperties}
                >
                  {word}
                </span>
                {i < words.length - 1 ? " " : ""}
              </Fragment>
            ))}
          </span>
          {li < lines.length - 1 ? " " : ""}
        </Fragment>
      ))}
    </span>
  );
}

export function NightHero() {
  const [sentence, setSentence] = useState(OPEN_SENTENCE);

  /* The same offline matcher `/diagnose` runs: no model, no request, no money surface. */
  const read = useMemo(
    () => (sentence.trim() ? readSentence(sentence, site.brands) : null),
    [sentence],
  );
  const suspects = useMemo(() => (read ? suggestFaults(read, 4) : []), [read]);
  const leader = suspects[0];

  const s = site.service;
  const facts: {
    v: string;
    l: string;
    models?: boolean;
    info?: { title: string; items: string[]; link?: { to: string; label: string } };
  }[] = [
    { v: `${s.clientsServed}+`, l: copy.home.facts.clients },
    { v: `${s.modelsWorkedOn}+`, l: copy.home.facts.models, models: true },
    {
      v: `$${s.hourlyRateUsd}/hr`,
      l: `+ $${s.calloutUsd} visit`,
      info: {
        title: "Rates, visit fee and travel",
        items: [
          `$${s.hourlyRateUsd} per hour of labor. I send an hours estimate before I start and stop if I go past it.`,
          `Visit fee: $${s.calloutUsd} minimum, or the trip cost when that is more. Charged once per visit and never for a drop-off; it pays for the trip only, not labor.`,
          `The visit fee pays for the trip: $1 per ${TRAVEL_MILES_PER_USD} road miles, round trip, with the straight line on the map stretched ${ROAD_FACTOR}x to allow for the road. There is no separate travel charge on top.`,
          `I travel ${s.radiusMiles} miles from ${s.from}. Further out by arrangement. Drop-off at the ${s.dropoffTown} curb pays no visit fee.`,
          `Parts are at cost with no markup. Paid by ${s.payment}.`,
        ],
        link: { to: "/service", label: "What a visit covers" },
      },
    },
  ];

  return (
    <section
      className="nc-stage"
      data-live={suspects.length ? "1" : undefined}
      data-suspects={String(suspects.length)}
    >
      <div className="nc-sky" aria-hidden="true" />
      <div className="nc-skyline nc-skyline--left" aria-hidden="true" />
      <div className="nc-skyline nc-skyline--right" aria-hidden="true" />
      <div className="nc-road" aria-hidden="true">
        <span className="nc-streak nc-streak--warm" />
        <span className="nc-streak nc-streak--warm" />
        <span className="nc-streak nc-streak--cool" />
      </div>
      <CircuitTrace />

      <div className="nc-inner">
        <h1 className="nc-h1">
          <ArchHeading text={copy.home.h1} />
        </h1>

        <div className="nc-window">
          <div className="nc-frame">
            <form
              className="nc-sign"
              onSubmit={(e) => e.preventDefault()}
              data-urgent={read?.urgent ? "1" : undefined}
            >
              <label className="nc-sign-kicker" htmlFor="nc-symptom">
                <span className="nc-tri" aria-hidden="true" />
                {copy.home.signLabel}
              </label>
              <input
                id="nc-symptom"
                className="nc-input"
                type="text"
                value={sentence}
                spellCheck={false}
                autoComplete="off"
                placeholder="What’s the issue…"
                onChange={(e) => setSentence(e.target.value)}
              />
            </form>
            <Bench />
            <div className="nc-floor" aria-hidden="true" />
          </div>
        </div>

        <p className="nc-note nc-note--input">{copy.diagnose.possibleNote}</p>

        <div className="nc-cta">
          <Link to={leader ? `/diagnose?s=${leader.symptom.id}` : "/diagnose"} className="nc-btn nc-btn--go">
            {copy.home.heroCtaDiagnose}
          </Link>
          <Link to="/service" className="nc-btn nc-btn--book">
            {copy.home.heroCtaBook}
          </Link>
        </div>

        {read?.urgent ? <p className="nc-urgent">{copy.diagnose.guess.urgentTitle}</p> : null}

        {suspects.length === 0 ? (
          /* The field starts empty by the owner's brief, so an empty result is the normal first
             screen — and "nothing matches those words" on a page with no words in it reads as a
             broken tool rather than an invitation. Both strings already exist in `copy.ts`; the
             note was written for this state and never wired up. */
          <p className="nc-hint">
            {sentence.trim() ? copy.home.emptySuspects : copy.home.emptySuspectsNote}
          </p>
        ) : null}
        <ol className="nc-signs" aria-label={copy.home.troubleshootTitle} hidden={suspects.length === 0}>
          {suspects.map((hit, i) => (
            <li key={hit.cause.id}>
              <Link
                to={`/diagnose?s=${hit.symptom.id}`}
                className={`nc-sign-card${i === 0 ? " is-live" : ""}`}
              >
                <span className="nc-rank" aria-hidden="true" />
                <span className="nc-glyph" data-part={hit.cause.id} aria-hidden="true" />
                <span className="nc-sign-head">
                  <strong className="nc-sign-name">{hit.cause.name}</strong>
                  <span className="nc-sign-odds">
                    {hit.weak ? (
                      copy.diagnose.guess.weakLabel
                    ) : (
                      <span
                        className="ds-ring"
                        style={{ "--p": Math.round(hit.chance * 100), "--ring-size": "38px" } as CSSProperties}
                        role="img"
                        aria-label={`${Math.round(hit.chance * 100)} percent confidence`}
                      >
                        <span>{Math.round(hit.chance * 100)}%</span>
                      </span>
                    )}
                  </span>
                </span>
                <span className="nc-sign-line">{clip(hit.cause.summary)}</span>
              </Link>
            </li>
          ))}
        </ol>
        <div className="nc-kiosk">
          <span className="nc-lamp-glow" aria-hidden="true" />
          <span className="nc-lamp" aria-hidden="true" />
          <dl className="nc-facts">
            {facts.map((f) => (
              <div key={f.l} className="nc-fact">
                <dt className="nc-fact-l">
                  {f.models ? (
                    <VerifiedModels className="vm--nc" align="end" label="Brands worked on" triggerLabel={`${f.v} ${f.l}. Show the brands.`}>
                      {f.l}
                    </VerifiedModels>
                  ) : f.info ? (
                    <InfoPop
                      className="vm--nc"
                      align="end"
                      label={f.info.title}
                      triggerLabel={`${f.v} ${f.l}. Show rates, visit fee and travel.`}
                      trigger={f.l}
                    >
                      <span className="vm-kicker" aria-hidden="true">
                        {f.info.title}
                      </span>
                      <ul className="ip-items">
                        {f.info.items.map((it) => (
                          <li key={it}>{it}</li>
                        ))}
                      </ul>
                      {f.info.link ? (
                        <Link className="vm-ask" to={f.info.link.to}>
                          {f.info.link.label}
                        </Link>
                      ) : null}
                    </InfoPop>
                  ) : (
                    f.l
                  )}
                </dt>
                <dd className="nc-fact-v">
                  <CountUp value={f.v} />
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {/* The block signs itself the way the shop's own paperwork does: name, town. Both
            values are the ones the rest of the site prints. */}
        <div className="nc-signoff">
          <span className="nc-signoff-rule" aria-hidden="true" />
          <p className="nc-signoff-line">
            <span className="nc-signoff-brand">{site.brand}</span>
            <span className="nc-signoff-dot" aria-hidden="true" />
            <span>{`${s.from}, CA`}</span>
          </p>
        </div>
      </div>

      {/* Removed 2026-12-18 at the owner's request: the kerb board (rating + terms) and the
          blade (service towns). Neither was the only place its content appears — the rating,
          badge, radius and towns are printed further down this page by `Home.tsx`, and the
          payment, availability and reply lines live in `LeadForm`. */}
    </section>
  );
}
