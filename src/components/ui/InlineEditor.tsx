import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { leafLabel, partitionPatches, writePath } from "../../data/content";
import { bump, dropDraft, fetchLive, getDraft, publish, stageEdit, undoEdit } from "../../dev/store";
import { blockFor, candidatesFor, isTextOnly, leafEntries, visible, type Candidate } from "../../dev/inlineEdit";
import { NoteControls } from "./NotesLayer";

/**
 * Edit the site from the page, the way a document is edited in a document editor.
 *
 * The Content tab in `/dev` is exact but abstract: a list of paths, inputs, a Save
 * button. This is the same patch machinery pointed at the page itself. Tap a
 * sentence, type, and the page changes under your finger; the change waits in the
 * draft until you publish it, and publishing writes it to the store every visitor
 * reads. Nothing here is visible to a visitor: the whole thing only mounts when
 * the panel is unlocked, and edit mode has to be turned on deliberately.
 *
 * Two ways to edit, because the page does not always show a whole field:
 *
 * - The text under the finger is the whole field (a heading, a label, a price).
 *   It becomes editable where it sits, and the caret goes in.
 * - The text is part of a longer field (a paragraph, a step). Editing that
 *   paragraph on its own would throw the rest of it away, so the whole field
 *   opens in a small editor with the rest of the text still in it.
 */

/** The open editor, either on the page or in a card. */
interface Card {
  path: string;
  original: string;
  next: string;
  top: number;
  left: number;
  width: number;
}

