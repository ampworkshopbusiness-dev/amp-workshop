import { lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Builder, BuilderDoor } from "../components/garage/Builder";
import { Garage } from "../components/garage/Garage";
import { LabRoom } from "../components/garage/LabRoom";
import { Diorama } from "../components/diorama/Diorama";
import { isGarage, labId } from "../components/interactive/LabTabs";
import { pageMeta } from "../config/pages";
import { copy } from "../data/copy";
import type { BuildChoices } from "../lib/buildModel";
import { slotLabel, useSavedBuild, useSavedBuildSlots } from "../lib/savedBuild";
import { useSeo } from "../lib/useSeo";
import { LoadingScreen } from "../ride/LoadingScreen";
import { PlayerHub } from "../components/ui/PlayerHub";
import { JoinCode } from "../ride/JoinCode";
import { keepRoom, useKeptRoom } from "../ride/live";
import { MapBanner } from "../ride/MapBanner";
import type { RideHow, RideMap } from "../ride/MapPicker";
import "../styles/garage.css";

const RideYourSetup = lazy(() => import("../ride/RideYourSetup"));

/**
 * The Simulation page: two doors, then whichever room was picked.
 *
 * The Garage is one 3D bike filling the screen, with Build, Tune and Mods as its tabs. The
 * Lab is laid out the same way around a battery on a bench and three live monitors. Every tab keeps its own
 * `?lab=` address, so old links still open the right one, and `?ride=` starts a map right away.
 */
export function Labs() {
  useSeo(pageMeta("/labs"));
  const [params] = useSearchParams();
  if (params.get("lab") === "builder" || params.get("lab") === "auction") return <Builder />;
  const active = labId(params.get("lab"));
  if (active && isGarage(active)) return <Garage tab={active} />;
  return active ? <LabRoom id={active} /> : <Doors />;
}

const RIDES: readonly string[] = ["city", "mountain", "drag", "course", "circuit", "serpent", "needle"] satisfies RideMap[];

function Doors() {
  const d = copy.labs.doors;
  const saved = useSavedBuild();
  const slots = useSavedBuildSlots();
  const [riding, setRiding] = useState<{ choices: BuildChoices; map?: RideMap; how?: RideHow } | null>(null);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const fromMap = (useLocation().state as { fromMap?: boolean } | null)?.fromMap === true;
  const asked = params.get("ride") ?? "";
  const kept = useKeptRoom();
  const build = useRef(saved.choices);
  build.current = saved.choices;
  useEffect(() => {
    if (!RIDES.includes(asked)) return;
    /* A tick later, so a page opened straight on a ride has read the saved build. */
    const id = window.setTimeout(() => setRiding({ choices: build.current, map: asked as RideMap }), 0);
    return () => window.clearTimeout(id);
  }, [asked]);
  const leave = () => {
    setRiding(null);
    if (fromMap) navigate("/#service-area", { replace: true });
    else if (asked) setParams({}, { replace: true });
  };
  return (
    <div className="page lab-page doors">
      <h1 className="t-page">{copy.labs.h1}</h1>
      <PlayerHub />
      <section className="doors-ride">
        <header className="sec-head">
          <h2 className="t-h2">{d.rideTitle}</h2>
          <p>{d.rideBody}</p>
        </header>
        <MapBanner hold={riding !== null} onRide={(id, how) => setRiding({ choices: saved.choices, map: id, how })} />
        <div className="doors-code">
          {kept ? (
            <button type="button" className="ride-btn ride-btn-go" onClick={() => setRiding({ choices: saved.choices, map: kept.map })}>
              {copy.labs.ride.live.backTo}
              {kept.code}
            </button>
          ) : null}
          <JoinCode
            onFound={(map, code) => {
              keepRoom(map, code);
              setRiding({ choices: saved.choices, map });
            }}
          />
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
        <BuilderDoor />
      </div>
      {riding ? (
        <Suspense fallback={<div className="ride-black">{riding.map && (riding.how === "boss" || riding.map === "city" || riding.map === "drag") ? <LoadingScreen map={riding.map} stage={0} ready={false} /> : null}</div>}>
          <RideYourSetup choices={riding.choices} start={riding.map} how={riding.how} onExit={leave} />
        </Suspense>
      ) : null}
    </div>
  );
}
