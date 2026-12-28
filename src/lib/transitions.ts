/**
 * The route hand-off and the shared-element morph — the logic half.
 *
 * Two problems live here, and both come from the same cause: `Layout.tsx` renders
 * `<main key={pathname}>`, so a route change destroys the outgoing page's DOM and builds
 * the incoming one in a single commit. The header stays, the content teleports. That is the
 * clearest possible tell of a templated site, and it is why this file exists.
 *
 * ---------------------------------------------------------------------------
 * 1. Why the outgoing layer is a DOM snapshot and not a retained React tree
 * ---------------------------------------------------------------------------
 *
 * The obvious design — keep the previous `children` element mounted in a second layer while
 * the new one arrives — cannot work with a router. `children` here is a `<Suspense>` wrapping
 * `<RouteTable>`, and `Routes` reads the location from *context*, not from props. Re-rendering
 * the frozen element renders the NEW page, so the "outgoing" layer shows incoming content:
 * the hand-off would be a duplicate of the destination fading over itself. (It would also
 * re-run the old page's mount, resetting diagnosis answers mid-fade — a visible lie.)
 *
 * So the outgoing layer is what the platform itself uses for this: a paint snapshot.
 * `cloneNode(true)` taken inside a layout-effect *cleanup*, which React runs in the
 * before-mutation phase — the one moment where this component knows the route changed *and*
 * the DOM still holds the page the reader is looking at. The clone is inert, id-stripped,
 * absolutely positioned at the stage's own origin, and owned by nothing but this file.
 *
 * ---------------------------------------------------------------------------
 * 2. Route change vs. content bump
 * ---------------------------------------------------------------------------
 *
 * `App.tsx` listens for `amp:content` and re-renders the whole tree so edited copy shows up.
 * That produces a brand-new `children` element with an unchanged `pathname`. Everything here
 * is keyed on `pathKey` alone — a layout effect whose deps are `[pathKey]` does not run its
 * cleanup when only the element identity changes, so a content bump produces no animation at
 * all. Detecting it is structural rather than a comparison someone has to remember.
 *
 * ---------------------------------------------------------------------------
 * 3. The three laws, as they apply here
 * ---------------------------------------------------------------------------
 *
 * Compositor only: `fx-give-way` / `fx-settle` animate transform and opacity; the morph
 * animates transform and opacity on a node that is deleted afterwards. No width, no height,
 * no `top` — the ghost's `top` is written once and never touched again.
 *
 * Interruptible: one hand-off at a time (`releaseHandoff()`), one pending morph slot, last
 * writer wins. Nothing queues, nothing assumes the previous run finished.
 *
 * Off still shows everything: the resting style of every node here *is* the finished state.
 * `finish()` removes the attribute rather than holding an animation open, and the watchdog is
 * a guaranteed path to the same place. If scripting dies, the pre-rendered page is complete —
 * nothing in this file hides content that a clone is supposed to reveal.
 */
import { useMemo } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { onFrame, damp, tier } from "./motion";

/* Durations are the sheet's own, restated as numbers only so timers can track them.
 * `fx-give-way` = calc(--fx-fast * 0.85) = 130 * 0.85 ≈ 110ms, `fx-settle` = --fx-base = 190ms. */
export const LEAVE_MS = 110;
export const SETTLE_MS = 190;
/** One flight for a suspect card becoming the heading it opens. */
export const MORPH_MS = 240;

/** Long past any plausible animation-end event; the point at which we stop waiting. */
const WATCHDOG_MS = 700;

/**
 * How long the outgoing page may be held while the incoming chunk renders. Warm routes answer in
 * tens of milliseconds; this only binds on a cold one, and past it a slow page is shown arriving
 * rather than being waited for.
 */
const HOLD_MS = 260;

/** ------------------------------------------------------------------ *
 * Policy
 * ------------------------------------------------------------------ */

