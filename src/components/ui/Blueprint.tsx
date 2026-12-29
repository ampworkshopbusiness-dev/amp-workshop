import type { CSSProperties } from "react";
import { copy } from "../../data/copy";
import "../../styles/blueprint.css";

/** A curled sheet with a part drawn on it. */
export const PrintIcon = () => (
  <svg className="bpi" viewBox="0 0 32 32" aria-hidden="true">
    <path className="bpi-sheet" d="M5 6h19a3 3 0 0 1 3 3v17H8a3 3 0 0 1-3-3Z" />
    <path className="bpi-grid" d="M5 11.500h22M5 17h22M5 22.500h22M10.5 6v20M16 6v20M21.5 6v20" />
    <path className="bpi-line" d="M16 10.500a5.5 5.5 0 1 0 0 11a5.5 5.5 0 1 0 0-11ZM16 14a2 2 0 1 0 0 4a2 2 0 1 0 0-4ZM16 8v2.500M16 21.500V24M8.5 16h2M21.5 16h2" />
    <path className="bpi-curl" d="M27 26l-6 0c3 0 6-2 6-6Z" />
  </svg>
);

const w = copy.labs.builder;
/** Blueprints just won: sheets drop in, and a part draws itself across the box. */
export function PrintDrop({ n, lead }: { n: number; lead: string }) {
  return (
    <div className="bpd" role="status">
      <svg className="bpd-draw" viewBox="0 0 360 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        {["M60 60m-38 0a38 38 0 1 0 76 0a38 38 0 1 0-76 0", "M60 60m-15 0a15 15 0 1 0 30 0a15 15 0 1 0-30 0", "M300 60m-26 0a26 26 0 1 0 52 0a26 26 0 1 0-52 0", "M60 22L300 34M60 98L300 86", "M12 110H348M12 104V116M348 104V116", "M60 8V112M8 60H112M300 24V98"].map((d, i) => (
          <path key={d} d={d} pathLength="1" style={{ "--i": i } as CSSProperties} />
        ))}
      </svg>
      <span className="bpd-sheets" aria-hidden="true">
        {Array.from({ length: Math.min(5, n) }, (_, i) => (
          <i key={i} style={{ "--i": i } as CSSProperties}>
            <PrintIcon />
          </i>
        ))}
      </span>
      <p>
        {lead ? <span>{lead.trim()}</span> : null}
        <b>+{n}</b>
        {n === 1 ? w.toastOne : w.toast}
      </p>
    </div>
  );
}
