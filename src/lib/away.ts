/**
 * Whether nobody is looking: another tab, a minimized window, a locked phone, or another program
 * in front. Sound stops for all of them. The draw loop can't be the one to notice, because
 * browsers stop calling it as soon as the tab is hidden.
 */
export const isAway = (): boolean => typeof document !== "undefined" && (document.hidden || !document.hasFocus());

/** Calls back when the reader leaves or comes back. Returns the way to stop listening. */
export function onAway(fn: () => void): () => void {
  if (typeof document === "undefined") return () => {};
  /* One beat later, so a click into a frame on the same page doesn't count as leaving. */
  const soon = () => void window.setTimeout(fn, 0);
  document.addEventListener("visibilitychange", fn);
  window.addEventListener("blur", soon);
  window.addEventListener("focus", fn);
  window.addEventListener("pagehide", fn);
  window.addEventListener("pageshow", fn);
  return () => {
    document.removeEventListener("visibilitychange", fn);
    window.removeEventListener("blur", soon);
    window.removeEventListener("focus", fn);
    window.removeEventListener("pagehide", fn);
    window.removeEventListener("pageshow", fn);
  };
}
