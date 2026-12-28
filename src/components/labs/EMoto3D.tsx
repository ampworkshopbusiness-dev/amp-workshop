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
 * throttle grip, 0-100) and `brake` (brake lever input, 0-100). Mods and the tune
 * travel inside `choices`, like any part (raceKit.ts draws the mods).
 *
 * `highlight` sends the camera to a part; nothing changes color. A new part in
 * `choices` is fitted on the bike that is already there (garage.ts). Hovering a part
 * only names it.
 *
 * `three` is imported dynamically inside the effect so this never lands in the
 * shell chunk, the loop pauses off-screen and in a hidden tab, and reduced
 * motion gets a single static frame. If WebGL is unavailable the component draws
 * a flat 2D silhouette instead of failing.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import "../../styles/emoto.css";
import { COSMETIC_KEYS } from "../../data/cosmetics";
import { spotOf, type BikeSpot } from "./bikeSpots";
import type { BuildChoices } from "../../lib/buildModel";
import { copy } from "../../data/copy";
import { stepShock, suspensionFeel, type Shock, type SuspensionFeel } from "../../ride/rideModel";
import { captureFx, fx } from "../../lib/fx";
import { TAKE_MAX, canSaveClips, download, startClip, type ClipSaver } from "../../ride/clipSaver";
import { addStudio } from "./glbParts";
import { buildBikeModel, resolveBikeParts, type BikeMatFactory, type BuiltBike } from "./emotoBuild";
import { TUNE_STOCK } from "../../data/tunes";
import { framePoint } from "./ultraBee";
import { HOME, SWAP_STEPS, createGarage, shotOf, modChange, swapKind, type Shot, type SwapKind, type SwapStep } from "./garage";
import { createGarageRoom } from "./garageRoom";
import { swapLabel } from "./swapLabel";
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

/** A setting shown on the bike: nothing comes off, the place it is made gets scanned. */
export interface EMotoJob {
  /** Goes up by one per job, so the same job can be shown twice. */
  n: number;
  kind: SwapKind;
  title: string;
  detail: string;
}

/** A build with its mods and tune left out, to tell a new part from a new mod. */
const PARTS_ONLY = ({ mods: _m, tune: _t, ...parts }: BuildChoices) => JSON.stringify(parts);
const isHub = (c: BuildChoices) => resolveBikeParts(c).plan.kit.kind !== "mid";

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
  /** Latest setting to act out. */
  job?: EMotoJob;
  /** Stand the bike in the 3D garage instead of on a plain backdrop. */
  room?: boolean;
  /** The viewer sits in a scrolling page: the wheel moves the page, not the zoom. */
  /** Offer a button that films the bike. */
  film?: boolean;
  scrollsPast?: boolean;
  /** A camera position to hold. Wins over `highlight`. */
  view?: Shot | null;
  /** Markers over the bike: any child with `data-at="x,y,z"` follows that point. Add `data-wheel` to one on a wheel. */
  children?: ReactNode;
  /** Called when a piece is double-tapped or held, with the setting that changes it. */
  onSpot?: (spot: BikeSpot) => void;
  /** Called when the pointer enters or leaves a 3D part (hover highlight). */
  onPartHover?: (part: EMotoPart | null) => void;
  /** Called once a part swap has finished and the camera is on its way home. */
  onSettled?: () => void;
  /** The build shown on the model: frame, tire tread, battery, motor, controller, colour. */
  choices?: BuildChoices;
}

const garageCopy = copy.labs.build.panel.garage;
/** Tools and parts are heard one by one, from the garage itself. */
const STEP_SOUND = { loosen: null, remove: null, scan: "servo", fit: null, lock: null } as const;

/** Wheel speed in radians a second. Left alone the wheels roll at 10 mph (4.47 m/s on a 0.3175 m wheel), and full throttle doubles it. */
const IDLE_SPIN = 14.1;
const FULL_SPIN = 28;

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

/** What the caption over the bike should say while a part is changed. */
interface SwapNews {
  step: SwapStep;
  kind?: SwapKind;
  choices?: BuildChoices;
  title?: string;
  detail?: string;
}

