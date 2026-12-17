import type { CSSProperties, ReactNode } from "react";
import { rich } from "./Rich";

/**
 * Authored prose that is allowed to arrive as a list.
 *
 * Every disclaimer, footnote and safety note on the site is one long string of separate points,
 * which is the hardest shape to scan on a phone: the reader has to notice that a new thought
 * started. A copy field can now be `string | string[]` - the array becomes bullets, the string
 * stays a paragraph - so the list is a property of the writing, not of the component, and the
 * dev panel still edits each bullet as its own leaf.
 *
 * The three shapes cannot nest: a `<ul>` inside a `<p>` is invalid, so this picks the element
 * rather than wrapping whatever comes back. `ordered` picks the numbered one, which is only
 * ever passed by a caller whose copy is a procedure - the numerals come from the list, never
 * from a decoration added on top of it (see `.rd-steps` in `src/styles/read.css`).
 *
 * All presentation lives in classes so a caller can still pass `style` for the one-off nudge
 * its own surface needs, and `rich` keeps carrying the figures, part codes and glossary terms.
 */
export function Prose({
  text,
  className = "",
  style,
  lead,
  ordered = false,
}: {
  text: string | string[];
  className?: string;
  style?: CSSProperties;
  /** Bold a short opening sentence of each item, for step-like lists. */
  lead?: boolean;
  /** The copy is an ordered procedure: decimal markers in the mono gutter. */
  ordered?: boolean;
}): ReactNode {
  const body = (t: string) => rich(t, { lead });
  if (Array.isArray(text)) {
    if (ordered) {
      return (
        <ol className={`rd-steps${className ? ` ${className}` : ""}`} style={style}>
          {text.map((t, i) => (
            <li key={i}>{body(t)}</li>
          ))}
        </ol>
      );
    }
    return (
      <ul className={`list rd-prose-list${className ? ` ${className}` : ""}`} style={style}>
        {text.map((t, i) => (
          <li key={i}>{body(t)}</li>
        ))}
      </ul>
    );
  }
  return <p className={className} style={style}>{body(text)}</p>;
}
