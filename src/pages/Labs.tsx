import { lazy, Suspense, useState, type CSSProperties } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Auction, AuctionDoor } from "../components/garage/Auction";
import { Garage } from "../components/garage/Garage";
import { LabRoom } from "../components/garage/LabRoom";
import { Diorama } from "../components/diorama/Diorama";
import { isGarage, labId } from "../components/interactive/LabTabs";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import type { BuildChoices } from "../lib/buildModel";
import { slotLabel, useSavedBuild, useSavedBuildSlots } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import { LoadingScreen, warmStill } from "../ride/LoadingScreen";
import type { RideMap } from "../ride/MapPicker";
import "../styles/garage.css";

const RideYourSetup = lazy(() => import("../ride/RideYourSetup"));

/**
 * The Simulation page: two doors, then whichever room was picked.
 *
 * The Garage is one 3D bike filling the screen, with Build, Tune and Mods as its tabs. The
 * Lab is laid out the same way around a battery on a bench and three live monitors. Every tab keeps its own
 * `?lab=` address, so old links still open the right one.
 */
export function Labs() {
  useSeo(pageMeta("/labs"));
  const [params] = useSearchParams();
  if (params.get("lab") === "auction") return <Auction />;
  const active = labId(params.get("lab"));
  if (active && isGarage(active)) return <Garage tab={active} />;
  return active ? <LabRoom id={active} /> : <Doors />;
}

function Doors() {
  const d = copy.labs.doors;
  const r = copy.labs.ride;
  const saved = useSavedBuild();
  const slots = useSavedBuildSlots();
  const [riding, setRiding] = useState<{ choices: BuildChoices; map?: RideMap } | null>(null);
  const maps: { id: RideMap; title: string; body: string; hue: string }[] = [
    { id: "city", title: r.cityTitle, body: r.cityBody, hue: "var(--n-pink)" },
    { id: "mountain", title: r.mountain.title, body: r.mountain.body, hue: "var(--n-blue)" },
    { id: "drag", title: r.dragTitle, body: r.dragBody, hue: "var(--n-amber)" },
    { id: "course", title: r.courseTitle, body: r.courseBody, hue: "var(--n-green)" },
  ];
  return (
    <div className="page lab-page doors">
      <h1 className="t-page">{copy.labs.h1}</h1>
      <section className="doors-ride">
        <header className="sec-head">
          <h2 className="t-h2">{d.rideTitle}</h2>
          <p>{d.rideBody}</p>
        </header>
        <div className="doors-maps">
          {maps.map((m) => (
            <button key={m.id} type="button" className="door neon" style={{ "--hue": m.hue } as CSSProperties} onPointerEnter={() => warmStill(m.id)} onFocus={() => warmStill(m.id)} onClick={() => setRiding({ choices: saved.choices, map: m.id })}>
              <Diorama kind={m.id} choices={saved.choices} label={`${m.title}. ${d.look}`} />
              <span className="door-text">
                <strong>{m.title}</strong>
                <span>{m.body}</span>
                <span className={m.id === "city" ? "door-sky is-wet" : "door-sky"}>{m.id === "city" ? r.cityWeather : r.raceWeather}</span>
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
        <AuctionDoor />
      </div>
      {riding ? (
        <Suspense fallback={<div className="ride-black">{riding.map && riding.map !== "course" ? <LoadingScreen map={riding.map} stage={0} ready={false} /> : null}</div>}>
          <RideYourSetup choices={riding.choices} start={riding.map} onExit={() => setRiding(null)} />
        </Suspense>
      ) : null}
    </div>
  );
}
