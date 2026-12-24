import { BoardList } from "../../components/ui/Rating";
import { copy } from "../../data/copy";
import { bestLap, clockOf, leaderboard } from "./best";
import type { Track } from "./track";

/** Leaderboard in a drawer: the computer racers' times with the rider's own best among them. */
export function Board({ open = false, track }: { open?: boolean; track?: Track["id"] }) {
  const c = copy.labs.ride;
  const mine = bestLap(track)?.time ?? null;
  const rows = leaderboard(c.boardYou, mine, track);
  return (
    <details className="drawer ride-board" open={open}>
      <summary>{track === "circuit" ? c.boardCircuit : c.boardTitle}</summary>
      <div className="drawer-body">
        <BoardList rows={rows} top={5} value={(r) => <time>{clockOf(r.time)}</time>} />
        <p>{mine === null ? `${c.boardEmpty} ` : ""}{c.boardNote}</p>
      </div>
    </details>
  );
}
