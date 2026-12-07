import { copy } from "../../data/copy";

/**
 * The owner's real reviews as a quiet horizontal banner.
 *
 * Every line in `copy.reviews.items` is a customer's own words pasted in by the
 * owner - never written here. Until those quotes arrive, the banner says only what
 * the owner's own listing claims, and shows no star rating or anonymous names.
 *
 * The track duplicates its contents once so the CSS scroll can loop seamlessly.
 * Hover (or focus) pauses it so a quote can actually be read, and the motion
 * settings turn the whole thing into a plain wrapping list.
 */
export function ReviewStrip() {
  const quotes = copy.reviews.items.filter(Boolean);
  const lines = quotes.length ? quotes : [copy.reviews.fallback];

  return (
    <section
      className="review-strip"
      aria-label={copy.reviews.kicker}
      style={{
        display: "grid",
        gap: 8,
        margin: "8px 0",
        border: "1px solid var(--line)",
        borderRadius: 14,
        background: "color-mix(in oklab, var(--volt) 6%, var(--panel))",
        padding: "12px 0",
      }}
    >
      <div style={{ display: "flex", gap: 12, alignItems: "baseline", flexWrap: "wrap", padding: "0 18px" }}>
        <span
          className="t-kicker"
          style={{ "--tone": "var(--volt)" } as React.CSSProperties}
        >
          {copy.reviews.kicker}
        </span>
        <span className="t-meta">{copy.reviews.summary}</span>
      </div>
      <div className="review-window">
        <div className="review-track">
          {[0, 1].map((pass) => (
            <div key={pass} className="review-set" aria-hidden={pass === 1}>
              {lines.map((line, i) => (
                <span key={`${pass}-${i}`} className="review-item" tabIndex={pass === 0 ? 0 : -1}>
                  {line}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
