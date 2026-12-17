/**
 * Depth — the parallax driver the rest of the site mounts.
 *
 * The page is a set of flat plates today. Giving it layers is a solved problem with a
 * specific failure mode: every component that wants depth takes its own `pointermove`, its own
 * `requestAnimationFrame`, its own opinion about easing, and the page ends up with six loops
 * doing the same arithmetic and a depth that reads as the whole document swimming. So this file
 * owns the arithmetic and nothing else. It reads the shared pointer and scroll from
 * `src/lib/motion.ts`, damps them once, and writes *numbers* onto the element as custom
 * properties.
 *
 * What it deliberately does not do is write `transform`. That is the whole design:
 * `src/styles/fx.css` carries `.fx-depth` and `.fx-tilt`, which read `--fx-px`, `--fx-py`,
 * `--fx-kx`, `--fx-ky` and `--fx-lift`, so how far a plate throws is a stylesheet value. Turning
 * the site's depth down is one edit in one file, not a hunt for magic numbers across fifteen
 * components. Two consequences worth stating plainly:
 *
 *   1. A plate with no `--fx-kx` anywhere moves by 1px. That is the safe default — nothing can
 *      be launched off the page by forgetting to tune it — and it is why `DepthGroup` takes a
 *      `dist` prop: one number at the mount point, inherited by every layer beneath it.
 *   2. Nothing here depends on the JS having run. Pre-rendered HTML carries no `--fx-*`
 *      properties at all, so `.fx-depth` resolves to its `var(…, 0)` fallbacks and every plate
 *      sits exactly where the sheet says. Law three: still equals complete.
 *
 * Three more responsibilities:
 *
 * STOPPING. One `IntersectionObserver` per stack. When the stack leaves the viewport the
 * subscriptions are *released*, not merely idle — the kernel's rAF self-cancellation does not
 * help, because `onPointer`/`onScroll` keep their listeners attached while subscribed. And while
 * the stack is on screen but nobody is moving, the driver sleeps after ~300ms of settled frames
 * and wakes on the next pointer, scroll or resize event. This is a site people open at a
 * workbench on a phone with 9% battery.
 *
 * CLAMPING. The pointer signal is `-1..1` by construction, the scroll phase is clamped to
 * `-1..1`, `--fx-sy` is clamped to `--fx-dist` (18px), and every written value passes through
 * `limit`. A 400px-per-frame flick cannot fling a plate out of its frame.
 *
 * TIERING. `tier() === "still"` means no driver is ever built. `"lean"` means no pointer path at
 * all — `hasFinePointer()` is false on a phone anyway, so a cursor that does not exist is never
 * sampled — with scroll-only depth as the graceful fallback at 60% throw.
 *
 * Nothing at module scope touches `document` or `window`: `scripts/prerender.mjs` evaluates this
 * file in Node for every route and exits 1 on a stray DOM read.
 */
import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  damp,
  dampVec,
  hasFinePointer,
  onFrame,
  onPointer,
  onScroll,
  tier,
  vec3,
  type Pointer,
  type ScrollState,
  type Vec3,
} from "./motion";

/* ------------------------------------------------------------------ *
 * The numbers, and why they are these.
 * ------------------------------------------------------------------ */

/** Mirrors `--fx-dist` in `fx.css`: the farthest a plate may be thrown by a scroll. */
const DIST_PX = 18;
/**
 * Half-lives read the site's own clocks rather than inventing new ones.
 *
 * `--amp-fast` (130ms) for the pointer, because a *lagging* plate is what reads as distance — a
 * layer that tracks the cursor 1:1 reads as a sticker on the glass — and 130ms puts the 90%
 * point near `--amp-slow`. `--amp-base` (190ms) for scroll, which arrives already smoothed and
 * would otherwise swim during a flick. `Tilt` attacks at half of `--amp-fast` (65ms: a card you
 * are pointing at should answer now) and releases at `--amp-base`, so leaving reads as settling.
 */
const HL_POINTER = 130;
const HL_SCROLL = 190;
const HL_TILT = 65;
const HL_TILT_RELEASE = 190;
/** Settled frames before a continuous driver releases the clock: ~300ms at 60Hz. */
const IDLE_FRAMES = 18;
/** A `lean` device gets 60% of the throw: the effect survives, the compositor bill is lower. */
const LEAN_SCALE = 0.6;
/** Ceiling on any single weight, so a typo cannot launch a layer off the page. */
const MAX_WEIGHT = 4;
/**
 * `fx.css`'s `.fx-tilt` turns `--fx-px` at 3deg per unit. The only way to ask for `max` degrees
 * without writing a transform in script is to scale the unitless signal by `max / 3`, which is
 * what `tiltWeight` does — the degrees-per-unit stays the sheet's number.
 */
