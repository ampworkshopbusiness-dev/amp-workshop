import { useRef } from "react";
import { copy } from "../data/copy";
import { CIRCUITS, type CircuitId } from "./circuit/layout";
import { bestLap, clockOf } from "./course/best";
import { useStep } from "./dialog";
import { STARS, type RideMap } from "./MapPicker";
import { levelBest } from "./mountain/best";
import { LEVELS, VIEWS, spanOf, type RoadPick } from "./mountain/layout";
import { TRACE_BOX, dotOf, traceOf } from "./mountain/trace";
import "../styles/track-pick.css";

const c = copy.labs.ride;
const w = c.choose;
const miles = (m: number) => (m / 1609.344).toFixed(m > 1609 ? 1 : 2);
const NAMES: Record<CircuitId, { title: string; body: string }> = {
  circuit: { title: c.circuitTitle, body: w.circuit },
  serpent: { title: c.serpentTitle, body: w.serpent },
  needle: { title: c.needleTitle, body: w.needle },
};

export function Stars({ n }: { n: number }) {
  return (
    <span className="tpick-stars" role="img" aria-label={`${c.difficulty}: ${n}/5`}>
      {"★".repeat(n)}
      <i>{"★".repeat(5 - n)}</i>
    </span>
  );
}

/** Which race track, or which part of the mountain road, before any of it loads. */
export function TrackPick({ map, onPick, onBack }: { map: RideMap; onPick: (map: RideMap, level?: RoadPick) => void; onBack: () => void }) {
  const card = useRef<HTMLDivElement | null>(null);
  useStep(card, onBack);
  const climb = map === "mountain";
  return (
    <div className="ride-root ride-maps" role="dialog" aria-modal="true" aria-label={climb ? w.road : w.track} tabIndex={-1} ref={card}>
      <div className="ride-maps-inner tpick">
        <h2>{climb ? w.road : w.track}</h2>
        <ul>
          {climb
            ? [...LEVELS, "free" as const].map((id) => {
                const line = id === "free" ? "full" : id;
                const [a, b] = spanOf(line);
                const best = id === "free" ? null : levelBest(id);
                return (
                  <li key={id}>
                    <button type="button" onClick={() => onPick("mountain", id)}>
                      <svg viewBox={TRACE_BOX} aria-hidden="true">
                        <polyline points={traceOf("full")} />
                        <polyline points={traceOf(line)} data-on />
                        {id === "free" ? VIEWS.map(([s]) => <circle key={s} cx={dotOf(s)[0]} cy={dotOf(s)[1]} r="7" />) : null}
                      </svg>
                      <b>{c.mountain.levels[id].replace(/, .*/, "")}</b>
                      <span>
                        {miles(b - a)}
                        {w.miles}
                      </span>
                      <span>{w.levels[id]}</span>
                      {best?.pct ? (
                        <em>
                          {w.best}
                          {Math.floor(best.pct)}%
                        </em>
                      ) : null}
                    </button>
                  </li>
                );
              })
            : (Object.keys(CIRCUITS) as CircuitId[]).map((id) => {
                const best = bestLap(id);
                return (
                  <li key={id}>
                    <button type="button" onClick={() => onPick(id)}>
                      <img src={`/img/ride/top-${id}.webp`} width="800" height="450" alt="" />
                      <b>{NAMES[id].title}</b>
                      <Stars n={STARS[id]} />
                      <span>
                        {CIRCUITS[id].corners.length}
                        {w.turns}
                        {miles(CIRCUITS[id].track.LAP)}
                        {w.lap}
                      </span>
                      <span>{NAMES[id].body}</span>
                      {best ? (
                        <em>
                          {w.best}
                          {clockOf(best.time)}
                        </em>
                      ) : null}
                    </button>
                  </li>
                );
              })}
        </ul>
        <button type="button" className="ride-btn ride-btn-exit" onClick={onBack}>
          {w.back}
        </button>
      </div>
    </div>
  );
}