/**
 * Whether this navigation is worth a hand-off at all.
 *
 * `tier()` folds in `mayMove()`, so "still" already covers reduced motion and the reader's
 * own motion switch; "lean" covers a two-core phone where a fade drops frames and reads as
 * lag. On both, a cut beats a janky fade — which is also the honest answer, since the sheet
 * cancels the animation either way and the ghost would sit fully opaque until a timer
 * removed it. `document.hidden` is the third case: a navigation fired from a background tab
 * has nobody watching it, and its timers are throttled to seconds.
 */
export function mayHandoff(): boolean {
  if (typeof document === "undefined" || typeof navigator === "undefined") return false;
  if (document.hidden) return false;
  return tier() === "full";
}

/**
 * Whether a heading may fly between two pages, which is a wider gate than the hand-off's.
 *
 * The crossfade is held back on a lean device because it duplicates the whole outgoing page and
 * then waits up to `HOLD_MS` on a chunk — on two cores that reads as lag, and a cut is better.
 * The morph is neither of those: one cloned heading, `transform` and `opacity` only, ~`MORPH_MS`
 * of it, and it never delays the navigation it decorates. Phones are most of this site's traffic,
 * so the one effect that costs them nothing is the one worth letting through.
 *
 * `tier()` is still the only place stillness is decided: it returns "still" for reduced motion and
 * for the reader's own motion switch, and that veto is absolute here too.
 */
export function mayMorph(): boolean {
  if (typeof document === "undefined" || typeof navigator === "undefined") return false;
  if (document.hidden) return false;
  return tier() !== "still";
}

/** ------------------------------------------------------------------ *
 * Location identity
 * ------------------------------------------------------------------ */

export interface RouteIdentity {
  /** The address, ignoring query and fragment — the same identity `<main key>` uses. */
  pathKey: string;
  /** True for back/forward. A fade there is disorienting, so the hand-off stands down. */
  pop: boolean;
  /** True when the address carries a fragment, which means someone asked to be somewhere. */
  hash: boolean;
}

/**
 * The address, in the shape the hand-off cares about.
 *
 * `pathname` only: `/library?filter=battery` and `/#suggest` are the same document, and
 * animating those would fade a page the reader never left — and retrigger on every filter
 * keystroke. `useNavigationType()` is what separates a click from the back button without
 * sniffing `popstate` behind the router's back.
 */
export function useRouteIdentity(): RouteIdentity {
  const location = useLocation();
  const navType = useNavigationType();
  return useMemo(
    () => ({
      /* The host serves /labs/ and links say /labs: one page, so it must not be rebuilt between them. */
      pathKey: location.pathname.replace(/(.)\/+$/, "$1"),
      pop: navType === "POP",
      hash: location.hash.length > 1,
    }),
    [location, navType],
  );
}

/** ------------------------------------------------------------------ *
 * The hand-off
 * ------------------------------------------------------------------ */

/** Geometry for the snapshot, taken while the outgoing layout is still on screen. */
export interface HandoffInput {
  /** The `.fx-stage` wrapper — carries the entering animation. */
  stage: HTMLElement;
  /** The live layer, holding the page the reader is currently looking at. */
  live: HTMLElement;
  /** Called once, on every exit path, when nothing this hand-off started is running any more. */
  onRest?: () => void;
}

type Finish = () => void;

/**
 * Nodes a cloned page cannot reproduce faithfully because a fresh one does the node's job again:
 * a sub-document refetches its `src`, which for this site means a second Turnstile challenge
 * painting itself over the page being left, and a media element starts playing. Not worth a
 * debate about whether that looks alright — it is a money surface, so the answer is the status
 * quo: no clone, no fade, a cut.
 */
const RELOADS = "iframe, object, embed, video, audio";

/**
 * A raster surface carries its pixels in a property, not an attribute, so a cloned `<canvas>` is
 * a blank rectangle no matter what was drawn on the original. It comes out of the ghost rather
 * than cancelling the whole hand-off: one empty box in a 110ms fade is a smaller lie than
 * refusing to animate every page that shows the 3D wheel.
 */
const RASTER = "canvas";

