import { noteDeed } from "../../lib/deeds";
import { useEffect, useRef } from "react";
import { mayMove } from "../../lib/motion";
import "../../styles/eggs.css";

/**
 * Hidden things.
 *
 * The shop is one person, a backpack of tools and a motorcycle. A site that admits that
 * out loud can also joke about it, quietly, to whoever happens to poke the right bit of
 * the page. So this file holds five jokes and the conditions that set them off: a torque
 * figure clicked, a pressure slider cranked to the top of its band, a symptom described the
 * way people actually describe symptoms, and the nameplate at the bottom of the front page
 * pressed once, twice, three times.
 *
 * Three rules the whole file is built around, because the rest of the site has work to do:
 *
 * 1. **Nothing is in the way.** No listener calls `preventDefault`, no drawing takes
 *    pointer events, no egg is attached to the phone number, the booking form or the
 *    checkout. Where an egg sits near a control it fires *beside* it, after the control
 *    has had its click, and a click that lands on a real control (`a`, `button`, `summary`,
 *    `input`) is treated as a click and nothing else.
 * 2. **Nothing is permanent.** Every drawing is a transient node in this component's own
 *    layer, removed by its own `animationend` — there is no timer anywhere in here, so
 *    there is no timer to be running while the tab is hidden, and nothing that outlives a
 *    route change. The page's own text is never edited.
 * 3. **Nothing is loud by default.** Reduced motion and the site's own motion switch both
 *    resolve an egg in place: the drawing appears, holds, and leaves, with no travel.
 *    `mayMove()` is the verdict; it is not restated here.
 *
 * Prerender: render returns an empty, `aria-hidden` div. Every DOM read —
 * `getBoundingClientRect`, `getComputedStyle`, `localStorage` — happens inside an effect or
 * an event handler, never at module scope or during a render.
 */

/**
 * The only record this component keeps: which eggs a reader has already found, and how
 * many times. Read and written inside effects/handlers only. Nothing is sent anywhere.
 */
const STORE_KEY = "amp.eggs.v1";
/** Per-visit latch for the street weather, separate from the lifetime record above. */
const WATER_KEY = "amp.egg.water";

/** In-flight drawings, all eggs together. Past the cap, a poke is just a poke. */
const MAX_LIVE = 5;

/** A torque figure in the library, and the same figure inside a diagnosis. */
const SPEC_SELECTOR = ".rd-spec, .dx-torque";
/** The "Amp Workshop · Cupertino, CA" block on the front page. Not a link. */
const PLATE_SELECTOR = ".nc-signoff";
/**
 * The three boxes where someone describes a fault: the street's symptom field, the diagnosis
 * search, and the two part/fault filters. Named rather than widened, because rule 1 says no egg
 * sits on the booking form — and every `<textarea>` on this site is a message surface (LeadForm,
 * ReviewForm, SuggestForm, MessageDock, NotesLayer), so including `textarea` here meant the rag
 * popped over the box you were typing your problem into. `input[type="text"]` is a different set
 * from an untyped `<input>`: an attribute selector reads the attribute, and the diagnosis field
 * has none, which is how the one box this egg is about never triggered it.
 */
const TEXT_SELECTOR = '#nc-symptom, .dx-search, input[type="search"]';

/**
 * Two lists of things people really type into a symptom box. Water is a diagnosis — it is
 * why the connectors page exists — so it gets the weather. "It makes a noise" is not a
 * diagnosis, so it gets the rag: the first job on almost every bench visit is cleaning a
 * connector, which is what the site itself lists under a standard tune-up.
 *
 * Matched against what the reader typed, in their own browser. Never stored, never sent,
 * never rendered.
 */
const WATER =
  /pressure[\s-]?wash|power[\s-]?wash|\bhose|flood|\brain\b|\braining\b|puddle|washed|wash it|got it wet|submerg|splashed|standing water|\bwater\b/i;
const HOPELESS =
  /makes a noise|making a noise|funny noise|weird noise|no idea|not sure|previous owner|my friend|somebody opened|someone opened|works sometimes|half the time|just stops/i;

