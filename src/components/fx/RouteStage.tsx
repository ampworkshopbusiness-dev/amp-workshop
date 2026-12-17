/**
 * `RouteStage` — the wrapper that makes a route change a hand-off instead of a cut, and the
 * layer that carries a shared-element morph across it.
 *
 * Mount it around the routed subtree and nothing else has to know it exists:
 *
 *   <RouteStage>
 *     <Suspense fallback={…}><RouteTable pages={pages} /></Suspense>
 *   </RouteStage>
 *
 * It does two jobs.
 *
 * FIRST, it animates the swap: the outgoing content gives way (`fx-give-way`, ~110ms) and the
 * incoming content settles into place (`fx-settle`, ~190ms), both from the locked sheet. The
 * choreography lives in `src/lib/transitions.ts`; this file owns the two DOM nodes and the
 * decision of when to stay out of the way.
 *
 * SECOND, it tells the morph when it may measure. A clone that flies to a heading whose page is
 * still mid-settle lands a few pixels off, because the stage's own transform is baked into the
 * destination's `getBoundingClientRect()`. So the flight waits until the stage is at rest — or
 * runs at once, when there was no hand-off to wait for.
 *
 * ---------------------------------------------------------------------------
 * Author API for the morph — attributes, no context plumbing
 * ---------------------------------------------------------------------------
 *
 * Source card, on `/diagnose` (the `Link`s in `components/DiagnoseFlow.tsx`):
 *
 *   <Link to={`/guide/${x.slug}`} data-morph={x.slug} onClick={() => morphFrom(x.slug)}>
 *
 * Destination heading, on `/guide/:slug` (`pages/Guide.tsx`) — no import, no hook, no wrapper:
 *
 *   <h1 className="t-h1 rd-h1" data-morph={symptom.slug}>{symptom.guideTitle}</h1>
 *
 * One id, written twice. Miss either end, or arrive on a phone that should not be animating,
 * and the destination renders as an ordinary heading: there is no half-state to clean up,
 * because the only state is a snapshot that expires.
 *
 * Ids are an address on the destination page only. A source page may carry the same id more than
 * once — `/codes` lists one guide under six codes — so both ends of the flight resolve the way
 * this file does: the source from the node that was clicked, the destination from the live tree,
 * never from a cache keyed by a name that is not unique.
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { pageForPath } from "../../routes";
import {
  clearPendingMorph,
  findMorphTarget,
  flightTransform,
  fly,
  handoff,
  liveMorphNode,
  mayHandoff,
  mayMorph,
  MORPH_MS,
  morphFrom,
  notePath,
  peekPendingMorph,
  scanMorphEls,
  settleIn,
  settleNow,
  takePendingMorph,
  useRouteIdentity,
} from "../../lib/transitions";
import type { MorphRect } from "../../lib/transitions";

/**
 * The last address any `RouteStage` committed.
 *
 * Module-level so it survives a remount of the whole subtree: if `Layout` keeps its
 * `<main key={pathname}>`, every navigation destroys this component and builds another, and a
 * fresh instance has to be able to tell "first paint of the session" from "the reader just
 * navigated". Boot stays a cut; a navigation still gets the settle half.
 */
let settledPath: string | null = null;

/** Set by a cleanup that started a hand-off, so the matching mount does not animate twice. */
let handoffed = false;

/** Addresses this tab has already asked the router about, so intent does not re-fire per pixel. */
const warmed = new Set<string>();

