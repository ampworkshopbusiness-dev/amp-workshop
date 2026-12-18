/**
 * EMoto3D — the shared electric dirt bike used by Build a Bike and Mods and Safety.
 *
 * One silhouette, built from primitives at mount (no downloads):
 *   - two knobby wheels, frame, seat, fenders, handlebar
 *   - battery pack, motor, controller, forks + rear shock
 *   - NO exhaust pipe, NO combustion engine block, NO fuel tank: it is an e-moto
 *
 * The lab passes `highlight` (the part its controls are about) and `spin` (the
 * throttle grip, 0-100). `three` is imported dynamically inside the effect so this
 * never lands in the shell chunk, the loop pauses off-screen and in a hidden tab,
 * and reduced motion gets a single static frame. If WebGL is unavailable the
 * component draws a flat 2D silhouette instead of failing.
 */
import { useEffect, useRef, useState } from "react";
import "../../styles/emoto.css";
import {
  clamp,
  prefersStill,
  readAccentColors,
  watchAccent,
  webglSupported,
  type AccentColors,
  type LabQuality,
} from "./webgl";

type Three = typeof import("three");
import type * as THREE from "three";

export type EMotoHighlight = "battery" | "motor" | "controller" | "frame" | "suspension" | "wheels" | null;
export type EMotoPart = Exclude<EMotoHighlight, null>;

export const EMOTO_PART_LABELS: Record<EMotoPart, string> = {
  battery: "Battery pack",
  motor: "Motor",
  controller: "Controller",
  frame: "Frame and seat",
  suspension: "Suspension",
  wheels: "Wheels and tires",
};

export interface EMoto3DProps {
  highlight?: EMotoHighlight;
  /** Throttle grip, 0-100. Drives the eased wheel spin and the wind streaks. */
  spin?: number;
  quality?: LabQuality;
  compact?: boolean;
  label?: string;
  className?: string;
}

const PART_KEYS: EMotoPart[] = ["battery", "motor", "controller", "frame", "suspension", "wheels"];

/* ------------------------------------------------------------------ 2D fallback */

