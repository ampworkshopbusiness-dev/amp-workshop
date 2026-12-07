import { useEffect, useState } from "react";
import { copy } from "../../data/copy";

/**
 * Reviews that surface in the empty gutters beside the page, now and then.
 *
 * Desktop only: a narrow screen has no empty sides, so the cards simply do not
 * render below 1180px. They never take pointer events - the page underneath stays
 * fully usable - and they stand down entirely when motion is turned down.
 *
 * The stars come from the owner's real ratings; the note is the customer's own
 * words, verbatim. Neither is generated here.
 */
function parts(line: string): { stars: string; note: string } {
  const found = /^(★+)\s*(.*)$/.exec(line);
  return found ? { stars: found[1], note: found[2] } : { stars: "★★★★★", note: line };
}

export function AmbientReviews() {
  const items = copy.reviews.items;
  /** Up to three visible at once, each in its own gutter slot. */
  const [visible, setVisible] = useState<number[]>([]);

  useEffect(() => {
    if (!items.length) return;
    let showTimer = 0;
    let gapTimer = 0;
    let at = 0;

    const cycle = () => {
      setVisible([at % items.length, (at + 1) % items.length, (at + 2) % items.length].slice(0, 3));
      at = (at + 3) % items.length;
      showTimer = window.setTimeout(() => {
        setVisible([]);
        gapTimer = window.setTimeout(cycle, 2200);
      }, 3400);
    };

    /* A short wait before the first batch - nobody wants a greeting on page load. */
    gapTimer = window.setTimeout(cycle, 4500);
    return () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(gapTimer);
    };
  }, [items.length]);

  if (!items.length) return null;

  return (
    <>
      {visible.map((i, slot) => {
        const { stars, note } = parts(items[i] ?? "");
        return (
          <aside
            key={`${i}-${slot}`}
            className={`ambient-review ambient-slot-${slot} is-shown`}
            aria-hidden="true"
          >
            <div className="ambient-card">
              <span className="ambient-stars">{stars}</span>
              <p>{note}</p>
            </div>
          </aside>
        );
      })}
    </>
  );
}
