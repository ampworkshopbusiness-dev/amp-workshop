import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { fx, spark } from "../../lib/fx";
import { getPrefs } from "../../lib/prefs";
import { usePrefs } from "../../lib/usePrefs";
import { CityBackdrop } from "./CityBackdrop";
import { City3D } from "./City3D";
import "../../styles/aurora.css";

/**
 * The site's ambient layer: the things that make a page feel alive without touching
 * the content. Everything here is decoration and every piece has an off switch:
 *
 *   - the aurora field and grain sit behind/over the page (CSS only, no layout cost)
 *   - the cursor spotlight, card tilt and magnetic buttons only run on a fine pointer
 *     at desktop width, with motion set to full and no reduced-motion request
 *   - the scroll progress bar is a single transform on scroll, no transition
 *   - the counters animate a number once, when it first scrolls into view
 *   - the skip link is inserted first in the shell so keyboard readers can jump the
 *     header; the header itself is owned by Layout.tsx and is not edited here
 *   - three small easter eggs: the Konami code, typing "volt", and five clicks on the
 *     footer bolt. They only ever add a class, a toast and a sound.
 *
 * All listeners are attached once and removed on unmount. The component renders
 * static markup, so the pre-render pass and the browser produce the same tree.
 */

/** Cards that get a small 3D tilt under the pointer. Kept to real cards, not sections. */
const TILT_SELECTOR = ".card-tint, .card-plain, .guide-card, .lab-card, .rd-fact, .rd-price, .rd-who, .hmp-card, .amp-card";
/** Primary actions that lean toward the pointer by a few pixels. */
const MAGNET_SELECTOR = ".btn-primary:not(:disabled):not([aria-disabled='true']), .awsh-cta:not(:disabled):not([aria-disabled='true'])";
/** A card taller than this is a section, not a card, and does not tilt. */
const TILT_MAX_H = 520;

const KONAMI = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];

