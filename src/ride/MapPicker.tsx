import { useEffect, useRef, useState } from "react";
import { copy } from "../data/copy";
import { fetchMembership } from "../lib/membership";
import { Drawer } from "../components/ui/Drawer";
import { StatBoards } from "../components/ui/Boards";
import { WorthBadge, useNetWorth, usePlayed } from "../components/ui/Rating";
import { useStep } from "./dialog";
import { MapBanner } from "./MapBanner";
import { keepLink } from "./live";

/** What a map opens on: today's boss, or the panel for racing friends. */
export type RideHow = "boss" | "friends";
export type RideMap = "city" | "course" | "drag" | "mountain" | "circuit" | "serpent" | "needle";
/** How much skill each map takes, 1 to 5. */
export const STARS: Record<RideMap, number> = { city: 1, drag: 2, course: 3, circuit: 3, serpent: 4, needle: 5, mountain: 5 };

type Account = "checking" | "in" | "out" | "unavailable";

/** Chosen before anything 3D loads, so only the picked map is ever downloaded. `auto` goes straight to the race once the rider turns out to be signed in. */
export function MapPicker({ onPick, onExit, auto = false }: { onPick: (map: RideMap, how?: RideHow) => void; onExit: () => void; auto?: boolean }) {
  const c = copy.labs.ride;
  const [account, setAccount] = useState<Account>("checking");
  const rating = useNetWorth();
  const played = usePlayed();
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

  useStep(card, onExit);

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
          {played ? <WorthBadge worth={rating} /> : null}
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
