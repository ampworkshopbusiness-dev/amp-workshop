/**
 * BatteryPack3D — an interactive 13S4P e-bike battery pack drawn with three.js.
 *
 * Used on /account (interactive: rotate, zoom, click a cell for a short tooltip) and on
 * /diagnose (view-only: slow auto-rotate, cells in `highlight` glow as the diagnosis runs).
 *
 * Rules kept here:
 *  - `three` is loaded with a dynamic import inside the effect, so it never lands in the
 *    shell chunk and never runs during prerender.
 *  - Nothing is fetched: enclosure, 52 cells, bus bars, BMS and handle are primitives.
 *  - The scene owns no global clock. It runs one rAF loop only while on screen and the tab
 *    is visible, and paints a single static frame under reduced motion / motion off / calm.
 *  - Deep navy + electric cyan only; amber is not used so the pack stays in one palette.
 */
import { useEffect, useRef, useState } from "react";
import "../../styles/battery3d.css";

type Three = typeof import("three");

export type BatteryPackQuality = "high" | "low";
export type BatteryPackMode = "interactive" | "view";

export interface BatteryPackCell {
  index: number;
  /** 1-based series group (1..13). */
  group: number;
  /** 1-based parallel position inside the group (1..4). */
  parallel: number;
}

export interface BatteryPack3DProps {
  mode?: BatteryPackMode;
  /** Cell indices (0..51) to glow. Used by the diagnosis to light groups as it runs. */
  highlight?: number[];
  onCellSelect?: (cell: BatteryPackCell) => void;
  quality?: BatteryPackQuality;
  className?: string;
}

const SERIES = 13;
const PARALLEL = 4;
const CELLS = SERIES * PARALLEL;
const CELL_R = 0.22;
const CELL_H = 1.7;
const PITCH = 0.52;
const GRID_W = (SERIES - 1) * PITCH;
const GRID_D = (PARALLEL - 1) * PITCH;
const BOX_W = GRID_W + 0.7;
const BOX_D = GRID_D + 0.7;
const BOX_H = CELL_H + 0.5;
const CAM_MIN = 6.4;
const CAM_MAX = 15;
const CAM_BASE = 10.4;

/** Deterministic per-cell values: same cell, same numbers on every render and reload. */
export function batteryCellInfo(index: number): BatteryPackCell & { health: number; volts: number } {
  const safe = Math.max(0, Math.min(CELLS - 1, Math.floor(index)));
  const group = Math.floor(safe / PARALLEL) + 1;
  const parallel = (safe % PARALLEL) + 1;
  const health = 96 - ((group * 7 + parallel * 3) % 9);
  const volts = 3.62 + ((group * 5 + parallel * 11) % 7) * 0.02;
  return { index: safe, group, parallel, health, volts };
}

function cellPosition(index: number): [number, number, number] {
  const g = Math.floor(index / PARALLEL);
  const p = index % PARALLEL;
  return [(g - (SERIES - 1) / 2) * PITCH, 0, (p - (PARALLEL - 1) / 2) * PITCH];
}

