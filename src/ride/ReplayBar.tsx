import { copy } from "../data/copy";
import { VIEWS, type MomentKind, type ReplayView } from "./replay";
import { trickText } from "./tricks";

export interface ReplayState {
  at: number;
  view: ReplayView;
  /** How fast it plays: 1 is as it was ridden. */
  rate: number;
  /** Share of the video made so far, while one is being saved. */
  saving: number | null;
  file: { url: string; name: string } | null;
  failed: boolean;
}
export interface MomentCard {
  kind: MomentKind;
  secs: number;
  far: number;
}

const RATES = [0.25, 0.5, 1, 2];
const words = copy.labs.ride.replay;
export const momentName = (m: MomentCard): string => (m.kind === "finish" ? words.kinds.finish : `${words.kinds[m.kind]} ${m.kind === "jump" ? `${m.secs.toFixed(1)} s` : trickText(m.kind, m.kind === "peg" ? m.secs : m.far)}`);

/** The controls under a replay: which moment, from where, save it, and out. */
export default function ReplayBar({
  moments,
  state,
  canSave,
  onPick,
  onView,
  onRate,
  onSave,
  onExit,
}: {
  moments: MomentCard[];
  state: ReplayState;
  canSave: boolean;
  onPick: (i: number) => void;
  onView: (v: ReplayView) => void;
  onRate: (rate: number) => void;
  onSave: () => void;
  onExit: () => void;
}) {
  const busy = state.saving !== null;
  return (
    <div className="ride-replay" role="group" aria-label={words.title}>
      <div className="ride-replay-top">
        <strong>
          <i aria-hidden="true" />
          {words.title}
        </strong>
        <button type="button" className="ride-btn" onClick={onExit} autoFocus>
          {words.exit}
        </button>
      </div>
      <div className="ride-replay-bar">
        {moments.length > 1 ? (
          <div className="ride-replay-row" role="group" aria-label={words.pick}>
            {moments.map((m, i) => (
              <button key={i} type="button" className="ride-btn" aria-pressed={i === state.at} disabled={busy} onClick={() => onPick(i)}>
                {momentName(m)}
              </button>
            ))}
          </div>
        ) : (
          <b className="ride-replay-name">{momentName(moments[0])}</b>
        )}
        <div className="ride-replay-row">
          {VIEWS.map((v) => (
            <button key={v} type="button" className="ride-btn" aria-pressed={v === state.view} disabled={busy} onClick={() => onView(v)}>
              {words.views[v]}
            </button>
          ))}
        </div>
        <div className="ride-replay-row">
          <span className="ride-replay-rates" role="group" aria-label={words.speed}>
            {RATES.map((r) => (
              <button key={r} type="button" className="ride-btn" aria-pressed={r === state.rate} disabled={busy} onClick={() => onRate(r)}>
                {r}×
              </button>
            ))}
          </span>
          {canSave ? (
            state.file ? (
              <a className="ride-btn ride-btn-go ride-replay-file" href={state.file.url} download={state.file.name}>
                {words.again}
              </a>
            ) : (
              <button type="button" className="ride-btn ride-btn-go" disabled={busy} onClick={onSave}>
                {busy ? `${words.saving} ${Math.round(state.saving! * 100)}%` : words.save}
              </button>
            )
          ) : null}
        </div>
        <p role="status">{!canSave ? words.cannot : state.failed ? words.failed : state.file ? words.saved : matchMedia("(pointer: coarse)").matches ? words.turnTouch : words.turnMouse}</p>
      </div>
    </div>
  );
}
