import { Link, useParams } from "react-router-dom";
import type { CSSProperties } from "react";
import { categoryById, site, symptomById, symptomBySlug, symptoms } from "../data";
import type { Cause, ImageRef, Question, Symptom } from "../data/types";
import { copy } from "../data/copy";
import { FaultScene } from "../components/FaultScene";
import { Photo } from "../components/ui/Photo";
import { Disclosure, PartsList, rangeText } from "../components/money/Parts";
import { DiyChip, KindBadge, SeverityChip } from "../components/ui/Badge";
import { plain, rich, splitParagraphs } from "../components/ui/Rich";
import { PremiumGate } from "../components/money/PremiumGate";
import { GlossHint, ReadingProgress } from "../components/ui/ReadingAids";
import { ServicePitch } from "../components/diagnose/ServicePitch";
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
 *
 * The reading system lives in `src/styles/read.css`. Prose gets one measure (68ch),
 * figures get the mono face, an ordered procedure gets real numbering, and the
 * cost/time/can-I-do-it stub is a rail that stops competing with the text the moment
 * there is room beside it. Nothing here sets a colour, a size or a gap inline; the
 * only inline value is `--tone`, which is a category hue read from the data and has to
 * reach CSS as a variable because it is not known at build time.
 */

/* -------------------------------------------------------------- shared shape */

/**
 * A labelled figure - "TIME  35–60 min". The label is `.muted` so the print pass
 * picks the row up, and the value is monospaced by `.rd-field-num`.
 */
function Field({ name, value, nowrap = false }: { name: string; value: string; nowrap?: boolean }) {
  return (
    <span className="muted rd-field">
      <span className="rd-label">{name}</span>
      <span className={nowrap ? "rd-num rd-field-num rd-field-num--nowrap" : "rd-num rd-field-num"}>{value}</span>
    </span>
  );
}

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

/**
 * Every photograph the guide carries, in the order a rider meets them: the checks,
 * then each suspect's own shot, then the shots inside its steps. Handed to `Photo`
 * so the lightbox can step between them. This changes nothing about what renders -
 * the same images in the same places - it only tells the plate what its neighbours
 * are.
 */