interface Handle {
  setView(v: Shot | null): void;
  work(job: EMotoJob): void;
  setChoices(c: BuildChoices): void;
  setHighlight(h: EMotoHighlight): void;
  setSpin(v: number): void;
  setBrake(v: number): void;
  setSlack(mm: number): void;
  setBars(mm: number): void;
  zoomBy(factor: number): void;
  resetView(): void;
  /** Push the bike down once and let it spring back. */
  press(): void;
  paint(): void;
  /** Starts a video of the bike, or ends it. `tell` hears each second, then how it went. */
  film(tell: (at: number | "saved" | "failed") => void): void;
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: LabQuality,
  compact: boolean,
  room: boolean,
  scrollsPast: { current: boolean },
  initial: { view: Shot | null; highlight: EMotoHighlight; spin: number; brake: number; choices?: BuildChoices },
  handleRef: { current: Handle | null },
  hoverRef: { current: (part: EMotoPart | null) => void },
  spotRef: { current: ((spot: BikeSpot) => void) | undefined },
  onSwap: { current: (s: SwapNews | null) => void },
  onLoad: (ok: boolean) => void,
): () => void {
  const high = quality === "high";
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2.5 : 1.5));
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 16 / 10, 0.1, 40);

  /* ---------------------------------------------------------------- lights */
  scene.add(new T.HemisphereLight(0xeef3ff, 0x0a0e16, 0.6));
  const sun = new T.DirectionalLight(0xffffff, 1.7);
  sun.position.set(3.2, 5.2, 4.2);
  scene.add(sun);
  const fill = new T.DirectionalLight(0xe4e8ee, 0.7);
  fill.position.set(-4, 2.4, -3);
  scene.add(fill);

  /* ---------------------------------------------------------------- accents */
  const accentState: AccentColors = readAccentColors();
  const accentColor = (kind: "accent" | "hi" | "soft") =>
    new T.Color(kind === "hi" ? accentState.hi : kind === "soft" ? accentState.soft : accentState.accent);
  const accentLight = new T.PointLight(accentColor("accent"), 2.5, 9, 2);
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

  const mk = (
    hex: number,
    group: EMotoPart,
    opts: THREE.MeshStandardMaterialParameters = {},
  ): THREE.MeshStandardMaterial => {
    const m = new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.35, ...opts });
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
    partMats[group].push(m);
    accentMats.push({ mat: m, kind });
    return m;
  };

  const bike = new T.Group();
  scene.add(bike);
  const garageRoom = room ? createGarageRoom(T, scene, accentColor("accent")) : null;

  /* ---------------------------------------------------------------- shared bike model */
  /* Same builder and asset mapping as Ride Your Setup. Choosing a different frame, tire
     tread, battery, motor, controller or colour rebuilds the model through the effect key. */
  interface Machine {
    built: BuiltBike;
    mats: THREE.MeshStandardMaterial[];
  }
  const assemble = (choices?: BuildChoices): Machine => {
    const own: THREE.MeshStandardMaterial[] = [];
    const keep = (m: THREE.MeshStandardMaterial) => (own.push(m), m);
    const matFactory: BikeMatFactory = {
      solid: (part, hex, o) => keep(mk(hex, part, o as THREE.MeshStandardMaterialParameters)),
      accent: (kind, part, o) => keep(mkAccent(kind, part, o as THREE.MeshStandardMaterialParameters)),
    };
    const made = buildBikeModel(T, matFactory, choices, { quality: high ? "high" : "low" });
    bike.add(made.root);
    return { built: made, mats: own };
  };
  /** Takes a finished-with bike apart, and forgets its materials. */
  const scrapBike = (m: Machine) => {
    m.built.root.removeFromParent();
    m.built.dispose();
    const gone = new Set<THREE.Material>(m.mats);
    for (const key of PART_KEYS) partMats[key] = partMats[key].filter((x) => !gone.has(x));
    for (let i = accentMats.length - 1; i >= 0; i--) if (gone.has(accentMats[i].mat)) accentMats.splice(i, 1);
    for (const x of gone) x.dispose();
  };
  let machine = assemble(initial.choices);
  let built = machine.built;
  built.setBrake(clamp(initial.brake, 0, 100) / 100);
  /* A soft shadow under the wheels, so the bike stands on the garage floor. */
  const shade = document.createElement("canvas");
  shade.width = shade.height = 128;
  const sg = shade.getContext("2d");
  if (sg) {
    const f = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
    f.addColorStop(0, "rgba(0,0,0,.75)");
    f.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = f;
    sg.fillRect(0, 0, 128, 128);
  }
  const shadeMap = new T.CanvasTexture(shade);
  const shadeMat = new T.MeshBasicMaterial({ map: shadeMap, transparent: true, depthWrite: false });
  const shadow = new T.Mesh(new T.PlaneGeometry(2.5, 0.75), shadeMat);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.001;
  scene.add(shadow);

  /* No floor lines: the stray horizontal floor lines came from the ground disc and
     accent ring under the bike. The CSS stage background is the only backdrop now. */

  /* ---------------------------------------------------------------- state */
  type Highlight = EMotoHighlight;
  let hoverPart: Highlight = null;
  let choicesNow = resolveBikeParts(initial.choices).choices;
  let spinTarget = clamp(initial.spin, 0, 100);
  let spinCur = 0;
  let wheelAngle = -(spinTarget / 100) * 0.6;
  let yaw = HOME.yaw;
  let pitch = HOME.pitch;
  let visible = true;
  let raf = 0;
  let last = 0;
  /* Squeezing the suspension: a pull straight down on the bike, let go to spring back. */
  let press: { y: number; front: number; rear: number } | null = null;
  let fork: Shock = { x: 0, v: 0 };
  let shock: Shock = { x: 0, v: 0 };
  let tapLeft = 0;
  let still = prefersStill();
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  /** Send the camera to a part, or back to the whole bike. */
  const goTo = (next: Shot, quick = false) => {
    shot = next;
    /* The short way round, however many turns the rider has made. */
    yaw = next.yaw + Math.atan2(Math.sin(yaw - next.yaw), Math.cos(yaw - next.yaw));
    settle = quick || still ? 1 : 0;
    if (settle) {
      [yaw, pitch, zoom] = [next.yaw, next.pitch, next.zoom];
      target.set(...next.at);
    }
  };
  const shotFor = (h: Highlight): Shot =>
    h === null || h === "frame" ? HOME : shotOf(h === "wheels" ? "tires" : h, isHub(choicesNow));

  const setHover = (part: Highlight) => {
    if (part === hoverPart) return;
    hoverPart = part;
    hoverRef.current(part);
    stage.classList.toggle("is-hot", !!part);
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
    garageRoom?.setAccent(accentColor("accent"));
    paint();
  };

  /* Camera rig: base distance fits the whole bike; the wheel can pull back far enough to
     see the complete silhouette and push in without entering the model. */
  const baseRadius = compact ? 3.25 : 2.85;
  let zoom = 1;
  const ZOOM_MIN = 0.34;
  const ZOOM_MAX = room ? 1.3 : 1.95;
  /* Room taken by panels over the stage, read from CSS as plain numbers of pixels. */
  let fit = Math.max(1, 1.5 / camera.aspect);
  const target = new T.Vector3(...HOME.at);
  const aim = new T.Vector3();
  let shot: Shot = HOME;
  let settle = 1;
  const applyCamera = () => {
    /* A tall or square stage sees less of the bike sideways, so it stands further back. */
    const radius = baseRadius * zoom * fit;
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

  /* A video of the bike: its own wider shot, so the whole bike fits whatever the panels cover. */
  let take: ClipSaver | null = null;
  let tellTake: (at: number | "saved" | "failed") => void = () => {};
  let taken = 0;
  let filmedAt = 0;
  let filmRaf = 0;
  const endFilm = () => {
    const done = take;
    take = null;
    cancelAnimationFrame(filmRaf);
    done?.finish().then(
      (blob) => {
        const { url } = download(blob, "garage");
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
        tellTake("saved");
      },
      () => tellTake("failed"),
    );
  };
  const filmShot = () => {
    const now = performance.now();
    if (!take || now - filmedAt < 14) return;
    taken += Math.min(0.5, (now - filmedAt) / 1000);
    filmedAt = now;
    const { fov, view } = camera;
    /* `fit` stood the camera back to clear the panels. Undo that, then leave room for the bike in the shape of the video. */
    const upright = innerHeight > innerWidth;
    const cut = Math.max(1, (canvas.height / canvas.width) * (upright ? 9 / 16 : 16 / 9));
    camera.fov = (Math.atan((Math.tan((fov * Math.PI) / 360) * (upright ? 2.4 : 1) * cut) / fit) * 360) / Math.PI;
    if (view) view.enabled = false;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    take.draw();
    camera.fov = fov;
    if (view) view.enabled = true;
    camera.updateProjectionMatrix();
    tellTake(Math.min(TAKE_MAX, Math.floor(taken)));
    if (taken >= TAKE_MAX) endFilm();
  };
  const film: Handle["film"] = (tell) => {
    if (take) return endFilm();
    tellTake = tell;
    try {
      take = startClip(canvas, captureFx(), null, copy.labs.ride.replay.brand);
    } catch {
      return tell("failed");
    }
    taken = 0;
    filmedAt = performance.now();
    tell(0);
    /* A bike that is standing still is only painted when something changes: a video needs every picture. */
    const roll = () => {
      if (!take) return;
      filmRaf = requestAnimationFrame(roll);
      if (!raf && !document.hidden) paint();
    };
    roll();
  };

  const paint = () => {
    for (const b of [built, coming?.built]) {
      if (b) b.rearWheel.rotation.z = b.frontWheel.rotation.z = wheelAngle;
    }
    applyCamera();
    camera.updateMatrixWorld();
    garageRoom?.look(camera.position);
    applyWindDir();
    pinSpots();
    filmShot();
    renderer.render(scene, camera);
  };

  /** Markers over the bike follow the point they name, and fade when it turns away. */
  const spot = new T.Vector3();
  const pinSpots = () => {
    for (const el of stage.querySelectorAll<HTMLElement>("[data-at]")) {
      const [x, y, z] = (el.dataset.at ?? "").split(",").map(Number);
      spot.set(...framePoint([x, y, z]));
      /* The body sinks on its suspension and takes its markers along. The wheels stay on the ground. */
      if (el.dataset.wheel === undefined) spot.applyEuler(bike.rotation).add(bike.position);
      const far = spot.distanceTo(camera.position) - target.distanceTo(camera.position);
      spot.project(camera);
      el.style.transform = `translate(${((spot.x + 1) / 2) * stage.clientWidth}px, ${((1 - spot.y) / 2) * stage.clientHeight}px)`;
      el.toggleAttribute("data-far", far > 0.35);
    }
  };

  const resize = () => {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const css = getComputedStyle(stage);
    const pad = (side: string) => parseFloat(css.getPropertyValue(`--pad-${side}`)) || 0;
    const [l, r, t, b] = [pad("l"), pad("r"), pad("t"), pad("b")];
    const free = Math.max(80, h - t - b);
    fit = (h / free) * Math.max(1, 1.5 / (Math.max(80, w - l - r) / free));
    camera.setViewOffset(w, h, (r - l) / 2, (b - t) / 2, w, h);
    camera.updateProjectionMatrix();
    /* The loading outline was drawn from this same spot, 2.85 m back, so it sits where the bike will. */
    stage.style.setProperty("--shape-x", `${(w + l - r) / 2}px`);
    stage.style.setProperty("--shape-y", `${(h + t - b) / 2}px`);
    stage.style.setProperty("--shape-h", `${(h * 2.85) / (baseRadius * fit)}px`);
    paint();
  };

  /* Brakes squeezed by hand, on the bike itself. A quick tap still pulls the lever all the way in. */
  const grip = { f: 0, r: 0 };
  const held = { f: false, r: false, least: 0 };
  const squeeze = (front: boolean, rear: boolean) => {
    held.f = front;
    held.r = rear;
    held.least = 0.2;
    fx("brakeOn");
    if (still) stepBrakes(1), paint();
  };
  const stepBrakes = (dt: number) => {
    held.least -= dt;
    if (!braking && held.least <= 0 && (held.f || held.r)) {
      held.f = held.r = false;
      fx("brakeOff");
    }
    const [f, r] = [grip.f, grip.r];
    const k = 1 - Math.exp(-dt * 26);
    grip.f += ((held.f ? 1 : 0) - grip.f) * k;
    grip.r += ((held.r ? 1 : 0) - grip.r) * k;
    if (grip.f + grip.r < 0.002) grip.f = grip.r = 0;
    if (f !== grip.f || r !== grip.r) built.setBrake(Math.max(brakeNow, grip.f), Math.max(brakeNow, grip.r));
  };
  let braking = false;

  /** The wheels stay on the ground while the body sinks by what each end gives. */
  const settleBike = (feel: SuspensionFeel) => {
    if (!built.setSuspension(fork.x * feel.front, shock.x * feel.rear)) return;
    const [f, r] = [fork.x * feel.front * 0.905, shock.x * feel.rear];
    bike.position.y = -(f + r) / 2;
    bike.rotation.z = Math.atan2(r - f, 1.27);
  };

  const frame = (t: number) => {
    raf = 0;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
      spinCur = 0;
      wheelAngle = -(spinTarget / 100) * 0.6;
        paint();
      return;
    }
    still = false;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    /* The wheels stand still while a part is off. */
    const want = swapping ? 0 : (IDLE_SPIN + (spinTarget / 100) * (FULL_SPIN - IDLE_SPIN)) * (1 - Math.max(grip.f, grip.r) * 0.96);
    /* Eased acceleration: the wheels take a moment to pick up and to coast down. */
    spinCur += (want - spinCur) * Math.min(1, dt * (grip.f + grip.r > 0.3 ? 7 : 2.8));
    stepBrakes(dt);
    stepGlow(dt);
    wheelAngle -= spinCur * dt;
    const step = garage.busy() ? garage.step(dt, camera) : null;
    if (garage.traded()) adopt();
    if (swapping && step === null) finishSwap();
    const load = press ?? (tapLeft > 0 ? { front: 1, rear: 1 } : { front: 0, rear: 0 });
    tapLeft -= dt;
    /* Braking with the wheels turning pushes the nose down. */
    if (grip.f > 0.3 && spinCur > 1.2) load.front = Math.max(load.front, 0.45);
    if (press || tapLeft > 0 || load.front > 0 || fork.x + shock.x + Math.abs(fork.v) + Math.abs(shock.v) > 0.002) {
      const feel = suspensionFeel(choicesNow);
      fork = stepShock(fork, load.front, 0, feel, dt);
      shock = stepShock(shock, load.rear, 0, feel, dt);
      settleBike(feel);
    }
    garageRoom?.step(dt, garage.focus(), step === "scan" || step === "lock");
    if (settle < 1 && !dragging) {
      /* Eased by distance, so a new shot can take over mid-move without a jolt. */
      const k = 1 - Math.exp(-dt * 4.2);
      yaw += (shot.yaw - yaw) * k;
      pitch += (shot.pitch - pitch) * k;
      zoom += (shot.zoom - zoom) * k;
      target.lerp(aim.set(...framePoint(shot.at)), k);
      if (Math.abs(shot.zoom - zoom) + Math.abs(shot.yaw - yaw) + target.distanceTo(aim) < 0.004) settle = 1;
    }
    paint();
    raf = requestAnimationFrame(frame);
  };

  /* ---------------------------------------------------------------- part swaps */
  let coming: Machine | null = null;
  let going: Machine | null = null;
  let swapping = false;
  let ticket = 0;
  let timer = 0;
  let shotAfter: Shot | null = null;
  const garage = createGarage(T, scene, renderer, () => accentColor("hi"), (s) => onSwap.current({ step: s }), (fitting) => fx(fitting ? "partOn" : "partOff"), (tool) => fx(tool));

  /** The new bike takes over: from here on it is the one the lab talks to. */
  const adopt = () => {
    if (!coming) return;
    going = machine;
    machine = coming;
    built = coming.built;
    coming = null;
    built.setBrake(Math.max(brakeNow, grip.f), Math.max(brakeNow, grip.r));
    built.setSlack(slackNow);
    built.setBars(barsNow);
    if (shotAfter) goTo(shotAfter);
  };
  const finishSwap = () => {
    swapping = false;
    if (going) scrapBike(going);
    going = null;
    onSwap.current(null);
    if (!dragged) goTo(heldShot());
    /* Fresh suspension gets a bounce, and any new part settles the bike a little. */
    fork = shock = { x: 0, v: 0 };
    tapLeft = 0.2;
  };
  const settleNow = () => {
    if (!swapping) return;
    garage.finish();
    if (garage.traded()) adopt();
    finishSwap();
  };
  const swapTo = async (raw: BuildChoices) => {
    const choices = resolveBikeParts(raw).choices;
    const mine = ++ticket;
    settleNow();
    endGlow();
    const kind = swapKind(choicesNow, choices);
    if (!kind) return;
    const made = assemble(choices);
    await made.built.ready;
    made.built.root.visible = false;
    if (mine !== ticket || dead || !made.built.isReal()) return scrapBike(made);
    onLoad(true);
    const before = choicesNow;
    choicesNow = choices;
    coming = made;
    dragged = false;
    swapping = true;
    if (still || !visible || document.hidden) {
      made.built.root.visible = true;
      adopt();
      finishSwap();
      paint();
      return;
    }
    /* A mod on its own is named by the mod, not by the part it goes on. */
    const mod = PARTS_ONLY(before) === PARTS_ONLY(choices) ? modChange(before, choices) : null;
    const [wasHub, nowHub] = [isHub(before), isHub(choices)];
    goTo(shotOf(kind, wasHub));
    shotAfter = kind === "motor" && wasHub !== nowHub ? shotOf(kind, nowHub) : null;
    onSwap.current({ kind, choices, step: "loosen", title: mod?.title ?? "", detail: mod?.detail ?? "" });
    garage.start(machine.built.root, made.built.root, kind, wasHub, nowHub, choices.lightId === "stock" || before.lightId === "stock", choices.wheelId !== before.wheelId || choices.frontWheelId !== before.frontWheelId);
    kick();
  };
  let view = initial.view;
  let lookAt: Highlight = initial.highlight;
  const heldShot = () => view ?? shotFor(lookAt);
  const work = (job: EMotoJob) => {
    window.clearTimeout(timer);
    ticket++;
    settleNow();
    if (still || !visible || document.hidden) return;
    dragged = false;
    swapping = true;
    const hub = isHub(choicesNow);
    goTo(shotOf(job.kind, hub));
    onSwap.current({ kind: job.kind, choices: choicesNow, step: "scan", title: job.title, detail: job.detail });
    garage.scan(machine.built.root, job.kind, hub);
    kick();
  };
  let brakeNow = clamp(initial.brake, 0, 100) / 100;
  let slackNow = initial.choices?.tune?.slackMm ?? TUNE_STOCK.slackMm;
  let barsNow = initial.choices?.tune?.barMm ?? 0;
  let dragged = false;
  let dead = false;

  const kick = () => {
    if (raf) return;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
      wheelAngle = -(spinTarget / 100) * 0.6;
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

  /** What the ray meets, nearest first. Hidden pieces, like wheel covers that are not fitted, do not count. */
  const hitsOnBike = () =>
    raycaster.intersectObject(bike, true).filter((hit) => {
      for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) if (!o.visible) return false;
      return true;
    });

  const pickPart = (clientX: number, clientY: number): EMotoPart | null => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = hitsOnBike();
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

  /** The brake under the pointer. Spokes and fork legs in front of a rotor do not block it. */
  const brakeAt = (clientX: number, clientY: number): "front" | "rear" | null => {
    if (swapping || !pickPart(clientX, clientY)) return null;
    const hits = hitsOnBike();
    for (const hit of hits) {
      if (hit.distance > hits[0].distance + 0.16) break;
      for (let o: THREE.Object3D | null = hit.object; o && o !== bike; o = o.parent) {
        const m = /^ub_(?:lever_(front|rear)|(?:caliper|disc|rotor_guard)_([fr]))/.exec(o.name);
        if (m) return m[1] === "front" || m[2] === "f" ? "front" : "rear";
      }
    }
    return null;
  };

  /** Where along the bike the pointer landed, front positive, or null when it missed. */
  let gripAt = 0;
  const gripOf = (clientX: number, clientY: number): number | null => {
    if (!pickPart(clientX, clientY)) return null;
    const hit = hitsOnBike()[0];
    return hit ? hit.point.x : null;
  };

  const GLOW_S = 1.7;
  /* ------------------------------------------- double-tap or hold to open a setting */
  let glows: THREE.Mesh[] = [];
  let glowLeft = 0;
  let glowTimer = 0;
  const glowMat = new T.MeshBasicMaterial({ color: 0x23e0ff, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const endGlow = () => {
    for (const g of glows) g.removeFromParent();
    glows = [];
    glowLeft = 0;
  };
  /** Lights up every piece the same setting changes. */
  const glowOn = (field: string) => {
    endGlow();
    const pieces: THREE.Mesh[] = [];
    bike.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && spotOf(o)?.field === field) pieces.push(o as THREE.Mesh);
    });
    for (const piece of pieces) {
      const many = piece as THREE.InstancedMesh;
      let g: THREE.Mesh;
      if (many.isInstancedMesh) {
        const copy = new T.InstancedMesh(many.geometry, glowMat, many.count);
        copy.instanceMatrix = many.instanceMatrix;
        copy.frustumCulled = false;
        g = copy;
      } else g = new T.Mesh(piece.geometry, glowMat);
      g.raycast = () => {};
      g.renderOrder = 3;
      piece.add(g);
      glows.push(g);
    }
    glowLeft = GLOW_S;
    glowMat.opacity = 0.5;
    if (!still) return;
    window.clearTimeout(glowTimer);
    glowTimer = window.setTimeout(() => (endGlow(), paint()), GLOW_S * 1000);
  };
  const stepGlow = (dt: number) => {
    if (!glows.length) return;
    glowLeft -= dt;
    if (glowLeft <= 0) return endGlow();
    /* Three soft pulses. */
    glowMat.opacity = 0.62 * Math.sin((1 - glowLeft / GLOW_S) * Math.PI * 3) ** 2;
  };
  const openSpot = (clientX: number, clientY: number): boolean => {
    if (swapping || !spotRef.current || !pickPart(clientX, clientY)) return false;
    const hit = hitsOnBike().find((h) => spotOf(h.object));
    /* A rotor shows between the spokes in front of it, so a tap there means the brake. */
    const spot = brakeAt(clientX, clientY) ? { bay: "brakes", field: "brakeId" } : hit && spotOf(hit.object);
    if (!hit || !spot) return false;
    glowOn(spot.field);
    /* A step closer, from wherever the rider is looking. */
    goTo({ at: hit.point.toArray() as Shot["at"], yaw, pitch, zoom: Math.min(zoom, 0.62) });
    dragged = true;
    paint();
    kick();
    spotRef.current(spot);
    return true;
  };
  let tapAt = { x: 0, y: 0, t: 0 };
  let downAt = { x: 0, y: 0, t: 0 };
  let holdTimer = 0;
  const near = (a: { x: number; y: number }, e: PointerEvent, px: number) => Math.hypot(a.x - e.clientX, a.y - e.clientY) < px;
  const tapDown = (e: PointerEvent) => {
    window.clearTimeout(holdTimer);
    if (!e.isPrimary) return void (tapAt.t = downAt.t = 0);
    downAt = { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (e.pointerType === "mouse" || !spotRef.current) return;
    holdTimer = window.setTimeout(() => {
      downAt.t = tapAt.t = 0;
      if (!openSpot(downAt.x, downAt.y)) return;
      /* The finger is still down: let go of the bike, so it does not swing or squash. */
      dragging = braking = false;
      press = null;
      navigator.vibrate?.(12);
    }, 460);
  };
  const tapMove = (e: PointerEvent) => {
    if (downAt.t && !near(downAt, e, 9)) {
      window.clearTimeout(holdTimer);
      downAt.t = 0;
    }
  };
  const tapUp = (e: PointerEvent) => {
    window.clearTimeout(holdTimer);
    if (e.type === "pointercancel" || !downAt.t || e.timeStamp - downAt.t > 420) return;
    const second = tapAt.t > 0 && e.timeStamp - tapAt.t < 380 && near(tapAt, e, 26);
    tapAt = second ? { x: 0, y: 0, t: 0 } : { x: e.clientX, y: e.clientY, t: e.timeStamp };
    if (second) openSpot(e.clientX, e.clientY);
  };
  const noMenu = (e: Event) => {
    if (spotRef.current && downAt.t === 0) e.preventDefault();
  };

  /* Two fingers on the bike zoom it. */
  const fingers = new Map<number, { x: number; y: number }>();
  let spread = 0;
  const apart = () => {
    const [a, b] = [...fingers.values()];
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "touch" && !scrollsPast.current) {
      if (e.isPrimary) fingers.clear();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        window.clearTimeout(holdTimer);
        tapAt.t = downAt.t = 0;
        dragging = braking = false;
        press = null;
        settle = 1;
        spread = apart();
        canvas.setPointerCapture?.(e.pointerId);
        return;
      }
      if (fingers.size > 2) return;
    }
    tapDown(e);
    const brake = brakeAt(e.clientX, e.clientY);
    if (brake) {
      braking = true;
      squeeze(brake === "front", brake === "rear");
      setHover(null);
      canvas.setPointerCapture?.(e.pointerId);
      return;
    }
    dragging = dragged = true;
    settle = 1;
    /* Grab the bike to push it down, grab the room to look around. */
    const grip = swapping ? null : gripOf(e.clientX, e.clientY);
    press = grip === null ? null : { y: e.clientY, front: 0, rear: 0 };
    gripAt = grip ?? 0;
    lastX = e.clientX;
    lastY = e.clientY;
    setHover(null);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* drag still works without capture */
    }
  };
  /** The garage can be looked at all the way round; the small viewers stay on the good side. */
  const turn = (to: number) => (room ? to : clamp(to, 0.1, 3.05));
  const onPointerMove = (e: PointerEvent) => {
    if (fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) {
        const now = apart();
        zoom = clamp((zoom * spread) / now, ZOOM_MIN, ZOOM_MAX);
        spread = now;
        paint();
        return;
      }
    }
    tapMove(e);
    if (dragging) {
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      yaw = turn(yaw - dx * 0.008);
      if (press) {
        const push = clamp((e.clientY - press.y) / 110, 0, 1);
        /* Whichever end you grab takes more of the weight. */
        press.front = push * clamp(0.75 + gripAt * 0.9, 0.25, 1);
        press.rear = push * clamp(0.75 - gripAt * 0.9, 0.25, 1);
      } else pitch = clamp(pitch + dy * 0.005, 0.04, 0.62);
      paint();
      return;
    }
    if (braking) return;
    canvas.style.cursor = e.pointerType === "mouse" && brakeAt(e.clientX, e.clientY) ? "pointer" : "";
    /* Hover highlight only while the pointer is over a part of the bike. */
    setHover(pickPart(e.clientX, e.clientY));
  };
  const onPointerUp = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (fingers.size > 1) spread = apart();
    braking = dragging = false;
    if (still && (held.f || held.r)) (held.least = 0), stepBrakes(1), paint();
    press = null;
    kick();
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    tapUp(e);
  };
  const onPointerLeave = () => {
    if (!dragging) setHover(null);
  };
  const onKey = (e: KeyboardEvent) => {
    let used = true;
    if (e.key === "ArrowLeft") yaw = turn(yaw + 0.12);
    else if (e.key === "ArrowRight") yaw = turn(yaw - 0.12);
    else if (e.key === "ArrowUp") pitch = clamp(pitch + 0.06, 0.04, 0.62);
    else if (e.key === "ArrowDown") pitch = clamp(pitch - 0.06, 0.04, 0.62);
    else if (e.key === "b" || e.key === "B") return void (e.repeat || squeeze(true, true));
    else if (e.key === "+" || e.key === "=") zoom = clamp(zoom - 0.1, ZOOM_MIN, ZOOM_MAX);
    else if (e.key === "-" || e.key === "_") zoom = clamp(zoom + 0.1, ZOOM_MIN, ZOOM_MAX);
    else used = false;
    if (!used) return;
    settle = 1;
    dragged = true;
    e.preventDefault();
    paint();
  };
  /* Scroll wheel zooms only while the pointer is over this viewer. The listener is on the
     stage (not the page) and calls preventDefault, so normal page scrolling is untouched
     everywhere else. */
  const onWheel = (e: WheelEvent) => {
    if (scrollsPast.current) return;
    e.preventDefault();
    const dir = e.deltaY > 0 ? 1 : e.deltaY < 0 ? -1 : 0;
    if (!dir) return;
    settle = 1;
    zoom = clamp(zoom * (1 + dir * 0.09), ZOOM_MIN, ZOOM_MAX);
    paint();
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("contextmenu", noMenu);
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

  const unwatchAccent = watchAccent(applyAccent);

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(stage);

  goTo(heldShot(), true);
  const first = machine.built;
  void first.ready.then(() => {
    if (dead) return;
    if (!first.isReal()) first.root.visible = false;
    onLoad(first.isReal());
    paint();
  });
  const dropStudio = addStudio(T, renderer, scene, 0.6, () => paint());

  resize();
  paint();
  kick();

  handleRef.current = {
    work,
    setView: (next) => {
      view = next;
      if (swapping) return;
      goTo(heldShot());
      paint();
    },
    setHighlight: (next) => {
      lookAt = next;
      if (swapping) return;
      goTo(heldShot());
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
      brakeNow = clamp(v, 0, 100) / 100;
      built.setBrake(Math.max(brakeNow, grip.f), Math.max(brakeNow, grip.r));
      if (still) paint();
    },
    setChoices: (next) => {
      /* A slider sends a stream of builds: only the one it stops on is worth fitting. */
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void swapTo(next), 160);
    },
    setSlack: (mm) => {
      slackNow = mm;
      built.setSlack(mm);
      if (still) paint();
    },
    setBars: (mm) => {
      barsNow = mm;
      built.setBars(mm);
      if (still) paint();
    },
    zoomBy: (factor) => {
      settle = 1;
      zoom = clamp(zoom * factor, ZOOM_MIN, ZOOM_MAX);
      paint();
    },
    press: () => {
      tapLeft = 0.28;
      kick();
    },
    resetView: () => {
      goTo(HOME);
      paint();
    },
    paint,
    film,
  };

  return () => {
    dead = true;
    endFilm();
    window.clearTimeout(timer);
    stop();
    garage.dispose();
    garageRoom?.dispose();
    shadeMap.dispose();
    shadeMat.dispose();
    built.dispose();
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
    canvas.removeEventListener("contextmenu", noMenu);
    window.clearTimeout(holdTimer);
    window.clearTimeout(glowTimer);
    endGlow();
    glowMat.dispose();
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
  onPartHover,
  onSpot,
  onSettled,
  choices,
  job,
  room = false,
  scrollsPast = false,
  film = false,
  view = null,
  children,
}: EMoto3DProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<EMotoHighlight>(highlight);
  const spinRef = useRef(clamp(Number(spin) || 0, 0, 100));
  const hoverCbRef = useRef(onPartHover);
  const pastRef = useRef(scrollsPast);
  pastRef.current = scrollsPast;
  const spotRef = useRef(onSpot);
  spotRef.current = onSpot;
  const choicesRef = useRef<BuildChoices | undefined>(choices);
  choicesRef.current = choices;
  const c = choices;
  const buildKey = [
    c?.frameId, c?.wheelId, c?.frontWheelId, c?.treadId, c?.colorId, c?.batteryId,
    c?.series, c?.ampHours, c?.motorId, c?.controllerId, c?.sprocketId, c?.suspId, c?.skinId, c?.chassisId, JSON.stringify(c?.mods), ...COSMETIC_KEYS.map((k) => c?.[k]),
  ].join("|");
  const buildKeyRef = useRef(buildKey);
  buildKeyRef.current = buildKey;
  const shownKey = useRef(buildKey);
  const [swap, setSwap] = useState<Required<SwapNews> | null>(null);
  const settledRef = useRef(onSettled);
  settledRef.current = onSettled;
  const swapRef = useRef<(s: SwapNews | null) => void>(() => {});
  swapRef.current = (s) => {
    if (!s) settledRef.current?.();
    const sound = s && STEP_SOUND[s.step];
    if (sound) fx(sound);
    setSwap((was) => (s ? ({ ...was, ...s } as Required<SwapNews>) : null));
  };
  const viewRef = useRef(view);
  viewRef.current = view;
  const jobSeen = useRef(job?.n ?? 0);
  const [fallback, setFallback] = useState(false);
  const [hovered, setHovered] = useState<EMotoPart | null>(null);

  /** The bike itself: on its way, on show, or not coming. */
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const brakeRef = useRef(clamp(Number(brake) || 0, 0, 100));
  highlightRef.current = highlight;
  spinRef.current = clamp(Number(spin) || 0, 0, 100);
  brakeRef.current = clamp(Number(brake) || 0, 0, 100);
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
    setLoad("loading");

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
          antialias: true,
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
          room,
          pastRef,
          { view: viewRef.current, highlight: highlightRef.current, spin: spinRef.current, brake: brakeRef.current, choices: choicesRef.current },
          handleRef,
          hoverBridgeRef,
          spotRef,
          swapRef,
          (ok) => !cancelled && setLoad(ok ? "ready" : "failed"),
        );
        shownKey.current = buildKeyRef.current;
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
  }, [quality, compact, room]);

  /* A different part is fitted on the bike that is already there. */
  useEffect(() => {
    if (shownKey.current === buildKey || !handleRef.current || !choicesRef.current) return;
    shownKey.current = buildKey;
    handleRef.current.setChoices(choicesRef.current);
  }, [buildKey]);

  useEffect(() => {
    handleRef.current?.setHighlight(highlight);
  }, [highlight]);

  const viewKey = view ? [...view.at, view.yaw, view.pitch, view.zoom].join() : "";
  useEffect(() => {
    handleRef.current?.setView(viewRef.current);
  }, [viewKey]);

  useEffect(() => {
    if (!job || job.n === jobSeen.current) return;
    jobSeen.current = job.n;
    handleRef.current?.work(job);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job?.n]);

  useEffect(() => {
    handleRef.current?.setSpin(clamp(Number(spin) || 0, 0, 100));
  }, [spin]);

  useEffect(() => {
    handleRef.current?.setBrake(clamp(Number(brake) || 0, 0, 100));
  }, [brake]);

  const slackMm = choices?.tune?.slackMm ?? TUNE_STOCK.slackMm;
  useEffect(() => {
    handleRef.current?.setSlack(slackMm);
  }, [slackMm]);

  const barMm = choices?.tune?.barMm ?? 0;
  useEffect(() => {
    handleRef.current?.setBars(barMm);
  }, [barMm]);

  const pct = Math.round(clamp(Number(spin) || 0, 0, 100));
  const windOn = pct > 2;
  const lit = hovered ?? highlight;

  const words = copy.labs.ride.take;
  const [taping, setTaping] = useState<number | null>(null);
  const [tapeNote, setTapeNote] = useState("");
  const canFilm = useMemo(() => film && canSaveClips(), [film]);
  useEffect(() => {
    if (!tapeNote) return;
    const t = window.setTimeout(() => setTapeNote(""), 4000);
    return () => window.clearTimeout(t);
  }, [tapeNote]);
  const toggleFilm = () =>
    handleRef.current?.film((at) => {
      setTaping(typeof at === "number" ? at : null);
      setTapeNote(at === "saved" ? words.saved : at === "failed" ? words.failed : "");
    });

  return (
    <div className={`emoto3d${compact ? " emoto3d--compact" : ""}${className ? ` ${className}` : ""}`}>
      <div
        ref={stageRef}
        className="emoto3d-stage"
        role="group"
        tabIndex={0}
        data-swap={swap?.step}
        aria-label={`${label}. Drag or use the arrow keys to rotate, scroll or use plus and minus to zoom.${lit ? ` Showing: ${EMOTO_PART_LABELS[lit]}.` : ""}`}
      >
        {fallback ? (
          <div className="emoto3d-fallback">
            <EMoto2D highlight={lit} />
          </div>
        ) : (
          <>
            <canvas ref={canvasRef} className="emoto3d-canvas" aria-hidden="true" />
            {/* Streaks of air are for the open road. Nothing blows through a workshop. */}
            {room ? null : (
            <div className={`emoto3d-wind${windOn ? " is-on" : ""}`} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>
            )}
            {load === "ready" ? null : (
              <div className="emoto3d-load" role="status" data-load={load}>
                {view ? null : <i aria-hidden="true" />}
                <p>{load === "failed" ? garageCopy.bikeFailed : garageCopy.bikeLoading}</p>
              </div>
            )}
            {swap ? (
              <div className="emoto3d-swap" role="status">
                <span>{garageCopy.steps[swap.step]}</span>
                <b>{swap.title || garageCopy.parts[swap.kind]}</b>
                <em>{swap.detail || swapLabel(swap.kind, swap.choices)}</em>
                <i aria-hidden="true" data-step={SWAP_STEPS.indexOf(swap.step) + 1} />
              </div>
            ) : null}
            {children}
            <span className="emoto3d-status" hidden={!!swap || load !== "ready"} aria-hidden="true">
              {lit ? (
                <b>{EMOTO_PART_LABELS[lit]}</b>
              ) : (
                "Drag to rotate. Pull down on the bike to press the suspension. Click a brake to squeeze it."
              )}
            </span>
          </>
        )}
        {canFilm && !fallback && load === "ready" ? (
          <div className="emoto3d-film">
            <button type="button" aria-label={taping === null ? words.start : words.stop} title={taping === null ? words.start : words.stop} aria-pressed={taping !== null} onClick={toggleFilm}>
              <i aria-hidden="true" />
              <span>{taping === null ? words.short : `0:${String(Math.min(59, taping)).padStart(2, "0")}`}</span>
            </button>
            <p role="status">{tapeNote}</p>
          </div>
        ) : null}
        {!fallback && !compact ? (
          <div className="emoto3d-ctrls" role="group" aria-label="3D view controls">
            <button type="button" className="emoto3d-ctrl" aria-label="Zoom out" title="Zoom out" onClick={() => handleRef.current?.zoomBy(1.12)}>−</button>
            <button type="button" className="emoto3d-ctrl" aria-label="Zoom in" title="Zoom in" onClick={() => handleRef.current?.zoomBy(0.89)}>+</button>
            <button type="button" className="emoto3d-ctrl" aria-label={copy.labs.garage.press} title={copy.labs.garage.press} data-fx-ignore="1" onClick={() => {
              fx("spring");
              handleRef.current?.press();
            }}>⤓</button>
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
          , CC BY 4.0. Split into parts, simplified and recolored, with new running gear, for this site.
        </p>
      )}
    </div>
  );
}
