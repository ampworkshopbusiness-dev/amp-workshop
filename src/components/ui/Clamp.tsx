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
          className={className}
          style={{
            margin: 0,
            ...style,
            ...(i > 0 ? { marginTop: 10 } : null),
            ...(long && !open && i === 0
              ? {
                  display: "-webkit-box",
                  WebkitLineClamp: lines,
                  WebkitBoxOrient: "vertical",
                  overflow: "hidden",
                }
              : null),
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
          className="muted"
          style={{
            background: "none",
            border: 0,
            padding: 0,
            marginTop: 6,
            cursor: "pointer",
            font: "inherit",
            fontSize: 13.2,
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
