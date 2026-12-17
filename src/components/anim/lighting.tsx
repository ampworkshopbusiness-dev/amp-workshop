/**
 * Shared SVG filters and gradients for scene lighting.
 *
 * Every scene draws on the same dark panel, so the same glow and depth treatments
 * apply everywhere. Centralising them here means one edit changes every scene's
 * lighting, and the filters are defined once per SVG rather than repeated.
 */

import type { JSX } from "react";

/**
 * A soft glow filter, for heat and nothing else.
 *
 * It used to be the general-purpose "this matters" treatment, applied to chains and
 * wheel rims and anywhere else a flat line looked unfinished. That is how a screen
 * convinces you there is depth in a picture that has none, and on a shop drawing a
 * glowing part is a lie: parts do not emit light, hot parts do. So the filter stays
 * for the two or three places where a number behind it is a temperature (the hub
 * under load, a pack discharging), and every other use has come out.
 *
 * Two rules for the next use, both learned the expensive way:
 *
 * - It must not wrap a shape that animates. A filter region is re-evaluated whole
 *   when its contents change, so `filter` over a marching dash or a spinning group
 *   is a Gaussian blur per frame on the main thread. Heat glows sit on static
 *   geometry; motion is drawn some other way.
 * - `color-interpolation-filters` is pinned to `sRGB`. The SVG default is `linearRGB`,
 *   which un-premultiples the colour before the blur and puts it back after: on the
 *   dark bench that washes a `--volt` halo towards grey-green, and it is two extra
 *   colour-space conversions per pixel on the cheapest thing in the drawing.
 */
export function GlowFilter({ id = "glow", stdDeviation = 3 }: { id?: string; stdDeviation?: number }): JSX.Element {
  return (
    <filter
      id={id}
      x="-50%"
      y="-50%"
      width="200%"
      height="200%"
      colorInterpolationFilters="sRGB"
    >
      <feGaussianBlur in="SourceGraphic" stdDeviation={stdDeviation} result="blur" />
      <feMerge>
        <feMergeNode in="blur" />
        <feMergeNode in="SourceGraphic" />
      </feMerge>
    </filter>
  );
}

/**
 * A radial gradient for depth: wheels, packs, and other round objects read as
 * three-dimensional when the center is lighter than the edge. The gradient is
 * authored in objectBoundingBox coordinates so it scales with the element.
 */
export function RadialDepth({
  id,
  from = "var(--art-2)",
  to = "var(--well-deep)",
}: {
  id: string;
  from?: string;
  to?: string;
}): JSX.Element {
  return (
    <radialGradient id={id} cx="50%" cy="50%" r="50%">
      <stop offset="0%" stopColor={from} stopOpacity="0.9" />
      <stop offset="100%" stopColor={to} stopOpacity="1" />
    </radialGradient>
  );
}

/**
 * A linear gradient for directional lighting: used on the ground shadow and
 * other elements that need a fade rather than a radial falloff.
 */
export function LinearFade({
  id,
  from = "rgb(0 0 0 / 0.5)",
  to = "rgb(0 0 0 / 0)",
  x1 = "0%",
  y1 = "0%",
  x2 = "0%",
  y2 = "100%",
}: {
  id: string;
  from?: string;
  to?: string;
  x1?: string;
  y1?: string;
  x2?: string;
  y2?: string;
}): JSX.Element {
  return (
    <linearGradient id={id} x1={x1} y1={y1} x2={x2} y2={y2}>
      <stop offset="0%" stopColor={from} />
      <stop offset="100%" stopColor={to} />
    </linearGradient>
  );
}

/**
 * 45-degree section hatching - the thing a printed manual draws when it means
 * "this is where the metal is cut" or "this much is not available to you".
 *
 * It replaces the reflex of shading a region with a soft glow, which is how a
 * screen looks and not how a shop drawing does. A hatched band also survives
 * being read as a small thumbnail, where a translucent glow turns into a smudge,
 * and it prints in one colour, which the glow does not.
 *
 * Give every scene using it its own `id`: two patterns with the same name in one
 * document means the second one silently never renders.
 */
export function Hatch({
  id,
  color = "var(--muted-2)",
  gap = 5,
  width = 1,
}: {
  id: string;
  color?: string;
  gap?: number;
  width?: number;
}): JSX.Element {
  return (
    <pattern id={id} patternUnits="userSpaceOnUse" width={gap} height={gap} patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2={gap} stroke={color} strokeWidth={width} strokeOpacity="0.75" />
    </pattern>
  );
}
