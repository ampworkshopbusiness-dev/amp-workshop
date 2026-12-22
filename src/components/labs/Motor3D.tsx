/**
 * Motor3D — the cutaway motor for Tune for Speed and Current Limits.
 *
 * Two real layouts, picked by the selected motor kit: a mid-drive (magnets turn INSIDE the
 * wound stator and drive a sprocket) and a hub motor (magnets and shell turn AROUND the
 * stator, which is fixed to the axle). Built by scripts/model/build_motors.py; mesh names
 * say what spins (`_rot_`) and what stays still (`_fix_`). `three` loads lazily, the loop pauses off-screen and in a
 * hidden tab, reduced motion holds a single pose, and a failed WebGL context falls
 * back to a flat 2D drawing. No exhaust, no combustion: it is an electric motor.
 */
import { useEffect, useRef, useState } from "react";
import "../../styles/emoto.css";
import { clamp, prefersStill, readAccentColors, watchAccent, webglSupported, type AccentColors, type LabQuality } from "./webgl";
import { controllerFinish, motorFinish } from "./emotoBuild";
import { controllers, motorKits } from "../../data/builds";
import { addStudio, loadGlbParts, type GlbParts } from "./glbParts";

type Three = typeof import("three");
import type * as THREE from "three";

export interface Motor3DProps {
  /** Throttle grip, 0-100. Drives the eased rotor speed. */
  spin?: number;
  quality?: LabQuality;
  label?: string;
  className?: string;
  /** Selected hardware: changes the motor shell and adds the matching controller box. */
  motorId?: string;
  controllerId?: string;
}

/** Which cutaway a motor kit shows. No kit selected means the mid-drive. */
const layoutOf = (motorId?: string): "mid" | "hub" => {
  const kit = motorKits.find((k) => k.id === motorId);
  return kit && kit.kind !== "mid" ? "hub" : "mid";
};

/** Flat 2D motor: shell, copper windings, shaft. Shown when WebGL is unavailable. */
function Motor2D() {
  return (
    <svg className="emoto2d" viewBox="0 -20 260 150" role="img" aria-label="Electric motor illustration">
      <ellipse cx="130" cy="126" rx="92" ry="7" fill="color-mix(in oklab, var(--accent, #60a5fa) 10%, transparent)" />
      <circle cx="116" cy="76" r="50" fill="none" stroke="var(--muted-2, #9aa7b8)" strokeWidth="8" />
      <circle cx="116" cy="76" r="41" fill="none" stroke="var(--accent, #60a5fa)" strokeWidth="2.2" />
      <circle cx="116" cy="76" r="30" fill="none" stroke="var(--art-2, #2a3342)" strokeWidth="15" />
      {[0, 60, 120, 180, 240, 300].map((deg) => {
        const a = (deg * Math.PI) / 180;
        return (
          <circle
            key={deg}
            cx={116 + Math.cos(a) * 30}
            cy={76 + Math.sin(a) * 30}
            r="9"
            fill="none"
            stroke="#c98752"
            strokeWidth="6"
          />
        );
      })}
      <line x1="116" y1="126" x2="116" y2="60" stroke="var(--muted-2, #9aa7b8)" strokeWidth="6" strokeLinecap="round" />
      <circle cx="116" cy="76" r="8" fill="var(--art-1, #1b2330)" stroke="var(--muted-2, #9aa7b8)" strokeWidth="2" />
      {[0, 1, 2].map((n) => (
        <path
          key={n}
          d={`M150 ${62 + n * 12} C 178 ${64 + n * 10}, 190 ${70 + n * 8}, 208 ${66 + n * 10}`}
          fill="none"
          stroke={n === 0 ? "var(--accent, #60a5fa)" : n === 1 ? "#c98752" : "var(--muted-2, #9aa7b8)"}
          strokeWidth="3.4"
          strokeLinecap="round"
        />
      ))}
      <rect x="84" y="122" width="64" height="8" rx="3" fill="var(--art-1, #1b2330)" stroke="var(--muted-2, #9aa7b8)" strokeWidth="1.5" />
    </svg>
  );
}

