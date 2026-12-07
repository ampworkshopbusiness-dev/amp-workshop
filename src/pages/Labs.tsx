import { Link, useSearchParams } from "react-router-dom";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { LABS, LabTabs, labCopy, labId } from "../components/interactive/LabTabs";
import type { LabId } from "../components/interactive/LabTabs";
import { copy } from "../data/copy";
import type { AnimationKey, PartRef } from "../data/types";
import { PartLinkRow } from "../components/money/Parts";
import { LimitLab } from "../components/interactive/LimitLab";
import { SpeedLab } from "../components/interactive/SpeedLab";
import { PackLab } from "../components/interactive/PackLab";
import { BuildLab } from "../components/interactive/BuildLab";
import { TuningLab } from "../components/interactive/TuningLab";
import { ModsLab } from "../components/interactive/ModsLab";
import { Scene } from "../components/anim/Scene";
import { Prose } from "../components/ui/Prose";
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

const toneOf = (id: LabId) => LABS.find((l) => l.id === id)?.tone;

/**
 * A named animation box: the lab's short label, the drawing, then what it is and what it
 * shows - in that order, because the label is what tells you which experiment you are about
 * to watch.
 *
 * This is the one place on the site where a scene sits above the words that name it.
 * Everywhere else - the symptom cards, the guides, the home strips - the drawing follows its
 * heading, because those are read top-down and the picture answers a question the reader has
 * already asked. A lab box is the other thing: a figure with a caption, so it is labelled
 * before it moves.
 */
function LabBox({ id, animation, fault, label, rig, maxWidth }: { id: LabId; animation: AnimationKey; fault?: string; label: string; rig?: import("../components/anim/types").BuildRigSpec; maxWidth?: number }) {
  const c = labCopy(id);
  return (
    <div className="panel-flat" style={{ padding: 14, display: "grid", gap: 10, alignItems: "start" }}>
      <p className="t-kicker" style={{ margin: 0, color: toneOf(id) }}>
        {c.label}
      </p>
      <Scene animation={animation} fault={fault} label={label} rig={rig} maxWidth={maxWidth} />
      <h3 className="t-h3" style={{ margin: 0 }}>
        {c.name}
      </h3>
      <p className="t-sm" style={{ margin: 0, maxWidth: "none" }}>
        {c.blurb}
      </p>
    </div>
  );
}

/**
 * The other three, from inside one.
 *
 * A `<details>` and not a modal: the service FAQ already uses one, it needs no focus trap and
 * no new script, and on a phone a reader gets the browser's own open and back-out. A modal
 * would have been sixty lines of code to arrive at the same behaviour, and would have covered
 * the very numbers the reader was comparing.
 */
