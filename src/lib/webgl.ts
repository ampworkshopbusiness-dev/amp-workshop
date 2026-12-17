/**
 * True when the browser can give us a WebGL context at all.
 *
 * Checked before constructing a THREE.WebGLRenderer so a device with WebGL disabled
 * takes the still/2D fallback quietly instead of logging a renderer error first.
 */
export function hasWebGL(): boolean {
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
