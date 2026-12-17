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
    <p className="panel aw-rise awsh-hint">
      <span aria-hidden className="awsh-hint-mark">
        ⌁
      </span>
      <span className="awsh-hint-text">{copy.guide.glossHint}</span>
      <button type="button" className="btn btn-ghost awsh-hint-close" onClick={close}>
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
      {/*
        `scaleX` rather than the old `width: ${pct}%`. A width animation is a layout
        animation: on a long guide the browser recalculated the whole document on every
        scroll event to move a 2px bar. The transform is composited, and the bar is pinned
        to the left edge by `transform-origin` in `src/styles/shell.css`.
      */}
      <div
        aria-hidden
        className="awsh-progress"
        style={{ transform: `scaleX(${pct / 100})` }}
      />
      {showTop && (
        <button
          type="button"
          className="btn btn-ghost aw-rise awsh-top"
          aria-label={copy.guide.backTopLabel}
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
        >
          ↑
        </button>
      )}
    </>
  );
}
