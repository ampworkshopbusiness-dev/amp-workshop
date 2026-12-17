import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { damp, mayMove, onFrame, onScroll, type ScrollState } from "../../lib/motion";
import { subscribe } from "../../lib/prefs";
import { Kinetic } from "./Kinetic";
import "../../styles/pinned.css";

/**
 * PinnedStory — a section that holds still while a sequence advances with the scroll.
 *
 * `/service` tells the job as five sentences in an `<ol>`. That is the truth in the wrong
 * shape: a procedure read as a list of boxes is five facts, not one continuous object. This
 * component is the scroll-shaped telling — the stage pins, the steps cross-fade in place,
 * and a meter says how far through the job the reader is. It owns no content: every word
 * arrives through `steps`, and an empty sequence renders nothing at all. `/service` would
 * wire `copy.service.howTitle` to `label` and map `copy.service.howSteps` (five strings) to
 * `{ title }` steps; illustrations are the house-style bare `<Scene>` strips passed in as
 * `scene` nodes.
 *
 * Where the boundaries sit, and why:
 *
 * - **The script produces scalars; `pinned.css` produces pixels.** The frame callback writes
 *   `--fx-p` (damped 0..1 through the section) and `--fx-q` (progress inside the current
 *   step) on the container, and nothing else that a stylesheet could re-decide. Per-step
 *   state is one integer (`active`), which React renders as `is-active`/`is-past` classes.
 *   No transform or opacity is computed in JS — tuning the choreography is a CSS edit. The one
 *   exception is the section title, set by `Kinetic` on the kernel's clock, which moves nothing
 *   inside the pinned sequence.
 * - **One loop, the kernel's.** Scroll arrives through `onScroll`, frames through `onFrame`;
 *   both ride the single rAF in `lib/motion.ts`, and that loop only runs while `mayMove()`
 *   (the OS reduced-motion flag folded with the site's own motion switch), so the policy
 *   stops this lane at the source, not at the writes. A jump larger than a viewport between
 *   scroll samples is a teleport — an in-page link, the End key — and the damped value snaps
 *   to the target instead of gliding through steps nobody scrolled past.
 * - **No second observer.** `lib/reveal.ts` owns the viewport watch for whole elements. This
 *   lane deliberately takes no `data-reveal` attribute: the kernel's pre-state and the
 *   per-step `is-active` opacity would be two masters over the same nodes, and a pinned
 *   sequence *is* an arrival animation. The stack mode list is plain and static, so it can
 *   never be stranded hidden by a sweep that does not know it.
 * - **Two modes, one honest default.** The section ships as `data-ps-mode="stack"` — the
 *   pre-rendered HTML is the ordinary numbered list: step one complete at the top, the rest
 *   present and stacked, readable with no JS at all. An effect flips it to `pinned` only
 *   when every gate passes: motion may move, fine pointer, ≥ 820px, two or more steps, and
 *   the tallest single step plus meter fits the viewport with room. `pinned.css` repeats the
 *   width/pointer gate in a media query and undoes everything under `prefers-reduced-motion`
 *   and `html[data-motion="off"]`, so the attribute alone can never strand a reader.
 * - **Mobile is declined, not patched.** At 390px pinned storytelling fights the thumb
 *   twice: iOS Safari's dynamic toolbar rewrites the viewport mid-scroll and restarts the
 *   sticky travel, and a section that holds still under a flick reads as a freeze, not a
 *   beat. Coarse pointers and narrow viewports therefore get the stack — same words, same
 *   order, fully readable. Nothing prevents a default gesture anywhere: the page always
 *   scrolls normally, so the pin cannot trap a keyboard user, and reverse scrolling simply
 *   walks the sequence backwards because progress is derived from the rect every frame.
 * - **Zero layout shift.** The pinned height is `calc(stage + (count − 1) × travel)` in CSS,
 *   reserved from `--ps-count` before anything moves; steps share one grid cell, so the
 *   stage never resizes mid-sequence and no animation touches a layout property.
 */

/** One beat of the sequence. Every field is caller-owned; nothing here is invented. */
export interface PinnedStep {
  /** Short headline of the beat. Omitted or blank → not rendered. */
  title?: string;
  /** The sentence(s) under it. Omitted or blank → not rendered. */
  body?: string;
  /** Optional illustration — e.g. `<Scene animation="axle-socket" bare label={…} />`. */
  scene?: ReactNode;
}

