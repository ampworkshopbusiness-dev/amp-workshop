import { useEffect, useRef, useState } from "react";
import { copy } from "../data/copy";
import { fetchMembership } from "../lib/membership";
import { bestLap, clockOf } from "./course/best";

export type RideMap = "city" | "course";

type Account = "checking" | "in" | "out" | "unavailable";

/** Chosen before anything 3D loads, so only the picked map is ever downloaded. */
export function MapPicker({ onPick, onExit }: { onPick: (map: RideMap) => void; onExit: () => void }) {
  const c = copy.labs.ride;
  const [account, setAccount] = useState<Account>("checking");
  const [best] = useState(bestLap);
  const card = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let live = true;
    fetchMembership()
      .then((m) => live && setAccount(m?.active || m?.signedInAs ? "in" : m?.google === false ? "unavailable" : "out"))
      .catch(() => live && setAccount("unavailable"));
    return () => {
      live = false;
    };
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
            <button type="button" className="ride-btn ride-btn-go" onClick={() => onPick("city")}>
              {c.cityCta}
            </button>
          </article>
          <article className="ride-map">
            <svg viewBox="-10 -72 90 104" aria-hidden="true" className="ride-map-art">
              <path
                d="M0 0V-56A11 11 0 0 1 11 -67H51A7.2 7.2 0 0 1 51 -52.6H19A7.2 7.2 0 0 0 19 -38.2H24Q36 -30 48 -38.2H62A8 8 0 0 1 70 -30V8A8 8 0 0 1 62 16H9A9 9 0 0 1 0 7Z"
                fill="none"
                stroke="var(--accent)"
                strokeWidth="4"
                strokeLinejoin="round"
              />
              <path d="M-4 0h8" stroke="currentColor" strokeWidth="2.5" />
            </svg>
            <h3>{c.courseTitle}</h3>
            <p>{c.courseBody}</p>
            {best ? (
              <p className="ride-map-best">
                {c.bestBefore}
                <b>{clockOf(best.time)}</b>
              </p>
            ) : null}
            {account === "in" ? (
              <button type="button" className="ride-btn ride-btn-go" onClick={() => onPick("course")}>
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
        <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
          {c.backCta}
        </button>
        <p className="ride-maps-credit">
          Bike model:{" "}
          <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
            &ldquo;Electric off-road dirt bike&rdquo; by Macai140
          </a>
          , CC BY 4.0. Split, simplified, recolored, new running gear.
        </p>
      </div>
    </div>
  );
}
