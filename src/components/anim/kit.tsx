import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Roll } from "../ui/Roll";
import { getPrefs, subscribe } from "../../lib/prefs";

const ACCENT = "var(--volt)";
const LINE = "var(--line)";
const LABEL = "var(--muted)";
const DIM = "var(--muted-3)";

/* Scene callouts stay in the one cyan family; weight rises by brightness, not hue. */
const TONE = { ok: ACCENT, warn: "var(--volt-hi)", bad: "var(--volt-soft)" } as const;

/**
 * How the scene around these controls is being shown.
 *
 * `Scene` owns both answers - it is the only thing watching whether a preview is on
 * screen - and the scenes read them through one context instead of nineteen call
 * sites forwarding props they do not otherwise need.
 */
export interface SceneMode {
  /** A thumbnail rather than the opened thing. */
  bare: boolean;
  /** And currently on the reader's screen. */
  visible: boolean;
}

export const BareScene = createContext<SceneMode>({ bare: false, visible: false });

const DEMO_MS = 7000;
const DEMO_TICK = 90;

/**
 * The drawing's stroke ramp, in viewBox user units.
 *
 * Scenes were authored with thirty distinct `strokeWidth` literals between 0.8 and 9,
 * which is not a ramp but noise: two lines that are meant to be the same weight come out
 * a pixel apart, and the difference is visible exactly where a scene is smallest - a card
 * thumbnail, a print, a 360px phone. Five steps, named by what the line *is*:
 *
 *   HAIR  annotation, ghost geometry, a leader line   (dashes, guides, hatching)
 *   RULE  an edge a part is bounded by                (casings, boards, panels)
 *   PART  metal drawn as metal                        (brackets, spokes, arms)
 *   BODY  a load-bearing tube, a bar                  (axles, fork uppers, chain runs)
 *   MASS  the thing the drawing is about              (tyres, a torso, a grip)
 *
 * Existing geometry that reads better at its own weight has been left alone rather than
 * rounded to the ramp for tidiness; these are the values to reach for from now on.
 */
export const STROKE = { hair: 1, rule: 1.5, part: 2.5, body: 4, mass: 7 } as const;

/** Whether this scene should hold still, checked at run time only. */
export function motionStill(): boolean {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) {
    return true;
  }
  return getPrefs().motion === "off";
}

/**
 * The clock a preview uses to move itself, or `null` when it should not.
 *
 * Some things cannot be animated with SMIL at all - a speed readout is a React
 * number, not a shape - so they need a phase. It is deliberately coarse (about 11
 * steps a second, enough for digits to roll without a repaint every frame) and it is
 * deliberately off unless this is a preview that is actually on screen: nine home
 * cards each holding a timer is exactly the phone drain we are trying to avoid.
 *
 * A hidden tab is the same problem in a different costume. The interval keeps firing
 * behind a phone's app switcher, and each tick re-renders a whole SVG subtree for a
 * picture nobody is looking at, so the clock stops and resumes on the phase it left off
 * at rather than restarting the seven-second run. The reading aids stop it the same way,
 * live: a reader who turns motion off mid-scroll should not have to navigate away to
 * make these scenes believe them.
 */
export function useDemo(): number | null {
  const { bare, visible } = useContext(BareScene);
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (!bare || !visible) return;
    if (motionStill()) return;

    /* Elapsed fraction, 0-1, kept outside state so a resume can pick up where it stopped. */
    let frac = 0;
    let t0 = performance.now();
    let id = 0;

    const stop = () => {
      if (id) window.clearInterval(id);
      id = 0;
    };
    const start = () => {
      if (id || motionStill() || (typeof document !== "undefined" && document.hidden)) return;
      /* Resuming offsets the epoch by the phase already shown, so the run does not rewind. */
      t0 = performance.now() - frac * DEMO_MS;
      id = window.setInterval(() => {
        frac = ((performance.now() - t0) % DEMO_MS) / DEMO_MS;
        setPhase(frac);
      }, DEMO_TICK);
    };

    /*
     * One verdict, three inputs: on screen, tab visible, motion allowed. Both the tab
     * switch and the reading-aid switch route through here, because a clock that only
     * checks the preference when the card mounts keeps rendering a picture nobody asked
     * for until the reader scrolls away - and this is the one place in these scenes where
     * a number, and with it an SVG subtree, re-renders on a timer.
     */
    const pump = () => (motionStill() || document.hidden ? stop() : start());

    start();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", pump);
      const offPrefs = subscribe(pump);
      return () => {
        stop();
        document.removeEventListener("visibilitychange", pump);
        offPrefs();
      };
    }
    return stop;
  }, [bare, visible]);

  return bare && visible ? phase : null;
}

