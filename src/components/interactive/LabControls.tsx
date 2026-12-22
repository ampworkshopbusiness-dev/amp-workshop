import type { CSSProperties } from "react";
import { Roll } from "../ui/Roll";

/** A labeled slider with its reading, its two ends and one line of help. */
export function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  digits,
  unit,
  onChange,
  hint,
  accent = "var(--volt)",
  shown,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  /** Decimal places shown; defaults to whatever the step needs. */
  digits?: number;
  unit: string;
  onChange: (v: number) => void;
  hint?: string;
  accent?: string;
  /**
   * What to print instead of the raw value, for a control whose number is an
   * index into a list the reader never sees.
   */
  shown?: string;
}) {
  const dec = digits ?? (step < 1 ? 1 : 0);
  /* Thousands separators, because a money slider that prints "14000 $" reads like a
     part number; currency goes before the figure, every other unit trails it. */
  const shownText =
    shown ??
    value.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec });
  const money = unit.startsWith("$");
  const end = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: dec, minimumFractionDigits: dec });
  return (
    <label className="lab-slider" style={{ "--lab-accent": accent } as CSSProperties}>
      <span className="lab-slider-top">
        <span className="lab-slider-name">{label}</span>
        <span className="lab-slider-read">
          {money && <span className="lab-slider-unit">{unit}</span>}
          <Roll value={shownText} />
          {!money && <span className="lab-slider-unit"> {unit}</span>}
        </span>
      </span>
      <input
        type="range"
        className="lab-range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label}, ${money ? `${unit}${shownText}` : `${shownText} ${unit}`}`}
      />
      {/* The ends of the scale, so the thumb's position means something without a guess. */}
      <span className="lab-range-ends" aria-hidden>
        <span>{end(min)}</span>
        <span>{end(max)}</span>
      </span>
      {hint && <span className="lab-slider-hint">{hint}</span>}
    </label>
  );
}

export function Tiles({ items }: { items: { l: string; v: string; tone?: string; note?: string }[] }) {
  return (
    <div className="lab-readouts">
      {items.map((t) => (
        <div key={t.l} className="panel-flat lab-tile" style={{ "--lab-tone": t.tone } as CSSProperties}>
          <div className="lab-tile-label">{t.l}</div>
          <div className="lab-tile-value">
            <Roll value={t.v} />
          </div>
          {t.note && <div className="lab-tile-note">{t.note}</div>}
        </div>
      ))}
    </div>
  );
}
