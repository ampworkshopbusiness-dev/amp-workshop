import { useEffect, useState } from "react";
import { ROOM_MAX, type RoomMap, type Setup, type Tape } from "../config/rooms";
import { FriendsList } from "../components/ui/FriendsList";
import { GearScore } from "../components/ui/Profile";
import { inviteFriend } from "../lib/friends";
import { copy } from "../data/copy";
import { clockOf } from "./course/best";
import { JoinCode } from "./JoinCode";
import { join, keepRoom, leave, open, roomLink, sendTape, setRoom, shareLink, startRoom, useLive } from "./live";
import "../styles/live.css";

const c = copy.labs.ride.live;

/** Who is in the room, their gear score, and their time once they are across the line. */
export function RoomList({ times = false }: { times?: boolean }) {
  const { room } = useLive();
  if (!room) return null;
  const list = [...room.players].sort((a, b) => (times ? (a.time ?? 1e9) - (b.time ?? 1e9) : a.id - b.id));
  return (
    <ul className="live-list">
      {list.map((p, i) => (
        <li key={p.id} data-you={p.id === room.you || undefined}>
          {times ? <b className="live-place">{p.time === null ? "–" : i + 1}</b> : null}
          <span className="live-name">
            {p.name}
            {p.id === room.you ? <small>{c.you}</small> : null}
            {p.id === room.host ? <small>{c.host}</small> : null}
          </span>
          {times ? <span className="live-time">{p.time === null ? c.riding : clockOf(p.time)}</span> : <GearScore score={p.gear} size="sm" />}
        </li>
      ))}
    </ul>
  );
}

/** Open a room, send the link, start the race. */
export function LivePanel({ setup, who, onRoom, onClose }: { setup: Setup; who: { name: string; gear: number; build: string }; /** The code was for another map. */ onRoom: (map: RoomMap) => void; onClose: () => void }) {
  const live = useLive();
  const [note, setNote] = useState("");
  const [tab, setTab] = useState<"race" | "friends">("race");
  /* Friends asked to this room. Asking the first one opens it. */
  const [wanted, setWanted] = useState("");
  const [asked, setAsked] = useState<string[]>([]);
  const { room } = live;
  const inRoom = room !== null;
  useEffect(() => {
    if (!wanted || !inRoom) return;
    setWanted("");
    void inviteFriend(wanted, setup.map, live.code).then((ok) => ok && setAsked((l) => [...l, wanted]));
  }, [wanted, inRoom, live.code, setup.map]);
  useEffect(() => setAsked([]), [live.code]);
  const ask = (id: string) => {
    setWanted(id);
    if (!inRoom && !live.joining) void open(setup, who);
  };
  const host = room !== null && room.you === room.host;
  const invite = async () => {
    const did = await shareLink(roomLink(setup.map, live.code), c.inviteText);
    setNote(did === "copied" ? c.copied : did ? "" : c.copyFailed);
  };
  return (
    <div className="ride-pause live" role="dialog" aria-label={c.title}>
      <div className="ride-pause-card">
        <h2>{c.title}</h2>
        <div className="live-tabs" role="group" aria-label={c.title}>
          {(["race", "friends"] as const).map((t) => (
            <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>
              {c.tabs[t]}
            </button>
          ))}
        </div>
        {tab === "friends" ? (
          <>
            <FriendsList onInvite={ask} invited={asked} />
            {asked.length ? <p className="live-note" role="status">{copy.friends.inviteNote}</p> : null}
            {live.error ? <p className="live-error" role="alert">{c.errors[live.error]}</p> : null}
            <div className="ride-pause-actions">
              <button type="button" className="ride-btn" onClick={onClose}>
                {copy.friends.close}
              </button>
            </div>
          </>
        ) : !room ? (
          <>
            <p>{c.body}</p>
            {live.error ? <p className="live-error" role="alert">{c.errors[live.error]}</p> : null}
            <div className="ride-pause-actions">
              <button type="button" className="ride-btn ride-btn-go" autoFocus disabled={live.joining} onClick={() => void open(setup, who)}>
                {live.joining ? c.joining : c.open}
              </button>
              <button type="button" className="ride-btn" onClick={onClose}>
                {c.close}
              </button>
            </div>
            <JoinCode
              onFound={(map, code) => {
                if (map === setup.map) return join(code, who);
                keepRoom(map, code);
                onRoom(map);
              }}
            />
          </>
        ) : (
          <>
            <p className="live-code">
              <span>{c.code}</span>
              <b>{live.code}</b>
              <button type="button" className="ride-btn" onClick={() => void invite()}>
                {c.invite}
              </button>
            </p>
            <p className="live-note" role="status">
              {note || `${room.players.length}/${ROOM_MAX}${c.here}`}
            </p>
            <RoomList />
            {host && setup.map !== "city" ? (
              <div className="ride-select-row">
                <span id="live-bots">{c.bots}</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="live-bots" aria-checked={room.setup.bots} onClick={() => setRoom({ ...setup, bots: !room.setup.bots })} />
              </div>
            ) : null}
            <div className="ride-pause-actions">
              {host ? (
                <button
                  type="button"
                  className="ride-btn ride-btn-go"
                  onClick={() => {
                    /* The laps, level or distance picked on this screen are the race. */
                    setRoom({ ...setup, bots: room.setup.bots });
                    startRoom();
                  }}
                >
                  {c.start}
                </button>
              ) : (
                <p className="live-note">{room.racing ? c.racing : c.waiting}</p>
              )}
              <button type="button" className="ride-btn" onClick={onClose}>
                {c.practice}
              </button>
              <button type="button" className="ride-btn ride-btn-exit" onClick={leave}>
                {c.leave}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/** Sends the run just finished as a link. */
export function ChallengeButton({ take }: { take: () => Tape | null }) {
  const [state, setState] = useState<"" | "busy" | "copied" | "failed">("");
  const [url, setUrl] = useState("");
  const send = async () => {
    setState("busy");
    const tape = url ? null : take();
    const link = url || (tape ? await sendTape(tape) : null);
    if (!link) return setState("failed");
    setUrl(link);
    const did = await shareLink(link, c.challengeText);
    setState(did === "copied" ? "copied" : did ? "" : "failed");
  };
  return (
    <>
      <button type="button" className="ride-btn" disabled={state === "busy"} onClick={() => void send()}>
        {state === "busy" ? c.sending : state === "copied" ? c.copied : c.challenge}
      </button>
      {state === "failed" ? (
        <p className="live-error" role="alert">
          {url ? <input className="live-link" readOnly value={url} aria-label={c.linkLabel} onFocus={(e) => e.target.select()} /> : c.sendFailed}
        </p>
      ) : null}
    </>
  );
}
