import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { categoryById, site, symptomById, symptomBySlug, symptoms } from "../data";
import { copy } from "../data/copy";
import type { Cause, Question, Symptom } from "../data/types";
import { choose, initState, nextQuestion, replay, rank, trail } from "../engine/diagnose";
import type { EngineState, Ranked } from "../engine/diagnose";
import { fx, spark } from "../lib/fx";
import { readSentence, urgentIn } from "../engine/nlMatch";
import { aiGuess } from "../lib/aiGuess";
import { Scene, sceneFault } from "./anim/Scene";
import { CategoryIcon } from "./ui/CategoryIcon";
import { ConfidenceBar, Chip, DiyChip, KindBadge, SeverityChip, severityOf } from "./ui/Badge";
import { rich } from "./ui/Rich";
import { Prose } from "./ui/Prose";
import { Clamp } from "./ui/Clamp";
import { Photo } from "./ui/Photo";
import { Disclosure, PartsList, rangeText } from "./money/Parts";
import { LeadForm } from "./money/LeadForm";
import { PremiumGate } from "./money/PremiumGate";
import { GuessKicker, QuickGuess } from "./diagnose/QuickGuess";

/* ------------------------------------------------------------------ pickers */

/**
 * How much of a query counts as a sentence.
 *
 * One or two words are what the literal filter underneath already handles - typing
 * "chain" finds the chain guide - and a guess raised off a single word is the coin flip the
 * engine's own `MIN_SIGNAL` refuses to dress up as an answer. Three letters, so the "my"
 * and "is" of a sentence don't reach the count.
 *
 * A single word that says stop riding is the exception: "smoke" has to reach the engine,
 * because the banner telling a rider to get off the bike cannot depend on them typing
 * another word.
 */
const MIN_SENTENCE_WORDS = 2;

/**
 * How long a dead end has to hold before the fallback asks anything.
 *
 * The reading costs ~3ms and so can run on every keystroke; a request cannot. Riders type
 * through the middle of a sentence, and one fetch per half-typed thought would spend the
 * budget on "my talaria makes a str". This is a settle delay on the fallback only - the
 * matcher above it is never held up by it.
 */
const GUESS_SETTLE_MS = 600;

/** How long an outstanding request has to run before it earns a line on the page. */
const GUESS_HINT_MS = 300;

