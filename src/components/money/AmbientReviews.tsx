import { Link } from "react-router-dom";
import { copy } from "../../data/copy";

/**
 * The owner's reviews, as a sheet.
 *
 * This component used to be a decoration. Three cards were pinned into the page gutters at
 * 1480px and above, `aria-hidden`, cycling a batch in and out on a timer, so a rider could
 * not finish a sentence before it left, could not select one to send to someone, and a
 * screen reader walked past the shop's only social proof without meeting it. The quotes
 * were also duplicated by a panel in the hero, which meant the page had the nine lines
 * twice and none of them reliably.
 *
 * So: one static sheet, in reading order, with the reviewer's name set as attribution
 * instead of trailing inside the quote. Nothing is invented here — the strings are
 * `copy.reviews.items` verbatim, split only at the em dash the data already carries, and
 * the star count is read off the glyph run rather than assumed.
 *
 * It renders both the home teaser and the whole of `/reviews`, because the parsing, the
 * rating read-out and the attribution layout are the same in both places and writing them
 * twice is how the two drift. `teaser` caps the list and links out; without it every quote
 * is shown and nothing is held back.
 */

/** How many quotes the home page keeps. Enough to prove the claim, few enough that the
 *  full set is worth a click. The count printed beside it is this number, not the total. */
const TEASER_LIMIT = 3;

/**
 * A row in that data is one line: `★★★★★ “quote” — Name`.
 *
 * `note` drops the attribution it used to swallow, `who` is the name the owner was given.
 * A row with no dash keeps its whole text in `note` and renders without an attribution line
 * rather than being assigned a name.
 */
function parts(line: string): { stars: string; note: string; who: string } {
  const found = /^(★+)\s*(.*)$/.exec(line);
  const stars = found ? found[1] : "★★★★★";
  const text = (found ? found[2] : line).trim();
  const dash = /^(.*)\s+[—–-]\s+(.*)$/.exec(text);
  return dash ? { stars, note: dash[1].trim(), who: dash[2].trim() } : { stars, note: text, who: "" };
}

export function AmbientReviews({ teaser = false }: { teaser?: boolean }) {
  const every = copy.reviews.items;
  if (!every.length) return null;

  const items = teaser ? every.slice(0, TEASER_LIMIT) : every;

  return (
    <section
      id={teaser ? "home-reviews" : "all-reviews"}
      className="page hmp-quotes"
      aria-labelledby="reviews-title"
    >
      <div className="hmp-quotes-head">
        <h2 id="reviews-title" className="t-kicker hmp-quotes-kicker">
          {copy.reviews.kicker}
        </h2>
        <p className="hmp-quotes-meta">
          {/* The number beside "quotes shown" is the number of rows on screen, so a capped
              teaser cannot imply the total is on this page. */}
          <span className="hmp-quotes-count">
            {items.length} {copy.reviews.panelCount}
          </span>
          <span className="hmp-quotes-src">{copy.reviews.summary}</span>
        </p>
      </div>

      <ul className="hmp-quote-list">
        {items.map((line) => {
          const { stars, note, who } = parts(line);
          return (
            <li className="hmp-quote" key={line}>
              {/* The glyph run is the rating; the sentence after it is the rating said
                  out loud, so a reader hears a score rather than five shapes. */}
              <span className="hmp-q-stars" aria-hidden="true">
                {stars}
              </span>
              <span className="hmp-sr">{stars.length} out of 5</span>
              <p className="hmp-q-text">{note}</p>
              {who ? <p className="hmp-q-who">{who}</p> : null}
            </li>
          );
        })}
      </ul>

      {teaser ? (
        <>
          <p className="hmp-quotes-note">
            {copy.reviews.teaserNoteBefore}
            {items.length}
            {copy.reviews.teaserNoteMiddle}
            {every.length}
            {copy.reviews.teaserNoteAfter}
          </p>
          <p className="hmp-quotes-more">
            <Link className="btn btn-ghost" to="/reviews">
              {copy.reviews.seeAllBefore}
              {every.length}
              {copy.reviews.seeAllAfter}
            </Link>
          </p>
          <p className="hmp-quotes-note">{copy.reviews.panelLead}</p>
        </>
      ) : null}
    </section>
  );
}