/** Side-view e-moto in flat strokes: the same parts, no WebGL required. */
export function EMoto2D({ highlight = null }: { highlight?: EMotoHighlight }) {
  const cls = (part: EMotoPart) => `part${highlight === part ? " is-hl" : ""}`;
  const clsFill = (part: EMotoPart) => `part-fill${highlight === part ? " is-hl" : ""}`;
  return (
    <svg className="emoto2d" viewBox="0 0 260 150" role="img" aria-label="Electric dirt bike illustration">
      <ellipse cx="130" cy="136" rx="104" ry="7" fill="color-mix(in oklab, var(--accent, #60a5fa) 10%, transparent)" />
      {/* wheels */}
      <g className={cls("wheels")}>
        <circle className="tire" cx="64" cy="112" r="27" />
        <circle className="tire" cx="196" cy="112" r="27" />
        <circle className="rim" cx="64" cy="112" r="19" />
        <circle className="rim" cx="196" cy="112" r="19" />
        {[-1, 0, 1].map((n) => (
          <g key={n}>
            <line className="part" x1={64 + n * 9} y1="100" x2={64 - n * 9} y2="124" />
            <line className="part" x1={196 + n * 9} y1="100" x2={196 - n * 9} y2="124" />
          </g>
        ))}
        <circle className="part-fill" cx="64" cy="112" r="5" />
        <circle className="part-fill" cx="196" cy="112" r="5" />
      </g>
      {/* frame and seat */}
      <g className={cls("frame")}>
        <path d="M176 46 L124 106 L96 106 M176 46 L116 50 L72 55 M124 106 L96 98 L64 112 M72 55 L84 92 M116 50 L82 92" />
        <path d="M72 55 L52 52 M176 44 L170 30 L164 44" />
        <path d="M168 58 L188 84" />
        <path d="M120 46 Q100 42 76 48" strokeWidth="5" />
      </g>
      {/* suspension */}
      <g className={cls("suspension")}>
        <path d="M180 42 L196 108 M186 42 L202 106" />
        <path d="M110 54 L88 92" />
        <path d="M100 62 L118 62 M94 72 L112 72 M88 82 L106 82" />
      </g>
      {/* battery */}
      <g className={clsFill("battery")}>
        <rect x="92" y="62" width="44" height="28" rx="4" />
        <path className="part" d="M98 72 H130 M98 80 H130" strokeWidth="1.6" />
      </g>
      {/* controller */}
      <g className={clsFill("controller")}>
        <rect x="140" y="56" width="24" height="10" rx="2" />
      </g>
      {/* motor */}
      <g className={clsFill("motor")}>
        <circle cx="108" cy="96" r="13" />
        <circle className="rim" cx="108" cy="96" r="5" strokeWidth="2" />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ 3D scene */

interface Handle {
  setHighlight(h: EMotoHighlight): void;
  setSpin(v: number): void;
  paint(): void;
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: LabQuality,
  compact: boolean,
  initial: { highlight: EMotoHighlight; spin: number },
  handleRef: { current: Handle | null },
): () => void {
  const high = quality === "high";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.8 : 1));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 16 / 10, 0.1, 40);

  /* ---------------------------------------------------------------- lights */
  scene.add(new T.HemisphereLight(0xeef3ff, 0x0a0e16, 2.2));
  const sun = new T.DirectionalLight(0xffffff, 2.6);
  sun.position.set(3.2, 5.2, 4.2);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xc9d5e6, 0.95);
  fill.position.set(-4, 2.4, -3);
  scene.add(fill);

  /* ---------------------------------------------------------------- accents */
  const accentState: AccentColors = readAccentColors();
  const accentColor = (kind: "accent" | "hi" | "soft") =>
    new T.Color(kind === "hi" ? accentState.hi : kind === "soft" ? accentState.soft : accentState.accent);
  const accentLight = new T.PointLight(accentColor("accent"), 10, 9, 2);
  accentLight.position.set(-1.6, 1.5, 2.2);
  scene.add(accentLight);

  interface AccentRef {
    mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
    kind: "accent" | "hi" | "soft";
  }
  const accentMats: AccentRef[] = [];

  /* ---------------------------------------------------------------- materials */
  const partMats: Record<EMotoPart, THREE.MeshStandardMaterial[]> = {
    battery: [],
    motor: [],
    controller: [],
    frame: [],
    suspension: [],
    wheels: [],
  };
  const baseInfo = new WeakMap<THREE.Material, { hex: string; intensity: number }>();

  const mk = (
    hex: number,
    group: EMotoPart,
    opts: THREE.MeshStandardMaterialParameters = {},
  ): THREE.MeshStandardMaterial => {
    const m = new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.35, ...opts });
    baseInfo.set(m, { hex: `#${m.emissive.getHexString()}`, intensity: m.emissiveIntensity });
    m.userData.baseColor = hex;
    partMats[group].push(m);
    return m;
  };
  const mkAccent = (
    kind: "accent" | "hi" | "soft",
    group: EMotoPart,
    opts: THREE.MeshStandardMaterialParameters = {},
  ): THREE.MeshStandardMaterial => {
    const c = accentColor(kind);
    const m = new T.MeshStandardMaterial({
      color: c,
      emissive: c,
      emissiveIntensity: 0.22,
      metalness: 0.45,
      roughness: 0.38,
      ...opts,
    });
    baseInfo.set(m, { hex: c.getStyle(), intensity: 0.22 });
    partMats[group].push(m);
    accentMats.push({ mat: m, kind });
    return m;
  };
  const mkAccentBasic = (kind: "accent" | "hi" | "soft", opts: THREE.MeshBasicMaterialParameters = {}) => {
    const m = new T.MeshBasicMaterial({ color: accentColor(kind), ...opts });
    accentMats.push({ mat: m, kind });
    return m;
  };

  const frameMat = mk(0x5b6a80, "frame", { metalness: 0.45, roughness: 0.45 });
  const seatMat = mk(0x232b38, "frame", { roughness: 0.88, metalness: 0.08 });
  const headMat = mkAccent("hi", "frame", { emissiveIntensity: 0.45 });
  const tireMat = mk(0x151a22, "wheels", { roughness: 0.92, metalness: 0.06 });
  const spokeMat = mk(0xaab6c8, "wheels", { metalness: 0.6, roughness: 0.34 });
  const rimMat = mkAccent("accent", "wheels", { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.2 });
  const batteryMat = mk(0x2a3648, "battery", { metalness: 0.4, roughness: 0.42 });
  const batteryTrim = mkAccent("accent", "battery", { metalness: 0.3, roughness: 0.36, emissiveIntensity: 0.28 });
  const motorMat = mk(0x66748a, "motor", { metalness: 0.5, roughness: 0.38 });
  const motorTrim = mkAccent("accent", "motor", { metalness: 0.4, roughness: 0.34, emissiveIntensity: 0.28 });
  const ctrlMat = mk(0x3c4a60, "controller", { metalness: 0.4, roughness: 0.46 });
  const ctrlTrim = mkAccent("soft", "controller", { metalness: 0.35, roughness: 0.4, emissiveIntensity: 0.24 });
  const forkMat = mk(0x7d8ca3, "suspension", { metalness: 0.55, roughness: 0.34 });
  const forkLower = mk(0x3b4659, "suspension", { metalness: 0.4, roughness: 0.46 });
  const shockMat = mk(0x8796ad, "suspension", { metalness: 0.55, roughness: 0.36 });
  const springMat = mkAccent("accent", "suspension", { metalness: 0.4, roughness: 0.36, emissiveIntensity: 0.26 });

  /* ---------------------------------------------------------------- helpers */
  const up = new T.Vector3(0, 1, 0);
  const tube = (
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    m: THREE.Material,
    parent: THREE.Object3D,
    seg = 10,
  ) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(new T.CylinderGeometry(r, r, len, seg), m);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    parent.add(mesh);
    return mesh;
  };
  const box = (
    w: number,
    h: number,
    d: number,
    m: THREE.Material,
    x: number,
    y: number,
    z: number,
    parent: THREE.Object3D,
  ) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  };

  const bike = new T.Group();
  scene.add(bike);

  /* ---------------------------------------------------------------- wheels */
  const REAR = { x: -0.74, y: 0.34 };
  const FRONT = { x: 0.76, y: 0.34 };
  const tireGeo = new T.TorusGeometry(0.278, 0.06, high ? 10 : 7, high ? 28 : 18);
  const rimGeo = new T.TorusGeometry(0.23, 0.016, 8, high ? 28 : 18);
  const hubGeo = new T.CylinderGeometry(0.052, 0.052, 0.16, 12);
  const knobGeo = new T.BoxGeometry(0.044, 0.052, 0.13);

  const makeWheel = (front: boolean) => {
    const g = new T.Group();
    const tire = new T.Mesh(tireGeo, tireMat);
    g.add(tire);
    const rim = new T.Mesh(rimGeo, rimMat);
    g.add(rim);
    const hub = new T.Mesh(hubGeo, spokeMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    const spokes = high ? 12 : 8;
    for (let i = 0; i < spokes; i++) {
      const a = (i / spokes) * Math.PI * 2;
      tube([0, 0, 0], [Math.cos(a) * 0.222, Math.sin(a) * 0.222, 0], 0.006, spokeMat, g, 5);
    }
    const knobs = high ? 16 : 12;
    for (let i = 0; i < knobs; i++) {
      const a = (i / knobs) * Math.PI * 2;
      const knob = new T.Mesh(knobGeo, tireMat);
      knob.position.set(Math.cos(a) * 0.324, Math.sin(a) * 0.324, 0);
      knob.rotation.z = a + Math.PI / 2;
      g.add(knob);
    }
    if (front) {
      const disc = new T.Mesh(new T.CylinderGeometry(0.11, 0.11, 0.012, 16), spokeMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 0.085;
      g.add(disc);
    }
    return g;
  };
  const wheelR = makeWheel(false);
  wheelR.position.set(REAR.x, REAR.y, 0);
  const wheelF = makeWheel(true);
  wheelF.position.set(FRONT.x, FRONT.y, 0);
  bike.add(wheelR, wheelF);

  /* ---------------------------------------------------------------- frame */
  const frameG = new T.Group();
  bike.add(frameG);
  tube([0.405, 1.0, 0], [0.452, 0.86, 0], 0.036, frameMat, frameG, 12); // head tube
  for (const z of [-0.075, 0.075]) {
    tube([0.448, 0.87, z], [0.09, 0.45, z], 0.026, frameMat, frameG); // down tube
    tube([0.435, 0.9, z], [0.1, 0.872, z], 0.026, frameMat, frameG); // top tube
    tube([0.1, 0.872, z], [-0.42, 0.86, z], 0.024, frameMat, frameG); // seat rail
    tube([0.09, 0.45, z], [-0.14, 0.45, z], 0.026, frameMat, frameG); // cradle
    tube([-0.14, 0.45, z], [-0.155, 0.56, z], 0.03, frameMat, frameG); // pivot plate
    tube([-0.155, 0.5, z], [-0.74, 0.34, z], 0.03, frameMat, frameG); // swingarm
    tube([-0.34, 0.86, z], [-0.29, 0.55, z], 0.02, frameMat, frameG); // subframe strut
    tube([-0.42, 0.86, z], [-0.58, 0.845, z], 0.022, frameMat, frameG); // tail
  }
  tube([0.118, 0.46, -0.13], [0.118, 0.46, 0.13], 0.022, frameMat, frameG); // bottom bracket
  tube([0.45, 0.98, 0], [0.43, 1.07, 0], 0.02, frameMat, frameG); // stem
  tube([0.43, 1.07, -0.27], [0.43, 1.07, 0.27], 0.016, frameMat, frameG); // handlebar
  tube([0.43, 1.07, -0.27], [0.43, 1.07, -0.16], 0.028, seatMat, frameG); // grips
  tube([0.43, 1.07, 0.16], [0.43, 1.07, 0.27], 0.028, seatMat, frameG);
  const seat = box(0.5, 0.07, 0.2, seatMat, -0.17, 0.91, 0, frameG);
  seat.rotation.z = -0.05;
  const frontFender = box(0.34, 0.028, 0.15, frameMat, 0.68, 0.755, 0, frameG);
  frontFender.rotation.z = -0.34;
  const rearFender = box(0.26, 0.028, 0.13, frameMat, -0.6, 0.76, 0, frameG);
  rearFender.rotation.z = 0.32;
  box(0.3, 0.028, 0.24, frameMat, 0.03, 0.423, 0, frameG); // skid plate
  box(0.05, 0.15, 0.17, headMat, 0.5, 0.885, 0, frameG); // number plate / headlight

  /* ---------------------------------------------------------------- battery */
  const battery = new T.Group();
  bike.add(battery);
  box(0.46, 0.3, 0.28, batteryMat, -0.08, 0.63, 0, battery);
  for (const z of [-0.143, 0.143]) {
    for (let i = 0; i < 3; i++) {
      box(0.36, 0.032, 0.012, batteryTrim, -0.08, 0.55 + i * 0.08, z, battery);
    }
  }
  box(0.09, 0.02, 0.3, batteryTrim, -0.08, 0.79, 0, battery);

  /* ---------------------------------------------------------------- motor */
  const motor = new T.Group();
  motor.position.set(-0.17, 0.44, 0);
  bike.add(motor);
  const can = new T.Mesh(new T.CylinderGeometry(0.145, 0.145, 0.24, 20), motorMat);
  can.rotation.x = Math.PI / 2;
  motor.add(can);
  for (const z of [-0.075, 0, 0.075]) {
    const fin = new T.Mesh(new T.CylinderGeometry(0.163, 0.163, 0.016, 20), motorMat);
    fin.rotation.x = Math.PI / 2;
    fin.position.z = z;
    motor.add(fin);
  }
  const motorRing = new T.Mesh(new T.TorusGeometry(0.1, 0.014, 8, 22), motorTrim);
  motorRing.position.z = 0.125;
  motor.add(motorRing);
  const sprocket = new T.Mesh(new T.CylinderGeometry(0.058, 0.058, 0.02, 16), motorTrim);
  sprocket.rotation.x = Math.PI / 2;
  sprocket.position.z = 0.14;
  motor.add(sprocket);

  /* ---------------------------------------------------------------- controller */
  const controller = new T.Group();
  bike.add(controller);
  box(0.24, 0.085, 0.2, ctrlMat, 0.0, 0.825, 0, controller);
  for (const z of [-0.103, 0.103]) {
    box(0.19, 0.018, 0.008, ctrlTrim, 0.0, 0.807, z, controller);
    box(0.19, 0.018, 0.008, ctrlTrim, 0.0, 0.843, z, controller);
  }

  /* ---------------------------------------------------------------- suspension */
  const susp = new T.Group();
  bike.add(susp);
  for (const z of [-0.075, 0.075]) {
    tube([0.448, 1.0, z], [0.66, 0.55, z], 0.03, forkMat, susp); // upper fork
    tube([0.66, 0.55, z], [FRONT.x, FRONT.y, z], 0.024, forkLower, susp); // lower fork
  }
  box(0.1, 0.045, 0.24, forkMat, 0.452, 0.985, 0, susp); // top clamp
  box(0.07, 0.036, 0.24, forkMat, 0.425, 0.9, 0, susp); // lower clamp
  const shockA = new T.Vector3(-0.05, 0.85, 0);
  const shockB = new T.Vector3(-0.3, 0.47, 0);
  tube([shockA.x, shockA.y, 0], [shockB.x, shockB.y, 0], 0.032, shockMat, susp);
  const shockDir = new T.Vector3().subVectors(shockB, shockA).normalize();
  const shockQ = new T.Quaternion().setFromUnitVectors(up, shockDir);
  for (let i = 0; i < 7; i++) {
    const t = 0.16 + i * 0.1;
    const collar = new T.Mesh(new T.CylinderGeometry(0.056, 0.056, 0.026, 14), springMat);
    collar.position.copy(shockA).lerp(shockB, t);
    collar.quaternion.copy(shockQ);
    susp.add(collar);
  }

  /* ---------------------------------------------------------------- ground */
  const ground = new T.Mesh(
    new T.CircleGeometry(1.12, 40),
    new T.MeshBasicMaterial({ color: 0x05070b, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0.002;
  scene.add(ground);
  const groundRing = new T.Mesh(
    new T.RingGeometry(0.8, 0.84, 48),
    mkAccentBasic("accent", { transparent: true, opacity: 0.32, depthWrite: false, side: T.DoubleSide }),
  );
  groundRing.rotation.x = -Math.PI / 2;
  groundRing.position.y = 0.004;
  scene.add(groundRing);

  /* ---------------------------------------------------------------- state */
  type Highlight = EMotoHighlight;
  let activeHighlight: Highlight = initial.highlight;
  let spinTarget = clamp(initial.spin, 0, 100);
  let spinCur = spinTarget / 100;
  let wheelAngle = -spinCur * 0.6;
  let yaw = 0.62;
  let pitch = 0.22;
  let visible = true;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let still = prefersStill();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  const applyHighlight = (next: Highlight) => {
    activeHighlight = next;
    for (const key of PART_KEYS) {
      const on = key === next;
      for (const m of partMats[key]) {
        const base = baseInfo.get(m);
        if (!base) continue;
        const accentRef = accentMats.find((a) => a.mat === m);
        if (on) {
          m.emissive.copy(accentColor("accent"));
          m.emissiveIntensity = 0.55;
          if (m instanceof T.MeshStandardMaterial && accentRef) m.color.copy(accentColor("accent"));
        } else if (accentRef) {
          m.emissive.copy(accentColor(accentRef.kind));
          m.emissiveIntensity = base.intensity;
        } else {
          m.emissive.set(base.hex);
          m.emissiveIntensity = base.intensity;
        }
        if (!on && !accentRef) m.color.setHex(m.userData.baseColor as number);
      }
    }
  };

  const applyAccent = (colors: AccentColors) => {
    accentState.accent = colors.accent;
    accentState.hi = colors.hi;
    accentState.soft = colors.soft;
    accentState.lo = colors.lo;
    for (const { mat, kind } of accentMats) {
      const c = accentColor(kind);
      mat.color.copy(c);
      if (mat instanceof T.MeshStandardMaterial) mat.emissive.copy(c);
    }
    accentLight.color.copy(accentColor("accent"));
    applyHighlight(activeHighlight);
    paint();
  };

  const radius = compact ? 3.05 : 2.65;
  const target = new T.Vector3(0.0, 0.57, 0);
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
    wheelR.rotation.z = wheelAngle;
    wheelF.rotation.z = wheelAngle;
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
      wheelAngle = -spinCur * 0.6;
      applyHighlight(activeHighlight);
      paint();
      return;
    }
    still = false;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    clock += dt;
    const want = spinTarget / 100;
    /* Eased acceleration: the wheels take a moment to pick up and to coast down. */
    spinCur += (want - spinCur) * Math.min(1, dt * 2.8);
    wheelAngle -= spinCur * dt * 15;
    if (activeHighlight) {
      const pulse = 0.52 + 0.16 * Math.sin(clock * 4);
      for (const m of partMats[activeHighlight]) m.emissiveIntensity = pulse;
    }
    paint();
    raf = requestAnimationFrame(frame);
  };

  const kick = () => {
    if (raf) return;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
      wheelAngle = -(spinTarget / 100) * 0.6;
      applyHighlight(activeHighlight);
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

  /* ---------------------------------------------------------------- input */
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
    pitch = clamp(pitch + dy * 0.005, 0.04, 0.62);
    paint();
    if (still && !raf) {
      /* nothing else to schedule: the single paint above is the frame */
    }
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
    else if (e.key === "ArrowUp") pitch = clamp(pitch + 0.06, 0.04, 0.62);
    else if (e.key === "ArrowDown") pitch = clamp(pitch - 0.06, 0.04, 0.62);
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
      applyHighlight(activeHighlight);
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
            applyHighlight(activeHighlight);
            paint();
          } else kick();
        })
      : null;
  moMotion?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

  const unwatchAccent = watchAccent(applyAccent);

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(stage);

  applyHighlight(initial.highlight);
  resize();
  paint();
  kick();

  handleRef.current = {
    setHighlight: (next) => {
      applyHighlight(next);
      paint();
    },
    setSpin: (v) => {
      spinTarget = clamp(v, 0, 100);
      if (still) {
        wheelAngle = -(spinTarget / 100) * 0.6;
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
    const disposed = new Set<THREE.Material>();
    for (const key of PART_KEYS) {
      for (const m of partMats[key]) {
        if (!disposed.has(m)) {
          m.dispose();
          disposed.add(m);
        }
      }
    }
    accentMats.forEach(({ mat }) => {
      const m = mat as THREE.Material;
      if (!disposed.has(m)) {
        m.dispose();
        disposed.add(m);
      }
    });
    for (const m of [ground.material as THREE.Material, groundRing.material as THREE.Material]) {
      if (!disposed.has(m)) {
        m.dispose();
        disposed.add(m);
      }
    }
    renderer.dispose();
  };
}

/* ------------------------------------------------------------------ component */

export function EMoto3D({
  highlight = null,
  spin = 0,
  quality = "high",
  compact = false,
  label = "3D electric dirt bike",
  className,
}: EMoto3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<EMotoHighlight>(highlight);
  const spinRef = useRef(clamp(Number(spin) || 0, 0, 100));
  const [fallback, setFallback] = useState(false);

  highlightRef.current = highlight;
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
        cleanup = mount(
          T,
          renderer,
          stage,
          canvas,
          quality,
          compact,
          { highlight: highlightRef.current, spin: spinRef.current },
          handleRef,
        );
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
  }, [quality, compact]);

  useEffect(() => {
    handleRef.current?.setHighlight(highlight);
  }, [highlight]);

  useEffect(() => {
    handleRef.current?.setSpin(clamp(Number(spin) || 0, 0, 100));
  }, [spin]);

  const pct = Math.round(clamp(Number(spin) || 0, 0, 100));
  const windOn = pct > 2;

  return (
    <div className={`emoto3d${compact ? " emoto3d--compact" : ""}${className ? ` ${className}` : ""}`}>
      <div
        ref={stageRef}
        className="emoto3d-stage"
        role="img"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to rotate.${highlight ? ` Highlighted: ${EMOTO_PART_LABELS[highlight]}.` : ""}`}
      >
        {fallback ? (
          <div className="emoto3d-fallback">
            <EMoto2D highlight={highlight} />
          </div>
        ) : (
          <>
            <canvas ref={canvasRef} className="emoto3d-canvas" aria-hidden="true" />
            <div className={`emoto3d-wind${windOn ? " is-on" : ""}`} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            <span className="emoto3d-status" aria-hidden="true">
              {highlight ? (
                <>
                  Lit: <b>{EMOTO_PART_LABELS[highlight]}</b>
                </>
              ) : (
                "Drag to rotate"
              )}
            </span>
          </>
        )}
      </div>
      {fallback ? <p className="emoto3d-hint">Still view - 3D is off on this device.</p> : null}
    </div>
  );
}
