/**
 * One clock for everything that moves because of a pointer or a scroll.
 *
 * The site already has a motion policy — `motionStill()` below
 * folds together the OS reduced-motion setting and the reader's own motion switch — and
 * scenes drive themselves with SMIL. What it never needed was a *runtime* clock, because
 * nothing followed the cursor. Depth parallax, route morphs, a spinning wheel and pinned
 * scroll all want one, and each of them taking their own `requestAnimationFrame` is how a
 * page ends up with six loops repainting the same frame. So they share this one.
 *
 * Three things this file is responsible for, and the reason it exists at all:
 *
 * 1. ONE LOOP. Subscribers are functions called with `(elapsed, delta)` in the order they
 *    registered. Adding a fifth effect costs a callback, never a second rAF chain.
 * 2. IT STOPS WHEN NOBODY IS WATCHING. No subscribers, hidden tab, or the motion policy
 *    says still — the loop is not running, it is cancelled. A parallax that keeps compositing
 *    behind a phone's app switcher is a battery leak, and this is a site people read at a
 *    workbench on a dying phone.
 * 3. THE POLICY IS NOT REDECIDED HERE. `mayMove()` asks `motionStill()`. A second answer to
 *    "should this move" is the same failure mode as a second physics model.
 *
 * Nothing in here touches the DOM at import time: `src/ssr/render.tsx` evaluates every
 * module in Node to pre-render thirty pages, and a top-level `window` read would take the
 * build down. All access is guarded and lazy.
 */
import { getPrefs, subscribe } from "./prefs";

