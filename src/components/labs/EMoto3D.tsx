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
 * The lab passes `highlight` (an explicitly selected part), `spin` (the
 * throttle grip, 0-100) and `brake` (brake lever input, 0-100). The Mods lab also
 * passes `mods` so each selected mod changes the model itself: shunt level
 * recolours the controller plates, weight reduction removes stock removable
 * parts, cooling adds visible fans, aero adds wheel discs on both wheels.
 *
 * Aero + weight reduction rule: weight reduction removes the STOCK removable
 * parts (fork guards and tail tip, then shrouds and number plate, then fenders);
 * aero is a recessed disc insert on each side of both wheels, inside the rim and
 * inside the tyre width, clear of the brake rotor, sprocket, fork and swingarm (the
 * exact radii and offsets are measured with scripts/model/solve_aero_disc.py). Off
 * restores stock wheels.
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
import type { BuildChoices } from "../../lib/buildModel";
import { buildBikeModel, type BikeMatFactory } from "./emotoBuild";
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
  /** Brake input, 0-100: squeezes the silver brake levers (front lever leads). */
  brake?: number;
  quality?: LabQuality;
  compact?: boolean;
  label?: string;
  className?: string;
  /** Mods and Safety state: each enabled mod visibly changes the model. */
  mods?: Partial<EMotoMods>;
  /** Called when the pointer enters or leaves a 3D part (hover highlight). */
  onPartHover?: (part: EMotoPart | null) => void;
  /** The build shown on the model: frame, tire tread, battery, motor, controller, colour. */
  choices?: BuildChoices;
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
  setBrake(v: number): void;
  setMods(m: Partial<EMotoMods>): void;
  zoomBy(factor: number): void;
  resetView(): void;
  paint(): void;
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: LabQuality,
  compact: boolean,
  initial: { highlight: EMotoHighlight; spin: number; brake: number; mods: EMotoMods; choices?: BuildChoices },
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
    m.userData.baseColor = c.getHex();
    partMats[group].push(m);
    accentMats.push({ mat: m, kind });
    return m;
  };

  /* Aero disc material: a glossier, darker blue so the discs read as added parts. */
  const aeroMat = mk(0x2f4d70, "frame", { metalness: 0.55, roughness: 0.28, emissiveIntensity: 0.06 });
  const fanMat = mk(0x1c232d, "motor", { metalness: 0.4, roughness: 0.55 });
  /* Fan blades keep their own fixed finish on the fan assembly: theme accent and frame
     paint never move onto a fan, and a fan never reads as part of the seat beside it. */
  const fanBladeMat = mk(0x5b7184, "motor", { metalness: 0.35, roughness: 0.42 });

  /* ---------------------------------------------------------------- helpers */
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

  /* ---------------------------------------------------------------- shared bike model */
  /* Same builder and asset mapping as Ride Your Setup. Choosing a different frame, tire
     tread, battery, motor, controller or colour rebuilds the model through the effect key. */
  const matFactory: BikeMatFactory = {
    solid: (part, hex, o) => mk(hex, part, o as THREE.MeshStandardMaterialParameters),
    accent: (kind, part, o) => mkAccent(kind, part, o as THREE.MeshStandardMaterialParameters),
  };
  const built = buildBikeModel(T, matFactory, initial.choices, { quality: high ? "high" : "low" });
  bike.add(built.root);
  const wheelR = built.rearWheel;
  const wheelF = built.frontWheel;
  built.setBrake(clamp(initial.brake, 0, 100) / 100);
  /* The dirt frame swaps to the real Ultra Bee assembly (wheel centres sit at y=0.3175
     with a 0.3175 m tyre radius); other frames keep the procedural dimensions. */
  const realDirt = !!built.root.userData.realDirt;
  const fairLight = built.fairLight;
  const fairMedium = built.fairMedium;
  const fairHeavy = built.fairHeavy;
  const shuntMat = built.shuntMat as THREE.MeshStandardMaterial;
  const headMat = mkAccent("hi", "frame", { emissiveIntensity: 0.45 });

  /* ---------------------------------------------------------------- cooling fans */
  /* Each fan is bolted to the part it cools: a short ducted shroud sits against the casing and
     two bracket arms tie the shroud to the part. Nothing floats and nothing sits on the battery lid. */
  const fans = new T.Group();
  fans.userData.part = "motor";
  fans.visible = false;
  bike.add(fans);
  const fanBlades: THREE.Object3D[] = [];
  const shroudMat = mk(0x2a323d, "motor", { metalness: 0.5, roughness: 0.45, side: T.DoubleSide });
  const mountMat = mk(0x3a4452, "motor", { metalness: 0.55, roughness: 0.42 });
  /** One side-mounted fan facing +Z (mirrored for the other side), with its own shroud and bracket. */
  const addSideFan = (
    cx: number,
    cy: number,
    z: number,
    r: number,
    gap: number,
    parent: THREE.Group,
    part: "motor" | "controller",
  ) => {
    const g = new T.Group();
    g.userData.part = part;
    g.position.set(cx, cy, z);
    const side = z >= 0 ? 1 : -1;
    if (side < 0) g.rotation.y = Math.PI;
    const duct = Math.min(0.035, gap);
    const shroud = new T.Mesh(new T.CylinderGeometry(r + 0.012, r + 0.016, duct, 20, 1, true), shroudMat);
    shroud.rotation.x = Math.PI / 2;
    shroud.position.z = -duct / 2;
    g.add(shroud);
    const rim = new T.Mesh(new T.TorusGeometry(r + 0.01, 0.009, 6, 20), fanMat);
    g.add(rim);
    const hub = new T.Mesh(new T.CylinderGeometry(0.026, 0.026, 0.03, 10), fanMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    const blades = new T.Group();
    blades.position.z = 0.004;
    for (let i = 0; i < 5; i++) {
      const b = new T.Mesh(new T.BoxGeometry(r - 0.022, 0.028, 0.008), fanBladeMat);
      const half = (r - 0.022) / 2 + 0.02;
      const a = (i / 5) * Math.PI * 2;
      b.position.set(Math.cos(a) * half, Math.sin(a) * half, 0);
      b.rotation.z = a + 0.45;
      blades.add(b);
    }
    g.add(blades);
    fanBlades.push(blades);
    /* Bracket: two arms from the shroud back to the part casing, plus a strap across the duct. */
    const armLen = Math.max(0.03, gap + 0.012);
    for (const sy of [-1, 1]) {
      box(0.022, 0.026, armLen, mountMat, 0, sy * (r + 0.006), -armLen / 2 - 0.004, g);
    }
    box(2 * (r + 0.02), 0.018, 0.012, mountMat, 0, r + 0.012, -duct * 0.6, g);
    parent.add(g);
  };
  const motorX = realDirt ? -0.092 : -0.085;
  const motorY = realDirt ? 0.4 : 0.45;
  const ctrlX = realDirt ? -0.128 : 0.055;
  const ctrlY = realDirt ? 0.692 : 0.905;
  /* Two fans on the motor case, one on each side. */
  addSideFan(motorX, motorY, realDirt ? 0.178 : 0.2, 0.1, 0.04, fans, "motor");
  addSideFan(motorX, motorY, realDirt ? -0.178 : -0.2, 0.1, 0.04, fans, "motor");
  /* One smaller fan on the controller case, on the side facing the default camera. */
  addSideFan(ctrlX, ctrlY, realDirt ? 0.168 : 0.19, 0.066, 0.04, fans, "controller");

  /* ---------------------------------------------------------------- aero wheel discs */
  /* Aero is a recessed disc insert on each side of both wheels: an annulus plate inside
     the rim (outer radius 0.190 m, inside the rim's inner edge at 0.193), inside the tyre
     width (front tyre half width 0.048, rear 0.071) and clear of every other mesh. The
     front disc sits at |z| 0.032..0.038 (spokes end at 0.030, fork starts at 0.040, rotor
     at 0.073..0.083); the rear disc at |z| 0.044..0.050 (sprocket at 0.07..0.09, swingarm
     arm at 0.05+). Front hub hole r 0.075, rear hub hole r 0.045. These values come from
     scripts/model/solve_aero_disc.py, which BVH-tests the plate against every mesh in
     the shared GLB. Off restores the stock wheels. */
  const discT = 0.006;
  const axleY = realDirt ? 0.3175 : built.wheelRadius;
  const aeroDiscGroups: THREE.Group[] = [];
  const makeDiscGeo = (rOut: number, rIn: number) => {
    const shape = new T.Shape();
    shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
    if (rIn > 0.001) {
      const hole = new T.Path();
      hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
    const geo = new T.ExtrudeGeometry(shape, { depth: discT, bevelEnabled: false, curveSegments: 36 });
    geo.translate(0, 0, -discT / 2);
    return geo;
  };
  /* The discs hang off the outer bike group, not the model root or the wheel pivots: the
     shared GLB upgrade clears those when it swaps in, and a disc is round, so it reads the
     same whether it turns with the wheel or sits on the axle. */
  const addWheelDiscs = (wheelX: number, rOut: number, rIn: number, zCentre: number) => {
    const g = new T.Group();
    g.userData.part = "frame";
    g.visible = false;
    g.position.set(wheelX, axleY, 0);
    const discGeo = makeDiscGeo(rOut, rIn);
    const ringGeo = new T.TorusGeometry(rOut * 0.86, 0.0035, 6, 36);
    for (const side of [-1, 1]) {
      /* Shape XY is already the wheel plane (X forward, Y up) and ExtrudeGeometry runs
         along Z, so the plate needs no rotation: it faces out of the wheel side. */
      const disc = new T.Mesh(discGeo, aeroMat);
      disc.position.set(0, 0, side * zCentre);
      disc.userData.part = "frame";
      g.add(disc);
      const ring = new T.Mesh(ringGeo, headMat);
      ring.position.set(0, 0, side * (zCentre + discT / 2 + 0.002));
      ring.userData.part = "frame";
      g.add(ring);
    }
    bike.add(g);
    aeroDiscGroups.push(g);
  };
  if (realDirt) {
    addWheelDiscs(built.rearAxleX, 0.19, 0.045, 0.047);
    addWheelDiscs(built.frontAxleX, 0.19, 0.075, 0.035);
  } else {
    const rOut = Math.min(0.19, built.wheelRadius * 0.6);
    addWheelDiscs(built.rearAxleX, rOut, rOut * 0.3, 0.045);
    addWheelDiscs(built.frontAxleX, rOut, rOut * 0.3, 0.035);
  }

  /* No floor mesh: the stray horizontal floor lines came from the ground disc and
     accent ring under the bike. The CSS stage background is the only backdrop now. */

  /* ---------------------------------------------------------------- state */
  type Highlight = EMotoHighlight;
  let explicitHighlight: Highlight = initial.highlight;
  let hoverPart: Highlight = null;
  let activeHighlight: Highlight = null;
  let mods: EMotoMods = { ...NO_MODS, ...initial.mods };
  let spinTarget = clamp(initial.spin, 0, 100);
  let spinCur = spinTarget / 100;
  let wheelAngle = -spinCur * 0.6;
  const YAW_START = 0.62;
  const PITCH_START = 0.22;
  let yaw = YAW_START;
  let pitch = PITCH_START;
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
        /* Seat vinyl is fixed: a highlight never changes its colour. */
        if (m.userData.fixedColor) continue;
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
    /* Weight reduction: only the removable bodywork groups step aside in stages - fork guards
       and tail tip (10), number plate and shrouds (20), fenders (30). Frame, motor, suspension,
       swingarm, wheels, bars and controls are never in these groups and stay visible. */
    fairLight.visible = !(mods.weight >= 10);
    fairMedium.visible = !(mods.weight >= 20);
    fairHeavy.visible = !(mods.weight >= 30);
    /* Cooling: fans appear at the motor / controller. */
    fans.visible = mods.cooling > 0;
    /* Aero: wheel discs on both wheels; bodywork stays stock. */
    for (const g of aeroDiscGroups) g.visible = mods.aero > 0;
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

  /* Camera rig: base distance fits the whole bike; the wheel can pull back far enough to
     see the complete silhouette and push in without entering the model. */
  const baseRadius = compact ? 3.05 : 2.65;
  let zoom = 1;
  const ZOOM_MIN = 0.62;
  const ZOOM_MAX = 1.95;
  const target = new T.Vector3(0.0, 0.57, 0);
  const applyCamera = () => {
    const radius = baseRadius * zoom;
    const cp = Math.cos(pitch);
    camera.position.set(
      target.x + radius * Math.sin(yaw) * cp,
      target.y + radius * Math.sin(pitch),
      target.z + radius * Math.cos(yaw) * cp,
    );
    camera.lookAt(target);
  };

  /* Wind streaks must travel opposite the bike's forward axis on screen, not in a fixed
     screen direction: when the orbit camera swings round, the streaks flip with it. The
     bike's forward is model +X; project it onto the camera's screen-right vector. */
  const windFwd = new T.Vector3(1, 0, 0);
  const windRight = new T.Vector3();
  let windDir = -1;
  const applyWindDir = () => {
    windRight.setFromMatrixColumn(camera.matrixWorld, 0);
    const dot = windFwd.x * windRight.x + windFwd.z * windRight.z;
    const next = dot >= 0 ? -1 : 1;
    if (next !== windDir) {
      windDir = next;
      stage.style.setProperty("--wind-dir", String(next));
    }
  };
  stage.style.setProperty("--wind-dir", String(windDir));

  const paint = () => {
    wheelR.rotation.z = wheelAngle;
    wheelF.rotation.z = wheelAngle;
    applyCamera();
    camera.updateMatrixWorld();
    applyWindDir();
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
        if (m === shuntMat || m.userData.fixedColor) continue;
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
      yaw = clamp(yaw - dx * 0.008, 0.1, 3.05);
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
    if (e.key === "ArrowLeft") yaw = clamp(yaw + 0.12, 0.1, 3.05);
    else if (e.key === "ArrowRight") yaw = clamp(yaw - 0.12, 0.1, 3.05);
    else if (e.key === "ArrowUp") pitch = clamp(pitch + 0.06, 0.04, 0.62);
    else if (e.key === "ArrowDown") pitch = clamp(pitch - 0.06, 0.04, 0.62);
    else if (e.key === "+" || e.key === "=") zoom = clamp(zoom - 0.1, ZOOM_MIN, ZOOM_MAX);
    else if (e.key === "-" || e.key === "_") zoom = clamp(zoom + 0.1, ZOOM_MIN, ZOOM_MAX);
    else used = false;
    if (!used) return;
    e.preventDefault();
    paint();
  };
  /* Scroll wheel zooms only while the pointer is over this viewer. The listener is on the
     stage (not the page) and calls preventDefault, so normal page scrolling is untouched
     everywhere else. */
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
    if (!dir) return;
    zoom = clamp(zoom * (1 + dir * 0.09), ZOOM_MIN, ZOOM_MAX);
    paint();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  stage.addEventListener("keydown", onKey);
  stage.addEventListener("wheel", onWheel, { passive: false });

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
    setBrake: (v) => {
      built.setBrake(clamp(v, 0, 100) / 100);
      if (still) paint();
    },
    setMods: (next) => {
      mods = { ...NO_MODS, ...next };
      applyMods();
    },
    zoomBy: (factor) => {
      zoom = clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX);
      paint();
    },
    resetView: () => {
      yaw = YAW_START;
      pitch = PITCH_START;
      zoom = 1;
      paint();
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
    stage.removeEventListener("wheel", onWheel);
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
    renderer.dispose();
  };
}

