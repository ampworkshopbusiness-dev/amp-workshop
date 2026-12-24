import { BoardList } from "../../components/ui/Rating";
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
        <BoardList rows={rows} top={5} value={(r) => <time>{clockOf(r.time)}</time>} />
        <p>{mine === null ? `${c.boardEmpty} ` : ""}{c.boardNote}</p>
      </div>
    </details>
  );
}
