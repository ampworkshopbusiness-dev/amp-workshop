import { useEffect, useRef, useState } from "react";
import { copy } from "../data/copy";
import { fetchMembership } from "../lib/membership";
import { Drawer } from "../components/ui/Drawer";
import { WorthBadge, WorthBoard, useNetWorth } from "../components/ui/Rating";
import { Board } from "./course/Board";
import { BOUNDS, LAP, pointAt } from "./course/layout";
import { ROAD_ART } from "./mountain/art";
import { warmStill } from "./LoadingScreen";

export type RideMap = "city" | "course" | "drag" | "mountain";

/** The real lap, so the drawing can never drift from the track. */
const TRACK = `M${Array.from({ length: Math.floor(LAP / 4) }, (_, i) => {
  const p = pointAt(i * 4);
  return `${p.x.toFixed(1)} ${p.z.toFixed(1)}`;
}).join("L")}Z`;

type Account = "checking" | "in" | "out" | "unavailable";

/** Chosen before anything 3D loads, so only the picked map is ever downloaded. */
/** `auto` goes straight to the race once the rider turns out to be signed in. */
export function MapPicker({ onPick, onExit, auto = false }: { onPick: (map: RideMap) => void; onExit: () => void; auto?: boolean }) {
  const c = copy.labs.ride;
  const [account, setAccount] = useState<Account>("checking");
  const rating = useNetWorth();
  const card = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let live = true;
    fetchMembership()
      .then((m) => {
        if (!live) return;
        const inside = !!(m?.active || m?.signedInAs);
        if (inside && auto) onPick("course");
        else setAccount(inside ? "in" : m?.google === false ? "unavailable" : "out");
      })
      .catch(() => live && setAccount("unavailable"));
    return () => {
      live = false;
    };
    // Asked once, when the picker opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    card.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onExit();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      before?.focus?.({ preventScroll: true });
    };
    // The picker mounts once per launch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="ride-root ride-maps" role="dialog" aria-modal="true" aria-label={c.pickTitle} tabIndex={-1} ref={card}>
      <div className="ride-maps-inner">
        <h2>{c.pickTitle}</h2>
        <div className="ride-maps-grid">
          <article className="ride-map">
            <svg viewBox="0 0 160 84" aria-hidden="true" className="ride-map-art">
              <path d="M0 62h160M0 30h160M36 0v84M92 0v84M136 0v84" stroke="currentColor" strokeWidth="7" opacity=".28" />
              <path d="M0 62h160M36 0v84M92 0v84" stroke="var(--accent)" strokeWidth="1.4" strokeDasharray="6 6" />
              <path d="M46 38h14v16H46zM66 34h18v20H66zM102 38h24v16h-24zM46 6h36v16H46zM102 8h24v14h-24z" fill="currentColor" opacity=".5" />
            </svg>
            <h3>{c.cityTitle}</h3>
            <p>{c.cityBody}</p>
            <p className="ride-map-sky is-wet">{c.cityWeather}</p>
            <button type="button" className="ride-btn ride-btn-go" onPointerEnter={() => warmStill("city")} onClick={() => onPick("city")}>
              {c.cityCta}
            </button>
          </article>
          <article className="ride-map">
            <svg viewBox="0 0 160 84" aria-hidden="true" className="ride-map-art">
              <path d="M0 84V58l22-20 16 12 24-32 20 24 18-14 26 26 14-10 20 18v22z" fill="currentColor" opacity=".18" />
              <path d={ROAD_ART} fill="none" stroke="var(--accent)" strokeWidth="2.2" strokeLinejoin="round" />
            </svg>
            <h3>{c.mountain.title}</h3>
            <p>{c.mountain.body}</p>
            <p className="ride-map-sky">{c.raceWeather}</p>
            <button type="button" className="ride-btn ride-btn-go" onPointerEnter={() => warmStill("mountain")} onClick={() => onPick("mountain")}>
              {c.mountain.go}
            </button>
          </article>
          <article className="ride-map">
            <svg viewBox="0 0 160 84" aria-hidden="true" className="ride-map-art">
              <path d="M58 84 76 10h8l18 74z" fill="currentColor" opacity=".32" />
              <path d="M80 84V10" stroke="var(--accent)" strokeWidth="1.6" strokeDasharray="9 7" />
              <path d="M58 84 76 10M102 84 84 10" stroke="currentColor" strokeWidth="1.6" opacity=".8" />
              <path d="M66 30v-14h28v14M50 62V34h60v28" fill="none" stroke="var(--accent)" strokeWidth="2.4" />
            </svg>
            <h3>{c.dragTitle}</h3>
            <p>{c.dragBody}</p>
            <p className="ride-map-sky">{c.raceWeather}</p>
            <button type="button" className="ride-btn ride-btn-go" onPointerEnter={() => warmStill("drag")} onClick={() => onPick("drag")}>
              {c.dragGo}
            </button>
          </article>
          <article className="ride-map">
            <svg viewBox={`${BOUNDS.minX} ${BOUNDS.minZ} ${BOUNDS.maxX - BOUNDS.minX} ${BOUNDS.maxZ - BOUNDS.minZ}`} aria-hidden="true" className="ride-map-art">
              <path d={TRACK} fill="none" stroke="var(--accent)" strokeWidth="9" strokeLinejoin="round" />
              <path d="M-9 0h18" stroke="currentColor" strokeWidth="5" />
            </svg>
            <h3>{c.courseTitle}</h3>
            <p>{c.courseBody}</p>
            <p className="ride-map-sky">{c.raceWeather}</p>
            {account === "in" ? (
              <button type="button" className="ride-btn ride-btn-go" onPointerEnter={() => warmStill("course")} onClick={() => onPick("course")}>
                {c.courseCta}
              </button>
            ) : account === "out" ? (
              <>
                <p className="ride-map-lock">{c.lockNote}</p>
                <a className="ride-btn ride-btn-go" href="/api/auth/google?to=course">
                  {c.signInCta}
                </a>
              </>
            ) : (
              <p className="ride-map-lock" role="status">
                {account === "checking" ? c.checking : c.unavailable}
              </p>
            )}
          </article>
        </div>
        <div className="ride-maps-rank">
          <WorthBadge worth={rating} />
          <Drawer title={copy.ranking.board}>
            <WorthBoard />
          </Drawer>
          <Board />
        </div>
        <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
          {c.backCta}
        </button>
        <p className="ride-maps-credit">
          Bike model:{" "}
          <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
            &ldquo;Electric off-road dirt bike&rdquo; by Macai140
          </a>
          , CC BY 4.0. Split, simplified, recolored, new running gear.
          <br />
          {c.mountain.creditBefore}{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            {c.mountain.creditLink}
          </a>
          {c.mountain.creditAfter}
        </p>
      </div>
    </div>
  );
}
