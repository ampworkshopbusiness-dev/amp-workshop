import { Link } from "react-router-dom";
import type { CSSProperties } from "react";
// From `categories` rather than the `data` barrel: `Layout` renders this file in the
// shell chunk, and the barrel pulls the whole symptom corpus with it.
import { site } from "../../data/categories";
import { copy } from "../../data/copy";

/**
 * Everything the wider bench renders, in one file.
 *
 * The owner specializes in e-bikes and electric dirt bikes but takes other vehicles in
 * too, and asked for that to be visible across the site rather than buried on one page.
 * The kinds themselves live in `site.otherVehicles`, so adding one is a data edit; these
 * components are the only places that word it.
 *
 * `AlsoVehiclesNote` exists because a bare list would be honest about the bench and
 * misleading about this website - the troubleshooter only covers e-bikes - so the list
 * and the way to ask about the rest travel together.
 */

/** Joins the kinds the way they are read aloud: "A, B, C and D". */
function andList(items: string[]): string {
  if (items.length < 2) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** The kinds as chips, which is how every other list of them on the site is drawn. */
export function VehicleChips({ tone }: { tone?: string }) {
  if (!site.otherVehicles.length) return null;
  return (
    <span className="also-chips">
      {site.otherVehicles.map((v) => (
        <span
          key={v}
          className="chip"
          style={
            {
              fontSize: "calc(13px * var(--text-scale))",
              textTransform: "none",
              letterSpacing: "0.01em",
              padding: "5px 10px",
              ...(tone ? { color: tone, borderColor: `color-mix(in oklab, ${tone} 35%, transparent)` } : null),
            } as CSSProperties
          }
        >
          {v}
        </span>
      ))}
    </span>
  );
}

/** Headline form: kicker, the specialty sentence, then the chips. */
export function AlsoVehicles({ tone = "var(--volt)" }: { tone?: string }) {
  if (!site.otherVehicles.length) return null;
  return (
    <div className="stack also-block" style={{ gap: 9 }}>
      <div>
        <span className="t-kicker" style={{ "--tone": tone } as CSSProperties}>
          {copy.home.alsoKicker}
        </span>
        <p className="t-sm" style={{ margin: "6px 0 0", color: "var(--text-2)", maxWidth: "none" }}>
          {copy.home.alsoLead}
        </p>
      </div>
      <VehicleChips tone={tone} />
    </div>
  );
}

/**
 * The form that sits under the e-bike diagnosis grid: the list again, plus the sentence
 * that says what it does not mean.
 */
export function AlsoVehiclesNote({ tone = "var(--info)" }: { tone?: string }) {
  if (!site.otherVehicles.length) return null;
  return (
    <div className="also-block" style={{ gap: 9, marginTop: 16 }}>
      <VehicleChips tone={tone} />
      <p className="t-sm" style={{ margin: 0 }}>
        {copy.home.alsoNote}{" "}
        <Link to="/service" style={{ color: tone }}>
          {copy.home.alsoNoteCta}
        </Link>
        .
      </p>
    </div>
  );
}

/** One sentence, for places with no room for a block. */
export function AlsoVehiclesLine() {
  if (!site.otherVehicles.length) return null;
  return (
    <>
      {copy.home.alsoShortBefore}
      {andList(site.otherVehicles)}
      {copy.home.alsoShortAfter}
    </>
  );
}