/**
 * Restarts a drawing's own one-shots, on demand.
 *
 * Every scene here demonstrates an event and then sits in its finished state, which is
 * the right thing to look at and the wrong thing for a clock: an animation declared
 * `begin="0s"` only plays if the page is younger than the animation is, so a diagram
 * opened four minutes into an article would render already over. Those animations
 * therefore declare `begin="indefinite"` and are fired from here - the markup holds the
 * completed drawing until the scene is genuinely being looked at, and a reader moving a
 * knob can run the event again, which is the entire point of a demonstration.
 *
 * Deliberately not `setCurrentTime(0)`: inline SVG in an HTML document may share the
 * page's timeline, so rewinding one drawing would redraw every other drawing on it.
 * `beginElement` moves one animation and nothing else.
 */
export function useReplay() {
  const host = useRef<SVGSVGElement | null>(null);
  const { bare, visible } = useContext(BareScene);

  const replay = useCallback(() => {
    const root = host.current;
    if (!root) return;
    for (const el of Array.from(
      root.querySelectorAll<SVGAnimationElement>("animate, animateTransform, animateMotion"),
    )) {
      try {
        el.beginElement();
      } catch {
        /* no SMIL here - the finished markup is already the scene */
      }
    }
  }, []);

  useEffect(() => {
    if (bare && !visible) return;
    replay();
  }, [bare, visible, replay]);

  return { host, replay };
}

/** Piecewise linear over a demo phase, for a scripted sequence rather than a sine. */
export function ramp(p: number, stops: [number, number][]): number {
  if (p <= stops[0][0]) return stops[0][1];
  for (let i = 1; i < stops.length; i++) {
    const [x0, y0] = stops[i - 1];
    const [x1, y1] = stops[i];
    if (p <= x1) return y0 + (y1 - y0) * ((p - x0) / (x1 - x0));
  }
  return stops[stops.length - 1][1];
}

export interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  digits?: number;
  accent?: string;
  /** Overrides the numeric readout when the value needs words (e.g. "none"). */
  format?: (value: number) => string;
  onChange: (value: number) => void;
}

export function Knob({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "",
  digits = 0,
  accent = ACCENT,
  format,
  onChange,
}: KnobProps) {
  const shown = format ? format(value) : value.toFixed(digits);
  return (
    <label style={{ display: "grid", gap: 2 }}>
      <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
        <span style={{ fontSize: "var(--fs-meta)", fontWeight: 600, color: LABEL }}>{label}</span>
        <span style={{ fontFamily: "var(--font-mono)", fontSize: "calc(13px * var(--text-scale))", color: accent }}>
          <Roll value={shown} />
          {unit && <span style={{ color: DIM, fontSize: "var(--fs-label)" }}> {unit}</span>}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={`${label}: ${shown}${unit ? ` ${unit}` : ""}`}
        style={{ width: "100%", accentColor: accent, cursor: "pointer", margin: 0, height: 44 }}
      />
    </label>
  );
}

export interface PickItem {
  id: string;
  label: string;
}

