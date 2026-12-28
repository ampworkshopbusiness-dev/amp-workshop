import { useState, type FormEvent } from "react";
import { type RoomMap } from "../config/rooms";
import { copy } from "../data/copy";
import { findRoom, type LiveError } from "./live";
import "../styles/live.css";

const c = copy.labs.ride.live;

/** Type a friend's room code. The code knows which map it is for. */
export function JoinCode({ onFound }: { onFound: (map: RoomMap, code: string) => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<LiveError | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const found = await findRoom(code);
    setBusy(false);
    if (typeof found === "string") setError(found);
    else onFound(found.map, found.code);
  };
  return (
    <form className="live-join" onSubmit={(e) => void submit(e)}>
      <label htmlFor="live-code">{c.haveCode}</label>
      {/* Typing here must not steer the bike behind the window. */}
      <input id="live-code" value={code} maxLength={8} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder={c.codeHint} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => e.stopPropagation()} />
      <button type="submit" className="ride-btn" disabled={busy || !code.trim()}>
        {busy ? c.joining : c.joinCta}
      </button>
      {error ? (
        <p className="live-error" role="alert">
          {c.errors[error]}
        </p>
      ) : null}
    </form>
  );
}
