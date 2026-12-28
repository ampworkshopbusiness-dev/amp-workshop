import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { categoryById, site, symptomById, symptomBySlug, symptoms } from "../data";
import { copy } from "../data/copy";
import type { Cause, Question, Symptom } from "../data/types";
import { choose, initState, nextQuestion, replay, rank, trail } from "../engine/diagnose";
import type { EngineState, Ranked } from "../engine/diagnose";
import { fx, spark } from "../lib/fx";
import { shopAsk } from "../engine/intent";
import { ShopAnswer } from "./diagnose/ShopAnswer";
import { completions, readSentence, urgentIn } from "../engine/nlMatch";
import { aiGuess } from "../lib/aiGuess";
import { FaultScene } from "./FaultScene";
import { CategoryIcon } from "./ui/CategoryIcon";
import { ConfidenceBar, Chip, DiyChip, KindBadge, SeverityChip, severityOf } from "./ui/Badge";
import { rich } from "./ui/Rich";
import { Prose } from "./ui/Prose";
import { Clamp } from "./ui/Clamp";
import { Photo } from "./ui/Photo";
import { Disclosure, PartsList, rangeText } from "./money/Parts";
import { LeadForm } from "./money/LeadForm";
import { PremiumGate } from "./money/PremiumGate";
import { GuessKicker, QuickGuess, UrgentBanner } from "./diagnose/QuickGuess";
import { ServicePitch } from "./diagnose/ServicePitch";
import { morphSource } from "./fx/RouteStage";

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
 * The symptom library under the five faults and the model's shortlist are two different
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
    <div className="dx-pick-list">
      {grouped.map(([catId, rows], gi) => {
        const cat = categoryById.get(catId as Symptom["categoryId"]);
        return (
          <section key={catId} className="aw-rise" style={{ "--i": gi } as CSSProperties}>
            <h3 className="dx-pick-head" style={{ "--tone": cat?.accent } as CSSProperties}>
              <CategoryIcon id={catId as Symptom["categoryId"]} size={17} />
              {cat?.name}
            </h3>
            <div className="dx-pick-grid">
              {rows.map((s, li) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => onPick(s)}
                  className="panel pick-card dx-pick-card aw-rise"
                  style={{ "--i": gi * 3 + li, "--tone": cat?.accent } as CSSProperties}
                >
                  <div className="dx-pick-title-row">
                    <span className="dx-pick-icon">
                      <CategoryIcon id={catId as Symptom["categoryId"]} size={19} />
                    </span>
                    <strong className="dx-pick-title">{s.title}</strong>
                  </div>
                  <p className="muted dx-pick-blurb">{rich(s.blurb)}</p>
                  <div className="dx-pick-meta">
                    {s.common && <Chip color={cat?.accent}>{copy.diagnose.chipCommon}</Chip>}
                    {s.urgent && <Chip color="var(--danger)">{copy.diagnose.chipUrgent}</Chip>}
                    {/* The counts are data, so they get the instrument face. */}
                    <span className="muted dx-pick-count">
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

function SymptomPicker({ onPick }: { onPick: (s: Symptom, answers?: Record<string, string>) => void }) {
  const [sent] = useSearchParams();
  const [query, setQuery] = useState(() => (sent.get("q") ?? "").slice(0, 300));
  const q = query.trim();

  /*
   * Read the words, don't filter a list. Roughly 3ms across the whole corpus, so it runs on
   * every keystroke rather than behind a submit nobody is going to press: the reading has
   * to arrive while the rider is still typing, or they conclude the box ignores them.
   *
   * Every query goes through the same reading, single words included. The old literal
   * filter lived underneath the guess card and dumped the whole guide grid on the page
   * before anything was typed; now the answer is five faults, whatever the length of the
   * query, with the matching guides listed under them.
   */
  /* A question for the shop is answered first. What is left of it, if anything, is the fault. */
  const ask = useMemo(() => (q ? shopAsk(q) : null), [q]);
  const fault = ask ? ask.rest : q;
  const read = useMemo(() => (q ? readSentence(fault, site.brands) : null), [q, fault]);
  const sentence = ask ? null : asSentence(query);
  const more = useMemo(() => completions(q), [q]);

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

  /* The model's shortlist can name a guide the reading already showed, and the block has
     nothing to offer when that is all it contains. Filtered on render rather than in the
     effect, where depending on the reading would re-arm the settle timer on every keystroke. */
  const extra = model ? model.filter((s) => !read?.paths.some((p) => p.symptom.id === s.id)) : null;

  return (
    <div>
      <div className="dx-pick">
        {/*
          The caret-grabbing `autoFocus` belongs to the approved logic pass (see the note in the
          branch handoff), so it stays. The name does not: an unlabelled field fails 4.1.2 on its
          own, and a placeholder is not a label — it disappears on input and is read late, if at all.
        */}
        <input
          className="field dx-search"
          name="symptom-search"
          aria-label={copy.diagnose.searchLabel}
          placeholder={copy.diagnose.searchPlaceholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />
        {more.length > 0 ? (
          <div className="dx-typing" role="group" aria-label={copy.diagnose.typingLead}>
            <span>{copy.diagnose.typingLead}</span>
            {more.map((m) => (
              <button key={m} type="button" onClick={() => setQuery(m)}>
                {m}
              </button>
            ))}
          </div>
        ) : null}
        <p className="dx-search-hint dx-possible-note">{copy.diagnose.possibleNote}</p>
        <p className="muted dx-search-hint">
          {copy.diagnose.noMatchBefore}{" "}
          <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> {copy.diagnose.noMatchAfter}
        </p>
      </div>

      {!q && (
        <div className="dx-start">
          <p className="dx-start-lead">{copy.diagnose.startLead}</p>
          <div className="dx-examples">
            <h2 className="fl-label">{copy.diagnose.examplesLead}</h2>
            <div className="dx-example-row">
              {copy.diagnose.examples.map((ex) => (
                <button key={ex} type="button" className="dx-example" onClick={() => setQuery(ex)}>
                  “{ex}”
                </button>
              ))}
            </div>
          </div>
          <p className="muted dx-browse">
            {copy.diagnose.browseLead} <Link to="/library">{copy.diagnose.browseCta}</Link>
          </p>
        </div>
      )}

      {ask && (
        <div className="dx-guess">
          <ShopAnswer topic={ask.topic} />
        </div>
      )}

      {q && read?.best && (
        <div className="dx-guess">
          <QuickGuess sentence={q} read={read} onPick={onPick} onQuery={setQuery} />
        </div>
      )}

      {q && read && read.paths.length > 0 && (
        <section className="dx-lib" aria-label={copy.diagnose.libTitle}>
          <div className="dx-lib-head">
            <h2 className="t-h2">{copy.diagnose.libTitle}</h2>
            <p className="muted dx-line">{copy.diagnose.libNote}</p>
          </div>
          <PickGroups list={read.paths.map((p) => p.symptom)} onPick={(s) => onPick(s)} />
          <p className="muted dx-browse dx-lib-browse">
            <Link to="/library">{copy.diagnose.browseCta}</Link>
          </p>
        </section>
      )}

      {q && read?.urgent && !read.best && (
        <div className="dx-guess">
          <UrgentBanner danger={read.danger} />
          <ServicePitch danger={read.danger} />
        </div>
      )}

      {q && !ask && q.length > 3 && !read?.best && !read?.urgent && !asking && !extra?.length && (
        <>
          <p className="muted dx-empty">{copy.diagnose.noResults}</p>
          <ServicePitch />
        </>
      )}

      {/* A line, not a veil: the reading above it stayed reachable and correct while this ran. */}
      {asking && (
        <p className="muted dx-line dx-line--waiting" role="status">
          {copy.diagnose.guess.modelWaiting}
        </p>
      )}

      {extra && extra.length > 0 && (
        <div className="dx-extra">
          <GuessKicker text={copy.diagnose.guess.modelLabel} tone="var(--muted)" />
          <p className="muted dx-line">{copy.diagnose.guess.modelNote}</p>
          <PickGroups list={extra} onPick={(s) => onPick(s)} />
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
  /* The next check starts at the top of the screen, not wherever the last button was. */
  const card = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (index > 0) card.current?.scrollIntoView({ block: "start", behavior: "instant" as ScrollBehavior });
  }, [index, question.id]);

  return (
    <div ref={card} className="panel vw-rise dx-qcard" key={`${question.id}-${index}`}>
      <div className="dx-qhead">
        <span className="dx-count">
          check <b>{index + 1}</b> / {total}
        </span>
        <KindBadge kind={question.kind} />
      </div>

      <h2 className="t-h2 dx-qtitle">{question.prompt}</h2>

      <div className={`dx-qmedia${question.image && question.animation ? " dx-qmedia--pair" : ""}`}>
        {question.animation && <FaultScene animation={question.animation} label={question.prompt} />}
        {question.image && <Photo image={question.image} />}
      </div>

      <div className="dx-why">
        <span className="fl-label dx-why-label" style={{ "--tone": accent } as CSSProperties}>
          {copy.diagnose.whyTitle}
        </span>
        <Clamp text={question.why} lines={2} label={copy.diagnose.moreLabel} className="dx-why-body" />
      </div>

      <div className="dx-qbody">
        {question.safety && (
          <p className="fl-note fl-note--danger">
            <b className="fl-note-lead">{copy.diagnose.carefulLead} </b>
            {rich(question.safety)}
          </p>
        )}

        {question.steps && (
          <div>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="dx-step-toggle"
              aria-expanded={open}
              style={{ "--tone": accent } as CSSProperties}
            >
              <span className="dx-step-mark" aria-hidden>
                {open ? "▾" : "▸"}
              </span>
              {copy.diagnose.howToBefore} ({question.steps.length} {copy.diagnose.howToSteps})
            </button>
            {open && (
              <ol className="vw-rise mk dx-step-list">
                {question.steps.map((step, i) => (
                  <li key={i}>{rich(step, { lead: true })}</li>
                ))}
                {question.tools && (
                  <li className="dx-step-tools">
                    <Chip>{copy.diagnose.toolsLead} {question.tools.join(" · ")}</Chip>
                  </li>
                )}
              </ol>
            )}
          </div>
        )}
      </div>

      {/* Ruled rows on the sheet. The hover and focus edges used to be two inline mouse
          handlers, which meant the keyboard path changed nothing on screen. */}
      <div className="dx-answers" style={{ "--tone": accent } as CSSProperties}>
        {question.answers.map((a) => (
          <button key={a.id} type="button" onClick={() => onAnswer(a.id)} className="dx-ans">
            {a.label}
          </button>
        ))}
      </div>

      <button type="button" onClick={onSkip} className="fl-btn-quiet dx-skip">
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
    <div className="dx-notes">
      {notes.map((n) => (
        <p key={n.id} className="vw-rise fl-note fl-note--warn">
          <b className="fl-note-lead">{copy.diagnose.beforeLead} </b>
          {rich(n.text)}
        </p>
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
    <div className="dx-notes">
      {notes.map((n) => (
        <p key={n.id} className="vw-rise fl-note fl-note--volt">
          <b className="fl-note-lead">{copy.diagnose.tellsLead} </b>
          {rich(n.text)}
        </p>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ results */

function CauseDetail({ cause, confidence }: { cause: Cause; confidence: number }) {
  const accent = severityOf(cause);
  const locked = !!cause.premium;

  return (
    <article className="dx-detail" style={{ "--sev": accent } as CSSProperties}>
      <header className="dx-detail-head">
        <div className="dx-chips">
          <SeverityChip severity={cause.severity} />
          <DiyChip level={cause.diyLevel} />
          <Chip>{cause.timeEst}</Chip>
          {cause.costEstUsd ? <Chip color={accent}>{rangeText(cause.costEstUsd)} {copy.diagnose.inParts}</Chip> : null}
        </div>
        <h3 className="dx-cause-title">{cause.name}</h3>
        <p className="dx-cause-sub">{rich(cause.summary)}</p>
        <ConfidenceBar value={confidence} accent={accent} />
      </header>

      {cause.animation && (
        <div className={`dx-detail-media${cause.image ? " dx-detail-media--pair" : ""}`}>
          <FaultScene
            animation={cause.animation}
            fault={cause.id}
            label={cause.name}
          />
          {cause.image && <Photo image={cause.image} />}
        </div>
      )}

      <section className="prose-volt dx-section">
        <h3 className="fl-label">{copy.diagnose.happeningTitle}</h3>
        <Clamp text={cause.explanation} lines={4} label={copy.labels.readMore} className="dx-fix-body" />
      </section>

      {cause.fix && (
        <section className="dx-section">
          <h4 className="fl-label">{copy.diagnose.fixTitle}</h4>
          <div className="dx-fix">
            {cause.fix.steps.map((s, i) => (
              <div key={i} className="dx-fix-step">
                <div className="dx-fix-top">
                  {/* A line number off the worksheet, in the instrument face. */}
                  <span className="dx-fix-no">{i + 1}</span>
                  <strong className="dx-fix-title">{rich(s.title)}</strong>
                </div>
                <Clamp text={s.body} lines={3} label={copy.diagnose.fullStepLabel} className="dx-fix-body" />
                {s.image && (
                  <div className="dx-fix-media">
                    <Photo image={s.image} compact />
                  </div>
                )}
                {s.torque && (
                  <p className="dx-torque">
                    {copy.diagnose.torqueLead} {s.torque}
                  </p>
                )}
                {s.caution && (
                  <p className="dx-caution">
                    <b className="fl-note-lead">{copy.diagnose.dontLead} </b>
                    {rich(s.caution)}
                  </p>
                )}
              </div>
            ))}
          </div>

          {cause.fix.parts.length > 0 && (
            <div className="dx-section">
              <h4 className="fl-label">{copy.diagnose.partsTitle}</h4>
              <Disclosure />
              <PartsList parts={cause.fix.parts} />
            </div>
          )}
        </section>
      )}

      {cause.escalate && (
        <p className="fl-note fl-note--warn">
          <b className="fl-note-lead">{copy.diagnose.escalateLead} </b>
          {rich(cause.escalate)}
        </p>
      )}

      {locked && (
        <div className="dx-lock">
          <PremiumGate
            title={`${cause.name} - ${copy.gate.titleAfter}`}
            blurb={`${copy.diagnose.gateBlurbBefore} ${
              cause.fix?.steps.length ?? 0
            }${copy.diagnose.gateBlurbAfter}`}
          />
        </div>
      )}

      {cause.relatedSymptoms?.length ? (
        <div className="dx-related">
          <span className="dx-related-lead">{copy.diagnose.relatedLead}</span>
          {cause.relatedSymptoms
            .map((id) => symptomById.get(id))
            .filter((x): x is Symptom => !!x)
            .map((x) => (
              <Link
                key={x.id}
                to={`/guide/${x.slug}`}
                className="dx-related-link"
                {...morphSource(x.slug)}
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
  const rest = table.slice(1);
  const sev = top ? severityOf(top.cause) : "var(--volt)";

  return (
    <div className="dx-result">
      {/*
        Tier one: the one suspect the whole flow was trying to name. It is the only
        headline-sized text on the surface, it carries the severity edge, and it ends with
        the action rather than with a number.
      */}
      <div className="panel fl-plate vw-rise dx-lead" style={{ "--sev": sev } as CSSProperties}>
        <p className="dx-lead-kicker">
          {copy.diagnose.rankedBefore} {steps.length}{" "}
          {steps.length === 1 ? copy.diagnose.rankedOne : copy.diagnose.rankedMany}
        </p>
        <h2 className="dx-lead-title">{copy.diagnose.mostLikelyBefore} {top?.cause.name}</h2>
        <div className="dx-chips">
          {top && <SeverityChip severity={top.cause.severity} />}
          {top && <DiyChip level={top.cause.diyLevel} />}
          {/* The two figures the rider acts on — how long, how much — are read off an
              instrument, not written in a sentence. */}
          {top && (
            <span className="dx-chip-num">
              <Chip>{top.cause.timeEst}</Chip>
            </span>
          )}
          {top && (
            <span className="dx-chip-num">
              {top.cause.costEstUsd ? <Chip color={sev}>{rangeText(top.cause.costEstUsd)} {copy.diagnose.inParts}</Chip> : null}
            </span>
          )}
        </div>
        <p className="dx-action">{copy.diagnose.bestGuess}</p>
      </div>

      <ServicePitch cause={top?.cause} />

      {/*
        Tier two: everything else the evidence left in play. Same control, deliberately
        smaller, dimmer and hung under the headline by an indent — the ranking is one list,
        not eight equally loud cards.
      */}
      <div className="panel fl-plate dx-rankbox">
        <div className="dx-rank-head">
          <span className="fl-label">{copy.diagnose.suspectsTitle}</span>
          <span className="dx-count">{table.length} {copy.diagnose.suspectsWord}</span>
        </div>
        <p className="dx-rail-note muted">{copy.diagnose.suspectsNote}</p>
        <div className="dx-rank">
          {top && (
            <button
              type="button"
              onClick={() => setExpanded(expanded === top.cause.id ? null : top.cause.id)}
              className="dx-row dx-row--lead"
              aria-expanded={expanded === top.cause.id}
              style={{ "--sev": sev } as CSSProperties}
            >
              <div className="dx-row-top">
                <span className="dx-row-name">{top.cause.name}</span>
                <SeverityChip severity={top.cause.severity} />
              </div>
              <ConfidenceBar value={top.confidence} accent={sev} />
            </button>
          )}
          {rest.map((r) => (
            <button
              key={r.cause.id}
              type="button"
              onClick={() => setExpanded(expanded === r.cause.id ? null : r.cause.id)}
              className="dx-row dx-row--sub"
              aria-expanded={expanded === r.cause.id}
              style={{ "--sev": severityOf(r.cause) } as CSSProperties}
            >
              <div className="dx-row-top">
                <span className="dx-row-name">{r.cause.name}</span>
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

      <div className="panel fl-plate dx-trail">
        <h4 className="fl-label">{copy.diagnose.trailTitle}</h4>
        <ul className="mk dx-trail-list">
          {steps.map(({ question, answer }) => (
            <li key={question.id}>
              {question.prompt}
              <span className="dx-trail-answer"> - {answer.label}</span>
            </li>
          ))}
        </ul>
        <div className="dx-actions">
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
  /*
   * The rail is the running tally, not a second ranking. The leader gets the same
   * state code as the sheet it belongs to; everything below it drops a size and a
   * weight, so "in play but less likely" is a thing you see before you read it.
   */
  return (
    <aside className="panel dx-rail" aria-label={copy.diagnose.suspectsTitle}>
      <h4 className="fl-label dx-rail-head" style={{ "--tone": accent } as CSSProperties}>
        {copy.diagnose.suspectsTitle}
      </h4>
      <p className="muted dx-rail-note">{copy.diagnose.suspectsNote}</p>
      <div className="dx-rail-list">
        {table.map((r, i) => (
          <div
            key={r.cause.id}
            className={`dx-rail-row${i === 0 ? " dx-rail-row--lead" : ""}`}
            style={{ "--sev": severityOf(r.cause) } as CSSProperties}
          >
            <div className="dx-rail-top">
              <span className="dx-rail-name">{r.cause.name}</span>
              {r.evidence !== 0 && (
                <span
                  className={`dx-rail-fig${r.evidence > 0 ? " dx-rail-fig--up" : " dx-rail-fig--down"}`}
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

/** On a phone the suspects sit under the question, so the leader rides along at the bottom of the screen until they come into view. */
function LeadStrip({ lead }: { lead?: Ranked }) {
  const [there, setThere] = useState(false);
  const rail = () => document.querySelector(".dx-rail");
  useEffect(() => {
    const el = rail();
    if (!el || typeof IntersectionObserver === "undefined") return;
    const eye = new IntersectionObserver(([e]) => setThere(e.isIntersecting || e.boundingClientRect.top < 0));
    eye.observe(el);
    return () => eye.disconnect();
  }, []);
  if (!lead) return null;
  return (
    <button type="button" className="dx-strip" inert={there} data-there={there || undefined} style={{ "--sev": severityOf(lead.cause) } as CSSProperties} onClick={() => rail()?.scrollIntoView({ block: "center", behavior: "smooth" })}>
      <small>{copy.diagnose.suspectsTitle}</small>
      <strong>{lead.cause.name}</strong>
      <b>{Math.round(lead.confidence * 100)}%</b>
    </button>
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

  function pick(s: Symptom, answers: Record<string, string> = {}) {
    restore(null, s, answers);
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
    <button onClick={() => {
      setParams(new URLSearchParams());
      setState(null);
    }} className="fl-btn-quiet dx-back" type="button">
      {copy.diagnose.backCta}
    </button>
  );

  const header = (
    <div className="dx-header">
      {back}
      <h1 className="t-h1">{symptom.title}</h1>
      <p className="muted dx-blurb">{rich(symptom.blurb)}</p>
    </div>
  );

  if (state.safetyStop) {
    return (
      <div className="dx-shell">
        {header}
        <div className="panel vw-rise dx-stop">
          <span className="chip dx-stop-chip">{copy.diagnose.stopChip}</span>
          <h2 className="t-h2 dx-stop-title">{copy.diagnose.stopTitle}</h2>
          <p className="dx-stop-body">{rich(state.safetyStop.message)}</p>
        </div>
        <LeadForm
          symptomId={symptom.id}
          suspectId={table[0]?.cause.id}
          compact
          context={`Symptom: ${symptom.title}\nFlagged as a safety stop.`}
        />
        <button className="btn btn-ghost dx-stop-cta" onClick={restart} type="button">
          {copy.diagnose.stopCta}
        </button>
      </div>
    );
  }

  if (!question) {
    return (
      <div className="dx-shell">
        {header}
        <SafetyNotes symptom={symptom} answers={state.answers} />
        <ResultPanel symptom={symptom} table={table} answers={state.answers} onRestart={restart} />
      </div>
    );
  }

  /*
   * The worksheet. Every tick is one check on this symptom's flow, and its state comes from
   * the engine's own bookkeeping: answered, not reached yet, the one on screen, or skipped.
   * A skip leaves a mark instead of silently shortening the bar, so a rider can see what the
   * ranking was built without.
   */
  const flowIds = symptom.flow ?? symptom.questions.map((q) => q.id);
  const total = flowIds.length;
  const ticks = flowIds.map((id) => {
    if (state.answers[id]) return { id, cls: "is-done" };
    if (id === question.id) return { id, cls: "is-now" };
    if (!state.queue.includes(id)) return { id, cls: "is-skipped" };
    return { id, cls: "" };
  });

  return (
    <div className="dx-shell">
      {header}
      <div className="wizard-grid">
        <div className="dx-col">
          <div className="dx-progress" style={{ "--tone": accent } as CSSProperties}>
            <span className="dx-count">
              check <b>{askedCount + 1}</b> / {total}
            </span>
            <div
              className="dx-ticks"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={total}
              aria-valuenow={askedCount}
              aria-valuetext={`check ${askedCount + 1} / ${total}`}
              style={{ "--n": total } as CSSProperties}
            >
              {ticks.map((t, i) => (
                <span key={t.id} className={`dx-tick ${t.cls}`} style={{ "--i": i } as CSSProperties} />
              ))}
            </div>
            <span className="dx-progress-line" aria-hidden>
              <span
                style={{
                  "--pct": `${Math.min(100, (askedCount / total) * 100)}%`,
                  "--tone": accent,
                } as CSSProperties}
              />
            </span>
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
          <details className="panel-flat dx-order">
            <summary>
              <span className="fl-label">{copy.diagnose.orderTitle}</span>
            </summary>
            <div className="dx-order-body">
              <Prose text={copy.diagnose.orderBody} className="muted" />
            </div>
          </details>
        </div>

        <div className="dx-side">
          <div>
            <SuspectRail symptom={symptom} table={table} />
            {state.servicePrompt && (
              <LeadForm
                symptomId={symptom.id}
                suspectId={table[0]?.cause.id}
                compact
                context={`Symptom: ${symptom.title}`}
              />
            )}
          </div>
        </div>
      </div>
      <LeadStrip lead={table[0]} />
    </div>
  );
}