/**
 * `cloneNode` copies a field's value *attribute*, never the `value` property a reader has typed
 * into, so a half-filled booking form snaps blank for the length of the give-way. The honest test
 * is therefore not "does this field contain anything" but "does it contain something the clone
 * cannot carry": a value that differs from its own default. Home's sign board is pre-filled by
 * design — the sentence is a real `value` attribute, so it clones exactly and the hand-off is
 * allowed. A partially-completed lead is not, and a navigation away from one is exactly when the
 * page should not be doing tricks.
 */
function answered(live: HTMLElement): boolean {
  for (const el of live.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
    "input:not([type=hidden]), textarea, select",
  )) {
    if (el instanceof HTMLSelectElement) {
      if (el.multiple) {
        for (const o of el.options) if (o.selected !== o.defaultSelected) return true;
      } else {
        const dflt = (Array.from(el.options).find((o) => o.defaultSelected) ?? el.options[0])?.value ?? "";
        if (el.value !== dflt) return true;
      }
      continue;
    }
    if (el instanceof HTMLInputElement && (el.type === "checkbox" || el.type === "radio")) {
      if (el.checked !== el.defaultChecked) return true;
      continue;
    }
    if (el.value !== el.defaultValue) return true;
  }
  return false;
}

let releaseHandoff: Finish | null = null;

/**
 * Turns the current DOM into an outgoing layer, then settles the incoming one.
 *
 * Called from a layout-effect cleanup, i.e. before React mutates anything. Returns nothing
 * to manage: a timer, an `animationend`, the tab being hidden, a newer navigation, or the
 * watchdog will end it, and all five paths land in the same `finish()`.
 */