function LabList({ current }: { current: LabId }) {
  return (
    <details className="panel-flat" style={{ padding: "11px 15px" }}>
      <summary style={{ cursor: "pointer", fontSize: 14.5, fontWeight: 640, lineHeight: 1.45 }}>{copy.labs.listCta}</summary>
      <ul className="list" style={{ margin: "11px 0 0", maxWidth: "none" }}>
        {LABS.map((l) => (
          <li key={l.id}>
            {l.id === current ? (
              /* The lab you are standing in is named, not linked - a link to here from here
                  is a reload that looks like nothing happened. */
              <span style={{ color: l.tone, fontWeight: 640 }}>{labCopy(l.id).label}</span>
            ) : (
              <Link to={`/labs?lab=${l.id}`} style={{ color: l.tone, fontWeight: 640 }}>
                {labCopy(l.id).label}
              </Link>
            )}
            <span className="muted"> - {labCopy(l.id).name}</span>
            <p className="t-sm" style={{ margin: "3px 0 0", maxWidth: "none" }}>
              {labCopy(l.id).blurb}
            </p>
          </li>
        ))}
      </ul>
    </details>
  );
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
          <LabBox id="limits" animation="current-limits" fault="both" label={copy.labs.limits.sceneLabel} />
        </div>
        <Prose text={copy.labs.limits.disclaimer} className="t-meta" />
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
          <div style={{ display: "grid", gap: 12 }}>
            <LabBox id="speed" animation="throttle-twist" label={copy.labs.speed.sceneLabel} />
            <div className="panel-flat" style={{ padding: 16, display: "grid", gap: 9 }}>
              <h3 className="t-kicker">{copy.labs.speed.factorsTitle}</h3>
              <ul className="list" style={{ margin: 0, maxWidth: "none" }}>
                {copy.labs.speed.factors.map((f) => (
                  <li key={f}>{rich(f)}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <Prose text={copy.labs.speed.disclaimer} className="t-meta" />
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
          <LabBox id="packs" animation="battery-pack" fault="deep-discharge" label={copy.labs.packs.sceneLabel} />
        </div>
        <Prose text={copy.labs.packs.disclaimer} className="t-meta" />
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
          <LabBox id="build" animation="voltage-sag" fault="battery-capped" label={copy.labs.build.sceneLabel} />
        </div>
        <Prose text={copy.labs.build.disclaimer} className="t-meta" />
      </After>
    </>
  );
}

function TuningTab() {
  return (
    <>
      <TuningLab />
      <After>
        <div>
          <h2 className="t-h2">{copy.labs.tuning.h2}</h2>
          <p className="t-body">{rich(copy.labs.tuning.body)}</p>
          <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
            <Link to="/diagnose?s=controller-config" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
              {copy.labs.tuning.ctaPrimary}
            </Link>
            <Link to="/labs?lab=limits" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
              {copy.labs.tuning.ctaGhost}
            </Link>
          </div>
        </div>
        <Prose text={copy.labs.tuning.disclaimer} className="t-meta" />
      </After>
    </>
  );
}

function ModsTab() {
  return (
    <>
      <LabBox
        id="mods"
        animation="build-rig"
        label={copy.labs.mods.sceneLabel}
        maxWidth={320}
        rig={{
          body: "moto",
          tireDiameterIn: 26,
          wattHours: 600,
          volts: 48,
          motorWatts: 750,
          travelMm: 80,
          rearTravelMm: 60,
          rearShock: true,
          controllerAmps: 25,
        }}
      />
      <ModsLab />
      <After>
        <div>
          <h2 className="t-h2">{copy.labs.mods.h2}</h2>
          <p className="t-body">{rich(copy.labs.mods.body)}</p>
          <div style={{ display: "flex", gap: 10, marginTop: 15, flexWrap: "wrap" }}>
            <Link to="/diagnose?s=controller-config" className="btn btn-primary" style={{ padding: "11px 17px", fontSize: 14 }}>
              {copy.labs.mods.ctaPrimary}
            </Link>
            <Link to="/labs?lab=limits" className="btn btn-ghost" style={{ padding: "11px 17px", fontSize: 14 }}>
              {copy.labs.mods.ctaGhost}
            </Link>
          </div>
        </div>
        <Prose text={copy.labs.mods.disclaimer} className="t-meta" />
      </After>
    </>
  );
}

const PANELS: Record<string, () => ReactElement> = {
  limits: LimitsTab,
  speed: SpeedTab,
  packs: PacksTab,
  build: BuildTab,
  tuning: TuningTab,
  mods: ModsTab,
};

/**
 * What each chooser card previews, keyed by lab id.
 *
 * These are the drawings the open labs use, so a card can only show a reader something
 * they actually meet when they open it. The build card is the one exception: it shows the
 * wrench rather than the pack curve, because assembling a build is the part a drawing can
 * show. The speed lab used to borrow the display mockup; it has its own scene now.
 */
const PREVIEWS: Record<string, { animation: AnimationKey; fault?: string; label: string; rig?: import("../components/anim/types").BuildRigSpec }> = {
  limits: { animation: "current-limits", fault: "both", label: copy.labs.limits.sceneLabel },
  speed: { animation: "throttle-twist", label: copy.labs.speed.sceneLabel },
  packs: { animation: "battery-pack", fault: "deep-discharge", label: copy.labs.packs.sceneLabel },
  build: { animation: "axle-socket", label: copy.labs.build.workLabel },
  tuning: { animation: "tune-gears", label: copy.labs.tuning.sceneLabel },
  mods: {
    animation: "build-rig",
    label: copy.labs.mods.sceneLabel,
    rig: {
      body: "moto",
      tireDiameterIn: 26,
      wattHours: 600,
      volts: 48,
      motorWatts: 750,
      travelMm: 80,
      rearTravelMm: 60,
      rearShock: true,
      controllerAmps: 25,
    },
  },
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
          {/* Two across, not four: a strip of four previews makes every card unreadable
              on a phone and shrinks the art to a stamp on a laptop. */}
          <div className="amp-labs-grid">
            {LABS.map((l) => (
              <article key={l.id} className="card-tint stack stack-2">
                <p className="t-kicker" style={{ margin: 0, color: l.tone }}>
                  {labCopy(l.id).label}
                </p>
                <Scene
                  animation={PREVIEWS[l.id].animation}
                  fault={PREVIEWS[l.id].fault}
                  rig={PREVIEWS[l.id].rig}
                  bare
                  label={`${copy.labs.thumbBefore}${PREVIEWS[l.id].label}`}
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
          {/* The blurb that used to print here is now inside the box under the drawing, so
              the same sentence is not on the page twice. */}
          <LabList current={active} />
          <Panel key={active} />
          {/*
           * The bench tools and parts the lab just told you about. Hover previews carry
           * the why and the before-you-order check; the searches stay generic so the
           * listings can churn without the links rotting.
           */}
          {LAB_SHOP[active] && (
            <section className="stack stack-2">
              <span className="t-kicker" style={{ "--tone": "var(--rose)" } as CSSProperties}>
                {copy.labs.shopTitle}
              </span>
              <div style={{ display: "grid", gap: 7 }}>
                {LAB_SHOP[active].map((row) => (
                  <PartLinkRow key={row.part.name} part={row.part} categoryId={row.category} />
                ))}
              </div>
              <p className="t-meta">{copy.parts.disclosure}</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** One or two honest placements per lab, tied to what the lab just reasoned about. */
const LAB_SHOP: Record<LabId, { category: string; part: PartRef }[]> = {
  limits: [
    {
      category: "electrical",
      part: {
        name: "Multimeter with DC range",
        why: "The lab argues in volts and amps; the meter is how those numbers meet your bike.",
        beforeBuying: "Auto-ranging, DC volts past 100V, and test leads that reach inside a deck.",
        search: "digital multimeter auto ranging DC voltage backlight",
        estCostUsd: [12, 45],
      },
    },
  ],
  speed: [],
  packs: [
    {
      category: "electrical",
      part: {
        name: "Multimeter with DC range",
        why: "Pack math turns into a pack verdict only when the cells are measured.",
        beforeBuying: "Auto-ranging with DC volts past 100V; a resistance range helps find the dud group.",
        search: "digital multimeter auto ranging DC voltage backlight",
        estCostUsd: [12, 45],
      },
    },
    {
      category: "battery",
      part: {
        name: "Charger matched to the pack's chemistry and voltage",
        why: "Most 'dead' packs are a charger with the wrong voltage curve or a plug that no longer seats.",
        beforeBuying:
          "Match chemistry (li-ion/lifepo4), nominal voltage, and the charge port - and check the pack's own label rather than the bike's marketing.",
        search: "ebike lithium battery charger 54.6V 13S",
        estCostUsd: [25, 70],
      },
    },
  ],
  build: [
    {
      category: "motor",
      part: {
        name: "Hub motor kit, matched to the dropouts",
        why: "The builder's number one lesson is that the motor has to fit the frame before it fits the dream.",
        beforeBuying: "Rear dropout width (135 mm is the common rear), rim and spoke count, and whether your controller can feed it.",
        search: "ebike rear hub motor kit 1000W with controller",
        estCostUsd: [120, 400],
      },
    },
    {
      category: "controller",
      part: {
        name: "Controller matched to the motor's current draw",
        why: "The builder pairs them for a reason: an under-fed motor derates, an over-fed one cooks.",
        beforeBuying: "Voltage, phase-current rating, and the connector family on your harness.",
        search: "ebike brushless motor controller 48V replacement waterproof",
        estCostUsd: [35, 160],
      },
    },
  ],
  tuning: [
    {
      category: "controller",
      part: {
        name: "Controller programming cable",
        why: "The first chip on that lab is a setting, and a setting needs the cable and the laptop to change.",
        beforeBuying:
          "Match the connector on your own box - the 3-pin program lead on a BBS02 is not the plug a display harness uses - and check the software runs on the computer you have.",
        search: "bafang bbs02 bbshd controller programming cable",
        estCostUsd: [8, 25],
      },
    },
    {
      category: "drivetrain",
      part: {
        name: "Chain whip and cassette lockring tool",
        why: "Gearing is the cheapest speed on the list, and at home it is a cog change before it is a wheel build.",
        beforeBuying:
          "Find out whether the rear is a freewheel or a cassette first - the removal tool is different, and the wrong one rounds off the notches.",
        search: "bike chain whip cassette lockring tool kit",
        estCostUsd: [14, 45],
      },
    },
  ],
  mods: [
    {
      category: "electrical",
      part: {
        name: "Infrared thermometer",
        why: "The mods lab argues in temperature rise; the thermometer is how you check whether the motor is actually running hotter.",
        beforeBuying: "Emissivity adjustable, -50 to 380 C range, and a laser pointer that shows where you are aiming.",
        search: "infrared thermometer gun non contact adjustable emissivity",
        estCostUsd: [15, 40],
      },
    },
  ],
};
