/**
 * Scroll reveals, through one observer and a data attribute.
 *
 * The site had no reveal at all: sections were simply there when you reached them. Adding
 * one per component would mean a dozen `IntersectionObserver`s and a dozen opinions about the
 * curve, so this is the only place that watches the viewport, and components opt in with
 * `data-reveal` instead of importing anything. That matters more than it sounds here — the
 * content sections are rendered from `src/data`, and an author editing copy from a phone
 * should be able to mark a block without touching script.
 *
 * The contract with `src/styles/fx.css`, which is what actually makes this safe:
 *
 *   A node is visible unless `html.fx-ready` is set. `markReady()` is called by a client
 *   effect, so pre-rendered HTML — which is what a crawler and a slow first load see — has
 *   every word on the page in its finished position, and the arrival animation is layered on
 *   top once the script is running. Content is revealed by scrolling only after the code
 *   that could fail has already succeeded.
 */

/** The named arrivals. Keep in step with `.fx-reveal[data-reveal=…]` in fx.css. */
export type RevealKind = "rise" | "fade" | "wipe" | "turn" | "deep";

const SELECTOR = "[data-reveal]:not(.fx-in)";

/** How far below the fold an element must sit before it is worth animating in. */
const TRIGGER_RATIO = 0.12;

let observer: IntersectionObserver | null = null;

/**
 * Tells the stylesheet that reveals may now hide things.
 *
 * Idempotent, and called before the first `observeReveals()` so the ordering inside a mount
 * does not matter.
 */
export function markReady(): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.add("fx-ready");
}

/**
 * Watches every revealable element under `root`, now and after React re-renders.
 *
 * Returns the stopper. Re-calling it is cheap and expected: a page that lazy-loads its
 * lower sections needs a fresh sweep, and elements already marked `.fx-in` are filtered by
 * the selector, so a rescan cannot re-animate something the reader has already passed.
 */
export function observeReveals(root: ParentNode = document): () => void {
  if (typeof IntersectionObserver === "undefined") {
    /*
     * No observer means no arrivals. `markReady()` is deliberately NOT called here: it is
     * the switch that lets the stylesheet hide an unreached element, and arming it without a
     * way to ever clear it would strand every below-the-fold section invisible.
     */
    return () => {};
  }
  markReady();
  const io = getObserver();
  const nodes = root.querySelectorAll<HTMLElement>(SELECTOR);
  nodes.forEach(arm);
  return () => nodes.forEach((el) => io.unobserve(el));
}

function getObserver(): IntersectionObserver {
  if (observer) return observer;
  observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const el = entry.target as HTMLElement;
        /*
         * A group staggers by the child's own index, so a card grid lands left to right
         * without the author writing a delay per card. Explicit `data-reveal-index` wins —
         * an authored rhythm beats a derived one.
         */
        const authored = el.dataset.revealIndex;
        const index = authored !== undefined ? Number(authored) : indexInGroup(el);
        const step = Number(el.dataset.revealStagger ?? 70);
        if (index > 0) el.style.setProperty("--fx-delay", `${Math.min(index * step, 560)}ms`);
        el.classList.add("fx-in");
        observer?.unobserve(el);
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: [0, TRIGGER_RATIO] },
  );
  return observer;
}

function arm(el: HTMLElement) {
  /* Anything already on screen when the sweep runs should not wait to be scrolled to. */
  if (el.getBoundingClientRect().top < window.innerHeight * 0.92) {
    el.classList.add("fx-in");
    return;
  }
  getObserver().observe(el);
}

function indexInGroup(el: HTMLElement): number {
  const group = el.closest("[data-reveal-group]");
  if (!group) return 0;
  const kind = el.dataset.reveal ?? "rise";
  let n = 0;
  for (const sib of Array.from(group.children)) {
    if (sib === el) return n;
    if ((sib as HTMLElement).dataset?.reveal === kind) n++;
  }
  return 0;
}

/**
 * Drops a reveal the reader can no longer benefit from.
 *
 * Used when a route unmounts mid-animation: clearing the marker means a return to the page
 * re-arms rather than showing a card frozen at 40% opacity, which is the failure mode every
 * hand-rolled reveal system eventually hits.
 */
export function resetReveals(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>(".fx-in[data-reveal]").forEach((el) => {
    el.classList.remove("fx-in");
    el.style.removeProperty("--fx-delay");
    arm(el);
  });
}
