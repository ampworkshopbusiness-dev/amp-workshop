import { Link, useParams } from "react-router-dom";
import type { CSSProperties } from "react";
import { categoryById, symptomById, symptomBySlug, symptoms } from "../data";
import type { Cause, Question, Symptom } from "../data/types";
import { copy } from "../data/copy";
import { Scene, sceneFault } from "../components/anim/Scene";
import { Photo } from "../components/ui/Photo";
import { Disclosure, PartsList, rangeText } from "../components/money/Parts";
import { DiyChip, KindBadge, SeverityChip } from "../components/ui/Badge";
import { plain, rich, splitParagraphs } from "../components/ui/Rich";
import { PremiumGate } from "../components/money/PremiumGate";
import { GlossHint, ReadingProgress } from "../components/ui/ReadingAids";
import { LeadForm } from "../components/money/LeadForm";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { absolute } from "../config/seo";

/**
 * The standalone guide article - one per symptom slug, pre-rendered, in the sitemap,
 * and the page a stranger lands on from Google with a dead bike in a driveway.
 *
 * It has two jobs and they run in one direction: hand the rider the answer and the
 * first check, then the depth if they want it. So the order is act, then read -
 * suspect table, checks in the order they discriminate, then the full write-ups and
 * their parts. The `h1` and the lede stay verbatim from `guideTitle`/`guideIntro`
 * because `guideMeta` in `config/pages.ts` builds the title tag and the description
 * from the same two fields; new phrasing typed in here would make the search result
 * and the page disagree.
 *
 * Every figure on the page is read off the data at render time: `timeEst` is quoted
 * as authored prose (it is never parsed into hours, and never multiplied into a
 * labour total), money comes from `costEstUsd` and `estCostUsd` through `rangeText`,
 * and the check count comes from the resolved flow. Nothing on this page adds up,
 * averages or extrapolates a number the corpus does not carry.
 */

/* -------------------------------------------------------------- shared shape */

/**
 * Numerals - step indexes, money ranges, quoted times - get the mono face with
 * tabular figures, so a column of "$15–$70" lines up instead of jittering on width.
 * Deliberately no color here; see the printing note below.
 */
const fig = {
  fontFamily: "var(--font-mono)",
  fontVariantNumeric: "tabular-nums",
} as const;

/** The small all-caps field label, the same treatment the wizard's cards use. */
const label = {
  fontSize: 10.8,
  fontWeight: 700,
  letterSpacing: "0.09em",
  textTransform: "uppercase",
} as const;

/**
 * Why almost nothing on this page sets its own color.
 *
 * Guides get printed - the wizard's trail has a print button and riders take the
 * sheet to the bike. The print pass in `index.css` re-inks `body`, `.muted` and the
 * prose inside `.prose-volt`, and nothing else, so an inline dark-theme grey lands on
 * white paper as a smudge. Body text therefore inherits, secondary text carries
 * `className="muted"`, and inline color is spent only on a rank numeral or a
 * lead-in word that is repeated in plain text nearby.
 */
const cautionBox = {
  margin: "11px 0 0",
  padding: "9px 12px",
  borderRadius: 10,
  fontSize: 14.2,
  lineHeight: 1.62,
  border: "1px solid color-mix(in oklab, var(--warn) 40%, transparent)",
  background: "color-mix(in oklab, var(--warn) 9%, transparent)",
} as const;

/* ------------------------------------------------------------------ helpers */

/**
 * The checks in the order the wizard asks them.
 *
 * `initState` walks `flow` when the author set one and falls back to declaration
 * order otherwise (the suspension guides do exactly that). Reading the same
 * resolution here is what keeps this page's numbering - and the check count in the
 * call-to-action - honest about what `/diagnose` will actually ask. Type the order
 * out again and the page promises checks the flow never reaches.
 */
