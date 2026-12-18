/**
 * EMoto3D — the shared electric dirt bike used by Build a Bike, Mods and Safety
 * and Hypothetical Speed.
 *
 * One silhouette, built from primitives at mount (no downloads, no imported
 * assets): an original compact electric dirt bike in the family of the Sur-Ron
 * Light Bee / Ultra Bee and Talaria Sting — twin-spar frame around a central
 * battery, mid-mounted motor by the swingarm pivot, long-travel forks, linkage
 * shock, flat seat and high fenders.
 *
 *   - two knobby wheels, frame, seat, fenders, handlebar
 *   - battery pack, motor, controller, forks + rear shock, simple chain
 *   - NO exhaust pipe, NO combustion engine block, NO fuel tank: it is an e-moto
 *
 * The lab passes `highlight` (an explicitly selected part) and `spin` (the
 * throttle grip, 0-100). The Mods lab also passes `mods` so each selected mod
 * changes the model itself: shunt level recolours the controller plates, weight
 * reduction removes stock removable parts, cooling adds visible fans, aero swaps
 * in a distinct fairing kit.
 *
 * Aero + weight reduction rule: weight reduction removes the STOCK removable
 * parts (kickstand/tail rack, shrouds and number plate, then fenders); the aero
 * kit is a separate added fairing set and stays visible whenever aero is on. So
 * both can be selected together without either one being dropped or the parts
 * overlapping: with both on you see the stripped bike plus the aero fairing.
 *
 * Pointer highlighting: a part lights up only when the pointer is over a
 * selectable part inside the 3D viewport (raycast on the bike) or when the lab
 * passes an explicit `highlight`. Hover is cleared when the pointer leaves the
 * viewport and suppressed while dragging to rotate.
 *
 * `three` is imported dynamically inside the effect so this never lands in the
 * shell chunk, the loop pauses off-screen and in a hidden tab, and reduced
 * motion gets a single static frame. If WebGL is unavailable the component draws
 * a flat 2D silhouette instead of failing.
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

export interface EMotoMods {
  /** Shunt modding level value (0 = off, 25 mild, 50 medium, 100 aggressive). */
  shunt: number;
  /** Weight reduction level value (0 = stock, 10 light, 20 medium, 30 extreme). */
  weight: number;
  /** Motor/controller cooling level value (0 = off, 30, 55, 80). */
  cooling: number;
  /** Aerodynamic mods level value (0 = stock, 15, 28, 40). */
  aero: number;
}

const NO_MODS: EMotoMods = { shunt: 0, weight: 0, cooling: 0, aero: 0 };

export const EMOTO_PART_LABELS: Record<EMotoPart, string> = {
  battery: "Battery pack",
  motor: "Motor",
  controller: "Controller",
  frame: "Frame and fairings",
  suspension: "Suspension",
  wheels: "Wheels and drivetrain",
};

export interface EMoto3DProps {
  highlight?: EMotoHighlight;
  /** Throttle grip, 0-100. Drives the eased wheel spin and the wind streaks. */
  spin?: number;
  quality?: LabQuality;
  compact?: boolean;
  label?: string;
  className?: string;
  /** Mods and Safety state: each enabled mod visibly changes the model. */
  mods?: Partial<EMotoMods>;
  /** Called when the pointer enters or leaves a 3D part (hover highlight). */
  onPartHover?: (part: EMotoPart | null) => void;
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
        <circle className="tire" cx="60" cy="112" r="27" />
        <circle className="tire" cx="200" cy="112" r="27" />
        <circle className="rim" cx="60" cy="112" r="19" />
        <circle className="rim" cx="200" cy="112" r="19" />
        {[-1, 0, 1].map((n) => (
          <g key={n}>
            <line className="part" x1={60 + n * 9} y1="100" x2={60 - n * 9} y2="124" />
            <line className="part" x1={200 + n * 9} y1="100" x2={200 - n * 9} y2="124" />
          </g>
        ))}
        <circle className="part-fill" cx="60" cy="112" r="5" />
        <circle className="part-fill" cx="200" cy="112" r="5" />
      </g>
      {/* frame and seat */}
      <g className={cls("frame")}>
        <path d="M180 42 L150 106 L106 108 M180 42 L166 48 L118 50 M104 108 L60 112 M118 50 L106 96" />
        <path d="M118 50 L96 50 L72 54 L56 52 M180 44 L172 30 M166 48 L196 84 L200 112" />
        <path d="M118 48 Q98 40 70 48" strokeWidth="5" />
        <path d="M172 78 L152 110" />
        <path d="M94 96 L82 84 M74 52 L66 70" />
      </g>
      {/* suspension */}
      <g className={cls("suspension")}>
        <path d="M182 40 L196 108 M188 40 L202 106" />
        <path d="M118 54 L102 92" />
        <path d="M110 62 L126 62 M106 72 L122 72 M102 82 L118 82" />
      </g>
      {/* battery */}
      <g className={clsFill("battery")}>
        <rect x="96" y="58" width="42" height="32" rx="4" />
        <path className="part" d="M102 68 H132 M102 76 H132 M102 84 H132" strokeWidth="1.4" />
      </g>
      {/* controller (above the pack) */}
      <g className={clsFill("controller")}>
        <rect x="138" y="46" width="24" height="11" rx="2" />
      </g>
      {/* motor */}
      <g className={clsFill("motor")}>
        <circle cx="112" cy="100" r="13" />
        <circle className="rim" cx="112" cy="100" r="5" strokeWidth="2" />
      </g>
    </svg>
  );
}

