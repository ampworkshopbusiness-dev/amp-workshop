import { lazy, Suspense, useState, type ReactElement } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Garage } from "../components/garage/Garage";
import { LabAbout } from "../components/garage/LabAbout";
import { DoorScene } from "../components/garage/DoorScene";
import { LimitLab, LimitModels3D } from "../components/interactive/LimitLab";
import { PackLab } from "../components/interactive/PackLab";
import { SpeedLab } from "../components/interactive/SpeedLab";
import { isGarage, LabTabs, labCopy, labId, type LabId } from "../components/interactive/LabTabs";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import type { BuildChoices } from "../lib/buildModel";
import { slotLabel, useSavedBuild, useSavedBuildSlots } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import "../styles/garage.css";

const RideYourSetup = lazy(() => import("../ride/RideYourSetup"));

/** The benches in the Lab. The Garage tabs are listed in `Garage.tsx`. */
const BENCHES: Partial<Record<LabId, () => ReactElement>> = {
  packs: () => <PackLab />,
  speed: () => <SpeedLab />,
  limits: () => (
    <>
      <LimitLab show3d />
      <LimitModels3D />
    </>
  ),
};

/**
 * The Simulation page: two doors, then whichever room was picked.
 *
 * The Garage is one 3D bike filling the screen, with Build, Tune and Mods as its tabs. The
 * Lab is the reading side: graphs, formulas and the battery pack. Every tab keeps its own
 * `?lab=` address, so old links still open the right one.
 */
export function Labs() {
  useSeo(pageMeta("/labs"));
  const [params] = useSearchParams();
  const active = labId(params.get("lab"));
  if (active && isGarage(active)) return <Garage tab={active} />;
  const Bench = active ? BENCHES[active] : null;
  return Bench && active ? (
    <div className="page lab-page lab-room">
      <header className="lab-room-head">
        <Link to="/labs" className="lab-back">
          {copy.labs.h1}
        </Link>
        <h1 className="t-page">{labCopy(active).name}</h1>
        <p className="t-lead">{labCopy(active).blurb}</p>
        <LabTabs current={active} />
      </header>
      <Bench key={active} />
      <LabAbout id={active} />
    </div>
  ) : (
    <Doors />
  );
}

function Doors() {
  const d = copy.labs.doors;
  const saved = useSavedBuild();
  const slots = useSavedBuildSlots();
  const [riding, setRiding] = useState<BuildChoices | null>(null);
  return (
    <div className="page lab-page doors">
      <h1 className="t-page">{copy.labs.h1}</h1>
      <div className="doors-row">
        {([["garage", "build"], ["lab", "packs"]] as const).map(([id, to]) => (
          <Link key={id} to={`/labs?lab=${to}`} className={`door is-${id}`}>
            <DoorScene kind={id} />
            <span className="door-text">
              <strong>{d[id].title}</strong>
              <span>{d[id].body}</span>
              <em>{d[id].cta}</em>
            </span>
          </Link>
        ))}
      </div>
      <section className="doors-ride">
        <div>
          <h2 className="t-h2">{d.rideTitle}</h2>
          <p>{d.rideBody}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => setRiding(saved.choices)}>
          {d.rideCta}
        </button>
        {slots.length ? (
          <ul aria-label={d.savedTitle}>
            {slots.map((s) => (
              <li key={s.slot}>
                <button type="button" className="look-chip" title={s.build.summary} onClick={() => setRiding(s.build.choices)}>
                  {slotLabel(s.slot)}: {s.build.motorLabel}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {riding ? (
        <Suspense fallback={<div className="ride-loading" role="status">Loading the ride…</div>}>
          <RideYourSetup choices={riding} onExit={() => setRiding(null)} />
        </Suspense>
      ) : null}
    </div>
  );
}
