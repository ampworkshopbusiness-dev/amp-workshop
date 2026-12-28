import { useEffect, useRef, type CSSProperties } from "react";
import { TIERS, tierOf } from "../config/junkyard";
import { PRIZES, prizesAt, type Prize } from "../lib/junk";
import { copy } from "../data/copy";
import { Drawer } from "../components/ui/Drawer";

const pct = (n: number) => `${n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2)}%`;

/** The words and buttons over the junkyard spin. The show itself is drawn by junkSpin.ts. */
export default function JunkResult(props: {
  prize: Prize | null;
  owned: boolean;
  left: number;
  /** Tier chances of the roll on screen, when it came from a race. */
  odds?: Prize["odds"];
  onSkip: () => void;
  onHurry: () => void;
  onKeep: () => void;
  onSalvage: () => void;
  onAll: () => void;
}) {
  const { prize, owned, left } = props;
  const w = copy.labs.ride.junk;
  const first = useRef<HTMLButtonElement | null>(null);
  useEffect(() => first.current?.focus(), [prize]);
  /* The list shows the odds this roll really used: a race finish has its own. */
  const odds = prize?.odds ?? props.odds;
  const list = odds ? prizesAt(odds) : PRIZES;
  const coins = prize?.kind === "coins";
  /* A tap anywhere but on a button hurries it along. */
  const hurry = useRef(props.onHurry);
  hurry.current = props.onHurry;
  const rolling = prize === null;
  useEffect(() => {
    if (!rolling) return;
    const tap = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.("button, a, details")) hurry.current();
    };
    window.addEventListener("pointerdown", tap);
    return () => window.removeEventListener("pointerdown", tap);
  }, [rolling]);
  return (
    <div className="ride-spin" role="group" aria-label={odds ? w.raceTitle : w.title}>
      {left > 0 ? <p className="ride-spin-left">{left === 1 ? w.leftOne : `${left}${w.leftMany}`}</p> : null}
      {prize ? (
        <div className="ride-spin-card" style={{ "--tier": tierOf(prize.tier).color } as CSSProperties} role="status">
          <p className="ride-spin-tier">{w.tiers[prize.tier]}</p>
          <h2>{prize.name}</h2>
          <p>
            {pct(prize.chance)}
            {w.chanceTail}
            {coins ? null : owned ? ` ${w.owned}` : ` ${w.keepNote}`}
          </p>
          <div className="ride-spin-actions">
            {coins || owned ? null : (
              <button ref={first} type="button" className="ride-btn ride-btn-go" onClick={props.onKeep}>
                {w.keep}
              </button>
            )}
            <button ref={coins || owned ? first : undefined} type="button" className={`ride-btn${coins || owned ? " ride-btn-go" : ""}`} onClick={props.onSalvage}>
              {coins ? w.collect : w.salvage}
              <span className="ride-coins">
                <i aria-hidden="true" />+{prize.coins.toLocaleString("en-US")}
              </span>
            </button>
            {left > 0 ? (
              <button type="button" className="ride-btn" onClick={props.onAll}>
                {w.all}
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="ride-spin-wait">
          <span>{w.hurry}</span>
          <button ref={first} type="button" className="ride-btn ride-spin-skip" onClick={props.onSkip}>
            {w.skip}
          </button>
        </div>
      )}
      <div className="ride-spin-odds">
        <Drawer title={w.odds}>
          <p>{w.oddsNote}</p>
          {TIERS.map((t) => (
            <section key={t.id} style={{ "--tier": t.color } as CSSProperties}>
              <h3>
                {w.tiers[t.id]} <span>{pct(odds?.[t.id] ?? t.chance)}</span>
              </h3>
              <ul>
                {list.filter((p) => p.tier === t.id).map((p) => (
                  <li key={p.id}>
                    {p.name} <span>{pct(p.chance)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Drawer>
      </div>
    </div>
  );
}