/* ------------------------------------------------------------------ 3D scene */

interface Handle {
  setHighlight(h: EMotoHighlight): void;
  setSpin(v: number): void;
  setMods(m: Partial<EMotoMods>): void;
  paint(): void;
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: LabQuality,
  compact: boolean,
  initial: { highlight: EMotoHighlight; spin: number; mods: EMotoMods },
  handleRef: { current: Handle | null },
  hoverRef: { current: (part: EMotoPart | null) => void },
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
  const frameDark = mk(0x39455a, "frame", { metalness: 0.4, roughness: 0.5 });
  const seatMat = mk(0x232b38, "frame", { roughness: 0.88, metalness: 0.08 });
  const headMat = mkAccent("hi", "frame", { emissiveIntensity: 0.45 });
  const tireMat = mk(0x151a22, "wheels", { roughness: 0.92, metalness: 0.06 });
  const spokeMat = mk(0xaab6c8, "wheels", { metalness: 0.6, roughness: 0.34 });
  const rimMat = mkAccent("accent", "wheels", { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.2 });
  const chainMat = mk(0x2b3038, "wheels", { metalness: 0.55, roughness: 0.45 });
  const batteryMat = mk(0x2a3648, "battery", { metalness: 0.4, roughness: 0.42 });
  const batteryTrim = mkAccent("accent", "battery", { metalness: 0.3, roughness: 0.36, emissiveIntensity: 0.28 });
  const motorMat = mk(0x66748a, "motor", { metalness: 0.5, roughness: 0.38 });
  const motorTrim = mkAccent("accent", "motor", { metalness: 0.4, roughness: 0.34, emissiveIntensity: 0.28 });
  const ctrlMat = mk(0x3c4a60, "controller", { metalness: 0.4, roughness: 0.46 });
  const ctrlTrim = mkAccent("soft", "controller", { metalness: 0.35, roughness: 0.4, emissiveIntensity: 0.24 });
  /* The shunt plates live on the controller only. Their colour and emissive are
     owned by applyShuntLook() so the stock box is unchanged until a shunt level is on. */
  const shuntMat = mk(0x3c4a60, "controller", { metalness: 0.4, roughness: 0.4 });
  const forkMat = mk(0x7d8ca3, "suspension", { metalness: 0.55, roughness: 0.34 });
  const forkLower = mk(0x3b4659, "suspension", { metalness: 0.4, roughness: 0.46 });
  const shockMat = mk(0x8796ad, "suspension", { metalness: 0.55, roughness: 0.36 });
  const springMat = mkAccent("accent", "suspension", { metalness: 0.4, roughness: 0.36, emissiveIntensity: 0.26 });
  /* Aero kit materials: a glossier, darker blue so the kit reads as added bodywork. */
  const aeroMat = mk(0x2f4d70, "frame", { metalness: 0.55, roughness: 0.28, emissiveIntensity: 0.06 });
  const aeroGlass = mk(0x9fc8e8, "frame", {
    metalness: 0.2,
    roughness: 0.15,
    transparent: true,
    opacity: 0.55,
    emissiveIntensity: 0.12,
  });
  const fanMat = mk(0x1c232d, "motor", { metalness: 0.4, roughness: 0.55 });
  const fanBladeMat = mkAccent("accent", "motor", { metalness: 0.3, roughness: 0.42, emissiveIntensity: 0.3 });

