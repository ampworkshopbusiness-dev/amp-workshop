import { useEffect, useState } from "react";
import { copy } from "../data/copy";
import type { RideMap } from "./MapPicker";
import { canTurn, isUpright, onTurn, turnPhone } from "./turnPhone";

/** Stills taken in the game itself, so the picture is where the ride really starts. */
export const STILL: Record<RideMap, string> = {
  city: "/img/ride/city.webp",
  mountain: "/img/ride/mountain.webp",
  drag: "/img/ride/coast.webp",
  course: "/img/ride/dirt.webp",
  circuit: "/img/ride/circuit.webp",
  serpent: "/img/ride/serpent.webp",
  needle: "/img/ride/needle.webp",
};
const FADE = 500;
/* Asked once a visit: a rider who wants to play upright isn't asked again. */
const STAY = "amp.ride.upright";
let kept = false;
const stayed = (): boolean => {
  try {
    return kept || sessionStorage.getItem(STAY) === "1";
  } catch {
    return kept;
  }
};
const stay = () => {
  kept = true;
  try {
    sessionStorage.setItem(STAY, "1");
  } catch {
    /* Private mode: it lasts until the page is closed. */
  }
};
/** Automatic tests and film shoots run at any size. */
const testing = () => location.search.includes("ridetest=1");

/** Fetched while the rider is still reading about the map, so the picture is there on the first frame. */
export const warmStill = (map: RideMap) => {
  new Image().src = STILL[map];
};

/**
 * The opening picture for each map: a plain image with nothing moving on it, so the phone can spend
 * everything on building the game behind it. It goes the moment the first frame is up. `stage` counts the parts
 * that have really finished loading.
 */
export function LoadingScreen({ map, stage, ready, body }: { map: RideMap; stage: number; ready: boolean; body?: string }) {
  const [gone, setGone] = useState(false);
  /* A phone held upright is asked to turn. The picture stays until it does, or until the rider says no. */
  const [upright, setUpright] = useState(() => !testing() && !stayed() && isUpright());
  useEffect(() => onTurn((up) => setUpright(up && !testing() && !stayed())), []);
  const open = ready && !upright;
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => setGone(true), FADE);
    return () => window.clearTimeout(t);
  }, [open]);
  if (gone) return null;
  const c = copy.labs.ride.opening;
  const done = ready ? c.steps.length : Math.min(stage, c.steps.length - 1);
  return (
    <div className="ride-open" data-map={map} data-done={open} role="status" aria-live="polite">
      <img src={STILL[map]} alt="" width={1600} height={900} fetchPriority="high" />
      <div className="ride-open-text">
        <strong>{c[map].title}</strong>
        <p>{body ?? c[map].body}</p>
        <span className="ride-open-bar" aria-hidden="true">
          <i style={{ transform: `scaleX(${(done + 0.35) / (c.steps.length + 0.35)})` }} />
        </span>
        <small>{c.steps[Math.min(done, c.steps.length - 1)]}</small>
      </div>
      {upright ? (
        <div className="ride-turn">
          <svg viewBox="0 0 64 64" width="64" height="64" aria-hidden="true">
            <rect x="8" y="20" width="48" height="26" rx="5" />
            <path d="M22 11a22 22 0 0 1 22 0M44 11l-1-6M44 11l-6 1" />
          </svg>
          <strong>{c.turn.title}</strong>
          <p>{c.turn.body}</p>
          {canTurn() ? (
            <button type="button" className="ride-btn ride-btn-go" onClick={() => void turnPhone()}>
              {c.turn.go}
            </button>
          ) : null}
          <button
            type="button"
            className="ride-btn"
            onClick={() => {
              stay();
              setUpright(false);
            }}
          >
            {c.turn.stay}
          </button>
        </div>
      ) : null}
    </div>
  );
}