/* ------------------------------------------------------------------ component */

export function EMoto3D({
  highlight = null,
  spin = 0,
  brake = 0,
  quality = "high",
  compact = false,
  label = "3D electric dirt bike",
  className,
  mods,
  onPartHover,
  choices,
}: EMoto3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<EMotoHighlight>(highlight);
  const spinRef = useRef(clamp(Number(spin) || 0, 0, 100));
  const modsRef = useRef<EMotoMods>({ ...NO_MODS, ...mods });
  const hoverCbRef = useRef(onPartHover);
  const choicesRef = useRef<BuildChoices | undefined>(choices);
  choicesRef.current = choices;
  const c = choices;
  const buildKey = [
    c?.frameId, c?.wheelId, c?.frontWheelId, c?.treadId, c?.colorId, c?.batteryId,
    c?.series, c?.ampHours, c?.motorId, c?.controllerId, c?.suspId,
  ].join("|");
  const [fallback, setFallback] = useState(false);
  const [hovered, setHovered] = useState<EMotoPart | null>(null);

  const brakeRef = useRef(clamp(Number(brake) || 0, 0, 100));
  highlightRef.current = highlight;
  spinRef.current = clamp(Number(spin) || 0, 0, 100);
  brakeRef.current = clamp(Number(brake) || 0, 0, 100);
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
          { highlight: highlightRef.current, spin: spinRef.current, brake: brakeRef.current, mods: modsRef.current, choices: choicesRef.current },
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
    // The visual key rebuilds the shared model when a part choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, compact, buildKey]);

  useEffect(() => {
    handleRef.current?.setHighlight(highlight);
  }, [highlight]);

  useEffect(() => {
    handleRef.current?.setSpin(clamp(Number(spin) || 0, 0, 100));
  }, [spin]);

  useEffect(() => {
    handleRef.current?.setBrake(clamp(Number(brake) || 0, 0, 100));
  }, [brake]);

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
        role="group"
        tabIndex={0}
        aria-label={`${label}. Drag or use the arrow keys to rotate, scroll or use plus and minus to zoom.${lit ? ` Highlighted: ${EMOTO_PART_LABELS[lit]}.` : ""}`}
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
                "Drag to rotate · Scroll to zoom"
              )}
            </span>
          </>
        )}
        {!fallback && !compact ? (
          <div className="emoto3d-ctrls" role="group" aria-label="3D view controls">
            <button type="button" className="emoto3d-ctrl" aria-label="Zoom out" title="Zoom out" onClick={() => handleRef.current?.zoomBy(1.12)}>−</button>
            <button type="button" className="emoto3d-ctrl" aria-label="Zoom in" title="Zoom in" onClick={() => handleRef.current?.zoomBy(0.89)}>+</button>
            <button type="button" className="emoto3d-ctrl" aria-label="Reset view" title="Reset view" onClick={() => handleRef.current?.resetView()}>↺</button>
          </div>
        ) : null}
      </div>
      {fallback ? (
        <p className="emoto3d-hint">Still view - 3D is off on this device.</p>
      ) : (
        <p className="emoto3d-hint emoto3d-credit">
          Bike model:{" "}
          <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
            &ldquo;Electric off-road dirt bike&rdquo; by Macai140
          </a>
          , CC BY 4.0. Split into parts, decimated and recoloured for this site.
        </p>
      )}
    </div>
  );
}