  /* ---------------------------------------------------------------- helpers */
  const up = new T.Vector3(0, 1, 0);
  const xAxis = new T.Vector3(1, 0, 0);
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
  /** A rectangular beam from point a to point b (frame rails, swingarm, chain runs). */
  const beam = (
    a: [number, number, number],
    b: [number, number, number],
    w: number,
    h: number,
    m: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(new T.BoxGeometry(len, h, w), m);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(xAxis, dir.normalize());
    parent.add(mesh);
    return mesh;
  };

  const bike = new T.Group();
  scene.add(bike);

  /* ---------------------------------------------------------------- wheels */
  const REAR = { x: -0.76, y: 0.34 };
  const FRONT = { x: 0.78, y: 0.34 };
  const tireGeo = new T.TorusGeometry(0.272, 0.062, high ? 10 : 7, high ? 28 : 18);
  const rimGeo = new T.TorusGeometry(0.222, 0.016, 8, high ? 28 : 18);
  const hubGeo = new T.CylinderGeometry(0.05, 0.05, 0.17, 12);
  const knobGeo = new T.BoxGeometry(0.046, 0.054, 0.13);

  const makeWheel = (front: boolean) => {
    const g = new T.Group();
    g.userData.part = "wheels";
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
      tube([0, 0, 0], [Math.cos(a) * 0.214, Math.sin(a) * 0.214, 0], 0.006, spokeMat, g, 5);
    }
    const knobs = high ? 16 : 12;
    for (let i = 0; i < knobs; i++) {
      const a = (i / knobs) * Math.PI * 2;
      const knob = new T.Mesh(knobGeo, tireMat);
      knob.position.set(Math.cos(a) * 0.318, Math.sin(a) * 0.318, 0);
      knob.rotation.z = a + Math.PI / 2;
      g.add(knob);
    }
    if (front) {
      const disc = new T.Mesh(new T.CylinderGeometry(0.105, 0.105, 0.012, 16), spokeMat);
      disc.rotation.x = Math.PI / 2;
      disc.position.z = 0.09;
      g.add(disc);
    } else {
      /* Rear sprocket on the chain side. */
      const sprocket = new T.Mesh(new T.CylinderGeometry(0.095, 0.095, 0.016, 18), chainMat);
      sprocket.rotation.x = Math.PI / 2;
      sprocket.position.z = 0.13;
      g.add(sprocket);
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
  frameG.userData.part = "frame";
  bike.add(frameG);

  const HEAD_TOP: [number, number, number] = [0.47, 1.02, 0];
  const HEAD_BOT: [number, number, number] = [0.51, 0.86, 0];
  tube(HEAD_BOT, HEAD_TOP, 0.035, frameMat, frameG, 12); // head tube
  for (const z of [-0.075, 0.075]) {
    tube([0.49, 0.86, z], [0.13, 0.44, z], 0.027, frameMat, frameG); // down tube / main spar
    tube([0.46, 0.95, z], [0.06, 0.88, z], 0.024, frameMat, frameG); // tank rail front
    tube([0.06, 0.88, z], [-0.44, 0.9, z], 0.024, frameMat, frameG); // seat rail / subframe
    tube([0.13, 0.44, z], [-0.22, 0.44, z], 0.028, frameMat, frameG); // cradle under the pack
    tube([-0.22, 0.44, z], [-0.27, 0.53, z], 0.03, frameMat, frameG); // swingarm pivot plate
    tube([-0.3, 0.88, z], [-0.25, 0.52, z], 0.02, frameMat, frameG); // subframe strut
    tube([-0.44, 0.9, z], [-0.67, 0.94, z], 0.022, frameMat, frameG); // tail rail
  }
  tube([0.13, 0.44, -0.13], [0.13, 0.44, 0.13], 0.022, frameMat, frameG); // bottom cross tube
  tube([-0.22, 0.44, -0.13], [-0.22, 0.44, 0.13], 0.022, frameMat, frameG);
  tube([0.46, 0.98, 0], [0.45, 1.09, 0], 0.02, frameMat, frameG); // stem
  tube([0.45, 1.09, -0.29], [0.45, 1.09, 0.29], 0.016, frameMat, frameG); // handlebar
  tube([0.45, 1.09, -0.29], [0.45, 1.09, -0.17], 0.028, seatMat, frameG); // grips
  tube([0.45, 1.09, 0.17], [0.45, 1.09, 0.29], 0.028, seatMat, frameG);
  box(0.1, 0.062, 0.15, seatMat, 0.5, 1.14, 0, frameG); // display
  box(0.012, 0.036, 0.11, headMat, 0.552, 1.14, 0, frameG);
  /* Footpegs near the pivot. */
  for (const z of [-0.2, 0.2]) {
    box(0.16, 0.026, 0.04, frameDark, -0.2, 0.43, z, frameG);
  }
  /* Flat MX seat. */
  const seat = box(0.56, 0.075, 0.21, seatMat, -0.13, 0.93, 0, frameG);
  seat.rotation.z = -0.025;
  box(0.3, 0.028, 0.22, frameDark, 0.03, 0.43, 0, frameG); // skid plate

  /* Swingarm: twin tapered beams from the pivot to the rear axle. */
  for (const z of [-0.085, 0.085]) {
    beam([-0.25, 0.52, z], [-0.76, 0.34, z], 0.042, 0.078, frameMat, frameG);
  }
  tube([-0.36, 0.48, -0.085], [-0.36, 0.48, 0.085], 0.022, frameDark, frameG); // swingarm brace
  tube([-0.62, 0.4, -0.075], [-0.62, 0.4, 0.075], 0.018, frameDark, frameG);

  /* ---------------------------------------------------------------- battery */
  const battery = new T.Group();
  battery.userData.part = "battery";
  bike.add(battery);
  box(0.44, 0.34, 0.3, batteryMat, 0.0, 0.68, 0, battery);
  box(0.46, 0.05, 0.32, frameDark, 0.0, 0.87, 0, battery); // tank top / latch
  box(0.07, 0.028, 0.16, batteryTrim, -0.06, 0.9, 0, battery); // latch handle
  for (const z of [-0.153, 0.153]) {
    for (let i = 0; i < 3; i++) {
      box(0.36, 0.032, 0.014, batteryTrim, 0.0, 0.58 + i * 0.09, z, battery);
    }
  }
  box(0.09, 0.02, 0.31, batteryTrim, 0.0, 0.84, 0, battery);

  /* ---------------------------------------------------------------- motor */
  const motor = new T.Group();
  motor.userData.part = "motor";
  motor.position.set(-0.09, 0.46, 0);
  bike.add(motor);
  const can = new T.Mesh(new T.CylinderGeometry(0.15, 0.15, 0.26, 20), motorMat);
  can.rotation.x = Math.PI / 2;
  motor.add(can);
  for (const z of [-0.08, 0, 0.08]) {
    const fin = new T.Mesh(new T.CylinderGeometry(0.168, 0.168, 0.016, 20), motorMat);
    fin.rotation.x = Math.PI / 2;
    fin.position.z = z;
    motor.add(fin);
  }
  const motorRing = new T.Mesh(new T.TorusGeometry(0.1, 0.014, 8, 22), motorTrim);
  motorRing.position.z = 0.135;
  motor.add(motorRing);
  const sprocket = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 0.02, 16), motorTrim);
  sprocket.rotation.x = Math.PI / 2;
  sprocket.position.z = 0.145;
  motor.add(sprocket);
  box(0.1, 0.05, 0.3, frameDark, 0.0, 0.33, 0, motor); // lower motor guard

  /* Simple chain runs between the motor sprocket and the rear sprocket. */
  const chainG = new T.Group();
  chainG.userData.part = "wheels";
  bike.add(chainG);
  beam([-0.09, 0.52, 0.145], [-0.76, 0.435, 0.13], 0.014, 0.022, chainMat, chainG);
  beam([-0.09, 0.4, 0.145], [-0.76, 0.245, 0.13], 0.014, 0.022, chainMat, chainG);

  /* ---------------------------------------------------------------- controller */
  const controller = new T.Group();
  controller.userData.part = "controller";
  controller.position.set(0.06, 0.91, 0);
  bike.add(controller);
  box(0.28, 0.085, 0.22, ctrlMat, 0, 0, 0, controller);
  for (const z of [-0.113, 0.113]) {
    box(0.22, 0.018, 0.008, ctrlTrim, 0, -0.02, z, controller);
    box(0.22, 0.018, 0.008, ctrlTrim, 0, 0.02, z, controller);
  }
  /* Shunt plates sit on both sides of the controller box: mild amber-red, medium
     deep red, aggressive vivid red. Only these plates change with the shunt mod. */
  for (const z of [-0.124, 0.124]) {
    box(0.2, 0.05, 0.016, shuntMat, 0, 0, z, controller);
  }
  box(0.03, 0.07, 0.16, shuntMat, 0.148, 0, 0, controller);

  /* ---------------------------------------------------------------- cooling fans */
  const fans = new T.Group();
  fans.userData.part = "motor";
  fans.visible = false;
  bike.add(fans);
  const fanBlades: THREE.Object3D[] = [];
  const FAN_R = 0.125;
  const fanPlaces: [number, number, number][] = [
    [-0.09, 0.46, 0.17],
    [-0.09, 0.46, -0.17],
  ];
  for (const [fx, fy, fz] of fanPlaces) {
    const g = new T.Group();
    g.position.set(fx, fy, fz);
    const housing = new T.Mesh(new T.CylinderGeometry(FAN_R + 0.012, FAN_R + 0.012, 0.03, 20, 1, true), fanMat);
    housing.rotation.x = Math.PI / 2;
    g.add(housing);
    const rim = new T.Mesh(new T.TorusGeometry(FAN_R + 0.012, 0.011, 6, 20), fanMat);
    g.add(rim);
    const hub = new T.Mesh(new T.CylinderGeometry(0.03, 0.03, 0.036, 10), fanMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    const blades = new T.Group();
    blades.position.z = fz > 0 ? 0.004 : -0.004;
    for (let i = 0; i < 5; i++) {
      const b = new T.Mesh(new T.BoxGeometry(FAN_R - 0.03, 0.034, 0.01), fanBladeMat);
      const half = (FAN_R - 0.03) / 2 + 0.025;
      const a = (i / 5) * Math.PI * 2;
      b.position.set(Math.cos(a) * half, Math.sin(a) * half, 0);
      b.rotation.z = a + 0.45;
      blades.add(b);
    }
    g.add(blades);
    fanBlades.push(blades);
    fans.add(g);
  }
  /* One fan blowing across the controller from the front. */
  {
    const g = new T.Group();
    g.position.set(0.06, 0.99, 0);
    const ring = new T.Mesh(new T.TorusGeometry(0.09, 0.011, 6, 18), fanMat);
    ring.rotation.x = Math.PI / 2;
    g.add(ring);
    const hub = new T.Mesh(new T.CylinderGeometry(0.022, 0.022, 0.03, 8), fanMat);
    g.add(hub);
    const blades = new T.Group();
    blades.position.y = 0.004;
    for (let i = 0; i < 4; i++) {
      const b = new T.Mesh(new T.BoxGeometry(0.07, 0.026, 0.008), fanBladeMat);
      const a = (i / 4) * Math.PI * 2;
      b.position.set(Math.cos(a) * 0.048, 0, Math.sin(a) * 0.048);
      b.rotation.y = -a + 0.5;
      blades.add(b);
    }
    g.add(blades);
    fanBlades.push(blades);
    fans.add(g);
  }

  /* ---------------------------------------------------------------- suspension */
  const susp = new T.Group();
  susp.userData.part = "suspension";
  bike.add(susp);
  for (const z of [-0.078, 0.078]) {
    tube([0.448, 1.0, z], [0.66, 0.56, z], 0.03, forkMat, susp); // upper fork (inverted)
    tube([0.66, 0.56, z], [FRONT.x, FRONT.y, z], 0.025, forkLower, susp); // lower fork
  }
  box(0.11, 0.045, 0.25, forkMat, 0.452, 0.985, 0, susp); // top clamp
  box(0.07, 0.036, 0.24, forkMat, 0.425, 0.9, 0, susp); // lower clamp
  /* Rear shock: runs from the under-seat mount down to the swingarm linkage. */
  const shockA = new T.Vector3(-0.02, 0.86, 0);
  const shockB = new T.Vector3(-0.32, 0.48, 0);
  tube([shockA.x, shockA.y, 0], [shockB.x, shockB.y, 0], 0.034, shockMat, susp);
  const shockDir = new T.Vector3().subVectors(shockB, shockA).normalize();
  const shockQ = new T.Quaternion().setFromUnitVectors(up, shockDir);
  for (let i = 0; i < 7; i++) {
    const t = 0.16 + i * 0.1;
    const collar = new T.Mesh(new T.CylinderGeometry(0.058, 0.058, 0.026, 14), springMat);
    collar.position.copy(shockA).lerp(shockB, t);
    collar.quaternion.copy(shockQ);
    susp.add(collar);
  }
  /* Linkage arm between shock and swingarm. */
  tube([-0.32, 0.48, 0.1], [-0.36, 0.48, 0.1], 0.018, shockMat, susp);
  tube([-0.32, 0.48, -0.1], [-0.36, 0.48, -0.1], 0.018, shockMat, susp);

  /* ---------------------------------------------------------------- stock removable parts */
  /* The baseline bike's plastics. Weight reduction removes these in stages while
     the frame, battery, motor and wheels stay put. The aero kit is separate. */
  const fairLight = new T.Group(); // kickstand + rear rack / tail extension
  fairLight.userData.part = "frame";
  bike.add(fairLight);
  {
    const stand = box(0.028, 0.38, 0.028, frameDark, -0.06, 0.21, 0.12, fairLight);
    stand.rotation.z = 0.38;
    box(0.26, 0.026, 0.16, frameDark, -0.7, 0.965, 0, fairLight).rotation.z = -0.14; // rear rack
    box(0.05, 0.08, 0.03, frameDark, -0.58, 0.93, 0, fairLight); // rack post
  }
  const fairMedium = new T.Group(); // number plate shroud + side shrouds
  fairMedium.userData.part = "frame";
  bike.add(fairMedium);
  {
    box(0.05, 0.18, 0.2, frameMat, 0.57, 0.94, 0, fairMedium); // headlight / number plate
    box(0.02, 0.085, 0.12, headMat, 0.598, 0.94, 0, fairMedium); // lens
    for (const z of [-0.17, 0.17]) {
      const shroud = box(0.2, 0.27, 0.028, frameMat, 0.27, 0.8, z, fairMedium);
      shroud.rotation.z = 0.48;
    }
  }
  const fairHeavy = new T.Group(); // fenders
  fairHeavy.userData.part = "frame";
  bike.add(fairHeavy);
  {
    const ff = box(0.38, 0.028, 0.17, frameMat, 0.72, 0.77, 0, fairHeavy);
    ff.rotation.z = -0.32;
    const rf = box(0.34, 0.028, 0.16, frameMat, -0.63, 0.86, 0, fairHeavy);
    rf.rotation.z = 0.26;
  }

  /* ---------------------------------------------------------------- aero kit */
  /* A separate added fairing set: stays visible when weight reduction is on too. */
  const aeroKit = new T.Group();
  aeroKit.userData.part = "frame";
  aeroKit.visible = false;
  bike.add(aeroKit);
  const aeroBase = new T.Group(); // fairing + windscreen (level 15+)
  aeroKit.add(aeroBase);
  {
    /* Streamlined nose cone + upper fairing, flatter than a ball so it reads as bodywork. */
    const cowl = new T.Mesh(new T.SphereGeometry(0.13, 16, 12), aeroMat);
    cowl.scale.set(1.8, 0.76, 1.2);
    cowl.position.set(0.51, 0.97, 0);
    aeroBase.add(cowl);
    const nose = new T.Mesh(new T.CylinderGeometry(0.085, 0.085, 0.3, 14), aeroMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0.68, 0.965, 0);
    aeroBase.add(nose);
    const fairBody = box(0.2, 0.2, 0.3, aeroMat, 0.36, 0.93, 0, aeroBase);
    fairBody.rotation.z = 0.25;
    const screen = box(0.025, 0.28, 0.3, aeroGlass, 0.55, 1.22, 0, aeroBase);
    screen.rotation.z = -0.4;
    box(0.012, 0.03, 0.22, headMat, 0.655, 0.99, 0, aeroBase); // nose accent strip
    beam([0.36, 0.52, 0], [0.08, 0.39, 0], 0.28, 0.04, aeroMat, aeroBase); // belly pan
  }
  const aeroSide = new T.Group(); // side aero panels (level 28+)
  aeroKit.add(aeroSide);
  {
    for (const z of [-0.185, 0.185]) {
      const p = box(0.46, 0.26, 0.03, aeroMat, -0.02, 0.74, z, aeroSide);
      p.rotation.z = 0.06;
      box(0.34, 0.022, 0.012, headMat, -0.02, 0.78, z + (z > 0 ? 0.017 : -0.017), aeroSide);
    }
  }
  const aeroFull = new T.Group(); // wheel covers + tail fairing (level 40)
  aeroKit.add(aeroFull);
  {
    for (const w of [REAR, FRONT]) {
      for (const z of [-0.1, 0.1]) {
        const cover = new T.Mesh(new T.CylinderGeometry(0.205, 0.205, 0.014, 22), aeroMat);
        cover.rotation.x = Math.PI / 2;
        cover.position.set(w.x, w.y, z);
        aeroFull.add(cover);
        const ring = new T.Mesh(new T.TorusGeometry(0.205, 0.008, 6, 24), headMat);
        ring.position.set(w.x, w.y, z + (z > 0 ? 0.012 : -0.012));
        aeroFull.add(ring);
      }
    }
    const tail = box(0.34, 0.06, 0.2, aeroMat, -0.66, 0.94, 0, aeroFull);
    tail.rotation.z = -0.14;
    box(0.3, 0.02, 0.16, headMat, -0.67, 0.975, 0, aeroFull).rotation.z = -0.14;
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
  let explicitHighlight: Highlight = initial.highlight;
  let hoverPart: Highlight = null;
  let activeHighlight: Highlight = null;
  let mods: EMotoMods = { ...NO_MODS, ...initial.mods };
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

  /** Shunt level look: only the controller's shunt plates change. */
  const applyShuntLook = () => {
    const v = mods.shunt;
    let color = 0x3c4a60;
    let emissive = 0x000000;
    let intensity = 0;
    if (v > 0 && v <= 30) {
      color = 0xe08a5a;
      emissive = 0x9a3412;
      intensity = 0.5;
    } else if (v > 30 && v <= 70) {
      color = 0xc0392b;
      emissive = 0x991b1b;
      intensity = 0.95;
    } else if (v > 70) {
      color = 0xff2b2b;
      emissive = 0xff1e1e;
      intensity = 1.7;
    }
    shuntMat.color.setHex(color);
    shuntMat.emissive.setHex(emissive);
    shuntMat.emissiveIntensity = intensity;
    baseInfo.set(shuntMat, { hex: `#${shuntMat.emissive.getHexString()}`, intensity });
    if (activeHighlight === "controller") {
      shuntMat.emissive.copy(accentColor("accent"));
      shuntMat.emissiveIntensity = 0.5;
    }
  };

  const applyHighlight = (next: Highlight) => {
    activeHighlight = next;
    for (const key of PART_KEYS) {
      const on = key === next;
      for (const m of partMats[key]) {
        if (m === shuntMat) continue;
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
    applyShuntLook();
  };

  const refreshHighlight = () => {
    const effective = hoverPart ?? explicitHighlight;
    if (effective !== activeHighlight) applyHighlight(effective);
  };

  const setHover = (part: Highlight) => {
    if (part === hoverPart) return;
    hoverPart = part;
    hoverRef.current(part);
    stage.classList.toggle("is-hot", !!part);
    refreshHighlight();
    if (still) paint();
  };

  /** Each enabled mod changes the model itself. */
  const applyMods = () => {
    /* Shunt: controller plates only. */
    applyShuntLook();
    /* Weight reduction: stock removable parts disappear in stages. */
    fairLight.visible = !(mods.weight >= 10);
    fairMedium.visible = !(mods.weight >= 20);
    fairHeavy.visible = !(mods.weight >= 30);
    /* Cooling: fans appear at the motor / controller. */
    fans.visible = mods.cooling > 0;
    /* Aero: distinct fairing kit replaces the stock bodywork look. */
    aeroKit.visible = mods.aero > 0;
    aeroBase.visible = mods.aero >= 15;
    aeroSide.visible = mods.aero >= 28;
    aeroFull.visible = mods.aero >= 40;
    if (activeHighlight === "controller") applyShuntLook();
    if (still) paint();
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
    if (fans.visible) {
      for (const blades of fanBlades) blades.rotation.z += dt * (3 + spinCur * 24);
    }
    if (activeHighlight) {
      const pulse = 0.52 + 0.16 * Math.sin(clock * 4);
      for (const m of partMats[activeHighlight]) {
        if (m === shuntMat) continue;
        m.emissiveIntensity = pulse;
      }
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
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();

  const pickPart = (clientX: number, clientY: number): EMotoPart | null => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(bike, true);
    for (const hit of hits) {
      let o: THREE.Object3D | null = hit.object;
      while (o) {
        const p = o.userData.part as EMotoPart | undefined;
        if (p) return p;
        o = o.parent;
      }
    }
    return null;
  };

  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    setHover(null);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* drag still works without capture */
    }
  };
  const onPointerMove = (e: PointerEvent) => {
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw = clamp(yaw - dx * 0.008, 0.1, 1.35);
      pitch = clamp(pitch + dy * 0.005, 0.04, 0.62);
      paint();
      return;
    }
    /* Hover highlight only while the pointer is over a part of the bike. */
    setHover(pickPart(e.clientX, e.clientY));
  };
  const onPointerUp = (e: PointerEvent) => {
    dragging = false;
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };
  const onPointerLeave = () => {
    if (!dragging) setHover(null);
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
  canvas.addEventListener("pointerleave", onPointerLeave);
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

  applyMods();
  applyHighlight(initial.highlight);
  resize();
  paint();
  kick();

  handleRef.current = {
    setHighlight: (next) => {
      explicitHighlight = next;
      refreshHighlight();
      paint();
    },
    setSpin: (v) => {
      spinTarget = clamp(v, 0, 100);
      if (still) {
        wheelAngle = -(spinTarget / 100) * 0.6;
        paint();
      }
    },
    setMods: (next) => {
      mods = { ...NO_MODS, ...next };
      applyMods();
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
    canvas.removeEventListener("pointerleave", onPointerLeave);
    stage.removeEventListener("keydown", onKey);
    stage.classList.remove("is-hot");
    hoverRef.current(null);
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
  mods,
  onPartHover,
}: EMoto3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<EMotoHighlight>(highlight);
  const spinRef = useRef(clamp(Number(spin) || 0, 0, 100));
  const modsRef = useRef<EMotoMods>({ ...NO_MODS, ...mods });
  const hoverCbRef = useRef(onPartHover);
  const [fallback, setFallback] = useState(false);
  const [hovered, setHovered] = useState<EMotoPart | null>(null);

  highlightRef.current = highlight;
  spinRef.current = clamp(Number(spin) || 0, 0, 100);
  modsRef.current = { ...NO_MODS, ...mods };
  hoverCbRef.current = onPartHover;

  const hoverBridgeRef = useRef<(part: EMotoPart | null) => void>(() => {});
  hoverBridgeRef.current = (part) => {
    setHovered((prev) => (prev === part ? prev : part));
    hoverCbRef.current?.(part);
  };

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
          { highlight: highlightRef.current, spin: spinRef.current, mods: modsRef.current },
          handleRef,
          hoverBridgeRef,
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

  const modsKey = `${mods?.shunt ?? 0}|${mods?.weight ?? 0}|${mods?.cooling ?? 0}|${mods?.aero ?? 0}`;
  useEffect(() => {
    handleRef.current?.setMods(modsRef.current);
    // Deliberately keyed on the four numbers so a new object literal with equal
    // values does not rebuild materials on every render.
  }, [modsKey]);

  const pct = Math.round(clamp(Number(spin) || 0, 0, 100));
  const windOn = pct > 2;
  const lit = hovered ?? highlight;

  return (
    <div className={`emoto3d${compact ? " emoto3d--compact" : ""}${className ? ` ${className}` : ""}`}>
      <div
        ref={stageRef}
        className="emoto3d-stage"
        role="img"
        tabIndex={0}
        aria-label={`${label}. Use the arrow keys to rotate.${lit ? ` Highlighted: ${EMOTO_PART_LABELS[lit]}.` : ""}`}
      >
        {fallback ? (
          <div className="emoto3d-fallback">
            <EMoto2D highlight={lit} />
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
              {lit ? (
                <>
                  Lit: <b>{EMOTO_PART_LABELS[lit]}</b>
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
