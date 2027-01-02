import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { copy } from "../data/copy";
import { suggest } from "./console";

/** Kept while the page is open, so closing the box loses nothing. */
const past: string[] = [];
let lines: string[] = [];

/** The owner's console, opened with the / key. What each command does is up to `onRun`, which answers in plain lines. */
export function RideConsole({ names, onRun, onClose }: { names: string[]; onRun: (typed: string) => Promise<string[]>; onClose: () => void }) {
  const t = copy.labs.ride.console;
  const [typed, setTyped] = useState("/");
  const [said, setSaid] = useState(lines);
  const at = useRef(past.length);
  const box = useRef<HTMLInputElement>(null);
  useEffect(() => box.current?.focus(), []);
  const ideas = suggest(typed, names).slice(0, 9);
  const say = (more: string[]) => setSaid((lines = [...lines, ...more].slice(-40)));
  const run = async () => {
    const line = typed.trim();
    if (!line || line === "/") return onClose();
    if (past.at(-1) !== line) past.push(line);
    at.current = past.length;
    setTyped("/");
    say([`> ${line}`]);
    say(await onRun(line));
  };
  const onKey = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === "Escape") onClose();
    else if (e.key === "Tab" && ideas.length) setTyped(ideas[0]);
    else if (e.key === "ArrowUp" && past.length) setTyped(past[(at.current = Math.max(0, at.current - 1))]);
    else if (e.key === "ArrowDown" && past.length) setTyped(past[(at.current = Math.min(past.length, at.current + 1))] ?? "/");
    else return;
    e.preventDefault();
  };
  return (
    <form
      className="ride-console"
      onSubmit={(e) => {
        e.preventDefault();
        void run();
      }}
    >
      <div className="ride-console-log" role="log" ref={(el) => void el?.scrollTo(0, el.scrollHeight)}>
        {(said.length ? said : [t.hello]).map((line, i) => (
          <p key={i}>{line}</p>
        ))}
      </div>
      {ideas.length ? (
        <div className="ride-console-ideas">
          {ideas.map((idea) => (
            <button
              type="button"
              key={idea}
              onClick={() => {
                setTyped(idea);
                box.current?.focus();
              }}
            >
              {idea}
            </button>
          ))}
        </div>
      ) : null}
      <div className="ride-console-row">
        <input ref={box} aria-label={t.label} autoComplete="off" autoCapitalize="off" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={onKey} />
        <button type="submit" className="ride-btn">{t.send}</button>
        <button type="button" className="ride-btn" onClick={onClose}>{t.close}</button>
      </div>
    </form>
  );
}