function flowOf(symptom: Symptom): Question[] {
  const ids = symptom.flow?.length ? symptom.flow : symptom.questions.map((q) => q.id);
  return ids
    .map((id) => symptom.questions.find((q) => q.id === id))
    .filter((q): q is Question => !!q);
}

/**
 * A `prior` bucket in rider's words: 3 common, 2 plausible, 1 long shot, per the
 * content schema. Words and not a percentage because nothing in the corpus counts
 * jobs - there is no figure on this site that says how often a cause wins.
 */
function priorWord(prior: number): string {
  if (prior >= 3) return copy.guide.priorCommon;
  if (prior === 2) return copy.guide.priorPlausible;
  return copy.guide.priorLongShot;
}

/** A labelled figure. The label is `.muted` so the print pass picks the row up. */
function Field({ name, value, nowrap = false }: { name: string; value: string; nowrap?: boolean }) {
  return (
    <span className="muted" style={{ display: "inline-flex", gap: 6, alignItems: "baseline", fontSize: 12.6 }}>
      <span style={label}>{name}</span>
      <span style={{ ...fig, fontWeight: 600, ...(nowrap ? { whiteSpace: "nowrap" } : null) }}>{value}</span>
    </span>
  );
}

/* ------------------------------------------------------------------- checks */

/**
 * One check, numbered the way the troubleshooter asks it.
 *
 * The steps are an ordered list rather than the bullets this page used: "loosen,
 * pull, refit" out of order is a different job, and a disc marker reads "some of
 * these" where a numeral reads "all of these, this way". Safety sits above the
 * steps, which is what `Question.safety` is documented for - stored energy comes
 * before the wrench does. The `why` follows the work, because the rider holding a
 * meter wants the action first and the reasoning second.
 */