export function handoff({ stage, live, onRest }: HandoffInput): void {
  /*
   * A second navigation mid-flight restarts one hand-off; it never stacks a second ghost. The
   * slot is cleared before the superseded run is cancelled, so that run stays quiet: the caller
   * has already decided it is not at rest, and a late "rest" from a hand-off someone replaced
   * would release a morph into the middle of a new one.
   */
  const superseded = releaseHandoff;
  releaseHandoff = null;
  superseded?.();

  /*
   * An empty page — a skeleton that never mounted, a route that renders nothing — has nothing to
   * give way. Cut, and say so, rather than animating a blank box over the incoming content.
   */
  if (!live.firstChild) {
    onRest?.();
    return;
  }

  /*
   * Three reasons a clone would be a lie rather than a picture of the page being left: a
   * sub-document that fetches again, a page the reader has started filling in, or nothing to
   * copy. Any of them, and this is a cut — the same thing the site did before it could animate.
   */
  if (live.querySelector(RELOADS) || answered(live)) {
    clearPendingMorph();
    onRest?.();
    return;
  }

  const ghost = live.cloneNode(true) as HTMLElement;

  /* A cloned `<canvas>` is an empty rectangle; leave the hole rather than the false frame. */
  ghost.querySelectorAll<HTMLElement>(RASTER).forEach((n) => n.remove());

  /*
   * The clone is a picture, not a second copy of the page: ids and morph marks come off so
   * nothing on the page — an editor panel looking up `#field-3`, a morph searching for its
   * destination, a `href="#suspects"` anchor — can resolve into it instead of the live tree.
   */
  ghost.removeAttribute("id");
  ghost.querySelectorAll<HTMLElement>("[id],[data-morph]").forEach((n) => {
    n.removeAttribute("id");
    n.removeAttribute("data-morph");
  });
  ghost.setAttribute("aria-hidden", "true");
  ghost.setAttribute("inert", "");

  /*
   * The clone carries `.fx-stage` because that is the selector the sheet animates; the live
   * layer deliberately does not, so only one node ever answers to `[data-fx-state]` at a time.
   *
   * Absolute inside the relative `.fx-stage`, so `top: 0` puts it at the stage's own box in
   * *document* coordinates — the exact spot the outgoing content occupied a moment ago. When
   * the layout scrolls to the new page's top, the ghost scrolls with the document and both
   * layers read from the same place, so the reader never sees a jump. Out of flow means it
   * contributes no height either: the document is already the incoming page's length, which
   * keeps the scroll position honest and the layout shift at zero.
   *
   * Appended last so its `z-index` paints it over the incoming layer, and so `getElementById`
   * still answers for the live tree if anything asks during the fade.
   */
  ghost.className = "fx-stage";
  ghost.dataset.fxState = "held";
  Object.assign(ghost.style, {
    position: "absolute",
    top: "0",
    left: "0",
    right: "0",
    margin: "0",
    zIndex: "1",
    pointerEvents: "auto",
  });
  stage.appendChild(ghost);

  let done = false;
  /* The hand-off is two steps and each step runs once: `settle` is reachable from both the
   * `animationend` and its backstop timer, and a second pass would restart the incoming fade
   * from opacity zero — law two says restart, but not into a visible double dip. */
  let handed = false;
  let given = false;
  let giveTimer = 0;
  let holdTimer = 0;
  let idleTimer = 0;
  let watchTimer = 0;
  let onVisibility: (() => void) | null = null;
  let observer: MutationObserver | null = null;

  /*
   * Every route is a lazy chunk, so for a few hundred milliseconds after the commit the incoming
   * `.fx-route` is in the tree with nothing in it. Starting the hand-off then dissolves the page
   * the reader was on into an empty box and the new one arrives afterwards — motion that shows
   * the reader nothing. So the outgoing frame is held, opaque, until the destination has content.
   * `HOLD_MS` is the cap: a route that never renders still finishes, and a reader who clicks
   * twice is answered by the newer navigation, not by this wait.
   */
  const hasIncoming = () => {
    const next = stage.querySelector<HTMLElement>(".fx-route");
    return !!next && next !== live && !!next.firstChild;
  };

  const begin = () => {
    if (done || given) return;
    given = true;
    observer?.disconnect();
    observer = null;
    window.clearTimeout(holdTimer);
    /* From here the clone is on its way out, and a click must reach the page underneath rather
       than die inside a picture that is no longer the screen. */
    ghost.style.pointerEvents = "none";
    ghost.dataset.fxState = "leaving";
    giveTimer = window.setTimeout(settle, LEAVE_MS);
  };

  const settle = () => {
    if (done || handed) return;
    handed = true;
    ghost.remove();
    /* Resting style is the finished state: dropping the attribute leaves content at 1/none. */
    stage.dataset.fxState = "entering";
    idleTimer = window.setTimeout(finish, SETTLE_MS + WATCHDOG_MS);
  };

  function finish() {
    if (done) return;
    done = true;
    window.clearTimeout(giveTimer);
    window.clearTimeout(holdTimer);
    window.clearTimeout(idleTimer);
    window.clearTimeout(watchTimer);
    observer?.disconnect();
    observer = null;
    if (onVisibility) document.removeEventListener("visibilitychange", onVisibility);
    stage.removeEventListener("animationend", onAnimEnd);
    ghost.remove();
    delete stage.dataset.fxState;
    /* Only the run that still owns the slot gets to announce the rest. */
    if (releaseHandoff === cancel) {
      releaseHandoff = null;
      onRest?.();
    }
  }

  /* `animationend` is an optimisation, never the contract: the timers below are the contract. */
  const onAnimEnd = (e: AnimationEvent) => {
    if (e.target === ghost) {
      if (e.animationName === "fx-give-way") settle();
      return;
    }
    /* A settle cancelled by the sheet (motion switched off mid-flight) never reports here; the
     * watchdog covers that case, which is why finishing cannot depend on this event. */
    if (e.target === stage && e.animationName === "fx-settle") finish();
  };
  stage.addEventListener("animationend", onAnimEnd);

  /*
   * A background tab throttles timers to roughly a second and stops rAF entirely, so a hand-off
   * interrupted by the reader switching apps could otherwise strand an opaque clone over the
   * new page. Going hidden ends it immediately — nobody is watching the second half anyway.
   */
  onVisibility = () => {
    if (document.hidden) finish();
  };
  document.addEventListener("visibilitychange", onVisibility);

  observer = new MutationObserver(() => {
    if (hasIncoming()) begin();
  });
  observer.observe(stage, { childList: true, subtree: true });
  if (hasIncoming()) begin();
  holdTimer = window.setTimeout(begin, HOLD_MS);
  watchTimer = window.setTimeout(finish, HOLD_MS + LEAVE_MS + SETTLE_MS + WATCHDOG_MS);

  const cancel = () => finish();
  releaseHandoff = cancel;
}

