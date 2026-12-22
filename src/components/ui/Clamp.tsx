import { useState } from "react";
import { copy } from "../../data/copy";
import { rich, splitParagraphs } from "./Rich";

/**
 * Prose that collapses instead of dominating the screen.
 *
 * The content is deliberately dense - it's the reason the site exists. The
 * problem is that a 900-word paragraph in front of a rider holding a multimeter
 * gets skipped entirely. Clamping keeps the first two lines as the summary and
 * makes depth one honest click away, so the page reads as pictures and choices
 * rather than as a wall.
 *
 * Long text is also broken into paragraphs at sentence boundaries, because a
 * 130-word block is the thing that actually stops people reading - the clamp
 * only hides it.
 */
export function Clamp({
  text,
  lines = 3,
  label = copy.labels.readMore,
  className = "",
  style,
}: {
  text: string;
  lines?: number;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  // Line-clamping is presentational, so it's applied by CSS rather than by
  // cutting the string: a truncated string would lose the sentence the rider
  // actually needed and lie about the length of what's there.
  const long = text.length > lines * 95;
  const chunks = splitParagraphs(text);
  const shown = open || !long ? chunks : chunks.slice(0, 1);

  return (
    <>
      {shown.map((chunk, i) => (
        <p
          key={i}
          /*
           * The paragraphs this button reveals arrive through the shared state-change
           * primitive rather than with a local animation of their own: opacity only, one
           * pass, `--amp-base` long, and the resting style is the visible one — so a reader
           * who toggles three times in a second gets three short fades instead of a queue,
           * and with motion off the text is simply there. Only the chunks that were hidden
           * get it; the first paragraph is already on screen and would re-trigger.
           */
          className={`${className}${open && i > 0 ? " amp-swap" : ""}`}
          style={{
            margin: 0,
            ...(i > 0 ? { marginTop: 10 } : null),
            ...(long && !open && i === 0
              ? {
                  display: "-webkit-box",
                  WebkitLineClamp: lines,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }
              : null),
            /* One spread, last. It was applied twice - before and after the clamp
               block - so a caller passing `marginTop` silently cancelled the gutter
               between paragraphs and the order of the two decided who won. */
            ...style,
          }}
        >
          {rich(chunk)}
        </p>
      ))}
      {long && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="muted amp-press"
          style={{
            background: "none",
            border: 0,
            padding: 0,
            marginTop: 6,
            cursor: "pointer",
            font: "inherit",
            fontSize: "calc(13.2px * var(--text-scale))",
            fontWeight: 650,
            color: "var(--volt)",
          }}
        >
          {open ? `▴ ${copy.labels.showLess}` : `▾ ${label}`}
        </button>
      )}
    </>
  );
}
