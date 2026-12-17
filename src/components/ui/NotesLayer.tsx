import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  addNote,
  buildBrief,
  briefTitle,
  clearDone,
  locate,
  makeElementNote,
  makeTextNote,
  rectsFor,
  removeNote,
  snapshot,
  subscribe,
  updateNote,
  type Note,
} from "../../dev/notes";
import { saveTask } from "../../dev/store";
import type { ReactNode } from "react";

/**
 * Comments on the live page, the way a document editor does it.
 *
 * Select words - or tap a box, an image, a button - and leave a note on them. The
 * note draws an underline over the marked text, sits in the side dock, and exports
 * as a brief an assistant can work through. Everything here is owner-side: it mounts
 * only with an unlocked panel session, stores in this browser, and never touches what
 * a visitor is served.
 *
 * The overlay deliberately draws *over* the page rather than editing it. Wrapping the
 * selected characters in a span would be the cheapest way to underline them, but React
 * owns that DOM - the next render, the next published content patch, or the reader's
 * own theme change would throw the markup away and take the note's place with it.
 * Rects measured from a resolved range survive all of that, and re-measure themselves
 * on scroll, resize and content change.
 */

interface UiState {
  drawer: boolean;
  picking: boolean;
  /** Notes marked as moved get a warning rather than disappearing quietly. */
  showAll: boolean;
}

let ui: UiState = { drawer: false, picking: false, showAll: false };
const uiListeners = new Set<() => void>();

function setUi(patch: Partial<UiState>) {
  ui = { ...ui, ...patch };
  for (const fn of uiListeners) fn();
}

function useUi(): UiState {
  return useSyncExternalStore(
    (fn) => {
      uiListeners.add(fn);
      return () => uiListeners.delete(fn);
    },
    () => ui,
    () => ui,
  );
}

