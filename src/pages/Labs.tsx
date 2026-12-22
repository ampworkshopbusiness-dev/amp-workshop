import { lazy, Suspense, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { LABS, LabTabs, labCopy, labId } from "../components/interactive/LabTabs";
import type { LabId } from "../components/interactive/LabTabs";
import { copy } from "../data/copy";
import type { AnimationKey, PartRef } from "../data/types";
import { PartLinkRow } from "../components/money/Parts";
import { LimitLab, LimitModels3D } from "../components/interactive/LimitLab";
import { SpeedLab } from "../components/interactive/SpeedLab";
import { PackLab } from "../components/interactive/PackLab";
import { BuildLab } from "../components/interactive/BuildLab";
import { TuningLab } from "../components/interactive/TuningLab";
import { ModsLab } from "../components/interactive/ModsLab";
import { STOCK_RIG } from "../components/anim/rig";
import { Scene } from "../components/anim/Scene";
import { Prose } from "../components/ui/Prose";
import { rich } from "../components/ui/Rich";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import { LabBookingCTA } from "../components/interactive/LabConversion";
import { BikeLab3D } from "../components/labs/BikeLab3D";
import { usePrefs } from "../lib/usePrefs";
import { slotLabel, useSavedBuild, useSavedBuildSlots, type SavedBuild, type SavedBuildSlot } from "../lib/savedBuild";
import type { BuildChoices } from "../lib/buildModel";

const RideYourSetup = lazy(() => import("../ride/RideYourSetup"));

/**
 * The labs, one page, one tab strip.
 *
 * Each tab keeps the prose that used to sit under its own route: the model is
 * deliberately rough, and the paragraph that says *how* it is rough has to travel
 * with it. A tab that loses its disclaimer is a tab that starts making claims.
 */
function After({ children }: { children: ReactNode }) {
  return <section className="lab-after">{children}</section>;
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
    <div className="panel-flat lab-figure" style={{ "--tone": toneOf(id) } as CSSProperties}>
      <p className="t-kicker lab-figure-kicker">{c.label}</p>
      <Scene animation={animation} fault={fault} label={label} rig={rig} maxWidth={maxWidth} />
      <h3 className="t-h3">{c.name}</h3>
      <p className="t-sm">{c.blurb}</p>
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
    <details className="panel-flat lab-list">
      <summary className="lab-list-summary">{copy.labs.listCta}</summary>
      <ul className="list">
        {LABS.map((l) => (
          <li key={l.id}>
            {l.id === current ? (
              /* The lab you are standing in is named, not linked - a link to here from here
                  is a reload that looks like nothing happened. */
              <span className="lab-current-name" style={{ color: l.tone }}>{labCopy(l.id).label}</span>
            ) : (
              <Link to={`/labs?lab=${l.id}`} className="lab-current-name" style={{ color: l.tone }}>
                {labCopy(l.id).label}
              </Link>
            )}
            <span className="muted"> - {labCopy(l.id).name}</span>
            <p className="t-sm lab-list-item">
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
      <LimitLab show3d />
      <After>
        <LimitModels3D />
        <div className="lab-grid">
          <div>
            <h2 className="t-h2">{copy.labs.limits.h2}</h2>
            <p className="t-body">{rich(copy.labs.limits.body)}</p>
            <div className="lab-cta-row">
              <Link to="/diagnose?s=controller-config" className="btn btn-primary">
                {copy.labs.limits.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=vooc-no-connect" className="btn btn-ghost">
                {copy.labs.limits.ctaGhost}
              </Link>
            </div>
          </div>
        </div>
        <Prose text={copy.labs.limits.disclaimer} className="t-meta" />
        <LabBookingCTA id="limits" />
      </After>
    </>
  );
}

function SpeedTab() {
  return (
    <>
      <SpeedLab />
      <After>
        <div className="lab-grid">
          <div>
            <h2 className="t-h2">{copy.labs.speed.h2}</h2>
            <p className="t-body">{rich(copy.labs.speed.body)}</p>
            <div className="lab-cta-row">
              <Link to="/diagnose?s=controller-config" className="btn btn-primary">
                {copy.labs.speed.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=range-collapse" className="btn btn-ghost">
                {copy.labs.speed.ctaGhost}
              </Link>
            </div>
          </div>
          <div className="lab-col">
            <LabBox id="speed" animation="throttle-twist" label={copy.labs.speed.sceneLabel} />
            <div className="panel-flat lab-figure">
              <h3 className="t-kicker">{copy.labs.speed.factorsTitle}</h3>
              <ul className="list">
                {copy.labs.speed.factors.map((f) => (
                  <li key={f}>{rich(f)}</li>
                ))}
              </ul>
            </div>
          </div>
        </div>
        <Prose text={copy.labs.speed.disclaimer} className="t-meta" />
        <LabBookingCTA id="speed" />
      </After>
    </>
  );
}

function PacksTab() {
  return (
    <>
      <PackLab />
      <After>
        <div className="lab-grid">
          <div>
            <h2 className="t-h2">{copy.labs.packs.h2}</h2>
            <p className="t-body">{rich(copy.labs.packs.body)}</p>
            <div className="lab-cta-row">
              <Link to="/diagnose?s=range-collapse" className="btn btn-primary">
                {copy.labs.packs.ctaPrimary}
              </Link>
              <Link to="/diagnose?s=wont-charge" className="btn btn-ghost">
                {copy.labs.packs.ctaGhost}
              </Link>
            </div>
          </div>
          <LabBox id="packs" animation="battery-pack" fault="deep-discharge" label={copy.labs.packs.sceneLabel} />
        </div>
        <Prose text={copy.labs.packs.disclaimer} className="t-meta" />
        <LabBookingCTA id="packs" />
      </After>
    </>
  );
}

function BuildTab() {
  return (
    <>
      <BuildLab />
      <After>
        <div className="lab-grid">
          <div>
            <h2 className="t-h2">{copy.labs.build.h2}</h2>
            <p className="t-body">{rich(copy.labs.build.body)}</p>
            <div className="lab-cta-row">
              <Link to="/diagnose?s=range-collapse" className="btn btn-primary">
                {copy.labs.build.ctaPrimary}
              </Link>
              <Link to="/labs?lab=speed" className="btn btn-ghost">
                {copy.labs.build.ctaGhost}
              </Link>
            </div>
          </div>
          <LabBox id="build" animation="voltage-sag" fault="battery-capped" label={copy.labs.build.sceneLabel} />
        </div>
        <Prose text={copy.labs.build.disclaimer} className="t-meta" />
        <LabBookingCTA id="build" />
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
          <div className="lab-cta-row">
            <Link to="/diagnose?s=controller-config" className="btn btn-primary">
              {copy.labs.tuning.ctaPrimary}
            </Link>
            <Link to="/labs?lab=limits" className="btn btn-ghost">
              {copy.labs.tuning.ctaGhost}
            </Link>
          </div>
        </div>
        <Prose text={copy.labs.tuning.disclaimer} className="t-meta" />
        <LabBookingCTA id="tuning" />
      </After>
    </>
  );
}

function ModsTab() {
  return (
    <>
      <ModsLab />
      <After>
        <div>
          <h2 className="t-h2">{copy.labs.mods.h2}</h2>
          <p className="t-body">{rich(copy.labs.mods.body)}</p>
          <div className="lab-cta-row">
            <Link to="/diagnose?s=controller-config" className="btn btn-primary">
              {copy.labs.mods.ctaPrimary}
            </Link>
            <Link to="/labs?lab=limits" className="btn btn-ghost">
              {copy.labs.mods.ctaGhost}
            </Link>
          </div>
        </div>
        <Prose text={copy.labs.mods.disclaimer} className="t-meta" />
        <LabBookingCTA id="mods" />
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
    rig: STOCK_RIG,
  },
};

/** The Ride Your Setup entry shown in the /labs overview card (BikeLab3D). */
function RideEntry({
  saved,
  slots,
  onLaunch,
}: {
  saved: SavedBuild;
  slots: SavedBuildSlot[];
  onLaunch: (choices: BuildChoices) => void;
}) {
  const playable = saved.hasBuild ? saved.choices : (slots[0]?.build.choices ?? null);
  if (!playable) {
    return (
      <div className="bikelab-ride-inner">
        <div className="bikelab-ride-copy">
          <span className="bikelab-ride-kicker">Playable game</span>
          <strong className="bikelab-ride-title">Ride Your Setup</strong>
          <p className="bikelab-ride-note">
            Build a bike first: set up a kit in Build a Bike, then come back and ride it here.
          </p>
        </div>
        <Link to="/labs?lab=build" className="btn btn-primary bikelab-ride-btn">
          Ride Your Setup - build a bike first
        </Link>
      </div>
    );
  }
  return (
    <div className="bikelab-ride-inner">
      <div className="bikelab-ride-copy">
        <span className="bikelab-ride-kicker">Playable game</span>
        <strong className="bikelab-ride-title">Ride Your Setup</strong>
        {saved.hasBuild ? (
          <p className="bikelab-ride-note">
            Current build: <b>{saved.summary}</b>
          </p>
        ) : (
          <p className="bikelab-ride-note">
            Saved build: <b>{slots[0].build.summary}</b>
          </p>
        )}
        {slots.length ? (
          <ul className="bikelab-ride-slots" aria-label="Saved builds">
            {slots.map((s) => (
              <li key={s.slot}>
                <button
                  type="button"
                  className="btn btn-ghost bikelab-ride-slot-btn"
                  onClick={() => onLaunch(s.build.choices)}
                >
                  Ride {slotLabel(s.slot)}: {s.build.summary}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <button type="button" className="btn btn-primary bikelab-ride-btn" onClick={() => onLaunch(playable)}>
        <span aria-hidden="true">&#9654;</span> Play Ride Your Setup
      </button>
    </div>
  );
}

export function Labs() {
  useSeo(pageMeta("/labs"));
  const prefs = usePrefs();
  const [params] = useSearchParams();
  const active = labId(params.get("lab"));
  const Panel = active ? PANELS[active] : null;
  const savedBuild = useSavedBuild();
  const savedSlots = useSavedBuildSlots();
  const [ridingChoices, setRidingChoices] = useState<BuildChoices | null>(null);

  return (
    <div className="page stack stack-4 lab-page">
      <header className="stack stack-2">
        <h1 className="t-page">{copy.labs.h1}</h1>
        {!active && <p className="t-lead">{rich(copy.labs.lead)}</p>}
        {!active && <p className="t-meta">{rich(copy.labs.meta)}</p>}
      </header>

      {/* Simulations landing banner only: individual lab pages keep their space for the lab. */}
      {!active && (
        <section className="stack stack-2" aria-label="3D e-bike simulator">
          <BikeLab3D
            quality={prefs.quality}
            choices={savedBuild.hasBuild ? savedBuild.choices : undefined}
            rideEntry={<RideEntry saved={savedBuild} slots={savedSlots} onLaunch={setRidingChoices} />}
          />
          <p className="t-meta lab-model-credit">
            Bike model:{" "}
            <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
              &ldquo;Electric off-road dirt bike&rdquo; by Macai140
            </a>
            , licensed under{" "}
            <a href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">
              CC BY 4.0
            </a>
            . Changes: split into parts, simplified, recolored by build, running gear replaced with new parts.
          </p>
        </section>
      )}

      <LabTabs current={active} />

      {!active && (
        <section className="stack stack-3">
          <h2 className="t-h2 lab-choose-title">
            {copy.labs.chooseTitle}
          </h2>
          {/* Two across, not four: a strip of four previews makes every card unreadable
              on a phone and shrinks the art to a stamp on a laptop. */}
          <div className="amp-labs-grid">
            {LABS.map((l) => (
              <article key={l.id} className="card-tint stack stack-2 lab-card" style={{ "--tone": l.tone } as CSSProperties}>
                <p className="t-kicker">
                  {labCopy(l.id).label}
                </p>
                <Scene
                  animation={PREVIEWS[l.id].animation}
                  fault={PREVIEWS[l.id].fault}
                  rig={PREVIEWS[l.id].rig}
                  bare
                  label={`${copy.labs.thumbBefore}${PREVIEWS[l.id].label}`}
                />
                <h3 className="t-h3">
                  {labCopy(l.id).name}
                </h3>
                <p className="t-sm lab-blurb">
                  {labCopy(l.id).blurb}
                </p>
                <div>
                  <Link to={`/labs?lab=${l.id}`} className="tab">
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
              <span className="t-kicker lab-rose-kicker">
                {copy.labs.shopTitle}
              </span>
              <div className="lab-fieldgroup">
                {LAB_SHOP[active].map((row) => (
                  <PartLinkRow key={row.part.name} part={row.part} categoryId={row.category} />
                ))}
              </div>
              <p className="t-meta">{copy.parts.disclosure}</p>
            </section>
          )}
        </>
      )}

      {ridingChoices && (
        <Suspense fallback={<div className="ride-loading" role="status">Loading the ride…</div>}>
          <RideYourSetup choices={ridingChoices} onExit={() => setRidingChoices(null)} />
        </Suspense>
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