export function InlineEditor() {
  const { pathname } = useLocation();
  const [on, setOn] = useState(false);
  const [staged, setStaged] = useState(() => Object.keys(getDraft()).length);
  const [msg, setMsg] = useState<string | null>(null);
  const [card, setCard] = useState<Card | null>(null);
  const [choices, setChoices] = useState<Candidate[] | null>(null);
  const [busy, setBusy] = useState(false);

  const index = useRef<ReturnType<typeof leafEntries> | null>(null);
  const marked = useRef<HTMLElement[]>([]);
  const tapped = useRef<Element | null>(null);
  const preview = useRef<number | null>(null);
  const cardRef = useRef<Card | null>(null);
  cardRef.current = card;

  /** The leaf list, rebuilt after every edit because the values have moved. */
  function entries() {
    if (!index.current) index.current = leafEntries();
    return index.current;
  }

  function invalidate() {
    index.current = null;
    setStaged(Object.keys(getDraft()).length);
  }

  /* ------------------------------------------------------------ the page */

  /** Marks the text that can be edited in place, so the owner can see it. */
  function markEditable() {
    const map = new Map<string, number>();
    for (const e of entries()) map.set(e.norm, (map.get(e.norm) ?? 0) + 1);
    const found: HTMLElement[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const parent = node.parentElement;
      if (parent && !parent.closest("[data-amp-noedit]") && isTextOnly(parent)) {
        const text = visible(parent.textContent ?? "");
        if (text.length >= 4 && map.get(text) === 1) {
          parent.classList.add("amp-editable");
          found.push(parent);
        }
      }
      node = walker.nextNode();
    }
    marked.current = found;
  }

  function clearMarks() {
    for (const el of marked.current) el.classList.remove("amp-editable");
    marked.current = [];
  }

  useEffect(() => {
    if (!on) {
      clearMarks();
      return;
    }
    markEditable();
    const onContent = () => {
      clearMarks();
      markEditable();
    };
    window.addEventListener("amp:content", onContent);
    return () => {
      window.removeEventListener("amp:content", onContent);
      clearMarks();
    };
    // The page under the cursor changes on every route, so the marks are redone.
  }, [on, pathname]);

  /* ------------------------------------------------------- editing a tap */

  /** Stages the change and puts the page back the way it was for the undo stack. */
  function stage(path: string, original: string, next: string) {
    // The undo entry records what was there before this edit started, so the
    // original goes back in first. Otherwise undo would restore the value the
    // owner was halfway through typing.
    writePath(path, original);
    const same =
      next === original ||
      (!original.includes("*") && !next.includes("*") && visible(next) === visible(original));
    if (same) {
      bump();
      setMsg("Nothing changed, so nothing was staged.");
      invalidate();
      return;
    }
    const result = stageEdit(path, next);
    if (!result.ok) {
      writePath(path, original);
      setMsg("That one could not be changed. It may have moved in the code.");
    } else {
      setMsg("Staged. Publish when you are done and the main site updates.");
    }
    invalidate();
  }

  function openInPlace(hit: Candidate, block: Element) {
    const el = block as HTMLElement;
    el.setAttribute("contenteditable", "true");
    el.classList.add("amp-editing");
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    window.getSelection()?.removeAllRanges();
    window.getSelection()?.addRange(range);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        finish(false);
      }
    };
    const onBlur = () => finish(true);

    const finish = (commit: boolean) => {
      el.removeEventListener("keydown", onKey);
      el.removeEventListener("blur", onBlur);
      el.removeAttribute("contenteditable");
      el.classList.remove("amp-editing");
      const next = (el.textContent ?? "").trim();
      if (commit) {
        if (next && next !== hit.norm) stage(hit.path, hit.raw, next);
        else bump();
      } else {
        el.textContent = hit.norm;
        bump();
      }
    };

    el.addEventListener("keydown", onKey);
    el.addEventListener("blur", onBlur);
  }

  function openCard(hit: Candidate, block: Element) {
    const rect = block.getBoundingClientRect();
    const width = Math.min(560, Math.max(260, window.innerWidth - 24));
    setChoices(null);
    setCard({
      path: hit.path,
      original: hit.raw,
      next: hit.raw,
      top: rect.top,
      left: rect.left,
      width,
    });
  }

  function openTarget(hit: Candidate, block: Element) {
    // Markers mean the stored text is not what is on screen, so the whole field
    // has to be shown rather than typed over.
    if (hit.whole && isTextOnly(block) && !hit.raw.includes("*")) openInPlace(hit, block);
    else openCard(hit, block);
  }

  useEffect(() => {
    if (!on) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target;
      if (!(target instanceof Element)) return;
      if (target.closest("[data-amp-noedit]")) return;
      // A click inside an open editor is the owner's own typing, not a new tap.
      if (target.closest(".amp-editing")) return;

      /*
       * The element under the finger is tried first, on its own text. A title, a
       * date, a brand - those elements hold exactly one field, so they can be
       * edited where they sit.
       */
      const own = visible(target.textContent ?? "");
      if (own.length >= 4) {
        const ownWhole = candidatesFor(own, entries()).filter((h) => h.whole);
        if (ownWhole.length === 1) {
          e.preventDefault();
          e.stopPropagation();
          openTarget(ownWhole[0], target);
          return;
        }
      }

      /*
       * Otherwise the tap landed on a piece of a longer piece of writing, so the
       * block around it decides which field is meant.
       */
      const block = blockFor(target);
      const text = visible(block.textContent ?? "");
      if (text.length < 4) return;

      const hits = candidatesFor(text, entries());
      if (!hits.length) return;
      const exact = hits.filter((h) => h.whole);
      if (exact.length === 1) {
        e.preventDefault();
        e.stopPropagation();
        openTarget(exact[0], block);
        return;
      }
      if (hits.length === 1) {
        e.preventDefault();
        e.stopPropagation();
        openTarget(hits[0], block);
        return;
      }
      // More than one field could own this text. Ask rather than guess.
      e.preventDefault();
      e.stopPropagation();
      tapped.current = block;
      setCard(null);
      setChoices(hits.slice(0, 6));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [on, pathname]);

  /* ------------------------------------------------------------ the card */

  function previewText(next: string) {
    if (preview.current) window.clearTimeout(preview.current);
    preview.current = window.setTimeout(() => {
      const current = cardRef.current;
      if (!current) return;
      writePath(current.path, next);
      bump();
    }, 200);
  }

  function changeCard(next: string) {
    setCard((c) => (c ? { ...c, next } : c));
    previewText(next);
  }

  function saveCard() {
    if (!card) return;
    if (preview.current) window.clearTimeout(preview.current);
    stage(card.path, card.original, card.next);
    setCard(null);
  }

  function cancelCard() {
    if (preview.current) window.clearTimeout(preview.current);
    if (card) {
      writePath(card.path, card.original);
      bump();
    }
    setCard(null);
  }

  /* ----------------------------------------------------------- publishing */

  async function publishNow() {
    setBusy(true);
    setMsg(null);
    try {
      const live = await fetchLive();
      const draft = getDraft();
      const merged = { ...(live.patches ?? {}), ...draft };
      const { ok, refused } = partitionPatches(merged);
      if (!Object.keys(ok).length) {
        setMsg("Nothing to publish yet. Edit something on the page first.");
        return;
      }
      const doc = await publish(ok, `${Object.keys(draft).length} edits from the page editor`);
      dropDraft();
      invalidate();
      setMsg(
        refused.length
          ? `Published as r${doc.rev}. ${refused.length} old ${refused.length === 1 ? "path" : "paths"} were left out.`
          : `Published as r${doc.rev}. The main site updates within about 30 seconds.`,
      );
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Publish failed. Nothing was changed.");
    } finally {
      setBusy(false);
    }
  }

  function undo() {
    const path = undoEdit();
    invalidate();
    setMsg(path ? `Undid ${path}.` : "Nothing left to undo.");
  }

  /* --------------------------------------------------------------- render */

  if (pathname.startsWith("/dev")) return null;

  const sheet = typeof window !== "undefined" && window.innerWidth < 720;

  return (
    <>
      <div className="amp-editbar" data-amp-noedit>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setOn((v) => !v);
            setMsg(null);
          }}
          aria-pressed={on}
        >
          {on ? "Stop editing" : "Edit this page"}
        </button>
        {staged ? <span className="chip amp-chip-staged">{staged} staged</span> : null}
        <button type="button" className="btn btn-ghost" onClick={undo} disabled={!staged}>
          Undo
        </button>
        <button type="button" className="btn" onClick={publishNow} disabled={!staged || busy}>
          {busy ? "Publishing…" : "Publish to main site"}
        </button>
        <span className="amp-editbar-note">
          {on ? "Tap any text to change it." : "Edits wait here until you publish. Select words to leave a comment."}
        </span>
        {msg ? <span className="amp-editbar-msg">{msg}</span> : null}
        <NoteControls />
      </div>

      {choices ? (
        <div className="amp-card" data-amp-noedit role="dialog" aria-label="Which text did you mean?">
          <strong className="amp-card-title">Which one did you mean?</strong>
          {choices.map((c) => (
            <button
              key={c.path}
              type="button"
              className="btn amp-card-choice"
              onClick={() => {
                const pick = c;
                setChoices(null);
                const block = tapped.current;
                if (block) openTarget(pick, block);
                else openCard(pick, document.body);
              }}
            >
              {leafLabel(c.path)}
              <span className="muted">{c.path}</span>
            </button>
          ))}
          <button type="button" className="btn btn-ghost" onClick={() => setChoices(null)}>
            Cancel
          </button>
        </div>
      ) : null}

      {card ? (
        <div
          className="amp-card"
          data-amp-noedit
          role="dialog"
          aria-label="Edit this text"
          style={
            sheet
              ? { left: 8, right: 8, top: "auto", bottom: 8, width: "auto" }
              : {
                  top: Math.min(Math.max(12, card.top - 8), Math.max(12, window.innerHeight - 380)),
                  left: Math.max(12, Math.min(card.left, window.innerWidth - card.width - 12)),
                  width: card.width,
                }
          }
        >
          <div className="amp-card-head">
            <strong className="amp-card-title">{leafLabel(card.path)}</strong>
            <span className="muted">{card.path}</span>
          </div>
          <textarea
            className="amp-card-text"
            name="leaf-text"
            aria-label="Replacement text for this field"
            value={card.next}
            autoFocus
            rows={8}
            onChange={(e) => changeCard(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                cancelCard();
              }
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                saveCard();
              }
            }}
          />
          <p className="amp-card-hint">
            The page shows this as you type. Use *asterisks* for bold or italic, like the rest of the
            content. Ctrl or Cmd + Enter saves.
          </p>
          <div className="amp-card-actions">
            <button type="button" className="btn btn-primary" onClick={saveCard}>
              Save
            </button>
            <button type="button" className="btn btn-ghost" onClick={cancelCard}>
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
