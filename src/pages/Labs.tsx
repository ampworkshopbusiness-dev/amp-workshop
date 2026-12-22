import { lazy, Suspense, useState, type CSSProperties, type ReactElement } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Garage } from "../components/garage/Garage";
import { LabAbout } from "../components/garage/LabAbout";
import { LabRoom } from "../components/garage/LabRoom";
import { Diorama } from "../components/diorama/Diorama";
import { LimitLab, LimitModels3D } from "../components/interactive/LimitLab";
import { PackLab } from "../components/interactive/PackLab";
import { SpeedLab } from "../components/interactive/SpeedLab";
import { isGarage, labId, type LabId } from "../components/interactive/LabTabs";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import type { BuildChoices } from "../lib/buildModel";
import { slotLabel, useSavedBuild, useSavedBuildSlots } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import type { RideMap } from "../ride/MapPicker";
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
    <LabRoom id={active}>
      <Bench />
      <LabAbout id={active} />
    </LabRoom>
  ) : (
    <Doors />
  );
}

function Doors() {
  const d = copy.labs.doors;
  const r = copy.labs.ride;
  const saved = useSavedBuild();
  const slots = useSavedBuildSlots();
  const [riding, setRiding] = useState<{ choices: BuildChoices; map?: RideMap } | null>(null);
  const maps: { id: RideMap; title: string; body: string; hue: string }[] = [
    { id: "city", title: r.cityTitle, body: r.cityBody, hue: "var(--n-pink)" },
    { id: "drag", title: r.dragTitle, body: r.dragBody, hue: "var(--n-amber)" },
    { id: "course", title: r.courseTitle, body: r.courseBody, hue: "var(--n-green)" },
  ];
  return (
    <div className="page lab-page doors">
      <h1 className="t-page">{copy.labs.h1}</h1>
      <div className="doors-row">
        {([["garage", "build", "var(--n-blue)"], ["lab", "packs", "var(--n-violet)"]] as const).map(([id, to, hue]) => (
          <Link key={id} to={`/labs?lab=${to}`} className="door neon" style={{ "--hue": hue } as CSSProperties} draggable={false}>
            <Diorama kind={id} choices={saved.choices} label={`${d[id].title}. ${d.look}`} />
            <span className="door-text">
              <strong>{d[id].title}</strong>
              <span>{d[id].body}</span>
              <em>{d[id].cta}</em>
            </span>
          </Link>
        ))}
      </div>
      <section className="doors-ride">
        <header className="sec-head">
          <h2 className="t-h2">{d.rideTitle}</h2>
          <p>{d.rideBody}</p>
        </header>
        <div className="doors-maps">
          {maps.map((m) => (
            <button key={m.id} type="button" className="door neon" style={{ "--hue": m.hue } as CSSProperties} onClick={() => setRiding({ choices: saved.choices, map: m.id })}>
              <Diorama kind={m.id} choices={saved.choices} label={`${m.title}. ${d.look}`} />
              <span className="door-text">
                <strong>{m.title}</strong>
                <span>{m.body}</span>
                <em>{d.rideCta}</em>
              </span>
            </button>
          ))}
        </div>
        {slots.length ? (
          <ul aria-label={d.savedTitle}>
            {slots.map((s) => (
              <li key={s.slot}>
                <button type="button" className="look-chip" title={s.build.summary} onClick={() => setRiding({ choices: s.build.choices })}>
                  {slotLabel(s.slot)}: {s.build.motorLabel}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      {riding ? (
        <Suspense fallback={<div className="ride-loading" role="status">Loading the ride…</div>}>
          <RideYourSetup choices={riding.choices} start={riding.map} onExit={() => setRiding(null)} />
        </Suspense>
      ) : null}
    </div>
  );
}
