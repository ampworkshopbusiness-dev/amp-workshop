/**
 * Motor3D — a compact outrunner motor for Tune for Speed.
 *
 * The rotor shell spins on the throttle grip; the copper windings and the phase wires
 * stay still inside it. `three` loads lazily, the loop pauses off-screen and in a
 * hidden tab, reduced motion holds a single pose, and a failed WebGL context falls
 * back to a flat 2D drawing. No exhaust, no combustion: it is an electric motor.
 */
import { useEffect, useRef, useState } from "react";
import "../../styles/emoto.css";
import { clamp, prefersStill, readAccentColors, watchAccent, webglSupported, type AccentColors, type LabQuality } from "./webgl";
import { controllerFinish, motorFinish } from "./emotoBuild";
import { controllers, motorKits } from "../../data/builds";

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

const hashStr = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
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
  hardware: { motorId?: string; controllerId?: string } = {},
): () => void {
  const high = quality === "high";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.8 : 1));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(32, 16 / 9, 0.1, 40);
  scene.add(new T.HemisphereLight(0xdfe8ff, 0x05070b, 1.2));
  const sun = new T.DirectionalLight(0xffffff, 2.0);
  sun.position.set(2.8, 4.6, 3.8);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xb9c7dd, 0.5);
  fill.position.set(-4, 2, -3);
  scene.add(fill);

  const accentState: AccentColors = readAccentColors();
  const accentCol = (kind: "accent" | "hi" | "soft") =>
    new T.Color(kind === "hi" ? accentState.hi : kind === "soft" ? accentState.soft : accentState.accent);
  const accentLight = new T.PointLight(accentCol("accent"), 14, 8, 2);
  accentLight.position.set(-1.4, 1.4, 2.0);
  scene.add(accentLight);

  const accentRefs: { mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial; kind: "accent" | "hi" | "soft" }[] = [];
  const mkAccent = (kind: "accent" | "hi" | "soft", opts: THREE.MeshStandardMaterialParameters = {}) => {
    const c = accentCol(kind);
    const m = new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.45, metalness: 0.5, roughness: 0.3, ...opts });
    accentRefs.push({ mat: m, kind });
    return m;
  };

  const shellMat = new T.MeshStandardMaterial({ color: 0x39465a, metalness: 0.82, roughness: 0.28 });
  const shellInnerMat = new T.MeshStandardMaterial({ color: 0x1a2230, metalness: 0.5, roughness: 0.5, side: T.DoubleSide });
  const steelMat = new T.MeshStandardMaterial({ color: 0x8d9aad, metalness: 0.9, roughness: 0.25 });
  const darkMat = new T.MeshStandardMaterial({ color: 0x11161f, metalness: 0.4, roughness: 0.6 });
  const copperMat = new T.MeshStandardMaterial({ color: 0xc98752, metalness: 0.78, roughness: 0.35, emissive: 0x4a2410, emissiveIntensity: 0.35 });
  const accentMat = mkAccent("accent");
  const hiMat = mkAccent("hi");
  const softMat = mkAccent("soft");

  const up = new T.Vector3(0, 1, 0);
  const tube = (a: [number, number, number], b: [number, number, number], r: number, m: THREE.Material, parent: THREE.Object3D) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(new T.CylinderGeometry(r, r, len, 10), m);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    parent.add(mesh);
    return mesh;
  };

  /* The motor axle runs along X; rotor spins round X. */
  const motorG = new T.Group();
  motorG.position.y = 0.44;
  scene.add(motorG);
  /* Selected hardware: shell finish follows the motor brand and the shell size follows
     the kit family (a mid-drive can vs a hub can), never the wattage rating alone. */
  const selKit = motorKits.find((k) => k.id === hardware.motorId);
  if (selKit) {
    shellMat.color.setHex(motorFinish(selKit.brand, selKit.kind));
    const sizeK = (selKit.kind === "mid" ? 0.95 : 0.87) + hashStr(selKit.id) * 0.13;
    motorG.scale.setScalar(sizeK);
  }

  /* Stator: core, windings, shaft, phase wires. */
  const core = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, 0.24, 20), darkMat);
  core.rotation.z = Math.PI / 2;
  motorG.add(core);
  const coilGeo = new T.TorusGeometry(0.255, 0.05, 8, 14, Math.PI * 0.72);
  for (let i = 0; i < 6; i++) {
    const coil = new T.Mesh(coilGeo, copperMat);
    coil.rotation.y = Math.PI / 2;
    coil.rotation.x = (i / 6) * Math.PI * 2 + 0.3;
    motorG.add(coil);
  }
  const shaft = new T.Mesh(new T.CylinderGeometry(0.05, 0.05, 1.0, 14), steelMat);
  shaft.rotation.z = Math.PI / 2;
  motorG.add(shaft);
  const shaftCap = new T.Mesh(new T.CylinderGeometry(0.085, 0.085, 0.07, 14), hiMat);
  shaftCap.rotation.z = Math.PI / 2;
  shaftCap.position.x = 0.47;
  motorG.add(shaftCap);
  /* phase wires leaving the windings to the right */
  tube([0.02, 0.26, 0.14], [0.44, 0.34, 0.22], 0.022, accentMat, motorG);
  tube([0.02, 0.25, -0.02], [0.46, 0.3, -0.08], 0.022, copperMat, motorG);
  tube([0.02, 0.2, -0.17], [0.42, 0.22, -0.26], 0.022, softMat, motorG);

  /* Rotor: open-ended shell with an end bell and cooling fins; carries the magnets. */
  const rotor = new T.Group();
  motorG.add(rotor);
  const shell = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.46, high ? 26 : 16, 1, true), shellMat);
  shell.rotation.z = Math.PI / 2;
  shell.position.x = -0.02;
  rotor.add(shell);
  const shellIn = new T.Mesh(new T.CylinderGeometry(0.4, 0.4, 0.44, high ? 26 : 16, 1, true), shellInnerMat);
  shellIn.rotation.z = Math.PI / 2;
  shellIn.position.x = -0.02;
  rotor.add(shellIn);
  const bell = new T.Mesh(new T.CylinderGeometry(0.42, 0.42, 0.05, high ? 26 : 16), shellMat);
  bell.rotation.z = Math.PI / 2;
  bell.position.x = -0.27;
  rotor.add(bell);
  const hubCap = new T.Mesh(new T.CylinderGeometry(0.12, 0.15, 0.07, 16), darkMat);
  hubCap.rotation.z = Math.PI / 2;
  hubCap.position.x = -0.3;
  rotor.add(hubCap);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const fin = new T.Mesh(new T.BoxGeometry(0.05, 0.3, 0.03), shellMat);
    fin.position.set(-0.27, Math.sin(a + Math.PI / 8) * 0.255, Math.cos(a + Math.PI / 8) * 0.255);
    fin.rotation.x = -(a + Math.PI / 8) + Math.PI / 2;
    rotor.add(fin);
  }
  const frontRing = new T.Mesh(new T.TorusGeometry(0.39, 0.022, 8, high ? 30 : 18), hiMat);
  frontRing.rotation.y = Math.PI / 2;
  frontRing.position.x = 0.215;
  rotor.add(frontRing);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const mag = new T.Mesh(new T.BoxGeometry(0.3, 0.1, 0.035), accentMat);
    mag.position.set(-0.03, Math.sin(a) * 0.36, Math.cos(a) * 0.36);
    mag.rotation.x = -a + Math.PI / 2;
    rotor.add(mag);
  }

  /* Mount plinth + ground ring. */
  const plinth = new T.Mesh(new T.BoxGeometry(0.7, 0.08, 0.5), darkMat);
  plinth.position.y = -0.33;
  motorG.add(plinth);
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
    ctrlG.position.set(-0.46, -0.16, 0.34);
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
  let yaw = 0.52;
  let pitch = 0.3;
  let visible = true;
  let raf = 0;
  let last = 0;
  let still = prefersStill();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const target = new T.Vector3(0, 0.16, 0);
  const radius = 2.6;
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
    rotor.rotation.x = angle;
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
    yaw = clamp(yaw - dx * 0.008, 0.1, 1.35);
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
    if (e.key === "ArrowLeft") yaw = clamp(yaw + 0.12, 0.1, 1.35);
    else if (e.key === "ArrowRight") yaw = clamp(yaw - 0.12, 0.1, 1.35);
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
    const mats = new Set<THREE.Material>([shellMat, shellInnerMat, steelMat, darkMat, copperMat, accentMat, hiMat, softMat, ringMat, ...extraMats]);
    mats.forEach((m) => m.dispose());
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
      try {
        T = await import("three");
      } catch {
        if (!cancelled) setFallback(true);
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
        if (!cancelled) setFallback(true);
        return;
      }
      if (cancelled) {
        renderer.dispose();
        return;
      }
      try {
        cleanup = mount(T, renderer, stage, canvas, quality, spinRef.current, handleRef, { motorId, controllerId });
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
