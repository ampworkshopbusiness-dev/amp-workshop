import { useEffect, useState } from "react";
import { copy } from "../../data/copy";

/**
 * The newcomer's affordance hint, shown once per browser.
 *
 * The site explains its own jargon: technical words carry a dotted line and a
 * plain-English bubble on tap. A rider who has never opened a hub motor has no way
 * to know that, so the first guide visit says it in one line. After that it stays
 * out of the way - a hint that follows you around is a nag, and the underline is
 * discoverable enough once you know it exists.
 */
const SEEN_KEY = "amp.gloss-hint.v1";

export function GlossHint() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(SEEN_KEY) !== "1") setShow(true);
    } catch {
      /* Private mode: the hint simply doesn't show rather than fight storage. */
    }
  }, []);

  if (!show) return null;

  const close = () => {
    setShow(false);
    try {
      localStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* Already dismissed in spirit. */
    }
  };

  return (
    <p
      className="panel aw-rise"
      style={{
        padding: "10px 14px",
        marginBottom: 16,
        fontSize: 13.4,
        lineHeight: 1.6,
        display: "flex",
        gap: 10,
        alignItems: "center",
        flexWrap: "wrap",
        borderColor: "color-mix(in oklab, var(--volt) 28%, var(--line))",
      }}
    >
      <span aria-hidden style={{ color: "var(--volt)", flex: "none" }}>
        ⌁
      </span>
      <span style={{ flex: 1, minWidth: "200px" }}>{copy.guide.glossHint}</span>
      <button
        type="button"
        className="btn btn-ghost"
        style={{ padding: "4px 10px", fontSize: 12 }}
        onClick={close}
      >
        {copy.guide.glossHintClose}
      </button>
    </p>
  );
}

/**
 * A hairline reading-progress bar for the guides, plus the back-to-top control.
 *
 * The bar lives at the very top of the viewport, above the sticky header, and only
 * fills as the article is genuinely consumed - a guide that is scrolled but not read
 * is a scroll position, not progress. The button appears once there is somewhere to
 * go back to, and both are still under the motion-preference guards: `display: none`
 * kills the bar's transition, and the button is plain opacity.
 */
export function ReadingProgress() {
  const [pct, setPct] = useState(0);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const total = doc.scrollHeight - doc.clientHeight;
      setPct(total > 0 ? Math.min(100, Math.max(0, (doc.scrollTop / total) * 100)) : 0);
      setShowTop(doc.scrollTop > 1400);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <>
      <div
        aria-hidden
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          height: 2,
          width: `${pct}%`,
          background: "linear-gradient(90deg, color-mix(in oklab, var(--volt) 60%, transparent), var(--volt))",
          zIndex: 70,
          transition: "width 0.08s linear",
          pointerEvents: "none",
        }}
      />
      {showTop && (
        <button
          type="button"
          className="btn btn-ghost aw-rise"
          aria-label={copy.guide.backTopLabel}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          style={{
            position: "fixed",
            right: 18,
            /* Clears the floating dock launcher at the bottom-right corner on
               every page, so the two controls never sit on top of each other. */
            bottom: "calc(env(safe-area-inset-bottom) + 78px)",
            zIndex: 70,
            padding: "9px 13px",
            fontSize: 14,
            borderRadius: 999,
            borderColor: "color-mix(in oklab, var(--volt) 35%, var(--line))",
            boxShadow: "0 10px 26px -14px rgb(0 0 0 / 0.8)",
          }}
        >
          ↑
        </button>
      )}
    </>
  );
}
