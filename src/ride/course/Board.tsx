import { StatBoard } from "../../components/ui/Boards";
import { copy } from "../../data/copy";

const c = copy.labs.ride;
const BOARD = {
  dirt: { id: "lapS", title: c.boardTitle },
  circuit: { id: "circuitS", title: c.boardCircuit },
  serpent: { id: "serpentS", title: c.boardSerpent },
  needle: { id: "needleS", title: c.boardNeedle },
  climb: { id: "climbPct", title: copy.ranking.ride.boardClimb },
  strip: { id: "dragS", title: copy.ranking.ride.boardStrip },
} as const;

/** The board for one kind of race, in a drawer, for the result cards. */
export function Board({ race }: { race: keyof typeof BOARD }) {
  return (
    <details className="drawer race-board" open>
      <summary>{BOARD[race].title}</summary>
      <div className="drawer-body">
        <StatBoard id={BOARD[race].id} top={5} />
      </div>
    </details>
  );
}
