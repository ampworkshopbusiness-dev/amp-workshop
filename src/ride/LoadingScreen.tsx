import { useEffect, useState } from "react";
import { copy } from "../data/copy";
import type { RideMap } from "./MapPicker";

/** Stills taken in the game itself, so the picture is where the ride really starts. */
export const STILL: Record<RideMap, string> = {
  city: "/img/ride/city.webp",
  mountain: "/img/ride/mountain.webp",
  drag: "/img/ride/coast.webp",
  course: "/img/ride/dirt.webp",
  circuit: "/img/ride/circuit.webp",
};
const FADE = 500;

/** Fetched while the rider is still reading about the map, so the picture is there on the first frame. */
export const warmStill = (map: RideMap) => {
  new Image().src = STILL[map];
};

/**
 * The opening picture for each map: a plain image with nothing moving on it, so the phone can spend
 * everything on building the game behind it. It goes the moment the first frame is up. `stage` counts the parts
 * that have really finished loading.
 */
export function LoadingScreen({ map, stage, ready }: { map: RideMap; stage: number; ready: boolean }) {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => setGone(true), FADE);
    return () => window.clearTimeout(t);
  }, [ready]);
  if (gone) return null;
  const c = copy.labs.ride.opening;
  const done = ready ? c.steps.length : Math.min(stage, c.steps.length - 1);
  return (
    <div className="ride-open" data-map={map} data-done={ready} role="status" aria-live="polite">
      <img src={STILL[map]} alt="" width={1600} height={900} fetchPriority="high" />
      <div className="ride-open-text">
        <strong>{c[map].title}</strong>
        <p>{c[map].body}</p>
        <span className="ride-open-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${(done + 0.35) / (c.steps.length + 0.35)})` }} />
        </span>
        <small>{c.steps[Math.min(done, c.steps.length - 1)]}</small>
      </div>
    </div>
  );
}
