import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { categories, coverage, symptomsOf } from "../data";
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
        <Link to="/codes" className="tab" style={{ "--tone": "var(--warn)" } as CSSProperties}>
          <span className="tab-dot" aria-hidden />
          {copy.library.codesTab}
        </Link>
      </nav>

      <div style={{ display: "grid", gap: 30 }}>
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
