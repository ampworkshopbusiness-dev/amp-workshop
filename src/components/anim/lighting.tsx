/**
 * Shared SVG filters and gradients for scene lighting.
 *
 * Every scene draws on the same dark panel, so the same glow and depth treatments
 * apply everywhere. Centralising them here means one edit changes every scene's
 * lighting, and the filters are defined once per SVG rather than repeated.
 */

import type { JSX } from "react";

/**
 * A soft glow filter for active elements: hubs, chains, warning indicators.
 * The blur radius is tuned so the glow reads as light, not as a fuzzy edge.
 */
export function GlowFilter({ id = "glow", stdDeviation = 3 }: { id?: string; stdDeviation?: number }): JSX.Element {
  return (
    <filter id={id} x="-50%" y="-50%" width="200%" height="200%">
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
