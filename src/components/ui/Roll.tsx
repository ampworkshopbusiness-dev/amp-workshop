import type { CSSProperties } from "react";

/**
 * Rolls a readout up when its value changes.
 *
 * Re-keying the inner span makes React mount a fresh node, and a fresh node runs its
 * entrance animation - which is the whole trick, with no timing code and no library.
 *
 * It animates the *string* rather than a number on purpose. Half the figures on this
 * site are things the model does not own: "13S4P", "2.5–3.5 h", "0–318A". Counting
 * between those would mean parsing and inventing, so the number just arrives.
 */
export function Roll({
  value,
  className,
  style,
}: {
  value: string;
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span className={className} style={{ whiteSpace: "nowrap", ...style }}>
      <span key={value} className="fx-roll">
        {value}
      </span>
    </span>
  );
}
