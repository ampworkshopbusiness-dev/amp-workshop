import { useEffect, useState, type CSSProperties } from "react";
import { copy } from "../data/copy";
import type { RideMap } from "./MapPicker";

/** Stills taken in the game itself, so the picture is where the ride really starts. */
const STILL: Record<RideMap, string> = {
  city: "/img/ride/city.webp",
  mountain: "/img/ride/mountain.webp",
  drag: "/img/ride/coast.webp",
  course: "/img/ride/dirt.webp",
};
const FADE = 900;
/** When this map's picture first came up, so the camera move carries on from the page into the game. */
let shot: { map: RideMap; at: number } | null = null;

/** Fetched while the rider is still reading about the map, so the picture is there on the first frame. */
export const warmStill = (map: RideMap) => {
  new Image().src = STILL[map];
};

/**
 * The opening shot for each map. It stands in front of the game while it is built and fades into it
 * the moment the first frame is up; nothing here ever makes the rider wait. `stage` counts the parts
 * that have really finished loading.
 */
export function LoadingScreen({ map, stage, ready }: { map: RideMap; stage: number; ready: boolean }) {
  const [gone, setGone] = useState(false);
  const [since] = useState(() => {
    const now = performance.now();
    if (shot?.map !== map || now - shot.at > 30_000) shot = { map, at: now };
    return Math.round(now - shot.at);
  });
  useEffect(() => {
    if (!ready) return;
    shot = null;
    const t = window.setTimeout(() => setGone(true), FADE);
    return () => window.clearTimeout(t);
  }, [ready]);
  if (gone) return null;
  const c = copy.labs.ride.opening;
  const done = ready ? c.steps.length : Math.min(stage, c.steps.length - 1);
  return (
    <div className="ride-open" data-map={map} data-done={ready} style={{ "--since": `${-since}ms` } as CSSProperties} role="status" aria-live="polite">
      <div className="ride-open-shot">
        <img src={STILL[map]} alt="" width={1600} height={900} fetchPriority="high" />
      </div>
      <i className="ride-open-air" aria-hidden="true" />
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