const TILT_DEG_PER_UNIT = 3;

const NOOP = () => {};

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/** Three decimals is a tenth of a pixel at the sheet's largest sane multiplier. */
function fmt(v: number): string {
  return String(Math.round(v * 1000) / 1000);
}

/* ------------------------------------------------------------------ *
 * Public shapes.
 * ------------------------------------------------------------------ */

/**
 * `viewport` — the cursor's position on the screen drives the plate. Right for a background:
 * the stage leans as one object, which is what a distant skyline does.
 * `element` — the cursor's position *inside* the element drives it. Right for a card, where the
 * reader is pointing at that card and expects that card to answer.
 */
export type DepthSpace = "viewport" | "element";

/** Per-plate weights: fractions of the stack's one damped signal. */
export interface DepthWeights {
  /** Pointer-x weight, normally -1..1. Negative leans against the rest of the stack. */
  kx?: number;
  /** Pointer-y weight, normally -1..1. */
  ky?: number;
  /** How much of the scroll phase folds into `--fx-py`. 0 = pointer only. */
  scroll?: number;
}

export interface DepthOptions extends DepthWeights {
  /**
   * Depth in px, written as `--fx-kx`/`--fx-ky` on the host and inherited by its plates. Omit it
   * and the sheet owns the distance — the preferred answer, since then one file tunes the site.
   */
  dist?: number;
  /** Separate vertical throw. Defaults to `dist`. */
  distY?: number;
  /** Ceiling on `--fx-sy` in px. Defaults to `--fx-dist` (18px). */
  maxScroll?: number;
  /** Write `--fx-sy` at all. Default true. */
  sy?: boolean;
  /** Distance in px ramped into `--fx-lift` while a `gated` driver is engaged. */
  lift?: number;
  /** Clamp on the written `--fx-px`/`--fx-py`. Defaults to the largest |weight|, so nothing a
   *  caller asked for is clipped, and never below 1. */
  limit?: number;
  /** Pointer half-life in ms. */
  halfLife?: number;
  /** Scroll half-life in ms. */
  halfLifeScroll?: number;
  /** Set false for a stack that must never follow the cursor. Default true. */
  pointer?: boolean;
  space?: DepthSpace;
  /**
   * Hover gate: parked until `engage(true)`, damped back to exactly flat on `engage(false)`,
   * then released. `Tilt` runs this way so a page of cards costs nothing between hovers.
   */
  gated?: boolean;
  /**
   * Set false to build no driver at all. `DepthLayer` needs it: inside a `DepthGroup` the group's
   * single integrator already owns the element, and a second driver would fight it for `--fx-px`.
   */
  enabled?: boolean;
  /** How far outside the viewport a stack still counts as seen. Default `160px 0px`. */
  rootMargin?: string;
}

export interface ParallaxLayer extends DepthWeights {
  /** Null is allowed and skipped, so a ref that has not attached yet cannot throw. */
  el: HTMLElement | null;
  /** This plate's own px depth, overriding the stack's inherited `--fx-kx`. */
  kxPx?: number;
  /** Defaults to `kxPx`. */
  kyPx?: number;
}

/** What a caller holds: a stable handle onto a driver that may or may not exist. */
export interface DepthHandle {
  /** Engage or release a `gated` driver. No-op on a continuous one. */
  engage(on: boolean): void;
  /** Park at flat and release, immediately. */
  reset(): void;
  /** Add a plate to this stack. Returns the remover. */
  addLayer(layer: ParallaxLayer): () => void;
  /** False when the policy or the device refused — callers may skip their own listeners. */
  live(): boolean;
}

interface Driver extends DepthHandle {
  dispose(): void;
}

const DEAD: Driver = {
  engage: NOOP,
  reset: NOOP,
  addLayer: () => NOOP,
  live: () => false,
  dispose: NOOP,
};

