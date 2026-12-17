import { useEffect } from "react";

/**
 * Reversible top-edge fade for top-level page blocks.
 *
 * As a block leaves the top of the viewport it fades and shrinks slightly; as it comes back
 * into view it restores the same size and opacity. Only `opacity` and `transform` move, so
 * nothing shifts layout, and a block is only faded once it is completely above the top edge,
 * so text that is still on screen stays at full contrast.
 *
 * The effect is off when the reader asks for reduced motion (device setting or the site's
 * Motion switch), which leaves every block steady and visible. The class it writes is
 * `.awsh-topfade`, styled in `src/styles/home.css`.
 */

const BLOCKS =
  ".fx-route > section, .fx-route > article, .fx-route > .page > section, .fx-route > .page > article, .fx-route > .page > header, .fx-route > .page-narrow > section";

/** Elements that own sticky or 3D controls are left alone so their layout is untouched. */
const SKIP_INSIDE = ".lab-plate, .bikelab, .dx-pack, .throttle-sticker, .ride-shell";

export function useScrollFade(key: string): void {
  useEffect(() => {
    const route = document.querySelector<HTMLElement>(".fx-route");
    if (!route) return;

    const still = () =>
      typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    const enabled = () => !still() && document.documentElement.dataset.motion === "full";

    const touched = new Set<HTMLElement>();
    let raf = 0;
    let alive = true;

    const clear = (el: HTMLElement) => {
      el.style.removeProperty("--topfade");
      el.classList.remove("awsh-topfade");
    };

    const update = () => {
      raf = 0;
      if (!alive) return;
      const on = enabled();
      const blocks = Array.from(route.querySelectorAll<HTMLElement>(BLOCKS));
      for (const el of blocks) {
        if (!on || el.querySelector(SKIP_INSIDE)) {
          if (touched.has(el)) {
            clear(el);
            touched.delete(el);
          }
          continue;
        }
        const rect = el.getBoundingClientRect();
        /* 0 while any part is still in view; ramps to 1 over 90px once fully above the top. */
        const p = rect.bottom <= 0 ? Math.min(1, -rect.bottom / 90) : 0;
        if (p > 0.001) {
          el.style.setProperty("--topfade", p.toFixed(3));
          el.classList.add("awsh-topfade");
          touched.add(el);
        } else if (touched.has(el)) {
          clear(el);
          touched.delete(el);
        }
      }
      for (const el of Array.from(touched)) {
        if (!el.isConnected) {
          touched.delete(el);
        }
      }
    };

    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };

    update();
    /* A route's lazy page can mount a frame or two after this effect runs. */
    const late = window.setTimeout(update, 120);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    const mq = typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
    mq?.addEventListener("change", schedule);

    return () => {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      window.clearTimeout(late);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      mq?.removeEventListener("change", schedule);
      for (const el of touched) clear(el);
      touched.clear();
    };
  }, [key]);
}
