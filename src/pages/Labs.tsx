import { Link, useSearchParams } from "react-router-dom";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { LABS, LabTabs, labCopy, labId } from "../components/interactive/LabTabs";
import { copy } from "../data/copy";
import type { AnimationKey } from "../data/types";
import { LimitLab } from "../components/interactive/LimitLab";
import { SpeedLab } from "../components/interactive/SpeedLab";
import { PackLab } from "../components/interactive/PackLab";
import { BuildLab } from "../components/interactive/BuildLab";
import { Scene } from "../components/anim/Scene";
import { rich } from "../components/ui/Rich";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";

/**
 * The labs, one page, one tab strip.
 *
 * Each tab keeps the prose that used to sit under its own route: the model is
 * deliberately rough, and the paragraph that says *how* it is rough has to travel
 * with it. A tab that loses its disclaimer is a tab that starts making claims.
 */
function After({ children }: { children: ReactNode }) {
  return <section style={{ display: "grid", gap: 14 }}>{children}</section>;
}

function LimitsTab() {
  return (
    <>
      <LimitLab />
      <After>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", alignItems: "start" }}>
          <div>
            <h2 className="t-h2">{copy.labs.limits.h2}</h2>
            <p className="t-body">{rich(copy.labs.limits.body)}</p>
            <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
              <Link to="/diagnose?s=controller-config" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.limits.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=vooc-no-connect" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.limits.ctaGhost}
              </Link>
            </div>
          </div>
          <Scene animation="current-limits" fault="both" label={copy.labs.limits.sceneLabel} />
        </div>
        <p className="t-meta">{rich(copy.labs.limits.disclaimer)}</p>
      </After>
    </>
  );
}

function SpeedTab() {
  return (
    <>
      <SpeedLab />
      <After>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", alignItems: "start" }}>
          <div>
            <h2 className="t-h2">{copy.labs.speed.h2}</h2>
            <p className="t-body">{rich(copy.labs.speed.body)}</p>
            <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
              <Link to="/diagnose?s=controller-config" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.speed.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=range-collapse" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.speed.ctaGhost}
              </Link>
            </div>
          </div>
          <div className="panel-flat" style={{ padding: 16, display: "grid", gap: 9 }}>
            <h3 className="t-kicker">{copy.labs.speed.factorsTitle}</h3>
            <ul className="list" style={{ margin: 0, maxWidth: "none" }}>
              {copy.labs.speed.factors.map((f) => (
                <li key={f}>{rich(f)}</li>
              ))}
            </ul>
          </div>
        </div>
        <p className="t-meta">{rich(copy.labs.speed.disclaimer)}</p>
      </After>
    </>
  );
}

function PacksTab() {
  return (
    <>
      <PackLab />
      <After>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", alignItems: "start" }}>
          <div>
            <h2 className="t-h2">{copy.labs.packs.h2}</h2>
            <p className="t-body">{rich(copy.labs.packs.body)}</p>
            <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
              <Link to="/diagnose?s=range-collapse" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.packs.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=wont-charge" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.packs.ctaGhost}
              </Link>
            </div>
          </div>
          <Scene animation="battery-pack" fault="deep-discharge" label={copy.labs.packs.sceneLabel} />
        </div>
        <p className="t-meta">{rich(copy.labs.packs.disclaimer)}</p>
      </After>
    </>
  );
}

function BuildTab() {
  return (
    <>
      <BuildLab />
      <After>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(270px, 1fr))", alignItems: "start" }}>
          <div>
            <h2 className="t-h2">{copy.labs.build.h2}</h2>
            <p className="t-body">{rich(copy.labs.build.body)}</p>
            <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
              <Link to="/diagnose?s=range-collapse" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.build.ctaPrimary}
              </Link>
              <Link to="/labs?lab=speed" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
                {copy.labs.build.ctaGhost}
              </Link>
            </div>
          </div>
          <Scene animation="voltage-sag" fault="battery-capped" label={copy.labs.build.sceneLabel} />
        </div>
        <p className="t-meta">{rich(copy.labs.build.disclaimer)}</p>
      </After>
    </>
  );
}

const PANELS: Record<string, () => ReactElement> = {
  limits: LimitsTab,
  speed: SpeedTab,
  packs: PacksTab,
  build: BuildTab,
};

/**
 * What each chooser card previews, keyed by lab id.
 *
 * These are the drawings the open labs already use, so a card can only show a
 * reader something they will actually meet when they open it. The speed lab had
 * no scene on its tab at all; this is the first place its display appears.
 */
const PREVIEWS: Record<
  string,
  { animation: AnimationKey; fault?: string; label: "limits" | "speed" | "packs" | "build" }
> = {
  limits: { animation: "current-limits", fault: "both", label: "limits" },
  speed: { animation: "display-mock", label: "speed" },
  packs: { animation: "battery-pack", fault: "deep-discharge", label: "packs" },
  build: { animation: "voltage-sag", fault: "battery-capped", label: "build" },
};

export function Labs() {
  useSeo(pageMeta("/labs"));
  const [params] = useSearchParams();
  const active = labId(params.get("lab"));
  const Panel = active ? PANELS[active] : null;

  return (
    <div className="page stack stack-4" style={{ paddingTop: 34 }}>
      <header className="stack stack-2">
        <h1 className="t-page">{copy.labs.h1}</h1>
        <p className="t-lead">{rich(copy.labs.lead)}</p>
        <p className="t-meta">{rich(copy.labs.meta)}</p>
      </header>

      <LabTabs current={active} />

      {!active && (
        <section className="stack stack-3">
          <h2 className="t-h2" style={{ color: "var(--muted)" }}>
            {copy.labs.chooseTitle}
          </h2>
          <div
            style={{
              display: "grid",
              gap: 14,
              gridTemplateColumns: "repeat(auto-fit, minmax(258px, 1fr))",
              alignItems: "start",
            }}
          >
            {LABS.map((l) => (
              <article key={l.id} className="card-tint stack stack-2">
                <Scene
                  animation={PREVIEWS[l.id].animation}
                  fault={PREVIEWS[l.id].fault}
                  bare
                  label={`${copy.labs.thumbBefore}${copy.labs[PREVIEWS[l.id].label].sceneLabel}`}
                />
                <h3 className="t-h3" style={{ color: l.tone }}>
                  {labCopy(l.id).name}
                </h3>
                <p className="t-sm" style={{ maxWidth: "none" }}>
                  {labCopy(l.id).blurb}
                </p>
                <div>
                  <Link to={`/labs?lab=${l.id}`} className="tab" style={{ "--tone": l.tone } as CSSProperties}>
                    {copy.labs.openCta}
                  </Link>
                </div>
              </article>
            ))}
          </div>
          <p className="t-meta">{rich(copy.labs.chooseNote)}</p>
        </section>
      )}

      {active && Panel && (
        <>
          <p className="t-meta" style={{ marginTop: -6 }}>
            {labCopy(active).blurb}
          </p>
          <Panel key={active} />
        </>
      )}
    </div>
  );
}
