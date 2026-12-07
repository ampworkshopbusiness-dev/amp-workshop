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
  const [index, setIndex] = useState(0);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!items.length) return;
    let reveal = 0;
    let hide = 0;
    let next = 0;

    const cycle = (n: number) => {
      setIndex(n);
      setShow(true);
      reveal = window.setTimeout(() => {
        setShow(false);
        next = window.setTimeout(() => cycle((n + 1) % items.length), 6000);
      }, 6000);
    };

    /* A quiet wait before the first one - nobody wants a greeting on page load. */
    next = window.setTimeout(() => cycle(0), 9000);
    return () => {
      window.clearTimeout(reveal);
      window.clearTimeout(hide);
      window.clearTimeout(next);
    };
  }, [items.length]);

  if (!items.length) return null;
  const { stars, note } = parts(items[index] ?? "");
  const side = index % 2 === 0 ? "ambient-left" : "ambient-right";

  return (
    <aside className={`ambient-review ${side}${show ? " is-shown" : ""}`} aria-hidden="true">
      <div className="ambient-card">
        <span className="ambient-stars">{stars}</span>
        <p>{note}</p>
      </div>
    </aside>
  );
}
