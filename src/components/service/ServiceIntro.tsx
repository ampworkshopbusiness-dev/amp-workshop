import { useEffect, useRef, useState, type CSSProperties } from "react";

/**
 * Full-screen sticker intro for the repair service page.
 *
 * Plays once per session (sessionStorage), has a visible Skip button and closes on
 * Escape. Reduced motion, Motion: Off and Calm skip it entirely: the page underneath
 * is already complete.
 */
const KEY = "amp.serviceIntro.v1";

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
  const skipRef = useRef<HTMLButtonElement | null>(null);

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

  const close = () => {
    setShow(false);
    try {
      sessionStorage.setItem(KEY, "1");
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    if (!show) return;
    skipRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [show]);

  if (!show) return null;

  return (
    <div className="sv-intro" role="dialog" aria-modal="true" aria-label="Repair service intro">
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
      <button ref={skipRef} type="button" className="ds-btn ds-btn--primary sv-intro-skip" onClick={close}>
        Skip intro <span className="sv-intro-esc">Esc</span>
      </button>
    </div>
  );
}
