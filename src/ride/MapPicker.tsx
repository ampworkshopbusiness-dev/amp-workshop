import { useEffect, useRef, useState } from "react";
import { copy } from "../data/copy";
import { fetchMembership } from "../lib/membership";
import { Drawer } from "../components/ui/Drawer";
import { StatBoards } from "../components/ui/Boards";
import { WorthBadge, useNetWorth } from "../components/ui/Rating";
import { MapBanner } from "./MapBanner";
import { keepLink } from "./live";

/** What a map opens on: today's boss, or the panel for racing friends. */
export type RideHow = "boss" | "friends";
export type RideMap = "city" | "course" | "drag" | "mountain" | "circuit";

type Account = "checking" | "in" | "out" | "unavailable";

/** Chosen before anything 3D loads, so only the picked map is ever downloaded. `auto` goes straight to the race once the rider turns out to be signed in. */
export function MapPicker({ onPick, onExit, auto = false }: { onPick: (map: RideMap, how?: RideHow) => void; onExit: () => void; auto?: boolean }) {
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
        <MapBanner
          first={auto ? "course" : undefined}
          onRide={onPick}
          locked={(id) =>
            id !== "course" || account === "in" ? null : account === "out" ? (
              <>
                <p className="mapb-lock">{c.lockNote}</p>
                <a className="mapb-go" href="/api/auth/google?to=course" onClick={keepLink}>
                  {c.signInCta}
                </a>
              </>
            ) : (
              <p className="mapb-lock" role="status">
                {account === "checking" ? c.checking : c.unavailable}
              </p>
            )
          }
        />
        <div className="ride-maps-rank">
          <WorthBadge worth={rating} />
          <Drawer title={copy.ranking.board}>
            <StatBoards />
          </Drawer>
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
