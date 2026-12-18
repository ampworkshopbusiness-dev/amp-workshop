import { useCallback, useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { GLOSSARY } from "../../data/glossary";

/**
 * A jargon word that explains itself.
 *
 * Hover is the desktop affordance, but most of this site's traffic arrives from a
 * phone, so the same disclosure has to survive a tap and a keyboard focus.
 *
 * The bubble is portalled to `<body>` rather than left in the text flow. Panels on
 * this site carry an identity `transform`, and in Chrome even `matrix(1,0,0,1,0,0)`
 * makes an ancestor the containing block for `position: fixed` - so an in-place
 * bubble was measured against the viewport but painted relative to its panel,
 * landing ~134px off. Body-level also clears the line-clamped `overflow: hidden`
 * the wizard renders inside.
 */
function Term({ word, entry }: { word: string; entry: { means: string } }) {
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<{ left: number; top: number; below: boolean; width: number } | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const wrap = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const linger = useRef<number | null>(null);
  /* Set when focus is what opened the bubble. A tap on a phone fires focus and then
     click; without this the click read as "already open" and closed it at once. */
  const viaFocus = useRef(false);
  const id = useId();

  const place = useCallback(() => {
    const el = anchor.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    /* The width is measured here rather than written as `calc(100vw - 28px)`: a
       `100vw` box is viewport-wide including the scrollbar, so a bubble pinned near
       the right edge of a desktop window hung half off the page. */
    const w = Math.min(310, window.innerWidth - 28);
    const below = r.top < 190;
    setBox({
      left: Math.min(Math.max(r.left + r.width / 2, w / 2 + 14), window.innerWidth - w / 2 - 14),
      top: below ? r.bottom + 9 : r.top - 9,
      below,
      width: w,
    });
    setOpen(true);
  }, []);

  // A short grace period on pointer-out, so the cursor can cross the gap and the
  // definition stays readable and selectable instead of vanishing on exit.
  const cancelLinger = useCallback(() => {
    if (linger.current) {
      clearTimeout(linger.current);
      linger.current = null;
    }
  }, []);
  const scheduleClose = useCallback(() => {
    cancelLinger();
    linger.current = window.setTimeout(() => setOpen(false), 160);
  }, [cancelLinger]);

  useEffect(() => cancelLinger, [cancelLinger]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    // The bubble is `position: fixed`, so it has to follow its word. Following
    // rather than dismissing matters here: the site sets `scroll-behavior: smooth`,
    // so a tap on a term keeps producing scroll events for a few hundred ms and a
    // dismiss-on-scroll rule closed the definition the reader had just asked for.
    let raf = 0;
    const follow = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        place();
      });
    };
    // Portalled, so the bubble is no longer a DOM child of `wrap` - both ends have
    // to be excused or tapping the definition closes it.
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!wrap.current?.contains(t) && !tip.current?.contains(t)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    window.addEventListener("pointerdown", onDown, true);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
      window.removeEventListener("pointerdown", onDown, true);
    };
  }, [open, place]);

  return (
    <span
      ref={wrap}
      className="rd-gl"
      onMouseEnter={place}
      onMouseLeave={scheduleClose}
    >
      <button
        ref={anchor}
        type="button"
        className="rd-gl-term"
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onFocus={() => {
          viaFocus.current = true;
          place();
        }}
        onBlur={() => {
          viaFocus.current = false;
          setOpen(false);
        }}
        onClick={() => {
          if (viaFocus.current) {
            viaFocus.current = false;
            return;
          }
          if (open) setOpen(false);
          else place();
        }}
        /* Escape closes the definition and leaves the caret on the word it came from:
           focus never moved to the bubble, so there is nothing to return it from —
           the reader is one tab away from the next term either way. */
        onKeyDown={(e) => {
          if (e.key === "Escape" && open) {
            e.stopPropagation();
            setOpen(false);
            anchor.current?.focus();
          }
        }}
      >
        {word}
      </button>

      {open &&
        box &&
        createPortal(
          <span
            ref={tip}
            role="tooltip"
            id={id}
            className="rd-gl-bubble"
            onMouseEnter={cancelLinger}
            onMouseLeave={scheduleClose}
            /* Measured geometry only. Everything that is presentation — the paper,
               the rule, the ink, the flat offset — is `.rd-gl-bubble`. */
            style={{
              left: box.left,
              top: box.top,
              width: box.width,
              transform: `translate(-50%, ${box.below ? "0" : "-100%"})`,
            }}
          >
            <span className="rd-gl-word">{word}</span>
            {entry.means}
          </span>,
          document.body,
        )}
    </span>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Spelled variants that underline the entry filed under another key. The corpus
 *  hyphenates "cut-off" far more often than it writes "cutoff", and a reader who
 *  taps the hyphenated spelling deserves the same definition. */
const GLOSS_ALIASES: Record<string, string> = { "cut-off": "cutoff" };
/** Longest key first, so "phase current" wins over a shorter overlapping key. */
const GLOSS_KEYS = [...Object.keys(GLOSSARY), ...Object.keys(GLOSS_ALIASES)].sort((a, b) => b.length - a.length);
const GLOSS_RE = new RegExp(`\\b(${GLOSS_KEYS.map(escapeRe).join("|")})\\b`, "gi");
/** Matched text can be any case; the entry is filed under its authored spelling. */
const GLOSS_BY_LOWER = new Map(GLOSS_KEYS.map((k) => [k.toLowerCase(), GLOSS_ALIASES[k] ?? k]));

/**
 * Underline the first appearance of each jargon word in one block of prose.
 *
 * Once per block, not every time: a paragraph that is half underlines reads like a
 * legal document, and the point is to lower the barrier rather than decorate it.
 * Acronyms only match when actually capitalized, so "pas" inside an ordinary word
 * and "bms" in lowercase prose stay alone. A `requires` pattern is checked against
 * the surrounding text because a few of these are everyday words in another trade.
 */
export function annotate(text: string, keyBase: string, seen: Set<string>): ReactNode {
  const hits: { start: number; end: number; key: string }[] = [];
  for (const m of text.matchAll(GLOSS_RE)) {
    const word = m[1];
    const lower = word.toLowerCase();
    if (seen.has(lower)) continue;
    const key = GLOSS_BY_LOWER.get(lower);
    if (!key) continue;
    // An acronym is only this site's jargon when it's written as an acronym.
    if (/^[A-Z0-9]+$/.test(key) && word !== key) continue;
    const entry = GLOSSARY[key];
    const at = m.index ?? 0;
    const around = text.slice(Math.max(0, at - 70), at + word.length + 70);
    if (entry.requires && !entry.requires.test(around)) continue;
    seen.add(lower);
    hits.push({ start: at, end: at + word.length, key });
  }

  if (!hits.length) return text;

  const out: ReactNode[] = [];
  let cursor = 0;
  hits.forEach((h, i) => {
    if (h.start > cursor) out.push(text.slice(cursor, h.start));
    out.push(<Term key={`${keyBase}-g${i}`} word={text.slice(h.start, h.end)} entry={GLOSSARY[h.key]} />);
    cursor = h.end;
  });
  if (cursor < text.length) out.push(text.slice(cursor));
  return out;
}

