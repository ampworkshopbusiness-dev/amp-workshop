import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  deleteEverything,
  markRead,
  refresh,
  saveBike,
  sendMessage,
  setContact,
  signIn,
  signOut,
  useBike,
} from "../../lib/customer";
import { fx } from "../../lib/fx";

/**
 * The reader's bike and message thread, from a button fixed bottom-right.
 *
 * There is no account system here: saving hands back a six-character code, and typing
 * that code on another device is the sign-in. That is only honest if the panel says so,
 * so it says so - including that losing the code means losing the record, since nobody
 * can verify it is theirs without it.
 */
export function MessageDock() {
  const bike = useBike();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const wrap = useRef<HTMLDivElement | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);

  // A returning reader should see a reply without opening anything. Once per load, and
  // only while they hold a code, so a first-time visitor triggers no request at all.
  useEffect(() => {
    if (bike.code) void refresh();
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        btn.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open]);

  /** Every action below answers with an error message or an empty string. */
  const ask = async (fn: () => Promise<string>) => {
    setBusy(true);
    setNote("");
    const error = await fn();
    setBusy(false);
    // One voice per round trip: these are the only actions here whose result arrives
    // from a server, so "nothing visibly happened" is otherwise the common outcome.
    if (error) fx("bad");
    else fx("good");
    if (error) setNote(error);
  };

  return (
    <div
      ref={wrap}
      style={{
        position: "fixed",
        right: "max(12px, env(safe-area-inset-right))",
        bottom: "max(12px, env(safe-area-inset-bottom))",
        zIndex: 40,
        display: "grid",
        justifyItems: "end",
        gap: 8,
      }}
    >
      {open && (
        <section
          className="panel"
          aria-label="Your bike and messages"
          style={{
            width: "min(360px, calc(100vw - 28px))",
            maxHeight: "min(74vh, 560px)",
            overflowY: "auto",
            padding: 14,
            display: "grid",
            gap: 12,
            boxShadow: "0 18px 44px var(--scrim)",
          }}
        >
          <header style={{ display: "grid", gap: 3 }}>
            <b style={{ fontSize: 15 }}>Your bike</b>
            <p className="muted" style={{ margin: 0, fontSize: 12.8, lineHeight: 1.55 }}>
              {bike.code
                ? "Signed in with your code. The lab sliders save to it."
                : "Not signed in. Anything you change in the labs stays on this device."}
            </p>
          </header>

          {bike.code ? (
            <>
              <div
                style={{
                  border: "1px solid color-mix(in oklab, var(--volt) 35%, transparent)",
                  background: "color-mix(in oklab, var(--volt) 8%, var(--well))",
                  borderRadius: 12,
                  padding: "10px 12px",
                  display: "grid",
                  gap: 4,
                }}
              >
                <span className="muted" style={{ fontSize: 11.6, letterSpacing: "0.06em", textTransform: "uppercase" }}>
                  Your code
                </span>
                <span style={{ fontFamily: "var(--font-mono)", fontSize: 22, fontWeight: 600, letterSpacing: "0.12em" }}>
                  {bike.code}
                </span>
                <span className="muted" style={{ fontSize: 12.2, lineHeight: 1.5 }}>
                  Type it on any device to get these settings back. It is the only proof the record is yours -
                  there is no password reset, and after about three months the record clears itself.
                </span>
              </div>

              <Thread thread={bike.thread} />

              <label style={{ display: "grid", gap: 5 }}>
                <span className="muted" style={{ fontSize: 12.4 }}>Reply to me at (optional)</span>
                <input
                  className="field"
                  type="email"
                  value={bike.contact.email}
                  placeholder="you@example.com"
                  onChange={(e) => setContact({ email: e.target.value })}
                />
              </label>

              <textarea
                className="field"
                rows={3}
                value={draft}
                placeholder="What is the bike doing?"
                onChange={(e) => setDraft(e.target.value)}
                style={{ resize: "vertical" }}
              />
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || !draft.trim()}
                onClick={() =>
                  void ask(async () => {
                    const error = await sendMessage(draft);
                    if (!error) setDraft("");
                    return error;
                  })
                }
              >
                {busy ? "Sending…" : "Send message"}
              </button>
              <p className="muted" style={{ margin: 0, fontSize: 12.2, lineHeight: 1.55 }}>
                This reaches me the same way a text or an Instagram message does - it is not a faster
                queue. For a flat battery on the side of the road, the{" "}
                <Link to="/service" style={{ color: "var(--volt)" }}>
                  repair service page
                </Link>{" "}
                has what to do without calling.
              </p>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Small
                  onClick={() => {
                    signOut();
                    setOpen(false);
                  }}
                >
                  Sign out here
                </Small>
                <Small
                  danger
                  onClick={() =>
                    void ask(async () => {
                      await deleteEverything();
                      setOpen(false);
                      return "";
                    })
                  }
                >
                  Delete my record
                </Small>
              </div>
            </>
          ) : (
            <>
              <p className="muted" style={{ margin: 0, fontSize: 13.4, lineHeight: 1.62 }}>
                You have {fieldCount(bike.labs)} lab setting{fieldCount(bike.labs) === 1 ? "" : "s"} on this device.
                Saving sends them to my server and gives you a code, so the same bike is waiting for you on your
                phone tomorrow.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => void ask(async () => (await saveBike()).error ?? "")}
              >
                {busy ? "Saving…" : fieldCount(bike.labs) ? "Save my bike" : "Save an empty bike"}
              </button>

              <div style={{ display: "grid", gap: 7, borderTop: "1px solid var(--line)", paddingTop: 12 }}>
                <span className="muted" style={{ fontSize: 12.8 }}>Already have a code?</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    className="field"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="6 characters"
                    maxLength={6}
                    style={{ fontFamily: "var(--font-mono)", letterSpacing: "0.1em", textTransform: "uppercase" }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={busy || codeInput.trim().length < 6}
                    onClick={() =>
                      void ask(async () => {
                        const error = await signIn(codeInput);
                        if (!error) setCodeInput("");
                        return error;
                      })
                    }
                  >
                    Open
                  </button>
                </div>
              </div>
            </>
          )}

          {(bike.error || note) && (
            <p
              style={{
                margin: 0,
                fontSize: 13,
                lineHeight: 1.55,
                color: "var(--danger-soft)",
                border: "1px solid color-mix(in oklab, var(--danger) 35%, transparent)",
                background: "color-mix(in oklab, var(--danger) 8%, var(--well))",
                borderRadius: 10,
                padding: "9px 11px",
              }}
            >
              {note || bike.error}
            </p>
          )}
          {bike.syncing && <p className="muted" style={{ margin: 0, fontSize: 12.4 }}>Saving…</p>}
        </section>
      )}

      <button
        ref={btn}
        type="button"
        className="btn"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next) void markRead();
            return next;
          });
          btn.current?.blur();
        }}
        style={{
          gap: 8,
          padding: "11px 15px",
          fontSize: 13.5,
          position: "relative",
          background: "var(--panel)",
          borderColor: open ? "color-mix(in oklab, var(--volt) 55%, transparent)" : "var(--line)",
          color: "var(--text)",
          boxShadow: "0 10px 26px var(--scrim)",
        }}
      >
        <Bubble />
        {bike.unseen > 0 ? "Reply" : "Messages"}
        {bike.unseen > 0 && (
          <span
            aria-label={`${bike.unseen} new`}
            style={{
              position: "absolute",
              top: -6,
              right: -6,
              minWidth: 19,
              height: 19,
              borderRadius: 999,
              background: "var(--danger)",
              color: "var(--text)",
              fontFamily: "var(--font-mono)",
              fontSize: 11.5,
              fontWeight: 700,
              display: "grid",
              placeItems: "center",
              padding: "0 4px",
            }}
          >
            {bike.unseen}
          </span>
        )}
      </button>
    </div>
  );
}