export interface PinnedStoryProps {
  steps: readonly PinnedStep[];
  /** Section heading (e.g. `copy.service.howTitle`). Absent → no heading element. */
  label?: string;
  /** Anchor id, so a skip link or table of contents can target the story. */
  id?: string;
  className?: string;
}

/** Pin only where the gesture and the viewport carry it — mirrored in pinned.css. */
const CAN_PIN = "(min-width: 820px) and (pointer: fine)";
const REDUCED = "(prefers-reduced-motion: reduce)";
/** Half-life of the glide, ms. Short enough that a fast flick stays under the reader. */
const GLIDE = 150;
/** A step taller than this fraction of the viewport cannot be pinned without clipping. */
const FIT_RATIO = 0.72;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const pad = (v: number): string => String(v).padStart(2, "0");

/**
 * Everything a measurement can say right now. Runs from the ResizeObserver, so an iOS
 * address-bar collapse or a 200% zoom re-decides the mode instead of leaving a tall,
 * sticky dead zone behind. The travel the pin will get is structural — CSS reserves
 * `stage + (count − 1) × --ps-travel` — so the only measurement that can veto the pin
 * is whether one beat fits a screen. A degenerate section that cannot travel at all
 * (an override, a freak viewport) is undone from the frame loop, not here.
 */
function fits(el: HTMLElement, count: number): boolean {
  if (count < 2 || typeof window === "undefined") return false;
  const vh = window.innerHeight || 1;
  // In stack mode every step sits in flow; the tallest single one is what a stage must hold.
  let tallest = 0;
  for (const step of el.querySelectorAll<HTMLElement>(".ps-step")) {
    if (step.offsetHeight > tallest) tallest = step.offsetHeight;
  }
  return tallest <= vh * FIT_RATIO;
}

