import { useId, type ReactNode } from "react";
import { copy } from "../../data/copy";
import type { BatteryPack } from "../../data/builds";

const bp = copy.labs.brandPick;

/**
 * The one disclosure used under every part picker: "More details".
 *
 * A native `<details>` sibling after the select and its comparison rows, so opening it
 * never changes the selection. Keyboard, touch and screen readers get the browser's own
 * disclosure behavior; the visual open state is styled in labs.css.
 */
export function PartDetails({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <details className={`lab-more${className ? ` ${className}` : ""}`}>
      <summary className="lab-more-summary">More details</summary>
      <div className="lab-more-body">{children}</div>
    </details>
  );
}

/** Short labeled value chips under a part selector, so parts can be compared at a glance. */
export function PartCompare({ rows }: { rows: { label: string; value: string }[] }) {
  return (
    <dl className="lab-cmp">
      {rows.map((r) => (
        <div key={r.label} className="lab-cmp-row">
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * A part chosen by name: the manufacturer filter, then the part itself.
 *
 * The speed lab and the mods lab share this plain form rather than copying the select a
 * third and fourth time. Long notes stay available behind "More details" so the control
 * stays a picker first. Every word comes from `copy.labs.brandPick`, which is where the
 * shop can reword it from a phone.
 */
export function PartSelect({
  label,
  value,
  onChange,
  items,
  note,
  inlineNote = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  items: { id: string; label: string }[];
  note?: string;
  /** Short counts stay visible under the select; long notes fold into More details. */
  inlineNote?: boolean;
}) {
  const selectId = useId();
  return (
    <div className="lab-fieldgroup">
      <label htmlFor={selectId} className="t-kicker lab-fieldgroup-label">
        {label}
      </label>
      <select id={selectId} value={value} onChange={(event) => onChange(event.target.value)} className="lab-select">
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {note &&
        (inlineNote ? (
          <p className="muted lab-setnote lab-inline-note">{note}</p>
        ) : (
          <PartDetails>
            <p className="lab-more-p">{note}</p>
          </PartDetails>
        ))}
    </div>
  );
}

/** The line under a brand filter: how many parts it leaves, in the shop's own words. */
export function brandCount(brand: string, shown: number, total: number, partWord: string): string {
  return brand ? `${bp.showingBefore}${shown} ${partWord}` : `${bp.allBefore}${total} ${partWord}`;
}

/**
 * A pack as a menu row: maker, model, volts, capacity.
 *
 * Most model names already carry their voltage ("Lightening V2 96V"), so appending `voltsLabel`
 * printed "96V · 96V" on 39 of the 44 rows. The five that do not ("Ultra Bee (stock)") still need
 * it, so it is added only when the name is missing it.
 */
export function packOption(pack: BatteryPack): string {
  const volts = pack.voltsLabel.replace(/[^\d]/g, "");
  const named = pack.model.includes(volts) ? "" : `${pack.voltsLabel} `;
  return `${pack.brand} ${pack.model} · ${named}${pack.ampHours}Ah`;
}