function reduced(): boolean {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function motionFull(): boolean {
  return getPrefs().motion === "full" && !reduced();
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  const tag = el.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || el.isContentEditable;
}

export function Aurora() {
  const prefs = usePrefs();
  /*
   * The 3D city is the desktop, high-quality backdrop. Phones, tablets, Low quality and
   * Save-Data keep the lightweight 2D city, so the 725 KB three chunk never loads there.
   * On desktop it mounts after the first idle slot, so first paint is not blocked.
   */
  const [may3D, setMay3D] = useState(false);
  useEffect(() => {
    if (prefs.quality !== "high") {
      setMay3D(false);
      return;
    }
    const mq = matchMedia("(min-width: 900px)");
    let timer = 0;
    let alive = true;
    const sync = () => {
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (!mq.matches || conn?.saveData) {
        setMay3D(false);
        return;
      }
      const go = () => {
        if (alive) setMay3D(true);
      };
      const ric = (window as Window & { requestIdleCallback?: (cb: () => void, opts?: { timeout?: number }) => number }).requestIdleCallback;
      /* The timeout guarantees the mount even when a lab's animation loop keeps the
         thread busy (requestIdleCallback alone can be starved there). */
      if (ric) {
        ric(go, { timeout: 1200 });
        timer = window.setTimeout(go, 1800);
      } else {
        timer = window.setTimeout(go, 350);
      }
    };
    sync();
    mq.addEventListener("change", sync);
    return () => {
      alive = false;
      mq.removeEventListener("change", sync);
      if (timer) window.clearTimeout(timer);
    };
  }, [prefs.quality]);
  const { pathname } = useLocation();
  const spot = useRef<HTMLDivElement | null>(null);
  const bar = useRef<HTMLElement | null>(null);
  const wash = useRef<HTMLDivElement | null>(null);
  const topRef = useRef<HTMLButtonElement | null>(null);
  const toastRef = useRef<HTMLDivElement | null>(null);
  const toastTimer = useRef(0);

  const showToast = useCallback((message: string) => {
    const el = toastRef.current;
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-on");
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => el.classList.remove("is-on"), 3600);
  }, []);

  /* Skip link + main landmark id. `<main>` is keyed by pathname in Layout, so the id is
     re-applied on every route change. */
  useEffect(() => {
    const main = document.querySelector("main");
    if (main && !main.id) {
      main.id = "main";
      main.setAttribute("tabindex", "-1");
    }
    const shell = document.querySelector(".awsh-shell");
    if (shell && !shell.querySelector(".aw-skip")) {
      const a = document.createElement("a");
      a.className = "aw-skip";
      a.href = "#main";
      a.textContent = "Skip to content";
      shell.insertBefore(a, shell.firstChild);
    }
  }, [pathname]);

  /* Scroll progress: one transform, updated on the next frame at most. */
  useEffect(() => {
    const fill = bar.current;
    if (!fill) return;
    const washEl = wash.current;
    let raf = 0;
    const update = () => {
      raf = 0;
      const doc = document.documentElement;
      const max = doc.scrollHeight - window.innerHeight;
      const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
      fill.style.transform = `scaleX(${p.toFixed(4)})`;
      /* The ambient layer reads this for its warm lower wash (a colour shift on scroll).
         Written on .aurora-bg, the only consumer (aurora.css ::after), not on <html>: an
         inherited custom property on the root invalidates every element's style each frame.
         Measured at 4x CPU throttle, same build either way: home scroll 6.4 -> 41.5 fps, /service
         12.2 -> 42.6, and 8.64s -> 0.73s of style recalculation over one sweep. */
      washEl?.style.setProperty("--scroll-p", p.toFixed(3));
      topRef.current?.classList.toggle("is-on", window.scrollY > 900);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [pathname]);

  /* Pointer effects: spotlight, card tilt, magnetic buttons. Fine pointers only. */
  useEffect(() => {
    if (typeof matchMedia !== "function" || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const spotEl = spot.current;
    let tx = 0;
    let ty = 0;
    let cx = 0;
    let cy = 0;
    let raf = 0;
    let lit = false;
    let tilted: HTMLElement | null = null;
    let magnet: HTMLElement | null = null;

    /*
     * Cached boxes. `getBoundingClientRect` inside a pointermove handler forces a synchronous
     * layout — and a 250Hz mouse makes that the busiest thing on the page, right where the sheet
     * has just written a style property that invalidates the element. The boxes are viewport-
     * relative, so they expire with the scroll position rather than with time: one read per frame
     * that actually moved the page, none for the hundred events a hovering hand produces.
     */
    let tiltRect: DOMRect | null = null;
    let magRect: DOMRect | null = null;
    let tiltStale = true;
    let magStale = true;
    const onShift = () => {
      tiltStale = true;
      magStale = true;
    };

    const resetTilt = (el: HTMLElement) => {
      el.classList.remove("is-tilting");
      el.style.removeProperty("--tilt-x");
      el.style.removeProperty("--tilt-y");
      tiltRect = null;
    };
    const resetMagnet = (el: HTMLElement) => {
      el.classList.remove("is-magnetic");
      el.style.removeProperty("--mag-x");
      el.style.removeProperty("--mag-y");
      magRect = null;
    };
    const tick = () => {
      raf = 0;
      cx += (tx - cx) * 0.16;
      cy += (ty - cy) * 0.16;
      if (spotEl) spotEl.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
      if (Math.abs(tx - cx) > 0.5 || Math.abs(ty - cy) > 0.5) raf = requestAnimationFrame(tick);
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const target = e.target as Element | null;
      /* The night street is Qoder's scene and stays clean: no spotlight or tilt inside it. */
      const inHero = !!target?.closest?.(".nc-stage");
      const on = motionFull() && !inHero;
      if (spotEl) {
        if (on) {
          if (!lit) {
            lit = true;
            cx = e.clientX;
            cy = e.clientY;
            spotEl.classList.add("is-on");
          }
          tx = e.clientX;
          ty = e.clientY;
          if (!raf) raf = requestAnimationFrame(tick);
        } else if (lit) {
          lit = false;
          spotEl.classList.remove("is-on");
        }
      }

      const wide = window.innerWidth >= 900;

      /* Tilt */
      const next = on && wide ? (target?.closest?.(TILT_SELECTOR) as HTMLElement | null) : null;
      if (next !== tilted) {
        if (tilted) resetTilt(tilted);
        tilted = null;
        if (next) {
          const r = next.getBoundingClientRect();
          if (r.height <= TILT_MAX_H && r.width >= 200) {
            tilted = next;
            tiltRect = r;
            tiltStale = false;
            tilted.classList.add("is-tilting");
          }
        }
      }
      if (tilted) {
        const r = tiltStale || !tiltRect ? tilted.getBoundingClientRect() : tiltRect;
        tiltRect = r;
        tiltStale = false;
        const px = (e.clientX - r.left) / r.width - 0.5;
        const py = (e.clientY - r.top) / r.height - 0.5;
        tilted.style.setProperty("--tilt-y", `${(px * 6).toFixed(2)}deg`);
        tilted.style.setProperty("--tilt-x", `${(-py * 5).toFixed(2)}deg`);
      }

      /* Magnetic */
      const mag = on && wide ? (target?.closest?.(MAGNET_SELECTOR) as HTMLElement | null) : null;
      if (mag !== magnet) {
        if (magnet) resetMagnet(magnet);
        magnet = mag;
        magRect = null;
        if (magnet) magnet.classList.add("is-magnetic");
      }
      if (magnet) {
        const r = magStale || !magRect ? magnet.getBoundingClientRect() : magRect;
        magRect = r;
        magStale = false;
        const dx = Math.max(-3, Math.min(3, (e.clientX - (r.left + r.width / 2)) * 0.12));
        const dy = Math.max(-3, Math.min(3, (e.clientY - (r.top + r.height / 2)) * 0.18));
        magnet.style.setProperty("--mag-x", `${dx.toFixed(2)}px`);
        magnet.style.setProperty("--mag-y", `${dy.toFixed(2)}px`);
      }
    };
    const onDown = () => {
      if (magnet) {
        resetMagnet(magnet);
        magnet = null;
      }
    };
    const onLeave = () => {
      if (lit) {
        lit = false;
        spotEl?.classList.remove("is-on");
      }
      if (tilted) {
        resetTilt(tilted);
        tilted = null;
      }
      if (magnet) {
        resetMagnet(magnet);
        magnet = null;
      }
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    document.addEventListener("pointerdown", onDown, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    window.addEventListener("blur", onLeave);
    window.addEventListener("scroll", onShift, { passive: true });
    window.addEventListener("resize", onShift);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerdown", onDown);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("blur", onLeave);
      window.removeEventListener("scroll", onShift);
      window.removeEventListener("resize", onShift);
      if (tilted) resetTilt(tilted);
      if (magnet) resetMagnet(magnet);
      spotEl?.classList.remove("is-on");
    };
  }, []);

  /* Counters: the four facts on /service count up once when they scroll into view.
     Pages are lazy-loaded, so the effect cannot query once on mount: a MutationObserver
     picks up the nodes when the route chunk commits. */
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const jobs = new Map<HTMLElement, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          if (!motionFull()) continue;
          /* Leaf text only: a container that happens to carry a number-shaped attribute must
             never have its children replaced by a count-up string. */
          if (el.children.length > 0) continue;
          const raw = el.dataset.count ?? el.textContent ?? "";
          const m = /^(\D*?)(\d+(?:\.\d+)?)(.*)$/.exec(raw.trim());
          if (!m) continue;
          const [, pre, num, post] = m;
          const target = Number(num);
          const decimals = (num.split(".")[1] ?? "").length;
          if (!Number.isFinite(target) || target < 2) continue;
          const start = performance.now();
          const dur = 900;
          const step = (now: number) => {
            const t = Math.min(1, (now - start) / dur);
            const eased = 1 - Math.pow(1 - t, 3);
            el.textContent = `${pre}${(target * eased).toFixed(decimals)}${post}`;
            if (t < 1) {
              jobs.set(el, requestAnimationFrame(step));
            } else {
              el.textContent = raw;
              jobs.delete(el);
            }
          };
          jobs.set(el, requestAnimationFrame(step));
        }
      },
      { threshold: 0.4 },
    );
    const seen = new WeakSet<HTMLElement>();
    const scan = () => {
      for (const el of Array.from(document.querySelectorAll<HTMLElement>(".rd-fact-n"))) {
        if (seen.has(el)) continue;
        seen.add(el);
        io.observe(el);
      }
    };
    scan();
    /*
     * Only a subtree that could contain a fact is worth a document sweep for. This effect runs on
     * every page, and typing in the hero's symptom box mutates the DOM under it — an unguarded
     * observer rescans the whole document per keystroke, which is the cost the settle window exists
     * to avoid. Same filter as `MotionRoot.tsx:26`, same reason.
     */
    const bringsFact = (records: MutationRecord[]) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType !== 1) continue;
          const el = node as Element;
          if (el.matches(".rd-fact-n") || el.querySelector(".rd-fact-n")) return true;
        }
      }
      return false;
    };
    let settle: number | null = null;
    const mo = new MutationObserver((records) => {
      if (!bringsFact(records)) return;
      if (settle !== null) window.clearTimeout(settle);
      settle = window.setTimeout(() => {
        settle = null;
        scan();
      }, 180);
    });
    mo.observe(document.getElementById("root") ?? document.body, { childList: true, subtree: true });
    return () => {
      if (settle !== null) window.clearTimeout(settle);
      mo.disconnect();
      io.disconnect();
      for (const raf of jobs.values()) cancelAnimationFrame(raf);
      jobs.clear();
    };
  }, [pathname]);

  /* Easter eggs. */
  useEffect(() => {
    try {
      if (sessionStorage.getItem("amp.egg.night") === "1") document.documentElement.dataset.egg = "night";
    } catch {
      /* Private mode: the egg simply lasts for this page view. */
    }
    let seq: string[] = [];
    let typed = "";
    const clicks: number[] = [];

    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      seq = [...seq, k].slice(-KONAMI.length);
      if (seq.join("|") === KONAMI.join("|")) {
        seq = [];
        const on = document.documentElement.dataset.egg !== "night";
        if (on) document.documentElement.dataset.egg = "night";
        else delete document.documentElement.dataset.egg;
        try {
          sessionStorage.setItem("amp.egg.night", on ? "1" : "0");
        } catch {
          /* ignore */
        }
        fx("good");
        spark(document.querySelector(".awsh-brand"));
        showToast(on ? "Night ride unlocked. The bench lights are on." : "Night ride off. Back to daylight.");
      }
      if (/^[a-z]$/.test(k)) {
        typed = (typed + k).slice(-4);
        if (typed === "volt") {
          typed = "";
          fx("good");
          spark(document.querySelector(".awsh-brand"));
          showToast("Volt check: 54.6V full, 48V at half.");
        }
      }
    };

    const onClick = (e: MouseEvent) => {
      const bolt = (e.target as Element | null)?.closest?.(".awsh-foot-name svg");
      if (!bolt) return;
      const now = Date.now();
      clicks.push(now);
      while (clicks.length && now - clicks[0] > 2600) clicks.shift();
      if (clicks.length < 5) return;
      clicks.length = 0;
      bolt.classList.remove("egg-spin");
      void (bolt as SVGElement).getBoundingClientRect();
      bolt.classList.add("egg-spin");
      window.setTimeout(() => bolt.classList.remove("egg-spin"), 900);
      fx("good");
      spark(bolt);
      showToast("Bench tested. Ride safe.");
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    try {
      /* Follows the live accent rather than a literal: `--volt` is an alias of `--accent`, and the
         owner picked blue as the default on 2026-12-18, so a hardcoded green banner disagrees with
         the page that printed it. */
      const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      console.log("%c⚡ Amp Workshop", `font: 700 20px system-ui; color: ${accent || "#60a5fa"};`);
      console.log("%cBuilt by hand in Cupertino. Psst: try the old Konami code, or type volt.", "color: #8fa5a9; font: 12px monospace;");
    } catch {
      /* console unavailable */
    }
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
    };
  }, [showToast]);

  return (
    <>
      {may3D ? <City3D quality={prefs.quality} /> : <CityBackdrop />}
      <div className="aurora-bg" ref={wash} aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="aurora-grain" aria-hidden="true" />
      <div className="aurora-spot" ref={spot} aria-hidden="true" />
      <div className="aurora-progress" aria-hidden="true">
        <i ref={bar} />
      </div>
      <button
        ref={topRef}
        type="button"
        className="aurora-top"
        aria-label="Back to top"
        title="Back to top"
        onClick={() => window.scrollTo({ top: 0, behavior: reduced() ? "auto" : "smooth" })}
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
          <path d="M12 19V5M5.5 11.5 12 5l6.5 6.5" />
        </svg>
      </button>
      <div className="aurora-toast" ref={toastRef} role="status" aria-live="polite" />
    </>
  );
}
