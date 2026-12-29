import { useMemo, useState, type ReactNode } from "react";
import { levelBand } from "../../config/progress";
import { LOW_IS_BEST, type RideStats } from "../../config/rating";
import { copy } from "../../data/copy";
import { useMyProfile } from "../../lib/progress";
import { useRiders, type RiderProfile } from "../../lib/riders";
import { Rk } from "./Medal";
import { GearScore, RiderName, StatValue } from "./Profile";
import { BoardList, WorthBadge } from "./Rating";

export type BoardId = "worth" | "level" | keyof RideStats;
/** The boards on offer, a few to a group. */
const GROUPS: { id: string; boards: BoardId[] }[] = [
  { id: "all", boards: ["worth", "level", "gear", "topMph", "wheelieFt", "stoppieFt", "scrapeFt", "pegS", "airS", "wins", "miles", "lapS", "circuitS", "serpentS", "needleS", "dragS", "climbPct"] },
  { id: "tricks", boards: ["wheelieFt", "stoppieFt", "scrapeFt", "pegS", "airS", "topMph"] },
  { id: "races", boards: ["lapS", "circuitS", "serpentS", "needleS", "dragS", "climbPct", "wins"] },
];
const c = copy.ranking;

const scoreOf = (p: RiderProfile, id: BoardId): number => (id === "worth" ? p.worth : id === "level" ? p.level + (p.need ? p.into / p.need : 0) : id === "gear" ? p.gear : p.stats[id]);
const shown = (p: RiderProfile, id: BoardId): ReactNode => {
  if (id === "worth") return <WorthBadge worth={p.worth} />;
  if (id === "gear") return <GearScore score={p.gear} size="sm" />;
  if (id === "level") return <Rk at={levelBand(p.level)}>{p.level}</Rk>;
  /* The whole road is a tie at 100%, so the time settles it. */
  if (id === "climbPct" && p.stats.climbS) return <StatValue stat="climbS" stats={p.stats} share={false} />;
  return <StatValue stat={id} stats={p.stats} share={false} />;
};

/** Riders in order on one board, with this rider slotted in once they have a number for it. */
export function useBoard(id: BoardId): { rows: { name: string; you: boolean; p: RiderProfile }[]; empty: boolean } {
  const me = useMyProfile();
  const riders = useRiders();
  return useMemo(() => {
    const empty = !scoreOf(me, id) && id !== "worth";
    const low = LOW_IS_BEST.has(id as keyof RideStats);
    const all = (empty ? [...riders] : [...riders, me]).sort(
      (a, b) => (low ? scoreOf(a, id) - scoreOf(b, id) : scoreOf(b, id) - scoreOf(a, id)) || (a.stats.climbS || Infinity) - (b.stats.climbS || Infinity) || 0,
    );
    return { rows: all.map((p) => ({ name: p.name, you: p.you, p })), empty };
  }, [me, id, riders]);
}

/** One board. `top` keeps it to that many places, with the rider's own under them. */
export function StatBoard({ id, top }: { id: BoardId; top?: number }) {
  const { rows, empty } = useBoard(id);
  return (
    <div className="ride-board worth-board">
      <BoardList key={id} rows={rows} top={top} label={(r) => <RiderName p={r.p} />} value={(r) => shown(r.p, id)} />
      <p>
        {empty ? c.boardEmpty : ""}
      </p>
    </div>
  );
}

/** Every board: a group, then which one, then the top five and this rider. */
export function StatBoards() {
  const me = useMyProfile();
  const [group, setGroup] = useState(GROUPS[0]);
  const [id, setId] = useState<BoardId>("worth");
  return (
    <div className="boards">
      <div className="boards-head">
        <div className="boards-tabs" role="group" aria-label={c.board}>
          {GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g === group}
              onClick={() => {
                setGroup(g);
                setId(g.boards[0]);
              }}
            >
              {c.groups[g.id]}
            </button>
          ))}
        </div>
        <select className="field" aria-label={c.pickBoard} value={id} onChange={(e) => setId(e.target.value as BoardId)}>
          {group.boards.map((b) => (
            <option key={b} value={b}>
              {c.boards[b]}
            </option>
          ))}
        </select>
      </div>
      <dl className="boards-mine">
        {(["topMph", "wheelieFt", "wins", "miles"] as const).map((k) => (
          <div key={k}>
            <dt>{copy.ranking.profile.stats[k]}</dt>
            <dd>
              <StatValue stat={k} stats={me.stats} />
            </dd>
          </div>
        ))}
      </dl>
      <StatBoard id={id} />
    </div>
  );
}
