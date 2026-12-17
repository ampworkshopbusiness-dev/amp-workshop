/**
 * The 3D wheel, mounted.
 *
 * This file is deliberately thin: it decides *whether* a wheel belongs on the screen and for
 * how long, and everything geometric lives in `lib/wheelScene.ts`. Two reasons for the split.
 * The first is chunk weight — the scene is the only thing that names `three`, so the mount has
 * to be imported after the decision, not before it. The second is that the decision is not
 * geometry: it is capability, policy, visibility and lifecycle, which is exactly the material a
 * React effect is for.
 *
 * Four gates, in the order they are cheap to check:
 *
 *   1. the kernel's power tier — a Save-Data phone or a two-core handset gets the fallback;
 *   2. a real WebGL context, probed once per session with a throwaway canvas, because
 *      "navigator.webdriver says yes" and "the driver gives you a context" are different claims;
 *   3. the canvas being on screen, via one IntersectionObserver — off screen means the
 *      subscription is dropped, not that the callback early-returns;
 *   4. the tab being visible.
 *
 * Failing 1 or 2 renders `fallback` and allocates nothing. Failing 3 or 2 later — a context the
 * driver takes back — poisons the rest of the session and falls back, because a wheel that
 * blinks out halfway down the page is worse than no wheel.
 *
 * Reduced motion is the exception that proves the rule: it does NOT fall back. The contract's
 * third law is that a still page is a complete page, so the wheel is built, posed at its
 * flattering angle, painted once and left alone — no frame pump, no pointer, no scroll.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { onFrame, onPointer, onScroll, tier } from "../../lib/motion";
import { subscribe as subscribePrefs } from "../../lib/prefs";
import type { WheelHandle } from "../../lib/wheelScene";

export interface WheelProps {
  className?: string;
  style?: CSSProperties;
  /** What the parent wants shown when this lane is not available. Rendered verbatim. */
  fallback?: ReactNode;
  /** Idle turn rate as a multiple of a wheel rolling at walking pace. */
  spin?: number;
  /** Device pixel ceiling. Two is the point where a phone stops paying for invisible detail. */
  dprCap?: number;
}

/**
 * Session-long verdicts.
 *
 * Module scope is safe for these — they are plain variables, no `window`, no `document`, so the
 * prerender pass can evaluate this file without touching a DOM. `glPoisoned` only ever goes
 * one way: once a driver has refused or revoked a context on this page, asking again later in
 * the same session just repeats the failure somewhere more visible.
 */
let glPoisoned = false;
let glProbe: boolean | null = null;

function webglWorks(): boolean {
  if (glPoisoned) return false;
  if (glProbe !== null) return glProbe;
  try {
    const cv = document.createElement("canvas");
    const gl = (cv.getContext("webgl2") ?? cv.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl || typeof gl.isContextLost === "function" && gl.isContextLost()) {
      glPoisoned = true;
      glProbe = false;
      return false;
    }
    glProbe = true;
    /* Hand the context straight back. Browsers cap live contexts around 8–16 and evict the
       oldest, which is how an unrelated canvas later in the page loses its own. */
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    glPoisoned = true;
    glProbe = false;
    return false;
  }
}

function readTheme(): "dark" | "light" {
  return document.documentElement.dataset.theme === "light" ? "light" : "dark";
}