interface LiveLayer {
  el: HTMLElement;
  kx: number;
  ky: number;
  scroll: number;
  kxPx: number | null;
  kyPx: number | null;
  /** Last written strings, so a settled frame writes nothing at all. */
  px: string;
  py: string;
}

interface Spec {
  kx: number;
  ky: number;
  scroll: number;
  dist: number | null;
  distY: number | null;
  maxScroll: number;
  sy: boolean;
  lift: number;
  limit: number;
  hlPointer: number;
  hlRelease: number;
  hlScroll: number;
  pointer: boolean;
  readScroll: boolean;
  gated: boolean;
  space: DepthSpace;
  rootMargin: string;
}

function weight(v: number | undefined, fallback: number): number {
  return clamp(v ?? fallback, -MAX_WEIGHT, MAX_WEIGHT);
}

/* ------------------------------------------------------------------ *
 * The engine. One per stack; every plate in the stack shares its integrator.
 * ------------------------------------------------------------------ */

function createDriver(host: HTMLElement, opts: DepthOptions): Driver {
  const power = tier();
  if (power === "still") return DEAD;
  const scale = power === "lean" ? LEAN_SCALE : 1;
  const gated = opts.gated === true;
  const space: DepthSpace = opts.space ?? "viewport";

  /*
   * The pointer path needs both answers. `tier()` says this device may spend, and
   * `hasFinePointer()` says there is a cursor to follow — on a phone that is false, so no
   * pointer listener is ever attached and scroll-only depth is what runs. A gated driver is
   * hover by definition, so with no fine pointer there is nothing for it to do at all.
   */
  const pointerLive = opts.pointer !== false && power === "full" && hasFinePointer();
  const scrollLive = gated ? false : (opts.scroll ?? 0) !== 0 || opts.sy !== false;
  if (gated ? !pointerLive : !pointerLive && !scrollLive) return DEAD;

  const kx = weight(opts.kx, 1) * scale;
  const ky = weight(opts.ky, 1) * scale;
  const scroll = weight(opts.scroll, 0) * scale;
  const dist = opts.dist == null ? null : opts.dist * scale;
  const dY = opts.distY ?? opts.dist;

  const o: Spec = {
    kx,
    ky,
    scroll,
    dist,
    distY: dY == null ? null : dY * scale,
    maxScroll: (opts.maxScroll ?? DIST_PX) * scale,
    sy: gated ? false : opts.sy !== false,
    lift: (opts.lift ?? 0) * scale,
    limit: Math.max(1, Math.abs(kx), Math.abs(ky), Math.abs(scroll), opts.limit ?? 0),
    hlPointer: gated ? HL_TILT : (opts.halfLife ?? HL_POINTER),
    hlRelease: gated ? HL_TILT_RELEASE : (opts.halfLife ?? HL_POINTER),
    hlScroll: gated ? HL_TILT_RELEASE : (opts.halfLifeScroll ?? HL_SCROLL),
    pointer: pointerLive,
    /* Element space needs the live scroll position to correct its cached box while the reader
     * hovers and scrolls at the same time. */
    readScroll: scrollLive || space === "element",
    gated,
    space,
    rootMargin: opts.rootMargin ?? "160px 0px",
  };

  /** Damped pointer signal, `-1..1` before weights. `z` is unused: the third axis the kernel
   *  damps would be the scroll phase, which wants a different half-life. */
  const ptr: Vec3 = vec3(0, 0, 0);
  const target = { x: 0, y: 0, z: 0 };
  /** Scroll phase, or — gated — the 0..1 engage ramp that carries `--fx-lift`. */
  let phase = 0;

  const self: LiveLayer = {
    el: host,
    kx: o.kx,
    ky: o.ky,
    scroll: o.scroll,
    kxPx: o.dist,
    kyPx: o.distY,
    px: "",
    py: "",
  };
  const layers: LiveLayer[] = [self];

  /* The kernel hands out one mutable `ScrollState` and calls the subscriber once, not per frame;
   * keeping the reference is what makes it live, and our own frame callback reads it. */
  let scrollState: ScrollState | null = null;
  const box = { top: 0, height: 0, width: 0, cx: 0, cy: 0, inner: 1, at: 0 };

  let visible = false;
  let engaged = !gated;
  let awake = false;
  let gone = false;
  let idle = 0;
  let offs: (() => void)[] = [];
  let lastSy = "";
  let lastLift = "";

  function measure(): void {
    const r = host.getBoundingClientRect();
    const y = window.scrollY || document.documentElement.scrollTop || 0;
    box.top = r.top + y;
    box.height = r.height;
    box.width = r.width;
    box.cx = r.left + r.width / 2;
    box.cy = r.top + r.height / 2;
    box.inner = window.innerHeight || 1;
    box.at = y;
  }

  function readPointer(pt: Pointer): void {
    if (!pt.active) return;
    if (o.space === "element") {
      /* The box was measured at `box.at`; the page has moved since, and correcting the cached
       * centre is cheaper than a layout read inside a frame. */
      const drift = (scrollState ? scrollState.y : box.at) - box.at;
      const hw = box.width / 2 || 1;
      const hh = box.height / 2 || 1;
      target.x = clamp((pt.px - box.cx) / hw, -1, 1);
      target.y = clamp((pt.py - (box.cy - drift)) / hh, -1, 1);
      return;
    }
    target.x = clamp(pt.x, -1, 1);
    target.y = clamp(pt.y, -1, 1);
  }

  function writeLayer(l: LiveLayer): void {
    const x = fmt(clamp(ptr.x * l.kx, -o.limit, o.limit));
    const y = fmt(clamp(ptr.y * l.ky + phase * l.scroll, -o.limit, o.limit));
    if (x !== l.px) {
      l.px = x;
      l.el.style.setProperty("--fx-px", x);
    }
    if (y !== l.py) {
      l.py = y;
      l.el.style.setProperty("--fx-py", y);
    }
  }

  /**
   * The px distance, if this stack was given one. Omit it and `fx.css` keeps the authority:
   * `.fx-depth` reads `var(--fx-kx, 1px)` from whatever the sheet says.
   */
  function applyDist(l: LiveLayer): void {
    if (l.kxPx != null) l.el.style.setProperty("--fx-kx", `${fmt(l.kxPx)}px`);
    if (l.kyPx != null) l.el.style.setProperty("--fx-ky", `${fmt(l.kyPx)}px`);
  }

  applyDist(self);

  function write(): void {
    for (const l of layers) writeLayer(l);
    if (o.gated) {
      if (o.lift > 0) {
        const v = fmt(clamp(phase * o.lift, 0, o.lift));
        if (v !== lastLift) {
          lastLift = v;
          host.style.setProperty("--fx-lift", v);
        }
      }
      return;
    }
    if (o.sy) {
      const px = fmt(clamp(phase, -1, 1) * o.maxScroll);
      if (px !== lastSy) {
        lastSy = px;
        host.style.setProperty("--fx-sy", `${px}px`);
      }
    }
  }

  function settled(): boolean {
    return ptr.x === target.x && ptr.y === target.y && phase === target.z;
  }

  /** Back to exactly what the pre-rendered markup looked like: no vars, so no transform. */
  function park(): void {
    for (const l of layers) {
      l.px = "";
      l.py = "";
      l.el.style.removeProperty("--fx-px");
      l.el.style.removeProperty("--fx-py");
    }
    lastSy = "";
    lastLift = "";
    host.style.removeProperty("--fx-sy");
    host.style.removeProperty("--fx-lift");
    ptr.x = 0;
    ptr.y = 0;
    phase = 0;
    target.x = 0;
    target.y = 0;
    target.z = 0;
    idle = 0;
  }

  function stopWake(): void {
    window.removeEventListener("pointermove", wakeEvent);
    window.removeEventListener("scroll", wakeEvent);
    window.removeEventListener("resize", wakeEvent);
  }

  /** Three passive listeners that do nothing but restart the clock, and only while asleep. */
  function startWake(): void {
    window.addEventListener("pointermove", wakeEvent, { passive: true });
    window.addEventListener("scroll", wakeEvent, { passive: true });
    window.addEventListener("resize", wakeEvent, { passive: true });
  }

  function wakeEvent(): void {
    if (!awake && visible && engaged) wake();
  }

  function wake(): void {
    if (gone || awake || !visible) return;
    stopWake();
    awake = true;
    idle = 0;
    measure();
    const list: (() => void)[] = [];
    /* Registration order is frame order: scroll sample, pointer sample, then our integrator, so
     * what gets damped this frame is what the browser just produced. */
    if (o.readScroll) list.push(onScroll((s) => (scrollState = s)));
    if (o.pointer) list.push(onPointer(readPointer));
    list.push(onFrame(tick));
    offs = list;
  }

  /** Releases the kernel subscriptions. Continuous drivers keep a cheap wake listener; a gated
   *  one keeps none, because its next `pointerenter` is the wake signal. */
  function sleep(): void {
    if (!awake) return;
    awake = false;
    for (const off of offs) off();
    offs = [];
    if (!o.gated && !gone) startWake();
  }

  function tick(_elapsed: number, dt: number): void {
    if (scrollState && !o.gated) {
      const center = box.top + box.height / 2;
      const span = (box.inner / 2 + box.height / 2) || 1;
      target.z = clamp((scrollState.y + box.inner / 2 - center) / span, -1, 1);
    }
    if (o.gated) target.z = engaged ? 1 : 0;

    /* Attack and release are different half-lives on purpose: a card answers quickly and lets go
     * slowly, which is the difference between settling and snapping. */
    dampVec(ptr, target.x, target.y, 0, engaged || !o.gated ? o.hlPointer : o.hlRelease, dt);
    phase = damp(phase, target.z, o.hlScroll, dt);
    write();

    if (o.gated) {
      if (!engaged && settled()) {
        park();
        sleep();
      }
      return;
    }
    if (settled()) {
      if (++idle > IDLE_FRAMES) sleep();
    } else {
      idle = 0;
    }
  }

  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== "undefined") {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        visible = entry.isIntersecting;
        if (visible) {
          wake();
          return;
        }
        /* Off screen: stop the loop and take the values with it, so coming back finds the stack
         * flat rather than leaning at wherever the cursor was three sections ago. */
        engaged = !o.gated;
        sleep();
        stopWake();
        park();
      },
      { rootMargin: o.rootMargin, threshold: [0, 0.01] },
    );
    io.observe(host);
    /* The first callback is asynchronous; a stack already on screen should not wait for it. */
    visible = true;
    wake();
  } else {
    visible = true;
    wake();
  }

  return {
    engage(on: boolean): void {
      if (gone || !o.gated || on === engaged) return;
      engaged = on;
      wake();
    },
    reset(): void {
      engaged = false;
      sleep();
      stopWake();
      park();
    },
    addLayer(layer: ParallaxLayer): () => void {
      const el = layer.el;
      if (!el || gone) return NOOP;
      const kxPx = layer.kxPx == null ? null : layer.kxPx * scale;
      const yPx = layer.kyPx ?? layer.kxPx;
      const live: LiveLayer = {
        el,
        kx: weight(layer.kx, o.kx),
        ky: weight(layer.ky, o.ky),
        scroll: weight(layer.scroll, o.scroll),
        kxPx,
        kyPx: yPx == null ? null : yPx * scale,
        px: "",
        py: "",
      };
      applyDist(live);
      layers.push(live);
      /* One immediate write, so a plate added after the driver settled does not appear
       * un-shifted until the cursor moves again. */
      writeLayer(live);
      return () => {
        const i = layers.indexOf(live);
        if (i >= 0) layers.splice(i, 1);
        el.style.removeProperty("--fx-px");
        el.style.removeProperty("--fx-py");
        if (live.kxPx != null) el.style.removeProperty("--fx-kx");
        if (live.kyPx != null) el.style.removeProperty("--fx-ky");
      };
    },
    live(): boolean {
      return !gone;
    },
    dispose(): void {
      gone = true;
      sleep();
      stopWake();
      io?.disconnect();
      io = null;
      park();
      if (o.dist != null) host.style.removeProperty("--fx-kx");
      if (o.distY != null) host.style.removeProperty("--fx-ky");
      for (const l of layers) {
        if (l.kxPx != null) l.el.style.removeProperty("--fx-kx");
        if (l.kyPx != null) l.el.style.removeProperty("--fx-ky");
      }
      layers.length = 1;
    },
  };
}

