import { copy } from "../../data/copy";
import type { BatteryPack } from "../../data/builds";

const bp = copy.labs.brandPick;

/**
 * A part chosen by name: the manufacturer filter, then the part itself.
 *
 * The build lab and the tuning lab each grew a richer picker of their own (spec line, colour,
 * hot chip) because their rows carry more than a name. The speed lab and the mods lab do not, so
 * they share this plain form rather than copying the select a third and fourth time. Every word
 * comes from `copy.labs.brandPick`, which is where the shop can reword it from a phone.
 */
export function PartSelect({
  label,
  value,
  onChange,
  items,
  note,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  items: { id: string; label: string }[];
  note?: string;
}) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label className="t-kicker" style={{ margin: 0, color: "var(--muted)" }}>
        {label}
      </label>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        style={{
          width: "100%",
          minHeight: 44,
          padding: "10px 12px",
          fontSize: 14,
          borderRadius: 10,
          background: "var(--panel)",
          color: "var(--text)",
          border: "1px solid color-mix(in oklab, var(--volt) 38%, var(--line))",
        }}
      >
        {items.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
      {note && (
        <p className="muted" style={{ margin: 0, fontSize: 12.2, lineHeight: 1.5 }}>
          {note}
        </p>
      )}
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
