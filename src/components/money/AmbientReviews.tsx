import { useEffect, useState } from "react";
import { copy } from "../../data/copy";

/**
 * Reviews that surface in the empty gutters beside the page on wide screens,
 * and as a quiet three-card strip under the hero when the screen is too narrow
 * for gutters. They never take pointer events - the page underneath stays
 * fully usable - and they stand down entirely when motion is turned down.
 *
 * The stars come from the owner's real ratings; the note is the customer's own
 * words, verbatim. Neither is generated here.
 */
export function parts(line: string): { stars: string; note: string } {
  const found = /^(★+)\s*(.*)$/.exec(line);
  return found ? { stars: found[1], note: found[2] } : { stars: "★★★★★", note: line };
}

export function AmbientReviews() {
  const items = copy.reviews.items;
  /** Up to three visible at once, each in its own gutter slot. `leaving` lets the
   *  exit animation finish before the cards are removed from the DOM. */
  const [visible, setVisible] = useState<number[]>([]);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!items.length) return;
    let showTimer = 0;
    let exitTimer = 0;
    let gapTimer = 0;
    let at = 0;

    const cycle = () => {
      setVisible([at % items.length, (at + 1) % items.length, (at + 2) % items.length].slice(0, 3));
      setLeaving(false);
      at = (at + 3) % items.length;
      showTimer = window.setTimeout(() => {
        /* Each card runs its own exit duration in CSS; 600ms covers the slowest. */
        setLeaving(true);
        exitTimer = window.setTimeout(() => {
          setVisible([]);
          gapTimer = window.setTimeout(cycle, 2200);
        }, 600);
      }, 3400);
    };

    /* A short wait before the first batch - nobody wants a greeting on page load. */
    gapTimer = window.setTimeout(cycle, 4500);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(gapTimer);
    };
  }, [items.length]);

  if (!items.length) return null;

  return (
    <div className="ambient-strip">
      {visible.map((i, slot) => {
        const { stars, note } = parts(items[i] ?? "");
        return (
          <aside
            key={`${i}-${slot}`}
            className={`ambient-review ambient-slot-${slot} ${leaving ? "is-leaving" : "is-shown"}`}
            aria-hidden="true"
          >
            <div className="ambient-card">
              <span className="ambient-stars">{stars}</span>
              <p>{note}</p>
              <p style={{ fontSize: 11, opacity: 0.6, marginTop: 4 }}>Facebook Marketplace review</p>
            </div>
          </aside>
        );
      })}
    </div>
  );
}