export function Wheel({ className, style, fallback = null, spin = 1, dprCap = 2 }: WheelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  /* `live` only after the first real pixels are on screen, so the fallback is never removed
     early and never leaves a hole where a wheel was supposed to be. */
  const [live, setLive] = useState(false);
  const [gated, setGated] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    /* `still` is the reduced-motion tier and it gets a static wheel, not the fallback: the
       object itself is content, the movement is not. `lean` is a device verdict and gets none. */
    const power = tier();
    if (power === "lean" || !webglWorks()) {
      setGated(true);
      return;
    }
    const animate = power === "full";

    let cancelled = false;
    let handle: WheelHandle | null = null;
    let canvas: HTMLCanvasElement | null = null;
    /* Only the pump lives in here, because this list is torn down every time the wheel leaves
       the screen. Subscriptions that must outlive a pause go on `permanent` instead. */
    let removers: Array<() => void> = [];
    const permanent: Array<() => void> = [];
    let onScreen = true;
    let shown = false;

    const detach = () => {
      for (const off of removers) off();
      removers = [];
      handle?.setVisible(false);
    };

    /* One subscription to the shared pump, torn down as a unit. Nothing here owns a rAF. */
    const attach = () => {
      if (removers.length || !handle || cancelled || !animate || !onScreen) return;
      if (typeof document !== "undefined" && document.hidden) return;
      handle.setInteractive(true);
      handle.setVisible(true);
      removers = [
        onFrame((_elapsed, dt) => {
          handle?.frame(dt);
          markLive();
        }),
        onPointer((p) => handle?.setPointer(p.x, p.y)),
        onScroll((s) => handle?.pushScroll(s.velocity)),
      ];
    };

    const sync = () => {
      if (!handle) return;
      const running =
        animate && onScreen && !document.hidden && !cancelled && tier() !== "still";
      if (running) attach();
      else detach();
    };

    const downgrade = () => {
      /* A context the driver took back is not a transient error on this hardware. Mark the
         whole session and let the parent's fallback stand for the rest of the visit. */
      glPoisoned = true;
      glProbe = false;
      detach();
      handle?.dispose();
      handle = null;
      canvas?.remove();
      canvas = null;
      shown = false;
      setLive(false);
      setGated(true);
    };

    /** Only claim the wheel is there once the renderer actually drew something. */
    const markLive = () => {
      if (shown || !handle) return;
      if (handle.stats().drawCalls > 0) {
        shown = true;
        setLive(true);
      }
    };

    const observers: Array<{ disconnect(): void }> = [];

    const boot = async () => {
      /* The only reach for three and for the scene, and it happens after every gate. */
      const scene = await import("../../lib/wheelScene");
      if (cancelled) return;

      canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      canvas.dataset.fx = "wheel";
      /* Decoration that sits on a page: it must never take a click, a tap or focus. Pointer
         influence comes from the kernel's window-level listener, so nothing is lost. */
      canvas.style.display = "block";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.pointerEvents = "none";
      host.appendChild(canvas);

      handle = await scene.createWheelScene({
        canvas,
        host,
        theme: readTheme(),
        antialias: animate,
        dprCap,
        spin,
        onLost: downgrade,
      });
      if (cancelled) {
        handle.dispose();
        handle = null;
        return;
      }
      /* The scene paints its rest pose before it resolves, so this usually flips on the same
         frame the chunk lands. If the host box is still zero-sized it stays the fallback and
         the resize observer gets another shot. */
      markLive();

      if (!animate) handle.setInteractive(false);

      const ro = new ResizeObserver(() => {
        handle?.resize();
        handle?.paint();
        markLive();
      });
      ro.observe(host);
      observers.push(ro);

      const io = new IntersectionObserver(
        (entries) => {
          onScreen = entries.some((e) => e.isIntersecting);
          handle?.setVisible(onScreen);
          sync();
        },
        { rootMargin: "120px" },
      );
      io.observe(host);
      observers.push(io);

      /* Both themes are shipped, and the accent is user-tunable. Re-tint on either change
         rather than rebuilding the scene, so a toggle costs one uniform write and one PMREM. */
      const mo = new MutationObserver(() => handle?.setTheme(readTheme()));
      mo.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-theme", "data-accent"],
      });
      observers.push(mo);

      /* The reader can flip the motion switch while this is mounted. Moving to `still` stops the
         pump and keeps the painted wheel; moving back to `full` restarts it. This one must
         survive a pause, so it is not part of the pump's remover list. */
      permanent.push(subscribePrefs(() => sync()));

      document.addEventListener("visibilitychange", sync);
      permanent.push(() => document.removeEventListener("visibilitychange", sync));

      handle.resize();
      markLive();
      if (animate) sync();
    };

    const fail = () => {
      /* A failed chunk load or a driver that throws on context creation is a capability
         failure like any other: keep the fallback, stop asking. */
      if (!cancelled) downgrade();
    };

    /*
     * Boot after the page has painted, not on mount. three's parse plus the first WebGL frame
     * is one long task; run before the hero headline paints it pushed LCP from ~0.8s to
     * ~3.4s at 1280 in our measurement. A fixed wait after mount (not `load` or readyState:
     * the async mount can commit after load has already fired) plus a short idle keeps the
     * first screen at its flat-vector speed and lets the wheel arrive behind it.
     */
    let bootTimer = 0;
    let bootIdle = 0;
    const startBoot = () => {
      if (cancelled) return;
      if (typeof requestIdleCallback === "function") {
        bootIdle = requestIdleCallback(() => {
          if (!cancelled) void boot().catch(fail);
        }, { timeout: 1200 });
      } else {
        bootTimer = window.setTimeout(() => {
          if (!cancelled) void boot().catch(fail);
        }, 400);
      }
    };
    bootTimer = window.setTimeout(startBoot, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(bootTimer);
      if (bootIdle && typeof cancelIdleCallback === "function") cancelIdleCallback(bootIdle);
      detach();
      for (const off of permanent) off();
      permanent.length = 0;
      for (const o of observers) o.disconnect();
      observers.length = 0;
      handle?.dispose();
      handle = null;
      canvas?.remove();
      canvas = null;
    };
    /* One boot per mount. `spin` and `dprCap` are authored constants, not live inputs. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      ref={hostRef}
      className={className}
      style={style}
      data-wheel={gated ? "off" : live ? "live" : "warming"}
    >
      {live ? null : fallback}
    </div>
  );
}