function asSentence(query: string): string | null {
  const words = query.toLowerCase().match(/[a-z][a-z0-9'-]+/g)?.filter((w) => w.length > 2) ?? [];
  return words.length >= MIN_SENTENCE_WORDS || urgentIn(query) ? query.trim() : null;
}

/**
 * The picker's card grid, which every list of guides on this page shares.
 *
 * The literal filter, the reading's other paths and the model's shortlist are three different
 * claims about the same corpus, so they get one rendering: the only honest difference between
 * them is the line printed above.
 */
function PickGroups({ list, onPick }: { list: Symptom[]; onPick: (s: Symptom) => void }) {
  const grouped = useMemo(() => {
    const map = new Map<string, Symptom[]>();
    for (const s of list) {
      const rows = map.get(s.categoryId) ?? [];
      rows.push(s);
      map.set(s.categoryId, rows);
    }
    return [...map.entries()];
  }, [list]);

  return (
    <div style={{ display: "grid", gap: 22 }}>
      {grouped.map(([catId, rows], gi) => {
        const cat = categoryById.get(catId as Symptom["categoryId"]);
        return (
          <section key={catId} className="aw-rise" style={{ "--i": gi } as CSSProperties}>
            <h3
              style={{
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                margin: "0 0 11px",
                color: cat?.accent,
                display: "flex",
                gap: 8,
                alignItems: "center",
              }}
            >
              <CategoryIcon id={catId as Symptom["categoryId"]} size={17} />
              {cat?.name}
            </h3>
            <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(288px, 1fr))" }}>
              {rows.map((s, li) => (
                <button
                  key={s.id}
                  onClick={() => onPick(s)}
                  className="panel pick-card aw-rise"
                  style={{
                    "--i": gi * 3 + li,
                    "--tone": cat?.accent,
                    textAlign: "left",
                    padding: 15,
                    cursor: "pointer",
                    color: "var(--text)",
                    font: "inherit",
                    display: "grid",
                    gap: 8,
                  } as CSSProperties}
                >
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ color: cat?.accent, display: "inline-flex" }}>
                      <CategoryIcon id={catId as Symptom["categoryId"]} size={19} />
                    </span>
                    <strong style={{ fontSize: 15.5, lineHeight: 1.35, fontWeight: 660 }}>{s.title}</strong>
                  </div>
                  <p className="muted" style={{ fontSize: 14, lineHeight: 1.6, margin: 0 }}>
                    {rich(s.blurb)}
                  </p>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {s.common && <Chip color={cat?.accent}>{copy.diagnose.chipCommon}</Chip>}
                    {s.urgent && <Chip color="var(--danger)">{copy.diagnose.chipUrgent}</Chip>}
                    <span className="muted" style={{ fontSize: 12, fontFamily: "var(--font-mono)" }}>
                      {s.questions.length} {copy.diagnose.checksWord} · {s.causes.length}{" "}
                      {copy.diagnose.suspectsWord}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SymptomPicker({ onPick }: { onPick: (s: Symptom) => void }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();

  const matches = q
    ? symptoms.filter((s) =>
        [s.title, s.blurb, s.guideTitle, ...s.causes.map((c) => c.name)]
          .join(" ")
          .toLowerCase()
          .includes(q),
      )
    : symptoms;

  /*
   * Read the sentence, don't filter it. Roughly 3ms across the whole corpus, so it runs on
   * every keystroke rather than behind a submit nobody is going to press: the reading has
   * to arrive while the rider is still typing, or they conclude the box ignores them.
   */
  const sentence = asSentence(query);
  const read = useMemo(() => (sentence ? readSentence(sentence, site.brands) : null), [sentence]);

  /*
   * A sentence defeats the literal filter - no guide is titled "my talaria makes a strange
   * noise" - so the reading's other paths stand in as the result list, minus the one the
   * card is already showing. Without that, the picker answers a good sentence with the
   * "nothing written for that" note one screen below a card that just named two guides, and
   * switching paths means deleting what they typed.
   */
  const listed = matches.length ? matches : (read?.paths.slice(1).map((p) => p.symptom) ?? []);
  const fromReading = !matches.length && listed.length > 0 && !!read?.best;

  /*
   * The one place a model is allowed to speak: the bench's own words found nothing to say.
   * It answers in slugs and every line rendered from them comes out of `src/data`, so a bad
   * shortlist can only point at a guide that exists - it cannot write advice to fill a gap.
   */
  const [model, setModel] = useState<Symptom[] | null>(null);
  const [asking, setAsking] = useState(false);
  /* A sentence already asked is not asked twice, so editing a word and typing it back costs
     nothing. Lives with the picker only - the rider's words are kept nowhere durable. */
  const asked = useRef(new Set<string>());

  useEffect(() => {
    setModel(null);
    setAsking(false);
    if (!sentence || !read || read.paths.length > 0 || asked.current.has(sentence)) return;
    let live = true;
    let hint = 0;
    const timer = window.setTimeout(() => {
      if (!live) return;
      /* Marked when the request starts, not when it is armed: StrictMode tears this effect
         down and runs it again immediately, and a sentence claimed at arming time would
         never be asked at all. */
      asked.current.add(sentence);
      /* The line waits a beat behind the request. Where no challenge is configured the call
         answers at once, and a sentence that appears and vanishes reads as a fault rather
         than as an answer on its way. */
      hint = window.setTimeout(() => {
        if (live) setAsking(true);
      }, GUESS_HINT_MS);
      /* `aiGuess` resolves to null rather than rejecting on every failure, including its own
         timeout, so the only handling that matters is the one that leaves the page alone. */
      void aiGuess(sentence).then((picked) => {
        window.clearTimeout(hint);
        if (!live) return;
        setAsking(false);
        if (!picked) return;
        const guides = picked
          .map((m) => symptomBySlug.get(m.slug))
          .filter((s): s is Symptom => !!s);
        if (guides.length) setModel(guides);
      });
    }, GUESS_SETTLE_MS);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.clearTimeout(hint);
    };
  }, [sentence, read]);

  /* A literal substring hit and a model's shortlist can name the same guide, and the block has
     nothing to offer when that is all it contains. Filtered on render rather than in the effect,
     where depending on `listed` would re-arm the settle timer on every keystroke. */
  const extra = model ? model.filter((s) => !listed.includes(s)) : null;

  return (
    <div>
      <div style={{ maxWidth: 460, marginBottom: 22 }}>
        <input
          className="field"
          placeholder={copy.diagnose.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        <p className="muted" style={{ fontSize: 13.4, marginTop: 8, lineHeight: 1.6 }}>
          {copy.diagnose.noMatchBefore} {site.contactEmail} {copy.diagnose.noMatchAfter}
        </p>
      </div>

      {sentence && read?.best && (
        <div style={{ marginBottom: 26 }}>
          <QuickGuess sentence={sentence} read={read} onPick={onPick} />
        </div>
      )}

      {!listed.length && !read?.best && !extra?.length && (
        <p className="muted" style={{ fontSize: 14 }}>
          {copy.diagnose.noResults}
        </p>
      )}

      {fromReading && (
        <p className="muted" style={{ fontSize: 13.6, lineHeight: 1.6, margin: "0 0 14px" }}>
          {copy.diagnose.guess.alternatesHeading}
        </p>
      )}

      <PickGroups list={listed} onPick={onPick} />

      {/* A line, not a veil: the reading above it stayed reachable and correct while this ran. */}
      {asking && (
        <p className="muted" role="status" style={{ fontSize: 13.4, lineHeight: 1.6, margin: "20px 0 0" }}>
          {copy.diagnose.guess.modelWaiting}
        </p>
      )}

      {extra && extra.length > 0 && (
        <div style={{ marginTop: 24 }}>
          <GuessKicker text={copy.diagnose.guess.modelLabel} tone="var(--muted)" />
          <p className="muted" style={{ fontSize: 13.6, lineHeight: 1.6, margin: "9px 0 14px", maxWidth: "66ch" }}>
            {copy.diagnose.guess.modelNote}
          </p>
          <PickGroups list={extra} onPick={onPick} />
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------- question */

function QuestionCard({
  symptom,
  question,
  index,
  total,
  onAnswer,
  onSkip,
}: {
  symptom: Symptom;
  question: Question;
  index: number;
  total: number;
  onAnswer: (answerId: string) => void;
  onSkip: () => void;
}) {
  const [open, setOpen] = useState(false);
  const accent = categoryById.get(symptom.categoryId)?.accent ?? "var(--volt)";

  return (
    <div className="panel vw-rise" style={{ padding: 20 }} key={`${question.id}-${index}`}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
        <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
          check {index + 1} / {total}
        </span>
        <KindBadge kind={question.kind} />
      </div>

      <h2 className="t-h2">{question.prompt}</h2>

      <div
        style={{
          display: "grid",
          gap: 12,
          gridTemplateColumns: question.image && question.animation ? "repeat(auto-fit, minmax(250px, 1fr))" : "minmax(0, 1fr)",
          marginTop: 14,
        }}
      >
        {question.animation && <Scene animation={question.animation} label={question.prompt} compact />}
        {question.image && <Photo image={question.image} />}
      </div>

      <div style={{ marginTop: 16 }}>
        <span style={{ color: accent, fontWeight: 650, fontSize: 11.5, letterSpacing: "0.07em", textTransform: "uppercase", display: "block", marginBottom: 6 }}>
          {copy.diagnose.whyTitle}
        </span>
        <Clamp text={question.why} lines={2} label={copy.diagnose.moreLabel} style={{ fontSize: 15.2, lineHeight: 1.72, color: "var(--text-2)" }} />
      </div>

      <div style={{ display: "grid", gap: 16 }}>
        {question.safety && (
          <div
            style={{
              border: "1px solid color-mix(in oklab, var(--danger) 40%, transparent)",
              background: "color-mix(in oklab, var(--danger) 9%, transparent)",
              borderRadius: 12,
              padding: "12px 14px",
              fontSize: 14.2,
              lineHeight: 1.62,
              color: "var(--danger-soft)",
            }}
          >
            <b style={{ color: "var(--danger)" }}>{copy.diagnose.carefulLead} </b>
            {rich(question.safety)}
          </div>
        )}

        {question.steps && (
          <div>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="muted"
              style={{
                background: "none",
                border: 0,
                padding: 0,
                cursor: "pointer",
                font: "inherit",
                fontSize: 12.5,
                fontWeight: 650,
                letterSpacing: "0.05em",
                textTransform: "uppercase",
                display: "flex",
                alignItems: "center",
                gap: 7,
              }}
            >
              <span style={{ color: accent }}>{open ? "▾" : "▸"}</span>
              {copy.diagnose.howToBefore} ({question.steps.length} {copy.diagnose.howToSteps})
            </button>
            {open && (
              <ol
                className="vw-rise mk"
                style={{ margin: "12px 0 0", paddingLeft: 22, fontSize: 15, lineHeight: 1.72, color: "var(--text-2)" }}
              >
                {question.steps.map((step, i) => (
                  <li key={i} style={{ marginBottom: 9 }}>
                    {rich(step, { lead: true })}
                  </li>
                ))}
                {question.tools && (
                  <li style={{ listStyle: "none", marginLeft: -20, marginTop: 10 }}>
                    <Chip>{copy.diagnose.toolsLead} {question.tools.join(" · ")}</Chip>
                  </li>
                )}
              </ol>
            )}
          </div>
        )}
      </div>

      <div style={{ display: "grid", gap: 8, marginTop: 18 }}>
        {question.answers.map((a) => (
          <button
            key={a.id}
            onClick={() => onAnswer(a.id)}
            className="panel-flat"
            style={{
              textAlign: "left",
              padding: "13px 15px",
              cursor: "pointer",
              color: "var(--text)",
              font: "inherit",
              fontSize: 15,
              lineHeight: 1.5,
              transition: "border-color .15s, background .15s, transform .1s",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = `color-mix(in oklab, ${accent} 55%, transparent)`;
              e.currentTarget.style.background = "var(--panel-2)";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = "var(--line)";
              e.currentTarget.style.background = "var(--panel)";
            }}
          >
            {a.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={onSkip}
        className="muted"
        style={{ background: "none", border: 0, cursor: "pointer", font: "inherit", fontSize: 12.5, padding: "10px 0 0" }}
      >
        {copy.diagnose.skipCta}
      </button>
    </div>
  );
}

/* ------------------------------------------------------------------ safety */

/** Warnings attached to observations the rider has already made. They persist down the page. */
function SafetyNotes({ symptom, answers }: { symptom: Symptom; answers: Record<string, string> }) {
  const notes = trail(symptom, { symptomId: symptom.id, answers, queue: [], servicePrompt: false })
    .flatMap(({ question, answer }) => (answer.safety ? [{ id: question.id, text: answer.safety! }] : []));

  if (!notes.length) return null;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {notes.map((n) => (
        <div
          key={n.id}
          className="vw-rise"
          style={{
            border: "1px solid color-mix(in oklab, var(--warn) 40%, transparent)",
            background: "color-mix(in oklab, var(--warn) 9%, transparent)",
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 14.2,
            lineHeight: 1.62,
            color: "var(--warn-soft)",
          }}
        >
          <b style={{ color: "var(--warn)" }}>{copy.diagnose.beforeLead} </b>
          {rich(n.text)}
        </div>
      ))}
    </div>
  );
}

/**
 * Plain-language glosses for observations the rider has already made.
 *
 * This is the teaching moment: `meaning` explains *why* the answer they just
 * picked points where it does, while the reasoning is still fresh. It sits above
 * the next check rather than being buried in the final results.
 */
function AnswerNotes({ symptom, answers }: { symptom: Symptom; answers: Record<string, string> }) {
  const notes = trail(symptom, { symptomId: symptom.id, answers, queue: [], servicePrompt: false })
    .flatMap(({ question, answer }) =>
      answer.meaning ? [{ id: question.id, text: answer.meaning! }] : [],
    );

  if (!notes.length) return null;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      {notes.map((n) => (
        <div
          key={n.id}
          className="vw-rise"
          style={{
            border: "1px solid color-mix(in oklab, var(--volt) 26%, transparent)",
            background: "color-mix(in oklab, var(--volt) 7%, transparent)",
            borderRadius: 12,
            padding: "12px 14px",
            fontSize: 14.2,
            lineHeight: 1.62,
            color: "var(--volt-soft)",
          }}
        >
          <b style={{ color: "var(--volt)" }}>{copy.diagnose.tellsLead} </b>
          {rich(n.text)}
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ results */

function CauseDetail({ cause, confidence }: { cause: Cause; confidence: number }) {
  const accent = severityOf(cause);
  const locked = !!cause.premium;

  return (
    <article className="panel" style={{ padding: 20, borderColor: `color-mix(in oklab, ${accent} 28%, var(--line))` }}>
      <header style={{ display: "grid", gap: 10, marginBottom: 16 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <SeverityChip severity={cause.severity} />
          <DiyChip level={cause.diyLevel} />
          <Chip>{cause.timeEst}</Chip>
          <Chip color={accent}>{rangeText(cause.costEstUsd)} {copy.diagnose.inParts}</Chip>
        </div>
        <h3 style={{ margin: 0, fontSize: 21, fontWeight: 730, lineHeight: 1.28, letterSpacing: "-0.015em" }}>
          {cause.name}
        </h3>
        <p style={{ margin: 0, fontSize: 16, lineHeight: 1.62, color: "var(--text-2)", fontWeight: 550 }}>
          {rich(cause.summary)}
        </p>
        <ConfidenceBar value={confidence} accent={accent} />
      </header>

      {cause.animation && (
        <div
          style={{
            display: "grid",
            gap: 12,
            gridTemplateColumns: cause.image ? "repeat(auto-fit, minmax(250px, 1fr))" : "minmax(0, 1fr)",
          }}
        >
          <Scene
            animation={cause.animation}
            fault={sceneFault(cause.id)}
            label={cause.name}
          />
          {cause.image && <Photo image={cause.image} />}
        </div>
      )}

      <section className="prose-volt" style={{ marginTop: 18 }}>
        <h3 style={{ color: "var(--volt)" }}>{copy.diagnose.happeningTitle}</h3>
        <Clamp text={cause.explanation} lines={4} label={copy.labels.readMore} />
      </section>

      {cause.fix && (
        <section style={{ marginTop: 18 }}>
          <h4 style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", margin: "0 0 11px", color: "var(--muted)" }}>
            {copy.diagnose.fixTitle}
          </h4>
          <div style={{ display: "grid", gap: 10 }}>
            {cause.fix.steps.map((s, i) => (
              <div key={i} className="panel-flat" style={{ padding: "13px 15px" }}>
                <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
                  <span style={{ fontFamily: "var(--font-mono)", fontSize: 12.5, fontWeight: 600, color: "var(--volt)" }}>
                    {i + 1}
                  </span>
                  <strong style={{ fontSize: 15.5, fontWeight: 680, lineHeight: 1.4 }}>{rich(s.title)}</strong>
                </div>
                <Clamp text={s.body} lines={3} label={copy.diagnose.fullStepLabel} style={{ fontSize: 14.8, lineHeight: 1.7, margin: "7px 0 0", color: "var(--text-2)" }} />
                {s.image && (
                  <div style={{ marginTop: 10 }}>
                    <Photo image={s.image} compact />
                  </div>
                )}
                {s.torque && (
                  <p style={{ fontSize: 13, margin: "9px 0 0", fontFamily: "var(--font-mono)", color: "var(--warn)" }}>
                    {copy.diagnose.torqueLead} {s.torque}
                  </p>
                )}
                {s.caution && (
                  <p style={{ fontSize: 14.4, margin: "9px 0 0", color: "var(--danger-soft)", lineHeight: 1.65 }}>
                    <b style={{ color: "var(--danger)" }}>{copy.diagnose.dontLead} </b>
                    {rich(s.caution)}
                  </p>
                )}
              </div>
            ))}
          </div>

          {cause.fix.parts.length > 0 && (
            <>
              <h4 style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", margin: "20px 0 8px", color: "var(--muted)" }}>
                {copy.diagnose.partsTitle}
              </h4>
              <Disclosure />
              <PartsList parts={cause.fix.parts} />
            </>
          )}
        </section>
      )}

      {cause.escalate && (
        <div
          style={{
            marginTop: 18,
            padding: "13px 15px",
            borderRadius: 12,
            border: "1px solid color-mix(in oklab, var(--warn) 35%, transparent)",
            background: "color-mix(in oklab, var(--warn) 8%, transparent)",
            fontSize: 14.5,
            lineHeight: 1.65,
            color: "var(--warn-soft)",
          }}
        >
          <b>{copy.diagnose.escalateLead} </b>
          {rich(cause.escalate)}
        </div>
      )}

      {locked && (
        <div style={{ marginTop: 16 }}>
          <PremiumGate
            title={`${cause.name} - ${copy.gate.titleAfter}`}
            blurb={`${copy.diagnose.gateBlurbBefore} ${
              cause.fix?.steps.length ?? 0
            }${copy.diagnose.gateBlurbAfter}`}
          />
        </div>
      )}

      {cause.relatedSymptoms?.length ? (
        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", marginTop: 14 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>
            {copy.diagnose.relatedLead}
          </span>
          {cause.relatedSymptoms
            .map((id) => symptomById.get(id))
            .filter((x): x is Symptom => !!x)
            .map((x) => (
              <Link
                key={x.id}
                to={`/guide/${x.slug}`}
                style={{ fontSize: 13.4, color: "var(--volt)", textDecoration: "none" }}
              >
                {x.title}
              </Link>
            ))}
        </div>
      ) : null}
    </article>
  );
}

function ResultPanel({
  symptom,
  table,
  answers,
  onRestart,
}: {
  symptom: Symptom;
  table: Ranked[];
  answers: Record<string, string>;
  onRestart: () => void;
}) {
  const [expanded, setExpanded] = useState<string | null>(table[0]?.cause.id ?? null);
  const steps = trail(symptom, { symptomId: symptom.id, answers, queue: [], servicePrompt: false });
  const top = table[0];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <div className="panel vw-rise" style={{ padding: 20 }}>
        <span className="muted" style={{ fontFamily: "var(--font-mono)", fontSize: 12 }}>
          {copy.diagnose.rankedBefore} {steps.length}{" "}
          {steps.length === 1 ? copy.diagnose.rankedOne : copy.diagnose.rankedMany}
        </span>
        <h2 className="t-h1" style={{ margin: "8px 0 6px" }}>
          {copy.diagnose.mostLikelyBefore} {top?.cause.name}
        </h2>
        <p className="muted" style={{ fontSize: 14.5, margin: "0 0 18px", lineHeight: 1.65, maxWidth: "62ch" }}>
          {copy.diagnose.bestGuess}
        </p>

        <div style={{ display: "grid", gap: 8 }}>
          {table.map((r) => (
            <button
              key={r.cause.id}
              onClick={() => setExpanded(expanded === r.cause.id ? null : r.cause.id)}
              style={{
                background: expanded === r.cause.id ? "var(--panel-2)" : "transparent",
                border: "1px solid var(--line)",
                borderRadius: 12,
                padding: "12px 14px",
                cursor: "pointer",
                textAlign: "left",
                color: "var(--text)",
                font: "inherit",
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 15.5, fontWeight: 630, lineHeight: 1.4 }}>{r.cause.name}</span>
                <SeverityChip severity={r.cause.severity} />
              </div>
              <ConfidenceBar value={r.confidence} accent={severityOf(r.cause)} />
            </button>
          ))}
        </div>
      </div>

      {expanded && (
        <CauseDetail
          cause={table.find((t) => t.cause.id === expanded)!.cause}
          confidence={table.find((t) => t.cause.id === expanded)!.confidence}
        />
      )}

      <div className="panel" style={{ padding: 18 }}>
        <h4 style={{ margin: "0 0 10px", fontSize: 12, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: "var(--muted)" }}>
          {copy.diagnose.trailTitle}
        </h4>
        <ul className="mk" style={{ margin: 0, paddingLeft: 20, fontSize: 14.5, lineHeight: 1.75, color: "var(--text-2)" }}>
          {steps.map(({ question, answer }) => (
            <li key={question.id} style={{ marginBottom: 6 }}>
              {question.prompt}
              <span className="muted"> - {answer.label}</span>
            </li>
          ))}
        </ul>
        <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={() => window.print()} type="button">
            {copy.diagnose.printCta}
          </button>
          <button className="btn btn-ghost" onClick={onRestart} type="button">
            {copy.diagnose.restartCta}
          </button>
        </div>
      </div>

      <LeadForm
        symptomId={symptom.id}
        suspectId={top?.cause.id}
        context={`Symptom: ${symptom.title}\nLeading suspect: ${top?.cause.name}`}
      />
    </div>
  );
}

/* -------------------------------------------------------------------- shell */

function SuspectRail({ symptom, table }: { symptom: Symptom; table: Ranked[] }) {
  const accent = categoryById.get(symptom.categoryId)?.accent ?? "var(--volt)";
  return (
    <aside className="panel" style={{ padding: 16, position: "sticky", top: 84 }}>
      <h4 style={{ margin: "0 0 4px", fontSize: 11.5, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase", color: accent }}>
        {copy.diagnose.suspectsTitle}
      </h4>
      <p className="muted" style={{ fontSize: 13.8, margin: "0 0 14px", lineHeight: 1.65 }}>
        {copy.diagnose.suspectsNote}
      </p>
      <div style={{ display: "grid", gap: 11 }}>
        {table.map((r) => (
          <div key={r.cause.id}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 5 }}>
              <span style={{ fontSize: 14.4, fontWeight: 600, lineHeight: 1.4 }}>{r.cause.name}</span>
              {r.evidence !== 0 && (
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: r.evidence > 0 ? "var(--volt)" : "var(--danger)",
                    whiteSpace: "nowrap",
                  }}
                >
                  {r.evidence > 0 ? "+" : ""}
                  {r.evidence}
                </span>
              )}
            </div>
            <ConfidenceBar value={r.confidence} accent={severityOf(r.cause)} />
          </div>
        ))}
      </div>
    </aside>
  );
}

export function DiagnoseFlow() {
  const [params, setParams] = useSearchParams();
  const symptomId = params.get("s");
  const symptom = symptoms.find((s) => s.id === symptomId) ?? null;

  const encoded = params.get("a") ?? "";
  const restored: Record<string, string> = useMemo(() => {
    const out: Record<string, string> = {};
    if (!symptom) return out;
    for (const pair of encoded.split(",")) {
      const [k, v] = pair.split(":");
      if (!k || !v) continue;
      // These come from a hand-editable, shareable URL, and content ids change
      // as the library is edited. An unrecognized pair would inflate the check
      // counter and feed the ranking a phantom answer, so it's dropped.
      const question = symptom.questions.find((q) => q.id === k);
      if (!question?.answers.some((a) => a.id === v)) continue;
      out[k] = v;
    }
    return out;
  }, [encoded, symptom]);

  const [state, setState] = useState<EngineState | null>(() =>
    symptom ? replay(symptom, restored) : null,
  );

  useEffect(() => {
    if (!symptom) {
      setState(null);
      return;
    }
    // Re-seed only when the symptom itself changes. Running on every URL update
    // would rebuild the queue and re-ask questions the rider already answered.
    setState(replay(symptom, restored));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symptom?.id]);

  function persist(next: EngineState) {
    if (!symptom) return;
    const p = new URLSearchParams();
    p.set("s", symptom.id);
    const pairs = Object.entries(next.answers).map(([k, v]) => `${k}:${v}`);
    if (pairs.length) p.set("a", pairs.join(","));
    setParams(p, { replace: true });
  }

  function restore(prev: EngineState | null, target: Symptom, answers: Record<string, string>) {
    const next = replay(target, answers);
    const p = new URLSearchParams();
    p.set("s", target.id);
    // Answers ride in the URL so a result is reloadable and shareable. Switching
    // symptom mid-flow replaces history; a fresh pick pushes so "back" returns
    // to the picker.
    const pairs = Object.entries(answers).map(([k, v]) => `${k}:${v}`);
    if (pairs.length) p.set("a", pairs.join(","));
    setParams(p, prev ? { replace: true } : undefined);
    setState(next);
  }

  function pick(s: Symptom) {
    restore(null, s, {});
  }

  /** Starting over has to clear the answers from the address too, or a reload replays them. */
  function restart() {
    if (!symptom) return;
    const fresh = initState(symptom);
    persist(fresh);
    setState(fresh);
  }

  /*
   * Reaching the ranking is the payoff of the whole wizard, so it lands with a sound
   * instead of only a layout change. `announced` keeps it to the moment of arrival: a
   * result page opened straight from a shared link is already finished at mount, and a
   * page that makes a noise before anyone has touched it is the thing people mute.
   */
  const announced = useRef(true);
  useEffect(() => {
    if (!state) return;
    const done = state.queue.length === 0;
    if (!done) {
      announced.current = false;
      return;
    }
    if (announced.current) return;
    announced.current = true;
    if (state.safetyStop) fx("warn");
    else {
      fx("good");
      spark();
    }
  }, [state]);

  if (!symptom || !state) {
    return <SymptomPicker onPick={pick} />;
  }

  const table = rank(symptom, state.answers);
  const question = nextQuestion(symptom, state);
  const accent = categoryById.get(symptom.categoryId)?.accent ?? "var(--volt)";
  const askedCount = Object.keys(state.answers).length;

  const back = (
    <button
      onClick={() => {
        setParams(new URLSearchParams());
        setState(null);
      }}
      className="muted"
      type="button"
      style={{
        background: "none",
        border: 0,
        cursor: "pointer",
        font: "inherit",
        fontSize: 13,
        padding: 0,
        marginBottom: 14,
        display: "inline-flex",
        gap: 7,
        alignItems: "center",
      }}
    >
      {copy.diagnose.backCta}
    </button>
  );

  const header = (
    <div style={{ marginBottom: 18 }}>
      {back}
      <h1 className="t-h1">{symptom.title}</h1>
      <p className="muted" style={{ fontSize: 15.5, margin: "10px 0 0", lineHeight: 1.68, maxWidth: 640 }}>
        {rich(symptom.blurb)}
      </p>
    </div>
  );

  if (state.safetyStop) {
    return (
      <div>
        {header}
        <div
          className="panel vw-rise"
          style={{
            padding: 22,
            borderColor: "color-mix(in oklab, var(--danger) 45%, transparent)",
            background: "linear-gradient(180deg, color-mix(in oklab, var(--danger) 11%, var(--panel)), var(--panel))",
          }}
        >
          <span className="chip" style={{ color: "var(--danger)", borderColor: "var(--danger)" }}>
            {copy.diagnose.stopChip}
          </span>
          <h2 className="t-h2" style={{ margin: "13px 0 10px" }}>
            {copy.diagnose.stopTitle}
          </h2>
          <p style={{ fontSize: 16.5, lineHeight: 1.72, margin: 0, color: "var(--danger-soft)", maxWidth: "64ch" }}>
            {rich(state.safetyStop.message)}
          </p>
        </div>
        <div style={{ marginTop: 18 }}>
          <LeadForm
            symptomId={symptom.id}
            suspectId={table[0]?.cause.id}
            compact
            context={`Symptom: ${symptom.title}\nFlagged as a safety stop.`}
          />
        </div>
        <div style={{ marginTop: 14 }}>
          <button className="btn btn-ghost" onClick={restart} type="button">
            {copy.diagnose.stopCta}
          </button>
        </div>
      </div>
    );
  }

  if (!question) {
    return (
      <div style={{ display: "grid", gap: 22, gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div>
          {header}
          <SafetyNotes symptom={symptom} answers={state.answers} />
          <div style={{ marginTop: 16 }}>
            <ResultPanel symptom={symptom} table={table} answers={state.answers} onRestart={restart} />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      {header}
      <div className="wizard-grid" style={{ gap: 20 }}>
        <div style={{ display: "grid", gap: 16, minWidth: 0 }}>
          <div style={{ height: 3, background: "var(--panel-2)", borderRadius: 99, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${Math.min(100, (askedCount / (symptom.flow?.length ?? symptom.questions.length)) * 100)}%`,
                background: accent,
                transition: "width .4s cubic-bezier(.22,1,.36,1)",
              }}
            />
          </div>
          <SafetyNotes symptom={symptom} answers={state.answers} />
          <AnswerNotes symptom={symptom} answers={state.answers} />
          <QuestionCard
            symptom={symptom}
            question={question}
            index={askedCount}
            total={symptom.flow?.length ?? symptom.questions.length}
            onAnswer={(answerId) => {
              const next = choose(symptom, state, question.id, answerId);
              setState(next);
              persist(next);
            }}
            onSkip={() => {
              const next = { ...state, queue: state.queue.filter((id) => id !== question.id) };
              setState({ ...next, queue: next.queue });
              persist(next);
            }}
          />
          <details className="panel-flat" style={{ padding: "12px 14px" }}>
            <summary style={{ cursor: "pointer", fontSize: 13.8, fontWeight: 620 }}>
              {copy.diagnose.orderTitle}
            </summary>
            <Prose text={copy.diagnose.orderBody} className="muted" style={{ fontSize: 14.2, lineHeight: 1.7, margin: "10px 0 0" }} />
          </details>
        </div>

        <div style={{ minWidth: 0 }}>
          <SuspectRail symptom={symptom} table={table} />
          {state.servicePrompt && (
            <div style={{ marginTop: 16 }}>
              <LeadForm
                symptomId={symptom.id}
                suspectId={table[0]?.cause.id}
                compact
                context={`Symptom: ${symptom.title}`}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
