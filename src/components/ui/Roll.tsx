import { useEffect, useRef, type CSSProperties } from "react";
import { getPrefs } from "../../lib/prefs";

/**
 * Reads the one duration/easing story, from the sheet that defines it.
 *
 * `Roll` drives its tick through the Web Animations API rather than a class, so it
 * has to ask what `--amp-fast` is instead of letting the stylesheet decide. The
 * answer is read once, on the client, and cached: a dragged slider fires this on
 * every input event and a `getComputedStyle` per tick is a style recalculation on
 * the exact frames that matter. The literal is the same fallback `motion.css`
 * carries, so a page with no tokens still ticks at the same rate.
 */
let tickTiming: number | null = null;
function tickMs(): number {
  if (tickTiming !== null) return tickTiming;
  let ms = 130;
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--amp-fast");
    const parsed = Number.parseFloat(raw);
    if (Number.isFinite(parsed)) ms = parsed;
  } catch {
    /* no computed style here - the fallback is the same value the sheet falls back to */
  }
  tickTiming = ms;
  return ms;
}

/** Whether to move at all. Both answers are runtime-only, so neither is read during render. */
function still(): boolean {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  return getPrefs().motion === "off";
}

/**
 * Rolls a readout up when its value changes.
 *
 * It animates the *string* rather than a number on purpose. Half the figures on this
 * site are things the model does not own: "13S4P", "2.5–3.5 h", "0–318A". Counting
 * between those would mean parsing and inventing, so the number just arrives.
 *
 * One node, one animation. The old version re-keyed the span so React would mount a
 * fresh one and its CSS entrance would run - which works until a slider is dragged,
 * because a new node per input event means a new animation per input event, and each
 * one restarts the number from 35% opacity. Held handle, cancelled on the next change:
 * a tick interrupted mid-flight carries on from wherever it was and always ends fully
 * opaque, and `fill: "none"` means the resting style is the visible one rather than a
 * state an animation is responsible for. No library, no timing loop, no queue.
 */
export function Roll({
  value,
  className,
  style,
}: {
  value: string;
  className?: string;
  style?: CSSProperties;
}) {
  const node = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(value);
  const running = useRef<Animation | null>(null);

  useEffect(() => {
    if (shown.current === value) return;
    shown.current = value;

    const el = node.current;
    if (!el || typeof el.animate !== "function" || still()) return;

    try {
      running.current?.cancel();
      running.current = el.animate(
        [
          { opacity: 0.35, transform: "translateY(0.22em)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: tickMs(), easing: "linear", fill: "none" },
      );
      running.current.finished?.catch(() => undefined); /* cancelled mid-tick: expected */
    } catch {
      /* WAAPI missing or refused - the figure still updates, unadorned */
    }
  }, [value]);

  useEffect(() => () => running.current?.cancel(), []);

  return (
    <span className={className} style={{ whiteSpace: "nowrap", ...style }}>
      <span ref={node}>{value}</span>
    </span>
  );
}