/** Whether anything should hold still: the device asks for less motion, or the reader switched it off. */
export function motionStill(): boolean {
  if (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  return getPrefs().motion === "off";
}

/** Whether anything animated may move right now. Read the policy, do not restate it. */
export function mayMove(): boolean {
  return !motionStill();
}

/* ------------------------------------------------------------------ *
 * The loop.
 * ------------------------------------------------------------------ */

export type FrameFn = (elapsed: number, delta: number) => void;

const subs = new Set<FrameFn>();
/** Subscribers already reported, so a throwing effect costs one log line and not one per frame. */
const broken = new WeakSet<FrameFn>();
let handle = 0;
let epoch = 0;
let last = 0;

function step(now: number) {
  /*
   * Delta is clamped, not trusted. A frame after the tab was backgrounded, or after a
   * long GC, arrives with a delta of seconds; feeding that to an integrator launches
   * every spring off screen. 34ms is "something worse than three dropped frames
   * happened", and the honest response is to skip the time rather than simulate it.
   */
  const dt = Math.min(now - last, 34);
  last = now;
  epoch += dt;
  for (const fn of subs) {
    /*
     * One loop means one shared fate: an uncaught throw from any subscriber escapes this function
     * before the reschedule at its foot, so `handle` is never reassigned and every other
     * subscriber silently loses its clock. Most of them degrade to "already visible" when that
     * happens. A component that wrote its own hidden pre-state does not, so the throw is
     * contained, reported once per subscriber (a broken effect must not spend the frame budget on
     * console spam), and the rest of the page keeps its frames.
     */
    try {
      fn(epoch, dt);
    } catch (err) {
      if (!broken.has(fn)) {
        broken.add(fn);
        console.error("[motion] frame subscriber threw and is being skipped", err);
      }
    }
  }
  handle = subs.size && !document.hidden && mayMove() ? requestAnimationFrame(step) : 0;
}

function start() {
  if (handle || typeof requestAnimationFrame !== "function") return;
  last = performance.now();
  handle = requestAnimationFrame(step);
}

function stop() {
  if (!handle) return;
  cancelAnimationFrame(handle);
  handle = 0;
}

/**
 * Adds a frame callback and returns the remover.
 *
 * The loop only exists while at least one callback is attached, so a component that
 * unmounts and takes its callback with it costs nothing — there is no idle pump and no
 * global to unwind.
 */
export function onFrame(fn: FrameFn): () => void {
  if (typeof window === "undefined") return () => {};
  subs.add(fn);
  if (mayMove() && !document.hidden) start();
  return () => {
    subs.delete(fn);
    if (!subs.size) stop();
  };
}

/**
 * Wakes and sleeps the single loop as the reader's conditions change.
 *
 * Called once from the effect layer. The reader can flip the motion switch, or leave the
 * tab, while four effects are mid-flight; without this the loop either keeps burning frames
 * against a policy that says still, or stays dead after they turn motion back on.
 */
export function watchMotion(): () => void {
  if (typeof window === "undefined") return () => {};
  const pump = () => {
    if (!subs.size) return;
    if (mayMove() && !document.hidden) start();
    else stop();
  };
  const mq =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  document.addEventListener("visibilitychange", pump);
  mq?.addEventListener?.("change", pump);
  const offPrefs = subscribe(pump);
  return () => {
    document.removeEventListener("visibilitychange", pump);
    mq?.removeEventListener?.("change", pump);
    offPrefs();
  };
}

/* ------------------------------------------------------------------ *
 * Inputs, sampled once and shared.
 * ------------------------------------------------------------------ */

/** Pointer position in CSS pixels, normalised -1..1, plus whether a pointer exists at all. */
export interface Pointer {
  x: number;
  y: number;
  px: number;
  py: number;
  /** True once the cursor has actually moved, so nothing animates to a stale centre. */
  active: boolean;
}

const pointer: Pointer = { x: 0, y: 0, px: 0, py: 0, active: false };
let pointerRef = 0;
let pointerVel = 0;

/**
 * Subscribes to the shared pointer, starting the listener on the first subscriber only.
 *
 * A page with twelve tilt cards must not attach twelve `pointermove` handlers; each one
 * would run on the raw event at 120Hz on a gaming mouse. This reads the event once, writes
 * two numbers, and lets effects consume them from the frame loop at display rate.
 */
export function onPointer(get: (p: Pointer) => void): () => void {
  if (typeof window === "undefined" || !hasFinePointer()) return () => {};
  pointerRef++;
  if (pointerRef === 1) {
    window.addEventListener("pointermove", readPointer, { passive: true });
  }
  get(pointer);
  const off = onFrame(() => {
    if (pointer.active) get(pointer);
  });
  return () => {
    off();
    pointerRef--;
    if (pointerRef <= 0) {
      pointerRef = 0;
      window.removeEventListener("pointermove", readPointer);
    }
  };
}

function readPointer(e: PointerEvent) {
  const w = window.innerWidth || 1;
  const h = window.innerHeight || 1;
  pointerVel = Math.abs(e.clientX - pointer.px) + Math.abs(e.clientY - pointer.py);
  pointer.px = e.clientX;
  pointer.py = e.clientY;
  pointer.x = (e.clientX / w) * 2 - 1;
  pointer.y = (e.clientY / h) * 2 - 1;
  pointer.active = true;
}

/** How fast the cursor moved into this reading, in px per event. */
export function pointerSpeed(): number {
  return pointerVel;
}

/**
 * Whether this device has a fine pointer. Depth that tracks a cursor is meaningless on a
 * touchscreen, and running it anyway costs compositor work for a picture nobody sees.
 */
export function hasFinePointer(): boolean {
  return typeof matchMedia === "function" && matchMedia("(pointer: fine)").matches;
}

export interface ScrollState {
  y: number;
  /** Signed pixels of scroll since the last frame — the sign is what direction to lean. */
  velocity: number;
  /** 0..1 through the whole document. */
  progress: number;
}

const scroll: ScrollState = { y: 0, velocity: 0, progress: 0 };
let scrollRef = 0;

/** Scroll is read inside the frame loop, never in the listener, so the handler stays trivial. */
export function onScroll(get: (s: ScrollState) => void): () => void {
  if (typeof window === "undefined") return () => {};
  scrollRef++;
  if (scrollRef === 1) {
    window.addEventListener("scroll", markScrollDirty, { passive: true });
    window.addEventListener("resize", markScrollDirty, { passive: true });
  }
  sampleScroll();
  get(scroll);
  const off = onFrame(sampleScroll);
  return () => {
    off();
    scrollRef--;
    if (scrollRef <= 0) {
      scrollRef = 0;
      window.removeEventListener("scroll", markScrollDirty);
      window.removeEventListener("resize", markScrollDirty);
    }
  };
}

let scrollDirty = true;

function markScrollDirty() {
  scrollDirty = true;
}

function sampleScroll() {
  if (!scrollDirty) return;
  scrollDirty = false;
  const doc = document.documentElement;
  const y = window.scrollY || doc.scrollTop || 0;
  const max = Math.max(1, doc.scrollHeight - window.innerHeight);
  scroll.velocity = y - scroll.y;
  scroll.y = y;
  scroll.progress = Math.min(1, Math.max(0, y / max));
}

/* ------------------------------------------------------------------ *
 * The integrator.
 * ------------------------------------------------------------------ */

/**
 * Moves `current` toward `target` and returns the new value.
 *
 * Critically damped by default, which is what "stops when it gets there" means: no
 * overshoot, no wobble, no bounce. A page of tools should not feel like a toy — and for a
 * technician reading this at a workbench, an element that oscillates under the cursor reads
 * as lag, not as polish.
 *
 * Frame-rate independent by construction: `halfLife` is a duration in milliseconds, and the
 * decay is computed from the real delta, so a 144Hz screen and a throttled phone converge on
 * the same visual result rather than the phone arriving half as far per frame.
 */
export function damp(current: number, target: number, halfLife: number, dt: number): number {
  if (halfLife <= 0) return target;
  const k = 1 - Math.pow(2, -dt / halfLife);
  const next = current + (target - current) * k;
  /* Snap the tail rather than integrating forever toward a sub-pixel difference. */
  return Math.abs(target - next) < 0.001 ? target : next;
}

/** Same curve, three axes at once, for transforms. Mutates and returns `v` to avoid GC churn. */
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export function dampVec(v: Vec3, tx: number, ty: number, tz: number, halfLife: number, dt: number): Vec3 {
  v.x = damp(v.x, tx, halfLife, dt);
  v.y = damp(v.y, ty, halfLife, dt);
  v.z = damp(v.z, tz, halfLife, dt);
  return v;
}

export function vec3(x = 0, y = 0, z = 0): Vec3 {
  return { x, y, z };
}

/* ------------------------------------------------------------------ *
 * How much effect this device should get.
 * ------------------------------------------------------------------ */

/**
 * A coarse read on whether to spend or save.
 *
 * Deliberately built from signals the browser actually has rather than a benchmark: a
 * benchmark at page load is jank in itself. `saveData` is the user saying so outright and is
 * obeyed absolutely. Two cores or fewer means a phone that will feel every extra layer, and
 * a coarse pointer plus a small viewport means a phone full stop.
 *
 * Nothing here guesses at a device by name — that list goes stale within a season.
 */
export function tier(): "full" | "lean" | "still" {
  if (typeof navigator === "undefined") return "still";
  if (!mayMove()) return "still";
  const nav = navigator as Navigator & { connection?: { saveData?: boolean } };
  if (nav.connection?.saveData) return "lean";
  const cores = nav.hardwareConcurrency ?? 4;
  const mem = (nav as Navigator & { deviceMemory?: number }).deviceMemory ?? 4;
  const small = typeof matchMedia === "function" && !matchMedia("(min-width: 700px)").matches;
  /* Weak hardware is "lean" at any window size — the budget is about what a device can composite,
     not how much of it is visible. One condition, so the rule reads as what it is. */
  if (small || cores <= 2 || mem <= 2) return "lean";
  return "full";
}
