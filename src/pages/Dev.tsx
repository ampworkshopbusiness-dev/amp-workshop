import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { useSeo } from "../lib/useSeo";
import { pageMeta } from "../config/pages";
import {
  imageSlots,
  leafLabel,
  leafPages,
  listLeaves,
  partitionPatches,
  readPath,
  type Leaf,
  type Patches,
} from "../data/content";
import type { InboxSummary, InboxThread, DevLog } from "../dev/store";
import { HandoffTab } from "../dev/HandoffTab";
import { StampCardsTab } from "../dev/StampCardsTab";
import { captchaConfigured, solve } from "../lib/captcha";
import { copy as siteCopy } from "../data/copy";
import { symptoms, validateContent } from "../data";
import {
  bundledValue,
  clearLegacyKeys,
  deleteReview,
  deleteSuggestion,
  deleteTask,
  dropDraft,
  fetchLive,
  fetchLog,
  getDraft,
  isUnlocked,
  listHistory,
  listInbox,
  markInboxRead,
  panelSignIn,
  panelSignOut,
  readInbox,
  replyInbox,
  listReviews,
  listSuggestions,
  listTasks,
  publish,
  revertToBundled,
  rollback,
  saveTask,
  sessionStatus,
  shrink,
  stageEdit,
  undoDepth,
  undoEdit,
  unlock,
  updateReview,
  updateSuggestion,
  updateTask,
  uploadDataUrl,
  type LiveDoc,
  type Revision,
  type Review,
  type SessionStatus,
  type Suggestion,
  type Task,
} from "../dev/store";

/**
 * The owner-facing editing surface.
 *
 * Every change mutates the loaded content graph in place and stages a patch;
 * publishing writes the patch document to KV, which the site reads at boot. That
 * is the loop: edit on a phone, publish, reload, a visitor sees it - no build, no
 * deploy, no git. The trade-off is stated on the page: the repo does not learn
 * about these edits until they are folded back in from the Sync tab.
 */

const KEEP_REVISIONS = 30;

type Tab =
  | "content"
  | "photos"
  | "inbox"
  | "stamps"
  | "log"
  | "suggestions"
  | "reviews"
  | "tasks"
  | "handoff"
  | "history"
  | "sync";

const TABS: { id: Tab; label: string }[] = [
  { id: "content", label: "Content" },
  { id: "photos", label: "Photos" },
  { id: "inbox", label: "Customers" },
  { id: "stamps", label: siteCopy.stamps.ownerTab },
  { id: "log", label: "Log" },
  { id: "suggestions", label: "Suggestions" },
  { id: "reviews", label: "Reviews" },
  { id: "tasks", label: "Ask Qoder" },
  { id: "handoff", label: "Handoff" },
  { id: "history", label: "History" },
  { id: "sync", label: "Sync" },
];

function Notice({ msg }: { msg: { tone: "ok" | "bad" | "muted"; text: string } | null }) {
  if (!msg) return null;
  const color = msg.tone === "ok" ? "var(--volt)" : msg.tone === "bad" ? "var(--danger)" : "var(--muted)";
  return (
    <p style={{ color, fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.55, margin: "10px 0 0" }} role="status">
      {msg.text}
    </p>
  );
}

/**
 * One editable leaf.
 *
 * Committed on blur or Enter rather than per keystroke: each commit writes into the
 * running graph, and doing that on every character would repaint the page
 * underneath and bury the undo stack.
 */
