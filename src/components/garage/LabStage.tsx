import { useEffect, useRef } from "react";
import type { GraphId, LabSettings } from "../../lib/labModel";
import { fx } from "../../lib/fx";
import { hasWebGL } from "../../lib/webgl";
import type { createLab, LabView } from "../diorama/labRoom";
import { prefersStill } from "../labs/webgl";

/**
 * The Lab's 3D view. Drag to look around, scroll or pinch to zoom, tap a monitor or the battery
 * to move up to it. The scene is told about every setting as it changes.
 */
export function LabStage({ settings, graph, view, onView, label }: { settings: LabSettings; graph: GraphId; view: LabView; onView: (v: LabView) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const lab = useRef<ReturnType<typeof createLab> | null>(null);
  const now = useRef({ settings, graph, view, onView });
  now.current = { settings, graph, view, onView };

  useEffect(() => {
    if (lab.current?.set(settings, graph)) fx("lift");
  }, [settings, graph]);
  useEffect(() => lab.current?.view(view), [view]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !hasWebGL()) return;
    let gone = false;
    let stop = () => {};
    void Promise.all([import("three"), import("../diorama/labRoom"), document.fonts?.ready])
      .then(([T, { createLab }]) => {
        if (gone) return;
        const small = innerWidth < 1000;
        const still = prefersStill();
        const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
        renderer.toneMapping = T.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        renderer.shadowMap.enabled = !small;
        renderer.shadowMap.type = T.PCFSoftShadowMap;
        const scene = createLab(T, { small, still, onLand: () => fx("thud"), onCell: () => fx("tick") });
        lab.current = scene;
        scene.set(now.current.settings, now.current.graph);
        scene.view(now.current.view);
        let sharp = Math.min(devicePixelRatio || 1, 2);
        let free = 1;
        const size = () => {
          const { clientWidth: w, clientHeight: h } = canvas;
          if (!w || !h) return;
          renderer.setPixelRatio(sharp);
          renderer.setSize(w, h, false);
          const css = getComputedStyle(canvas);
          const pad = (side: string) => parseFloat(css.getPropertyValue(`--pad-${side}`)) || 0;
          const [l, r, t, b] = [pad("l"), pad("r"), pad("t"), pad("b")];
          const [fw, fh] = [w - l - r, h - t - b];
          free = fw / fh;
          const cam = scene.camera;
          cam.fov = 36;
          cam.aspect = fw / fh;
          /* The picture is composed for the free part, and drawn on past its edges. */
          cam.setViewOffset(fw, fh, -l, -t, w, h);
        };
        let raf = 0;
        let last = performance.now();
        let time = 0;
        let slow = 0;
        const frame = (at: number) => {
          raf = requestAnimationFrame(frame);
          if (document.hidden) return;
          const gap = (at - last) / 1000;
          last = at;
          slow = gap > 0.032 && gap < 0.4 ? slow + gap : Math.max(0, slow - gap * 2);
          if (slow > 1.5 && sharp > 1) {
            slow = 0;
            sharp = Math.max(1, sharp - 0.3);
            size();
          }
          const dt = Math.min(0.05, gap);
          if (!still) time += dt;
          scene.step(dt, still ? 6 : time, free);
          renderer.render(scene.scene, scene.camera);
        };
        size();
        const ro = new ResizeObserver(size);
        ro.observe(canvas);
        raf = requestAnimationFrame(frame);

        const held = new Map<number, { x: number; y: number }>();
        let moved = 0;
        let spread = 0;
        const gapOf = () => {
          const [a, b] = [...held.values()];
          return Math.hypot(a.x - b.x, a.y - b.y);
        };
        const down = (e: PointerEvent) => {
          held.set(e.pointerId, { x: e.clientX, y: e.clientY });
          if (held.size === 1) moved = 0;
          if (held.size === 2) spread = gapOf();
          canvas.setPointerCapture(e.pointerId);
        };
        const move = (e: PointerEvent) => {
          const was = held.get(e.pointerId);
          if (!was) return;
          const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
          held.set(e.pointerId, { x: e.clientX, y: e.clientY });
          moved += Math.abs(dx) + Math.abs(dy);
          if (held.size === 1) return scene.orbit(dx * 0.006, dy * 0.005);
          const next = gapOf();
          if (next > 0) scene.zoom(spread / next);
          spread = next;
        };
        const up = (e: PointerEvent) => {
          const tap = held.delete(e.pointerId) && !held.size && moved < 10 && e.type === "pointerup";
          if (!tap) return;
          const box = canvas.getBoundingClientRect();
          const hit = scene.pick(((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2);
          const next = !hit || hit === now.current.view ? "room" : hit;
          if (next !== now.current.view) {
            fx("servo");
            now.current.onView(next);
          }
        };
        const wheel = (e: WheelEvent) => {
          e.preventDefault();
          scene.zoom(Math.exp(e.deltaY * 0.0012));
        };
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", up);
        canvas.addEventListener("wheel", wheel, { passive: false });
        canvas.dataset.on = "1";
        stop = () => {
          cancelAnimationFrame(raf);
          ro.disconnect();
          canvas.removeEventListener("pointerdown", down);
          canvas.removeEventListener("pointermove", move);
          canvas.removeEventListener("pointerup", up);
          canvas.removeEventListener("pointercancel", up);
          canvas.removeEventListener("wheel", wheel);
          lab.current = null;
          scene.dispose();
          renderer.dispose();
        };
      })
      .catch(() => {
        /* The panel and the figures work without the picture. */
      });
    return () => {
      gone = true;
      stop();
    };
  }, []);

  return <canvas ref={ref} className="labx-stage" role="img" aria-label={label} />;
}
