import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { categories, coverage, symptomsOf } from "../data";
import { codeGroups } from "../data/codes";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

export function Library() {
  useSeo(pageMeta("/library"));
  const built = categories.filter((c) => symptomsOf(c.id).length > 0);

  return (
    <div className="page">
      <header className="stack stack-2" style={{ maxWidth: 680, marginBottom: 20 }}>
        <h1 className="t-page">{copy.library.h1}</h1>
        <p className="t-lead">
          {coverage.symptoms} {copy.library.ledeAfterFirst} {coverage.questions}{" "}
          {copy.library.ledeAfterSecond} {coverage.causes} {copy.library.ledeAfter}
        </p>
      </header>

      <nav aria-label="Categories" className="tabbox" style={{ marginBottom: 26 }}>
        {built.map((c) => (
          <a
            key={c.id}
            href={`#${c.id}`}
            className="tab"
            style={{ "--tone": c.accent } as CSSProperties}
          >
            <span className="tab-dot" aria-hidden />
            {c.name}
            <span className="tab-count">{symptomsOf(c.id).length}</span>
          </a>
        ))}
      </nav>

      <div style={{ display: "grid", gap: 30 }}>
        {/*
          The jump strip above is anchors to groups on this page, so the code library does
          not belong in it: a link off the page wearing the same box would read as another
          category of symptom. It gets a block of its own, first in the reading order, for
          the reason `copy.library.codesBanner` states. Both figures come from the data -
          `coverage.codes` is what `/codes` lists and `codeGroups.length` is the same count
          that page's "code formats" chip prints - so neither can drift from the reference
          it is advertising. The whole banner is one `<Link>` rather than a clickable div,
          so it takes a single tab stop and the sheet's own focus ring.
        */}
        <Link
          to="/codes"
          className="panel"
          style={{
            display: "grid",
            gap: 13,
            padding: "18px 20px",
            color: "var(--text)",
            textDecoration: "none",
            background: "color-mix(in oklab, var(--warn) 7%, var(--panel))",
            /* A flat bar down the leading edge, in the colour `/codes` wears everywhere:
               weight without a shadow or a glow. */
            boxShadow: "inset 3px 0 0 var(--warn)",
          }}
        >
          <span className="t-kicker" style={{ "--tone": "var(--warn)" } as CSSProperties}>
            {copy.library.codesBanner.kicker}
          </span>
          <strong className="t-h2" style={{ color: "var(--warn)" }}>
            {copy.library.codesBanner.h}
          </strong>
          <p className="t-sm" style={{ margin: 0 }}>
            {copy.library.codesBanner.blurb}
          </p>
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 10,
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
              <span className="chip t-num" style={{ color: "var(--warn)" }}>
                {coverage.codes} {copy.library.codesBanner.codesCount}
              </span>
              <span className="chip t-num">
                {codeGroups.length} {copy.library.codesBanner.brandsCount}
              </span>
            </div>
            <span className="btn btn-primary" style={{ padding: "9px 15px", fontSize: 14 }}>
              {copy.library.codesBanner.cta}
              <span aria-hidden>→</span>
            </span>
          </div>
        </Link>

        {built.map((cat) => (
          <section key={cat.id} id={cat.id} style={{ scrollMarginTop: 90 }}>
            <div
              style={{
                display: "grid",
                gap: 18,
                gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                alignItems: "start",
              }}
            >
              <div className="panel" style={{ padding: 16, display: "grid", gap: 12 }}>
                {/* Same order as the home page's category cards: the name and what it
                    covers first, the picture underneath it. */}
                <div>
                  <h2 className="t-h3" style={{ color: cat.accent }}>{cat.name}</h2>
                  <p className="t-sm" style={{ margin: "7px 0 0", color: "var(--muted)" }}>
                    {cat.tagline}
                  </p>
                </div>
                <Scene animation={cat.animation} label={cat.name} compact />
              </div>
              <div style={{ display: "grid", gap: 10 }}>
                {symptomsOf(cat.id).map((s) => (
                  <div key={s.id} className="panel" style={{ padding: 15 }}>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 7 }}>
                      {s.common && <span className="chip" style={{ color: cat.accent }}>{copy.library.chipCommon}</span>}
                      {s.urgent && <span className="chip" style={{ color: "var(--danger)" }}>{copy.library.chipUrgent}</span>}
                      <span className="muted" style={{ fontSize: 12, fontFamily: "var(--font-mono)" }}>
                        {s.questions.length} {copy.library.checksCount}
                      </span>
                    </div>
                    <h3 className="t-h3">{s.title}</h3>
                    <p className="t-sm" style={{ margin: "8px 0 13px" }}>
                      {rich(s.blurb)}
                    </p>
                    <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
                      <Link to={`/diagnose?s=${s.id}`} className="btn btn-primary" style={{ padding: "9px 15px", fontSize: 14 }}>
                        {copy.library.walkCta}
                      </Link>
                      <Link to={`/guide/${s.slug}`} className="btn btn-ghost" style={{ padding: "9px 15px", fontSize: 14 }}>
                        {copy.library.readCta}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>
        ))}
      </div>

      <p className="t-body" style={{ marginTop: 34 }}>
        {copy.library.footerNote}
      </p>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="page-narrow" style={{ textAlign: "center", paddingTop: 80 }}>
      <h1 className="t-h1">{copy.notFound.h1}</h1>
      <p className="muted" style={{ fontSize: 15, lineHeight: 1.7 }}>
        {copy.notFound.body}
      </p>
      <Link to="/library" className="btn btn-primary" style={{ marginTop: 18 }}>
        {copy.notFound.cta}
      </Link>
    </div>
  );
}
