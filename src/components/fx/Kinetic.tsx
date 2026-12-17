/**
 * Kinetic — the layer that makes large type arrive like it was set by hand.
 *
 * Four decisions, and they are the whole file:
 *
 * 1. **The string is never owned by the split.** The first render — the one
 *    `scripts/prerender.mjs` writes into thirty HTML files, and the one a dead script leaves
 *    standing — holds the complete text in one block unit. Splitting happens only inside an
 *    effect, only after the real line boxes have been measured, and only after the split has
 *    been *checked* against that measurement. A split that misses is thrown away and the line
 *    arrives unsplit. Content is never a consequence of animation.
 * 2. **Percentages of its own box.** Units translate by `translate3d(0, N%, 0)` and the rule by
 *    `scaleX()`, so the pre-state needs no pixel knowledge and survives a font swap, a resize,
 *    and a heading that rewraps at 390px. Transform and opacity only; the container never moves.
 * 3. **One damped timeline per instance, never a queue.** Units are offsets on a single
 *    `onFrame` clock (`src/lib/motion.ts`) chased with `damp`, so a re-trigger retargets the
 *    loop that is already running instead of stacking a second animation on top of the first,
 *    and the result is frame-rate independent on a throttled phone.
 * 4. **Restraint over vocabulary.** Two modes ship: `"mask"` (per line through a clipped edge)
 *    and `"word"`. Per-character staggered waves were declined, and so was a literal scribe —
 *    `kinetic.css` says why. Six words bouncing in one at a time is the most reliable tell of a
 *    generated site; this is one plane moving, not six.
 *
 * Nothing here touches the DOM at module scope or during the first render.
 */
import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ElementType, HTMLAttributes, ReactNode } from "react";
import { damp, mayMove, onFrame } from "../../lib/motion";
import { getPrefs, subscribe } from "../../lib/prefs";

import "../../styles/kinetic.css";

/* ------------------------------------------------------------------ *
 * Defaults, and what each number is for.
 * ------------------------------------------------------------------ */

/**
 * Fraction of its own box a masked line travels. 100% would put it exactly clear of its box,
 * but the mask breathes past the box by `--k-clip` so that ascenders are never sliced, so the
 * travel has to clear that too. Derived in kinetic.css, not eyeballed.
 */
const TRAVEL = 122;

/** A fade has no clipped edge to hide behind, so it travels a third of a line and no further. */
const SOFT_TRAVEL = 58;

/**
 * `damp` is exponential and never literally arrives. Past this fraction of the travel the
 * remainder is a fraction of a pixel, and the honest move is to snap — the long tail is what
 * makes damped motion read as lazy rather than as machined.
 */
const SETTLE = 0.99;

/** Damping half-life in ms: about 400ms to the snap point, i.e. the site's own `--amp-slow`. */
const HALF_LIFE = 62;

/**
 * The ceiling on a whole cascade. Stagger is intent; total duration is physics. Nineteen words
 * at 40ms apart is a two-second queue of objects, which is a slideshow, not a headline.
 */
const MAX_SPAN = 300;

/** A measured split is discarded when the committed geometry misses by more than this. */
const TOLERANCE = 1.5;

/** Past this many units, timing stops reading as choreography anyway. */
const MAX_UNITS = 40;

/**
 * How long past the end of its own cascade an arrival is allowed to take before the text is
 * simply shown.
 *
 * The clock this runs on is shared (`onFrame` in `src/lib/motion.ts`) and it stops on its own:
 * the tab goes hidden, the policy says still, or another subscriber throws. A stylesheet belt
 * covers the second (`kinetic.css` section 5 forces `opacity: 1` under reduced motion and the
 * motion switch), the kernel now contains the third, and a hidden tab normally resumes on
 * `visibilitychange` — but only while `MotionRoot` is attached to pump it. None of those covers
 * the general case, and the pre-state this component writes is only removable by a frame. A
 * bound makes the promise in the header true on its own terms rather than contingent on the loop
 * surviving: the string arrives, worst case late, never absent.
 */
const FALLBACK_MS = 1200;

/* ------------------------------------------------------------------ *
 * Public shapes.
 * ------------------------------------------------------------------ */

