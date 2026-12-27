import { useEffect, useRef, useState, type ReactNode } from "react";
import { copy } from "../../data/copy";
import { fx } from "../../lib/fx";
import type { Rank } from "../../config/junkyard";
import { Rarity } from "../ui/Rarity";
import { peekProps } from "./PeekBox";
import { Roll } from "../ui/Roll";
import { PartDetails } from "../interactive/PartSelect";

const g = copy.labs.garage;

/** Line icons for the part rail, all drawn on the same 24-unit grid. */
const ICONS = {
  frame: "M4 16 9 7h8l3 4-6 6H8zM9 7l5 10M17 7l-3 10M20 11l1-5",
  motor: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm0 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM12 4v5M12 15v5M4 12h5M15 12h5",
  controller: "M6 6h12v12H6zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4M10 10h4v4h-4z",
  battery: "M4 8h14v9H4zM18 11h2v3h-2M8 12.5h5M10.5 10v5",
  wheels: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11ZM12 6.5v11M6.5 12h11",
  brakes: "M12 4a8 8 0 1 0 8 8M12 9a3 3 0 1 0 3 3M15 4.6l4.4 4.4M17 3l4 4",
  suspension: "M12 2v3M12 19v3M7 5h10M7 19h10M7 8l10 3M7 12l10 3M7 16l10 3",
  looks: "M4 20c4 0 5-2 5-5l8-10c1-1 4 1 3 3L11 17M9 15l2 2",
  skins: "M12 3l2.5 5.5 6 .6-4.5 4 1.3 5.9L12 16l-5.3 3 1.3-5.9-4.5-4 6-.6z",
  rider: "M12 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM5 20c0-4 3-7 7-7s7 3 7 7",
  numbers: "M4 20V10M10 20V4M16 20v-7M21 20H3",
  goal: "M12 3a9 9 0 1 0 9 9M12 7.5a4.5 4.5 0 1 0 4.5 4.5M12 12l8-8M17 4h3v3",
  moves: "M13 2 5 14h6l-1 8 8-12h-6z",
  plan: "M5 6h2M5 12h2M5 18h2M10 6h9M10 12h9M10 18h9",
  about: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v6M12 7.5v.5",
  weight: "M6 9h12l2 11H4zM9 9a3 3 0 1 1 6 0",
  aero: "M3 8h11a3 3 0 1 0-3-3M3 12h15a3 3 0 1 1-3 3M3 16h7",
  bars: "M3 7h4l3 5h4l3-5h4M12 12v7M9 19h6",
  chain: "M8 9a3 3 0 0 0 0 6h3M16 15a3 3 0 0 0 0-6h-3M9 12h6",
  drive: "M6.5 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM17.5 12a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM6.5 16 10 7h4l3.5 9M9 4h6",
  safety: "M12 3 21 19H3zM12 9v5M12 16.5v.5",
} as const;
export type BayIcon = keyof typeof ICONS;

export interface Bay {
  id: string;
  icon: BayIcon;
  label: string;
  /** What is fitted now, printed under the panel title. */
  value?: string;
  /** A small count on the rail button, such as open warnings. */
  badge?: number;
  body: ReactNode;
}

/** The rail of parts, and the panel for the one that is open. */
export function Bays({ bays, open, onOpen, label, top }: { bays: Bay[]; open: string; onOpen: (id: string) => void; label: string; /** Stays in view above the panel. */ top?: ReactNode }) {
  const now = bays.find((b) => b.id === open) ?? bays[0];
  return (
    <div className="gar-dock">
      <nav className="gar-rail" aria-label={label}>
        {bays.map((b) => (
          <button
            key={b.id}
            type="button"
            className="gar-bay"
            aria-pressed={b.id === now.id}
            onClick={() => {
              fx("slide");
              onOpen(b.id);
            }}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d={ICONS[b.icon]} />
            </svg>
            <span>{b.label}</span>
            {b.badge ? <em aria-label={`${b.badge}${g.badgeTail}`}>{b.badge}</em> : null}
          </button>
        ))}
      </nav>
      {/* Keyed by part, so a newly opened panel starts at its top. */}
      <section className="gar-panel" aria-label={now.label} key={now.id}>
        {top}
        <header className="gar-panel-head">
          <h2>{now.label}</h2>
          {now.value ? <p>{now.value}</p> : null}
        </header>
        {now.body}
      </section>
    </div>
  );
}

