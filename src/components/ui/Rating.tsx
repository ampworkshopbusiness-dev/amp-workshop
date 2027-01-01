import { useState, type CSSProperties, type ReactNode } from "react";
import { placeBand } from "../../config/progress";
import { Rk } from "./Medal";
import { BANDS, levelOf, worthOf } from "../../config/rating";
import { copy } from "../../data/copy";
import { useRideStats } from "../../lib/rideStats";
import { useWallet } from "../../lib/wallet";

/** What this rider's garage is worth right now. */
export function useNetWorth(): number {
  const w = useWallet();
  return worthOf(w.earned, w.skins);
}

/** Whether this rider has been on any map yet. Net worth stays hidden until then. Gear is left out, since building a bike is not a ride. */
export function usePlayed(): boolean {
  const { gear: _, ...rides } = useRideStats();
  return Object.values(rides).some((n) => n > 0);
}

/** Net worth as a little battery: one cell per level, in that level's color. */
export function WorthBadge({ worth, big = false }: { worth: number; big?: boolean }) {
  const level = levelOf(worth);
  return (
    <b className={`worth${big ? " is-big" : ""}`} data-level={level} style={{ "--band": BANDS[level].color } as CSSProperties} title={copy.ranking.levels[level]}>
      <i aria-hidden="true">
        {BANDS.map((b, i) => (
          <s key={b.from} data-on={i <= level || undefined} />
        ))}
      </i>
      <span data-long={worth >= 1e7 || undefined}>{worth.toLocaleString("en-US")}</span>
    </b>
  );
}

/**
 * A long board cut down to what matters: the top five, then the rider with whoever is just
 * above and below. The rest is one tap away.
 */
/** `top` keeps the board to that many places for good, with the rider's own under them when it is further down. */
export function BoardList<R extends { name: string; you: boolean }>({ rows, value, label, top }: { rows: R[]; value: (r: R) => ReactNode; label?: (r: R) => ReactNode; top?: number }) {
  const c = copy.ranking;
  const [upTo, setUpTo] = useState(5);
  const all = upTo >= rows.length;
  const mine = rows.findIndex((r) => r.you);
  const shown = rows.map((r, i) => ({ r, i })).filter(({ i }) => top ? i < top || i === mine : i < upTo || (mine >= 0 && Math.abs(i - mine) <= 1));
  return (
    <>
      <ol>
        {shown.map(({ r, i }, n) => (
          <li key={r.name} value={i + 1} data-you={r.you || undefined} data-gap={(n > 0 && shown[n - 1].i !== i - 1) || undefined}>
            <Rk at={placeBand(i + 1, rows.length)}>{i + 1}</Rk>
            {label ? label(r) : <span>{r.name}</span>}
            {value(r)}
          </li>
        ))}
      </ol>
      {top ? null : (
        <button type="button" className="btn btn-ghost board-more" onClick={() => setUpTo(all ? 5 : upTo < 20 ? 20 : upTo + 20)}>
          {all ? c.showLess : c.showMore}
        </button>
      )}
    </>
  );
}
