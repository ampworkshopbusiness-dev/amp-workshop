/**
 * Small helpers shared by the lab 3D scenes (EMoto3D, Motor3D, BatteryPack3D).
 * Nothing here imports `three` at module scope: `three` stays in a lazy chunk.
 */

export type LabQuality = "high" | "low";

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** True when the browser can give us a WebGL context at all. */
export function webglSupported(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const c = document.createElement("canvas");
    const gl =
      c.getContext("webgl2") ||
      c.getContext("webgl") ||
      (c.getContext("experimental-webgl") as WebGLRenderingContext | null);
    return !!gl;
  } catch {
    return false;
  }
}

/**
 * A single static frame is the right answer under reduced motion and under the
 * reader's own Calm / Off motion setting. Shared with BatteryPack3D's rule.
 */
export function prefersStill(): boolean {
  if (typeof window === "undefined") return true;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

/**
 * Resolve a theme token to a real colour string (the accent presets live on the root
 * element, so a canvas reader has to ask the browser what the token currently means).
 */
export function resolveToken(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  try {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;left:-9999px;top:-9999px;color:var(${name})`;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value && value !== "rgba(0, 0, 0, 0)" ? value : fallback;
  } catch {
    return fallback;
  }
}

export interface AccentColors {
  accent: string;
  hi: string;
  soft: string;
  lo: string;
}

/** The active accent family, read from the design-system tokens at mount. */
export function readAccentColors(): AccentColors {
  return {
    accent: resolveToken("--accent", "rgb(96, 165, 250)"),
    hi: resolveToken("--accent-hi", "rgb(147, 197, 253)"),
    soft: resolveToken("--accent-soft", "rgb(191, 219, 254)"),
    lo: resolveToken("--accent-lo", "rgb(59, 130, 246)"),
  };
}

/** Watch `data-accent` on the root element so a preset switch repaints the scene. */
export function watchAccent(onChange: (colors: AccentColors) => void): () => void {
  if (typeof MutationObserver === "undefined" || typeof document === "undefined") return () => {};
  const mo = new MutationObserver(() => onChange(readAccentColors()));
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] });
  return () => mo.disconnect();
}