export type KineticMode = "mask" | "word";

export interface KineticTextProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** The element to render. A real heading stays a real heading. */
  as?:
    | "h1"
    | "h2"
    | "h3"
    | "h4"
    | "h5"
    | "h6"
    | "p"
    | "li"
    | "dd"
    | "dt"
    | "figcaption"
    | "legend"
    | "span"
    | "div";
  /**
   * The text. It is the only source of glyphs here: without `text` the component renders
   * `children` verbatim and animates nothing, because animation is not a licence to invent
   * copy or to withhold it.
   */
  text?: string;
  /** `"mask"` = per line through a clipped edge; `"word"` = whole words. Defaults to `"mask"`. */
  mode?: KineticMode;
  /** Authored line breaks. Given, measurement is skipped: they ship in the static HTML too. */
  lines?: readonly string[];
  /** ms before the first unit moves. */
  delay?: number;
  /** ms between unit starts, compressed if the unit count would blow `MAX_SPAN`. */
  stagger?: number;
  /** Travel as a percentage of each unit's own box. */
  distance?: number;
  /** Damping half-life in ms. */
  halfLife?: number;
  /** Draw the hairline on the same clock. Decoration: `aria-hidden`, absolutely positioned. */
  rule?: boolean;
  /** Change it to restart the arrival. The running timeline is retargeted, never queued. */
  trigger?: unknown;
  /** Passed through as `--k-clip`, the mask's breathing room, in any CSS length. */
  clip?: string;
  children?: ReactNode;
}

interface Box {
  top: number;
}

interface Plan {
  units: string[];
  /** Tops of the measured line boxes, for the post-commit check. */
  tops: Box[];
  /** Height of the host before the spans existed — the thing that must not change. */
  height: number;
  word: boolean;
}

const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/**
 * Whether an entrance is allowed *right now*.
 *
 * `mayMove()` is the policy and is never restated. This adds the one thing it does not cover:
 * the settings panel promises that `calm` "drops the entrances" while keeping feedback, so an
 * entrance honours `calm` and a number roll does not.
 */
function mayEnter(): boolean {
  if (typeof document === "undefined") return false;
  return mayMove() && getPrefs().motion === "full";
}

/**
 * Is a clipped mask usable here?
 *
 * `overflow: clip` is the mask; the headroom that stops a condensed face at `line-height: 1.04`
 * from having its caps sliced at rest is drawn two ways in `kinetic.css` — `clip-margin` where the
 * engine has it, and padding with an equal negative margin where it does not. The second route is
 * what makes the mask reachable in Firefox, and in the Chromium builds that reject `clip-margin`
 * outright, without the mask ever cutting ink. Where even `overflow: clip` is missing there is no
 * mask, and units fade as they rise.
 */