/** Ends an in-flight hand-off right now. Safe to call when nothing is running. */
export function settleNow(): void {
  releaseHandoff?.();
}

/**
 * One-shot settle-in, for the case where the outgoing DOM was already unmounted — which is what
 * happens if `Layout` keeps its `key={pathname}` and this component remounts on every route. The
 * page still arrives instead of appearing by teleport; only the give-way half is missing.
 */
export function settleIn(stage: HTMLElement, onRest?: () => void): Finish {
  if (!mayHandoff()) {
    onRest?.();
    return () => {};
  }
  stage.dataset.fxState = "entering";
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    window.clearTimeout(timer);
    stage.removeEventListener("animationend", onEnd);
    delete stage.dataset.fxState;
    onRest?.();
  };
  const onEnd = (e: AnimationEvent) => {
    if (e.target === stage && e.animationName === "fx-settle") finish();
  };
  stage.addEventListener("animationend", onEnd);
  const timer = window.setTimeout(finish, SETTLE_MS + WATCHDOG_MS);
  return finish;
}

/** ------------------------------------------------------------------ *
 * The shared-element morph
 * ------------------------------------------------------------------ */

export interface MorphRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface PendingMorph {
  id: string;
  /** The address the source was on — the destination must not be that same address. */
  path: string;
  rect: MorphRect;
  at: number;
}

const registry = new Map<string, HTMLElement>();

/**
 * The live layer from the last route commit.
 *
 * Every lookup is rooted here rather than at `document`, because during a hand-off the document
 * also contains the outgoing clone. The clone is a sibling of this node, never an ancestor, so
 * scoping to it cannot resolve into stale content even before its marks are stripped.
 */
let liveRoot: ParentNode | null = null;

/**
 * How long a snapshotted source stays believable.
 *
 * Tested at 2800 ms, to let a throttled phone's slow render still earn its flight: it bought
 * nothing worth the cost. The clone then mounted 1.5 s after the heading was already on screen,
 * which connects the tap to nothing — a glitch, not a hand-off. A page that cannot answer inside
 * 1.5 s shows its heading with the rest of the page, which is the designed fallback.
 */
const PENDING_TTL = 1500;

let pending: PendingMorph | null = null;
let currentPath = "";

