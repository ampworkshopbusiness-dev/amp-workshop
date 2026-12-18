import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent as ReactFocusEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";

/**
 * InfoPop — a small disclosure for one fact or rate.
 *
 * Same interaction as VerifiedModels: hover preview on a mouse, click/tap/Enter to
 * pin, Escape closes and refocuses the trigger, outside press or focus leaving the
 * popover closes it. The popover measures itself before it paints: it opens upward
 * when there is more room above than below (the hero kiosk sits near the bottom of
 * the first screen), caps its height to the space that is left, and shifts sideways
 * to stay inside the viewport on narrow screens.
 */

export interface InfoPopProps {
  /** Visible trigger content. */
  trigger: ReactNode;
  /** Popover content. */
  children: ReactNode;
  className?: string;
  /** Which edge of the trigger the popover lines up with. Default `start`. */
  align?: "start" | "end";
  /** Accessible name for the popover. */
  label?: string;
  /** Accessible name for the trigger when the visible text needs a suffix. */
  triggerLabel?: string;
}

const CLOSE_DELAY = 140;

export function InfoPop({
  trigger,
  children,
  className = "",
  align = "start",
  label,
  triggerLabel,
}: InfoPopProps) {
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

  useEffect(() => {
    if (!open) {
      setPlace(null);
      return;
    }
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

  useLayoutEffect(() => {
    if (!open) return;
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
    setPinned((v) => (hovered && !v ? true : !v));
    setHovered(false);
  };

  const popStyle: CSSProperties | undefined = place
    ? {
        maxHeight: place.maxH,
        transform: place.dx ? `translateX(${Math.round(place.dx)}px)` : undefined,
      }
    : undefined;

  return (
    <span
      ref={wrap}
      className={`vm ip${className ? ` ${className}` : ""}`}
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
        {trigger}
        <svg className="vm-caret" width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
          <path d="M2.5 4.5 6 8l3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open ? (
        <span
          ref={pop}
          className={`vm-pop ip-pop vm-pop--${align}${place?.up ? " is-up" : ""}`}
          id={id}
          role="dialog"
          aria-label={label}
          style={popStyle}
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}