/* ------------------------------------------------------------------ *
 * Hooks.
 * ------------------------------------------------------------------ */

function useDriver<T extends HTMLElement>(ref: RefObject<T | null>, opts: DepthOptions): Driver {
  const current = useRef<Driver>(DEAD);
  /* Options are structural — read once, when the driver is built. Plate weights live in the
   * layer objects the caller holds, and those do update on re-render. */
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const proxy = useProxy(current);
  /* Building the driver is a mount-time decision, but not a permanent one: a plate can gain or lose
   * an ancestor group without remounting, and two drivers on one element fight over `--fx-px`. */
  const enabled = opts.enabled !== false;
  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const created = createDriver(el, optsRef.current);
    current.current = created;
    return () => {
      current.current = DEAD;
      created.dispose();
    };
    /* `ref` is a stable box and the element inside it is fixed for the life of the mount, so the
     * driver is rebuilt only when the mount decision itself changes. */
  }, [ref, enabled]);
  return proxy;
}

/** A handle whose identity never changes, so it is safe to put in a context. */
function useProxy(ref: RefObject<Driver>): Driver {
  return useMemo<Driver>(
    () => ({
      engage: (on) => ref.current.engage(on),
      reset: () => ref.current.reset(),
      addLayer: (layer) => ref.current.addLayer(layer),
      live: () => ref.current.live(),
      dispose: () => ref.current.dispose(),
    }),
    [ref],
  );
}