export interface PartOption {
  id: string;
  label: string;
  sub?: string;
  price?: string;
  tier?: Rank;
  disabled?: boolean;
  /** Not owned yet. Tapping it still puts it on the bike, to look at. */
  locked?: boolean;
}

/** Parts as cards to tap. The fitted one is marked, and tapping another fits it. */
export function PartCards({
  label,
  items,
  value,
  onPick,
  note,
  children,
  field,
  peek,
}: {
  label: string;
  items: PartOption[];
  value: string;
  onPick: (id: string) => void;
  note?: ReactNode;
  children?: ReactNode;
  /** The build choice this list sets, so a double-tap on the bike can find it. */
  field?: string;
  /** The list of pictures that shows its options. */
  peek?: string;
}) {
  const t = copy.labs.build.panel.preview;
  return (
    <fieldset className="gar-cards" data-field={field}>
      <legend>{label}</legend>
      <div className="gar-cards-list">
        {items.map((o) => (
          <button
            key={o.id}
            type="button"
            className="gar-card"
            aria-pressed={o.id === value}
            disabled={o.disabled}
            onClick={() => o.id !== value && onPick(o.id)}
            {...peekProps(peek, o.id, o.label)}
          >
            <b>{o.label}</b>
            {o.disabled ? <small>{g.wontFit}</small> : o.sub ? <small>{o.sub}</small> : null}
            {o.tier ? <Rarity tier={o.tier} /> : null}
            {o.locked && !o.disabled ? <em>{o.id === value ? t.on : t.cta}</em> : null}
            <span>{o.id === value && !o.locked ? g.fitted : (o.price ?? "")}</span>
          </button>
        ))}
      </div>
      {children}
      {note ? <PartDetails>{note}</PartDetails> : null}
    </fieldset>
  );
}

export interface Vital {
  label: string;
  value: number;
  unit: string;
  digits?: number;
  /** The figure that fills the bar. */
  full: number;
  /** Printed instead of the number, for a range of prices. */
  text?: string;
  /** True when a smaller number is the better one. */
  lowIsGood?: boolean;
}

function VitalRow({ v }: { v: Vital }) {
  const was = useRef(v.value);
  const [moved, setMoved] = useState(0);
  useEffect(() => {
    const d = v.value - was.current;
    was.current = v.value;
    if (Math.abs(d) < 0.05) return;
    setMoved(d);
    const id = window.setTimeout(() => setMoved(0), 5000);
    return () => window.clearTimeout(id);
  }, [v.value]);
  const show = (n: number) =>
    n.toLocaleString("en-US", { maximumFractionDigits: v.digits ?? 0, minimumFractionDigits: v.digits ?? 0 });
  return (
    <div className="gar-vital">
      <span className="gar-vital-l">{v.label}</span>
      <b>
        <Roll value={v.text ?? show(v.value)} />
        <small>{v.unit}</small>
      </b>
      <i aria-hidden="true">
        <s style={{ transform: `scaleX(${Math.min(1, Math.max(0.02, v.value / v.full))})` }} />
      </i>
      {moved && !v.text ? (
        <em className={moved > 0 !== !!v.lowIsGood ? "is-up" : "is-down"}>
          {moved > 0 ? "+" : "−"}
          {show(Math.abs(moved))}
        </em>
      ) : null}
    </div>
  );
}

/** The figures that change while you build, with what the last change did to each. */
export function Vitals({ items, alert, onAlert }: { items: Vital[]; alert?: string; onAlert?: () => void }) {
  return (
    <aside className="gar-vitals" aria-label={g.vitals}>
      {items.map((v) => (
        <VitalRow key={v.label} v={v} />
      ))}
      {alert ? (
        <button type="button" className="gar-alert" onClick={onAlert}>
          {alert}
        </button>
      ) : null}
    </aside>
  );
}
