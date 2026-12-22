import type { CSSProperties } from "react";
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

/** Everyone's net worth, highest first: the computer racers with the rider slotted in. */
export function WorthBoard() {
  const c = copy.ranking;
  const mine = useNetWorth();
  const rows = [...racers.map((r) => ({ name: r.name, worth: r.worth, you: false })), { name: c.you, worth: mine, you: true }].sort((a, b) => b.worth - a.worth);
  return (
    <div className="ride-board worth-board">
      <ol>
        {rows.map((r, i) => (
          <li key={r.name} data-you={r.you || undefined}>
            <b>{i + 1}</b>
            <span>{r.name}</span>
            <WorthBadge worth={r.worth} />
          </li>
        ))}
      </ol>
      <p>{c.note}</p>
    </div>
  );
}