function canMask(): boolean {
  if (typeof CSS === "undefined" || typeof CSS.supports !== "function") return false;
  try {
    return CSS.supports("overflow", "clip");
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ *
 * Measurement — all of it inside effects, on the layout the browser already made.
 * ------------------------------------------------------------------ */

/**
 * Where the string actually breaks, read off the real line boxes.
 *
 * Per *character*, not per word, on purpose: the site offers `zh-CN` (`src/lib/prefs.ts`),
 * where a word pass finds one "word" and a character pass finds the truth. A cut taken at a
 * measured break is legal by construction, because the browser itself chose that position.
 */
function planLines(host: HTMLElement, text: string): Plan | null {
  const node = host.firstChild;
  if (!node || node.nodeType !== Node.TEXT_NODE || node.textContent !== text) return null;
  const doc = node.ownerDocument;
  if (!doc || typeof doc.createRange !== "function") return null;

  const style = getComputedStyle(host);
  const size = parseFloat(style.fontSize);
  if (!size) return null;
  const lead = parseFloat(style.lineHeight);
  /* "Is this character on another line" is judged against the leading — the only number that
     separates two line boxes without depending on the glyph. */
  const edge = (Number.isFinite(lead) && lead > 0 ? lead : size * 1.2) * 0.4;

  const range = doc.createRange();
  const units: string[] = [];
  const tops: Box[] = [];
  let line: number | null = null;
  let cut = 0;
  for (let i = 0; i < text.length; i++) {
    range.setStart(node, i);
    range.setEnd(node, i + 1);
    const r = range.getBoundingClientRect();
    if (!r.height && !r.width) continue;
    if (line === null || Math.abs(r.top - line) > edge) {
      if (line !== null) units.push(text.slice(cut, i));
      cut = i;
      line = r.top;
      tops.push({ top: r.top });
    }
  }
  if (line !== null) units.push(text.slice(cut));
  range.detach?.();

  /* The slices must rebuild the string exactly, or the split is dropping characters. */
  if (units.length < 2 || units.length > MAX_UNITS) return null;
  if (units.join("").length !== text.length) return null;
  return { units, tops, height: host.getBoundingClientRect().height, word: false };
}

/**
 * Word units, and the one honest question about them: may this text be cut into inline-blocks
 * at all?
 *
 * An inline-block preserves the wrapping it was given only if the browser's break opportunities
 * really are the spaces. `overflow-wrap: anywhere`, `break-all`, `keep-all` and `hyphens: auto`
 * all add break points *inside* a word, which an inline-block then refuses to use — so those
 * parents fall back to the line mask, which needs no break points at all.
 */
function planWords(host: HTMLElement, text: string): Plan | null {
  const style = getComputedStyle(host);
  const wrap = style.overflowWrap;
  const breaks = style.wordBreak;
  if (wrap === "anywhere" || wrap === "break-spaces") return null;
  if (breaks === "break-all" || breaks === "keep-all") return null;
  if (style.hyphens === "auto") return null;
  if (style.whiteSpace === "pre" || style.whiteSpace === "pre-wrap") return null;

  const units = text.split(" ").filter((w) => w.length > 0);
  if (units.length < 2 || units.length > MAX_UNITS) return null;
  return { units, tops: [], height: host.getBoundingClientRect().height, word: true };
}

/**
 * Did the split cost anything?
 *
 * Two checks. The host's height must be what it was before the spans existed — that is layout
 * shift, measured rather than hoped for. And for lines, the spacing *between* the committed
 * unit boxes must match the spacing between the measured character boxes; tops are compared
 * relative to the first line because a character rect sits inside its line box by exactly the
 * half-leading, a constant that would otherwise read as a miss on every line.
 *
 * A miss is not an error to throw: the text is whole either way. The split is dropped and the
 * line arrives as one unit.
 */
function verify(host: HTMLElement, plan: Plan): boolean {
  if (Math.abs(host.getBoundingClientRect().height - plan.height) > TOLERANCE) return false;
  if (plan.word) return true;
  const boxes = host.querySelectorAll<HTMLElement>("[data-k-unit]");
  if (boxes.length !== plan.tops.length) return false;
  const first = boxes[0]?.getBoundingClientRect().top;
  const want = plan.tops[0]?.top;
  if (first === undefined || want === undefined) return false;
  for (let i = 1; i < boxes.length; i++) {
    const got = boxes[i].getBoundingClientRect().top - first;
    const was = plan.tops[i].top - want;
    if (Math.abs(got - was) > TOLERANCE) return false;
  }
  return true;
}

/* ------------------------------------------------------------------ *
 * The text component.
 * ------------------------------------------------------------------ */

export function Kinetic(props: KineticTextProps) {
  const {
    as = "span",
    text,
    mode = "mask",
    lines,
    delay = 0,
    stagger = mode === "word" ? 24 : 74,
    /* A word that travels a whole line reads as a jump; a masked line has to travel past its own
       box to clear the mask. Different objects, different distances. */
    distance = mode === "word" ? 55 : TRAVEL,
    halfLife = HALF_LIFE,
    rule = false,
    trigger,
    clip,
    className,
    style,
    children,
    ...rest
  } = props;

  const host = useRef<HTMLElement | null>(null);
  const authored = Boolean(lines && lines.length);
  /* Authored breaks are correct at first paint — they ship in the prerendered HTML — so they
     may be in the initial state. Measured breaks may not: `null` means the server's single
     text node is still standing, which is the layout everything is measured against. */
  const [plan, setPlan] = useState<Plan | null>(() =>
    authored ? { units: (lines as readonly string[]).filter((l) => l.length > 0), tops: [], height: 0, word: false } : null,
  );
  const [phase, setPhase] = useState<"idle" | "run" | "done">("idle");
  /* Pass two must not start before pass one has decided. A hero is already intersecting the
     moment it mounts, so arming straight away animates the unsplit block, then
     `document.fonts.ready` lands, the string re-splits into real lines, and it animates a second
     time. One arrival per headline: wait for the answer, even when the answer is "no split". */
  const [ready, setReady] = useState(authored);
  const measured = useRef(false);
  const rejected = useRef(false);

  const source = typeof text === "string" && text.length > 0 ? text : null;
  const wordMode = Boolean(plan?.word);
  const list = plan ? plan.units : source ? [source] : [];
  const Comp = as as ElementType;

  /* Pass one: wait for the real face, then work out where the text may be cut. */
  useEffect(() => {
    const el = host.current;
    if (!el || !source || rejected.current) return;
    if (authored || phase !== "idle") return;
    if (measured.current) return;

    let dead = false;
    const run = () => {
      /* Still means complete. Don't split, don't arm, don't leave anything for CSS to undo. */
      if (!mayEnter()) return;
      measured.current = true;
      const next =
        mode === "word" ? planWords(el, source) ?? planLines(el, source) : planLines(el, source);
      /* No plan means the text is one line, or one word, or the parent forbids inline-blocks:
         in every case the single unit is the right answer, not a failure. */
      if (next) setPlan(next);
      setReady(true);
    };

    const fonts = typeof document === "undefined" ? undefined : document.fonts;
    if (fonts && fonts.status !== "loaded" && typeof fonts.ready?.then === "function") {
      /* Sofia Sans Extra Condensed is `font-display: swap`. Measuring before the swap lands
         describes the fallback's break points, which are not the ones on screen. */
      fonts.ready.then(
        () => {
          if (!dead) run();
        },
        () => {},
      );
      return () => {
        dead = true;
      };
    }
    run();
    return () => {
      dead = true;
    };
  }, [authored, mode, phase, source, trigger]);

  /* Pass two: the arrival. Re-runs when the plan or the trigger changes; the teardown stops the
     old clock before the new one starts, so a re-trigger restarts one timeline. */
  useEffect(() => {
    const el = host.current;
    if (!el || !source) return;
    if (!ready) return;
    const units = Array.from(el.querySelectorAll<HTMLElement>("[data-k-unit]"));
    if (!units.length) return;
    if (!mayEnter()) return;

    const masked = canMask() && !wordMode;
    const travel = masked ? distance : Math.min(distance, SOFT_TRAVEL);
    const fade = wordMode || !masked;
    const ruleEl = el.querySelector<HTMLElement>("[data-k-rule]");
    /* The clock lives outside React: 34 frames of inline style must not become 34 renders. */
    const value = units.map(() => 0);
    const gap = units.length > 1 ? Math.min(stagger, MAX_SPAN / (units.length - 1)) : stagger;
    const starts = units.map((_, i) => delay + i * gap);
    let clock = 0;
    let dead = false;
    let offFrame: (() => void) | null = null;
    let offPrefs: (() => void) | null = null;
    let io: IntersectionObserver | null = null;
    let timer = 0;

    const paint = (i: number) => {
      const v = value[i];
      const el2 = units[i];
      if (v >= 1) {
        /* Resting style is the finished state, so the finished state is no inline style at all. */
        el2.style.removeProperty("transform");
        el2.style.removeProperty("opacity");
        return;
      }
      el2.style.transform = `translate3d(0,${((1 - v) * travel).toFixed(2)}%,0)`;
      if (fade) el2.style.opacity = Math.min(1, v * 1.7).toFixed(3);
    };

    const finish = () => {
      offFrame?.();
      offFrame = null;
      if (timer) window.clearTimeout(timer);
      timer = 0;
      for (let i = 0; i < units.length; i++) {
        value[i] = 1;
        paint(i);
      }
      if (ruleEl) ruleEl.style.removeProperty("transform");
      setPhase("done");
    };

    const step = (_elapsed: number, dt: number) => {
      clock += dt;
      let settled = true;
      for (let i = 0; i < units.length; i++) {
        const go = clock >= starts[i];
        const target = go ? 1 : 0;
        if (value[i] !== target) {
          value[i] = damp(value[i], target, halfLife, dt);
          if (value[i] >= SETTLE) value[i] = 1;
          else if (value[i] <= 1 - SETTLE && !go) value[i] = 0;
        }
        paint(i);
        if (value[i] !== target) settled = false;
      }
      if (ruleEl) {
        /* The rule is the first line's leading edge: a scribe mark, not a second performance. */
        if (value[0] >= 1) ruleEl.style.removeProperty("transform");
        else ruleEl.style.transform = `scaleX(${value[0].toFixed(3)})`;
      }
      if (settled) finish();
    };

    const begin = () => {
      if (dead || offFrame) return;
      if (!mayEnter()) return;
      if (!authored && plan && !verify(el, plan)) {
        /* The brief's actual requirement: split only where measurement confirms it was free. */
        rejected.current = true;
        setPlan(null);
        return;
      }
      /* Pre-state written synchronously, before the frame loop exists, so there is no frame of
         finished text between arming and starting. */
      for (let i = 0; i < units.length; i++) paint(i);
      setPhase("run");
      offFrame = onFrame(step);
      /* Timed from the cascade's own span, so the bound never arrives before the last unit would. */
      timer = window.setTimeout(finish, starts[starts.length - 1] + FALLBACK_MS);
      /* Mid-flight the reader can still change their mind: the kernel loop stops when the
         policy says still, which would freeze a half-risen headline. Settle it instead. */
      offPrefs = subscribe(() => {
        if (!mayEnter()) finish();
      });
    };

    if (typeof IntersectionObserver === "function") {
      io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io?.disconnect();
            io = null;
            begin();
          }
        },
        { threshold: 0.18, rootMargin: "0px 0px -10% 0px" },
      );
      io.observe(el);
    } else {
      begin();
    }

    return () => {
      dead = true;
      io?.disconnect();
      offFrame?.();
      offPrefs?.();
      if (timer) window.clearTimeout(timer);
      offFrame = null;
      offPrefs = null;
      timer = 0;
      for (const unit of units) {
        unit.style.removeProperty("transform");
        unit.style.removeProperty("opacity");
      }
    };
    /* `wordMode`, `masked` and `rejected` are derived from `plan`, so `plan` is enough. */
  }, [authored, delay, distance, halfLife, plan, ready, source, stagger, trigger, wordMode]);

  const body: ReactNode = authored
    ? list.map((line, i) => (
        <span className="k-line" key={i}>
          <span className="k-unit" data-k-unit="">
            {line}
          </span>
        </span>
      ))
    : plan
      ? plan.word
        ? /* The separator between two word boxes is its own text node, outside both of them —
             exactly how hand-authored HTML reads. Inside a box a trailing space would be
             counted in its shrink-to-fit width and survive at the end of a wrapped line, which
             is a wrap point moved. Outside, it collapses, breaks, and flushes as CSS says. */
          plan.units.flatMap((word, i) => [
            <span className="k-unit k-word" data-k-unit="" key={i}>
              {word}
            </span>,
            i < plan.units.length - 1 ? " " : null,
          ])
        : plan.units.map((line, i) => (
            <span className="k-line" key={i}>
              <span className="k-unit" data-k-unit="">
                {line}
              </span>
            </span>
          ))
      : source
        ? /* The server's shape, and the safe fallback: the whole string in one unit. */
          <span className="k-line">
            <span className="k-unit" data-k-unit="">
              {source}
            </span>
          </span>
        : children;

  const vars = clip
    ? ({ ...(style ?? {}), "--k-clip": clip } as CSSProperties)
    : style;

  return (
    <Comp
      ref={host}
      {...rest}
      style={vars}
      className={cx("kx", wordMode ? "kx-words" : "kx-mask", rule && "kx-rule", `is-${phase}`, className)}
    >
      {rule && source ? <span className="kx-rule-line" data-k-rule="" aria-hidden="true" /> : null}
      {body}
    </Comp>
  );
}

/** Lets a lane ask the same question the component asks, without restating the policy. */
export function kineticAvailable(): boolean {
  return mayEnter();
}
