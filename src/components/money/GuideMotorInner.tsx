import { useEffect, useRef } from "react";
import type { MotorPart } from "./GuideMotor3D";
import { addStudio, loadGlbParts, type GlbParts } from "../labs/glbParts";

/**
 * The three.js hub-motor cutaway behind GuideMotor3D.
 *
 * Uses the same hub-motor model as the tuning lab (scripts/model/build_motors.py), grouped
 * into windings, shell + magnets, axle and phase wires. No auto-spin: the motor turns only under the reader's
 * pointer or arrow keys. Rendering pauses offscreen and when the tab is hidden, and
 * everything is disposed on unmount. A WebGL failure calls `onFail`, and the wrapper
 * shows its static 2D cutaway instead.
 */

type Three = typeof import("three");

interface Api {
  rotateBy(rad: number): void;
  setPart(p: MotorPart): void;
}

function prefersStill(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

function resolveToken(name: string, fallback: string): string {
  try {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;left:-9999px;top:-9999px;color:var(${name})`;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value && value !== "rgba(0, 0, 0, 0)" ? value : fallback;
  } catch {
    return fallback;
  }
}

export default function GuideMotorInner({
  part,
  turn,
  onFail,
}: {
  part: MotorPart;
  turn: number;
  onFail: () => void;
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const partRef = useRef<MotorPart>(part);
  const failRef = useRef(onFail);
  const lastTurn = useRef(turn);
  const lastPart = useRef<MotorPart>(part);

  partRef.current = part;
  failRef.current = onFail;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;

    void (async () => {
      let T: Three;
      let parts: GlbParts | null;
      try {
        [T, parts] = await Promise.all([import("three"), loadGlbParts("/models/motor-hub.glb")]);
      } catch {
        if (!cancelled) failRef.current();
        return;
      }
      if (cancelled || !hostRef.current) return;
      if (!parts) {
        failRef.current();
        return;
      }

      const canvas = document.createElement("canvas");
      canvas.setAttribute("aria-hidden", "true");
      /* Ask for the context ourselves first: if WebGL is off, three's renderer would
         log a console error before throwing, and a clean fallback should stay quiet. */
      let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
      try {
        gl = (canvas.getContext("webgl2", { antialias: true, alpha: true, powerPreference: "low-power" }) ||
          canvas.getContext("webgl", { antialias: true, alpha: true, powerPreference: "low-power" })) as
          | WebGLRenderingContext
          | WebGL2RenderingContext
          | null;
      } catch {
        gl = null;
      }
      if (!gl) {
        failRef.current();
        return;
      }
      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: true, powerPreference: "low-power" });
      } catch {
        failRef.current();
        return;
      }
      host.appendChild(canvas);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
      renderer.setClearAlpha(0);
      renderer.toneMapping = T.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;

      const scene = new T.Scene();
      const camera = new T.PerspectiveCamera(32, 1, 0.1, 80);
      camera.position.set(0.6, 1.5, 6.6);
      camera.lookAt(0, 0, 0);

      scene.add(new T.HemisphereLight(0xe4ecf7, 0x05070b, 1.3));
      const key = new T.DirectionalLight(0xffffff, 2.3);
      key.position.set(4, 6, 5);
      scene.add(key);
      const rim = new T.DirectionalLight(0xa9c2e6, 0.9);
      rim.position.set(-5, 2, -4);
      scene.add(rim);
      const accent = resolveToken("--accent", "rgb(96, 165, 250)");
      const glow = new T.PointLight(new T.Color(accent), 10, 16, 2);
      glow.position.set(0, 1.8, 2.6);
      scene.add(glow);

      const disposables: { dispose(): void }[] = [];
      const track = <X extends { dispose(): void }>(x: X): X => {
        disposables.push(x);
        return x;
      };

      const motor = new T.Group();
      scene.add(motor);

      /* ---- materials by part so highlighting can dim the rest ---------- */
      const matShell = new T.MeshStandardMaterial({
        color: 0x3a4658,
        metalness: 0.82,
        roughness: 0.32,
        transparent: true,
        opacity: 0.9,
      });
      const matRim = new T.MeshStandardMaterial({ color: 0x9aa8bb, metalness: 0.9, roughness: 0.26 });
      const matMagnet = new T.MeshStandardMaterial({ color: 0x1b2230, metalness: 0.55, roughness: 0.42 });
      const matCopper = new T.MeshStandardMaterial({ color: 0xd07c36, metalness: 0.62, roughness: 0.34 });
      const matCore = new T.MeshStandardMaterial({ color: 0x6b7686, metalness: 0.75, roughness: 0.4 });
      matCopper.color.setHex(0xc87533);
      const matAxle = new T.MeshStandardMaterial({ color: 0xb7c2d1, metalness: 0.92, roughness: 0.22 });
      const matWireA = new T.MeshStandardMaterial({ color: new T.Color(accent), roughness: 0.45 });
      const matWireB = new T.MeshStandardMaterial({ color: 0xf4c76b, roughness: 0.45 });
      const matWireC = new T.MeshStandardMaterial({ color: 0xe6edf5, roughness: 0.45 });
      const matStand = new T.MeshStandardMaterial({ color: 0x161b23, metalness: 0.5, roughness: 0.6 });

      const matPart: [import("three").Material, MotorPart][] = [
        [matShell, "shell"],
        [matRim, "shell"],
        [matMagnet, "shell"],
        [matCopper, "winds"],
        [matCore, "winds"],
        [matAxle, "axle"],
        [matWireA, "wires"],
        [matWireB, "wires"],
        [matWireC, "wires"],
      ];
      for (const [m] of matPart) {
        const std = m as import("three").MeshStandardMaterial;
        /* Copper keeps a warm glow of its own so the windings always read as copper,
           even when another part is selected. Everything else glows in the accent. */
        std.emissive = new T.Color(m === matCopper ? 0x8a4512 : accent);
        std.emissiveIntensity = 0;
      }

      /* ---- the motor, turned so its axle runs along X -------------------- */
      const LOOK: Record<string, import("three").Material> = {
        axle: matAxle, bearings: matAxle, copper: matCopper, stator: matCore, spider: matCore,
        magnets: matMagnet, shell: matRim, bolts: matRim, cover: matShell, cover_back: matShell,
        phase_a: matWireA, phase_b: matWireB, phase_c: matWireC,
      };
      const body = new T.Group();
      body.rotation.y = Math.PI / 2;
      body.scale.setScalar(3.2);
      motor.add(body);
      for (const [key, geo] of Object.entries(parts)) {
        body.add(new T.Mesh(geo, LOOK[key.split("_").slice(2).join("_")] ?? matCore));
      }

      /* ---- low stand ---------------------------------------------------- */
      const stand = new T.Mesh(track(new T.CylinderGeometry(0.95, 1.15, 0.14, 28)), matStand);
      stand.position.set(0, -1.62, 0);
      scene.add(stand);
      const post = new T.Mesh(track(new T.BoxGeometry(0.5, 0.5, 0.8)), matStand);
      post.position.set(0, -1.32, 0);
      scene.add(post);

      const floor = new T.Mesh(
        track(new T.CircleGeometry(4.2, 40)),
        new T.MeshBasicMaterial({ color: new T.Color(accent), transparent: true, opacity: 0.05, depthWrite: false }),
      );
      floor.rotation.x = -Math.PI / 2;
      floor.position.y = -1.7;
      scene.add(floor);

      /* ---- pointer + keyboard rotation --------------------------------- */
      let rotY = -0.55;
      let rotX = 0.22;
      let targetY = rotY;
      let targetX = rotX;
      let dragging = false;
      let lastX = 0;
      let lastY = 0;
      let visible = true;
      let raf = 0;
      let alive = true;
      let dirty = true;

      const applyPart = (p: MotorPart) => {
        const still = prefersStill();
        for (const [m, owner] of matPart) {
          const std = m as import("three").MeshStandardMaterial;
          const isOn = owner === p;
          const copper = m === matCopper;
          std.emissiveIntensity = isOn ? (copper ? (still ? 0.3 : 0.5) : still ? 0.12 : 0.24) : copper ? (still ? 0.28 : 0.42) : 0;
          const dim = owner !== p;
          std.transparent = dim || m === matShell || m === matAxle || m === matRim;
          std.opacity = m === matShell ? (isOn ? 0.5 : dim ? 0.22 : 0.3) : dim ? 0.3 : 1;
          std.depthWrite = !(m === matShell);
          std.needsUpdate = true;
        }
      };

      const syncMats = () => {
        applyPart(partRef.current);
      };

      const onDown = (e: PointerEvent) => {
        dragging = true;
        lastX = e.clientX;
        lastY = e.clientY;
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* Older browsers may refuse capture; drag still works while over the canvas. */
        }
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging) return;
        targetY += (e.clientX - lastX) * 0.0085;
        targetX = Math.max(-0.95, Math.min(0.95, targetX + (e.clientY - lastY) * 0.006));
        lastX = e.clientX;
        lastY = e.clientY;
        dirty = true;
      };
      const onUp = () => {
        dragging = false;
        dirty = true;
      };
      const onKey = (e: KeyboardEvent) => {
        if (e.key === "ArrowLeft") {
          targetY -= 0.32;
          e.preventDefault();
        } else if (e.key === "ArrowRight") {
          targetY += 0.32;
          e.preventDefault();
        } else if (e.key === "ArrowUp") {
          targetX = Math.max(-0.95, targetX - 0.2);
          e.preventDefault();
        } else if (e.key === "ArrowDown") {
          targetX = Math.min(0.95, targetX + 0.2);
          e.preventDefault();
        } else {
          return;
        }
        dirty = true;
      };
      const stage = host.parentElement;
      canvas.addEventListener("pointerdown", onDown);
      canvas.addEventListener("pointermove", onMove);
      canvas.addEventListener("pointerup", onUp);
      canvas.addEventListener("pointercancel", onUp);
      stage?.addEventListener("keydown", onKey);

      const resize = () => {
        const w = host.clientWidth || 480;
        const h = host.clientHeight || 300;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        dirty = true;
      };
      const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
      ro?.observe(host);
      resize();

      const paint = () => {
        motor.rotation.y = rotY;
        motor.rotation.x = rotX;
        renderer.render(scene, camera);
      };

      const tick = () => {
        if (!alive) return;
        raf = 0;
        if (!visible || document.hidden) return;
        const still = prefersStill();
        const dx = targetY - rotY;
        const dy = targetX - rotX;
        if (Math.abs(dx) > 0.0004 || Math.abs(dy) > 0.0004) {
          rotY += still ? dx : dx * 0.14;
          rotX += still ? dy : dy * 0.14;
          dirty = true;
        }
        if (dirty) {
          dirty = false;
          paint();
        }
        if (!document.hidden) raf = requestAnimationFrame(tick);
      };
      const wake = () => {
        if (!raf && alive) raf = requestAnimationFrame(tick);
      };

      const io = typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              visible = entries.some((en) => en.isIntersecting);
              if (visible) {
                dirty = true;
                wake();
              }
            },
            { threshold: 0.05 },
          )
        : null;
      io?.observe(host);
      const onVis = () => {
        if (!document.hidden) {
          dirty = true;
          wake();
        }
      };
      document.addEventListener("visibilitychange", onVis);

      syncMats();
      const dropStudio = addStudio(T, renderer, scene, 0.7, () => {
        dirty = true;
        wake();
      });
      paint();
      wake();

      const api: Api = {
        rotateBy(rad: number) {
          targetY += rad;
          dirty = true;
          wake();
        },
        setPart(p: MotorPart) {
          partRef.current = p;
          applyPart(p);
          dirty = true;
          wake();
        },
      };
      apiRef.current = api;

      cleanup = () => {
        alive = false;
        if (raf) cancelAnimationFrame(raf);
        io?.disconnect();
        ro?.disconnect();
        document.removeEventListener("visibilitychange", onVis);
        canvas.removeEventListener("pointerdown", onDown);
        canvas.removeEventListener("pointermove", onMove);
        canvas.removeEventListener("pointerup", onUp);
        canvas.removeEventListener("pointercancel", onUp);
        stage?.removeEventListener("keydown", onKey);
        if (apiRef.current === api) apiRef.current = null;
        dropStudio();
        for (const [m] of matPart) m.dispose();
        for (const d of disposables) d.dispose();
        renderer.dispose();
        if (canvas.parentElement === host) host.removeChild(canvas);
      };
      if (cancelled) cleanup();
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);

  /* Part changes re-tint the materials; turn changes rotate by one notch. */
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;
    if (lastPart.current !== part) {
      lastPart.current = part;
      api.setPart(part);
    }
    const delta = turn - lastTurn.current;
    if (delta) {
      lastTurn.current = turn;
      api.rotateBy(delta * 0.55);
    }
  }, [part, turn]);

  return <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />;
}