/* ------------------------------------------------------------------ *
 * The drawings. Line work only, `currentColor` only: whatever the host
 * element's own ink is, the drawing wears it, so a light theme and a
 * night scene both get something legible without a second palette.
 * ------------------------------------------------------------------ */

const SVG_OPEN = 'aria-hidden="true" focusable="false"';

const WRENCH = `<svg viewBox="0 0 52 30" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 17H28"/><path d="M6.5 14v6M10.5 14v6"/>
    <rect x="28" y="12" width="15" height="10" rx="2.6"/><path d="M35.5 22v4"/><path d="M32 26.6h7"/>
  </g>
  <g class="egg-ticks" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
    <path d="M35.5 9V5.4M41 11l2.7-2.7M30 11l-2.7-2.7"/>
  </g>
</svg>`;

const TUBE = `<svg viewBox="0 0 46 34" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <path d="M23 8c9 0 16.5 5.1 16.5 11.4S32 30.8 23 30.8 6.5 25.7 6.5 19.4 14 8 23 8Z"/>
    <path d="M23 13.4c5.9 0 10.7 3.2 10.7 6S28.9 25.4 23 25.4s-10.7-3.2-10.7-6 4.8-6 10.7-6Z"/>
    <path d="M23 8V4.6h6.4"/>
  </g>
</svg>`;

const DROP = `<svg viewBox="0 0 20 26" ${SVG_OPEN}>
  <path d="M10 3c4 5.6 6.4 8.7 6.4 12A6.4 6.4 0 0 1 3.6 15C3.6 11.7 6 8.6 10 3Z"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
</svg>`;

const RAG = `<svg viewBox="0 0 38 26" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M3 8.4L12 3l23 6.2-4 13.4-19 1.8Z"/><path d="M14.4 5.2L12 21.6M22.6 7.6L20.4 20.4"/>
  </g>
</svg>`;

/* The whole workshop: one bike, one pack of tools, one stool. Exactly one of each. */
const BIKE = `<svg viewBox="0 0 56 32" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
    <circle cx="12" cy="23" r="8"/><circle cx="45" cy="23" r="8"/>
    <path d="M12 23l9-11h12l7 11M21 12h-6.5M33 12l3.5-4h6M20.5 23H31"/>
  </g>
</svg>`;

const PACK = `<svg viewBox="0 0 22 26" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
    <path d="M4 10a7 7 0 0 1 14 0v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/>
    <path d="M8.4 8.6h5.2M7 16h8"/>
  </g>
</svg>`;

const STOOL = `<svg viewBox="0 0 20 18" ${SVG_OPEN}>
  <g fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">
    <path d="M2.4 6h15.2M5.6 6L4 16.6M14.4 6L16 16.6M10 6v10.6"/>
  </g>
</svg>`;

/** Streaks across the top of the night scene: painted lines, moved with transforms. */
function rain(): string {
  let out = '<span class="egg-rain">';
  for (let i = 0; i < 9; i++) {
    out += `<i style="--sx:${(i * 11 + 5) % 96}%;--sd:${(i * 61) % 240}ms;--sh:${34 + ((i * 13) % 26)}px"></i>`;
  }
  return `${out}</span>`;
}

/* ------------------------------------------------------------------ *
 * Small DOM helpers, all of them effect-time only.
 * ------------------------------------------------------------------ */

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Counts = { water?: number; shop?: number };

function readCounts(): Counts {
  if (typeof localStorage === "undefined") return {};
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return {};
    const p = JSON.parse(raw) as unknown;
    if (!p || typeof p !== "object") return {};
    const out: Counts = {};
    const src = p as Record<string, unknown>;
    for (const k of ["water", "shop"] as const) {
      const v = src[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = Math.min(99, Math.trunc(v));
    }
    return out;
  } catch {
    // A half-written or hand-edited value simply means "no memory", not a broken page.
    return {};
  }
}

function addCount(key: keyof Counts): number {
  const next = readCounts();
  const n = (next[key] ?? 0) + 1;
  next[key] = n;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(next));
  } catch {
    /* Private mode, or a quota nobody needs to be told about. The egg still plays. */
  }
  return n;
}

