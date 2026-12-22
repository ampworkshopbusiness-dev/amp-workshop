import { useEffect, useState } from "react";
import type { Patches } from "../data/content";
import { listTasks, type LiveDoc, type Task } from "./store";
import { buildHandoff } from "./handoff";

/**
 * The handoff tab: one document that lets any other assistant pick the project up.
 *
 * It is generated on demand rather than stored, because a handoff that goes stale is
 * worse than none - the whole value is that the numbers come out of the bundle that is
 * currently running. The token field is read nowhere in here on purpose; the note about
 * it is the only mention, and it says what was left out rather than what it is.
 */

export function HandoffTab({ live, draft }: { live: LiveDoc | null; draft: Patches }) {
  const [includePatches, setIncludePatches] = useState(true);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [queueReached, setQueueReached] = useState(false);
  const [text, setText] = useState("");
  const [done, setDone] = useState("");
  const [copied, setCopied] = useState(false);

  async function load() {
    let found: Task[] = [];
    let reached = false;
    try {
      found = await listTasks();
      reached = true;
    } catch {
      /* No queue from a plain `npm run dev` - the document says so instead of guessing. */
    }
    setTasks(found);
    setQueueReached(reached);
    setText(
      buildHandoff({
        rev: live?.rev ?? 0,
        published: live?.patches ?? {},
        draft,
        tasks: found,
        origin: location.origin,
        queueReached: reached,
        includePatches,
      }),
    );
    setDone(new Date().toLocaleString());
  }

  useEffect(() => {
    void load();
    // Re-derived whenever the overlay or the local draft changes underneath it.
  }, [live, draft, includePatches]);

  const words = text ? text.trim().split(/\s+/).length : 0;

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16, display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Handoff for another AI or developer</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          One paste-ready brief covering the business facts, the routes, the content graph, the lab settings, the
          preference defaults, the rules to keep, and what is still waiting on you. Counts and ranges come from
          the running site, so it can&apos;t go stale the way a written memo does.
        </p>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn btn-primary" onClick={() => void load()}>
            Regenerate
          </button>
          <button
            type="button"
            className="btn"
            disabled={!text}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
                setDone(`Copied ${new Date().toLocaleTimeString()} - paste it straight into another assistant.`);
              } catch {
                setDone("The clipboard is blocked here. Select the text below and copy it by hand, or download it.");
              }
            }}
          >
            {copied ? "Copied" : "Copy handoff"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!text}
            onClick={() => {
              const a = document.createElement("a");
              a.href = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
              a.download = `AMPHANDOFF-${new Date().toISOString().slice(0, 10)}.md`;
              a.click();
              URL.revokeObjectURL(a.href);
              setDone("Saved. Drop it in the repo as AMPHANDOFF.md and commit it with your change.");
            }}
          >
            Download .md
          </button>
        </div>

        <label style={{ display: "flex", gap: 7, alignItems: "center", fontSize: "calc(13px * var(--text-scale))", cursor: "pointer" }}>
          <input type="checkbox" checked={includePatches} onChange={(e) => setIncludePatches(e.target.checked)} />
          Include the published patch list ({Object.keys(live?.patches ?? {}).length}) and this browser&apos;s
          draft ({Object.keys(draft).length})
        </label>

        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          {text
            ? `${words.toLocaleString("en-US")} words · generated ${done} · ${
                queueReached
                  ? `${tasks.filter((t) => t.status === "open").length} open request(s) folded in`
                  : "the task queue wasn't reachable from here, so the document says so"
              }`
            : "Building the document…"}
          <br />
          It never includes the deploy token, the session cookie, the KV namespace contents, or any customer
          message or saved bike. Neither credential reaches this page anyway -
          sign-in leaves the browser holding only an httpOnly cookie that page scripts cannot read.
        </p>
        <p style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          The rules section is the part worth reading twice. Everything else an assistant can derive; the
          parts it can&apos;t are the prices you set, the honesty badges on the labs, and the standing
          instruction not to invent a number.
        </p>
      </div>

      {text ? (
        <pre
          style={{
            margin: 0,
            maxHeight: 520,
            overflow: "auto",
            background: "var(--well-deep)",
            border: "1px solid var(--line)",
            borderRadius: 12,
            padding: 14,
            fontFamily: "var(--font-mono)",
            fontSize: "calc(13px * var(--text-scale))",
            lineHeight: 1.6,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {text}
        </pre>
      ) : null}
    </div>
  );
}
