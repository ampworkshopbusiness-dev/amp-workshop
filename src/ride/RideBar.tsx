import type { ReactNode } from "react";
import { copy } from "../data/copy";
import "../styles/ride-bar.css";

const c = copy.labs.ride.bar;
const PATHS = {
  flag: "M5 21V4M5 4.5h13l-3 4 3 4H5",
  road: "M8.5 3L4 21M15.5 3L20 21M12 4v3M12 10.5v3M12 17v3",
  again: "M19.5 12a7.5 7.5 0 1 1-2.3-5.4M19.5 3v4.6h-4.6",
  sliders: "M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5",
  friends: "M9 4.5a3.2 3.2 0 1 0 .1 0M2.8 19.5c1.2-3.6 3.4-5.2 6.2-5.2s5 1.6 6.2 5.2M16.5 6a2.6 2.6 0 1 1 .1 5M17.6 14.6c1.8.5 3 1.9 3.7 4.4",
  gear: "M12 8.6a3.4 3.4 0 1 0 .1 0M12 2.8v2.6M12 18.6v2.6M2.8 12h2.6M18.6 12h2.6M5.5 5.5l1.9 1.9M16.6 16.6l1.9 1.9M18.5 5.5l-1.9 1.9M7.4 16.6l-1.9 1.9",
  pause: "M8.5 5v14M15.5 5v14",
  play: "M8 5l11 7-11 7z",
  record: "M12 4a8 8 0 1 0 .1 0M12 8.6a3.4 3.4 0 1 0 .1 0",
  exit: "M6 6l12 12M18 6L6 18",
} as const;
export type RideIcon = keyof typeof PATHS;

const Icon = ({ id }: { id: RideIcon }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d={PATHS[id]} />
  </svg>
);

/** What this map can do. One of them is lit: the thing most people came for. */
export function RideMode({ icon, lit = false, open, controls, dot, onClick, children }: { icon: RideIcon; lit?: boolean; open?: boolean; controls?: string; dot?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className="ride-mode" data-lit={lit || undefined} aria-expanded={open} aria-controls={controls} onClick={onClick}>
      <Icon id={icon} />
      <span>{children}</span>
      {dot ? <i className="ride-dot" aria-label={c.changed} /> : null}
    </button>
  );
}

/** Friends, options, pause and exit: always there, always in the same place, so a picture is enough. */
export function RideTool({ icon, label, count = 0, open, pressed, controls, dot, onClick }: { icon: RideIcon; label: string; count?: number; open?: boolean; pressed?: boolean; controls?: string; dot?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="ride-tool" data-icon={icon} aria-label={count ? `${label}, ${count}` : label} title={label} aria-expanded={open} aria-pressed={pressed} aria-controls={controls} onClick={onClick}>
      <Icon id={icon} />
      {count ? <b>{count}</b> : null}
      {dot ? <i className="ride-dot" aria-label={c.changed} /> : null}
    </button>
  );
}