function CheckCard({ q, index, accent }: { q: Question; index: number; accent: string }) {
  const steps = q.steps ?? [];
  const tools = q.tools ?? [];

  return (
    <div
      id={`check-${q.id}`}
      className="panel-flat"
      style={{ padding: "15px 16px", margin: "0 0 12px", scrollMarginTop: 88 }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
        <span style={{ ...fig, flex: "none", width: 16, textAlign: "right", fontSize: 13, fontWeight: 700, color: accent }}>
          {index + 1}
        </span>
        <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.38, minWidth: 0 }}>{q.prompt}</h3>
      </div>

      {/* `26px` is the index column plus its gap, so the body lines up under the words. */}
      <div style={{ marginLeft: 26, minWidth: 0 }}>
        <div style={{ display: "flex", gap: 12, rowGap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          <KindBadge kind={q.kind} />
          {tools.length > 0 && (
            <span className="muted" style={{ fontSize: 12.8, minWidth: 0 }}>
              <b>{copy.guide.toolsLead}</b> {tools.join(" · ")}
            </span>
          )}
        </div>

        {q.safety && (
          <p style={cautionBox}>
            <b style={{ color: "var(--warn)" }}>{copy.guide.carefulLead}</b> {rich(q.safety)}
          </p>
        )}

        {steps.length > 0 && (
          <>
            <p className="muted" style={{ ...label, margin: "14px 0 6px" }}>{copy.guide.stepsLead}</p>
            <ol className="mk" style={{ margin: 0, paddingLeft: 21, fontSize: 14.8, lineHeight: 1.7 }}>
              {steps.map((s, i) => (
                <li key={i}>{rich(s, { lead: true })}</li>
              ))}
            </ol>
          </>
        )}

        {q.image && (
          <div style={{ marginTop: 13 }}>
            {/* `Photo` prints the image's own `kind`, credit and licence line, so an
                illustrative drawing stays labelled as an illustration. */}
            <Photo image={q.image} />
          </div>
        )}

        <p className="muted" style={{ ...label, margin: "15px 0 6px" }}>{copy.guide.whyLead}</p>
        {splitParagraphs(q.why).map((chunk, j) => (
          <p key={j} style={j === 0 ? { margin: 0 } : undefined}>
            {rich(chunk)}
          </p>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------- causes */

/**
 * The full write-up for one suspect: what it is, why it happens, the repair, the
 * parts, when to stop, and the other faults it is confused with.
 *
 * Ordered by `prior` upstream, which is the same sequence an unanswered troubleshooter
 * session starts from, so the two pages never disagree about what is likely.
 */
function CauseArticle({
  cause,
  index,
  accent,
  symptomId,
}: {
  cause: Cause;
  index: number;
  accent: string;
  symptomId: string;
}) {
  const steps = cause.fix?.steps ?? [];
  const parts = cause.fix?.parts ?? [];
  /* Cross-links the author chose, resolved to real guides. The current symptom is
     dropped - a self-link in "also reads like" is a dead end that looks like advice. */
  const related = (cause.relatedSymptoms ?? [])
    .map((id) => symptomById.get(id))
    .filter((s): s is Symptom => !!s && s.id !== symptomId);

  return (
    <article
      id={`cause-${cause.id}`}
      style={{
        padding: index === 0 ? "0 0 6px" : "28px 0 6px",
        borderTop: index === 0 ? "none" : "1px solid var(--line-soft)",
        scrollMarginTop: 88,
      }}
    >
      <div style={{ display: "flex", gap: 10, alignItems: "baseline" }}>
        <span style={{ ...fig, flex: "none", fontSize: 12.5, fontWeight: 700, color: accent }}>
          {String(index + 1).padStart(2, "0")}
        </span>
        <h3 className="t-h3" style={{ margin: 0, minWidth: 0 }}>{cause.name}</h3>
      </div>

      {/* The spec line. Chips carry the judgement words, mono fields carry the quoted
          time and the parts range, so a rider can read the cost of a suspect without
          opening it. */}
      <div style={{ display: "flex", gap: 10, rowGap: 8, alignItems: "center", flexWrap: "wrap", marginTop: 10, marginLeft: 26 }}>
        <SeverityChip severity={cause.severity} />
        <DiyChip level={cause.diyLevel} />
        <Field name={copy.guide.timeLabel} value={cause.timeEst} />
        <Field name={copy.guide.partsLabel} value={rangeText(cause.costEstUsd)} nowrap />
      </div>

      <p style={{ marginTop: 13, fontWeight: 600 }}>{rich(cause.summary)}</p>
      {splitParagraphs(cause.explanation).map((chunk, j) => (
        <p key={j}>{rich(chunk)}</p>
      ))}

      {(cause.animation || cause.image) && (
        <div
          className="no-print"
          style={{
            display: "grid",
            gap: 12,
            gridTemplateColumns: cause.animation && cause.image ? "repeat(auto-fit, minmax(250px, 1fr))" : "minmax(0, 1fr)",
            margin: "12px 0",
          }}
        >
          {cause.animation && <Scene animation={cause.animation} fault={sceneFault(cause.id)} label={cause.name} compact />}
          {cause.image && <Photo image={cause.image} />}
        </div>
      )}

      {steps.length > 0 && (
        <section style={{ marginTop: 20 }}>
          <p className="muted" style={{ ...label, margin: "0 0 9px" }}>
            {copy.guide.fixTitle}{" "}
            <span style={{ ...fig, letterSpacing: 0, textTransform: "none", fontWeight: 600 }}>
              {steps.length} {copy.guide.stepWord}
            </span>
          </p>
          <ol className="mk" style={{ margin: 0, paddingLeft: 22 }}>
            {steps.map((s, i) => (
              <li key={i}>
                <b>{s.title}.</b> {rich(s.body)}
                {s.torque && (
                  <span
                    style={{
                      ...fig,
                      display: "flex",
                      gap: 8,
                      alignItems: "baseline",
                      flexWrap: "wrap",
                      marginTop: 8,
                      padding: "7px 10px",
                      borderRadius: 9,
                      fontSize: 13.2,
                      lineHeight: 1.55,
                      border: "1px solid color-mix(in oklab, var(--info) 45%, transparent)",
                      background: "color-mix(in oklab, var(--info) 9%, transparent)",
                    }}
                  >
                    <b style={{ ...label, color: "var(--info)", flex: "none" }}>{copy.guide.torqueLead}</b>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{s.torque}</span>
                  </span>
                )}
                {s.caution && (
                  <span
                    style={{
                      display: "block",
                      marginTop: 8,
                      marginLeft: -1,
                      paddingLeft: 11,
                      borderLeft: "2px solid color-mix(in oklab, var(--warn) 60%, transparent)",
                      fontSize: 14.2,
                      lineHeight: 1.6,
                    }}
                  >
                    <b style={{ color: "var(--warn)" }}>{copy.guide.carefulLead}</b> {rich(s.caution)}
                  </span>
                )}
                {s.image && (
                  <div style={{ marginTop: 10, maxWidth: 360 }}>
                    <Photo image={s.image} compact />
                  </div>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {parts.length > 0 && (
        <section style={{ marginTop: 20 }}>
          <p className="muted" style={{ ...label, margin: "0 0 9px" }}>{copy.guide.partsTitle}</p>
          {/* Disclosure above the list, above every list: it is the sentence that says
              the links below earn a commission, and it is worthless underneath them. */}
          <Disclosure />
          <PartsList parts={parts} />
        </section>
      )}

      {cause.escalate && (
        <p style={{ ...cautionBox, marginTop: 18, fontSize: 14.5, lineHeight: 1.65, maxWidth: "68ch" }}>
          <b style={{ color: "var(--warn)" }}>{copy.guide.escalateLead} </b>
          {rich(cause.escalate)}
        </p>
      )}

      {/*
       * The paid procedure stays gated exactly as it was. `PremiumGate` renders only
       * for `cause.premium`, and it is the component that asks `/api/entitlement`;
       * what it hides, prices and promises is its own business, not this page's.
       */}
      {cause.premium && (
        <div style={{ marginTop: 16 }}>
          <PremiumGate title={`${cause.name} - ${copy.gate.titleAfter}`} blurb={copy.guide.gateBlurb} />
        </div>
      )}

      {related.length > 0 && (
        <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", marginTop: 15 }}>
          <span className="muted" style={{ fontSize: 12.5 }}>{copy.guide.relatedLead}</span>
          {related.map((s) => (
            <Link
              key={s.id}
              to={`/guide/${s.slug}`}
              className="chip"
              style={{
                padding: "7px 11px",
                textDecoration: "none",
                maxWidth: "100%",
                borderColor: `color-mix(in oklab, ${accent} 45%, transparent)`,
              }}
            >
              {s.title}
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}

/**
 * HowTo + Article structured data. Worth having before any advertising: it's the
 * difference between a plain search result and one that shows the step count.
 * Steps come from the authored flow, so they can't drift from what's on the page.
 */
function jsonLd(symptom: Symptom) {
  const flow = flowOf(symptom);

  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: plain(symptom.guideTitle),
    description: plain(symptom.guideIntro),
    ...(absolute(`/guide/${symptom.slug}`) ? { url: absolute(`/guide/${symptom.slug}`) } : null),
    estimatedCost: {
      "@type": "MonetaryAmount",
      currency: "USD",
      minValue: Math.min(...symptom.causes.map((c) => c.costEstUsd[0])),
      maxValue: Math.max(...symptom.causes.map((c) => c.costEstUsd[1])),
    },
    tool: [...new Set(symptom.questions.flatMap((q) => q.tools ?? []))],
    step: flow.map((q, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: plain(q.prompt),
      text: [q.why, ...(q.steps ?? [])].map(plain).join(" "),
    })),
  };
}

export function Guide() {
  const { slug } = useParams();
  const symptom = slug ? symptomBySlug.get(slug) : undefined;

  useSeo(pageMeta(slug ? `/guide/${slug}` : "/library"));

  if (!symptom) {
    return (
      <div className="page-narrow" style={{ paddingTop: 70, textAlign: "center" }}>
        <h1 className="t-h1">{copy.guide.notTitle}</h1>
        <p className="muted" style={{ fontSize: 14.5 }}>
          {copy.guide.notBody}
        </p>
        <Link to="/diagnose" className="btn btn-primary" style={{ marginTop: 16 }}>
          {copy.guide.notCta}
        </Link>
      </div>
    );
  }

  const cat = categoryById.get(symptom.categoryId);
  const accent = cat?.accent ?? "var(--volt)";
  /* The engine's unanswered ranking is `prior` alone, so a stable sort on it here is
     the same list the wizard opens with. Sort by anything else and the guide and the
     flow disagree about what is likely before the rider has answered a thing. */
  const ordered = [...symptom.causes].sort((a, b) => b.prior - a.prior);
  const checks = flowOf(symptom);
  const top = ordered[0];
  const firstCheck = checks[0];
  /* Only say the flow holds the stop-riding answers when the authored answers actually
     carry one. Two of the suspension paths have no stop, and a claim that outlives the
     data is exactly the sort of line this site cannot make. */
  const hasStop = symptom.questions.some((q) => q.answers.some((a) => a.stop));

  return (
    <article className="page-narrow">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(symptom)).replace(/</g, "\\u003c") }}
      />

      <nav style={{ marginBottom: 18, display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <Link to="/library" className="muted" style={{ fontSize: 13, textDecoration: "none" }}>
          {copy.guide.backLibrary}
        </Link>
        <span className="muted" style={{ fontSize: 13 }}>
          /
        </span>
        <Link to="/library" style={{ fontSize: 13, textDecoration: "none", color: cat?.accent }}>
          {cat?.name}
        </Link>
        {symptom.urgent && (
          <span
            className="chip"
            style={{
              marginLeft: 4,
              color: "var(--danger)",
              borderColor: "color-mix(in oklab, var(--danger) 40%, transparent)",
            }}
          >
            {copy.guide.flagUrgent}
          </span>
        )}
      </nav>

      <GlossHint />
      <ReadingProgress />

      <header>
        <h1 className="t-h1">{symptom.guideTitle}</h1>
        <div style={{ marginTop: 16 }}>
          {splitParagraphs(symptom.guideIntro, 62).map((chunk, i) => (
            <p key={i} className="lead" style={{ margin: i === 0 ? 0 : "14px 0 0" }}>
              {rich(chunk)}
            </p>
          ))}
        </div>
      </header>

      {/* -------------------------------------------------------- start here */}
      {top && (
        <section
          className="panel"
          style={{
            padding: "15px 16px",
            marginTop: 24,
            borderColor: `color-mix(in oklab, ${accent} 34%, var(--line))`,
            background: `linear-gradient(180deg, color-mix(in oklab, ${accent} 7%, var(--panel)), var(--panel))`,
          }}
        >
          <p className="t-kicker" style={{ "--tone": accent } as CSSProperties}>{copy.guide.startTitle}</p>

          <p className="muted" style={{ ...label, margin: "14px 0 5px" }}>{copy.guide.topSuspectLead}</p>
          <a
            href={`#cause-${top.id}`}
            style={{ display: "block", fontSize: 18, fontWeight: 720, lineHeight: 1.32, letterSpacing: "-0.012em", textDecoration: "none" }}
          >
            {top.name}
          </a>
          <p style={{ margin: "8px 0 0", fontSize: 15, lineHeight: 1.62, fontWeight: 560, maxWidth: "62ch" }}>
            {rich(top.summary)}
          </p>
          <div style={{ display: "flex", gap: 15, rowGap: 6, flexWrap: "wrap", marginTop: 11 }}>
            <Field name={copy.guide.timeLabel} value={top.timeEst} />
            <Field name={copy.guide.partsLabel} value={rangeText(top.costEstUsd)} nowrap />
          </div>

          {firstCheck && (
            <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--line-soft)" }}>
              <p className="muted" style={{ ...label, margin: "0 0 6px" }}>{copy.guide.firstCheckLead}</p>
              <a
                href={`#check-${firstCheck.id}`}
                style={{ display: "flex", gap: 9, alignItems: "baseline", textDecoration: "none", fontSize: 15.2, lineHeight: 1.52, fontWeight: 620 }}
              >
                <span style={{ ...fig, flex: "none", fontSize: 12.5, color: accent }}>1</span>
                <span style={{ minWidth: 0 }}>{firstCheck.prompt}</span>
              </a>
            </div>
          )}

          <div style={{ display: "flex", gap: 12, marginTop: 17, flexWrap: "wrap", alignItems: "center" }}>
            <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary">
              {copy.guide.runChecksBefore} {checks.length}
              {copy.guide.runChecksAfter}
            </Link>
            <span className="muted" style={{ fontSize: 13.2, maxWidth: 300, lineHeight: 1.5 }}>
              {copy.guide.runChecksNote}
            </span>
          </div>

          <p className="muted" style={{ margin: "13px 0 0", fontSize: 12.6, lineHeight: 1.6, maxWidth: "62ch" }}>
            {copy.guide.startNote}
          </p>
        </section>
      )}

      {/* ------------------------------------------------------- suspect table */}
      <section id="suspects" data-reveal className="prose-volt" style={{ marginTop: 38 }}>
        <h2 style={{ marginTop: 0 }}>{copy.guide.suspectsTitle}</h2>
        <p className="muted" style={{ fontSize: 13.6 }}>{copy.guide.suspectsNote}</p>
        <div style={{ display: "grid", gap: 8 }}>
          {ordered.map((c, i) => (
            <a
              key={c.id}
              href={`#cause-${c.id}`}
              className="panel-flat"
              style={{
                display: "grid",
                gridTemplateColumns: "22px minmax(0, 1fr) auto",
                gap: 12,
                alignItems: "start",
                padding: "11px 13px",
                textDecoration: "none",
                scrollMarginTop: 88,
              }}
            >
              <span style={{ ...fig, fontSize: 12.5, fontWeight: 700, textAlign: "right", color: accent }}>{i + 1}</span>
              <span style={{ minWidth: 0 }}>
                <span style={{ display: "block", fontSize: 15, fontWeight: 660, lineHeight: 1.4 }}>{c.name}</span>
                <span style={{ display: "flex", gap: 13, rowGap: 5, flexWrap: "wrap", alignItems: "baseline", marginTop: 7 }}>
                  <span className="muted" style={label}>{priorWord(c.prior)}</span>
                  <Field name={copy.guide.timeLabel} value={c.timeEst} />
                  <Field name={copy.guide.partsLabel} value={rangeText(c.costEstUsd)} nowrap />
                </span>
              </span>
              <span aria-hidden className="muted" style={{ ...fig, fontSize: 14, lineHeight: 1.4 }}>
                →
              </span>
            </a>
          ))}
        </div>
      </section>

      <Scene animation={symptom.animation} label={symptom.title} className="no-print" />

      {/* ------------------------------------------------------------- checks */}
      <section id="checks" data-reveal className="prose-volt" style={{ marginTop: 38 }}>
        <h2 style={{ marginTop: 0 }}>{copy.guide.checksTitle}</h2>
        <p className="muted" style={{ fontSize: 14 }}>
          {copy.guide.checksNote}
        </p>
        {checks.map((q, i) => (
          <CheckCard key={q.id} q={q} index={i} accent={accent} />
        ))}
      </section>

      {/* ----------------------------------------------------- the two exits */}
      <section
        className="panel"
        style={{
          padding: "16px 17px",
          marginTop: 26,
          borderColor: `color-mix(in oklab, var(--volt) 30%, var(--line))`,
        }}
      >
        <p className="t-kicker" style={{ "--tone": "var(--volt)" } as CSSProperties}>{copy.guide.handoffTitle}</p>
        <p style={{ margin: "11px 0 0", fontSize: 14.6, lineHeight: 1.65, maxWidth: "66ch" }}>
          {copy.guide.handoffBefore} {checks.length} {copy.guide.handoffMid}
        </p>
        {hasStop && (
          <p className="muted" style={{ margin: "8px 0 0", fontSize: 13.4, lineHeight: 1.6, maxWidth: "66ch" }}>
            {copy.guide.handoffStops}
          </p>
        )}
        <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary" style={{ marginTop: 14 }}>
          {copy.guide.handoffCta}
        </Link>
      </section>

      <p
        className="panel"
        style={{
          padding: "12px 15px",
          marginTop: 14,
          display: "flex",
          gap: 10,
          alignItems: "center",
          flexWrap: "wrap",
          borderColor: "color-mix(in oklab, var(--cyan) 30%, var(--line))",
          background: "linear-gradient(180deg, color-mix(in oklab, var(--cyan) 8%, var(--panel)), var(--panel))",
        }}
      >
        <strong style={{ fontSize: 14 }}>{copy.guide.helpCta}</strong>
        <span className="muted" style={{ fontSize: 13.2, lineHeight: 1.5 }}>
          {copy.guide.helpBody}
        </span>
        <Link to="/service" className="btn btn-ghost" style={{ padding: "6px 11px", fontSize: 12.5, marginLeft: "auto" }}>
          {copy.guide.helpCtaLink}
        </Link>
      </p>

      {/* ------------------------------------------------------------ causes */}
      <section data-reveal className="prose-volt" style={{ marginTop: 44 }}>
        <h2 style={{ marginTop: 0 }}>{copy.guide.rankedTitle}</h2>
        {ordered.map((c, i) => (
          <CauseArticle key={c.id} cause={c} index={i} accent={accent} symptomId={symptom.id} />
        ))}
      </section>

      <div style={{ display: "flex", gap: 12, marginTop: 30, flexWrap: "wrap", alignItems: "center" }}>
        <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary">
          {copy.guide.runChecksBefore} {checks.length}
          {copy.guide.runChecksAfter}
        </Link>
        <span className="muted" style={{ fontSize: 13, maxWidth: 300, lineHeight: 1.5 }}>
          {copy.guide.runChecksNote}
        </span>
      </div>

      <section data-reveal style={{ marginTop: 34 }}>
        <LeadForm
          symptomId={symptom.id}
          suspectId={top?.id}
          context={`Reading guide: ${symptom.title}`}
        />
      </section>

      <section data-reveal style={{ marginTop: 40 }}>
        <h2 className="t-kicker" style={{ "--tone": cat?.accent, marginBottom: 13 } as CSSProperties}>
          {copy.guide.otherBefore} {cat?.name.toLowerCase()} {copy.guide.otherAfter}
        </h2>
        <div style={{ display: "grid", gap: 9, gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))" }}>
          {symptoms
            .filter((s) => s.categoryId === symptom.categoryId && s.id !== symptom.id)
            .map((s) => (
              <Link
                key={s.id}
                to={`/guide/${s.slug}`}
                className="panel-flat"
                style={{ padding: "12px 14px", textDecoration: "none", fontSize: 13.8, lineHeight: 1.5 }}
              >
                {s.title}
              </Link>
            ))}
        </div>
        <Link to="/library" className="btn btn-ghost" style={{ marginTop: 14, fontSize: 13.5 }}>
          {copy.guide.libraryCta}
        </Link>
      </section>
    </article>
  );
}