/** How many individual settings the labs hold, for the "what will be saved" line. */
function fieldCount(labs: Record<string, Record<string, string | number | boolean>>): number {
  return Object.values(labs).reduce((n, lab) => n + Object.keys(lab).length, 0);
}

function Thread({ thread }: { thread: { id: string; at: number; from: "them" | "shop"; text: string }[] }) {
  if (!thread.length) {
    return (
      <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
        No messages yet. Describe the symptom and what you have already tried. The model, the
        battery, and what it does when you twist the throttle are the three things that decide where
        I start.
      </p>
    );
  }
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
      {thread.map((m) => (
        <li
          key={m.id}
          style={{
            alignSelf: m.from === "shop" ? "start" : "end",
            maxWidth: "88%",
            borderRadius: 12,
            padding: "9px 11px",
            fontSize: 13.4,
            lineHeight: 1.6,
            background: m.from === "shop" ? "color-mix(in oklab, var(--volt) 12%, var(--well))" : "var(--well)",
            border: `1px solid color-mix(in oklab, ${m.from === "shop" ? "var(--volt)" : "var(--line)"} 40%, transparent)`,
          }}
        >
          <span
            className="muted"
            style={{ display: "block", fontSize: 11, letterSpacing: "0.05em", textTransform: "uppercase", marginBottom: 3 }}
          >
            {m.from === "shop" ? "Amp Workshop" : "You"} · {new Date(m.at).toLocaleDateString()}
          </span>
          {m.text}
        </li>
      ))}
    </ul>
  );
}

function Small({
  children,
  onClick,
  danger,
}: {
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        background: "none",
        border: "none",
        cursor: "pointer",
        padding: 0,
        fontSize: 12.6,
        textDecoration: "underline",
        color: danger ? "var(--danger)" : "var(--muted)",
      }}
    >
      {children}
    </button>
  );
}

function Bubble() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H10l-4.4 3.4a.6.6 0 0 1-1-.5V16h-.1A2.5 2.5 0 0 1 4 13.5Z"
        fill="none"
        stroke="var(--volt)"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}
