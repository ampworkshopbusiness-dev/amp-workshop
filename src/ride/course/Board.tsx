import { copy } from "../../data/copy";
import { bestLap, clockOf, leaderboard } from "./best";

/** Leaderboard in a drawer: the computer racers' times with the rider's own best among them. */
export function Board({ open = false }: { open?: boolean }) {
  const c = copy.labs.ride;
  const mine = bestLap()?.time ?? null;
  const rows = leaderboard(c.boardYou, mine);
  return (
    <details className="drawer ride-board" open={open}>
      <summary>{c.boardTitle}</summary>
      <div className="drawer-body">
        <ol>
          {rows.map((r, i) => (
            <li key={r.name} data-you={r.you || undefined}>
              <b>{i + 1}</b>
              <span>{r.name}</span>
              <time>{clockOf(r.time)}</time>
            </li>
          ))}
        </ol>
        <p>{mine === null ? `${c.boardEmpty} ` : ""}{c.boardNote}</p>
      </div>
    </details>
  );
}
