import { useMemo, useState, type ReactNode } from "react";
import { LOW_IS_BEST, type RideStats } from "../../config/rating";
import { copy } from "../../data/copy";
import { useMyProfile } from "../../lib/progress";
import { madeUpRiders, type RiderProfile } from "../../lib/riders";
import { GearScore, RiderName, statText } from "./Profile";
import { BoardList, WorthBadge } from "./Rating";

export type BoardId = "worth" | "level" | keyof RideStats;
/** The boards on offer, in the order they are listed. */
export const BOARDS: BoardId[] = ["worth", "level", "gear", "topMph", "wheelieFt", "stoppieFt", "scrapeFt", "airS", "lapS", "circuitS", "dragS", "climbPct", "wins", "miles"];
const c = copy.ranking;

const scoreOf = (p: RiderProfile, id: BoardId): number => (id === "worth" ? p.worth : id === "level" ? p.level + (p.need ? p.into / p.need : 0) : p.stats[id]);
const shown = (p: RiderProfile, id: BoardId): ReactNode => {
  if (id === "worth") return <WorthBadge worth={p.worth} />;
  if (id === "gear") return <GearScore score={p.stats.gear} size="sm" />;
  if (id === "level") return <time>{p.level}</time>;
  /* The whole road is a tie at 100%, so the time settles it. */
  if (id === "climbPct" && p.stats.climbS) return <time>{statText("climbS", p.stats)}</time>;
  return <time>{statText(id, p.stats)}</time>;
};

/** Riders in order on one board, with this rider slotted in once they have a number for it. */
export function useBoard(id: BoardId): { rows: { name: string; you: boolean; p: RiderProfile }[]; empty: boolean } {
  const me = useMyProfile();
  return useMemo(() => {
    const empty = !scoreOf(me, id) && id !== "worth";
    const low = LOW_IS_BEST.has(id as keyof RideStats);
    const all = (empty ? madeUpRiders() : [...madeUpRiders(), me]).sort(
      (a, b) => (low ? scoreOf(a, id) - scoreOf(b, id) : scoreOf(b, id) - scoreOf(a, id)) || (a.stats.climbS || Infinity) - (b.stats.climbS || Infinity) || 0,
    );
    return { rows: all.map((p) => ({ name: p.name, you: p.you, p })), empty };
  }, [me, id]);
}

/** One board. `top` keeps it to that many places, with the rider's own under them. */
export function StatBoard({ id, top }: { id: BoardId; top?: number }) {
  const { rows, empty } = useBoard(id);
  return (
    <div className="ride-board worth-board">
      <BoardList key={id} rows={rows} top={top} label={(r) => <RiderName p={r.p} />} value={(r) => shown(r.p, id)} />
      <p>
        {empty ? `${c.boardEmpty} ` : ""}
        {c.note}
      </p>
    </div>
  );
}

/** Every board behind one row of buttons. */
export function StatBoards({ top }: { top?: number }) {
  const [id, setId] = useState<BoardId>("worth");
  return (
    <div className="boards">
      <div className="boards-pick" role="group" aria-label={c.board}>
        {BOARDS.map((b) => (
          <button key={b} type="button" aria-pressed={b === id} onClick={() => setId(b)}>
            {c.boards[b]}
          </button>
        ))}
      </div>
      <StatBoard id={id} top={top} />
    </div>
  );
}