function prefersStill(): boolean {
  if (typeof window === "undefined") return true;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

interface Handle {
  setHighlight(indices: number[]): void;
  setSelected(index: number | null): void;
  paint(): void;
}

export function BatteryPack3D({
  mode = "interactive",
  highlight,
  onCellSelect,
  quality = "high",
  className,
}: BatteryPack3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<number[]>(highlight ?? []);
  const selectRef = useRef(onCellSelect);
  const [tip, setTip] = useState<{ index: number; x: number; y: number } | null>(null);

  selectRef.current = onCellSelect;
  highlightRef.current = highlight ?? [];

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      let T: Three;
      try {
        T = await import("three");
      } catch {
        return;
      }
      if (cancelled) return;

      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: quality === "high",
          powerPreference: "high-performance",
        });
      } catch {
        return;
      }

      const seg = quality === "high" ? 20 : 10;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality === "high" ? 1.5 : 1));
      renderer.setClearAlpha(0);
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.05;

      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(34, 1, 0.1, 60);
      const pack = new T.Group();
      pack.position.y = 0.05;
      scene.add(pack);

      /* ---- lights ---------------------------------------------------- */
      scene.add(new T.HemisphereLight(0x9fdcff, 0x02060f, 1.15));
      const key = new T.DirectionalLight(0x67e8f9, 1.7);
      key.position.set(5, 8, 6);
      scene.add(key);
      const fill = new T.DirectionalLight(0x38bdf8, 0.7);
      fill.position.set(-6, 3, -5);
      scene.add(fill);
      const glow = new T.PointLight(0x22d3ee, 14, 16, 2);
      glow.position.set(0, 3.2, 2.4);
      scene.add(glow);

      /* ---- materials ------------------------------------------------- */
      const matCell = new T.MeshStandardMaterial({
        color: 0x1e4a7a,
        metalness: 0.55,
        roughness: 0.32,
        emissive: 0x08243a,
        emissiveIntensity: 0.7,
      });
      const matRing = new T.MeshBasicMaterial({ color: 0x22d3ee });
      const matSteel = new T.MeshStandardMaterial({ color: 0x9fdcff, metalness: 0.9, roughness: 0.24 });
      const matDark = new T.MeshStandardMaterial({ color: 0x07162e, metalness: 0.45, roughness: 0.5 });
      const matFrame = new T.MeshStandardMaterial({ color: 0x12305c, metalness: 0.65, roughness: 0.35 });
      const matShell = new T.MeshStandardMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.07,
        roughness: 0.1,
        metalness: 0.2,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const matEdge = new T.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.55 });
      const matTrace = new T.MeshBasicMaterial({ color: 0x22d3ee });
      const matGlow = new T.MeshBasicMaterial({
        color: 0x22d3ee,
        transparent: true,
        opacity: 0.4,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const matSelect = new T.MeshBasicMaterial({
        color: 0x67e8f9,
        transparent: true,
        opacity: 0.55,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });

      /* ---- cells (one instanced draw call) --------------------------- */
      const cellGeo = new T.CylinderGeometry(CELL_R, CELL_R, CELL_H, seg, 1, false);
      const cells = new T.InstancedMesh(cellGeo, matCell, CELLS);
      const ringGeo = new T.CylinderGeometry(CELL_R * 0.98, CELL_R * 0.98, 0.04, seg, 1, false);
      const rings = new T.InstancedMesh(ringGeo, matRing, CELLS);
      const dummy = new T.Object3D();
      for (let i = 0; i < CELLS; i++) {
        const [x, y, z] = cellPosition(i);
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        cells.setMatrixAt(i, dummy.matrix);
        dummy.position.set(x, y + CELL_H / 2 + 0.02, z);
        dummy.updateMatrix();
        rings.setMatrixAt(i, dummy.matrix);
      }
      cells.instanceMatrix.needsUpdate = true;
      rings.instanceMatrix.needsUpdate = true;
      pack.add(cells, rings);

      /* ---- highlight + selection shells ------------------------------ */
      const glowGeo = new T.CylinderGeometry(CELL_R + 0.035, CELL_R + 0.035, CELL_H + 0.06, seg, 1, true);
      const highlightMesh = new T.InstancedMesh(glowGeo, matGlow, CELLS);
      highlightMesh.count = 0;
      highlightMesh.frustumCulled = false;
      pack.add(highlightMesh);

      const selectMesh = new T.Mesh(glowGeo, matSelect);
      selectMesh.visible = false;
      selectMesh.scale.set(1.12, 1.03, 1.12);
      pack.add(selectMesh);

      /* ---- enclosure, tray, frame, bus bars -------------------------- */
      const shellGeo = new T.BoxGeometry(BOX_W, BOX_H, BOX_D);
      const shell = new T.Mesh(shellGeo, matShell);
      shell.renderOrder = 2;
      pack.add(shell);
      const edges = new T.LineSegments(new T.EdgesGeometry(shellGeo), matEdge);
      pack.add(edges);

      const tray = new T.Mesh(new T.BoxGeometry(BOX_W + 0.08, 0.12, BOX_D + 0.08), matDark);
      tray.position.y = -CELL_H / 2 - 0.12;
      pack.add(tray);

      const topY = CELL_H / 2 + 0.24;
      const frameBarX = new T.BoxGeometry(BOX_W + 0.04, 0.06, 0.09);
      const frameBarZ = new T.BoxGeometry(0.09, 0.06, BOX_D + 0.04);
      for (const z of [-BOX_D / 2, BOX_D / 2]) {
        const bar = new T.Mesh(frameBarX, matFrame);
        bar.position.set(0, topY, z);
        pack.add(bar);
      }
      for (const x of [-BOX_W / 2, BOX_W / 2]) {
        const bar = new T.Mesh(frameBarZ, matFrame);
        bar.position.set(x, topY, 0);
        pack.add(bar);
      }

      const busGeo = new T.BoxGeometry(GRID_W + 0.34, 0.035, 0.07);
      for (let p = 0; p < PARALLEL; p++) {
        const z = (p - (PARALLEL - 1) / 2) * PITCH;
        const top = new T.Mesh(busGeo, matSteel);
        top.position.set(0, CELL_H / 2 + 0.08, z);
        pack.add(top);
        if (p % 2 === 0) {
          const bottom = new T.Mesh(busGeo, matSteel);
          bottom.position.set(0, -CELL_H / 2 - 0.03, z);
          pack.add(bottom);
        }
      }

      /* ---- BMS board, terminals, handle ------------------------------ */
      const bms = new T.Group();
      bms.position.set(GRID_W / 2 - 0.85, CELL_H / 2 + 0.34, 0);
      const board = new T.Mesh(new T.BoxGeometry(1.3, 0.05, 1.4), matDark);
      bms.add(board);
      for (let i = 0; i < 3; i++) {
        const trace = new T.Mesh(new T.BoxGeometry(0.9 - i * 0.16, 0.02, 0.05), matTrace);
        trace.position.set(-0.08, 0.035, -0.4 + i * 0.34);
        bms.add(trace);
      }
      const chip = new T.Mesh(new T.BoxGeometry(0.34, 0.06, 0.34), matFrame);
      chip.position.set(0.3, 0.05, 0.32);
      bms.add(chip);
      const led = new T.Mesh(new T.SphereGeometry(0.05, 10, 8), matRing);
      led.position.set(-0.46, 0.06, 0.5);
      bms.add(led);
      pack.add(bms);

      const termGeo = new T.CylinderGeometry(0.09, 0.09, 0.3, 12);
      const termA = new T.Mesh(termGeo, matRing);
      termA.position.set(GRID_W / 2 + 0.18, CELL_H / 2 + 0.02, 0.36);
      const termB = new T.Mesh(termGeo, matSteel);
      termB.position.set(GRID_W / 2 + 0.18, CELL_H / 2 + 0.02, -0.36);
      pack.add(termA, termB);

      const handle = new T.Group();
      handle.position.set(-GRID_W / 2 - 0.2, 0, 0);
      const postGeo = new T.CylinderGeometry(0.05, 0.05, 0.9, 10);
      for (const z of [-0.45, 0.45]) {
        const post = new T.Mesh(postGeo, matSteel);
        post.position.set(0, 0.55, z);
        handle.add(post);
      }
      const grip = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.0, 12), matFrame);
      grip.rotation.x = Math.PI / 2;
      grip.position.set(0, 1.0, 0);
      handle.add(grip);
      pack.add(handle);

      /* ---- soft floor glow ------------------------------------------- */
      const floor = new T.Mesh(
        new T.CircleGeometry(5.4, 48),
        new T.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.055, depthWrite: false }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1.28;
      scene.add(floor);

      /* ---- state ----------------------------------------------------- */
      let yaw = mode === "view" ? -0.5 : -0.55;
      let pitch = 0.16;
      let dist = CAM_BASE;
      let visible = true;
      let raf = 0;
      let last = 0;
      let clock = 0;
      let dragging = false;
      let moved = 0;
      let lastX = 0;
      let lastY = 0;
      const pointers = new Map<number, { x: number; y: number }>();
      let pinchDist = 0;
      let still = prefersStill();
      const raycaster = new T.Raycaster();
      const ndc = new T.Vector2();

      const applyHighlight = (indices: number[]) => {
        const clean = Array.from(new Set(indices.map((n) => Math.floor(n)))).filter((n) => n >= 0 && n < CELLS);
        highlightMesh.count = clean.length;
        for (let i = 0; i < clean.length; i++) {
          const [x, y, z] = cellPosition(clean[i]);
          dummy.position.set(x, y, z);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          highlightMesh.setMatrixAt(i, dummy.matrix);
        }
        highlightMesh.instanceMatrix.needsUpdate = true;
      };

      const applySelection = (index: number | null) => {
        if (index === null) {
          selectMesh.visible = false;
          return;
        }
        const [x, y, z] = cellPosition(index);
        selectMesh.position.set(x, y, z);
        selectMesh.visible = true;
      };

      const resize = () => {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        if (w < 2 || h < 2) return;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        paint();
      };

      const paint = () => {
        pack.rotation.y = yaw;
        pack.rotation.x = pitch;
        camera.position.set(0, 3.6 + dist * 0.12, dist);
        camera.lookAt(0, 0.1, 0);
        renderer.render(scene, camera);
      };

      const frame = (t: number) => {
        raf = 0;
        if (!visible || document.hidden) return;
        if (prefersStill()) {
          still = true;
          matGlow.opacity = 0.42;
          paint();
          return;
        }
        still = false;
        const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
        last = t;
        clock += dt;
        if (mode === "view" && !dragging) yaw += dt * 0.24;
        if (highlightMesh.count > 0) matGlow.opacity = 0.34 + 0.16 * Math.sin(clock * 3.2);
        paint();
        raf = requestAnimationFrame(frame);
      };

      const kick = () => {
        if (raf) return;
        if (!visible || document.hidden) return;
        if (prefersStill()) {
          still = true;
          paint();
          return;
        }
        last = 0;
        raf = requestAnimationFrame(frame);
      };

      const stop = () => {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      };

      /* ---- pointer / wheel / keyboard -------------------------------- */
      const pick = (clientX: number, clientY: number): number | null => {
        const rect = canvas.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return null;
        ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
        raycaster.setFromCamera(ndc, camera);
        const hits = raycaster.intersectObject(cells, false);
        const id = hits.length ? hits[0].instanceId : undefined;
        return typeof id === "number" ? id : null;
      };

      const onPointerDown = (e: PointerEvent) => {
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* capture is a nicety; dragging still works without it */
        }
        if (pointers.size === 1) {
          dragging = true;
          moved = 0;
          lastX = e.clientX;
          lastY = e.clientY;
          canvas.style.cursor = "grabbing";
        } else if (pointers.size === 2) {
          const [a, b] = Array.from(pointers.values());
          pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
      };

      const onPointerMove = (e: PointerEvent) => {
        if (!pointers.has(e.pointerId)) {
          if (mode === "interactive") {
            canvas.style.cursor = pick(e.clientX, e.clientY) !== null ? "pointer" : "grab";
          }
          return;
        }
        pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (pointers.size === 2 && mode === "interactive") {
          const [a, b] = Array.from(pointers.values());
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (pinchDist > 0 && d > 0) {
            dist = Math.max(CAM_MIN, Math.min(CAM_MAX, dist * (pinchDist / d)));
          }
          pinchDist = d;
          moved = 99;
          paint();
          return;
        }
        if (!dragging) return;
        const dx = e.clientX - lastX;
        const dy = e.clientY - lastY;
        lastX = e.clientX;
        lastY = e.clientY;
        moved += Math.abs(dx) + Math.abs(dy);
        yaw += dx * 0.008;
        pitch = Math.max(-0.5, Math.min(0.62, pitch + dy * 0.005));
        paint();
      };

      const onPointerUp = (e: PointerEvent) => {
        const wasDrag = dragging;
        pointers.delete(e.pointerId);
        try {
          canvas.releasePointerCapture(e.pointerId);
        } catch {
          /* already released */
        }
        if (pointers.size === 0) {
          dragging = false;
          canvas.style.cursor = mode === "interactive" ? "grab" : "default";
        }
        if (!wasDrag || moved > 6) return;
        if (mode !== "interactive") return;
        const hit = pick(e.clientX, e.clientY);
        if (hit === null) {
          applySelection(null);
          setTip(null);
          paint();
          return;
        }
        applySelection(hit);
        const rect = stage.getBoundingClientRect();
        const x = Math.max(96, Math.min(rect.width - 96, e.clientX - rect.left));
        const y = Math.max(78, e.clientY - rect.top);
        setTip({ index: hit, x, y });
        selectRef.current?.(batteryCellInfo(hit));
        paint();
      };

      const onPointerCancel = (e: PointerEvent) => {
        pointers.delete(e.pointerId);
        if (pointers.size === 0) {
          dragging = false;
          canvas.style.cursor = mode === "interactive" ? "grab" : "default";
        }
      };

      const onWheel = (e: WheelEvent) => {
        if (mode !== "interactive") return;
        e.preventDefault();
        dist = Math.max(CAM_MIN, Math.min(CAM_MAX, dist * Math.exp(e.deltaY * 0.0012)));
        paint();
      };

      const onKey = (e: KeyboardEvent) => {
        let used = true;
        if (e.key === "ArrowLeft") yaw -= 0.16;
        else if (e.key === "ArrowRight") yaw += 0.16;
        else if (e.key === "ArrowUp") pitch = Math.max(-0.5, pitch - 0.1);
        else if (e.key === "ArrowDown") pitch = Math.min(0.62, pitch + 0.1);
        else if ((e.key === "+" || e.key === "=") && mode === "interactive") dist = Math.max(CAM_MIN, dist - 0.8);
        else if ((e.key === "-" || e.key === "_") && mode === "interactive") dist = Math.min(CAM_MAX, dist + 0.8);
        else if (e.key === "Escape") {
          applySelection(null);
          setTip(null);
        } else used = false;
        if (!used) return;
        e.preventDefault();
        paint();
      };

      canvas.style.cursor = mode === "interactive" ? "grab" : "default";
      canvas.style.touchAction = "none";
      canvas.addEventListener("pointerdown", onPointerDown);
      canvas.addEventListener("pointermove", onPointerMove);
      canvas.addEventListener("pointerup", onPointerUp);
      canvas.addEventListener("pointercancel", onPointerCancel);
      canvas.addEventListener("wheel", onWheel, { passive: false });
      stage.addEventListener("keydown", onKey);

      /* ---- visibility + motion preference ---------------------------- */
      const io =
        typeof IntersectionObserver !== "undefined"
          ? new IntersectionObserver(
              (entries) => {
                visible = entries.some((en) => en.isIntersecting);
                if (visible) kick();
                else stop();
              },
              { threshold: 0.05 },
            )
          : null;
      io?.observe(stage);

      const onVis = () => {
        if (document.hidden) stop();
        else kick();
      };
      document.addEventListener("visibilitychange", onVis);

      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      const onMq = () => {
        still = prefersStill();
        if (still) {
          stop();
          matGlow.opacity = 0.42;
          paint();
        } else kick();
      };
      mq.addEventListener("change", onMq);

      /* Settings can flip data-motion at any time; answer it without a reload. */
      const mo =
        typeof MutationObserver !== "undefined"
          ? new MutationObserver(() => {
              if (prefersStill()) {
                stop();
                matGlow.opacity = 0.42;
                paint();
              } else kick();
            })
          : null;
      mo?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
      ro?.observe(stage);

      applyHighlight(highlightRef.current);
      resize();
      paint();
      kick();

      handleRef.current = {
        setHighlight: (indices) => {
          applyHighlight(indices);
          if (still) paint();
        },
        setSelected: (index) => {
          applySelection(index);
          if (still) paint();
        },
        paint,
      };

      cleanup = () => {
        stop();
        io?.disconnect();
        ro?.disconnect();
        document.removeEventListener("visibilitychange", onVis);
        mq.removeEventListener("change", onMq);
        mo?.disconnect();
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerCancel);
        canvas.removeEventListener("wheel", onWheel);
        stage.removeEventListener("keydown", onKey);
        handleRef.current = null;
        scene.traverse((obj) => {
          const mesh = obj as import("three").Mesh;
          if (mesh.geometry) mesh.geometry.dispose();
        });
        for (const m of [matCell, matRing, matSteel, matDark, matFrame, matShell, matEdge, matTrace, matGlow, matSelect]) {
          m.dispose();
        }
        floor.geometry.dispose();
        (floor.material as import("three").Material).dispose();
        renderer.dispose();
      };
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [mode, quality]);

  useEffect(() => {
    handleRef.current?.setHighlight(highlight ?? []);
  }, [highlight]);

  const info = tip ? batteryCellInfo(tip.index) : null;

  return (
    <div className={`battery3d${mode === "view" ? " battery3d--view" : ""}${className ? ` ${className}` : ""}`}>
      <div
        ref={stageRef}
        className="battery3d-stage"
        role="img"
        tabIndex={0}
        aria-label={
          mode === "interactive"
            ? "13-series, 4-parallel e-bike battery pack with 52 visible cells. Arrow keys rotate; plus and minus zoom; Enter selects a cell."
            : "13-series, 4-parallel e-bike battery pack with 52 visible cells. Arrow keys rotate. Cells glow as the diagnosis runs."
        }
      >
        <canvas ref={canvasRef} className="battery3d-canvas" aria-hidden="true" />
        {info ? (
          <div
            className="battery3d-tooltip"
            role="status"
            aria-live="polite"
            style={{ left: tip?.x, top: tip?.y }}
          >
            <strong>
              Group {info.group} · cell {info.parallel}
            </strong>
            <span>{info.volts.toFixed(2)} V nominal</span>
            <span>Health {info.health}%</span>
          </div>
        ) : null}
      </div>
      <div className="battery3d-foot">
        <span className="battery3d-hint">
          {mode === "interactive"
            ? "Drag to rotate · scroll to zoom · click a cell"
            : "Cells glow as the diagnosis runs"}
        </span>
        <span className="battery3d-legend" aria-hidden="true">
          <i /> 13S4P · 52 cells · 48 V · 20.8 Ah
        </span>
      </div>
    </div>
  );
}
