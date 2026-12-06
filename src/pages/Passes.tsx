import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
import { symptoms } from "../data";
import { copy } from "../data/copy";
import { Scene } from "../components/anim/Scene";
import { useEntitlement } from "../components/money/PremiumGate";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

const premiumCauses = symptoms.flatMap((s) =>
  s.causes.filter((c) => c.premium).map((c) => ({ symptom: s, cause: c })),
);

/**
 * The tiers live in `copy.passes.tiers` so the owner can edit a price or a bullet the
 * same way they edit a sentence. Which one is the free tier is a rendering decision, not
 * wording - the free card gets the ghost button and the muted price - so it stays here,
 * by index. `copy.ts` asks that entries are added rather than reordered, which is what
 * makes an index safe to hang that on.
 */
const FREE_TIER = 0;

export function Passes() {
  const { unlocked, release } = useEntitlement();
  useSeo(pageMeta("/passes"));

  return (
    <div className="page">
      <header className="stack stack-2" style={{ maxWidth: 680, marginBottom: 24 }}>
        <h1 className="t-page">{copy.passes.h1}</h1>
        <p className="t-lead">{copy.passes.lead}</p>
      </header>

      <p className="warn-box" style={{ marginBottom: 24 }}>
        <b>{copy.passes.noticeLead} </b>
        {copy.passes.noticeBody}
      </p>

      <div style={{ display: "grid", gap: 13, gridTemplateColumns: "repeat(auto-fill, minmax(272px, 1fr))" }}>
        {copy.passes.tiers.map((t, i) => {
          const forever = i === FREE_TIER;
          return (
          <div key={t.name} className="card-tint" style={{ "--tint": t.tone, display: "grid", gap: 12 } as CSSProperties}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
              <h2 className="t-h3" style={{ color: t.tone }}>
                {t.name}
              </h2>
              <span className="t-num" style={{ fontSize: 14.5, color: forever ? "var(--muted)" : t.tone }}>
                {t.price}
              </span>
            </div>
            <p className="t-sm" style={{ margin: 0, maxWidth: "none" }}>
              {t.line}
            </p>
            <ul className="list" style={{ "--tone": t.tone, margin: 0, maxWidth: "none" } as CSSProperties}>
              {t.includes.map((item) => (
                <li key={item}>{item}</li>
              ))}
              {t.exclude.map((item) => (
                <li key={item} className="muted">
                  <span aria-hidden>{copy.passes.notWord} </span>
                  {item}
                </li>
              ))}
            </ul>
            <Link to={t.cta.to} className={forever ? "btn btn-ghost" : "btn btn-primary"} style={{ marginTop: "auto" }}>
              {t.cta.label}
            </Link>
          </div>
          );
        })}
      </div>

      <section style={{ marginTop: 42 }}>
        <h2 className="t-kicker" style={{ "--tone": "var(--warn)", marginBottom: 14 } as CSSProperties}>
          {copy.passes.premiumTitle}
        </h2>
        {!premiumCauses.length ? (
          <p className="t-sm">{copy.passes.premiumEmpty}</p>
        ) : (
          <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))" }}>
            {premiumCauses.map(({ symptom, cause }) => (
              <Link
                key={cause.id}
                to={`/guide/${symptom.slug}`}
                className="card-plain"
                style={{ textDecoration: "none", color: "var(--text)", display: "grid", gap: 7 }}
              >
                <span className="t-meta t-num">{symptom.title}</span>
                <strong className="t-h3">{cause.name}</strong>
                <span className="t-sm" style={{ color: "var(--muted)", margin: 0 }}>
                  {cause.summary}
                </span>
              </Link>
            ))}
          </div>
        )}
      </section>

      <section
        style={{
          marginTop: 40,
          marginBottom: 20,
          display: "grid",
          gap: 20,
          gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
          alignItems: "center",
        }}
      >
        <div className="stack stack-2">
          <h2 className="t-h2">{copy.passes.whyTitle}</h2>
          <p className="t-body">{copy.passes.whyBody}</p>
          {unlocked && (
            <div>
              <button className="btn btn-ghost" onClick={release} type="button">
                {copy.passes.clearUnlockCta}
              </button>
            </div>
          )}
        </div>
        <Scene animation="hub-motor" fault="gear-wear" label={copy.passes.sceneLabel} />
      </section>
    </div>
  );
}
