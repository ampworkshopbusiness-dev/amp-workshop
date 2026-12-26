import { useEffect, useRef, useState } from "react";
import { hasPeek, peekFile } from "../../data/peeks";
import "../../styles/peeks.css";

/** Put these on an option and the box shows it. Lists with no pictures get none, unless a color says enough. */
export function peekProps(kind: string | undefined, id: string, label: string, color?: number) {
  if (!hasPeek(kind, id) && color === undefined) return {};
  return { "data-peek": hasPeek(kind, id) ? peekFile(kind!, id) : "", "data-peek-label": label, "data-peek-color": color === undefined ? undefined : `#${color.toString(16).padStart(6, "0")}` };
}

interface Now {
  el: Element;
  src: string;
  label: string;
  color: string;
  x: number;
  y: number;
}
const HOLD_MS = 380;

/**
 * A small picture of an option, just above the cursor. A mouse shows it on hover, a finger by
 * holding, and the keyboard by moving to the option.
 */
export function PeekBox() {
  const [now, setNow] = useState<Now | null>(null);
  const box = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    let timer = 0;
    let held = false;
    let from = { x: 0, y: 0 };
    const at = (target: EventTarget | null) => (target instanceof Element ? target.closest("[data-peek]") : null);
    const show = (el: Element, x: number, y: number) =>
      setNow({ el, src: el.getAttribute("data-peek") ?? "", label: el.getAttribute("data-peek-label") ?? "", color: el.getAttribute("data-peek-color") ?? "", x, y });
    const hide = () => {
      window.clearTimeout(timer);
      setNow(null);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") {
        /* A finger that slides is scrolling the list. */
        if (!held && Math.hypot(e.clientX - from.x, e.clientY - from.y) > 10) window.clearTimeout(timer);
        return;
      }
      const el = at(e.target);
      if (el) show(el, e.clientX, e.clientY);
      else setNow(null);
    };
    const onDown = (e: PointerEvent) => {
      held = false;
      window.clearTimeout(timer);
      const el = e.pointerType === "mouse" ? null : at(e.target);
      if (!el) return setNow(null);
      from = { x: e.clientX, y: e.clientY };
      timer = window.setTimeout(() => {
        held = true;
        show(el, from.x, from.y - 24);
      }, HOLD_MS);
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") hide();
    };
    /* Letting go after a look does not pick the option. */
    const onClick = (e: MouseEvent) => {
      if (!held) return;
      held = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onMenu = (e: Event) => {
      if (held || at(e.target)?.matches(":active")) e.preventDefault();
    };
    const onFocus = (e: FocusEvent) => {
      const el = at(e.target);
      if (!el || !el.matches(":focus-visible")) return setNow(null);
      const r = el.getBoundingClientRect();
      show(el, r.left + r.width / 2, r.top);
    };
    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("pointerup", onUp);
    document.addEventListener("pointercancel", onUp);
    document.addEventListener("click", onClick, true);
    document.addEventListener("contextmenu", onMenu);
    document.addEventListener("focusin", onFocus);
    document.addEventListener("scroll", hide, true);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("pointerup", onUp);
      document.removeEventListener("pointercancel", onUp);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("contextmenu", onMenu);
      document.removeEventListener("focusin", onFocus);
      document.removeEventListener("scroll", hide, true);
    };
  }, []);
  if (!now) return null;
  const wide = 216;
  const tall = now.src ? 200 : 116;
  const x = Math.min(window.innerWidth - wide / 2 - 8, Math.max(wide / 2 + 8, now.x));
  /* Above the cursor, or below it when there is no room. */
  const below = now.y - tall - 16 < 0;
  return (
    <div ref={box} className="peek" data-below={below || undefined} style={{ width: wide, left: x, top: below ? now.y + 22 : now.y - 14 }} aria-hidden="true">
      {now.src ? <img key={now.src} src={now.src} alt="" width={320} height={240} onError={(e) => (e.currentTarget.hidden = true)} /> : <i style={{ background: now.color }} />}
      <span>{now.label}</span>
    </div>
  );
}