export function PinnedStory({ steps, label, id, className = "" }: PinnedStoryProps): ReactNode {
  // A step with no content at all is dropped before it can claim a slot; an empty sequence
  // renders nothing, and no branch below ever fills a gap with placeholder words.
  const items = steps.filter(
    (s) => s && ((s.title ?? "").trim() || (s.body ?? "").trim() || s.scene),
  );
  const count = items.length;

  const root = useRef<HTMLElement | null>(null);
  const [active, setActive] = useState(0);
  // "stack" is the pre-render state too: the server HTML is the ordinary list.
  const [mode, setMode] = useState<"stack" | "pinned">("stack");

  /* ---- Gate: does this device get the pin, right now? -------------------- */
  useEffect(() => {
    const el = root.current;
    if (!el || count < 2) return;

    const decide = (): void => {
      // No matchMedia means no way to know this is a fine-pointer desktop, so no pin.
      const wants =
        mayMove() &&
        typeof matchMedia === "function" &&
        matchMedia(CAN_PIN).matches &&
        fits(el, count);
      setMode(wants ? "pinned" : "stack");
    };

    decide();

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(decide) : null;
    ro?.observe(el);

    // A shorter window can strand the tallest-step check without moving the element's own
    // box; `svh` geometry only shifts RO at zoom breakpoints, so the resize event stays.
    window.addEventListener("resize", decide);

    const mqMotion = typeof matchMedia === "function" ? matchMedia(REDUCED) : null;
    const mqDevice = typeof matchMedia === "function" ? matchMedia(CAN_PIN) : null;
    mqMotion?.addEventListener?.("change", decide);
    mqDevice?.addEventListener?.("change", decide);

    // The reader's own motion switch, flipped mid-page, re-decides without a reload.
    const offPrefs = subscribe(decide);

    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", decide);
      mqMotion?.removeEventListener?.("change", decide);
      mqDevice?.removeEventListener?.("change", decide);
      offPrefs();
    };
  }, [count]);

  /* ---- Progress: onScroll → damped 0..1 → --fx-p/--fx-q → per-step state. - */
  useEffect(() => {
    const el = root.current;
    if (!el || mode !== "pinned") {
      // Leaving the pin leaves no residue: the stack shows everything, not everything
      // frozen at the last damped value.
      el?.style.removeProperty("--fx-p");
      el?.style.removeProperty("--fx-q");
      setActive(0);
      return;
    }

    let damped = 0;
    let current = -1;
    let lastY = 0;
    let seen = false;
    let live: ScrollState | null = null;

    const offScroll = onScroll((s) => {
      // The kernel hands over its shared state object once and then mutates it in place
      // from the same loop; keeping the reference is how the frame callback below sees
      // fresh scroll position without a second listener.
      live = s;
      lastY = s.y;
    });

    const offFrame = onFrame((_elapsed, dt) => {
      const vh = window.innerHeight || 1;
      const r = el.getBoundingClientRect();
      const travel = r.height - vh;
      // The section cannot actually travel — a height override, a freak viewport. Pinned
      // now means the later steps are unreachable, so put the whole list back in flow.
      if (travel <= 0) {
        setMode("stack");
        return;
      }
      const t = clamp01(-r.top / travel);

      // First frame after the pin engages: start where the reader already is, never at
      // zero — a deep-link into the middle of a story must not fast-forward to catch up.
      if (!seen) {
        seen = true;
        if (live) lastY = live.y;
        damped = t;
      } else {
        // A jump larger than a viewport between samples is a teleport (in-page link, End),
        // not a scroll to glide through: snap the damped value and let the bands settle.
        if (live && Math.abs(live.y - lastY) > vh) damped = t;
        else damped = damp(damped, t, GLIDE, dt);
        if (live) lastY = live.y;
      }

      // The only two writes of the whole lane, and both are scalars. pinned.css owns what
      // they mean: rail scaleX, per-step opacity/offset, scene drift.
      el.style.setProperty("--fx-p", damped.toFixed(4));

      // Equal bands: step N owns [N/C, (N+1)/C). damped == 1 is the last step, not an
      // overflow. Fast flicks land on whatever band they crossed; reverse just walks back.
      const idx = damped >= 1 ? count - 1 : Math.min(count - 1, Math.floor(damped * count));
      el.style.setProperty("--fx-q", clamp01(damped * count - idx).toFixed(4));

      if (idx !== current) {
        current = idx;
        setActive(idx); // React renders the is-active/is-past classes; no DOM writes here
      }
    });

    return () => {
      offScroll();
      offFrame();
      el.style.removeProperty("--fx-p");
      el.style.removeProperty("--fx-q");
    };
  }, [mode, count]);

  if (count === 0) return null;

  const pinned = mode === "pinned" && count >= 2;

  return (
    <section
      ref={root}
      id={id}
      className={`ps ${className}`.trim()}
      data-ps-mode={pinned ? "pinned" : "stack"}
      style={{ "--ps-count": count } as CSSProperties}
    >
      <div className="ps-stage">
        {label ? (
          /*
           * The one heading in this lane with no other arrival: the section title sits above a
           * pinned stage whose beats cross-fade, and nothing else touches it. It is set through
           * the mask on the way in, then it is simply a heading again — no `rule`, because a
           * drawn hairline would be a permanent mark on typography this lane does not own.
           *
           * Deliberately not the page `h1`s: the front page's and the guides' are the strings a
           * reader and a crawler must both get in full, and they arrive with their sections.
           */
          <Kinetic as="h2" className="ps-label t-h2" text={label} />
        ) : null}

        {/* Legibility without animation, at every width: where the reader is, in numbers.
            Under a still policy the pin is never engaged and this hides with it — the
            ordered list below carries the sequence instead. */}
        <p className="ps-meter">
          <span className="ps-count">
            <span className="ps-count-now">{pad(pinned ? active + 1 : 1)}</span>
            <span aria-hidden="true"> / </span>
            {pad(count)}
          </span>
          <span className="ps-track" aria-hidden="true">
            <span className="ps-fill" />
          </span>
          <span className="ps-dots" aria-hidden="true">
            {items.map((_, i) => (
              <span key={i} className={`ps-dot${pinned && i === active ? " is-on" : ""}`} />
            ))}
          </span>
        </p>

        {/* DOM order is reading order in both modes; the pinned overlay is grid placement
            only. `aria-current` marks the visible beat for assistive tech while pinned. */}
        <ol className="ps-steps">
          {items.map((s, i) => (
            <li
              key={i}
              className={
                `ps-step` +
                (pinned && i === active ? " is-active" : "") +
                (pinned && i < active ? " is-past" : "")
              }
              aria-current={pinned && i === active ? "step" : undefined}
            >
              <span className="ps-index" aria-hidden="true">
                {pad(i + 1)}
              </span>
              <div className="ps-text">
                {s.title?.trim() ? <p className="ps-title">{s.title}</p> : null}
                {s.body?.trim() ? <p className="ps-body">{s.body}</p> : null}
              </div>
              {s.scene ? <div className="ps-scene">{s.scene}</div> : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
