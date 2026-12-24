let able: boolean | null = null;

/**
 * True when the browser can give us a WebGL context at all.
 *
 * Checked before constructing a THREE.WebGLRenderer so a device with WebGL disabled
 * takes the still/2D fallback quietly instead of logging a renderer error first.
 *
 * Asked once and remembered, and the test context is handed straight back: a phone only
 * allows a few at a time, and past that it kills the oldest one, game or not.
 */
export function hasWebGL(): boolean {
  if (typeof document === "undefined") return false;
  if (able !== null) return able;
  try {
    const c = document.createElement("canvas");
    const gl = (c.getContext("webgl2") ?? c.getContext("webgl")) as WebGLRenderingContext | null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    able = !!gl;
  } catch {
    able = false;
  }
  return able;
}
