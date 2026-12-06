import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { fx, soundFor, spark, unlock, type SoundName } from "../../lib/fx";
import { getPrefs, subscribe, type Prefs } from "../../lib/prefs";

/** How long a revealed panel waits for its neighbour, capped so a long list lands at once. */
const STAGGER = 55;
const STAGGER_MAX = 5;
/** Particles per burst. Enough to read as a spark, few enough to cost nothing. */
const SPARKS = 7;

/**
 * The one place the site's tactile layer lives: it listens on `document` instead of
 * every button importing a sound call.
 *
 * Delegation is the point. There are hundreds of interactive elements across the
 * troubleshooter, the labs and the scenes; threading `onClick={() => fx("tap")}` through
 * each one would miss the next dozen additions and put audio code in files that have
 * nothing to do with audio. Anything a reader can press gets feedback for free.
 *
 * Two things it deliberately does not do. It never starts audio by itself - the browser
 * refuses that anyway, which is why `unlock()` rides the first real gesture. And it never
 * hides content as a side effect of scrolling: a panel only goes transparent while it is
 * below the fold, an observer is attached, and the reader has not asked for less motion.
 */
export function FxLayer() {
  const layer = useRef<HTMLDivElement | null>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    const reduced = () =>
      typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

    const spawn = (x: number, y: number, kind: "ripple" | "spark") => {
      const host = layer.current;
      if (!host) return;
      const n = kind === "ripple" ? 1 : SPARKS;
      for (let i = 0; i < n; i++) {
        const el = document.createElement("i");
        el.className = kind === "ripple" ? "fx-ripple" : "fx-spark";
        el.style.left = `${x}px`;
        el.style.top = `${y}px`;
        if (kind === "spark") {
          const a = (Math.PI * 2 * i) / SPARKS + Math.random() * 0.7;
          const d = 16 + Math.random() * 20;
          el.style.setProperty("--dx", `${Math.cos(a) * d}px`);
          el.style.setProperty("--dy", `${Math.sin(a) * d - 6}px`);
          el.style.animationDelay = `${i * 12}ms`;
        }
        const kill = () => el.remove();
        el.addEventListener("animationend", kill, { once: true });
        window.setTimeout(kill, 1400);
        host.appendChild(el);
      }
    };

    const onDown = (e: PointerEvent) => {
      unlock();
      const name = soundFor(e.target);
      if (!name) return;
      fx(name);

      const level = getPrefs().motion;
      if (reduced() || level === "off") return;
      const el = (e.target as Element | null)?.closest?.("button,a,summary,[role='button']") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const strong = el.classList.contains("btn-primary") || el.dataset.fxSpark === "1";
      if (strong) spawn((r.left + r.width) / 2, (r.top + r.height) / 2, "ripple");
      else spawn(e.clientX, e.clientY, "ripple");
      if (strong && level === "full") spawn((r.left + r.width) / 2, (r.top + r.height) / 2, "spark");
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      unlock();
      const el = (e.target as Element | null)?.closest?.("button,a,summary,[role='button'],input");
      if (el) fx(el.tagName === "INPUT" ? "tick" : "tap");
    };

    /** A slider is the loudest thing on the site, so it gets the quietest voice. */
    const onRange = (e: Event) => {
      const el = e.target as HTMLInputElement | null;
      if (el?.type !== "range") return;
      const min = Number(el.min);
      const max = Number(el.max);
      const v = Number(el.value);
      const atEnd = (Number.isFinite(min) && v <= min) || (Number.isFinite(max) && v >= max);
      fx(atEnd ? "pop" : "tick");
    };

    const onToggle = (e: Event) => {
      const el = e.target as HTMLDetailsElement | null;
      if (el?.tagName !== "DETAILS") return;
      fx(el.open ? "open" : "close");
    };

    const onSpark = (e: Event) => {
      const d = (e as CustomEvent<{ x: number; y: number }>).detail;
      const level = getPrefs().motion;
      if (!d || reduced() || level !== "full") return;
      spawn(d.x, d.y, "spark");
    };

    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("input", onRange, true);
    document.addEventListener("toggle", onToggle, true);
    window.addEventListener("amp:spark", onSpark as EventListener);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("input", onRange, true);
      document.removeEventListener("toggle", onToggle, true);
      window.removeEventListener("amp:spark", onSpark as EventListener);
    };
  }, []);

  /* Scroll entrances, re-scanned whenever a route or a lazily loaded section arrives. */
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const watched = new Set<HTMLElement>();
    const io = new IntersectionObserver(
      (entries) => {
        let rank = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          watched.delete(el);
          el.dataset.fxIn = "done";
          el.style.setProperty("--fx-delay", `${Math.min(rank, STAGGER_MAX) * STAGGER}ms`);
          el.classList.add("fx-enter");
          rank++;
        }
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.02 },
    );

    const scan = () => {
      // "Calm" keeps the feedback that answers a touch and drops the arrivals entirely,
      // so panels are never marked hidden in the first place.
      if (getPrefs().motion !== "full") return;
      const fold = window.innerHeight * 0.94;
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(".panel:not([data-fx-in])"))) {
        el.dataset.fxIn = "wait";
        if (el.getBoundingClientRect().top > fold) {
          watched.add(el);
          io.observe(el);
        } else {
          el.dataset.fxIn = "seen";
        }
      }
    };

    let timer = 0;
    const mo = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(scan, 220);
    });
    mo.observe(document.getElementById("root") ?? document.body, { childList: true, subtree: true });
    scan();

    const clear = () => {
      window.clearTimeout(timer);
      mo.disconnect();
      io.disconnect();
      for (const el of watched) {
        el.removeAttribute("data-fx-in");
        el.classList.remove("fx-enter");
        el.style.removeProperty("--fx-delay");
      }
      watched.clear();
    };
    return clear;
  }, [pathname]);

  /* Arrival gets a voice, but not the very first render of a visit. */
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    fx("slide");
  }, [pathname]);

  /* Turning motion down mid-visit releases whatever entrances were queued. */
  useEffect(() => subscribe(release), []);

  return <div ref={layer} className="fx-layer no-print" aria-hidden="true" data-fx-ignore="1" />;
}

function release(p: Prefs) {
  if (p.motion === "full") return;
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-fx-in="wait"]'))) {
    el.dataset.fxIn = "seen";
    el.classList.remove("fx-enter");
  }
}

/** Lets a component fire a voice and its spark without reaching up to the overlay. */
export function pulse(name: SoundName, el?: Element | null) {
  fx(name);
  spark(el);
}
