import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type FocusEvent as ReactFocusEvent, type ReactNode } from "react";
// `categories` rather than the data barrel: this component is mounted on Home and Service,
// and the barrel would pull the whole symptom corpus in with it.
import { site } from "../../data/categories";

/**
 * VerifiedModels — one list of the makes on the bench, opened from several pages.
 *
 * "15+ models worked on" on the home page and "+10 others" on Repair Services are the same
 * fact, so they open the same list. The entries come straight from `site.brands`; the
 * component adds no models of its own.
 *
 * Interaction:
 *  - hover (mouse only) opens a preview after the pointer lands on the trigger;
 *  - click, tap, Enter or Space pins it open, and a second press closes it;
 *  - Escape closes and returns focus to the trigger;
 *  - a click or tap outside closes it;
 *  - moving focus out of the popover closes it.
 */

export interface VerifiedModelsProps {
  /** Visible trigger content. */
  children: ReactNode;
  /** Extra class on the wrapper. */
  className?: string;
  /** Which edge of the trigger the popover lines up with. Default `start` (left edge). */
  align?: "start" | "end";
  /** Heading in the popover. */
  label?: string;
  /** Accessible name for the trigger when the visible text needs a suffix. */
  triggerLabel?: string;
}

const CLOSE_DELAY = 140;

/** "Other brands" is a catch-all row, not a make; it renders as the closing line. */
const isOther = (name: string) => /other/i.test(name);

export function VerifiedModels({
  children,
  className = "",
  align = "start",
  label = "Brands worked on",
  triggerLabel,
}: VerifiedModelsProps) {
  const id = useId();
  const wrap = useRef<HTMLSpanElement | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const pop = useRef<HTMLSpanElement | null>(null);
  const timer = useRef<number | null>(null);
  const [pinned, setPinned] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [place, setPlace] = useState<{ up: boolean; maxH: number; dx: number } | null>(null);
  const open = pinned || hovered;

  const clearTimer = () => {
    if (timer.current !== null) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };

  const closeAll = (refocus = false) => {
    clearTimer();
    setPinned(false);
    setHovered(false);
    if (refocus) btn.current?.focus();
  };

  /* Place the popover before paint: open upward when the trigger sits low on the screen
     (the hero kiosk is near the bottom of the first screen, where a downward popover was
     clipped by the stage), cap its height to the space that is left, and shift it sideways
     so it stays inside the viewport on a phone. */
  useLayoutEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
    const measure = () => {
      const t = btn.current?.getBoundingClientRect();
      const p = pop.current;
      if (!t || !p) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const gap = 10;
      const margin = 8;
      const below = vh - t.bottom - gap - margin;
      const above = t.top - gap - margin;
      const wanted = Math.min(p.scrollHeight + 2, 440);
      const up = below < wanted && above > below;
      const maxH = Math.max(150, Math.min(440, up ? above : below));
      const r = p.getBoundingClientRect();
      let dx = 0;
      if (r.left < margin) dx = margin - r.left;
      else if (r.right > vw - margin) dx = vw - margin - r.right;
      setPlace((prev) =>
        prev && prev.up === up && Math.abs(prev.maxH - maxH) < 1 && Math.abs(prev.dx - dx) < 1
          ? prev
          : { up, maxH, dx },
      );
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        closeAll(true);
      }
    };
    const onDown = (e: PointerEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) closeAll(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  const onEnter = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    setHovered(true);
  };
  const onLeave = (e: ReactPointerEvent) => {
    if (e.pointerType !== "mouse") return;
    clearTimer();
    timer.current = window.setTimeout(() => setHovered(false), CLOSE_DELAY);
  };
  const onBlur = (e: ReactFocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next && wrap.current?.contains(next)) return;
    setPinned(false);
    setHovered(false);
  };
  const onClick = () => {
    clearTimer();
    // A hover-opened preview becomes pinned on the first click instead of closing under the
    // pointer; a second click closes it.
    setPinned((v) => (hovered && !v ? true : !v));
    setHovered(false);
  };

  const listed = site.brands.filter((b) => b.kind !== "Ask about yours" && !isOther(b.name));
  const other = site.brands.find((b) => isOther(b.name));

  return (
    <span
      ref={wrap}
      className={`vm${className ? ` ${className}` : ""}`}
      onPointerEnter={onEnter}
      onPointerLeave={onLeave}
      onBlur={onBlur}
    >
      <button
        ref={btn}
        type="button"
        className="vm-trigger"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-haspopup="dialog"
        aria-label={triggerLabel}
        onClick={onClick}
      >
        {children}
        <svg className="vm-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <span
          ref={pop}
          className={`vm-pop vm-pop--${align}${place?.up ? " is-up" : ""}`}
          id={id}
          role="dialog"
          aria-label={label}
          style={
            place
              ? ({
                  maxHeight: place.maxH,
                  transform: place.dx ? `translateX(${Math.round(place.dx)}px)` : undefined,
                } as CSSProperties)
              : undefined
          }
        >
          <span className="vm-kicker" aria-hidden="true">
            {label}
          </span>
          <span className="vm-lead">
            The makes I have worked on. Models vary by bike and year — ask about yours.
          </span>
          <span className="vm-list" role="list">
            {listed.map((b) => (
              <span key={b.id} role="listitem" className="vm-item">
                <span className="vm-name">{b.name}</span>
                {b.kind ? <span className="vm-kind">{b.kind}</span> : null}
              </span>
            ))}
          </span>
          <span className="vm-foot">
            {other ? (
              <span className="vm-other">
                <b>{other.name}</b> — ask me about yours.
              </span>
            ) : null}
            <a className="vm-ask" href={`mailto:${site.contactEmail}?subject=${encodeURIComponent("Bike model question")}`}>
              Ask about your bike
            </a>
          </span>
        </span>
      ) : null}
    </span>
  );
}
