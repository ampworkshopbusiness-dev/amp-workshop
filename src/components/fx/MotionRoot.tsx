/**
 * The one place the motion runtime is switched on.
 *
 * Mount this once, inside the router, next to the layout. It owns three things that must
 * happen together and exactly once per page: the reader's motion policy gets a live watcher,
 * the reveal engine is told it may start hiding what it can bring back, and the sweep re-runs
 * whenever the address changes or a lazy page chunk lands.
 *
 * It renders nothing. It is not decoration and it is not a provider — no component under it
 * needs to know it exists, which is the point: an author opts a block into a reveal by
 * writing `data-reveal` in the markup, never by importing a hook.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { observeReveals } from "../../lib/reveal";
import { watchMotion } from "../../lib/motion";
import "../../styles/fx.css";

/**
 * Only an added block that can be revealed is worth a sweep for.
 *
 * Typing in the hero's symptom box re-renders the suspect cards underneath it, and every one
 * of those nodes arrives as a mutation. Without this filter a keystroke schedules a full
 * document scan, which is the one cost the debounce was written to avoid rather than cause.
 */
function bringsRevealable(records: MutationRecord[]): boolean {
  for (const record of records) {
    for (const node of record.addedNodes) {
      if (node.nodeType !== 1) continue;
      const el = node as Element;
      if (el.matches("[data-reveal]") || el.querySelector("[data-reveal]")) return true;
    }
  }
  return false;
}

/**
 * How long a burst of DOM additions is collected before the sweep runs.
 *
 * A route change mounts a whole page, the editing panel re-renders text node by node, and a
 * lazy chunk can arrive as a dozen mutations in one frame. Re-scanning the document per
 * mutation would be the expensive part of a feature that is supposed to be free.
 */
const SETTLE_MS = 180;

export function MotionRoot() {
  const location = useLocation();
  const timer = useRef<number | null>(null);
  /* The stopper from the live sweep, so a re-sweep cannot leave observers behind. */
  const stopSweep = useRef<(() => void) | null>(null);

  /*
   * The watcher, not the loop: `onFrame` starts and stops the single rAF chain by itself.
   * This only has to notice the reader changing their mind mid-session.
   */
  useEffect(() => watchMotion(), []);

  useEffect(() => {
    const sweep = () => {
      stopSweep.current?.();
      stopSweep.current = observeReveals();
    };

    /* Route change: the page node is keyed on pathname, so everything is new here. */
    sweep();

    const mo = new MutationObserver((records) => {
      if (!bringsRevealable(records)) return;
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        sweep();
      }, SETTLE_MS);
    });
    /* Child lists only: a text edit inside a card is not a new revealable block. */
    mo.observe(document.body, { childList: true, subtree: true });

    /* Copy edited from a phone at the counter re-renders without a mutation React would see. */
    window.addEventListener("amp:content", sweep);

    return () => {
      mo.disconnect();
      window.removeEventListener("amp:content", sweep);
      if (timer.current !== null) window.clearTimeout(timer.current);
      stopSweep.current?.();
      stopSweep.current = null;
    };
  }, [location.pathname]);

  return null;
}
