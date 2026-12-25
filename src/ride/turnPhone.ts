/**
 * Phones ride better on their side: there is room for the road and the buttons. Android can be turned
 * by the game itself, but only in full screen and only after a tap. An iPhone can't, so its rider is asked.
 */
type Turnable = ScreenOrientation & { lock?: (to: "landscape") => Promise<void> };
const upright = "(pointer: coarse) and (orientation: portrait) and (max-width: 600px)";

export const isUpright = (): boolean => window.matchMedia(upright).matches;

/** Calls back whenever the phone is turned. Returns the way to stop listening. */
export function onTurn(tell: (upright: boolean) => void): () => void {
  const q = window.matchMedia(upright);
  const f = () => tell(q.matches);
  q.addEventListener("change", f);
  return () => q.removeEventListener("change", f);
}

/** True when this phone lets the game turn it. */
export const canTurn = (): boolean => typeof (screen.orientation as Turnable | undefined)?.lock === "function" && !!document.fullscreenEnabled;

let ours = false;
/** Turns the phone on its side. Call it from a tap. Quietly does nothing where that isn't allowed. */
export async function turnPhone(): Promise<boolean> {
  if (!canTurn()) return false;
  try {
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen({ navigationUI: "hide" });
      ours = true;
    }
    await (screen.orientation as Turnable).lock!("landscape");
    return true;
  } catch {
    turnBack();
    return false;
  }
}
/** Leaves the phone the way it was found. */
export function turnBack(): void {
  if (!ours) return;
  ours = false;
  try {
    screen.orientation.unlock();
  } catch {
    /* It was never locked. */
  }
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
}
