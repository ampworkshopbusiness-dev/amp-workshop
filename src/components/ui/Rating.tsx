import { useState, type CSSProperties, type ReactNode } from "react";
import { BANDS, levelOf, worthOf } from "../../config/rating";
import { copy } from "../../data/copy";
import { racers } from "../../data/racers";
import { useWallet } from "../../lib/wallet";

/** What this rider's garage is worth right now. */
export function useNetWorth(): number {
  const w = useWallet();
  return worthOf(w.earned, w.skins);
}

/** Net worth as a little battery: one cell per level, in that level's color. */
export function WorthBadge({ worth, big = false }: { worth: number; big?: boolean }) {
  const level = levelOf(worth);
  return (
    <b className={`worth${big ? " is-big" : ""}`} style={{ "--band": BANDS[level].color } as CSSProperties} title={copy.ranking.levels[level]}>
      <i aria-hidden="true">
        {BANDS.map((b, i) => (
          <s key={b.from} data-on={i <= level || undefined} />
        ))}
      </i>
      <span>{worth.toLocaleString("en-US")}</span>
    </b>
  );
}

/** Where a net worth stands among everyone on the board, and how many that is. */
export const placeOf = (worth: number) => ({ place: 1 + racers.filter((r) => r.worth > worth).length, of: racers.length + 1 });

/**
 * A long board cut down to what matters: the top ten, then the rider with whoever is just
 * above and below. The rest is one tap away.
 */
/** `top` keeps the board to that many places for good, with the rider's own under them when it is further down. */
export function BoardList<R extends { name: string; you: boolean }>({ rows, value, top }: { rows: R[]; value: (r: R) => ReactNode; top?: number }) {
  const c = copy.ranking;
  const [all, setAll] = useState(false);
  const mine = rows.findIndex((r) => r.you);
  const shown = rows.map((r, i) => ({ r, i })).filter(({ i }) => top ? i < top || i === mine : all || i < 10 || (mine >= 0 && Math.abs(i - mine) <= 1));
  return (
    <>
      <ol>
        {shown.map(({ r, i }, n) => (
          <li key={r.name} value={i + 1} data-you={r.you || undefined} data-gap={(n > 0 && shown[n - 1].i !== i - 1) || undefined}>
            <b>{i + 1}</b>
            <span>{r.name}</span>
            {value(r)}
          </li>
        ))}
      </ol>
      {top ? null : (
        <button type="button" className="btn btn-ghost board-more" onClick={() => setAll((v) => !v)}>
          {all ? c.showLess : `${c.showAll}${rows.length}`}
        </button>
      )}
    </>
  );
}

/** Everyone's net worth, highest first, with the rider slotted in. */
export function WorthBoard() {
  const c = copy.ranking;
  const mine = useNetWorth();
  const rows = [...racers.map((r) => ({ name: r.name, worth: r.worth, you: false })), { name: c.you, worth: mine, you: true }].sort((a, b) => b.worth - a.worth);
  return (
    <div className="ride-board worth-board">
      <BoardList rows={rows} value={(r) => <WorthBadge worth={r.worth} />} />
      <p>{c.note}</p>
    </div>
  );
}