export function RouteStage({ children }: { children: ReactNode }) {
  const { pathKey, pop, hash } = useRouteIdentity();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef<HTMLDivElement | null>(null);

  /*
   * Written during render, read from a cleanup. `renderedPath` answers "has a newer route been
   * rendered yet?" — the only reliable way to tell a route change apart from an unmount, since
   * both run the same cleanup. `incoming` exists for the same reason: the `pop` and `hash`
   * captured by a cleanup's closure describe the navigation that *arrived* at the outgoing page,
   * not the one now being left for.
   */
  const renderedPath = useRef(pathKey);
  const incoming = useRef({ pop, hash });
  renderedPath.current = pathKey;
  incoming.current = { pop, hash };

  /** False while the stage holds a running animation, so the morph knows to wait. */
  const [atRest, setAtRest] = useState(true);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const owned = pathKey; // the address this effect belongs to
    /*
     * The node this route committed, captured while it is still the one on screen. The inner
     * `div` is keyed by `pathKey`, so a navigation deletes it during the mutation phase — before
     * this cleanup runs — and by then `liveRef.current` is the *incoming* node, empty. Reading the
     * ref in the cleanup is why the crossfade never fired: there was nothing to clone, so every
     * route change took the cut branch. The detached node is still a complete picture of the page
     * being left, and the ghost is re-attached to the stage, so it lays out again.
     */
    const mine = liveRef.current;
    if (!stage) return;

    notePath(owned);
    const previous = settledPath;
    settledPath = owned;

    /*
     * A fresh instance whose address differs from the last committed one was created *by* a
     * navigation rather than by a page load — the `<main key>` case, where the outgoing DOM is
     * already gone and only the incoming half is available. Same-address replays (StrictMode's
     * mount → unmount → mount, a content bump) match and stay a cut.
     */
    const ran = handoffed;
    handoffed = false;
    if (!ran && previous !== null && previous !== owned && !pop && mayHandoff()) {
      setAtRest(false);
      settleIn(stage, () => setAtRest(true));
    }

    /* Refreshed from the live tree only, so the morph can never resolve into the ghost. */
    scanMorphEls(liveRef.current ?? stage);

    return () => {
      /*
       * No newer render ⇒ this is an unmount, not a navigation, and there is no incoming page to
       * hand off to. Drop any in-flight work and stop.
       */
      if (renderedPath.current === owned) {
        settleNow();
        return;
      }
      const live = mine;
      if (!live || !live.firstChild || incoming.current.pop || !mayMorph()) {
        /* Back/forward, an outgoing node with nothing in it, or a reader who asked for no
         * motion: a cut. A morph aimed at that navigation is just as disorienting, so it goes too. */
        clearPendingMorph();
        return;
      }
      if (!mayHandoff()) {
        /* A lean device — which is every phone, because `tier()` calls anything under 700px
         * "lean" — cuts instead of crossfading but keeps the heading flight. Dropping only the
         * give-way leaves `atRest` untouched, so the morph's own effect still runs on schedule. */
        return;
      }

      /*
       * Scroll, once, before the paint. Committing the incoming page already shortened the
       * document, so the browser may have clamped the reader to some arbitrary depth in it, and
       * the ghost — anchored to the top of the stage — only reads as "the page you were on" if
       * the viewport is at the top of both. Layout's own `scrollTo(0)` runs in a passive effect,
       * after the first painted frame; doing it here means the give-way and the settle are both
       * witnessed from the incoming page's beginning. A fragment asks to be somewhere else, and
       * a back/forward restore is the reader's own position, so neither is touched.
       */
      /* `rect.top < 0` is the stage's own box having scrolled out above — i.e. the reader is
       * inside the outgoing page, not at its top. Viewport-relative, so no scroll maths. */
      if (!incoming.current.hash && stage.getBoundingClientRect().top < 0) {
        window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
      }

      setAtRest(false);
      handoffed = true;
      handoff({ stage, live, onRest: () => setAtRest(true) });
    };
  }, [pathKey]);

  /*
   * Warm the destination chunk while the pointer is still on the link.
   *
   * Every page is a lazy chunk, so a first visit spends its fetch inside the hand-off: the stage
   * holds the outgoing frame for as long as it is allowed and then cuts, and a morph aimed at that
   * page has no heading to land on. Hover and keyboard focus are honest intent, `pageForPath`
   * answers `notFound` for anything the router would not render (so stray links and files are
   * never downloaded), and a dynamic import resolves from the module map once it is there, so the
   * second hover on the same link costs a Set lookup. Imported inside the handler rather than at
   * the top of the file so that App → RouteStage → App never becomes a module cycle.
   */
  useEffect(() => {
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    const want = (event: Event) => {
      const link = (event.target as Element | null)?.closest("a[href]");
      if (!link) return;
      const href = link.getAttribute("href");
      if (!href || !href.startsWith("/") || warmed.has(href)) return;
      warmed.add(href);
      if (pageForPath(href) === "notFound") return;
      void import("../../App")
        .then((m) => m.loadPage(href))
        .catch(() => null);
    };
    document.addEventListener("pointerover", want, { passive: true });
    document.addEventListener("focusin", want);
    return () => {
      document.removeEventListener("pointerover", want);
      document.removeEventListener("focusin", want);
    };
  }, []);

  return (
    <div className="fx-stage" ref={stageRef}>
      {/*
        `key={pathKey}` carries on exactly what `<main key={pathname}>` was doing: the page
        rebuilds per route, so its state resets and its reveals re-arm. Moving the key onto this
        layer is what lets the wrapper survive a navigation long enough to animate both halves of
        it. The wrapper owns no animation of its own — the sheet reaches it through `data-fx-state`.
      */}
      <div className="fx-route" key={pathKey} ref={liveRef}>
        {children}
      </div>
      <MorphLayer pathKey={pathKey} atRest={atRest} stageRef={stageRef} hash={hash} />
    </div>
  );
}

interface Flight {
  id: string;
  /** The address the clone belongs to, so a navigation mid-flight can end it. */
  path: string;
  src: MorphRect;
  dst: MorphRect;
}

/**
 * The shared-element flight: one `.fx-morph` node, from the card the reader tapped to the
 * heading it became, then removed.
 *
 * Portalled to `document.body` because every other position in the tree sits inside the stage,
 * and the stage is transformed for ~300ms of every hand-off — a `position: fixed` descendant of
 * a transformed ancestor is fixed relative to that ancestor, which would land the clone in the
 * wrong place and scale it with the settle. As a direct child of `body`, its viewport coordinates
 * are honest.
 */
