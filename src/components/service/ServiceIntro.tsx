import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Full-screen sticker intro for the repair service page.
 *
 * Plays once per session (sessionStorage), has a visible Skip button, closes on
 * Escape, and fades out on its own so the overlay is gone inside 3 seconds. Reduced
 * motion, Motion: Off and Calm skip it entirely: the page underneath is already
 * complete. The overlay unmounts when the fade finishes, so no scroll lock or
 * click-blocking layer is left behind. Skip and Escape stay immediate.
 */
const KEY = "amp.serviceIntro.v1";
/** Auto-close starts at 1.7 s; the 1 s fade finishes at 2.7 s, inside the 3 s budget. */
const AUTO_CLOSE_MS = 1700;
const FADE_MS = 1000;

const STICKERS: { label: string; tone: string }[] = [
  { label: "Book", tone: "a" },
  { label: "Drop off", tone: "b" },
  { label: "Fixed", tone: "c" },
  { label: "30-day re-do", tone: "d" },
  { label: "Mobile bench", tone: "e" },
  { label: "No shop needed", tone: "f" },
];

export function ServiceIntro() {
  const [show, setShow] = useState(false);
  const [closing, setClosing] = useState(false);
  const skipRef = useRef<HTMLButtonElement | null>(null);
  const fadeTimer = useRef(0);

  const remember = () => {
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
  };

  /* Skip, Escape and the Skip button: clear the overlay at once. */
  const closeNow = useCallback(() => {
    window.clearTimeout(fadeTimer.current);
    setClosing(false);
    setShow(false);
    remember();
  }, []);

  /* Auto-dismiss: start the one-second fade, then clear the overlay. */
  const fadeOut = useCallback(() => {
    remember();
    setClosing(true);
    window.clearTimeout(fadeTimer.current);
    fadeTimer.current = window.setTimeout(() => {
      setClosing(false);
      setShow(false);
    }, FADE_MS);
  }, []);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(KEY) === "1") return;
    } catch {
      /* Private mode: show once per load. */
    }
    const still =
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = document.documentElement.dataset.motion;
    if (still || motion === "off" || motion === "calm") {
      try {
        sessionStorage.setItem(KEY, "1");
      } catch {
        /* ignore */
      }
      return;
    }
    setShow(true);
  }, []);

  useEffect(() => {
    if (!show) return;
    skipRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeNow();
    };
    const timer = window.setTimeout(fadeOut, AUTO_CLOSE_MS);
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(timer);
      window.clearTimeout(fadeTimer.current);
      window.removeEventListener("keydown", onKey);
    };
  }, [show, closeNow, fadeOut]);

  if (!show) return null;

  return (
    <div
      className={`sv-intro${closing ? " is-closing" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="Repair service intro"
    >
      <div className="sv-intro-stickers" aria-hidden="true">
        {STICKERS.map((s, i) => (
          <span key={s.label} className={`sv-sticker sv-sticker--${s.tone}`} style={{ "--i": i } as CSSProperties}>
            {s.label}
          </span>
        ))}
      </div>
      <div className="sv-intro-copy">
        <span className="t-kicker">Repair service</span>
        <h2 className="t-h1">
          Three steps. <em>Fixed.</em>
        </h2>
        <p className="t-lead">Book, drop off, ride away.</p>
      </div>
      <button ref={skipRef} type="button" className="ds-btn ds-btn--primary sv-intro-skip" onClick={closeNow}>
        Skip intro <span className="sv-intro-esc">Esc</span>
      </button>
    </div>
  );
}