interface Handle {
  setSpin(v: number): void;
  paint(): void;
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: LabQuality,
  initialSpin: number,
  handleRef: { current: Handle | null },
  hardware: { motorId?: string; controllerId?: string },
  parts: GlbParts,
): () => void {
  const high = quality === "high";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 16 / 9, 0.1, 40);
  scene.add(new T.HemisphereLight(0xdfe8ff, 0x05070b, 0.6));
  const sun = new T.DirectionalLight(0xffffff, 2.0);
  sun.position.set(2.8, 4.6, 3.8);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xb9c7dd, 0.5);
  fill.position.set(-4, 2, -3);
  scene.add(fill);

  const accentState: AccentColors = readAccentColors();
  const accentCol = (kind: "accent" | "hi" | "soft") =>
    new T.Color(kind === "hi" ? accentState.hi : kind === "soft" ? accentState.soft : accentState.accent);
  const accentLight = new T.PointLight(accentCol("accent"), 5, 8, 2);
  accentLight.position.set(-1.4, 1.4, 2.0);
  scene.add(accentLight);

  const accentRefs: { mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; kind: "accent" | "hi" | "soft" }[] = [];
  const mats: THREE.MeshStandardMaterial[] = [];
  const mk = (color: number, metalness: number, roughness: number) => {
    const m = new T.MeshStandardMaterial({ color, metalness, roughness });
    mats.push(m);
    return m;
  };
  const selKit = motorKits.find((k) => k.id === hardware.motorId);
  /* The brand finish goes on the outer case only; everything inside keeps its real metal. */
  const brandMat = mk(selKit ? motorFinish(selKit.brand, selKit.kind) : 0x39465a, 0.6, 0.38);
  const steelMat = mk(0xc6cdd5, 0.95, 0.26);
  const alloyMat = mk(0x8f98a3, 0.88, 0.4);
  const ironMat = mk(0x565e68, 0.7, 0.5);
  const magnetMat = mk(0xaeb6bf, 0.95, 0.2);
  const copperMat = mk(0xc8733a, 0.95, 0.32);
  const darkMat = mk(0x1a1f26, 0.5, 0.5);
  const phaseMats = { a: mk(0xd9a01f, 0.05, 0.5), b: mk(0x3d9a58, 0.05, 0.5), c: mk(0x2f6fc0, 0.05, 0.5) };
  const LOOK: Record<string, THREE.Material> = {
    case: brandMat, cover: brandMat, cover_back: brandMat, terminal_box: darkMat,
    shell: alloyMat, spider: alloyMat, core: ironMat, stator: ironMat, copper: copperMat, magnets: magnetMat,
    bolts: steelMat, shaft: steelMat, axle: steelMat, sprocket: steelMat, bearings: steelMat,
    phase_a: phaseMats.a, phase_b: phaseMats.b, phase_c: phaseMats.c,
  };

  /* The model turns about its own z axis; the stage shows that axis running left to right,
     with the cut-open quarter facing the reader. */
  const layout = layoutOf(hardware.motorId);
  const motorG = new T.Group();
  motorG.position.y = layout === "hub" ? 0.49 : 0.45;
  motorG.rotation.y = -Math.PI / 2;
  scene.add(motorG);
  const rotor = new T.Group();
  motorG.add(rotor);
  for (const [key, geo] of Object.entries(parts)) {
    const [, moves, ...rest] = key.split("_");
    const mesh = new T.Mesh(geo, LOOK[rest.join("_")] ?? darkMat);
    (moves === "rot" ? rotor : motorG).add(mesh);
  }

  /* Ground ring, and the axle stand a loose hub motor needs. */
  if (layout === "hub") {
    for (const x of [-0.275, 0.275]) {
      const post = new T.Mesh(new T.BoxGeometry(0.035, 0.46, 0.1), darkMat);
      post.position.set(x, 0.25, 0);
      scene.add(post);
      const foot = new T.Mesh(new T.BoxGeometry(0.06, 0.03, 0.5), darkMat);
      foot.position.set(x, 0.035, 0);
      scene.add(foot);
    }
  }
  const ground = new T.Mesh(
    new T.CircleGeometry(1.15, 40),
    new T.MeshBasicMaterial({ color: 0x05070b, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.02;
  scene.add(ground);
  const ringMat = new T.MeshBasicMaterial({ color: accentCol("accent"), transparent: true, opacity: 0.3, depthWrite: false, side: T.DoubleSide });
  accentRefs.push({ mat: ringMat, kind: "accent" });
  const ring = new T.Mesh(new T.RingGeometry(0.78, 0.82, 44), ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.025;
  scene.add(ring);

  /* Controller module: shown when a controller is selected. Its case length and fin
     count follow the controller's current class and brand. */
  const extraMats: THREE.Material[] = [];
  const selCtrl = controllers.find((c) => c.id === hardware.controllerId);
  if (selCtrl) {
    const cMat = new T.MeshStandardMaterial({ color: controllerFinish(selCtrl.brand), metalness: 0.5, roughness: 0.42 });
    const finMat = new T.MeshStandardMaterial({ color: 0x9aa6b5, metalness: 0.7, roughness: 0.3 });
    extraMats.push(cMat, finMat);
    const lenK = clamp(0.84 + ((selCtrl.batteryAmps - 30) / 450) * 0.36, 0.84, 1.2);
    const depK = clamp(0.9 + ((selCtrl.phaseAmps - 60) / 500) * 0.2, 0.9, 1.12);
    const ctrlG = new T.Group();
    /* On the bench where the three phase leads land. */
    ctrlG.position.set(0, 0.13, layout === "hub" ? -0.78 : -0.84);
    const body = new T.Mesh(new T.BoxGeometry(0.5 * lenK, 0.2 * depK, 0.26), cMat);
    ctrlG.add(body);
    const cap = new T.Mesh(new T.BoxGeometry(0.04, 0.16 * depK, 0.22), darkMat);
    cap.position.set(-0.27 * lenK, 0, 0);
    ctrlG.add(cap);
    const finCount = 4 + Math.floor(selCtrl.phaseAmps / 100);
    for (let i = 0; i < finCount; i++) {
      const fin = new T.Mesh(new T.BoxGeometry(0.028, 0.05, 0.2), finMat);
      fin.position.set(-0.25 * lenK + (0.5 * lenK * (i + 0.5)) / finCount, 0.12 * depK, 0);
      ctrlG.add(fin);
    }
    scene.add(ctrlG);
  }

  /* ---------------------------------------------------------------- state */
  let spinTarget = clamp(initialSpin, 0, 100);
  let spinCur = spinTarget / 100;
  let angle = -spinCur * 0.6;
  let yaw = -0.86;
  let pitch = 0.3;
  let visible = true;
  let raf = 0;
  let last = 0;
  let still = prefersStill();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const target = new T.Vector3(0, 0.43, -0.08);
  const radius = 2.45;
  const applyCamera = () => {
    const cp = Math.cos(pitch);
    camera.position.set(
      target.x + radius * Math.sin(yaw) * cp,
      target.y + radius * Math.sin(pitch),
      target.z + radius * Math.cos(yaw) * cp,
    );
    camera.lookAt(target);
  };

  const paint = () => {
    rotor.rotation.z = angle;
    applyCamera();
    renderer.render(scene, camera);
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

  const frame = (t: number) => {
    raf = 0;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
      spinCur = spinTarget / 100;
      angle = -spinCur * 0.9;
      paint();
      return;
    }
    still = false;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    const want = spinTarget / 100;
    spinCur += (want - spinCur) * Math.min(1, dt * 2.8);
    angle -= spinCur * dt * 24;
    paint();
    raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (raf) return;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
      angle = -(spinTarget / 100) * 0.9;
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

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* drag still works without capture */
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yaw = clamp(yaw - dx * 0.008, -1.45, 0.4);
    pitch = clamp(pitch + dy * 0.005, 0.06, 0.7);
    paint();
  };
  const onPointerUp = (e: PointerEvent) => {
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };
  const onKey = (e: KeyboardEvent) => {
    let used = true;
    if (e.key === "ArrowLeft") yaw = clamp(yaw + 0.12, -1.45, 0.4);
    else if (e.key === "ArrowRight") yaw = clamp(yaw - 0.12, -1.45, 0.4);
    else if (e.key === "ArrowUp") pitch = clamp(pitch + 0.06, 0.06, 0.7);
    else if (e.key === "ArrowDown") pitch = clamp(pitch - 0.06, 0.06, 0.7);
    else used = false;
    if (!used) return;
    e.preventDefault();
    paint();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  stage.addEventListener("keydown", onKey);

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
      paint();
    } else kick();
  };
  mq.addEventListener("change", onMq);

  const moMotion =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          still = prefersStill();
          if (still) {
            stop();
            paint();
          } else kick();
        })
      : null;
  moMotion?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

  const unwatchAccent = watchAccent((colors) => {
    accentState.accent = colors.accent;
    accentState.hi = colors.hi;
    accentState.soft = colors.soft;
    accentState.lo = colors.lo;
    for (const { mat, kind } of accentRefs) {
      const c = accentCol(kind);
      mat.color.copy(c);
      if (mat instanceof T.MeshStandardMaterial) mat.emissive.copy(c);
    }
    accentLight.color.copy(accentCol("accent"));
    paint();
  });

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(stage);

  const dropStudio = addStudio(T, renderer, scene, 1.5, () => paint());

  resize();
  paint();
  kick();

  handleRef.current = {
    setSpin: (v) => {
      spinTarget = clamp(v, 0, 100);
      if (still) {
        angle = -(spinTarget / 100) * 0.9;
        paint();
      }
    },
    paint,
  };

  return () => {
    stop();
    io?.disconnect();
    ro?.disconnect();
    document.removeEventListener("visibilitychange", onVis);
    mq.removeEventListener("change", onMq);
    moMotion?.disconnect();
    unwatchAccent();
    dropStudio();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    stage.removeEventListener("keydown", onKey);
    handleRef.current = null;
    scene.traverse((obj) => {
      const mesh = obj as import("three").Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    for (const m of [...mats, ringMat, ...extraMats]) m.dispose();
    (ground.material as THREE.Material).dispose();
    ring.geometry.dispose();
    ground.geometry.dispose();
    renderer.dispose();
  };
}

export function Motor3D({ spin = 0, quality = "high", label = "3D electric motor", className, motorId, controllerId }: Motor3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const spinRef = useRef(clamp(Number(spin) || 0, 0, 100));
  const [fallback, setFallback] = useState(false);

  spinRef.current = clamp(Number(spin) || 0, 0, 100);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;
    if (!webglSupported()) {
      setFallback(true);
      return;
    }
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    void (async () => {
      let T: Three;
      let parts: GlbParts | null;
      try {
        [T, parts] = await Promise.all([import("three"), loadGlbParts(`/models/motor-${layoutOf(motorId)}.glb`)]);
      } catch {
        if (!cancelled) setFallback(true);
        return;
      }
      if (cancelled) return;
      if (!parts) {
        setFallback(true);
        return;
      }
      let renderer: import("three").WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({
          canvas,
          alpha: true,
          antialias: quality === "high",
          powerPreference: "high-performance",
        });
      } catch {
        if (!cancelled) setFallback(true);
        return;
      }
      if (cancelled) {
        renderer.dispose();
        return;
      }
      try {
        cleanup = mount(T, renderer, stage, canvas, quality, spinRef.current, handleRef, { motorId, controllerId }, parts);
      } catch {
        try {
          renderer.dispose();
        } catch {
          /* nothing left to release */
        }
        if (!cancelled) setFallback(true);
      }
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
    // Hardware ids rebuild the drawing; tuning values alone never do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, motorId, controllerId]);

  useEffect(() => {
    handleRef.current?.setSpin(clamp(Number(spin) || 0, 0, 100));
  }, [spin]);

  return (
    <div className={`motor3d${className ? ` ${className}` : ""}`}>
      <div
        ref={stageRef}
        className="motor3d-stage"
        role="img"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to rotate.`}
      >
        {fallback ? (
          <div className="emoto3d-fallback">
            <Motor2D />
          </div>
        ) : (
          <canvas ref={canvasRef} className="motor3d-canvas" aria-hidden="true" />
        )}
      </div>
    </div>
  );
}