function useNotes(): Note[] {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

interface Box {
  id: string;
  num: number;
  kind: Note["kind"];
  done: boolean;
  moved: boolean;
  rects: { x: number; y: number; w: number; h: number }[];
  /** Where the number sits, even when the underline itself could not be drawn. */
  pin: { x: number; y: number } | null;
}

interface Draft {
  base: Omit<Note, "id" | "at" | "done">;
  comment: string;
  x: number;
  y: number;
}

const SHEET = 720;

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    /* http origins and older WebViews have no async clipboard - fall through. */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("data-amp-noedit", "");
    ta.style.cssText = "position:fixed;top:-2000px;left:0;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

function download(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ------------------------------------------------------------------ controls */

/**
 * The two buttons that live inside the editing bar rather than floating on their own.
 *
 * A second fixed bar would stack on top of the first on a phone, and the owner would
 * spend the session moving panels out of the way instead of reading the page.
 */
export function NoteControls(): ReactNode {
  const state = useUi();
  const notes = useNotes();
  const { pathname } = useLocation();
  const onPage = notes.filter((n) => n.route === pathname && !n.done).length;

  return (
    <>
      <button
        type="button"
        className="btn"
        aria-pressed={state.picking}
        onClick={() => setUi({ picking: !state.picking })}
        title="Mark a box, image or button instead of selected words"
      >
        {state.picking ? "Stop picking" : "Mark a box"}
      </button>
      <button
        type="button"
        className="btn"
        aria-pressed={state.drawer}
        onClick={() => setUi({ drawer: !state.drawer })}
      >
        Comments{onPage ? ` (${onPage})` : ""}
      </button>
    </>
  );
}

/* --------------------------------------------------------------------- layer */

export function NotesLayer() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const state = useUi();
  const notes = useNotes();
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [sel, setSel] = useState<{ text: string; x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const liveRange = useRef<Range | null>(null);
  const pending = useRef<string | null>(null);
  const sheet = typeof window !== "undefined" && window.innerWidth < SHEET;

  useEffect(() => {
    if (pathname.startsWith("/dev")) return;
    document.body.classList.toggle("amp-picking", state.picking);
    return () => document.body.classList.remove("amp-picking");
  }, [state.picking, pathname]);

  /* ------------------------------------------------------------ measuring */

  const measure = useCallback(() => {
    const out: Box[] = [];
    for (const n of notes) {
      if (n.route !== pathname) continue;
      const where = locate(n);
      const found = where ? rectsFor(where) : [];
      const pin = found[0] ? { x: found[0].left, y: found[0].top } : null;
      if (!where) {
        out.push({ id: n.id, num: 0, kind: n.kind, done: n.done, moved: true, rects: [], pin: null });
        continue;
      }
      /*
       * A note that lost its words is not drawn as a highlight over whatever now
       * occupies that element - that would point at the wrong text with full
       * confidence. It keeps its number, dashed, and the dock says it moved.
       */
      const drawn = where.moved && !where.range ? [] : found.map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }));
      out.push({
        id: n.id,
        num: 0,
        kind: n.kind,
        done: n.done,
        moved: where.moved,
        rects: drawn,
        pin,
      });
    }
    out.sort((a, b) => (a.pin?.y ?? Number.POSITIVE_INFINITY) - (b.pin?.y ?? Number.POSITIVE_INFINITY));
    out.forEach((b, i) => {
      if (b.pin) b.num = i + 1;
    });
    setBoxes(out);
  }, [notes, pathname]);

  useEffect(() => {
    if (pathname.startsWith("/dev")) return;
    measure();
    let pending = false;
    const again = () => {
      if (pending) return;
      pending = true;
      // A frame is enough: the layout it measures is the layout being painted.
      requestAnimationFrame(() => {
        pending = false;
        measure();
      });
    };
    window.addEventListener("scroll", again, { passive: true });
    window.addEventListener("resize", again);
    window.addEventListener("amp:content", again);
    window.addEventListener("amp:dev", again);
    const main = document.querySelector("main");
    const mo = main ? new MutationObserver(again) : null;
    if (main && mo) mo.observe(main, { subtree: true, childList: true, characterData: true });
    return () => {
      window.removeEventListener("scroll", again);
      window.removeEventListener("resize", again);
      window.removeEventListener("amp:content", again);
      window.removeEventListener("amp:dev", again);
      mo?.disconnect();
    };
  }, [measure, pathname]);

  /* ----------------------------------------------------------- selecting */

  useEffect(() => {
    if (pathname.startsWith("/dev")) return;
    const onSelection = () => {
      const s = window.getSelection();
      if (!s || s.isCollapsed || s.rangeCount !== 1) {
        setSel(null);
        return;
      }
      const range = s.getRangeAt(0);
      const text = s.toString().trim();
      const host =
        range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
          ? (range.commonAncestorContainer as Element)
          : range.commonAncestorContainer.parentElement;
      // The note must sit inside the page's own content: not the chrome, not the
      // header, not this tool's own panels.
      if (!host || !host.closest("main") || host.closest("[data-amp-noedit]")) {
        setSel(null);
        return;
      }
      if (text.length < 2 || text.length > 1500) {
        setSel(null);
        return;
      }
      const r = range.getBoundingClientRect();
      if (r.width < 1 && r.height < 1) {
        setSel(null);
        return;
      }
      liveRange.current = range.cloneRange();
      setSel({ text, x: r.left + Math.min(r.width / 2, 160), y: r.top });
    };
    document.addEventListener("selectionchange", onSelection);
    return () => {
      document.removeEventListener("selectionchange", onSelection);
      setSel(null);
    };
  }, [pathname]);

  /* -------------------------------------------------------------- picking */

  useEffect(() => {
    if (!state.picking || pathname.startsWith("/dev")) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element) || target.closest("[data-amp-noedit]")) return;
      const pick =
        target.closest(
          "img,svg,figure,canvas,video,button,input,textarea,select,h1,h2,h3,h4,li,blockquote,table,figure,.panel",
        ) ?? target;
      e.preventDefault();
      e.stopPropagation();
      const base = makeElementNote({ el: pick, route: pathname, title: document.title });
      const r = pick.getBoundingClientRect();
      setDraft({ base, comment: "", x: r.left + r.width / 2, y: r.top });
      setUi({ picking: false });
    };
    // Window capture runs before the editing bar's document-level handler, so the
    // two tools cannot both claim the same tap.
    window.addEventListener("click", onClick, true);
    return () => window.removeEventListener("click", onClick, true);
  }, [state.picking, pathname]);

  /* -------------------------------------------------------------- acting */

  function startTextNote() {
    const range = liveRange.current;
    if (!range || !sel) return;
    const base = makeTextNote({ range, quote: sel.text, route: pathname, title: document.title });
    setDraft({ base, comment: "", x: sel.x, y: sel.y });
    window.getSelection()?.removeAllRanges();
    setSel(null);
  }

  function saveDraft() {
    if (!draft) return;
    const note = addNote({ ...draft.base, comment: draft.comment.trim() });
    setDraft(null);
    setMsg(`Commented on ${note.kind === "text" ? "those words" : "that element"}.`);
    window.setTimeout(() => setMsg(null), 2600);
  }

  function showNote(n: Note) {
    setUi({ drawer: false });
    if (n.route !== pathname) {
      // The comment belongs to another page, so go there first and mark it once
      // that page has had a frame to build its own DOM.
      pending.current = n.id;
      navigate(n.route);
      return;
    }
    jumpTo(n);
  }

  function jumpTo(n: Note) {
    const where = locate(n);
    if (!where) {
      setMsg("Those words are not on this page any more. The comment is still in the brief.");
      window.setTimeout(() => setMsg(null), 3600);
      return;
    }
    where.el.scrollIntoView({ block: "center", behavior: "smooth" });
    setFlash(n.id);
    if (where.moved) {
      setMsg("This one moved. That is the block the words were in, not an underline on them.");
      window.setTimeout(() => setMsg(null), 4200);
    }
    window.setTimeout(() => setFlash(null), 1400);
  }

  useEffect(() => {
    const id = pending.current;
    if (!id) return;
    const t = window.setTimeout(() => {
      pending.current = null;
      const n = snapshot().find((x) => x.id === id);
      if (n) jumpTo(n);
    }, 320);
    return () => window.clearTimeout(t);
    // Only the route change means "the page we wanted to land on is now here".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const docked = useMemo(
    () => (state.showAll ? notes : notes.filter((n) => n.route === pathname)),
    [notes, state.showAll, pathname],
  );

  async function copyBrief() {
    setBusy(true);
    const ok = await copyText(buildBrief(docked, window.location.origin));
    setMsg(ok ? `Copied ${docked.length} ${docked.length === 1 ? "note" : "notes"} as an AI brief.` : "The browser refused to copy. Use Download instead.");
    setBusy(false);
    window.setTimeout(() => setMsg(null), 3600);
  }

  function saveBrief() {
    download(buildBrief(docked, window.location.origin), `amp-notes-${new Date().toISOString().slice(0, 10)}.md`);
    setMsg("Saved a markdown brief. Drop it into any assistant.");
    window.setTimeout(() => setMsg(null), 3600);
  }

  async function sendQueue() {
    const byRoute = new Map<string, Note[]>();
    for (const n of docked) byRoute.set(n.route, [...(byRoute.get(n.route) ?? []), n]);
    setBusy(true);
    setMsg(null);
    try {
      for (const [route, list] of byRoute) {
        await saveTask({
          title: briefTitle(list),
          detail: buildBrief(list, window.location.origin).slice(0, 4000),
          page: route,
          status: "open",
        });
        for (const n of list) updateNote(n.id, { done: true });
      }
      setMsg(`Sent ${docked.length} ${docked.length === 1 ? "note" : "notes"} to the change queue.`);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "The queue could not be reached. Nothing was sent.");
    } finally {
      setBusy(false);
      window.setTimeout(() => setMsg(null), 5000);
    }
  }

  if (pathname.startsWith("/dev")) return null;

  const draftWidth = Math.min(420, Math.max(260, (typeof window !== "undefined" ? window.innerWidth : 400) - 24));

  return (
    <>
      {/* The underlines. Fixed to the viewport, re-measured on every scroll frame. */}
      <div className="amp-notes-layer" data-amp-noedit aria-hidden>
        {boxes.map((b) =>
          b.rects.map((r, i) => (
            <span
              key={`${b.id}-${i}`}
              className={`amp-note-rect${b.done ? " is-done" : ""}${b.moved ? " is-moved" : ""}${flash === b.id ? " is-flash" : ""}`}
              style={{ left: r.x, top: r.y, width: r.w, height: r.h }}
            />
          )),
        )}
        {boxes.map((b) =>
          b.num && b.pin ? (
            // A span, not a button: the layer is `aria-hidden`, and a focusable control
            // inside it is the one accessibility mistake that would be silent here. The
            // dock is the keyboard path through the comments; this is a pointer shortcut.
            <span
              key={`n${b.id}`}
              className={`amp-note-num${b.done ? " is-done" : ""}${b.moved ? " is-moved" : ""}${flash === b.id ? " is-flash" : ""}`}
              style={{ left: b.pin.x, top: b.pin.y - 11 }}
              title={`Comment ${b.num}`}
              onClick={() => setUi({ drawer: true })}
            >
              {b.num}
            </span>
          ) : null,
        )}
      </div>

      {/* The floating button that turns a selection into a comment. */}
      {sel && !draft ? (
        <button
          type="button"
          data-amp-noedit
          className="amp-note-selpill"
          style={{
            left: Math.max(66, Math.min(sel.x, (typeof window !== "undefined" ? window.innerWidth : 400) - 66)),
            top: Math.max(70, sel.y - 40),
          }}
          // Without this the tap itself collapses the selection, the listener below
          // fires, and the button unmounts half a frame before the finger lifts.
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={startTextNote}
        >
          Comment
        </button>
      ) : null}

      {/* The composer. */}
      {draft ? (
        <div
          className="amp-card"
          data-amp-noedit
          role="dialog"
          aria-label="Comment on this"
          style={
            sheet
              ? { left: 8, right: 8, top: "auto", bottom: 8, width: "auto" }
              : {
                  width: draftWidth,
                  left: Math.max(12, Math.min(draft.x - draftWidth / 2, (typeof window !== "undefined" ? window.innerWidth : 400) - draftWidth - 12)),
                  top: Math.max(12, Math.min(draft.y + 10, (typeof window !== "undefined" ? window.innerHeight : 700) - 300)),
                }
          }
        >
          <div className="amp-card-head">
            <strong className="amp-card-title">
              {draft.base.kind === "text" ? "Comment on these words" : draft.base.kind === "image" ? "Comment on this image" : "Comment on this element"}
            </strong>
            <span className="muted amp-note-quote">{draft.base.quote}</span>
            {draft.base.leaf ? <span className="muted">{draft.base.leaf}</span> : null}
          </div>
          <textarea
            className="amp-card-text amp-card-compose"
            name="note-comment"
            aria-label="What is wrong here, or what should it become"
            value={draft.comment}
            autoFocus
            rows={4}
            placeholder="What is wrong here, or what should it become?"
            onChange={(e) => setDraft({ ...draft, comment: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") setDraft(null);
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) saveDraft();
            }}
          />
          <p className="amp-card-hint">
            {draft.base.leaf
              ? "Matched to a content field, so the fix lands on the right leaf."
              : "No single content field matched these words, so the brief carries the quote and its place on the page."}{" "}
            Ctrl or Cmd + Enter saves.
          </p>
          <div className="amp-card-actions">
            <button type="button" className="btn btn-primary" onClick={saveDraft}>
              Save comment
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* The dock. */}
      {state.drawer ? (
        <aside className="amp-dock" data-amp-noedit aria-label="Page comments">
          <div className="amp-dock-head">
            <strong>Comments on this site</strong>
            <button type="button" className="btn btn-ghost" onClick={() => setUi({ drawer: false })}>
              Close
            </button>
          </div>
          <label className="amp-dock-toggle">
            <input
              type="checkbox"
              checked={state.showAll}
              onChange={(e) => setUi({ showAll: e.target.checked })}
            />
            Every page ({notes.length}) rather than {pathname}
          </label>

          {!docked.length ? (
            <p className="muted amp-dock-empty">
              Nothing marked yet. Select words on the page and tap <b>Comment</b>, or use{" "}
              <b>Mark a box</b> to point at an image, a button or a card.
            </p>
          ) : null}

          {docked.map((n) => {
            const box = boxes.find((b) => b.id === n.id);
            return (
              <article key={n.id} className={`amp-note${n.done ? " is-done" : ""}`}>
                <div className="amp-note-meta">
                  <span className="amp-note-badge">{box?.num ? `#${box.num}` : n.kind}</span>
                  <span className="muted">{n.route}</span>
                  {box?.moved ? <span className="chip amp-note-moved">moved</span> : null}
                </div>
                <p className="amp-note-quote">{n.quote}</p>
                <textarea
                  className="amp-card-text amp-note-comment"
                  name={`note-${n.id}`}
                  aria-label={`Comment on note ${box?.num ? `#${box.num}` : n.kind} on ${n.route}`}
                  value={n.comment}
                  rows={3}
                  onChange={(e) => updateNote(n.id, { comment: e.target.value })}
                />
                {n.leaf ? <p className="muted amp-note-leaf">{n.leaf}</p> : null}
                <div className="amp-note-actions">
                  <button type="button" className="btn btn-ghost" onClick={() => showNote(n)}>
                    Show
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => updateNote(n.id, { done: !n.done })}
                  >
                    {n.done ? "Reopen" : "Done"}
                  </button>
                  <button type="button" className="btn btn-ghost" onClick={() => removeNote(n.id)}>
                    Delete
                  </button>
                </div>
              </article>
            );
          })}

          <div className="amp-dock-foot">
            <button type="button" className="btn btn-primary" onClick={copyBrief} disabled={!docked.length || busy}>
              Copy AI brief
            </button>
            <button type="button" className="btn" onClick={saveBrief} disabled={!docked.length}>
              Download .md
            </button>
            <button type="button" className="btn" onClick={sendQueue} disabled={!docked.length || busy}>
              {busy ? "Working…" : "Send to queue"}
            </button>
            {notes.some((n) => n.done) ? (
              <button type="button" className="btn btn-ghost" onClick={clearDone}>
                Clear done
              </button>
            ) : null}
          </div>
          <p className="amp-card-hint">
            Copy or download hands the brief to any assistant. Send to queue also posts it to the
            change queue, which is the only way a note made on a phone reaches a laptop.
          </p>
        </aside>
      ) : null}

      {/* Answers belong outside the dock: the owner may have closed it by the time a
          clipboard or queue result comes back. */}
      {msg ? (
        <p className="amp-note-toast" data-amp-noedit role="status">
          {msg}
        </p>
      ) : null}

      {state.picking ? (
        <div className="amp-note-hint" data-amp-noedit>
          Tap an image, a button or a box to comment on it.
        </div>
      ) : null}
    </>
  );
}