/** Segmented choice - the right control for "which part is broken", not a slider. */
export function Picks({
  label,
  items,
  value,
  onPick,
  accent = ACCENT,
}: {
  label: string;
  items: readonly PickItem[];
  value: string;
  onPick: (id: string) => void;
  accent?: string;
}) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <span style={{ fontSize: "var(--fs-meta)", fontWeight: 600, color: LABEL }}>{label}</span>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
        {items.map((item) => {
          const on = item.id === value;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={on}
              onClick={() => onPick(item.id)}
              className="amp-press"
              style={{
                fontFamily: "var(--font-mono)",
                fontSize: "calc(13px * var(--text-scale))",
                lineHeight: 1.25,
                padding: "6px 9px",
                borderRadius: "var(--radius)",
                cursor: "pointer",
                background: on ? "var(--raise)" : "transparent",
                color: on ? accent : LABEL,
                /* Unselected chips are still a control: `--line-strong` is the sheet's
                   rule for anything a reader can act on, and `--art-1` on `--well` is
                   about 1.3:1 - a chip you cannot see the edge of. */
                border: `1px solid ${on ? accent : "var(--line-strong)"}`,
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface ReadoutItem {
  label: string;
  value: string;
  tone?: keyof typeof TONE;
}

/** Live numbers the drawing can't show: what the current settings actually add up to. */
export function Readout({ items }: { items: readonly ReadoutItem[] }) {
  return (
    <div style={{ display: "flex", gap: 16, flexWrap: "wrap", gridColumn: "1 / -1" }}>
      {items.map((item) => (
        <span key={item.label} style={{ display: "grid", gap: 1 }}>
          <span style={{ fontSize: "var(--fs-label)", letterSpacing: "0.06em", textTransform: "uppercase", color: DIM }}>
            {item.label}
          </span>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: "var(--fs-sm)",
              color: item.tone ? TONE[item.tone] : "var(--text-2)",
            }}
          >
            <Roll value={item.value} />
          </span>
        </span>
      ))}
    </div>
  );
}

/**
 * The control strip under a scene. `compact` starts it collapsed so a grid of
 * seven scenes stays scannable; the toggle is always there either way.
 */
export function Controls({
  compact,
  onReset,
  children,
}: {
  compact?: boolean;
  onReset?: () => void;
  children: ReactNode;
}) {
  /**
   * Set by `Scene` when a drawing is standing in for itself - a card thumbnail, a lab
   * preview. A preview you cannot adjust has nothing to put in the strip, so it is
   * absent rather than hidden: no dead sliders in the DOM, no tab stops on a picture.
   */
  const mode = useContext(BareScene);
  const [open, setOpen] = useState(!compact);
  if (mode.bare) return null;
  return (
    <div
      className="no-print"
      style={{ borderTop: `1px solid ${LINE}`, background: "var(--well)", padding: "8px 12px 11px" }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="amp-press"
          style={{
            background: "none",
            border: 0,
            padding: "2px 0",
            cursor: "pointer",
            fontFamily: "var(--font-mono)",
            fontSize: "calc(13px * var(--text-scale))",
            letterSpacing: "0.05em",
            textTransform: "uppercase",
            color: open ? LABEL : ACCENT,
          }}
        >
          {open ? "▾ hide controls" : "▸ change the values"}
        </button>
        {open && onReset && (
          <button
            type="button"
            onClick={onReset}
            className="amp-press"
            style={{
              background: "none",
              border: `1px solid ${LINE}`,
              borderRadius: "var(--radius)",
              padding: "2px 8px",
              cursor: "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: "var(--fs-label)",
              color: LABEL,
            }}
          >
            reset
          </button>
        )}
      </div>
      {open && (
        <div
          /*
           * The strip is mounted and unmounted rather than height-animated - a control
           * you cannot see must not hold a tab stop, and no height transition reaches it
           * either way. The entrance is therefore opacity and a 8px rise on the grid
           * itself: nothing that costs layout, and because the node is created for the
           * event it cannot queue. Mash the toggle ten times and you get ten independent
           * fades, each ending fully visible, never a strip stuck half-open.
           */
          className="amp-enter"
          style={{
            display: "grid",
            gap: "9px 16px",
            marginTop: 9,
            gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

/** Clamp helper shared by the scenes that map a value onto drawing coordinates. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * The opacity half of a travelling dot.
 *
 * A dot that runs a wire twice as often as you can read it is atmosphere; a dot that
 * runs it once and arrives is a sentence. So the default here is a single pass that
 * fades in and *stays*: the bead ends up parked at the terminal it was sent to, which
 * is the thing the reader needed to see. Pass `count: "indefinite"` only for a flow
 * that is genuinely continuous because a knob the reader is holding says so.
 *
 * The dot itself must carry its resting opacity as a base attribute, because
 * `Scene` parks a stilled drawing past the end of this animation rather than at zero,
 * and a browser that ignores SMIL has to render the arrived bead too.
 */
export function Fade({
  dur,
  begin,
  peak = 1,
  count = 1,
}: {
  dur: string;
  begin?: string;
  peak?: number;
  count?: number | "indefinite";
}) {
  const once = count !== "indefinite" && count === 1;
  return (
    <animate
      attributeName="opacity"
      values={once ? `0;${peak}` : `0;${peak};${peak};0`}
      keyTimes={once ? "0;0.3" : "0;0.22;0.78;1"}
      dur={dur}
      begin={begin}
      repeatCount={count}
      fill="freeze"
    />
  );
}

/** Characters that fit inside the 320-wide scene box at caption size. */
const CAP_MAX = 40;

/**
 * The explanatory strip under a scene, kept inside the viewBox.
 *
 * Captions are written at whatever length the explanation needs, and a 320-unit
 * box clips a single long line on both ends. So the line wraps, anchored so the
 * last line still sits where the single line used to.
 */
export function Caption({ text }: { text: string }) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (next.length > CAP_MAX && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);

  return (
    <text
      x="160"
      y={188 - (lines.length - 1) * 14}
      textAnchor="middle"
      fill="var(--muted-2)"
      fontSize="12"
      fontFamily="var(--font-mono)"
    >
      {lines.map((l, i) => (
        <tspan key={i} x="160" dy={i === 0 ? 0 : 14}>
          {l}
        </tspan>
      ))}
    </text>
  );
}
