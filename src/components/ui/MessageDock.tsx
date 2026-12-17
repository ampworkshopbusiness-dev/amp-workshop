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
    <div ref={wrap} className="md-dock">
      {open && (
        <section
          className="panel fl-plate md-plate"
          id="md-plate"
          aria-label="Your bike and messages"
        >
          <header className="md-head">
            <b className="md-title">Your bike</b>
            <p className="muted md-note">
              {bike.code
                ? "Signed in with your code. The lab sliders save to it."
                : "Not signed in. Anything you change in the labs stays on this device."}
            </p>
          </header>

          {bike.code ? (
            <>
              <div className="md-code">
                <span className="md-label">Your code</span>
                <span className="md-code-value">{bike.code}</span>
                <span className="md-hint">
                  Type it on any device to get these settings back. It is the only proof the record is yours -
                  there is no password reset, and after about three months the record clears itself.
                </span>
              </div>

              <Thread thread={bike.thread} />

              <label className="md-field-label">
                <span className="md-label">Reply to me at (optional)</span>
                <input
                  className="field md-input"
                  id="md-email"
                  name="email"
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  value={bike.contact.email}
                  placeholder="you@example.com"
                  onChange={(e) => setContact({ email: e.target.value })}
                />
              </label>

              <label className="md-field-label">
                <span className="md-label">Message</span>
                <textarea
                  className="field md-textarea"
                  id="md-message"
                  name="message"
                  rows={3}
                  value={draft}
                  placeholder="What is the bike doing?"
                  onChange={(e) => setDraft(e.target.value)}
                />
              </label>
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
              <p className="muted md-hint">
                This reaches me the same way a text or an Instagram message does - it is not a faster
                queue. For a flat battery on the side of the road, the{" "}
                <Link to="/service" className="md-link">
                  repair service page
                </Link>{" "}
                has what to do without calling.
              </p>
              <div className="md-actions">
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
              <p className="muted md-note">
                You have {fieldCount(bike.labs)} lab setting{fieldCount(bike.labs) === 1 ? "" : "s"} on this device.
                Saving sends them to my server and gives you a code, so the same bike is waiting for you on your
                phone tomorrow.
              </p>
              {fieldCount(bike.labs) === 0 && (
                <p className="muted md-note">
                  Nothing to save yet. Move a slider in any lab, then come back.
                </p>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy || fieldCount(bike.labs) === 0}
                onClick={() => void ask(async () => (await saveBike()).error ?? "")}
              >
                {busy ? "Saving…" : "Save my bike"}
              </button>

              <div className="md-signin">
                <label className="md-field-label" htmlFor="md-code">
                  <span className="md-label">Already have a code?</span>
                  {/*
                    The code is six uppercase characters typed off a screen, so the keyboard
                    has to offer letters, autocorrect must not "fix" them, autofill must not
                    guess at them, and the field has to say what it is out loud.
                  */}
                  <input
                    className="field md-input md-code-input"
                    id="md-code"
                    name="code"
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="6 characters"
                    maxLength={6}
                    autoComplete="username"
                    autoCapitalize="characters"
                    spellCheck={false}
                    inputMode="text"
                  />
                </label>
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
            </>
          )}

          {(bike.error || note) && (
            <p className="md-error" role="status">
              {note || bike.error}
            </p>
          )}
          {bike.syncing && <p className="muted md-label">Saving…</p>}
        </section>
      )}

      <button
        ref={btn}
        type="button"
        className="btn md-trigger"
        aria-expanded={open}
        aria-controls={open ? "md-plate" : undefined}
        aria-label={bike.unseen > 0 ? `Messages, ${bike.unseen} new` : "Messages"}
        title="Messages"
        onClick={() => {
          setOpen((v) => {
            const next = !v;
            if (next) void markRead();
            return next;
          });
          btn.current?.blur();
        }}
      >
        <Bubble />
        <span className="md-trigger-text">{bike.unseen > 0 ? "Reply" : "Messages"}</span>
        {bike.unseen > 0 && (
          <span className="md-badge" aria-label={`${bike.unseen} new`}>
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
      <p className="muted md-note">
        No messages yet. Describe the symptom and what you have already tried. The model, the
        battery, and what it does when you twist the throttle are the three things that decide where
        I start.
      </p>
    );
  }
  return (
    <ul className="md-thread">
      {thread.map((m) => (
        <li key={m.id} className={`md-msg${m.from === "shop" ? " md-msg--shop" : ""}`}>
          <span className="md-msg-meta">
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
      className={`md-small${danger ? " md-small--danger" : ""}`}
    >
      {children}
    </button>
  );
}

function Bubble() {
  return (
    <svg className="md-bubble" width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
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