/**
 * Whether the street has already rained this visit. Deliberately session-scoped: the lifetime
 * store above records that a reader *found* the egg, and using that same record to decide whether
 * it plays again meant the weather fired once per browser forever and every visit after it got the
 * 20px droplet. Rule 2 says nothing here is permanent; this is the one place it was not true.
 */
function alreadyRained(): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return sessionStorage.getItem(WATER_KEY) === "1";
  } catch {
    return false;
  }
}

function markRained(): void {
  try {
    sessionStorage.setItem(WATER_KEY, "1");
  } catch {
    /* Private mode: the weather still plays, it just does not remember within the visit. */
  }
}

/** The ink the host is already using, so one drawing suits both themes. */
function inkOf(el: Element): string {
  try {
    return getComputedStyle(el).color;
  } catch {
    return "";
  }
}

/** True for the tyre-pressure slider specifically, by the unit it prints. */
function isPressure(el: HTMLInputElement, cache: WeakMap<Element, boolean>): boolean {
  const hit = cache.get(el);
  if (hit !== undefined) return hit;
  const wrap = el.closest(".lab-slider");
  const unit = wrap?.querySelector(".lab-slider-unit")?.textContent ?? "";
  const label = el.getAttribute("aria-label") ?? "";
  const v = /psi/i.test(unit) || /psi\b/i.test(label);
  cache.set(el, v);
  return v;
}