function MorphLayer({
  pathKey,
  atRest,
  stageRef,
  hash,
}: {
  pathKey: string;
  atRest: boolean;
  stageRef: React.RefObject<HTMLDivElement | null>;
  hash: boolean;
}) {
  const [flight, setFlight] = useState<Flight | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);

  /*
   * Wait for the destination, then fly to it.
   *
   * Every route here is a lazy chunk, so the heading usually does not exist yet when the
   * navigation commits. `findMorphTarget` covers both the warm case and the one that lands a few
   * hundred milliseconds later, and nothing is spent until the geometry checks out — which is
   * what keeps a slow guide from losing its morph to a race, and a dead one from firing a clone
   * at a page that never arrived.
   */
  useEffect(() => {
    if (!atRest || flight) return;
    /* The attribute is the animation's real state; `atRest` is React's view of it. Both, because
     * a content bump can run this effect with the sheet still mid-flight. */
    const stage = stageRef.current;
    if (!stage || stage.dataset.fxState) return;
    const pending = peekPendingMorph(pathKey);
    if (!pending) return;
    if (!mayMorph() || hash) {
      clearPendingMorph(); // motion off, hidden tab, or an anchored target
      return;
    }

    const launch = (node: HTMLElement) => {
      const r = node.getBoundingClientRect();
      const dst: MorphRect = { top: r.top, left: r.left, width: r.width, height: r.height };
      const vh = window.innerHeight || 1;
      if (!(dst.width > 8) || !(dst.height > 8)) return; // collapsed, or styles not there yet
      if (dst.top > vh || dst.top < -dst.height) return; // the reader is not looking at it
      if (!flightTransform(pending.rect, dst)) return; // coincident: motion that says nothing
      if (takePendingMorph(pathKey) !== pending) return; // spent by a newer attempt
      setFlight({ id: pending.id, path: pathKey, src: pending.rect, dst });
    };

    return findMorphTarget(pending.id, MORPH_MS * 6, launch);
  }, [atRest, pathKey, flight, hash, stageRef]);

  useEffect(() => {
    if (!flight) return;
    /* A navigation started mid-flight ends this one: the clone belongs to a page being left. */
    if (flight.path !== pathKey) {
      setFlight(null);
      return;
    }
    const host = hostRef.current;
    const node = liveMorphNode(flight.id);
    if (!host || !node) {
      setFlight(null);
      return;
    }

    /*
     * The clone is of the DESTINATION, not of the card that was tapped. That one choice is what
     * keeps it honest: the flying object always carries the wording the reader will be left with,
     * so an edited heading, a late overlay from the content graph, or a slug that resolved to a
     * different symptom cannot put a stale string in the air. The source contributes a rectangle
     * and nothing else.
     */
    const clone = node.cloneNode(true) as HTMLElement;
    clone.removeAttribute("data-morph");
    clone.querySelectorAll<HTMLElement>("[data-morph]").forEach((n) => n.removeAttribute("data-morph"));
    host.replaceChildren(clone);

    const from = flightTransform(flight.src, flight.dst);
    if (!from) {
      host.replaceChildren();
      setFlight(null);
      return;
    }

    let stop: (() => void) | null = null;
    let closed = false;
    const done = () => {
      if (closed) return;
      closed = true;
      window.clearTimeout(watchdog);
      document.removeEventListener("visibilitychange", onHide);
      stop?.();
      /* Empty the host, then let the unmounting portal take the node with it. */
      host.replaceChildren();
      setFlight(null);
    };
    /* Nobody is watching a hidden tab; end rather than strand a clone in one. */
    const onHide = () => {
      if (document.hidden) done();
    };
    stop = fly(host, from, MORPH_MS, 0.6, done);
    const watchdog = window.setTimeout(done, MORPH_MS + 600);
    document.addEventListener("visibilitychange", onHide);
    return done;
  }, [flight, pathKey]);

  if (!flight) return null;

  /*
   * Geometry is written once, from the destination's resting box, and never animated: the flight
   * touches `transform` and `opacity` only, which is the whole of law one. `.fx-morph` already
   * carries `pointer-events: none`, and the inline copy is there so a tap can never be eaten by
   * a clone even if this sheet loads after the other one.
   */
  return createPortal(
    <div
      ref={hostRef}
      className="fx-morph"
      aria-hidden="true"
      style={{
        top: `${flight.dst.top}px`,
        left: `${flight.dst.left}px`,
        width: `${flight.dst.width}px`,
        height: `${flight.dst.height}px`,
        transformOrigin: "0 0",
        pointerEvents: "none",
      }}
    />,
    document.body,
  );
}

/**
 * The spreadable form of the source tag, for a card list where writing the handler inline twice
 * is noise: `{...morphSource(x.slug)}` on the `Link`.
 *
 * It hands `morphFrom` the node that was clicked rather than letting the id resolve on its own,
 * because the same guide can be linked from several places on one page.
 */
export function morphSource(id: string) {
  return {
    "data-morph": id,
    onClick: (e: { currentTarget: EventTarget | null }) => morphFrom(id, e.currentTarget as HTMLElement | null),
  };
}