function LeafField({ path, value, onChanged }: { path: string; value: Leaf; onChanged: () => void }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(readPath(path) ?? "")), [path]);

  const long = String(value).length > 64;
  const base = typeof value;
  const current = readPath(path);
  const original = bundledValue(path);
  const differsFromCode = original !== undefined && original !== current;

  function commit() {
    let next: Leaf;
    if (base === "number") {
      const n = Number(text);
      if (!Number.isFinite(n)) {
        setText(String(current ?? ""));
        return;
      }
      next = n;
    } else if (base === "boolean") {
      next = text.trim().toLowerCase() === "true";
    } else {
      next = text;
    }
    if (next === current) return;
    if (!stageEdit(path, next).ok) setText(String(current ?? ""));
    onChanged();
  }

  return (
    <div className="panel-flat" style={{ padding: 12, display: "grid", gap: 6 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <strong style={{ fontSize: "calc(13px * var(--text-scale))", fontWeight: 660 }}>{leafLabel(path)}</strong>
        {path in getDraft() ? <span className="chip" style={{ color: "var(--volt)" }}>draft</span> : null}
        {differsFromCode ? <span className="chip">published</span> : null}
        <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)", marginLeft: "auto" }}>
          {path}
        </span>
      </div>
      <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
        {leafPages(path).length ? `shows on ${leafPages(path).join(", ")}` : "site content"}
      </span>
      {long ? (
        <textarea
          className="field"
          rows={Math.min(10, Math.max(2, Math.ceil(text.length / 70)))}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          style={{ resize: "vertical", fontFamily: "inherit", lineHeight: 1.55 }}
        />
      ) : (
        <input
          className="field"
          value={text}
          inputMode={base === "number" ? "decimal" : "text"}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      )}
      {differsFromCode ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
            code says <code style={{ fontFamily: "var(--font-mono)" }}>{String(original)}</code>
          </span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "5px 10px", fontSize: "calc(13px * var(--text-scale))" }}
            onClick={() => {
              revertToBundled(path);
              setText(String(readPath(path) ?? ""));
              onChanged();
            }}
          >
            Revert to code
          </button>
        </div>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ gate */

export function Dev() {
  // Same registry as every other page, so the title can't drift from the one the
  // shell ships. Not in `ROUTES` (the route is `hidden`), so no file is pre-rendered
  // for it; `noindex` covers the case where someone links to it anyway.
  useSeo(pageMeta("/dev"));
  const [open, setOpen] = useState(() => isUnlocked());
  const [note, setNote] = useState("");

  useEffect(() => {
    clearLegacyKeys();
    if (!isUnlocked()) return;
    let cancelled = false;
    void sessionStatus().then(({ status }) => {
      if (cancelled || !status || status.signedIn) return;
      unlock(false);
      setOpen(false);
      setNote("That session has run out. Sign in again.");
    });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!open) return <Gate note={note} onOpen={() => setOpen(true)} />;
  return (
    <Studio
      onLock={() => {
        void panelSignOut();
        setOpen(false);
      }}
    />
  );
}

/**
 * The sign-in screen.
 *
 * This used to compare a passcode compiled into the bundle, which is not authentication -
 * anyone who opens devtools can read it. It now posts to `/api/session`, which checks the
 * passcode against `DEV_PASSCODE` on the server, behind a bot check and a per-address
 * throttle, and answers with a 12-hour httpOnly cookie. Nothing the browser can hand to a
 * script comes back.
 */
function Gate({ onOpen, note }: { onOpen: () => void; note: string }) {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(note);
  const [offline, setOffline] = useState("");

  useEffect(() => {
    let cancelled = false;
    void sessionStatus().then(({ status, error }) => {
      if (cancelled) return;
      if (!status) setOffline(error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      // "" when the widget isn't configured, or the visitor didn't clear it. The server
      // decides whether that is survivable; this never claims a check happened that didn't.
      const token = captchaConfigured() ? await solve("dev-signin") : "";
      await panelSignIn(pass, token);
      unlock(true);
      onOpen();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page-narrow">
      <form onSubmit={submit} className="panel" style={{ padding: 22, display: "grid", gap: 12 }}>
        <h1 style={{ fontSize: "calc(24px * var(--text-scale))", fontWeight: 760, margin: 0, letterSpacing: "-0.025em" }}>Developer panel</h1>
        <p className="muted" style={{ fontSize: "calc(14px * var(--text-scale))", lineHeight: 1.65, margin: 0 }}>
          Edit live text, add photos, and queue changes for Qoder from anywhere. Enter the passcode below to open
          the panel.
        </p>
        <input
          className="field"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          placeholder="Passcode"
          value={pass}
          onChange={(e) => setPass(e.target.value)}
        />
        {err ? <p style={{ color: "var(--danger)", fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{err}</p> : null}
        <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          <button type="submit" className="btn btn-primary" disabled={busy || !pass.trim()}>
            {busy ? "Checking…" : "Open panel"}
          </button>
          <a href="/" className="btn btn-ghost" style={{ padding: "11px 16px" }}>
            View site
          </a>
        </div>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "4px 0 0" }}>
          The passcode is checked on the server, not here. A right answer opens a 12-hour session that works on
          the editing endpoints.
          {captchaConfigured()
            ? " A bot check runs before it is accepted; tick the box that appears on screen."
            : " No bot check is configured on this build, so a wrong passcode is only stopped by the per-address rate limit."}
        </p>
        {offline ? (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
            {offline} Editing and preview still work; publishing needs the functions running.
          </p>
        ) : null}
      </form>
    </div>
  );
}

/* ---------------------------------------------------------------- studio */

function Studio({ onLock }: { onLock: () => void }) {
  /** Bumped by every staged edit so open pages re-read the mutated graph. */
  const [, setTick] = useState(0);
  const { pathname } = useLocation();
  const [tab, setTab] = useState<Tab>("content");
  const [live, setLive] = useState<LiveDoc | null>(null);
  const [draft, setDraftState] = useState<Patches>(() => getDraft());
  const [query, setQuery] = useState("");
  const [onlyDraft, setOnlyDraft] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "muted"; text: string } | null>(null);
  const [session, setSession] = useState<SessionStatus | null>(null);
  const [leaves, setLeaves] = useState(() => listLeaves());

  useEffect(() => {
    let cancelled = false;
    fetchLive().then((doc) => {
      if (!cancelled) setLive(doc);
    });
    void sessionStatus().then(({ status }) => {
      if (!cancelled) setSession(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const draftCount = Object.keys(draft).length;

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return leaves
      .filter((l) => (onlyDraft ? l.path in draft : true))
      .filter((l) => !q || l.path.toLowerCase().includes(q) || String(l.value).toLowerCase().includes(q))
      .slice(0, 150);
  }, [leaves, query, onlyDraft, draft]);

  function refreshed() {
    setDraftState(getDraft());
    setLeaves(listLeaves());
    setTick((t) => t + 1);
  }

  async function doPublish() {
    setBusy(true);
    setMsg(null);
    try {
      const merged = { ...(live?.patches ?? {}), ...draft };
      const { ok, refused } = partitionPatches(merged);
      if (!Object.keys(ok).length && refused.length) {
        setMsg({
          tone: "bad",
          text: `Nothing to publish: ${refused.length} staged ${refused.length === 1 ? "path" : "paths"} no longer exist in the deployed code. Rebuild or drop them from the draft.`,
        });
        return;
      }
      const doc = await publish(ok, `${draftCount} edit${draftCount === 1 ? "" : "s"} from /dev`);
      setLive(doc);
      dropDraft();
      setDraftState({});
      setMsg({
        tone: "ok",
        text: refused.length
          ? `Published as r${doc.rev}. Dropped ${refused.length} stale ${refused.length === 1 ? "path" : "paths"}: ${refused.slice(0, 3).join(", ")}${refused.length > 3 ? "…" : ""}`
          : `Published as r${doc.rev}. Visitors see it within about 30 seconds.`,
      });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Publish failed. Nothing was changed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page">
      <header style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", marginBottom: 14 }}>
        <h1 style={{ fontSize: "calc(25px * var(--text-scale))", fontWeight: 770, margin: 0, letterSpacing: "-0.025em" }}>Developer panel</h1>
        <span className="chip" style={{ color: live && live.rev ? "var(--volt)" : "var(--muted)" }}>
          live r{live?.rev ?? 0}
        </span>
        {draftCount ? (
          <span className="chip" style={{ color: "var(--warn)" }}>
            {draftCount} in draft
          </span>
        ) : null}
        <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)", marginLeft: "auto" }}>
          {pathname}
        </span>
      </header>

      <div className="panel" style={{ padding: 14, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" className="btn btn-primary" onClick={doPublish} disabled={busy || !draftCount}>
            {busy ? "Publishing…" : "Publish to live site"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!undoDepth()}
            onClick={() => {
              const path = undoEdit();
              refreshed();
              setMsg({ tone: "muted", text: path ? `Undid ${path}.` : "Nothing left to undo." });
            }}
          >
            Undo last edit
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={!draftCount}
            onClick={() => {
              dropDraft();
              setDraftState({});
              setMsg({ tone: "muted", text: "Draft list cleared. The published site never changed." });
            }}
          >
            Clear draft list
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => location.reload()}>
            Reload
          </button>
          <button type="button" className="btn btn-ghost" onClick={onLock} style={{ marginLeft: "auto" }}>
            Lock
          </button>
        </div>
        <SessionRow session={session} />
        <Notice msg={msg} />
      </div>

      <nav style={{ display: "flex", gap: 6, flexWrap: "wrap", margin: "16px 0 14px" }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className="btn"
            style={{
              padding: "8px 13px",
              fontSize: "calc(13px * var(--text-scale))",
              background: tab === t.id ? "var(--raise)" : "transparent",
              border: `1px solid ${tab === t.id ? "var(--volt)" : "var(--line)"}`,
              color: tab === t.id ? "var(--text)" : "var(--muted)",
            }}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {tab === "content" ? (
        <ContentTab
          shown={shown}
          total={leaves.length}
          query={query}
          setQuery={setQuery}
          onlyDraft={onlyDraft}
          setOnlyDraft={setOnlyDraft}
          onChanged={() => {
            refreshed();
            setMsg({ tone: "muted", text: "Staged. Visitors still see the published version." });
          }}
        />
      ) : null}
      {tab === "photos" ? (
        <PhotosTab
          onStaged={(text) => {
            refreshed();
            setMsg({ tone: "ok", text });
          }}
        />
      ) : null}
      {tab === "inbox" ? <InboxTab /> : null}
      {tab === "stamps" ? <StampCardsTab /> : null}
      {tab === "log" ? <LogTab /> : null}
      {tab === "suggestions" ? <SuggestionsTab /> : null}
      {tab === "reviews" ? <ReviewsTab /> : null}
      {tab === "tasks" ? <TasksTab /> : null}
      {tab === "handoff" ? <HandoffTab live={live} draft={draft} /> : null}
      {tab === "history" ? (
        <HistoryTab
          live={live}
          onDone={(text) => {
            setMsg({ tone: "ok", text });
            fetchLive().then(setLive);
          }}
        />
      ) : null}
      {tab === "sync" ? <SyncTab live={live} draft={draft} /> : null}

      <hr style={{ border: 0, borderTop: "1px solid var(--line-soft)", margin: "28px 0 16px" }} />
      <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.65, margin: 0 }}>
        Published edits live in KV, not in the repository. The code is the fallback whenever the store is
        empty or unreachable, so keep the two in step from the Sync tab.
      </p>
    </div>
  );
}

/**
 * Where the credential lives, stated plainly, because the honest answer is the useful one:
 * nothing here can be copied out of the browser and replayed elsewhere.
 */
function SessionRow({ session }: { session: SessionStatus | null }) {
  if (!session) {
    return (
      <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
        Can&apos;t reach the session endpoint, so this browser can&apos;t tell whether writes are
        authorised. Editing and preview still work locally.
      </p>
    );
  }
  const left = session.expiresAt ? Math.max(0, Math.round((session.expiresAt - Date.now()) / 60_000)) : 0;
  return (
    <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
      {session.signedIn
        ? `Signed in for about ${left >= 60 ? `${Math.round(left / 60)} hours` : `${left} minutes`}. The credential is an ` +
          "httpOnly cookie the page can't read, so there is nothing here to copy out."
        : "No valid session on this browser. Saving will ask you to sign in again."}
    </p>
  );
}

/* ------------------------------------------------------------- content */

function ContentTab({
  shown,
  total,
  query,
  setQuery,
  onlyDraft,
  setOnlyDraft,
  onChanged,
}: {
  shown: { path: string; value: Leaf }[];
  total: number;
  query: string;
  setQuery: (v: string) => void;
  onlyDraft: boolean;
  setOnlyDraft: (v: boolean) => void;
  onChanged: () => void;
}) {
  const problems = validateContent(symptoms);
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 14, display: "grid", gap: 10 }}>
        <input
          className="field"
          placeholder={`Search ${total} editable strings - a word, or a prefix like site.service`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 7, alignItems: "center", fontSize: "calc(13px * var(--text-scale))", cursor: "pointer" }}>
            <input type="checkbox" checked={onlyDraft} onChange={(e) => setOnlyDraft(e.target.checked)} />
            Draft changes only
          </label>
          <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
            showing {shown.length} of {total}
          </span>
        </div>
        {problems.length ? (
          <p style={{ color: "var(--warn)", fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
            Content validator reports {problems.length} issue{problems.length === 1 ? "" : "s"} against the
            loaded data: {problems.slice(0, 3).join(" · ")}
            {problems.length > 3 ? " …" : ""}
          </p>
        ) : null}
      </div>

      {shown.map((l) => (
        <LeafField key={l.path} path={l.path} value={l.value} onChanged={onChanged} />
      ))}
      {!shown.length ? (
        <p className="muted" style={{ fontSize: "calc(13.5px * var(--text-scale))" }}>
          Nothing matches. Try a phrase you saw on the site, or a prefix like <code>symptoms.4</code>.
        </p>
      ) : null}
    </div>
  );
}

/* -------------------------------------------------------------- photos */

function PhotosTab({ onStaged }: { onStaged: (text: string) => void }) {
  const [slots] = useState(() => imageSlots());
  const [slot, setSlot] = useState("");
  const [preview, setPreview] = useState("");
  const [bytes, setBytes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  async function attach() {
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setMsg({ tone: "bad", text: "Choose a photo first." });
      return;
    }
    if (!slot) {
      setMsg({ tone: "bad", text: "Pick the slot the photo belongs to." });
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const dataUrl = await shrink(file);
      setPreview(dataUrl);
      setBytes(Math.floor((dataUrl.length * 3) / 4));
      const body = await uploadDataUrl(dataUrl, file.name);
      if (!body.url) throw new Error("The upload came back without a URL.");

      const owner = slot.slice(0, -".src".length);
      const today = new Date().toISOString().slice(0, 10);
      // A brand slot keeps its own kind and its own credit. Stamping every upload
      // "own photo" would put a false provenance claim on someone else's trademark,
      // which is the exact thing the field exists to prevent.
      const isLogo = String(readPath(`${owner}.kind`) ?? "") === "logo";
      const attempts: [string, Leaf][] = [
        [slot, body.url],
        [`${owner}.license`, isLogo ? "fair-use-comment" : "own-photo"],
        [
          `${owner}.credit`,
          isLogo
            ? `Brand mark supplied by the owner, uploaded ${today} from the dev panel`
            : `Own photo, uploaded ${today} from the dev panel`,
        ],
      ];
      if (!isLogo) attempts.push([`${owner}.kind`, "photo"]);

      const staged = attempts
        .filter(([path, value]) => stageEdit(path, value).ok)
        .map(([path]) => path.split(".").pop());

      onStaged(
        `${isLogo ? "Brand mark" : "Photo"} uploaded and staged on ${owner} (${staged.join(", ")}). Open the page it belongs to, then publish.`,
      );
      setMsg({ tone: "ok", text: "Attached to the draft - the live site is unchanged until you publish." });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Upload failed." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel" style={{ padding: 16, display: "grid", gap: 12 }}>
      <div>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>Put a photo in an existing slot</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          A photo from your phone is downscaled to 1600px and re-encoded before upload, then labelled{" "}
          <code>photo</code> with your own credit. Slots named <code>site › &lt;brand&gt;</code> hold brand
          marks. They keep their <code>logo</code> label and are credited as supplied by you, so a
          manufacturer's mark never gets filed as your own photograph. Adding an image where the page has
          no slot is a code change - that one goes in the Ask Qoder tab.
        </p>
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ fontSize: "calc(13px * var(--text-scale))" }}
        onChange={() => {
          const f = fileRef.current?.files?.[0];
          setMsg(f ? { tone: "ok", text: `${f.name} - ${(f.size / 1024).toFixed(0)} kB on disk.` } : null);
        }}
      />

      <label style={{ display: "grid", gap: 6 }}>
        <span style={{ fontSize: "calc(13px * var(--text-scale))", fontWeight: 640 }}>Attach to slot</span>
        <select className="field" value={slot} onChange={(e) => setSlot(e.target.value)}>
          <option value="">Choose one of {slots.length} image slots…</option>
          {slots.map((s) => (
            <option key={s.path} value={s.path}>
              {s.owner} - {String(readPath(s.path) ?? "no image")}
            </option>
          ))}
        </select>
      </label>

      {preview ? (
        <>
          <img
            src={preview}
            alt="The photo you are about to publish"
            style={{ width: "100%", borderRadius: 12, border: "1px solid var(--line)" }}
          />
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>Re-encoded to {(bytes / 1024).toFixed(0)} kB.</p>
        </>
      ) : null}

      <button type="button" className="btn btn-primary" onClick={attach} disabled={busy} style={{ justifySelf: "start" }}>
        {busy ? "Uploading…" : "Upload and stage"}
      </button>
      <Notice msg={msg} />
    </div>
  );
}

/* --------------------------------------------------------------- tasks */

/**
 * Reader enquiries and their saved bikes.
 *
 * The thread is what a customer typed; the settings are what they left in the labs,
 * which is usually more useful than a description of the symptom. Reading a record
 * here also marks it seen, so the "awaiting" count means "answered or not" rather
 * than "the customer opened the panel".
 */
function InboxTab() {
  const [rows, setRows] = useState<InboxSummary[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<InboxThread | null>(null);
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "muted"; text: string } | null>(null);

  async function load() {
    try {
      setRows(await listInbox());
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Inbox unreachable." });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function show(code: string) {
    setOpen(code);
    setDetail(null);
    try {
      setDetail(await readInbox(code));
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Could not open that record." });
    }
  }

  async function send() {
    if (!open || !reply.trim()) return;
    setBusy(true);
    try {
      await replyInbox(open, reply.trim());
      setReply("");
      await show(open);
      await load();
      setMsg({ tone: "ok", text: "Sent. They see it next time they open the message panel." });
    } catch (e) {
      setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Could not send." });
    } finally {
      setBusy(false);
    }
  }

  async function seen(code: string) {
    try {
      const next = await markInboxRead(code);
      setRows((r) => r.map((x) => (x.code === code ? next : x)));
    } catch {
      /* A stuck badge is not worth an error banner. */
    }
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Customer records</h2>
          <button type="button" className="btn btn-ghost" style={{ padding: "6px 11px", fontSize: "calc(13px * var(--text-scale))" }} onClick={() => void load()}>
            Reload
          </button>
          <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}>{rows.length} total</span>
        </div>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          Everyone who saved a bike or sent a message. The code opens the same settings on any device - type it
          into the message panel on the live site to ride around in their lab. Records clear out after about
          three months, and you cannot delete one here; the customer deletes it from their own panel.
        </p>
        <Notice msg={msg} />
      </div>

      {!rows.length && (
        <p className="muted" style={{ fontSize: "calc(13.5px * var(--text-scale))" }}>
          Nothing yet. This stays empty until a reader saves a bike or writes to you.
        </p>
      )}

      {rows.length > 0 && (
        <div style={{ display: "grid", gap: 8 }}>
          {rows.map((r) => (
            <div key={r.code} className="panel-flat" style={{ padding: "11px 13px", display: "grid", gap: 6 }}>
              <div style={{ display: "flex", gap: 9, alignItems: "center", flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn"
                  style={{
                    padding: "5px 10px",
                    fontSize: "calc(13px * var(--text-scale))",
                    fontFamily: "var(--font-mono)",
                    letterSpacing: "0.1em",
                    background: open === r.code ? "var(--raise)" : "var(--well)",
                    borderColor: open === r.code ? "var(--volt)" : "var(--line)",
                  }}
                  onClick={() => void show(r.code)}
                >
                  {r.code}
                </button>
                {r.awaiting > 0 && (
                  <span className="chip" style={{ color: "var(--warn)", borderColor: "color-mix(in oklab, var(--warn) 45%, transparent)" }}>
                    {r.awaiting} awaiting
                  </span>
                )}
                <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                  {new Date(r.updatedAt).toLocaleString()} · {r.messages} message{r.messages === 1 ? "" : "s"}
                  {r.place ? ` · ${r.place}` : ""}
                  {r.labs.length ? ` · labs: ${r.labs.join(", ")}` : ""}
                </span>
                {r.email && (
                  <a href={`mailto:${r.email}`} style={{ color: "var(--volt)", fontSize: "calc(13px * var(--text-scale))" }}>
                    {r.email}
                  </a>
                )}
              </div>
              <p className="muted" style={{ margin: 0, fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.55 }}>
                {r.preview || <span style={{ opacity: 0.7 }}>No message text - settings only.</span>}
              </p>
              {r.awaiting > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "5px 10px", fontSize: "calc(13px * var(--text-scale))", justifySelf: "start" }}
                  onClick={() => void seen(r.code)}
                >
                  Mark seen
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {detail && (
        <div className="panel" style={{ padding: 16, display: "grid", gap: 12 }}>
          <h3 style={{ fontSize: "calc(14.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Thread {detail.code}</h3>
          <div style={{ display: "grid", gap: 8 }}>
            {detail.thread.length === 0 && <p className="muted" style={{ margin: 0, fontSize: "calc(13px * var(--text-scale))" }}>No messages.</p>}
            {detail.thread.map((m) => (
              <div
                key={m.id}
                style={{
                  borderLeft: `2px solid ${m.from === "shop" ? "var(--volt)" : "var(--line-strong)"}`,
                  padding: "2px 0 2px 10px",
                  fontSize: "calc(13.6px * var(--text-scale))",
                  lineHeight: 1.6,
                }}
              >
                <span className="muted" style={{ display: "block", fontSize: "calc(13px * var(--text-scale))", letterSpacing: "0.05em", textTransform: "uppercase" }}>
                  {m.from === "shop" ? "You" : "Customer"} · {new Date(m.at).toLocaleString()}
                </span>
                {m.text}
              </div>
            ))}
          </div>
          {Object.keys(detail.bike ?? {}).length > 0 && (
            <details style={{ fontSize: "calc(13.2px * var(--text-scale))" }}>
              <summary className="muted" style={{ cursor: "pointer" }}>Their saved lab settings</summary>
              <pre
                style={{
                  margin: "8px 0 0",
                  fontSize: "calc(13px * var(--text-scale))",
                  lineHeight: 1.55,
                  fontFamily: "var(--font-mono)",
                  background: "var(--well)",
                  border: "1px solid var(--line)",
                  borderRadius: 10,
                  padding: 10,
                  overflowX: "auto",
                }}
              >
                {JSON.stringify(detail.bike, null, 2)}
              </pre>
            </details>
          )}
          <textarea
            className="field"
            rows={3}
            placeholder="Reply - they read it in the message panel on the site."
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            style={{ resize: "vertical" }}
          />
          <button type="button" className="btn btn-primary" style={{ justifySelf: "start" }} disabled={busy || !reply.trim()} onClick={() => void send()}>
            {busy ? "Sending…" : "Send reply"}
          </button>
        </div>
      )}
    </div>
  );
}

function RankList({
  title,
  rows,
  empty,
}: {
  title: string;
  rows: { name: string; count: number }[];
  empty: string;
}) {
  return (
    <div className="panel" style={{ padding: 16 }}>
      <h3
        style={{
          fontSize: "calc(13px * var(--text-scale))",
          fontWeight: 700,
          letterSpacing: "0.07em",
          textTransform: "uppercase",
          color: "var(--muted)",
          margin: "0 0 8px",
        }}
      >
        {title}
      </h3>
      {!rows.length ? (
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{empty}</p>
      ) : (
        rows.slice(0, 15).map((row) => (
          <div
            key={row.name}
            style={{
              display: "grid",
              gridTemplateColumns: "minmax(0,1fr) auto",
              gap: 10,
              borderTop: "1px solid var(--line-soft)",
              padding: "7px 0",
              fontSize: "calc(13px * var(--text-scale))",
            }}
          >
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={row.name}>
              {row.name}
            </span>
            <span className="muted" style={{ fontFamily: "var(--font-mono)" }}>
              {row.count}
            </span>
          </div>
        ))
      )}
    </div>
  );
}

/**
 * The owner's read of the public side: page views, parts clicks, checkout attempts,
 * subscriptions and repair enquiries, all in one place.
 *
 * The money figures come from what Stripe actually charged, not from the page copy. If a
 * price changes in the repo and the Stripe Price does not follow, this tab shows the
 * real charge and the mismatch becomes visible. The view counts are deduped per browser
 * per day in the client and are a reach estimate, not billing data.
 */
function LogTab() {
  const [data, setData] = useState<DevLog | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  function load() {
    setBusy(true);
    setErr("");
    fetchLog()
      .then(setData)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Log unreachable."))
      .finally(() => setBusy(false));
  }

  useEffect(() => {
    void load();
  }, []);

  const fmtMoney = (cents: number, currency = "usd") => {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: (currency || "usd").toUpperCase(),
      }).format((cents || 0) / 100);
    } catch {
      return `$${((cents || 0) / 100).toFixed(2)}`;
    }
  };

  if (!data) {
    return (
      <div className="panel" style={{ padding: 16, display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Activity log</h2>
        {err ? (
          <>
            <p style={{ color: "var(--danger)", fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{err}</p>
            <button type="button" className="btn btn-ghost" style={{ justifySelf: "start" }} onClick={load}>
              Retry
            </button>
          </>
        ) : (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>{busy ? "Loading…" : "Nothing yet."}</p>
        )}
      </div>
    );
  }

  const paid = data.checkouts.filter((c) => c.status === "paid");
  const live = data.subs.filter((s) => s.status === "active" || s.status === "trialing");
  const fmt = (n: number) => n.toLocaleString();

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Activity log</h2>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "6px 11px", fontSize: "calc(13px * var(--text-scale))" }}
            onClick={load}
            disabled={busy}
          >
            {busy ? "Loading…" : "Reload"}
          </button>
          <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}>
            {new Date(data.now).toLocaleString()}
          </span>
        </div>
        {!data.configured && (
          <p style={{ color: "var(--warn)", fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
            Stripe is not configured on this deployment. Checkout attempts and paid records will stay empty until
            the keys are added.
          </p>
        )}
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.62, margin: 0 }}>
          Views are counted once per browser per page per day, so this is reach rather than a hit counter. KV is
          eventually consistent: two simultaneous views can lose one. Stripe is the record for money.
        </p>
      </div>

      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fit, minmax(132px, 1fr))" }}>
        {[
          { label: "Views · 30d", value: fmt(data.stats.totals.views) },
          { label: "Parts clicks · 30d", value: fmt(data.stats.totals.parts) },
          { label: "Forms started · 30d", value: fmt(data.stats.totals.starts) },
          { label: "Checkouts opened", value: fmt(data.checkouts.length) },
          { label: "Paid members", value: fmt(live.length) },
          { label: "MRR", value: fmtMoney(data.mrr) },
        ].map((s) => (
          <div key={s.label} className="panel-flat" style={{ padding: "12px 14px" }}>
            <div style={{ fontSize: "calc(20px * var(--text-scale))", fontWeight: 750, letterSpacing: "-0.02em", color: "var(--volt)" }}>{s.value}</div>
            <div className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginTop: 3 }}>{s.label}</div>
          </div>
        ))}
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h3
          style={{
            fontSize: "calc(13px * var(--text-scale))",
            fontWeight: 700,
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            color: "var(--muted)",
            margin: "0 0 10px",
          }}
        >
          Last 30 days
        </h3>
        <div style={{ display: "grid", gap: 6, gridTemplateColumns: "repeat(auto-fill, minmax(76px, 1fr))" }}>
          {data.stats.days.map((d) => (
            <div key={d.day} className="panel-flat" style={{ padding: "7px 8px" }} title={`${d.views} views, ${d.parts} parts clicks, ${d.starts} forms started`}>
              <div className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>{d.day.slice(5)}</div>
              <div style={{ fontSize: "calc(14px * var(--text-scale))", fontWeight: 700 }}>{d.views}</div>
              <div className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>{d.parts}p · {d.starts}f</div>
            </div>
          ))}
        </div>
      </div>

      <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))" }}>
        <RankList title="Pages · 30d" rows={data.stats.pages} empty="No page views recorded yet." />
        <RankList title="Parts clicks · 30d" rows={data.stats.parts} empty="No parts links clicked yet." />
        <RankList title="Forms started · 30d" rows={data.stats.starts} empty="No repair form has been started yet." />
        <RankList title="Where visitors came from · 30d" rows={data.stats.sources} empty="No tagged links yet - add ?utm_source=facebook to a link you post." />
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h3 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>
          Checkouts ({paid.length} paid of {data.checkouts.length})
        </h3>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "0 0 10px" }}>
          A row appears when a Stripe Checkout page is opened, before any card is entered. "Abandoned" means the
          session expired without a payment; those are the people who nearly bought.
        </p>
        {!data.checkouts.length ? (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>No checkout has been opened yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {data.checkouts.map((c) => {
              const abandoned = c.status === "opened" && (c.expiresAt ?? 0) > 0 && (c.expiresAt ?? 0) < data.now;
              return (
                <div key={c.id} className="panel-flat" style={{ padding: "10px 12px", display: "grid", gap: 4 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                    <span
                      className="chip"
                      style={{
                        fontSize: "calc(13px * var(--text-scale))",
                        color: c.status === "paid" ? "var(--volt)" : abandoned ? "var(--warn)" : "var(--muted)",
                      }}
                    >
                      {c.status === "paid" ? "paid" : abandoned ? "abandoned" : "opened"}
                    </span>
                    <strong style={{ fontSize: "calc(13.5px * var(--text-scale))" }}>{c.email || "no email yet"}</strong>
                    <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                      {c.plan} · {fmtMoney(c.amount ?? 0, c.currency)}
                    </span>
                    <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}>
                      {new Date(c.paidAt ?? c.at).toLocaleString()}
                    </span>
                  </div>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)", wordBreak: "break-all" }}>
                    {c.id}
                    {c.sub ? ` · ${c.sub}` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h3 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>
          Subscriptions ({live.length} active)
        </h3>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "0 0 10px" }}>
          Written by the Stripe webhook, so a cancellation or a failed payment appears here even if the member never
          opens the site again.
        </p>
        {!data.subs.length ? (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>No subscriptions recorded yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {data.subs.map((s) => (
              <div key={s.id} className="panel-flat" style={{ padding: "10px 12px", display: "grid", gap: 4 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <span
                    className="chip"
                    style={{ fontSize: "calc(13px * var(--text-scale))", color: s.status === "active" || s.status === "trialing" ? "var(--volt)" : "var(--warn)" }}
                  >
                    {s.status}
                  </span>
                  <strong style={{ fontSize: "calc(13.5px * var(--text-scale))" }}>{s.email || "no email yet"}</strong>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                    {s.plan} · {fmtMoney(s.amount, s.currency)}
                    {s.cancelAtPeriodEnd ? " · cancels at period end" : ""}
                  </span>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}>
                    {s.periodEnd ? `renews ${new Date(s.periodEnd).toLocaleDateString()}` : "no period end yet"}
                  </span>
                </div>
                <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)", wordBreak: "break-all" }}>
                  {s.id}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h3 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>
          Repair enquiries ({data.leads.length})
        </h3>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "0 0 10px" }}>
          Someone who described a bike and left a way to reply. These are the closest thing to an order that has not
          happened yet.
        </p>
        {!data.leads.length ? (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>No enquiries yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {data.leads.map((lead) => (
              <div key={lead.id} className="panel-flat" style={{ padding: "10px 12px", display: "grid", gap: 4 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
                  <a href={`mailto:${lead.contact}`} style={{ color: "var(--volt)", fontSize: "calc(13.5px * var(--text-scale))", fontWeight: 650 }}>
                    {lead.contact}
                  </a>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                    {lead.bike || "bike not given"}{lead.zip ? ` · ${lead.zip}` : ""}
                  </span>
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}>
                    {new Date(lead.at).toLocaleString()}
                  </span>
                </div>
                {lead.context && (
                  <div style={{ display: "grid", gap: 2 }}>
                    {lead.context
                      .split("\n")
                      .filter((line) => line.trim())
                      .map((line, i) => (
                        <span key={i} className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.5 }}>
                          {line}
                        </span>
                      ))}
                  </div>
                )}
                {lead.page && (
                  <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>{lead.page}</span>
                )}
                {lead.message && (
                  <p className="muted" style={{ margin: 0, fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.58 }}>{lead.message}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TasksTab() {
  const { pathname } = useLocation();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [title, setTitle] = useState("");
  const [detail, setDetail] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "muted"; text: string } | null>(null);

  useEffect(() => {
    listTasks().then(setTasks).catch((e: unknown) => setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Queue unreachable." }));
  }, []);

  async function add() {
    if (!title.trim()) {
      setMsg({ tone: "bad", text: "Give it a title - “animation for the battery cutoff step”." });
      return;
    }
    setBusy(true);
    try {
      setTasks(await saveTask({ title: title.trim(), detail, page: pathname, status: "open" }));
      setTitle("");
      setDetail("");
      setMsg({ tone: "ok", text: "Queued. Paste the brief into Qoder when you're at a computer." });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not reach the queue." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16, display: "grid", gap: 10 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Ask Qoder for a change</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: 0 }}>
          New animations, new sections, or new symptoms - anything needing a component and a build. The request
          carries this address and your staged edits, so the next session starts with them in hand instead of a
          retype.
        </p>
        <input className="field" placeholder="What to change" value={title} onChange={(e) => setTitle(e.target.value)} />
        <textarea
          className="field"
          rows={3}
          placeholder="What you want it to do, and what you see instead"
          value={detail}
          onChange={(e) => setDetail(e.target.value)}
          style={{ resize: "vertical", fontFamily: "inherit" }}
        />
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-primary" onClick={add} disabled={busy}>
            {busy ? "Saving…" : "Add to queue"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={async () => setMsg({ tone: "muted", text: (await copy(brief(tasks, getDraft(), pathname))) ? "Brief copied." : "Clipboard blocked - use the Sync tab." })}
          >
            Copy brief for Qoder
          </button>
        </div>
        <Notice msg={msg} />
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h3
          style={{
            fontSize: "calc(13px * var(--text-scale))",
            fontWeight: 700,
            letterSpacing: "0.07em",
            textTransform: "uppercase",
            color: "var(--muted)",
            margin: "0 0 10px",
          }}
        >
          Queue ({tasks.filter((t) => t.status === "open").length} open)
        </h3>
        {!tasks.length ? <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>Nothing queued yet.</p> : null}
        {tasks.map((t) => (
          <div key={t.id} style={{ borderTop: "1px solid var(--line-soft)", padding: "10px 0" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "calc(13.8px * var(--text-scale))", fontWeight: 660, textDecoration: t.status === "done" ? "line-through" : "none" }}>
                {t.title}
              </strong>
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>
                {t.page} · {new Date(t.at).toLocaleDateString()}
              </span>
              <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  onClick={() =>
                    updateTask(t.id, { status: t.status === "done" ? "open" : "done" })
                      .then(setTasks)
                      .catch(() => setMsg({ tone: "bad", text: "Could not update the queue." }))
                  }
                >
                  {t.status === "done" ? "Reopen" : "Done"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  onClick={() =>
                    deleteTask(t.id)
                      .then(setTasks)
                      .catch(() => setMsg({ tone: "bad", text: "Could not delete." }))
                  }
                >
                  Delete
                </button>
              </span>
            </div>
            {t.detail ? (
              <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "5px 0 0" }}>{t.detail}</p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ suggestions */

/**
 * What readers said about the site.
 *
 * The public form on the home page writes here. Nothing is published back - the
 * panel is the only place these are read - so the list stays the owner's reading
 * pile rather than a thread that has to be moderated.
 */
function SuggestionsTab() {
  const [list, setList] = useState<Suggestion[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "muted"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () =>
    listSuggestions()
      .then(setList)
      .catch((e: unknown) =>
        setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Could not read the suggestions." }),
      );

  useEffect(() => {
    refresh();
  }, []);

  async function setStatus(s: Suggestion, status: Suggestion["status"]) {
    setBusy(true);
    try {
      await updateSuggestion(s.id, status);
      await refresh();
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not update." });
    } finally {
      setBusy(false);
    }
  }

  async function remove(s: Suggestion) {
    setBusy(true);
    try {
      await deleteSuggestion(s.id);
      await refresh();
      setMsg({ tone: "muted", text: "Deleted." });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not delete." });
    } finally {
      setBusy(false);
    }
  }

  async function toTask(s: Suggestion) {
    setBusy(true);
    try {
      await saveTask({
        title: s.text.slice(0, 90),
        detail: `${s.text}\n\n- a reader, on ${s.page || "the site"}${s.email ? ` (${s.email})` : ""}`,
        page: s.page,
        status: "open",
      });
      setMsg({ tone: "ok", text: "Moved into the Ask Qoder queue." });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not queue it." });
    } finally {
      setBusy(false);
    }
  }

  const fresh = list.filter((s) => s.status === "new");

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Suggestions from readers</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.62, margin: "7px 0 0" }}>
          Anyone can leave one from the home page - a wrong fact, a missing bike, or a step that read
          badly. Nothing here is published; this tab is the only place a suggestion appears.{" "}
          {fresh.length ? <b style={{ color: "var(--volt)" }}>{fresh.length} unread.</b> : null}
        </p>
        <Notice msg={msg} />
      </div>

      <div className="panel" style={{ padding: 16 }}>
        {!list.length ? <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>Nothing yet.</p> : null}
        {list.map((s) => (
          <div key={s.id} style={{ borderTop: "1px solid var(--line-soft)", padding: "11px 0" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "calc(13.8px * var(--text-scale))", fontWeight: 660 }}>{s.kindLabel ?? s.kind}</strong>
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>
                {s.page || "-"} · {new Date(s.at).toLocaleDateString()}
              </span>
              {s.status !== "new" ? (
                <span className="chip" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                  {s.status}
                </span>
              ) : null}
              <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => setStatus(s, s.status === "kept" ? "new" : "kept")}
                >
                  {s.status === "kept" ? "Unkeep" : "Keep"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => setStatus(s, s.status === "done" ? "new" : "done")}
                >
                  {s.status === "done" ? "Reopen" : "Done"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => toTask(s)}
                >
                  To task
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => remove(s)}
                >
                  Delete
                </button>
              </span>
            </div>
            <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.62, margin: "6px 0 0" }}>
              {s.text}
            </p>
            {s.email ? (
              <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: "4px 0 0" }}>
                Reply to: {s.email}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ reviews */

/**
 * Reviews customers left, waiting on a decision.
 *
 * The public form on `/reviews` writes here and nowhere else. A review is a claim
 * about the owner, printed on his own site, so publishing it is a deliberate act
 * rather than a consequence of somebody filling a field.
 *
 * "Copy as a line" formats the review exactly the way `copy.reviews.items` stores
 * one, so publishing is a paste and not a retype. Marking one Done without pasting
 * it leaves the site unchanged - the safe direction to fail in.
 */
function ReviewsTab() {
  const [list, setList] = useState<Review[]>([]);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad" | "muted"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const refresh = () =>
    listReviews()
      .then(setList)
      .catch((e: unknown) =>
        setMsg({ tone: "bad", text: e instanceof Error ? e.message : "Could not read the reviews." }),
      );

  useEffect(() => {
    refresh();
  }, []);

  async function setStatus(r: Review, status: Review["status"]) {
    setBusy(true);
    try {
      await updateReview(r.id, status);
      await refresh();
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not update." });
    } finally {
      setBusy(false);
    }
  }

  async function remove(r: Review) {
    setBusy(true);
    try {
      await deleteReview(r.id);
      await refresh();
      setMsg({ tone: "muted", text: "Deleted." });
    } catch (err) {
      setMsg({ tone: "bad", text: err instanceof Error ? err.message : "Could not delete." });
    } finally {
      setBusy(false);
    }
  }

  /** The glyph run, the quote and the attribution, in the order the data holds them. */
  function asLine(r: Review): string {
    return `${"★".repeat(r.rating)} “${r.text}” — ${r.name}`;
  }

  async function copyLine(r: Review) {
    const line = asLine(r);
    try {
      await navigator.clipboard.writeText(line);
      setMsg({ tone: "ok", text: "Copied. Paste it into copy.reviews.items to publish it." });
    } catch {
      // A clipboard the browser refuses is still readable text, so show it rather
      // than leaving the owner with a failure and no way forward.
      setMsg({ tone: "bad", text: `Clipboard blocked. The line is: ${line}` });
    }
  }

  const fresh = list.filter((r) => r.status === "new");

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: 0 }}>Reviews from customers</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.62, margin: "7px 0 0" }}>
          Anyone can leave one on the reviews page. Nothing here is on the site until it is copied
          into the copy file and published. {fresh.length ? <b style={{ color: "var(--volt)" }}>{fresh.length} unread.</b> : null}
        </p>
        <Notice msg={msg} />
      </div>

      <div className="panel" style={{ padding: 16 }}>
        {!list.length ? <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>Nothing yet.</p> : null}
        {list.map((r) => (
          <div key={r.id} style={{ borderTop: "1px solid var(--line-soft)", padding: "11px 0" }}>
            <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
              <strong style={{ fontSize: "calc(13.8px * var(--text-scale))", fontWeight: 660 }}>{r.name}</strong>
              <span style={{ fontSize: "calc(13px * var(--text-scale))", letterSpacing: "0.1em", color: "var(--volt)" }}>
                {"★".repeat(r.rating)}
                <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)", letterSpacing: 0 }}>
                  {" "}{r.rating}/5
                </span>
              </span>
              <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>
                {new Date(r.at).toLocaleDateString()}
              </span>
              {r.status !== "new" ? (
                <span className="chip" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
                  {r.status}
                </span>
              ) : null}
              <span style={{ marginLeft: "auto", display: "flex", gap: 6, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => copyLine(r)}
                >
                  Copy as a line
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => setStatus(r, r.status === "kept" ? "new" : "kept")}
                >
                  {r.status === "kept" ? "Unkeep" : "Keep"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => setStatus(r, r.status === "done" ? "new" : "done")}
                >
                  {r.status === "done" ? "Reopen" : "Published"}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  style={{ padding: "4px 9px", fontSize: "calc(13px * var(--text-scale))" }}
                  disabled={busy}
                  onClick={() => remove(r)}
                >
                  Delete
                </button>
              </span>
            </div>
            <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.62, margin: "6px 0 0" }}>
              {r.text}
            </p>
            {r.subject ? (
              <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: "4px 0 0" }}>
                About: {r.subject}
              </p>
            ) : null}
            {r.email ? (
              <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: "4px 0 0" }}>
                Reply to: {r.email}
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- history */

function HistoryTab({ live, onDone }: { live: LiveDoc | null; onDone: (text: string) => void }) {
  const [rows, setRows] = useState<Revision[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    listHistory()
      .then(setRows)
      .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Could not read history."));
  }, [live]);

  return (
    <div className="panel" style={{ padding: 16 }}>
      <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>Publish history</h2>
      <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "0 0 12px" }}>
        Every publish archives the document it replaced, so a bad edit goes back with one tap. The last{" "}
        {KEEP_REVISIONS} are kept.
      </p>
      {err ? <p style={{ color: "var(--danger)", fontSize: "calc(13px * var(--text-scale))", margin: "0 0 10px" }}>{err}</p> : null}
      {!rows && !err ? <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>Loading…</p> : null}
      {rows?.length === 0 ? <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>Nothing archived yet - publish once and it appears here.</p> : null}
      {rows?.map((r) => (
        <div
          key={r.rev}
          style={{ display: "flex", gap: 10, alignItems: "center", borderTop: "1px solid var(--line-soft)", padding: "9px 0", flexWrap: "wrap" }}
        >
          <span style={{ fontFamily: "var(--font-mono)", fontSize: "calc(13px * var(--text-scale))", color: "var(--volt)" }}>r{r.rev}</span>
          <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))" }}>
            {new Date(r.at).toLocaleString()} · {r.count} fields
          </span>
          <span style={{ fontSize: "calc(13px * var(--text-scale))" }}>{r.note}</span>
          <button
            type="button"
            className="btn btn-ghost"
            style={{ padding: "5px 11px", fontSize: "calc(13px * var(--text-scale))", marginLeft: "auto" }}
            onClick={() =>
              rollback(r.rev)
                .then((doc) => onDone(`Rolled back. Now serving r${doc.rev}, which holds the content of r${r.rev}.`))
                .catch((e: unknown) => setErr(e instanceof Error ? e.message : "Rollback failed."))
            }
          >
            Restore
          </button>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- sync */

function SyncTab({ live, draft }: { live: LiveDoc | null; draft: Patches }) {
  const [copied, setCopied] = useState(false);
  const merged = { ...(live?.patches ?? {}), ...draft };
  const text = JSON.stringify({ v: 1, patches: merged }, null, 2);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div className="panel" style={{ padding: 16 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 6px" }}>Fold edits back into the code</h2>
        <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", lineHeight: 1.6, margin: "0 0 12px" }}>
          KV holds the overlay; the repository holds the base. They drift on purpose - but a rebuild resets
          to the base, so send this to Qoder and the values land in the data files too.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              setCopied(await copy(brief([], merged, location.pathname)));
              setTimeout(() => setCopied(false), 1800);
            }}
          >
            {copied ? "Copied" : "Copy change brief"}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              const blob = new Blob([text], { type: "application/json" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `amp-content-r${live?.rev ?? 0}.json`;
              a.click();
              URL.revokeObjectURL(a.href);
            }}
          >
            Download JSON
          </button>
        </div>
        <pre
          style={{
            margin: 0,
            maxHeight: 240,
            overflow: "auto",
            background: "var(--well-deep)",
            border: "1px solid var(--line)",
            borderRadius: 10,
            padding: 12,
            fontFamily: "var(--font-mono)",
            fontSize: "calc(13px * var(--text-scale))",
            lineHeight: 1.55,
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {text}
        </pre>
      </div>

      <div className="panel" style={{ padding: 16 }}>
        <h2 style={{ fontSize: "calc(15.5px * var(--text-scale))", fontWeight: 720, margin: "0 0 10px" }}>
          Currently published ({Object.keys(live?.patches ?? {}).length})
        </h2>
        {!Object.keys(live?.patches ?? {}).length ? (
          <p className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", margin: 0 }}>
            Nothing - the site is serving exactly what the code contains.
          </p>
        ) : null}
        {Object.entries(live?.patches ?? {}).map(([path, value]) => (
          <div key={path} style={{ borderTop: "1px solid var(--line-soft)", padding: "8px 0" }}>
            <span className="muted" style={{ fontSize: "calc(13px * var(--text-scale))", fontFamily: "var(--font-mono)" }}>
              {path}
            </span>
            <p style={{ fontSize: "calc(13.2px * var(--text-scale))", margin: "3px 0 0" }}>{String(value)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- helpers */

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/** Everything a fresh session needs to make the change without being re-briefed. */
function brief(tasks: Task[], patches: Patches, page: string): string {
  const open = tasks.filter((t) => t.status === "open");
  const entries = Object.entries(patches);
  const lines = ["# Amp Workshop - dev panel handoff", ""];
  if (open.length) {
    lines.push("## Requested changes");
    for (const t of open) lines.push(`- **${t.title}** (from ${t.page || page})\n  ${t.detail}`);
    lines.push("");
  }
  if (entries.length) {
    lines.push("## Live content edits to fold into src/data");
    for (const [path, value] of entries) lines.push(`- \`${path}\` → ${JSON.stringify(value)}`);
    lines.push("");
  }
  if (!open.length && !entries.length) lines.push("Nothing staged - this is the current published state.", "");
  lines.push(`Generated ${new Date().toISOString()}. Overlay is served by GET /api/content.`);
  return lines.join("\n");
}
