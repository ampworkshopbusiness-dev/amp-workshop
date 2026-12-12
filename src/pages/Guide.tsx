import { Link, useParams } from "react-router-dom";
import type { CSSProperties } from "react";
import { categoryById, symptomBySlug, symptoms } from "../data";
import { copy } from "../data/copy";
import { Scene, sceneFault } from "../components/anim/Scene";
import { Photo } from "../components/ui/Photo";
import { Disclosure, PartsList, rangeText } from "../components/money/Parts";
import { DiyChip, SeverityChip } from "../components/ui/Badge";
import { plain, rich, splitParagraphs } from "../components/ui/Rich";
import { PremiumGate } from "../components/money/PremiumGate";
import { GlossHint, ReadingProgress } from "../components/ui/ReadingAids";
import { LeadForm } from "../components/money/LeadForm";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { absolute } from "../config/seo";

/**
 * HowTo + Article structured data. Worth having before any advertising: it's the
 * difference between a plain search result and one that shows the step count.
 * Steps come from the authored flow, so they can't drift from what's on the page.
 */
function jsonLd(symptom: NonNullable<ReturnType<typeof symptomBySlug.get>>) {
  const flow = (symptom.flow?.length ? symptom.flow : symptom.questions.map((q) => q.id))
    .map((id) => symptom.questions.find((q) => q.id === id))
    .filter((q): q is NonNullable<typeof q> => !!q);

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
  const ordered = [...symptom.causes].sort((a, b) => b.prior - a.prior);

  return (
    <article className="page-narrow">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(symptom)).replace(/</g, "\\u003c") }}
      />
      <nav style={{ marginBottom: 18 }}>
        <Link to="/library" className="muted" style={{ fontSize: 13, textDecoration: "none" }}>
          {copy.guide.backLibrary}
        </Link>
        <span className="muted" style={{ fontSize: 13, margin: "0 8px" }}>
          /
        </span>
        <Link to="/library" className="muted" style={{ fontSize: 13, textDecoration: "none", color: cat?.accent }}>
          {cat?.name}
        </Link>
      </nav>

      <GlossHint />
      <ReadingProgress />
      <p
        className="panel aw-rise"
        style={{
          padding: "12px 15px",
          marginBottom: 16,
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

      <header>
        <h1 className="t-h1">{symptom.guideTitle}</h1>
        <div style={{ marginTop: 16 }}>
          {splitParagraphs(symptom.guideIntro, 62).map((chunk, i) => (
            <p key={i} className="lead" style={{ margin: i === 0 ? 0 : "14px 0 0" }}>
              {rich(chunk)}
            </p>
          ))}
        </div>
        <div style={{ display: "flex", gap: 12, marginTop: 20, flexWrap: "wrap", alignItems: "center" }}>
          <Link to={`/diagnose?s=${symptom.id}`} className="btn btn-primary">
            {copy.guide.runChecksBefore} {symptom.questions.length}
            {copy.guide.runChecksAfter}
          </Link>
          <span className="muted" style={{ fontSize: 13.5, maxWidth: 300, lineHeight: 1.5 }}>
            {copy.guide.runChecksNote}
          </span>
        </div>
      </header>

      <Scene animation={symptom.animation} label={symptom.title} className="no-print" />

      <section data-reveal className="prose-volt" style={{ marginTop: 36 }}>
        <h2>{copy.guide.checksTitle}</h2>
        <p className="muted" style={{ fontSize: 14.5 }}>
          {copy.guide.checksNote}
        </p>
        {symptom.questions.map((q, i) => (
          <div key={q.id} className="panel-flat" style={{ padding: "16px 18px", margin: "0 0 14px" }}>
            <div style={{ display: "flex", gap: 11, alignItems: "baseline" }}>
              <span
                style={{
                  fontFamily: "var(--font-mono)",
                  fontSize: 12.5,
                  fontWeight: 600,
                  color: cat?.accent,
                  minWidth: 16,
                }}
              >
                {i + 1}
              </span>
              <h3 style={{ margin: 0, fontSize: 16.5, fontWeight: 700, lineHeight: 1.35 }}>{q.prompt}</h3>
            </div>
            <div style={{ margin: "9px 0 0 27px" }}>
              {splitParagraphs(q.why).map((chunk, j) => (
                <p
                  key={j}
                  style={{
                    fontSize: 15,
                    lineHeight: 1.72,
                    margin: j === 0 ? 0 : "10px 0 0",
                    color: "var(--text-2)",
                    maxWidth: "68ch",
                  }}
                >
                  {rich(chunk)}
                </p>
              ))}
              {q.image && (
                <div style={{ marginTop: 13 }}>
                  <Photo image={q.image} />
                </div>
              )}
              {q.steps && (
                <ul className="mk" style={{ margin: "12px 0 0", paddingLeft: 21, fontSize: 14.8, lineHeight: 1.7, color: "var(--text-2)" }}>
                  {q.steps.map((s, j) => (
                    <li key={j} style={{ marginBottom: 8 }}>
                      {rich(s, { lead: true })}
                    </li>
                  ))}
                </ul>
              )}
              {q.safety && (
                <p
                  style={{
                    fontSize: 14,
                    color: "var(--warn-soft)",
                    margin: "13px 0 0",
                    lineHeight: 1.6,
                    padding: "9px 12px",
                    borderRadius: 10,
                    background: "color-mix(in oklab, var(--warn) 9%, transparent)",
                    border: "1px solid color-mix(in oklab, var(--warn) 26%, transparent)",
                  }}
                >
                  <b>{copy.guide.carefulLead}</b> {rich(q.safety)}
                </p>
              )}
            </div>
          </div>
        ))}
      </section>

      <section data-reveal className="prose-volt" style={{ marginTop: 40 }}>
        <h2>{copy.guide.rankedTitle}</h2>
        {ordered.map((c, i) => (
          <div
            key={c.id}
            style={
              i === 0
                ? { marginBottom: 34 }
                : { marginBottom: 34, paddingTop: 30, borderTop: "1px solid var(--line-soft)" }
            }
          >
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 11 }}>
              <SeverityChip severity={c.severity} />
              <DiyChip level={c.diyLevel} />
              <span className="chip">{rangeText(c.costEstUsd)}</span>
            </div>
            <h3 className="t-h3" style={{ margin: "0 0 8px" }}>{c.name}</h3>
            <p className="t-body" style={{ color: "var(--text)", fontWeight: 600 }}>{rich(c.summary)}</p>
            {splitParagraphs(c.explanation).map((chunk, j) => (
              <p key={j}>{rich(chunk)}</p>
            ))}
            {(c.animation || c.image) && (
              <div
                className="no-print"
                style={{
                  display: "grid",
                  gap: 12,
                  gridTemplateColumns: c.animation && c.image ? "repeat(auto-fit, minmax(250px, 1fr))" : "minmax(0, 1fr)",
                  margin: "12px 0",
                }}
              >
                {c.animation && <Scene animation={c.animation} fault={sceneFault(c.id)} label={c.name} compact />}
                {c.image && <Photo image={c.image} />}
              </div>
            )}
            {c.fix?.steps.length ? (
              <>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    letterSpacing: "0.09em",
                    textTransform: "uppercase",
                    color: "var(--muted)",
                    margin: "22px 0 8px",
                  }}
                >
                  {copy.guide.fixTitle}
                </div>
                <ol className="mk">
                  {c.fix.steps.map((s, i) => (
                    <li key={i}>
                      <b>{s.title}.</b> {rich(s.body)}
                      {s.image ? <Photo image={s.image} compact /> : null}
                      {s.torque ? (
                        <>
                          {" "}
                          <code>{s.torque}</code>
                        </>
                      ) : null}
                      {s.caution ? (
                        <span style={{ display: "block", marginTop: 6, fontSize: 14.5, color: "var(--warn-soft)" }}>
                          <b>{copy.guide.carefulLead}</b> {rich(s.caution)}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </>
            ) : null}
            {c.fix?.parts.length ? (
              <>
                <Disclosure />
                <PartsList parts={c.fix.parts} />
              </>
            ) : null}
            {c.premium && (
              <div style={{ marginTop: 14 }}>
                <PremiumGate
                  title={`${c.name} - ${copy.gate.titleAfter}`}
                  blurb={copy.guide.gateBlurb}
                />
              </div>
            )}
            {c.escalate && (
              <p
                style={{
                  fontSize: 14.5,
                  color: "var(--warn-soft)",
                  lineHeight: 1.65,
                  marginTop: 18,
                  padding: "11px 14px",
                  borderRadius: 12,
                  background: "color-mix(in oklab, var(--warn) 8%, transparent)",
                  border: "1px solid color-mix(in oklab, var(--warn) 24%, transparent)",
                  maxWidth: "68ch",
                }}
              >
                <b>{copy.guide.escalateLead} </b>
                {rich(c.escalate)}
              </p>
            )}
          </div>
        ))}
      </section>

      <section data-reveal style={{ marginTop: 20 }}>
        <LeadForm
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
                style={{ padding: "12px 14px", textDecoration: "none", color: "var(--text)", fontSize: 13.8, lineHeight: 1.5 }}
              >
                {s.title}
              </Link>
            ))}
        </div>
      </section>
    </article>
  );
}
