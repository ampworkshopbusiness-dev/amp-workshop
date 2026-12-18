import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Link } from "react-router-dom";
import { site } from "../../data";
import { copy } from "../../data/copy";
import { readSentence, suggestFaults } from "../../engine/nlMatch";
import { Wheel } from "../fx/Wheel";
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
 * Counts the numeric part of a stat up from zero once, on mount. Reduced motion and
 * Motion: Off show the final value at once. Keeps any prefix/suffix ("+", "$", "/hr").
 */
function CountUp({ value }: { value: string }) {
  const m = value.match(/^(\D*)(\d[\d,]*)(.*)$/);
  const target = m ? Number(m[2].replace(/,/g, "")) : 0;
  const [n, setN] = useState(m ? 0 : target);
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
    let raf = 0;
    const t0 = performance.now();
    const dur = 900;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      setN(Math.round(target * eased));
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

export function NightHero() {
  const [sentence, setSentence] = useState(OPEN_SENTENCE);

  /*
   * The 3D wheel is the one part of this page that costs a download, so the decision to ask for
   * it is made before the component exists: a wide viewport, a real pointer, and motion allowed.
   * On a phone, in reduced motion, or on a touch laptop the flat street is the whole scene and
   * `three` is never fetched. The check is a media query inside an effect because home is
   * prerendered and `matchMedia` does not exist in Node; an absolutely positioned host is what
   * makes arriving a frame late harmless.
   */
  const [mayAskForWheel, setMayAskForWheel] = useState(false);
  useEffect(() => {
    const mq = matchMedia("(min-width: 900px) and (pointer: fine) and (prefers-reduced-motion: no-preference)");
    const sync = () => setMayAskForWheel(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  /* The same offline matcher `/diagnose` runs: no model, no request, no money surface. */
  const read = useMemo(
    () => (sentence.trim() ? readSentence(sentence, site.brands) : null),
    [sentence],
  );
  const suspects = useMemo(() => (read ? suggestFaults(read, 4) : []), [read]);
  const leader = suspects[0];

  const s = site.service;
  const facts: { v: string; l: string; models?: boolean; note?: string }[] = [
    { v: `${s.clientsServed}+`, l: copy.home.facts.clients },
    { v: `${s.modelsWorkedOn}+`, l: copy.home.facts.models, models: true },
    {
      v: `$${s.hourlyRateUsd}/hr`,
      l: `+ $${s.calloutUsd} visit`,
      note: `$${s.hourlyRateUsd}/hour labor plus the greater of $${s.calloutUsd} or the trip cost.`,
    },
  ];

  /* Every line below is a value the rest of the site already prints — `site.service`,
     `copy.home.badge` and the rating derived from the owner's own review table. The hero
     had ~360px of empty sky either side of the sign, and the owner asked for shop content
     there rather than decoration, so it gets filled with the terms of the job. */
  const kerb: string[] = [
    copy.home.badge,
    s.payment,
    s.availability,
  ];
  const blade = s.hotspots;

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
        <h1 className="nc-h1">{copy.home.h1}</h1>

        <div className="nc-window">
          {/* Softer, translucent detail sitting behind the symptom window. It is decoration:
              pointer-transparent, aria-hidden, and never painted over the frame, input text or
              the controls below it. Only asked for on a wide, fine-pointer, motion-allowed
              screen. */}
          {mayAskForWheel ? (
            <div className="nc-wheel" data-fx-ignore="1" aria-hidden="true">
              <Wheel className="nc-wheel-canvas" spin={1} dprCap={2} />
            </div>
          ) : null}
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
        {suspects.length > 0 ? (
          <p className="nc-note">
            Possible causes from your words, not a confirmed diagnosis.
          </p>
        ) : null}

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
                  ) : f.note ? (
                    <span title={f.note}>{f.l}</span>
                  ) : (
                    f.l
                  )}
                </dt>
                <dd className="nc-fact-v" title={f.note}>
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

      {/* The kerb board: the terms of the job, leaning against the pavement. */}
      <aside className="nc-kerb" aria-label={copy.home.visitTitle}>
        <p className="nc-kerb-rating">
          <span className="nc-kerb-star" aria-hidden="true">
            {copy.home.ratingStar}
          </span>
          <span className="nc-kerb-score t-num">{copy.home.ratingValue}</span>
          <span className="nc-kerb-count">{copy.home.reviewCount}</span>
        </p>
        <ul className="nc-kerb-list">
          {kerb.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <span className="nc-kerb-leg" aria-hidden="true" />
      </aside>

      {/* The blade: where the van actually goes, cut like a directional sign. */}
      <aside className="nc-blade" aria-label={copy.home.areasKicker}>
        <p className="nc-blade-head">
          <span className="nc-blade-num t-num">{s.radiusMiles}</span>
          {` mi from ${s.from}`}
        </p>
        <ul className="nc-blade-list">
          {blade.map((town) => (
            <li key={town}>
              <span className="nc-blade-town">{town}</span>
              <span className="nc-blade-arrow" aria-hidden="true" />
            </li>
          ))}
        </ul>
        <p className="nc-blade-note">{s.replyPromise}</p>
      </aside>
    </section>
  );
}
