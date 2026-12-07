import type { Symptom } from "../../data/types";

/**
 * Small category stickers: one glyph per symptom family, drawn as inline strokes so
 * they inherit the category's accent color and the theme with zero extra requests.
 *
 * Deliberately not a real icon font or a sprite download: eight paths, one file, and
 * the page's text still carries the meaning if any of them fails to render.
 */
const ICONS: Record<string, string> = {
  /* A battery: shell, terminal, and two charge bars. */
  battery: "M3 8V6h3V4h4v2h3v2M3 8v6h12V8M7 10v2M10 10v2",
  /* A hub motor: rim, hub, and spokes. */
  motor: "M9 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM9 5.5v2M9 10.5v2M5.5 9h2M10.5 9h2",
  /* A bolt: the site's own brand stroke. */
  electrical: "M10 2 4.5 9.5h3.2L6.8 16l6.7-8h-3.6L10 2z",
  /* A controller: chip body and pins. */
  controller: "M4.5 5.5h9v7h-9zM6.5 3.5v2M9 3.5v2M11.5 3.5v2M6.5 12.5v2M9 12.5v2M11.5 12.5v2M2.5 7.5h2M2.5 10.5h2M13.5 7.5h2M13.5 10.5h2",
  /* A display: bezel, screen line. */
  display: "M3 4.5h12v8H3zM5.5 7.5l1.6 2 1.7-2.6 1.6 2 1.6-1.4",
  /* A spring: coil zigzag. */
  suspension: "M6 2.5h6M7.5 5h3M6 7.5h6M7.5 10h3M6 12.5h6M9 2.5V4M9 5.5V7M9 8.5V10M9 11.5V13",
  /* A brake disc: rotor, ring, slots. */
  brakes: "M9 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM9 7a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM4.8 6.2l1.5 1.5M13.2 6.2l-1.5 1.5M4.8 11.8l1.5-1.5M13.2 11.8l-1.5-1.5",
  /* A chain link: two loops in a run. */
  drivetrain: "M2.5 9a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM9.5 9a3 3 0 1 0 6 0 3 3 0 0 0-6 0zM5.5 9h2M10.5 9h2",
};

const FALLBACK = "M9 2.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z";

export function CategoryIcon({ id, size = 18 }: { id: Symptom["categoryId"]; size?: number }) {
  const d = ICONS[id] ?? FALLBACK;
  const filled = id === "electrical";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill={filled ? "currentColor" : "none"}
      stroke={filled ? "none" : "currentColor"}
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      style={{ flex: "none", display: "inline-block", verticalAlign: "-3px" }}
    >
      <path d={d} />
    </svg>
  );
}
