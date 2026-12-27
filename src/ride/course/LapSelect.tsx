import { LAP_CHOICES, raceChances, type Laps } from "../../config/junkyard";
import { copy } from "../../data/copy";

const KEY = "amp.course.laps";

export function readLaps(): Laps {
  try {
    const n = Number(localStorage.getItem(KEY));
    return LAP_CHOICES.find((c) => c === n) ?? 1;
  } catch {
    return 1;
  }
}

/** The chance of something rare or better for a win over this many laps, in percent. */
const good = (laps: number, hard: number) => {
  const c = raceChances(1, laps, hard);
  return Math.round(c.rare + c.epic + c.legendary);
};

/** How long the next dirt race is, with what a longer one is worth next to it. */
export function LapSelect({ value, hard = 0, onPick }: { value: Laps; hard?: number; onPick: (n: Laps) => void }) {
  const c = copy.labs.ride;
  return (
    <fieldset className="ride-laps">
      <legend>{c.lapsLabel}</legend>
      <div>
        {LAP_CHOICES.map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={n === value}
            onClick={() => {
              try {
                localStorage.setItem(KEY, String(n));
              } catch {
                /* Private mode: it holds for this visit. */
              }
              onPick(n);
            }}
          >
            {n}
          </button>
        ))}
      </div>
      <p>{`${c.lapsOdds}${good(value, hard)}%`}</p>
    </fieldset>
  );
}
