import { useEffect, useRef, useState } from "react";
import type { BuildChoices } from "../../lib/buildModel";
import { hasWebGL } from "../../lib/webgl";
import { prefersStill } from "../labs/webgl";
import type { DioramaKind } from "./scenes";

/**
 * A live 3D picture that fills its card. Nothing loads until the card is close to the screen,
 * and dragging sideways looks around. Without 3D the card keeps its plain glow.
 */
export function Diorama({ kind, choices, label, focus = 0 }: { kind: DioramaKind; choices: BuildChoices; label: string; focus?: number }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const [on, setOn] = useState(false);
  const live = useRef<ReturnType<typeof import("./stage").mountDiorama> | null>(null);
  const spot = useRef(focus);
  spot.current = focus;
  useEffect(() => live.current?.focus(focus), [focus]);
  const build = useRef(choices);
  build.current = choices;
  const key = kind === "garage" || kind === "city" || kind === "drag" ? JSON.stringify(choices) : "";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !hasWebGL()) return;
    let gone = false;
    let started = false;
    let stage: ReturnType<typeof import("./stage").mountDiorama> | null = null;
    const watch = new IntersectionObserver(
      ([e]) => {
        stage?.see(e.isIntersecting);
        if (!e.isIntersecting || started) return;
        started = true;
        void import("./stage")
          .then(({ mountDiorama }) => {
            if (gone) return;
            stage = live.current = mountDiorama({ canvas, kind, choices: build.current, still: prefersStill(), onReady: () => !gone && setOn(true) });
            stage.focus(spot.current);
          })
          .catch(() => {
            /* The card still says what it is without its picture. */
          });
      },
      { rootMargin: "120px" },
    );
    watch.observe(canvas);
    let x = 0;
    let held = false;
    let moved = 0;
    const down = (e: PointerEvent) => {
      held = true;
      moved = 0;
      x = e.clientX;
    };
    const move = (e: PointerEvent) => {
      if (!held) return;
      moved += Math.abs(e.clientX - x);
      stage?.turn((e.clientX - x) * -0.006);
      x = e.clientX;
    };
    const up = () => (held = false);
    /* Looking around ends in a click on the card. That one does not open it. */
    const click = (e: MouseEvent) => {
      if (moved > 12) {
        e.preventDefault();
        e.stopPropagation();
      }
      moved = 0;
    };
    const host = canvas.parentElement ?? canvas;
    host.addEventListener("pointerdown", down);
    host.addEventListener("click", click, true);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      gone = true;
      live.current = null;
      watch.disconnect();
      host.removeEventListener("pointerdown", down);
      host.removeEventListener("click", click, true);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      stage?.dispose();
    };
  }, [kind, key]);

  return <canvas ref={ref} className={`diorama${on ? " is-on" : ""}`} role="img" aria-label={label} />;
}