function selectorFor(id: string): string {
  const escaped = typeof CSS !== "undefined" && CSS.escape ? CSS.escape(id) : id.replace(/["\\]/g, "");
  return `[data-morph="${escaped}"]`;
}

/**
 * Records the address the stage is now showing, so a source snapshotted on the click can be
 * attributed to the page it came from.
 *
 * It deliberately does not clear a pending morph: `morphFrom` runs on the click and this runs
 * after the navigation it caused, so clearing here would delete the only record of the card the
 * reader tapped. Expiry is the consumer's job — `takePendingMorph` refuses a snapshot aimed at
 * the address it is already on, and one that has gone stale.
 */
export function notePath(path: string): void {
  currentPath = path;
}

/**
 * Points the lookup at the live layer and warms the index with what is already mounted.
 *
 * The cache is an optimisation, not the source of truth: a card the reader reveals by answering
 * a question, or a heading that arrives with a lazy chunk, mounts long after this runs, and
 * `morphNode` queries the DOM for those. Clearing first is what stops a detached node from a
 * previous page winning a lookup on the new one.
 */
export function scanMorphEls(root: ParentNode | null): void {
  registry.clear();
  liveRoot = root;
  if (!root || typeof root.querySelectorAll !== "function") return;
  root.querySelectorAll<HTMLElement>("[data-morph]").forEach((el) => {
    const id = el.dataset.morph;
    if (id) registry.set(id, el);
  });
}

/** Registers one node explicitly, and returns the unregisterer. */
export function registerMorphEl(id: string, el: HTMLElement | null): () => void {
  if (!id) return () => {};
  if (el) registry.set(id, el);
  else registry.delete(id);
  return () => {
    if (registry.get(id) === el) registry.delete(id);
  };
}

/**
 * The live node for an id: cache first, then a query rooted at the live layer.
 *
 * Null means there is genuinely nothing to join, which is a normal outcome and never an error —
 * most navigations are not morphs, and most cards have no counterpart on the page they link to.
 */
export function morphNode(id: string): HTMLElement | null {
  const cached = registry.get(id);
  if (cached && cached.isConnected) return cached;
  if (!liveRoot || typeof liveRoot.querySelector !== "function") return null;
  const found = liveRoot.querySelector<HTMLElement>(selectorFor(id));
  if (!found) return null;
  registry.set(id, found);
  return found;
}

/**
 * The destination node, read from the DOM and written to no cache.
 *
 * A flight's target must be resolved here rather than through `morphNode`: that one is keyed by id
 * and answers from a cache first, and the card the reader just tapped carries the same id as the
 * heading it is flying to. Registering the source under the destination id hands the clone to the
 * wrong node — which is the same defect the click handler fixes by passing the clicked element.
 * Nothing observed here may persist, so nothing here persists.
 */
export function liveMorphNode(id: string): HTMLElement | null {
  if (!liveRoot || typeof liveRoot.querySelector !== "function") return null;
  const found = liveRoot.querySelector<HTMLElement>(selectorFor(id));
  return found && found.isConnected ? found : null;
}

/**
 * Snapshots a source card, on the click that leaves the page.
 *
 * Returns the rect it recorded, or null when there is nothing to morph — a card that is
 * hidden, scrolled away, or on a reader who asked for no motion. The caller never has to
 * branch on that: null means "navigate, and render the destination plainly".
 *
 * One slot, last click wins. A morph that is interrupted by another navigation is replaced
 * rather than queued, because a queued flight would land on a page the reader left behind.
 *
 * `source` is the element that was actually clicked. Pass it wherever an id can repeat on one page
 * (`/codes` lists the same guide under six different codes) — resolving by id alone would fly from
 * whichever duplicate the index happened to keep, not from the card in front of the reader.
 */
export function morphFrom(id: string, source?: HTMLElement | null): MorphRect | null {
  if (typeof document === "undefined" || !id) return null;
  if (!mayMorph()) return null;
  const el = source && source.isConnected ? source : morphNode(id);
  if (!el) return null;

  const r = el.getBoundingClientRect();
  if (!(r.width > 8) || !(r.height > 8)) return null; // collapsed, or `display: none`
  const vh = window.innerHeight || 1;
  const vw = window.innerWidth || 1;
  if (r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) return null; // not on screen

  const rect: MorphRect = { top: r.top, left: r.left, width: r.width, height: r.height };
  pending = { id, path: currentPath, rect, at: performance.now() };
  return rect;
}

/**
 * Reads the pending source for a destination route without consuming it.
 *
 * Not consuming is the point: the destination of a pre-rendered route is a lazy chunk, so it may
 * not be in the DOM at the moment the navigation commits, and a snapshot spent on that first
 * attempt would be lost for want of a few milliseconds.
 */
export function peekPendingMorph(destPath: string): PendingMorph | null {
  const p = pending;
  if (!p) return null;
  if (p.path === destPath) return null;
  if (performance.now() - p.at > PENDING_TTL) {
    pending = null;
    return null;
  }
  return p;
}

/** Spends the snapshot. Only a flight that actually measured a destination gets this far. */
export function takePendingMorph(destPath: string): PendingMorph | null {
  const p = peekPendingMorph(destPath);
  if (p) pending = null;
  return p;
}

export function clearPendingMorph(): void {
  pending = null;
}

/**
 * Calls `onFound` once the destination for `id` is in the live tree, then stops.
 *
 * The immediate check handles a page that was already in the bundle; the observer handles the
 * one that arrives when its chunk resolves. `ms` is the whole budget — past it the snapshot is
 * dropped and the heading simply appears with the rest of the page, which is the correct
 * fallback and the reason a morph is allowed to be optional in the first place.
 */
export function findMorphTarget(id: string, ms: number, onFound: (el: HTMLElement) => void): () => void {
  const now = liveMorphNode(id);
  if (now) {
    onFound(now);
    return () => {};
  }
  if (typeof MutationObserver !== "function" || !liveRoot) return () => {};

  let settled = false;
  const stop = () => {
    if (settled) return;
    settled = true;
    observer.disconnect();
    window.clearTimeout(timer);
  };
  const observer = new MutationObserver(() => {
    const el = liveMorphNode(id);
    if (!el) return;
    stop();
    onFound(el);
  });
  observer.observe(liveRoot as Node, { childList: true, subtree: true });
  const timer = window.setTimeout(stop, ms);
  return stop;
}

/** ------------------------------------------------------------------ *
 * The flight
 * ------------------------------------------------------------------ */

export interface Flight {
  /** Transform mapping the destination's box onto the source's, at 0 → 1. */
  from: string;
  opacityFrom: number;
  ms: number;
}

/**
 * The transform that puts a node laid out at `to` where `src` was.
 *
 * `transform-origin: 0 0` comes from `.fx-morph`, which is why the translate is a plain
 * corner delta and the scale a plain ratio. Returns null when the pair is already coincident
 * (a card that is effectively the heading's size in the same place) — animating that would be
 * motion for its own sake.
 */
export function flightTransform(src: MorphRect, to: MorphRect): string | null {
  const dx = src.left - to.left;
  const dy = src.top - to.top;
  const sx = to.width > 0 ? src.width / to.width : 1;
  const sy = to.height > 0 ? src.height / to.height : 1;
  if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && Math.abs(sx - 1) < 0.02 && Math.abs(sy - 1) < 0.02) {
    return null;
  }
  return `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
}

/**
 * Moves `el` from `from` to its own resting box. Transform only, always.
 *
 * WAAPI first because the compositor runs it: the destination page is busy mounting its
 * article, and a flight that depends on main-thread frames would stutter at exactly the
 * moment it is supposed to look effortless. `fill: "none"` so the element's resting style —
 * identity — wins the instant it ends; nothing here needs a filled state to look correct.
 *
 * The `damp()` fallback is for a host with no `animate()`. It rides the kernel's single rAF
 * rather than starting a loop of its own, and it converges to the same end point.
 */
export function fly(
  el: HTMLElement,
  from: string,
  ms: number,
  opacityFrom: number,
  onDone: () => void,
): () => void {
  if (typeof el.animate === "function") {
    const anim = el.animate(
      [
        { transform: from, opacity: opacityFrom },
        { transform: "none", opacity: 1 },
      ],
      { duration: ms, easing: "cubic-bezier(.22,.7,.2,1)", fill: "none" },
    );
    const done = () => {
      try {
        if (anim.playState !== "finished") anim.cancel();
      } catch {
        /* A cancelled animation throwing here is not worth a page. */
      }
      onDone();
    };
    anim.onfinish = done;
    anim.oncancel = done;
    /* `finished` is the promise form; either way `done` is idempotent by the caller's guard. */
    anim.finished.then(done).catch(() => {});
    return () => {
      try {
        anim.cancel();
      } catch {
        /* already settled */
      }
    };
  }

  let p = 0;
  let cancelled = false;
  const off = onFrame((_elapsed, dt) => {
    if (cancelled) return;
    /* damp() halves the remaining distance every `halfLife`; 1/6 of the run is the half-life. */
    p = damp(p, 1, ms / 6, dt);
    const k = 1 - p;
    const m = /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0\) scale\(([-\d.]+), ([-\d.]+)\)/.exec(from);
    if (!m || k < 0.004) {
      el.style.transform = "none";
      el.style.opacity = "";
      cancelled = true;
      off();
      onDone();
      return;
    }
    const x = Number(m[1]) * k;
    const y = Number(m[2]) * k;
    const sx = 1 + Number(m[3]) * k;
    const sy = 1 + Number(m[4]) * k;
    el.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
    el.style.opacity = String(1 - 0.45 * k);
  });
  return () => {
    cancelled = true;
    off();
  };
}