function galleryOf(checks: Question[], ordered: Cause[]): ImageRef[] {
  return [
    ...checks.flatMap((q) => (q.image ? [q.image] : [])),
    ...ordered.flatMap((c) => [
      ...(c.image ? [c.image] : []),
      ...(c.fix?.steps ?? []).flatMap((s) => (s.image ? [s.image] : [])),
    ]),
  ];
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
function CheckCard({
  q,
  index,
  gallery,
}: {
  q: Question;
  index: number;
  gallery: ImageRef[];
}) {
  const steps = q.steps ?? [];
  const tools = q.tools ?? [];

  return (
    <div id={`check-${q.id}`} className="panel-flat rd-check">
      <div className="rd-check-head">
        <span className="rd-rank">{index + 1}</span>
        <h3 className="rd-check-title">{q.prompt}</h3>
      </div>

      <div className="rd-check-body">
        <div className="rd-check-meta">
          <KindBadge kind={q.kind} />
          {tools.length > 0 && (
            <span className="muted rd-tools">
              <b>{copy.guide.toolsLead}</b> {tools.join(" · ")}
            </span>
          )}
        </div>

        {q.safety && (
          <p className="rd-note">
            <b className="rd-note-lead">{copy.guide.carefulLead}</b> {rich(q.safety)}
          </p>
        )}

        {steps.length > 0 && (
          <>
            <p className="muted rd-label rd-section-label">{copy.guide.stepsLead}</p>
            <ol className="rd-steps">
              {steps.map((s, i) => (
                <li key={i}>{rich(s, { lead: true })}</li>
              ))}
            </ol>
          </>
        )}

        {q.image && (
          <div className="rd-figure">
            {/* `Photo` prints the image's own `kind`, credit and licence line, so an
                illustrative drawing stays labelled as an illustration. */}
            <Photo image={q.image} gallery={gallery} />
          </div>
        )}

        <p className="muted rd-label rd-section-label">{copy.guide.whyLead}</p>
        {splitParagraphs(q.why).map((chunk, j) => (
          <p key={j} className="rd-p">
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
  symptomId,
  gallery,
}: {
  cause: Cause;
  index: number;
  symptomId: string;
  gallery: ImageRef[];
}) {
  const steps = cause.fix?.steps ?? [];
  const parts = cause.fix?.parts ?? [];
  /* Cross-links the author chose, resolved to real guides. The current symptom is
     dropped - a self-link in "also reads like" is a dead end that looks like advice. */
  const related = (cause.relatedSymptoms ?? [])
    .map((id) => symptomById.get(id))
    .filter((s): s is Symptom => !!s && s.id !== symptomId);

  return (
    <article id={`cause-${cause.id}`} className="rd-cause">
      <div className="rd-cause-head">
        <span className="rd-rank">{index + 1}</span>
        <h3 className="t-h3 rd-cause-title">{cause.name}</h3>
      </div>

      {/* The spec line. Chips carry the judgement words, mono fields carry the quoted
          time and the parts range, so a rider can read the cost of a suspect without
          opening it. */}
      <div className="rd-specs rd-cause-specs">
        <SeverityChip severity={cause.severity} />
        <DiyChip level={cause.diyLevel} />
        <Field name={copy.guide.timeLabel} value={cause.timeEst} />
        {cause.costEstUsd ? <Field name={copy.guide.partsLabel} value={rangeText(cause.costEstUsd)} nowrap /> : null}
      </div>

      {/* Closed by default after the first, so the list of suspects can be read as a list. */}
      <p className="rd-standfirst">{rich(cause.summary)}</p>
      <details className="rd-cause-more" open={index === 0}>
        <summary>{copy.guide.causeMore}</summary>
      <div className="rd-cause-body">
        {splitParagraphs(cause.explanation).map((chunk, j) => (
          <p key={j} className="rd-p">
            {rich(chunk)}
          </p>
        ))}

        {(cause.animation || cause.image) && (
          <div className={cause.animation && cause.image ? "rd-media rd-media--pair no-print" : "rd-media no-print"}>
            {cause.animation && <FaultScene animation={cause.animation} fault={cause.id} label={cause.name} />}
            {cause.image && <Photo image={cause.image} gallery={gallery} />}
          </div>
        )}

        {steps.length > 0 && (
          <section>
            <p className="muted rd-label rd-section-label">
              {copy.guide.fixTitle}{" "}
              <span className="rd-step-count">
                {steps.length} {copy.guide.stepWord}
              </span>
            </p>
            <ol className="rd-steps">
              {steps.map((s, i) => (
                <li key={i}>
                  <b>{s.title}.</b> {rich(s.body)}
                  {s.torque && (
                    <span className="rd-spec">
                      <b className="rd-spec-label">{copy.guide.torqueLead}</b>
                      <span className="rd-spec-val">{s.torque}</span>
                    </span>
                  )}
                  {s.caution && (
                    <span className="rd-note rd-note--step">
                      <b className="rd-note-lead">{copy.guide.carefulLead}</b> {rich(s.caution)}
                    </span>
                  )}
                  {s.image && (
                    <div className="rd-figure rd-figure--thumb">
                      <Photo image={s.image} compact gallery={gallery} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </section>
        )}

        {parts.length > 0 && (
          <section>
            <p className="muted rd-label rd-section-label">{copy.guide.partsTitle}</p>
            {/* Disclosure above the list, above every list: it is the sentence that says
                the links below earn a commission, and it is worthless underneath them. */}
            <Disclosure />
            <PartsList parts={parts} />
          </section>
        )}

        {cause.escalate && (
          <p className="rd-note rd-note--escalate">
            <b className="rd-note-lead">{copy.guide.escalateLead} </b>
            {rich(cause.escalate)}
          </p>
        )}

        {/*
         * The paid procedure stays gated exactly as it was. `PremiumGate` renders only
         * for `cause.premium`, and it is the component that asks `/api/entitlement`;
         * what it hides, prices and promises is its own business, not this page's.
         */}
        {cause.premium && (
          <div className="rd-gate">
            <PremiumGate title={`${cause.name} - ${copy.gate.titleAfter}`} blurb={copy.guide.gateBlurb} />
          </div>
        )}

        {related.length > 0 && (
          <div className="rd-related">
            <span className="muted rd-label">{copy.guide.relatedLead}</span>
            {related.map((s) => (
              <Link key={s.id} to={`/guide/${s.slug}`} className="chip rd-related-link">
                {s.title}
              </Link>
            ))}
          </div>
        )}
      </div>
      </details>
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
  const costs = symptom.causes.flatMap((c) => (c.costEstUsd ? [c.costEstUsd] : []));

  const at = absolute(`/guide/${symptom.slug}`);
  const crumbs = [
    { name: site.brand, item: absolute("/") },
    { name: copy.guide.backLibrary, item: absolute("/library") },
    { name: plain(symptom.title), item: at },
  ];

  return [{
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: plain(symptom.guideTitle),
    description: plain(symptom.guideIntro),
    ...(at ? { url: at } : null),
    ...(costs.length
      ? { estimatedCost: { "@type": "MonetaryAmount", currency: "USD", minValue: Math.min(...costs.map((c) => c[0])), maxValue: Math.max(...costs.map((c) => c[1])) } }
      : null),
    tool: [...new Set(symptom.questions.flatMap((q) => q.tools ?? []))],
    step: flow.map((q, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: plain(q.prompt),
      text: [q.why, ...(q.steps ?? [])].map(plain).join(" "),
    })),
  }, ...(at ? [{
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })),
  }] : [])];
}

export function Guide() {
  const { slug } = useParams();
  const symptom = slug ? symptomBySlug.get(slug) : undefined;

  useSeo(pageMeta(slug ? `/guide/${slug}` : "/library"));

  if (!symptom) {
    return (
      <div className="page-narrow rd-missing">
        <h1 className="t-h1">{copy.guide.notTitle}</h1>
        <p className="muted rd-p">{copy.guide.notBody}</p>
        <Link to="/diagnose" className="btn btn-primary">
          {copy.guide.notCta}
        </Link>
      </div>
    );
  }

  const cat = categoryById.get(symptom.categoryId);
  /* An entitlement-free category hue: one inline hand-off for the whole article, so
     the rail, the numerals, the edges and the markers all read `--tone`. */
  const tone = { "--tone": cat?.accent ?? "var(--volt)" } as CSSProperties;
  /* The engine's unanswered ranking is `prior` alone, so a stable sort on it here is
     the same list the wizard opens with. Sort by anything else and the guide and the
     flow disagree about what is likely before the rider has answered a thing. */
  const ordered = [...symptom.causes].sort((a, b) => b.prior - a.prior);
  const checks = flowOf(symptom);
  const gallery = galleryOf(checks, ordered);
  const top = ordered[0];
  const firstCheck = checks[0];
  /* Only say the flow holds the stop-riding answers when the authored answers actually
     carry one. Two of the suspension paths have no stop, and a claim that outlives the
     data is exactly the sort of line this site cannot make. */
  const hasStop = symptom.questions.some((q) => q.answers.some((a) => a.stop));

  return (
    <article className="rd-guide rd-prose" style={tone}>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(symptom)).replace(/</g, "\\u003c") }}
      />

      <nav className="rd-crumb">
        <Link to="/library" className="rd-crumb-link">
          {copy.guide.backLibrary}
        </Link>
        <span aria-hidden className="rd-crumb-sep">
          /
        </span>
        <Link to="/library" className="rd-crumb-link rd-crumb-cat">
          {cat?.name}
        </Link>
        {symptom.urgent && (
          <span className="chip rd-flag">{copy.guide.flagUrgent}</span>
        )}
      </nav>

      <GlossHint />
      <ReadingProgress />

      <header className="rd-head">
        <h1 className="t-h1 rd-h1" data-morph={symptom.slug}>{symptom.guideTitle}</h1>
        <div className="rd-head-lede">
          {splitParagraphs(symptom.guideIntro, 62).map((chunk, i) => (
            <p key={i} className="rd-lede">
              {rich(chunk)}
            </p>
          ))}
        </div>
      </header>

      <div className="rd-shell">
        {/* -------------------------------------------------------- start here */}
        {top && (
          <div className="rd-part-a">
            <section className="panel rd-tone-panel rd-tone-panel--tight">
              <p className="t-kicker">{copy.guide.startTitle}</p>

              <p className="muted rd-label rd-section-label">{copy.guide.topSuspectLead}</p>
              <a href={`#cause-${top.id}`} className="rd-suspect-link">
                {top.name}
              </a>
              <p className="rd-suspect-sum">{rich(top.summary)}</p>
              <div className="rd-specs">
                <Field name={copy.guide.timeLabel} value={top.timeEst} />
                {top.costEstUsd ? <Field name={copy.guide.partsLabel} value={rangeText(top.costEstUsd)} nowrap /> : null}
              </div>

              {firstCheck && (
                <div className="rd-first-check">
                  <p className="muted rd-label">{copy.guide.firstCheckLead}</p>
                  <a href={`#check-${firstCheck.id}`} className="rd-first-check-link">
                    <span className="rd-num rd-first-check-num">1</span>
                    <span className="rd-first-check-text">{firstCheck.prompt}</span>
                  </a>
                </div>
              )}

              <div className="rd-inline-cta">
                <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary">
                  {copy.guide.runChecksBefore} {checks.length}
                  {copy.guide.runChecksAfter}
                </Link>
                <span className="muted rd-cta-note">{copy.guide.runChecksNote}</span>
              </div>

              <p className="muted rd-start-note">{copy.guide.startNote}</p>
            </section>
          </div>
        )}

        {/* ------------------------------------------------------------- rail */}
        {/*
          The rider's three questions, answered in one place that travels with the
          article: what it costs, how long it takes, whether they can do it themselves.
          Judgement words and figures only, all read off `top` - nothing here adds up
          or extrapolates. Hidden on paper, where "Start here" carries it.
        */}
        <aside className="rd-rail no-print" aria-label={copy.guide.startTitle}>
          {/* Below the rail breakpoint the summary would simply repeat the panel above
              it, so only the jump list survives - see `.rd-rail-top` in read.css. */}
          <div className="rd-rail-top">
            <p className="t-kicker">{copy.guide.startTitle}</p>
            {top ? (
              <>
                <p className="muted rd-label">{copy.guide.topSuspectLead}</p>
                <a href={`#cause-${top.id}`} className="rd-rail-suspect">
                  {top.name}
                </a>
                <div className="rd-rail-chips">
                  <SeverityChip severity={top.severity} />
                  <DiyChip level={top.diyLevel} />
                </div>
                <div className="rd-rail-figs">
                  <Field name={copy.guide.timeLabel} value={top.timeEst} />
                  {top.costEstUsd ? <Field name={copy.guide.partsLabel} value={rangeText(top.costEstUsd)} nowrap /> : null}
                </div>
              </>
            ) : null}
          </div>
          {/* Not a `nav`: the region already has a name, and there is no authored
              string to name a second landmark with. Links need no wrapper role. */}
          <div className="rd-rail-index">
            <a href="#suspects" className="rd-rail-link">
              {copy.guide.suspectsTitle}
            </a>
            <a href="#checks" className="rd-rail-link">
              {copy.guide.checksTitle}
            </a>
            <a href="#ranked" className="rd-rail-link">
              {copy.guide.rankedTitle}
            </a>
          </div>
        </aside>

        <div className="rd-part-b">
          <ServicePitch cause={top} />
          {/* ------------------------------------------------------- suspect table */}
          <section id="suspects" data-reveal className="prose-volt rd-section">
            <h2 className="rd-h2">{copy.guide.suspectsTitle}</h2>
            <p className="muted rd-suspects-note">{copy.guide.suspectsNote}</p>
            <div className="rd-suspects">
              {ordered.map((c, i) => (
                <a key={c.id} href={`#cause-${c.id}`} className="panel-flat rd-suspect-row">
                  <span className="rd-rank">{i + 1}</span>
                  <span className="rd-suspect-cell">
                    <span className="rd-suspect-name">{c.name}</span>
                    <span className="rd-suspect-meta">
                      <span className="muted rd-label">{priorWord(c.prior)}</span>
                      <Field name={copy.guide.timeLabel} value={c.timeEst} />
                      {c.costEstUsd ? <Field name={copy.guide.partsLabel} value={rangeText(c.costEstUsd)} nowrap /> : null}
                    </span>
                  </span>
                  <span aria-hidden className="muted rd-arrow">
                    →
                  </span>
                </a>
              ))}
            </div>
          </section>

          <FaultScene animation={symptom.animation} label={symptom.title} className="no-print" />

          {/* ------------------------------------------------------------- checks */}
          <section id="checks" data-reveal className="prose-volt rd-section">
            <h2 className="rd-h2">{copy.guide.checksTitle}</h2>
            <p className="muted rd-checks-note">{copy.guide.checksNote}</p>
            {checks.map((q, i) => (
              <CheckCard key={q.id} q={q} index={i} gallery={gallery} />
            ))}
          </section>

          {/* ----------------------------------------------------- the two exits */}
          <section className="panel rd-tone-panel rd-handoff">
            <p className="t-kicker">{copy.guide.handoffTitle}</p>
            <p className="rd-handoff-body">
              {copy.guide.handoffBefore} {checks.length} {copy.guide.handoffMid}
            </p>
            {hasStop && (
              <p className="muted rd-handoff-stops">{copy.guide.handoffStops}</p>
            )}
            <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary rd-handoff-cta">
              {copy.guide.handoffCta}
            </Link>
          </section>

          <p className="panel rd-help">
            <strong className="rd-help-title">{copy.guide.helpCta}</strong>
            <span className="muted rd-help-body">{copy.guide.helpBody}</span>
            <Link to="/service" className="btn btn-ghost rd-help-cta">
              {copy.guide.helpCtaLink}
            </Link>
          </p>

          {/* ------------------------------------------------------------ causes */}
          <section id="ranked" data-reveal className="prose-volt rd-section">
            <h2 className="rd-h2">{copy.guide.rankedTitle}</h2>
            {ordered.map((c, i) => (
              <CauseArticle key={c.id} cause={c} index={i} symptomId={symptom.id} gallery={gallery} />
            ))}
          </section>

          <div className="rd-inline-cta rd-cta-end">
            <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary">
              {copy.guide.runChecksBefore} {checks.length}
              {copy.guide.runChecksAfter}
            </Link>
            <span className="muted rd-cta-note">{copy.guide.runChecksNote}</span>
          </div>

          <section data-reveal className="rd-form">
            <LeadForm
              symptomId={symptom.id}
              suspectId={top?.id}
              context={`Reading guide: ${symptom.title}`}
            />
          </section>

          <section data-reveal className="rd-section">
            <h2 className="t-kicker rd-more-kicker">{copy.guide.otherBefore} {cat?.name.toLowerCase()} {copy.guide.otherAfter}</h2>
            <div className="rd-more">
              {symptoms
                .filter((s) => s.categoryId === symptom.categoryId && s.id !== symptom.id)
                .map((s) => (
                  <Link key={s.id} to={`/guide/${s.slug}`} className="panel-flat rd-more-link">
                    {s.title}
                  </Link>
                ))}
            </div>
            <Link to="/library" className="btn btn-ghost rd-library-cta">
              {copy.guide.libraryCta}
            </Link>
          </section>
        </div>
      </div>
    </article>
  );
}