/**
 * Attaches depth to one element.
 *
 * Writes `--fx-px` / `--fx-py` (unitless, clamped by `limit` — `-1..1` for ordinary depth
 * weights) and, unless `sy: false`, `--fx-sy` (a px length clamped to `maxScroll`, default
 * `--fx-dist`). Never writes `transform`: `.fx-depth` in `fx.css` turns those numbers into a
 * `translate3d`. Returns a stable handle whose `live()` is false when the policy or the device
 * refused, so a caller can skip attaching its own listeners.
 */
export function useDepth<T extends HTMLElement>(
  ref: RefObject<T | null>,
  opts: DepthOptions = {},
): DepthHandle {
  return useDriver(ref, opts);
}

/**
 * Attaches depth to a stack of plates, background moving less than foreground.
 *
 * `ref` is the bounded container: the one element the `IntersectionObserver` watches, and the
 * thing that carries `--fx-sy`. Each layer gets its own `--fx-px`/`--fx-py` weighted by
 * `kx`/`ky`, with `scroll` folding the element's travel through the viewport into `--fx-py`.
 * All of them are driven by one shared integrator, so plates cannot drift out of phase with
 * each other, and re-rendering with new weights or new elements is picked up without rebuilding
 * the driver.
 */
export function useLayerParallax<T extends HTMLElement>(
  ref: RefObject<T | null>,
  layers: readonly ParallaxLayer[],
  opts: DepthOptions = {},
): DepthHandle {
  const driver = useDriver(ref, opts);
  /* A stable id per element, so the effect re-runs when the stack changes and not when the
   * caller's array literal does. Element reads here are property reads on objects the caller
   * already has — nothing touches the document, so the pre-render pass stays clean. */
  const ids = useRef(new WeakMap<HTMLElement, number>());
  const seq = useRef(0);
  const signature = layers
    .map((l) => {
      let id = 0;
      if (l.el) {
        const seen = ids.current.get(l.el);
        id = seen ?? ++seq.current;
        if (seen === undefined) ids.current.set(l.el, id);
      }
      return `${id}:${l.kx ?? ""}:${l.ky ?? ""}:${l.scroll ?? ""}:${l.kxPx ?? ""}:${l.kyPx ?? ""}`;
    })
    .join("|");
  useEffect(() => {
    const offs = layers.map((l) => (l.el ? driver.addLayer(l) : NOOP));
    return () => {
      for (const off of offs) off();
    };
    /* `signature` is the dependency that matters; `layers` is a fresh array literal most renders. */
  }, [driver, signature]); // eslint-disable-line react-hooks/exhaustive-deps
  return driver;
}

/** `max` degrees of `.fx-tilt` rotation is a signal of `max / 3` units. */
export function tiltWeight(max: number): number {
  return clamp(Math.abs(max), 0, TILT_DEG_PER_UNIT * MAX_WEIGHT) / TILT_DEG_PER_UNIT;
}

/** The constants, exported so a scene can read them instead of restating them. */
export const DEPTH = {
  /** `--fx-dist`, the farthest a plate may be thrown by a scroll, in px. */
  distPx: DIST_PX,
  halfLife: {
    pointer: HL_POINTER,
    scroll: HL_SCROLL,
    tilt: HL_TILT,
    tiltRelease: HL_TILT_RELEASE,
  },
  /** Degrees of `.fx-tilt` rotation per unit of `--fx-px`, as fixed by `fx.css`. */
  degPerUnit: TILT_DEG_PER_UNIT,
} as const;