export function EasterEggs() {
  const layer = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const live = new Set<HTMLDivElement>();
    /** Per-field memory of which family already fired, so typing a sentence is one joke. */
    const said = new WeakMap<Element, "water" | "rag">();
    /** So a slider shows the tube when it *arrives* at the ceiling, not while it sits there. */
    const ceiling = new WeakMap<Element, boolean>();
    const psiCache = new WeakMap<Element, boolean>();

    const still = () => !mayMove();

    const spawn = (cls: string, html: string, box: Box, ink: string) => {
      const host = layer.current;
      if (!host || live.size >= MAX_LIVE) return;
      noteDeed("egg");
      const vw = window.innerWidth || 1;
      const vh = window.innerHeight || 1;
      const w = Math.min(box.w, vw - 12);
      const n = document.createElement("div");
      n.className = `egg-node ${cls}${still() ? " is-still" : ""}`;
      /* Written once, never animated: the keyframes stay inside transform and opacity. */
      n.style.left = `${Math.min(Math.max(6, box.x), Math.max(6, vw - w - 6))}px`;
      n.style.top = `${Math.min(Math.max(6, box.y), Math.max(6, vh - box.h - 6))}px`;
      n.style.width = `${w}px`;
      n.style.height = `${box.h}px`;
      if (ink) n.style.color = ink;
      n.innerHTML = html;
      let gone = false;
      /**
       * Removal rides the node's own animation rather than a timeout: a timer would have to
       * be tracked, cleared on unmount, and would be lying about when a throttled tab woke
       * up. The wrapper's animation is the longest one in every drawing, so its end is the
       * end of the whole thing.
       */
      const kill = (e?: Event) => {
        if (e && e.target !== n) return;
        if (gone) return;
        gone = true;
        live.delete(n);
        n.remove();
      };
      n.addEventListener("animationend", kill);
      n.addEventListener("animationcancel", kill);
      live.add(n);
      host.appendChild(n);
    };

    /** A collapsed or hidden host has no box to draw beside; leave it alone. */
    const shown = (r: DOMRect): boolean => r.width > 0 || r.height > 0;

    /* ---------------- 1. A clicked torque figure gets one click of the wrench. */

    const wrench = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      if (!shown(r)) return;
      spawn("egg-torque", WRENCH, { x: r.right - 30, y: r.top - 24, w: 52, h: 30 }, inkOf(el));
    };

    /* ---------------- 2. Pressure to the top of the band: the tube gives up. */

    const tube = (el: HTMLInputElement) => {
      const r = el.getBoundingClientRect();
      if (!shown(r)) return;
      /* The thumb is at the far end of the track, which is the only place this fires. */
      spawn("egg-tube", TUBE, { x: r.right - 34, y: r.top - 30, w: 46, h: 34 }, inkOf(el));
    };

    /* ---------------- 3. Water in the symptom: the street takes it personally. */

    const water = (el: Element) => {
      const stage = el.closest(".nc-stage");
      if (stage && !alreadyRained()) {
        const r = stage.getBoundingClientRect();
        if (!shown(r)) return;
        spawn(
          "egg-water",
          rain(),
          { x: r.left, y: r.top, w: r.width, h: Math.min(r.height * 0.5, 260) },
          inkOf(stage),
        );
        markRained();
        addCount("water");
        return;
      }
      /* No night scene on this page, or the weather already played this visit: one droplet. */
      const box = el.getBoundingClientRect();
      if (!shown(box)) return;
      spawn("egg-drop", DROP, { x: box.right - 30, y: box.top - 20, w: 20, h: 26 }, inkOf(el));
    };

    /* ---------------- 4. An undebuggable sentence gets the rag. */

    const wipe = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (!shown(r)) return;
      spawn("egg-rag", RAG, { x: r.right - 62, y: r.bottom - 34, w: 38, h: 26 }, inkOf(el));
    };

    /* ---------------- 5. The nameplate: the whole workshop, which is this. */

    const shop = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      if (!shown(r)) return;
      const n = addCount("shop");
      const ink = inkOf(el);
      const bits: [string, string, number, number, number, number][] = [
        // cls, svg, dx from the plate's left edge, dy above it, w, h
        ["egg-bike", BIKE, 4, -32, 56, 32],
        ["egg-pack", PACK, 74, -26, 22, 26],
        ["egg-stool", STOOL, 104, -18, 20, 18],
      ];
      for (let i = 0; i < Math.min(n, bits.length); i++) {
        const [cls, svg, dx, dy, w, h] = bits[i];
        spawn(cls, svg, { x: r.left + dx, y: r.top + dy, w, h }, ink);
      }
    };

    /* ---------------- Wiring. Two delegated listeners for the whole site, neither of
     * which calls preventDefault, and each of which ends in one `closest()` before it
     * can touch anything.
     *
     * They are attached once rather than per page because this component cannot know
     * whether it was mounted inside the router, and the alternative — an observer on
     * `#root`, or a route dependency, to decide when to attach — costs more on every
     * navigation than a listener that returns on the first line. A page with no host
     * therefore creates no node, no layout read and no computed-style read; the only
     * thing it carries is these two function references, dropped on unmount.
     */

    const onClick = (e: MouseEvent) => {
      const t = e.target as Element | null;
      if (!t?.closest) return;
      // A press meant for a control stays a press meant for that control.
      if (t.closest("a,button,summary,input,select,textarea,[role='button'],[role='link']")) return;
      const spec = t.closest(SPEC_SELECTOR);
      if (spec) {
        wrench(spec as HTMLElement);
        return;
      }
      const plate = t.closest(PLATE_SELECTOR);
      if (plate) shop(plate as HTMLElement);
    };

    const onInput = (e: Event) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      if (el instanceof HTMLInputElement && el.type === "range") {
        const atTop = Number(el.value) >= Number(el.max);
        const was = ceiling.get(el) === true;
        ceiling.set(el, atTop);
        if (atTop && !was && isPressure(el, psiCache)) tube(el);
        return;
      }
      if (!el.matches(TEXT_SELECTOR)) return;
      const value = (el as HTMLInputElement | HTMLTextAreaElement).value;
      const key: "water" | "rag" | "" = WATER.test(value) ? "water" : HOPELESS.test(value) ? "rag" : "";
      if (!key) {
        said.delete(el);
        return;
      }
      if (said.get(el) === key) return;
      said.set(el, key);
      if (key === "water") water(el);
      else wipe(el);
    };

    document.addEventListener("click", onClick);
    document.addEventListener("input", onInput, true);

    const host = layer.current;
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("input", onInput, true);
      if (host) for (const n of live) n.remove();
      live.clear();
    };
  }, []);

  /**
   * Empty on purpose. On a page with nothing to attach to this costs one fixed, inert,
   * zero-painted div; no observer, no frame callback, nothing scheduled.
   */
  return <div ref={layer} className="egg-layer no-print" aria-hidden="true" data-fx-ignore="1" />;
}
