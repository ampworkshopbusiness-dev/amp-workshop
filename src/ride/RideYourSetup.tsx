/**
 * Ride Your Setup - optional rideable prototype, lazily loaded from Build a Bike
 * and the Simulations overview.
 *
 * Contract with callers:
 *   default export RideYourSetup({ choices, onExit })
 *   - choices: the exact BuildChoices of the build the reader launched
 *   - onExit(): close the ride and return to the same build
 *
 * The ride is a fictional simulation prototype. It turns the build lab's own
 * estimates (top speed, launch torque, peak power, weight) into a speed and an
 * acceleration, and it shows the same bike model the builder preview uses: the
 * saved frame, tires, battery, motor, controller and colours all load here.
 *
 * The rider picks a map first (MapPicker.tsx): the free-roam city, the drag strip, or the
 * timed dirt race in ./course, which has no sandbox and asks for a free account.
 *
 * The city is a finite free-roam world (see freeRoam.ts): a fixed street grid with long
 * tunnels, a dirt practice lot, jobs and coins, and a hard city limit. The drag strip in
 * ./drag is a straight sandbox with a computer bike to race.
 * Traffic moves continuously on routes; nothing respawns in view.
 *
 * Wheelie: double-tap throttle at any speed and hold it. A bike with enough pull lifts its
 * own front wheel at full throttle (powerLift) but never past the balance point.
 *
 * Double-tap wheelies: Torque from the saved build,
 * the current speed and the bike state decide how far the front lifts; throttle holds
 * or raises it, brake brings it down, and over-rotation loops the bike out.
 * Stoppie: double-tap brake at speed and keep holding it. The rear lifts under a hard,
 * progressive front brake and settles when the brake eases. The bike keeps rolling on
 * its own momentum while the rear is raised: throttle is ignored until the rear is down,
 * then eases back in without a jump in speed.
 * Cornering slide: a hard, leaned brake (or a handful of throttle at full lean) at
 * speed loads the tyres past their grip and the rear steps out progressively. Ease the
 * brake or straighten the bars and it hooks up again. The slide never throws the bike:
 * only real collisions and a wheelie loop-out still crash.
 * Burnout: hold the brake and the throttle at a standstill and the rear tyre spins.
 *
 * There is no rider avatar: both camera modes show the bike itself. Third person
 * is the default and shows the whole bike; first person looks over the bars.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { BufferAttribute, Material, Mesh, Side, Texture, Vector3 as ThreeVector3, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import { headlightBeam } from "../data/cosmetics";
import {
  BRAKE_SETUP_ORDER,
  BRAKE_SETUPS,
  createRideState,
  createVerticalState,
  MPH_TO_MPS,
  mphOf,
  rideSpec,
  stepRide,
  groundPitch,
  judgeLanding,
  landingScrub,
  powerLift,
  stepShock,
  rideGround,
  stepTip,
  stepWheelie,
  wallAhead,
  WHEELIE_LOOP,
  type Tip,
  type BrakeSetup,
  type Shock,
  type RideSpec,
  type RideState,
  type VerticalState,
} from "./rideModel";
import type { FreeWorld } from "./freeRoam";
import { CITY_BOUND, blockIndex, blockPlan, keepCameraInTunnel } from "./city/layout";
import { createRideAudio, type RideAudio } from "./rideAudio";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";
import { copy } from "../data/copy";
import { MapPicker, type RideMap } from "./MapPicker";
import { Drawer } from "../components/ui/Drawer";
import { Board } from "./course/Board";
import { bestLap, clockOf, keepBest } from "./course/best";
import { GATES, START, newRun, pointAt, stepRun } from "./course/layout";
import { driveCourse } from "./course/physics";
import { RIVALS, createRivals, knockDown, playerSpot, rivalPose, stepRivals } from "./course/rivals";
import { createRivalMeshes } from "./course/rivalMeshes";
import type { CourseWorld } from "./course/world";
import * as Drag from "./drag/layout";
import { createBikeFleet } from "./npcBikes";
import { createMissions, type MissionEvent, type MissionSave, type Missions } from "./city/missions";
import { createPickups } from "./city/pickups";
import { earnCoins, useWallet } from "../lib/wallet";
import { npcBuilds } from "../data/npcBuilds";
import "../styles/ride.css";

type Three = typeof import("three");
type CrashKind = "impact" | "car" | "tree" | "boundary" | "water" | "loopout" | "endo" | "wall" | "nosedive" | "flipped" | "hard";
type TimeOfDay = "night" | "day";
interface SandboxState {
  /** Game-only top speed override in mph; null follows the saved build. */
  speedMph: number | null;
  /** Game-only torque multiplier on the build's launch acceleration. */
  torqueScale: number;
  density: number;
  time: TimeOfDay;
}
const SANDBOX_DEFAULT: SandboxState = { speedMph: null, torqueScale: 1, density: 1, time: "night" };
/* Game-only sandbox caps. 100% torque is the selected build's baseline. The strip is one long
   straight, so it can take far more than the streets can. */
const SANDBOX_SPEED_MIN = 10;
const SANDBOX_TORQUE_MIN_PCT = 10;
const CAPS = { city: { mph: 200, torque: 2000 }, drag: { mph: 500, torque: 5000 } };
const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clampSpeedTo = (mph: number, max: number) => (Number.isFinite(mph) ? Math.round(clampNum(mph, SANDBOX_SPEED_MIN, max)) : max);
const clampTorqueTo = (pct: number, max: number) => (Number.isFinite(pct) ? Math.round(clampNum(pct, SANDBOX_TORQUE_MIN_PCT, max)) : 100);

/* ------------------------------------------------------------------ camera collision */

/**
 * Building footprints are solid boxes with no interior geometry. `camClearT` returns the
 * furthest fraction (0..1) of the segment from (ax, az) to (bx, bz) that stays clear of
 * every nearby building box, pulled in by `margin`. The camera never enters a wall, so a
 * crash against a wall or a corner shows the outside of the building, not an empty inside.
 */
function camClearT(ax: number, az: number, bx: number, bz: number, margin = 0.4): number {
  const dx = bx - ax;
  const dz = bz - az;
  let tHit = 1;
  const i0 = blockIndex(Math.min(ax, bx) - margin);
  const i1 = blockIndex(Math.max(ax, bx) + margin);
  const j0 = blockIndex(Math.min(az, bz) - margin);
  const j1 = blockIndex(Math.max(az, bz) + margin);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (const c of blockPlan(i, j).colliders) {
        const x1 = c.x - c.hx - margin;
        const x2 = c.x + c.hx + margin;
        const z1 = c.z - c.hz - margin;
        const z2 = c.z + c.hz + margin;
        let t0 = 0;
        let t1 = 1;
        if (Math.abs(dx) < 1e-9) {
          if (ax < x1 || ax > x2) continue;
        } else {
          let ta = (x1 - ax) / dx;
          let tb = (x2 - ax) / dx;
          if (ta > tb) {
            const sw = ta;
            ta = tb;
            tb = sw;
          }
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) continue;
        }
        if (Math.abs(dz) < 1e-9) {
          if (az < z1 || az > z2) continue;
        } else {
          let ta = (z1 - az) / dz;
          let tb = (z2 - az) / dz;
          if (ta > tb) {
            const sw = ta;
            ta = tb;
            tb = sw;
          }
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) continue;
        }
        /* Start already against the wall (t0 <= 0): the camera stays at the anchor. */
        const enter = t0 <= 0 ? 0 : t0;
        if (enter < tHit) tHit = enter;
      }
    }
  }
  return clampNum(tHit, 0, 1);
}

/** Push a point out of every building box it overlaps (nearest face + margin). */
function camPushOut(x: number, z: number, margin = 0.4): { x: number; z: number } {
  let px = x;
  let pz = z;
  const i0 = blockIndex(px - margin);
  const i1 = blockIndex(px + margin);
  const j0 = blockIndex(pz - margin);
  const j1 = blockIndex(pz + margin);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (const c of blockPlan(i, j).colliders) {
        const x1 = c.x - c.hx - margin;
        const x2 = c.x + c.hx + margin;
        const z1 = c.z - c.hz - margin;
        const z2 = c.z + c.hz + margin;
        if (px > x1 && px < x2 && pz > z1 && pz < z2) {
          const dl = px - x1;
          const dr = x2 - px;
          const dt = pz - z1;
          const db = z2 - pz;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = x1;
          else if (m === dr) px = x2;
          else if (m === dt) pz = z1;
          else pz = z2;
        }
      }
    }
  }
  return { x: px, z: pz };
}

/* ------------------------------------------------------------------ input */

interface Keys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}
interface Touch {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
}

/* ------------------------------------------------------------------ webgl */

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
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

function accentColor(): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return parseInt(raw.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
    }
  } catch {
    /* fall through */
  }
  return 0x60a5fa;
}

/* ------------------------------------------------------------------ hud */

interface DragResult {
  time: number;
  trapMph: number;
  rival: { topMph: number; time: number | null } | null;
}

/** The city's running jobs, as the panel shows them. */
interface Hud {
  goals: ReturnType<Missions["objectives"]>;
  job: { run: boolean; name: string; pay: number; left: number } | null;
}

/** Whole numbers for counts and metres, one decimal for seconds. */
const goalNumber = (kind: string, n: number) =>
  kind === "dist" || kind === "coins" || kind === "jobs" || kind === "tunnels" ? Math.floor(n).toLocaleString("en-US") : n.toFixed(1);

const MISSION_KEY = "amp.ride.city";
function savedMissions(): MissionSave | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(MISSION_KEY) ?? "null") as MissionSave | null;
    if (raw && Number.isInteger(raw.round) && raw.round >= 0 && Array.isArray(raw.done)) return raw;
  } catch {
    /* Private mode or a torn record: start from the first list. */
  }
  return undefined;
}

/* ------------------------------------------------------------------ component */

export default function RideYourSetup({ choices, onExit }: { choices: BuildChoices; onExit: () => void }) {
  const [map, setMap] = useState<RideMap | null>(null);
  if (!map) return <MapPicker onPick={setMap} onExit={onExit} />;
  return <Ride key={map} map={map} choices={choices} onExit={onExit} onMaps={() => setMap(null)} />;
}

function Ride({
  map,
  choices,
  onExit,
  onMaps,
}: {
  map: RideMap;
  choices: BuildChoices;
  onExit: () => void;
  onMaps: () => void;
}) {
  const isCourse = map === "course";
  const isDrag = map === "drag";
  const caps = isDrag ? CAPS.drag : CAPS.city;
  const clampSandboxSpeed = useCallback((mph: number) => clampSpeedTo(mph, caps.mph), [caps]);
  const clampSandboxTorquePct = useCallback((pct: number) => clampTorqueTo(pct, caps.torque), [caps]);
  const words = copy.labs.ride;
  /* The course clock: the digits are written straight to the page each frame; React only
     hears about the countdown, gates and the finish. */
  const clockRef = useRef<HTMLElement | null>(null);
  const restartRef = useRef(false);
  const placeRef = useRef<HTMLElement | null>(null);
  const [course, setCourse] = useState<{ count: number; gate: number; result: { time: number; best: number; record: boolean; place: number } | null }>({
    count: 3,
    gate: 0,
    result: null,
  });
  const spec = useMemo(() => rideSpec(choices), [choices]);
  const specRef = useRef<RideSpec>(spec);
  specRef.current = spec;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const [webgl, setWebgl] = useState<"checking" | "ok" | "off">("checking");
  const [ready, setReady] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxState>(() => (isCourse || isDrag ? { ...SANDBOX_DEFAULT, time: "day" } : SANDBOX_DEFAULT));
  const sandboxRef = useRef(sandbox);
  sandboxRef.current = sandbox;
  const [sandboxOpen, setSandboxOpen] = useState(isDrag);
  /* The strip: what the rider picked, and what the last race came to. */
  const [distance, setDistance] = useState<Drag.DistanceId>("quarter");
  const [opponent, setOpponent] = useState(true);
  const dragRef = useRef({ distance, opponent });
  dragRef.current = { distance, opponent };
  const [drag, setDrag] = useState<{ phase: Drag.DragPhase; count: number; result: DragResult | null }>({ phase: "free", count: 0, result: null });
  const sandboxDirty =
    sandbox.speedMph !== null || sandbox.torqueScale !== 1 || sandbox.density !== 1 || sandbox.time !== (isDrag ? "day" : "night");
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;
  const [brakeSetup, setBrakeSetup] = useState<BrakeSetup>("balanced");
  const brakeSetupRef = useRef<BrakeSetup>("balanced");
  brakeSetupRef.current = brakeSetup;
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [crash, setCrash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const [hud, setHud] = useState<Hud>({ goals: [], job: null });
  const wallet = useWallet();
  const arrowRef = useRef<HTMLElement | null>(null);
  const wayRef = useRef<HTMLElement | null>(null);
  const gapRef = useRef<HTMLSpanElement | null>(null);
  const [traffic, setTraffic] = useState({ cyclists: 0, cars: 0 });
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem("amp.ride.muted") === "1";
    } catch {
      return false;
    }
  });
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const audioRef = useRef<RideAudio | null>(null);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      try {
        localStorage.setItem("amp.ride.muted", next ? "1" : "0");
      } catch {
        /* private mode: in-memory state still applies */
      }
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const [effects, setEffects] = useState<boolean>(() => {
    try {
      return localStorage.getItem("amp.ride.fx") !== "0";
    } catch {
      return true;
    }
  });
  const effectsRef = useRef(effects);
  effectsRef.current = effects;
  const toggleEffects = useCallback(() => {
    setEffects((v) => {
      const next = !v;
      try {
        localStorage.setItem("amp.ride.fx", next ? "1" : "0");
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);

  /* Double-tap throttle: second press sets a launch request the physics loop consumes. */
  const launchRef = useRef(0);
  const lastThrottleTap = useRef(0);
  const noteThrottleTap = useCallback(() => {
    const now = performance.now();
    if (now - lastThrottleTap.current < 360) launchRef.current = now;
    lastThrottleTap.current = now;
  }, []);

  /* Double-tap brake: the second press raises a pending stoppie request. It is a plain
     flag consumed by the next physics frame, not a timestamp, so a slow frame can never
     drop it. A plain single S press only brakes and never sets this. */
  const stoppieRef = useRef(false);
  const lastBrakeTap = useRef(0);
  const noteBrakeTap = useCallback(() => {
    const now = performance.now();
    if (now - lastBrakeTap.current < 360) stoppieRef.current = true;
    lastBrakeTap.current = now;
  }, []);

  /* Balance meter: DOM refs so the 3D loop can update it every frame without a React render. */
  const wheelieRef = useRef<HTMLDivElement | null>(null);
  const wheelieFillRef = useRef<HTMLElement | null>(null);
  const wheelieLabelRef = useRef<HTMLSpanElement | null>(null);

  const keysRef = useRef<Keys>({ up: false, down: false, left: false, right: false });
  const touchRef = useRef<Touch>({ throttle: false, brake: false, left: false, right: false });

  const setPause = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
    if (v) {
      keysRef.current = { up: false, down: false, left: false, right: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
      audioRef.current?.update({
        dt: 0,
        speed: 0,
        topSpeed: 1,
        throttle: 0,
        brake: 0,
        surface: "road",
        wheelie: false,
        airborne: false,
        paused: true,
      });
    }
  }, []);
  const togglePause = useCallback(() => setPause(!pausedRef.current), [setPause]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);

  /* Focus, scroll lock and restore on exit. */
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  /* Keyboard controls. */
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el?.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (k === "Escape" || k === "p" || k === "P") {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
      if ((isCourse || isDrag) && (k === "r" || k === "R")) {
        e.preventDefault();
        if (!e.repeat) restartRef.current = true;
        return;
      }
      if (k === "c" || k === "C") {
        e.preventDefault();
        if (!e.repeat) setCameraMode((m) => (m === "third" ? "first" : "third"));
        return;
      }
      if (k === "m" || k === "M") {
        e.preventDefault();
        if (!e.repeat) toggleMute();
        return;
      }
      /* Let a focused button handle its own Space/Enter activation. */
      if ((k === " " || k === "Enter") && (e.target as HTMLElement | null)?.tagName === "BUTTON") return;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") {
        e.preventDefault();
        if (!e.repeat) noteThrottleTap();
        keys.up = true;
      } else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") {
        e.preventDefault();
        if (!e.repeat) noteBrakeTap();
        keys.down = true;
      } else if (k === "a" || k === "A" || k === "ArrowLeft") {
        e.preventDefault();
        keys.left = true;
      } else if (k === "d" || k === "D" || k === "ArrowRight") {
        e.preventDefault();
        keys.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") keys.up = false;
      else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") keys.down = false;
      else if (k === "a" || k === "A" || k === "ArrowLeft") keys.left = false;
      else if (k === "d" || k === "D" || k === "ArrowRight") keys.right = false;
    };
    const onBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
      launchRef.current = 0;
      stoppieRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause, toggleMute, noteThrottleTap, noteBrakeTap, isCourse, isDrag]);

  /* Three.js scene: created only when WebGL exists, torn down completely on exit. */
  useEffect(() => {
    if (!webglAvailable()) {
      setWebgl("off");
      return;
    }
    setWebgl("ok");
    let disposed = false;
    let cleanup: (() => void) | null = null;
    /* Live-playtest hook (?ridetest=1): place the bike at a road point on demand. */
    const rideTestOn = new URLSearchParams(window.location.search).has("ridetest");
    let testPlace: { x: number; z: number; yaw: number; hintY?: number } | null = null;
    let testHold = 0;

    void (async () => {
      let T: Three;
      try {
        T = await import("three");
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (disposed) return;
      const host = hostRef.current;
      if (!host) return;

      let renderer: WebGLRenderer;
      try {
        renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.style.touchAction = "none";
      host.appendChild(renderer.domElement);

      const scene = new T.Scene();
      scene.background = new T.Color(0x0a1016);
      scene.fog = new T.Fog(0x0a1016, 80, 235);

      /* Far plane reaches past the far skyline ring (about 400 m) so the skyline is visible. */
      const camera = new T.PerspectiveCamera(62, width / height, 0.08, 1100);
      camera.position.set(0, 2.9, 6.4);
      camera.lookAt(0, 1.0, -10);

      const hemi = new T.HemisphereLight(0xd4e2f2, 0x262b31, 1.75);
      scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 1.85);
      sun.position.set(-8, 16, 6);
      scene.add(sun);
      /* Bike headlamp: a real beam in the build's lamp shape and lens color, plus a soft pool
         around the front wheel so the road beside the bike never goes black. */
      const beam = headlightBeam(choices);
      const headLight = new T.PointLight(beam.color, 2.6, 34, 1.3);
      const headBeam = new T.SpotLight(beam.color, 0, beam.reach, beam.angle, 0.55, 1.1);
      scene.add(headLight, headBeam, headBeam.target);

      /* The city module is loaded on demand, so normal pages never fetch or build it. */
      const accent = accentColor();
      let world: FreeWorld;
      let courseWorld: CourseWorld | null = null;
      try {
        if (isCourse) {
          const mod = await import("./course/world");
          if (disposed) return;
          world = courseWorld = mod.createCourseWorld(T, scene, { accent });
        } else if (isDrag) {
          const mod = await import("./drag/world");
          if (disposed) return;
          world = mod.createDragWorld(T, scene);
        } else {
          const mod = await import("./freeRoam");
          if (disposed) return;
          world = mod.createFreeWorld(T, scene, { seed: 20261218, accent, quality: "high" });
        }
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (disposed) {
        world.dispose();
        return;
      }

      /* Game audio: synthesized, starts from this launch gesture, muted state remembered. */
      /* Only the city has buildings for the camera to stay out of. */
      const inCity = !isCourse && !isDrag;
      const clearT: typeof camClearT = inCity ? camClearT : () => 1;
      const pushOut: typeof camPushOut = inCity ? camPushOut : (x, z) => ({ x, z });
      const bound = inCity ? CITY_BOUND - 1 : Infinity;

      const audio = createRideAudio();
      audioRef.current = audio;
      audio.setMuted(mutedRef.current);
      audio.resume();

      /* Wind streaks live in the camera view as a DOM overlay (see `.ride-wind`): an
         edge ring that leaves the centre clear, driven by the `--wind` level on the root.
         Nothing is attached to the bike, so first person, third person and orbit all see
         the same streaks. Reduced motion and effects-off keep the level at zero. */
      const rootEl = rootRef.current;
      let windShown = -1;
      const setWind = (level: number) => {
        const q = Math.round(clampNum(level, 0, 1) * 50) / 50;
        if (q === windShown) return;
        windShown = q;
        rootEl?.style.setProperty("--wind", q.toFixed(2));
      };

      /* Third-person camera controls: wheel zoom and right-drag orbit, scoped to the stage. */
      let camZoom = 1;
      let camZoomTarget = 1;
      let orbitYaw = 0;
      let orbitYawTarget = 0;
      let orbitPitch = 0.3;
      let orbitPitchTarget = 0.3;
      let orbiting = false;
      let orbitLastX = 0;
      let orbitLastY = 0;
      const ZOOM_MIN = 0.55;
      const ZOOM_MAX = 2.4;
      const PITCH_MIN = 0.08;
      const PITCH_MAX = 1.15;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        camZoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, camZoomTarget * (1 + e.deltaY * 0.0012)));
      };
      const onContextMenu = (e: Event) => e.preventDefault();
      const onOrbitDown = (e: PointerEvent) => {
        if (e.button !== 2) return;
        orbiting = true;
        orbitLastX = e.clientX;
        orbitLastY = e.clientY;
        e.preventDefault();
        try {
          host.setPointerCapture(e.pointerId);
        } catch {
          /* not fatal */
        }
      };
      const onOrbitMove = (e: PointerEvent) => {
        if (!orbiting) return;
        const dx = e.clientX - orbitLastX;
        const dy = e.clientY - orbitLastY;
        orbitLastX = e.clientX;
        orbitLastY = e.clientY;
        orbitYawTarget = Math.max(-Math.PI, Math.min(Math.PI, orbitYawTarget + dx * 0.007));
        orbitPitchTarget = Math.max(PITCH_MIN, Math.min(PITCH_MAX, orbitPitchTarget + dy * 0.005));
      };
      const onOrbitUp = (e: PointerEvent) => {
        if (!orbiting) return;
        orbiting = false;
        try {
          host.releasePointerCapture(e.pointerId);
        } catch {
          /* not fatal */
        }
      };
      host.addEventListener("wheel", onWheel, { passive: false });
      host.addEventListener("contextmenu", onContextMenu);
      host.addEventListener("pointerdown", onOrbitDown);
      host.addEventListener("pointermove", onOrbitMove);
      host.addEventListener("pointerup", onOrbitUp);
      host.addEventListener("pointercancel", onOrbitUp);
      host.addEventListener("pointerleave", onOrbitUp);

      /* The shared bike model: same geometry and asset mapping as the builder. */
      const gameMats = new Map<string, Material>();
      const matFactory: BikeMatFactory = {
        solid(part, hex, opts) {
          /* One material per part and colour: two parts that happen to share a colour
             still keep separate materials, so recolouring one never touches another. */
          const o = (opts ?? {}) as { map?: Texture; transparent?: boolean; opacity?: number; depthWrite?: boolean; emissive?: number; emissiveIntensity?: number; side?: Side };
          const key = `s:${part}:${hex}:${o.map?.uuid ?? ""}:${o.opacity ?? 1}:${o.emissive ?? 0}:${o.side ?? 0}`;
          let m = gameMats.get(key);
          if (!m) {
            m = new T.MeshLambertMaterial({
              color: hex,
              map: o.map ?? null,
              side: o.side ?? T.FrontSide,
              ...(o.transparent ? { transparent: true, opacity: o.opacity, depthWrite: o.depthWrite } : null),
              ...(o.emissive ? { emissive: o.emissive, emissiveIntensity: o.emissiveIntensity } : null),
            });
            gameMats.set(key, m);
          }
          return m;
        },
        accent(kind) {
          const key = `a:${kind}`;
          let m = gameMats.get(key);
          if (!m) {
            const c = kind === "hi" ? 0xfff3d6 : accent;
            m = new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.22 });
            gameMats.set(key, m);
          }
          return m;
        },
      };
      const built = buildBikeModel(T, matFactory, choices, { quality: "high" });
      const bikeRoot = new T.Group();
      scene.add(bikeRoot);
      const pitchNode = new T.Group();
      bikeRoot.add(pitchNode);
      const tilt = new T.Group();
      pitchNode.add(tilt);
      const modelRoot = built.root;
      /* Canonical model faces +X; ride forward is local -Z. */
      modelRoot.rotation.y = Math.PI / 2;
      tilt.add(modelRoot);
      const REAR_ABS = -built.rearAxleX;
      const WHEEL_R = built.wheelRadius;
      tilt.position.set(0, 0, -REAR_ABS);
      const rearWheel = built.rearWheel;
      const frontWheel = built.frontWheel;
      const frontSteer = built.frontSteer;

      const state: RideState = createRideState(world.spawn.x, world.spawn.z, world.spawn.yaw);
      let vert: VerticalState = createVerticalState(world.heightAt(world.spawn.x, world.spawn.z, 0.5));

      /* Skid marks: a fixed ring of flat dark quads (capped). The oldest mark is
         overwritten, so skidding never grows memory without bound. */
      const SKID_N = 260;
      const skidPos = new Float32Array(SKID_N * 6 * 3);
      const skidCol = new Float32Array(SKID_N * 6 * 4);
      const skidGeo = new T.BufferGeometry();
      skidGeo.setAttribute("position", new T.BufferAttribute(skidPos, 3));
      skidGeo.setAttribute("color", new T.BufferAttribute(skidCol, 4));
      skidGeo.setDrawRange(0, 0);
      const skidMat = new T.MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: T.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const skidMesh = new T.Mesh(skidGeo, skidMat);
      skidMesh.frustumCulled = false;
      skidMesh.renderOrder = 1;
      skidMesh.visible = false;
      scene.add(skidMesh);
      let skidCursor = 0;
      let skidUsed = 0;
      let skidHasLast = false;
      /* The trail is one ribbon through every spot the rear tyre has touched: each piece
         starts on the exact edge the last one ended on, so curves have no gaps or steps. */
      const skidEnd = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, a: 0 };
      const TRAIL: Record<string, [number, number, number, number]> = {
        road: [0.012, 0.012, 0.016, 0.72],
        dirt: [0.93, 0.6, 0.07, 0.85],
        grass: [0.1, 0.045, 0.014, 0.88],
      };
      /** `width` is the half-width of the mark; `strength` 0..1 how dark it is laid. */
      const addSkidMark = (x: number, z: number, hint: number, width: number, strength: number, ground: string) => {
        const y = world.heightAt(x, z, hint) + 0.035;
        const dx = x - skidEnd.x;
        const dz = z - skidEnd.z;
        const len = Math.hypot(dx, dz);
        const tone = TRAIL[ground] ?? TRAIL.road;
        const alpha = tone[3] * Math.min(1, 0.35 + strength * 0.65);
        if (!skidHasLast || len > 2.5) {
          Object.assign(skidEnd, { x, y, z, lx: x, ly: y, lz: z, rx: x, ry: y, rz: z, a: 0 });
          skidHasLast = true;
          return;
        }
        if (len < 0.12) return;
        const nx = (-dz / len) * width;
        const nz = (dx / len) * width;
        const ly = world.heightAt(x - nx, z - nz, hint) + 0.035;
        const ry = world.heightAt(x + nx, z + nz, hint) + 0.035;
        /* A mark must not climb a wall: at a sheer edge keep the tyre's own height. */
        const L = [x - nx, Math.abs(ly - y) > 0.3 ? y : ly, z - nz];
        const R = [x + nx, Math.abs(ry - y) > 0.3 ? y : ry, z + nz];
        const e = skidEnd;
        const o = skidCursor * 18;
        skidPos.set([e.lx, e.ly, e.lz, e.rx, e.ry, e.rz, ...R, e.lx, e.ly, e.lz, ...R, ...L], o);
        const c = skidCursor * 24;
        [e.a, e.a, alpha, e.a, alpha, alpha].forEach((a, k) => skidCol.set([tone[0], tone[1], tone[2], a], c + k * 4));
        Object.assign(skidEnd, { x, y, z, lx: L[0], ly: L[1], lz: L[2], rx: R[0], ry: R[1], rz: R[2], a: alpha });
        skidCursor = (skidCursor + 1) % SKID_N;
        skidUsed = Math.min(SKID_N, skidUsed + 1);
        skidMesh.visible = true;
        skidGeo.setDrawRange(0, skidUsed * 6);
        (skidGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
        (skidGeo.getAttribute("color") as BufferAttribute).needsUpdate = true;
      };
      const rearSpot = new T.Vector3();
      /* Burnout smoke: a small pool of billboard puffs recycled oldest-first. */
      const SMOKE_N = 26;
      const smokeGeo = new T.PlaneGeometry(1, 1);
      /* Soft round puff drawn once into a small canvas texture (no asset download). */
      const smokeTex = (() => {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 64;
        const g = cv.getContext("2d");
        if (!g) return null;
        const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
        grd.addColorStop(0, "rgba(255,255,255,0.9)");
        grd.addColorStop(0.5, "rgba(255,255,255,0.38)");
        grd.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return new T.CanvasTexture(cv);
      })();
      const smokeMat = new T.MeshBasicMaterial({
        color: 0xe4eaf0,
        map: smokeTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const puffs: { mesh: Mesh; vel: ThreeVector3; life: number; max: number; size: number }[] = [];
      for (let i = 0; i < SMOKE_N; i++) {
        const m = new T.Mesh(smokeGeo, smokeMat);
        m.visible = false;
        m.frustumCulled = false;
        m.renderOrder = 2;
        scene.add(m);
        puffs.push({ mesh: m, vel: new T.Vector3(), life: 0, max: 1, size: 0.3 });
      }
      let puffCursor = 0;
      const PUFF_TONE: Record<string, number> = { road: 0xe4eaf0, dirt: 0xd9b57c, grass: 0x9a7b55 };
      const spawnPuff = (x: number, y: number, z: number, fx: number, fz: number, ground = "road") => {
        smokeMat.color.setHex(PUFF_TONE[ground] ?? PUFF_TONE.road);
        const p = puffs[puffCursor];
        puffCursor = (puffCursor + 1) % SMOKE_N;
        p.mesh.visible = true;
        p.mesh.position.set(x + (Math.random() - 0.5) * 0.22, y + 0.12, z + (Math.random() - 0.5) * 0.22);
        p.vel.set(-fx * (1.1 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.1, 0.9 + Math.random() * 0.9, -fz * (1.1 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.1);
        p.life = 0;
        p.max = 0.65 + Math.random() * 0.45;
        p.size = 0.22 + Math.random() * 0.14;
        p.mesh.scale.setScalar(p.size);
      };
      const stepPuffs = (dt: number) => {
        for (const p of puffs) {
          if (!p.mesh.visible) continue;
          p.life += dt;
          if (p.life >= p.max) {
            p.mesh.visible = false;
            continue;
          }
          const k = p.life / p.max;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(Math.max(0, 1 - dt * 1.6));
          p.mesh.scale.setScalar(p.size * (1 + k * 3.4));
          p.mesh.quaternion.copy(camera.quaternion);
        }
      };
            let safe = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw };
      let safeHintY = 0.5;
      let safeClock = 0;
      let wheelSpin = 0;
      let elapsed = 0;
      let last = performance.now();
      let raf = 0;
      let wheeliePitch = 0;
      let wheelieRate = 0;
      let powerUp = false;
      let wheelieCur = 0;
      let wheelieWasUp = false;
      /* Nose-up angle from the ground or from flying through the air, and its rate. */
      let tip: Tip = { angle: 0, rate: 0 };
      let stoppiePitch = 0;
      let stoppieRate = 0;
      let stoppieWasUp = false;
      /* Speed the stoppie launched at: keeps the held pose up while the bike slows. */
      let stoppieHoldSpeed = 0;
      /* Throttle drive allowed during a stoppie: 0 while the rear is raised, eased
         back to 1 after touchdown so the throttle returns without a speed jump. */
      let stoppieDrive = 1;
      let frontSpin = 0;
      /* Fork and shock: share of travel used, and the speed and climb they last saw. */
      let fork: Shock = { x: 0.2, v: 0 };
      let shock: Shock = { x: 0.2, v: 0 };
      let lastSpeed = 0;
      let lastVy = 0;
      let pull = 0;
      let puffClock = 0;
      let burnoutNow = false;
      const WHEELBASE = Math.abs(built.frontAxleX - built.rearAxleX) || 1.27;
      /* Front-lift capability is recomputed per frame from the effective build or
         sandbox torque, so a sandbox torque change lifts like the matching build. */
      let appliedDay = false;
      let appliedDensity = 1;
      let crashReason = "";
      let traveled = 0;
      let invuln = 0;
      let hudClock = 0;
      let nextSlide = 0;
      const missions = inCity ? createMissions({ topMps: spec.topSpeedMps, save: savedMissions() }) : null;
      const pickups = missions ? createPickups(T, scene) : null;

      /* Crash state: the bike tumbles by itself (no rider avatar), then respawns. */
      let crashing = false;
      let crashT = 0;
      let crashGroundY = 0;
      let crashFw = new T.Vector3(0, 0, -1);
      let crashRight = new T.Vector3(1, 0, 0);
      const crashCamBase = new T.Vector3();
      const crashLook = new T.Vector3();
      const bikeBody = {
        pos: new T.Vector3(),
        vel: new T.Vector3(),
        quat: new T.Quaternion(),
        ang: new T.Vector3(),
      };
      const camPos = new T.Vector3();
      const camLook = new T.Vector3();
      const fpBar = new T.Vector3();
      let fpPitch = 0;
      const camDesired = new T.Vector3();
      const camTarget = new T.Vector3();
      const tmpV = new T.Vector3();
      const tmpQ = new T.Quaternion();
      let camInit = false;

      const still = prefersStill();

      const onResize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", onResize);

      const onMission = (e: MissionEvent) => {
        const c = words.city;
        if (e.kind === "coin") {
          earnCoins(1);
          audio.chime();
        } else if (e.kind === "objective") {
          earnCoins(e.objective.reward);
          showToast(`${c.goalDone}${c.goals[e.objective.kind]}. +${e.objective.reward}${c.coinsTail}`);
          try {
            if (missions) localStorage.setItem(MISSION_KEY, JSON.stringify(missions.save()));
          } catch {
            /* Not saved in private mode. */
          }
        } else if (e.kind === "picked") showToast(`${c.picked}${e.to}: ${e.seconds} s`);
        else if (e.kind === "delivered") {
          earnCoins(e.pay);
          showToast(`${c.delivered}${e.to}. +${e.pay}${c.coinsTail}`);
        } else showToast(c.late);
      };

      const CRASH_COPY: Record<CrashKind, string> = {
        impact: "Crashed into a building",
        car: isCourse ? words.crashRider : "Hit traffic",
        tree: isCourse ? words.crashBarrier : "Hit a tree or post",
        boundary: isCourse ? words.crashFence : "Hit the city limit barrier",
        water: "Crashed into the canal",
        loopout: "Wheelie looped out backwards",
        endo: "Stoppie flipped forward",
        wall: words.crashWall,
        nosedive: words.crashNose,
        flipped: words.crashFlip,
        hard: words.crashHard,
      };

      const startCrash = (
        speed: number,
        steerDir: number,
        kind: CrashKind = "impact",
      ) => {
        if (crashing) return;
        crashing = true;
        crashT = 0;
        host.dataset.crash = kind;
        if (wheelieRef.current) wheelieRef.current.hidden = true;
        crashReason = CRASH_COPY[kind];
        const yaw = state.yaw;
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        crashFw = new T.Vector3(fx, 0, fz);
        crashRight = new T.Vector3(-fz, 0, fx);
        crashGroundY = world.heightAt(bikeRoot.position.x, bikeRoot.position.z, bikeRoot.position.y + 0.6);
        /* Crash camera stays put behind the impact and watches the tumbling bike. */
        crashCamBase.set(
          bikeRoot.position.x - fx * 6.2 + crashRight.x * 1.8,
          3.0 + Math.max(0, crashGroundY),
          bikeRoot.position.z - fz * 6.2 + crashRight.z * 1.8,
        );
        const chance = Math.sin(elapsed * 13.7 + 3);
        const flip = chance > 0 ? 1 : -1;
        bikeRoot.updateMatrixWorld(true);
        bikeBody.pos.copy(bikeRoot.position);
        bikeBody.quat.copy(bikeRoot.quaternion);
        if (kind === "loopout" || kind === "flipped") {
          /* Backwards loop-out: the bike pitches over its tail and slides back. */
          bikeBody.vel
            .copy(crashFw)
            .multiplyScalar(Math.max(0.4, speed * 0.2))
            .addScaledVector(crashRight, steerDir * 0.4)
            .add(new T.Vector3(0, 1.4, 0));
          bikeBody.ang.set(0, 0, -1 * (2.6 + Math.min(1.4, speed * 0.08)));
        } else if (kind === "car" || kind === "tree" || kind === "wall") {
          /* Hit traffic or a tree: the bike is thrown back and tipped over. */
          bikeBody.vel
            .copy(crashFw)
            .multiplyScalar(-Math.max(0.8, speed * 0.18))
            .addScaledVector(crashRight, steerDir * 1.8)
            .add(new T.Vector3(0, 2.2 + Math.min(2.2, speed * 0.16), 0));
          bikeBody.ang.set(-flip * (3.2 + Math.abs(chance) * 3.4), -steerDir * 2.6, flip * (3.6 + Math.abs(chance) * 3));
        } else {
          bikeBody.vel
            .copy(crashFw)
            .multiplyScalar(speed * 0.6 + 1.4)
            .addScaledVector(crashRight, steerDir * 1.8)
            .add(new T.Vector3(0, 3.0 + Math.min(2.6, speed * 0.24), 0));
          bikeBody.ang.set(flip * (4 + Math.abs(chance) * 5), -steerDir * 3, flip * (5 + Math.abs(chance) * 4));
        }
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        stoppieRef.current = false;
        nextSlide = 0;
        burnoutNow = false;
        invuln = 0;
        setCrash(crashReason);
        /* One crash cue per impact, louder for faster hits. Separate from landing. */
        audio.crash(0.35 + Math.min(1, speed / 18) * 0.75 + (kind === "loopout" ? -0.1 : 0.1));
      };

      const stepBody = (b: typeof bikeBody, floor: number, dt: number, slideFriction = 1.4) => {
        b.vel.y -= 21 * dt;
        b.pos.addScaledVector(b.vel, dt);
        const speed = b.ang.length();
        if (speed > 0.001) {
          tmpQ.setFromAxisAngle(tmpV.copy(b.ang).multiplyScalar(1 / speed), speed * dt);
          b.quat.premultiply(tmpQ);
        }
        if (b.pos.y < crashGroundY + floor) {
          b.pos.y = crashGroundY + floor;
          if (b.vel.y < 0) b.vel.y = -b.vel.y * 0.34;
          /* Rolling/sliding friction on the ground: a crash slides to a stop. */
          const damp = Math.exp(-slideFriction * dt);
          b.vel.x *= damp;
          b.vel.z *= damp;
          const spinDamp = Math.exp(-(slideFriction * 0.8) * dt);
          b.ang.x *= spinDamp;
          b.ang.y *= spinDamp;
          b.ang.z *= spinDamp;
          if (b.vel.y > -0.6) b.ang.multiplyScalar(0.985);
        }
      };

      const respawn = () => {
        crashing = false;
        host.dataset.crash = "";
        setCrash(null);
        invuln = 1.3;
        state.speedMps = 0;
        state.leanRad = 0;
        state.headingRad = 0;
        state.x = safe.x;
        state.z = safe.z;
        state.yaw = safe.yaw;
        vert = createVerticalState(world.heightAt(safe.x, safe.z, safeHintY));
        skidHasLast = false;
        bikeRoot.position.set(safe.x, vert.y + 0.02, safe.z);
        bikeRoot.rotation.set(0, -safe.yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        state.brakeBuild = 0;
        state.coastBlend = 0;
        state.slideRad = 0;
        nextSlide = 0;
        stoppieRef.current = false;
        camera.fov = cameraRef.current === "first" ? 70 : 62;
        camera.updateProjectionMatrix();
        camInit = false;
        if (speedRef.current) speedRef.current.textContent = "0";
      };

      /* Test hook (?ridetest=1): put the bike on any road point, with the same reset as a
         spawn. Only reachable from the query flag; normal rides never use it. */
      const relocate = (x: number, z: number, yaw: number, hintY?: number) => {
        crashing = false;
        host.dataset.crash = "";
        setCrash(null);
        keysRef.current = { up: false, down: false, left: false, right: false };
        touchRef.current = { throttle: false, brake: false, left: false, right: false };
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        stoppieRef.current = false;
        nextSlide = 0;
        state.speedMps = 0;
        state.leanRad = 0;
        state.headingRad = 0;
        state.slideRad = 0;
        state.brakeBuild = 0;
        state.coastBlend = 0;
        state.x = x;
        state.z = z;
        state.yaw = yaw;
        safe = { x, z, yaw };
        safeClock = 0;
        const hint = hintY ?? world.heightAt(x, z);
        vert = createVerticalState(hint);
        safeHintY = hint;
        skidHasLast = false;
        const sfx = Math.sin(yaw);
        const sfz = -Math.cos(yaw);
        bikeRoot.position.set(x - sfx * REAR_ABS, vert.y + 0.02, z - sfz * REAR_ABS);
        bikeRoot.rotation.set(0, -yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        world.update(x, z, elapsed);
        host.dataset.pos = `${Math.round(x)},${Math.round(z)}`;
        host.dataset.yaw = yaw.toFixed(3);
        host.dataset.speed = "0.00";
        host.dataset.slide = "0.00";
        host.dataset.spawnReady = "0";
        testHold = 0.35;
        invuln = 1.6;
        camInit = false;
        if (speedRef.current) speedRef.current.textContent = "0";
      };
      /* ---------------- the course clock */
      let run = newRun();
      let best = isCourse ? bestLap() : null;
      let countShown = 3;
      let missedAt = -9;
      let rivals = isCourse ? createRivals() : [];
      const rivalMeshes = isCourse ? createRivalMeshes(T, scene, RIVALS) : null;
      let place = 1;
      const restartCourse = () => {
        run = newRun();
        rivals = createRivals();
        countShown = 3;
        relocate(START.x, START.z, START.yaw);
        testHold = 0;
        courseWorld?.setNextGate(0);
        if (clockRef.current) clockRef.current.textContent = clockOf(0);
        setCourse({ count: 3, gate: 0, result: null });
      };
      const runCourse = (dt: number) => {
        const event = stepRun(run, state.x, state.z, dt);
        if (run.phase !== "count") {
          const spot = playerSpot(state.x, state.z, crashing ? 0 : state.speedMps, run.next, run.phase === "done");
          stepRivals(rivals, specRef.current, spot, run.time, dt);
          if (run.phase === "run") {
            const now = 1 + rivals.filter((q) => q.s > spot.s).length;
            if (placeRef.current && (now !== place || !placeRef.current.textContent)) placeRef.current.textContent = `${now}/${RIVALS + 1}`;
            place = now;
          }
        }
        rivalMeshes?.update(rivals, run.phase === "count" ? 0 : dt);
        if (run.phase === "count") {
          const left = Math.ceil(run.count);
          if (left !== countShown) {
            countShown = left;
            setCourse((c) => ({ ...c, count: left }));
          }
          return;
        }
        if (clockRef.current) clockRef.current.textContent = clockOf(run.time);
        host.dataset.course = `${run.phase},${run.next},${run.time.toFixed(2)}`;
        if (event === "go") {
          setCourse((c) => ({ ...c, count: 0 }));
          showToast(words.go);
        } else if (event === "gate") {
          const back = pointAt(GATES[run.next - 1]);
          safe = { x: back.x, z: back.z, yaw: back.yaw };
          safeHintY = 0.5;
          courseWorld?.setNextGate(run.next);
          setCourse((c) => ({ ...c, gate: run.next }));
          const was = best?.splits[run.next - 1];
          if (was) {
            const gap = run.time - was;
            showToast(`${gap <= 0 ? "-" : "+"}${Math.abs(gap).toFixed(2)} ${words.vsBest}`);
          }
        } else if (event === "missed" && elapsed - missedAt > 3) {
          missedAt = elapsed;
          showToast(words.missed);
        } else if (event === "finish") {
          place = 1 + rivals.filter((q) => q.finish !== null).length;
          const lap = { time: run.time, splits: run.splits, topMph: specRef.current.topSpeedMph };
          const record = keepBest(lap) && (!best || lap.time < best.time);
          if (record) best = lap;
          setCourse((c) => ({ ...c, gate: GATES.length, result: { time: lap.time, best: best?.time ?? lap.time, record, place } }));
        }
      };
      courseWorld?.setNextGate(0);

      /* ---------------- the drag strip */
      let strip = Drag.newDragRun(Drag.metersOf("quarter"));
      let foe: Drag.DragRival | null = null;
      const foeDesign = Math.floor(Math.random() * npcBuilds.length);
      const foeBike = isDrag ? createBikeFleet(T, scene, [{ choices: npcBuilds[foeDesign] }], 1) : null;
      const foeAt = new T.Matrix4();
      const foeTurn = new T.Quaternion();
      const startDrag = () => {
        const pick = dragRef.current;
        strip = Drag.newDragRun(Drag.metersOf(pick.distance), "count");
        foe = pick.opponent ? Drag.newDragRival(strip.meters) : null;
        countShown = 3;
        relocate(Drag.START.x, Drag.START.z, Drag.START.yaw);
        testHold = 0;
        if (clockRef.current) clockRef.current.textContent = clockOf(0);
        setSandboxOpen(false);
        setDrag({ phase: "count", count: 3, result: null });
        if (foe) showToast(`${words.dragRivalBefore}${foe.topMph} mph`);
      };
      const drawFoe = (dt: number) => {
        if (!foeBike) return;
        if (!foe) {
          foeBike.place(0, 0, null);
          foeBike.commit();
          return;
        }
        const over = Math.min(1.25, foe.down * 5);
        const nose = foe.down || foe.finish !== null ? 0 : Math.min(0.5, powerLift(foe.accel, foe.speed, foe.topMph * MPH_TO_MPS));
        foeSpin -= (foe.speed * dt) / WHEEL_R;
        foeTurn.setFromEuler(new T.Euler(over, Math.PI / 2, 0, "YZX"));
        /* The nose comes up about the rear axle, not the middle of the bike. */
        foeAt.makeTranslation(-Drag.LANE_X, 0.02 + over * 0.14, -foe.s).multiply(new T.Matrix4().makeRotationFromQuaternion(foeTurn));
        foeAt.multiply(new T.Matrix4().makeTranslation(-0.635, 0, 0)).multiply(new T.Matrix4().makeRotationZ(nose)).multiply(new T.Matrix4().makeTranslation(0.635, 0, 0));
        foeBike.place(0, 0, foeAt, foeSpin);
        foeBike.commit();
      };
      let foeSpin = 0;
      let foeTold = false;
      const runDrag = (dt: number) => {
        const s = -state.z;
        const event = Drag.stepDrag(strip, s, state.speedMps, dt);
        if (strip.phase === "count") {
          const left = Math.ceil(strip.count);
          if (left !== countShown) {
            countShown = left;
            setDrag((d) => ({ ...d, count: left }));
          }
        } else if (strip.phase !== "free") {
          strip.after = (strip.after ?? 0) + (strip.phase === "done" ? dt : 0);
          if (foe) Drag.stepDragRival(foe, strip.meters, strip.time + (strip.after ?? 0), dt);
          if (clockRef.current) clockRef.current.textContent = clockOf(strip.time);
        }
        drawFoe(dt);
        if (gapRef.current) {
          const gap = foe && strip.phase === "run" ? Math.round(foe.s - s) : 0;
          gapRef.current.textContent = gap ? `${Math.abs(gap)}${gap > 0 ? words.dragAhead : words.dragBehind}` : "";
        }
        if (event === "go") {
          foeTold = false;
          setDrag((d) => ({ ...d, phase: "run", count: 0 }));
          showToast(words.go);
        }
        if (foe && foe.down > 0 && !foeTold && strip.phase === "run") {
          foeTold = true;
          showToast(words.dragRivalDown);
        }
        host.dataset.drag = `${strip.phase},${s.toFixed(0)},${strip.time.toFixed(2)}`;
        if (event === "finish") {
          const rival = foe ? { topMph: foe.topMph, time: foe.finish } : null;
          setDrag({ phase: "done", count: 0, result: { time: strip.time, trapMph: mphOf(strip.trap), rival } });
        }
        if (s > Drag.STRIP_LENGTH - 260) {
          /* Out of road: back to the line. */
          strip = Drag.newDragRun(strip.meters);
          relocate(Drag.START.x, Drag.START.z, Drag.START.yaw);
          setDrag((d) => (d.result ? d : { phase: "free", count: 0, result: null }));
          showToast(words.dragEnd);
        }
      };

      if (rideTestOn) {
        (window as unknown as { __rideTest?: unknown }).__rideTest = {
          place: (x: number, z: number, yaw: number, hintY?: number) => {
            testPlace = { x, z, yaw, hintY };
            return true;
          },
          pos: () => ({
            x: state.x,
            z: state.z,
            y: vert.y,
            yaw: state.yaw,
            speed: state.speedMps,
            grounded: vert.grounded,
            crash: crashing,
            hold: testHold > 0,
            surface: host.dataset.surface || "",
          }),
          near: (x: number, z: number, r: number) => world.trafficNear(x, z, r),
        };
      }

      /* Put the bike at its spawn point before the first frame. */
      {
        const fx = Math.sin(state.yaw);
        const fz = -Math.cos(state.yaw);
        bikeRoot.position.set(state.x - fx * REAR_ABS, vert.y + 0.02, state.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -state.yaw, 0);
        world.update(state.x, state.z, 0);
        host.dataset.traffic = `${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
        host.dataset.spawnReady = "1";
        host.dataset.slide = "0.00";
      }
      if (speedRef.current) speedRef.current.textContent = "0";
      if (!disposed) setReady(true);

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (pausedRef.current || document.hidden) {
          audio.update({
            dt,
            speed: 0,
            topSpeed: specRef.current.topSpeedMps,
            throttle: 0,
            brake: 0,
            surface: "road",
            wheelie: false,
            airborne: false,
            paused: true,
          });
          return;
        }
        elapsed += dt;
        invuln = Math.max(0, invuln - dt);
        if (testPlace) {
          const tp = testPlace;
          testPlace = null;
          relocate(tp.x, tp.z, tp.yaw, tp.hintY);
        }
        if (testHold > 0) {
          testHold = Math.max(0, testHold - dt);
          if (testHold <= 0) host.dataset.spawnReady = "1";
        }

        if (restartRef.current) {
          restartRef.current = false;
          if (isCourse) restartCourse();
          if (isDrag) startDrag();
        }

        /* ---------------- crash branch: tumble, then respawn */
        if (crashing) {
          audio.update({
            dt,
            speed: 0,
            topSpeed: specRef.current.topSpeedMps,
            throttle: 0,
            brake: 0,
            surface: "road",
            wheelie: false,
            airborne: false,
            /* Not paused: the crash cue needs the master live to ring out. */
            paused: false,
            silent: true,
          });
          crashT += dt;
          /* A crash costs its time: the clock keeps going. */
          if (isCourse) runCourse(dt);
          if (isDrag) runDrag(dt);
          stepBody(bikeBody, 0.24, dt, 1.4);
          bikeRoot.position.copy(bikeBody.pos);
          bikeRoot.quaternion.copy(bikeBody.quat);
          audio.setSkid(0);
          wheelSpin -= dt * 6;
          rearWheel.rotation.z = wheelSpin;
          frontWheel.rotation.z = wheelSpin;
          stepPuffs(dt);

          setWind(0);
          host.dataset.streaks = "0";
          host.dataset.burnout = "0";
          if (cameraRef.current === "first") {
            /* First person crash: hold a steady low view along the last heading; no swing.
               The view point is pulled in front of any wall behind the bike. */
            const fpX = clampNum(bikeBody.pos.x - crashFw.x * 1.2, -bound, bound);
            const fpZ = clampNum(bikeBody.pos.z - crashFw.z * 1.2, -bound, bound);
            const tClear = clearT(bikeBody.pos.x, bikeBody.pos.z, fpX, fpZ, 0.35);
            const fpSafe = pushOut(
              bikeBody.pos.x + (fpX - bikeBody.pos.x) * tClear,
              bikeBody.pos.z + (fpZ - bikeBody.pos.z) * tClear,
              0.35,
            );
            camera.position.set(fpSafe.x, Math.max(crashGroundY, 0) + 1.3, fpSafe.z);
            host.dataset.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
            host.dataset.camClip = tClear < 0.999 ? "1" : "0";
            camera.up.set(0, 1, 0);
            camera.lookAt(
              camera.position.x + crashFw.x * 10,
              camera.position.y - 0.25,
              camera.position.z + crashFw.z * 10,
            );
            renderer.render(scene, camera);
            if (crashT > 1.75) respawn();
            return;
          }
          crashLook.copy(bikeBody.pos);
          crashLook.y = Math.max(crashLook.y + 0.8, 0.8);
          if (!camInit) {
            camPos.copy(crashCamBase);
            camLook.copy(crashLook);
            camInit = true;
          } else {
            camPos.lerp(crashCamBase, 1 - Math.exp(-dt * 4.5));
            camLook.lerp(crashLook, 1 - Math.exp(-dt * 8));
          }
          const crashWantX = clampNum(camPos.x, -bound, bound);
          const crashWantZ = clampNum(camPos.z, -bound, bound);
          const crashClear = clearT(bikeBody.pos.x, bikeBody.pos.z, crashWantX, crashWantZ, 0.4);
          const crashSafe = pushOut(
            bikeBody.pos.x + (crashWantX - bikeBody.pos.x) * crashClear,
            bikeBody.pos.z + (crashWantZ - bikeBody.pos.z) * crashClear,
            0.4,
          );
          camera.position.set(crashSafe.x, camPos.y, crashSafe.z);
          host.dataset.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          host.dataset.camClip = crashClear < 0.999 ? "1" : "0";
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          renderer.render(scene, camera);
          if (crashT > 1.75) respawn();
          return;
        }

        /* ---------------- normal ride: free roam */
        const keys = keysRef.current;
        const touch = touchRef.current;
        /* Controls stay locked while a spawn is handing over the road. */
        const finished = (isCourse && run.phase === "done") || (isDrag && strip.phase === "done");
        const holdControls = testHold > 0 || (isCourse && run.phase === "count") || (isDrag && strip.phase === "count");
        const input = {
          throttle: !holdControls && !finished && (keys.up || touch.throttle) ? 1 : 0,
          brake: finished || (!holdControls && (keys.down || touch.brake)) ? 1 : 0,
          steer: holdControls ? 0 : (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0),
        };
        /* Sandbox overrides are game-only: they never touch the saved build. */
        const sb = sandboxRef.current;
        const baseSpec = specRef.current;
        /* Clamp even if a stored value bypassed the inputs. */
        const sbSpeed = sb.speedMph === null ? null : clampSandboxSpeed(sb.speedMph);
        const sbTorque = clampSandboxTorquePct(sb.torqueScale * 100) / 100;
        const specNow: RideSpec =
          !isCourse && (sbSpeed !== null || sbTorque !== 1)
            ? {
                ...baseSpec,
                topSpeedMph: sbSpeed ?? baseSpec.topSpeedMph,
                topSpeedMps: (sbSpeed ?? baseSpec.topSpeedMph) * MPH_TO_MPS,
                accelMps2: baseSpec.accelMps2 * sbTorque,
              }
            : baseSpec;
        /* Wheelie capability from the effective launch acceleration (the build's own plus
           sandbox torque). A logarithmic curve keeps responding across the whole
           100-2000% range: each step in torque lifts the front higher and at more speed,
           and only the top of the range over-rotates into a loop-out. */
        const aNow = specNow.accelMps2;
        const capNow = 0.7 * Math.log(1 + aNow / 1.6);
        const setupNow = BRAKE_SETUPS[brakeSetupRef.current] ?? BRAKE_SETUPS.balanced;
        /* Stoppie: the rear wheel is raised (or lifting) means drive torque is off.
           W cannot add speed, but the bike keeps rolling on its own momentum and
           braking/rolling resistance slow it normally. On touchdown the drive eases
           back in so the speed never jumps. */
        const stoppieKick =
          stoppieRef.current &&
          stoppiePitch < 0.05 &&
          wheeliePitch < 0.05 &&
          vert.grounded &&
          !crashing &&
          state.speedMps >= 6 &&
          input.brake >= 0.5;
        const rearRaised = stoppieWasUp || stoppiePitch > 0.015 || stoppieKick;
        if (rearRaised) stoppieDrive = 0;
        else if (stoppieDrive < 1) stoppieDrive = Math.min(1, stoppieDrive + dt * 4);
        const driveInput = { ...input, throttle: input.throttle * stoppieDrive };
        const underfoot = host.dataset.surface;
        if (isDrag) {
          /* Dead straight: the bars do less as speed builds, and the bike lines itself up again. */
          driveInput.steer = input.steer / (1 + (state.speedMps / 18) ** 2);
          if (!input.steer) state.yaw = Math.atan2(Math.sin(state.yaw), Math.cos(state.yaw)) * Math.exp(-dt * 2.2);
        }
        const next = stepRide(state, driveInput, specNow, dt, setupNow.id, {
          loose: underfoot === "dirt" || underfoot === "grass",
          grounded: vert.grounded,
        });
        const s = next.speedMps;
        const fx = Math.sin(next.yaw);
        const fz = -Math.cos(next.yaw);
        host.dataset.brakeSetup = setupNow.id;
        host.dataset.brake = next.brakeBuild.toFixed(2);
        /* Squeeze the silver levers on the real bike with the brake input. */
        built.setBrake(Math.min(1, next.brakeBuild * input.brake));
        built.setDisplay(mphOf(s));

        /* ---------------- wheelie: double-tap throttle at any speed, then balance.
           The kick and the sustained lift both fall off as speed rises: a strong build
           still lifts at speed, and a weak build barely lifts at low speed. */
        if (launchRef.current > 0 && performance.now() - launchRef.current < 320) {
          launchRef.current = 0;
          const speedLift = Math.max(0, 1 - s / (12 + capNow * 34));
          if ((wheeliePitch < 0.06 || powerUp) && vert.grounded && !crashing) {
            if (capNow > 0.18 && speedLift > 0.12) {
              /* Enough effective launch torque at this speed: kick the front wheel up. */
              wheelieRate += (0.75 + capNow * 0.55) * (0.4 + 0.6 * speedLift);
              wheelieWasUp = true;
              powerUp = false;
              host.dataset.launch = "up";
            } else if (capNow <= 0.18) {
              /* Weak build: a small nose lift only, then normal acceleration. */
              wheelieRate += 0.55 * (0.4 + 0.6 * speedLift);
              wheelieWasUp = true;
              host.dataset.launch = "weak";
              showToast("This build has little launch torque - the front only lifts a little");
            } else {
              /* Strong build, but too fast for the remaining lift. */
              wheelieWasUp = true;
              host.dataset.launch = "too-fast";
              showToast("Too fast to lift the front - ease off and try again");
            }
          } else {
            host.dataset.launch = "missed";
          }
        }
        /* Power wheelie: a hard enough pull floats the front with no double-tap. Shutting the
           throttle or touching the brake hands it back to the normal, fast drop. */
        const float =
          vert.grounded && input.throttle > 0.9 && input.brake < 0.1 && stoppiePitch < 0.05
            ? powerLift(aNow, s, specNow.topSpeedMps)
            : 0;
        if (float > 0.03 && (powerUp || wheeliePitch < 0.06) && !(wheelieRate > 0.1 && !powerUp)) {
          powerUp = true;
          wheelieWasUp = true;
          wheelieRate += ((float - wheeliePitch) * 16 - wheelieRate * 6.5) * dt;
          wheeliePitch = Math.max(0, wheeliePitch + wheelieRate * dt);
        } else if (wheeliePitch > 0.001 || wheelieRate > 0.001) {
          powerUp = false;
          /* A balancing act, not a pose: see stepWheelie. */
          const w = stepWheelie({ angle: wheeliePitch, rate: wheelieRate }, input.throttle, input.brake, s, capNow, dt);
          wheeliePitch = w.angle;
          wheelieRate = w.rate;
          if (wheeliePitch > WHEELIE_LOOP) {
            startCrash(s, input.steer, "loopout");
            renderer.render(scene, camera);
            return;
          }
          /* Settle only once the lift has stopped rising, so a launch kick is never
             cancelled on a short first frame. */
          if (wheeliePitch <= 0.02 && wheelieRate <= 0.05) {
            if (wheelieWasUp && input.throttle < 0.2) {
              showToast("Front wheel down");
            }
            wheeliePitch = Math.max(0, wheeliePitch);
            wheelieRate = 0;
            wheelieWasUp = false;
          }
        }
        if (wheeliePitch > 0.3) {
          wheelieCur += dt;
        } else if (wheeliePitch <= 0.02) {
          wheelieCur = 0;
        }
        /* ---------------- stoppie: double-tap brake at speed, then keep holding it.
           The rear lifts under the front brake, grows with setup stoppie bias and
           speed, and comes back down when the brake eases. Throttle is ignored for
           drive while raised and cannot set it down; it eases back in after touchdown.
           A plain single S press only brakes and never sets stoppieRef. */
        if (stoppieRef.current) {
          stoppieRef.current = false;
          if (stoppiePitch < 0.05 && wheeliePitch < 0.05 && vert.grounded && !crashing) {
            if (s < 6) {
              host.dataset.stoppieLaunch = "too-slow";
              showToast("Too slow for a stoppie - get up to speed first");
            } else if (input.brake < 0.5) {
              host.dataset.stoppieLaunch = "missed";
              showToast("Hold the brake after the second tap to lift the rear");
            } else {
              stoppieRate += (0.95 + setupNow.stoppie * 0.9) * (0.35 + 0.65 * clampNum((s - 4) / 12, 0, 1));
              stoppieHoldSpeed = s;
              stoppieWasUp = true;
              host.dataset.stoppieLaunch = "up";
            }
          } else {
            host.dataset.stoppieLaunch = "missed";
          }
        }
        if ((stoppiePitch > 0.001 || stoppieRate > 0.001) && wheeliePitch < 0.05) {
          /* The pose lift follows the speed at launch, not the decaying road speed, so
             the rear stays up while the bike rolls on and slows. Throttle is left out of
             the balance on purpose: W cannot drive the bike or push the rear down while
             the trick is held; easing the brake is what sets it down. */
          const spd = clampNum((Math.max(s, stoppieHoldSpeed) - 2) / 8, 0, 1);
          /* Nothing holds the rear up once the bike has stopped: it falls back onto both
             wheels, brake held or not. */
          const rolling = clampNum((s - 0.4) / 2.2, 0, 1);
          const rise = input.brake * (0.85 + setupNow.stoppie * 0.8) * (0.3 + 0.7 * spd) * rolling;
          const drop = (1 - input.brake) * 2.8 + 1.0 - 0.3 * (1 - spd) + (1 - rolling) * 7;
          stoppieRate += (rise - drop - stoppiePitch * 1.1 - stoppieRate * 2.6) * dt;
          stoppiePitch += stoppieRate * dt;
          if (stoppiePitch > 1.15) {
            startCrash(s, input.steer, "endo");
            renderer.render(scene, camera);
            return;
          }
          if (stoppiePitch <= 0.015 && stoppieRate <= 0.05) {
            if (stoppieWasUp) showToast("Rear wheel down");
            stoppiePitch = Math.max(0, stoppiePitch);
            stoppieRate = 0;
            stoppieWasUp = false;
            stoppieHoldSpeed = 0;
          }
        }
        const stoppieAngle = stoppiePitch;
        /* Forward momentum stays intact: stepRide already moved the bike by its own
           speed and slowed it with brake and rolling resistance. Drive torque is
           suppressed while the rear is raised, so W cannot add speed. */
        host.dataset.stoppie = stoppiePitch.toFixed(2);
        host.dataset.stoppieDrive = stoppieDrive.toFixed(3);

        /* Cornering slide: stepRide already moved the rear out by next.slideRad when the
           tyres were loaded past their grip. It is recoverable by design: no crash, no
           reset, no crash sound. The slide shows on the bike and scrubs a little speed. */
        nextSlide = next.slideRad;
        const slideAbs = Math.abs(nextSlide);
        host.dataset.slide = nextSlide.toFixed(3);

        const wheelieAngle = wheeliePitch;
        if (wheelieRef.current) {
          const wEl = wheelieRef.current;
          const wOn = wheeliePitch > 0.05 || wheelieRate > 0.05;
          const sOn = !wOn && stoppiePitch > 0.04;
          wEl.hidden = !(wOn || sOn);
          if (wOn || sOn) {
            if (sOn) {
              wEl.dataset.zone = "stoppie";
              if (wheelieFillRef.current) {
                wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, stoppiePitch / 0.9)).toFixed(3)})`;
              }
              if (wheelieLabelRef.current) wheelieLabelRef.current.textContent = "Stoppie - ease the brake to set it down";
            } else {
              const zone =
                wheeliePitch > 1.04
                  ? "high"
                  : wheeliePitch >= 0.72
                    ? "balanced"
                    : wheelieRate > 0.05
                      ? "rising"
                      : "falling";
              wEl.dataset.zone = zone;
              if (wheelieFillRef.current) {
                wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, wheeliePitch / WHEELIE_LOOP)).toFixed(3)})`;
              }
              if (wheelieLabelRef.current) {
                wheelieLabelRef.current.textContent =
                  zone === "high"
                    ? words.wheelieHigh
                    : zone === "balanced"
                      ? words.wheelieBalanced
                      : zone === "rising"
                        ? words.wheelieRising
                        : words.wheelieFalling;
              }
            }
          }
        }

        /* Collisions: city limit, canal, trees/posts, traffic and buildings. A glancing
           touch deflects and bleeds speed; a harder hit tips or tumbles the bike. */
        const probeX = next.x + fx * 0.55;
        const probeZ = next.z + fz * 0.55;
        const layerHint = vert.y + 0.6;
        const rivalsNear = (x: number, z: number) =>
          rivals.map((q, i) => ({ id: i, kind: "cyclist" as const, ...rivalPose(q) })).flatMap((q) =>
            Math.hypot(q.x - x, q.z - z) > 3
              ? []
              : [{ ...q, yaw: Math.PI / 2 - q.yaw, speed: Math.hypot(q.vx, q.vz), radius: 0.34, halfLen: 0.8 }],
          );
        const collideAt = (nx: number, nz: number, closing: number, kind: CrashKind, label: string) => {
          if (closing < 1.1) return false;
          const glancing = closing < 3.4 || closing < s * 0.55;
          if (glancing && s > 3.5) {
            next.x += nx * 0.24;
            next.z += nz * 0.24;
            next.speedMps = Math.max(0, s * Math.max(0.4, 1 - 0.28 - closing * 0.05));
            invuln = 0.35;
            host.dataset.impact = "glancing";
            showToast(`Glancing blow off the ${label}`);
            return false;
          }
          host.dataset.impact = "hard";
          startCrash(Math.max(2.6, closing), input.steer, kind);
          return true;
        };
        if (isDrag) {
          /* The walls: scrape along at a shallow angle, crash into them at a steep one. */
          const edge = Drag.HALF_WIDTH - 0.55;
          if (Math.abs(next.x) > edge) {
            const into = Math.abs(fx) * s;
            if (invuln <= 0 && into > 5 && fx * next.x > 0) {
              startCrash(Math.min(s, 40), input.steer, "wall");
              renderer.render(scene, camera);
              return;
            }
            next.x = Math.sign(next.x) * edge;
            next.yaw *= 0.9;
            next.speedMps *= Math.max(0, 1 - dt * 0.6);
          }
          if (next.z > 120) next.z = 120;
        }
        if (invuln <= 0) {
          if (s > 1.2 && world.outOfBounds(probeX, probeZ)) {
            startCrash(s, input.steer, "boundary");
            renderer.render(scene, camera);
            return;
          }
          if (s > 1.2 && world.inWater(probeX, probeZ, layerHint)) {
            startCrash(s, input.steer, "water");
            renderer.render(scene, camera);
            return;
          }
          if (s > 0.6) {
            /* Static obstacles: trees, rocks and lamp posts, none of them down in a tunnel. */
            for (const o of vert.y < -1.6 ? [] : world.obstaclesNear(probeX, probeZ, 1.4)) {
              if (o.h !== undefined && vert.y > o.h + 0.5) continue;
              const ox = probeX - o.x;
              const oz = probeZ - o.z;
              const od = Math.hypot(ox, oz) || 1;
              if (od > 0.45 + o.r) continue;
              const nx = ox / od;
              const nz = oz / od;
              const closing = -(fx * nx + fz * nz) * s;
              /* A tree or post stops the bike head-on; a shallow clip only deflects it. */
              if (collideAt(nx, nz, closing, "tree", o.kind === "tree" ? "tree" : isCourse ? "barrier" : "post")) {
                renderer.render(scene, camera);
                return;
              }
              break;
            }
            /* Moving traffic: cars and other bikes, a capsule along their heading. */
            {
              for (const v of isCourse ? rivalsNear(probeX, probeZ) : world.trafficNear(probeX, probeZ, 6)) {
                if (isCourse && Math.abs(v.y - vert.y) > 1.1) continue;
                if (Math.abs(v.y - vert.y) > 2.2) continue;
                const cs = Math.cos(v.yaw);
                const sn = Math.sin(v.yaw);
                const rel = Math.max(-v.halfLen, Math.min(v.halfLen, (probeX - v.x) * cs + (probeZ - v.z) * sn));
                const qx = v.x + cs * rel;
                const qz = v.z + sn * rel;
                const ox = probeX - qx;
                const oz = probeZ - qz;
                const od = Math.hypot(ox, oz) || 1;
                if (od > 0.42 + v.radius) continue;
                const nx = ox / od;
                const nz = oz / od;
                const closing = -((fx * s - v.vx) * nx + (fz * s - v.vz) * nz);
                if (closing > 3) {
                  if (isCourse) knockDown(rivals[v.id]);
                  else world.knock?.(v.id);
                }
                if (collideAt(nx, nz, closing, "car", isCourse ? words.riderWord : v.kind === "car" ? "car" : "bike")) {
                  renderer.render(scene, camera);
                  return;
                }
                break;
              }
            }
          }
          if (s > 1.2 && world.collides(probeX, probeZ, 0.42, layerHint)) {
            startCrash(s, input.steer, "impact");
            renderer.render(scene, camera);
            return;
          }
        }

        const from = { x: state.x, z: state.z };
        /* Shoulder to shoulder with another racer: both give way a little instead of merging. */
        for (const q of rivals) {
          const at = rivalPose(q);
          const gx = next.x - at.x;
          const gz = next.z - at.z;
          const gap = Math.hypot(gx, gz);
          if (gap > 0.95 || gap < 0.01 || Math.abs(at.y - vert.y) > 1.1) continue;
          const push = (0.95 - gap) * 0.5;
          next.x += (gx / gap) * push;
          next.z += (gz / gap) * push;
          q.d -= Math.sign(gx * Math.cos(at.yaw) + gz * Math.sin(at.yaw)) * push;
        }
        /* Faces too steep to climb: ramp backs and sides, tunnel walls. Hit one square and the bike crashes; brush it and the bike slides along. */
        const heightHere = (x: number, z: number) => world.heightAt(x, z, vert.y + 0.6);
        const wall = s > 0.4 ? wallAhead(from, fx, fz, s * dt + 0.45, vert.y, heightHere) : null;
        if (wall) {
          const closing = -(fx * wall.nx + fz * wall.nz) * s;
          if (invuln <= 0 && closing > 3.4 && closing > s * 0.5) {
            host.dataset.impact = "hard";
            startCrash(closing, input.steer, "wall");
            renderer.render(scene, camera);
            return;
          }
          const along = -fx * wall.nz + fz * wall.nx;
          const slide = along * s * dt;
          next.x = from.x - wall.nz * slide + wall.nx * 0.02;
          next.z = from.z + wall.nx * slide + wall.nz * 0.02;
          if (heightHere(next.x, next.z) - vert.y > 0.5) {
            next.x = from.x;
            next.z = from.z;
          }
          next.speedMps = Math.min(s, Math.abs(along) * s * (1 - 1.2 * dt));
        }
        Object.assign(state, next);
        if (isCourse) runCourse(dt);
        if (isDrag) runDrag(dt);
        traveled += s * dt;
        safeClock += dt;
        const nextSurface = world.surfaceAt(next.x, next.z, layerHint);
        if (safeClock > 0.6 && s > 0.5 && nextSurface === "road" && vert.y < 3.4) {
          safeClock = 0;
          safe = { x: next.x, z: next.z, yaw: next.yaw };
          safeHintY = vert.y + 0.6;
        }

        /* Terrain: follow sidewalks, dirt mounds and ramp faces; launch from the real
           slope at the lip, then land. */
        const wasUp = !vert.grounded;
        const vr = isCourse ? driveCourse(from, state, vert, dt) : rideGround(from, state, vert, heightHere, dt, next.speedMps);
        vert = vr.state;
        const groundY = world.heightAt(next.x, next.z, vert.y + 0.6);
        const slope = groundPitch(next.x, next.z, fx, fz, heightHere);
        if (vert.grounded) {
          if (wasUp && vr.landing > 0) {
            const how = judgeLanding(tip.angle, slope, vr.landing, specNow.suspension?.landing);
            if (how !== "ok" && invuln <= 0) {
              startCrash(s, input.steer, how === "nosedive" ? "nosedive" : how === "hard" ? "hard" : "flipped");
              renderer.render(scene, camera);
              return;
            }
          }
          if (vr.landing > 0) state.speedMps = Math.max(0, state.speedMps - landingScrub(vr.landing, specNow.suspension));
          const angle = tip.angle + (slope - tip.angle) * Math.min(1, dt * 16);
          tip = { angle, rate: clampNum((angle - tip.angle) / Math.max(dt, 1e-3), -1.6, 1.6) };
        } else {
          /* A wheelie carried off a lip becomes part of the tumble in the air. */
          if (wheeliePitch > 0) {
            tip = { angle: tip.angle + wheeliePitch, rate: tip.rate + wheelieRate };
            wheeliePitch = 0;
            wheelieRate = 0;
          }
          tip = stepTip(tip, input.throttle, input.brake, vert.vy, s, dt);
        }
        host.dataset.tip = tip.angle.toFixed(2);
        if (vr.landing > 0) audio.landing(vr.landing);
        const surface = world.surfaceAt(next.x, next.z, layerHint);

        /* Burnout: brake held with the throttle open at a standstill. The bike stays put,
           the rear tyre spins up, smoke puffs rise and a dark rubber patch grows under it.
           Releasing either control ends it. */
        burnoutNow =
          !crashing &&
          vert.grounded &&
          wheeliePitch < 0.05 &&
          stoppiePitch < 0.05 &&
          input.throttle > 0.7 &&
          input.brake > 0.7 &&
          s < 2.5;
        host.dataset.burnout = burnoutNow ? "1" : "0";

        /* One skid event drives BOTH the rubber trail and the quiet screech, so they
           always agree: a hard brake lock at speed on pavement, a burnout patch, or the
           recoverable cornering slide as the rear tyre scrubs sideways. */
        const skidding =
          !crashing &&
          !burnoutNow &&
          input.brake > 0.6 &&
          input.throttle < 0.5 &&
          s > 2.5 &&
          vert.grounded &&
          wheeliePitch < 0.05 &&
          stoppiePitch < 0.05;
        const slideSkid = !crashing && !burnoutNow && vert.grounded && slideAbs > 0.04 && s > 4 ? Math.min(0.6, slideAbs * 1.6) : 0;
        const skidTrail = skidding || burnoutNow || slideSkid > 0;
        const skidStrength = burnoutNow ? 0.8 : skidding ? Math.min(1, 0.45 + s / 22) : slideSkid;
        /* Rubber screeches on pavement; on sand and grass it only hisses. */
        audio.setSkid(skidTrail ? skidStrength * (surface === "road" ? 1 : 0.25) : 0);
        host.dataset.skid = skidTrail ? "1" : "0";
        host.dataset.skidAudioStarts = String(audio.skidStarts);
        host.dataset.skids = String(skidUsed);
        if (burnoutNow) {
          puffClock -= dt;
          if (puffClock <= 0) {
            puffClock = 0.045;
            spawnPuff(next.x - fx * 0.46, groundY, next.z - fz * 0.46, fx, fz, surface);
          }
          const jitter = 0.012;
          rearWheel.rotation.z = wheelSpin + Math.sin(elapsed * 90) * jitter;
        }
        stepPuffs(dt);

        /* Bike transform. A stoppie pivots about the front contact patch: the pitch
           rotates about the rear axle pivot, so lift and shift the root to keep the
           front wheel planted on the road. */
        const feel = specNow.suspension;
        let sinkF = 0;
        let sinkR = 0;
        if (feel && dt > 0) {
          /* Braking dives the fork, drive squats the shock, and every bump or landing hits both. */
          pull += (clampNum((s - lastSpeed) / dt / 10, -1.2, 1.2) - pull) * Math.min(1, dt * 10);
          const hit = vert.grounded ? clampNum((vert.vy - lastVy) * 0.9 + vr.landing * 1.1, -4, 12) : 0;
          const onF = vert.grounded && wheeliePitch < 0.04 && stoppiePitch < 1;
          const onR = vert.grounded && stoppiePitch < 0.04;
          fork = stepShock(fork, onF ? 0.24 + Math.max(0, -pull) * 0.5 - Math.max(0, pull) * 0.16 + stoppieAngle * 0.3 : 0, onF ? hit : 0, feel, dt);
          shock = stepShock(shock, onR ? 0.24 + Math.max(0, pull) * 0.4 - Math.max(0, -pull) * 0.14 + wheelieAngle * 0.35 : 0, onR ? hit : 0, feel, dt);
          if (built.setSuspension(fork.x * feel.front, shock.x * feel.rear)) {
            sinkF = fork.x * feel.front * 0.905;
            sinkR = shock.x * feel.rear;
          }
          host.dataset.shock = `${fork.x.toFixed(2)},${shock.x.toFixed(2)}`;
        }
        lastSpeed = s;
        lastVy = vert.vy;
        const stLift = WHEELBASE * Math.sin(stoppieAngle);
        const stBack = WHEELBASE * (1 - Math.cos(stoppieAngle));
        bikeRoot.position.set(
          next.x - fx * (REAR_ABS + stBack),
          vert.y + 0.02 + stLift - sinkR,
          next.z - fz * (REAR_ABS + stBack),
        );
        bikeRoot.rotation.set(0, -next.yaw, 0);
        pitchNode.rotation.x =
          wheelieAngle - stoppieAngle + tip.angle + Math.atan2(sinkR - sinkF, WHEELBASE);
        tilt.rotation.z = next.leanRad;
        tilt.rotation.y = -next.headingRad * 0.5 - nextSlide * 0.55;
        /* A locked wheel does not turn. */
        wheelSpin -= ((burnoutNow ? 36 : skidding ? 0 : s) * dt) / WHEEL_R;
        frontSpin -= (s * dt) / WHEEL_R;
        rearWheel.rotation.z = wheelSpin;
        frontWheel.rotation.z = frontSpin;
        /* In a slide the front wheel stays pointed where the bike is actually going. */
        frontSteer.rotation.y = clampNum(input.steer * 0.32 - nextSlide * 0.7, -0.62, 0.62);
        /* The mark goes down where the rear tyre really is, swung-out tail included. */
        if (skidTrail) {
          bikeRoot.updateMatrixWorld(true);
          rearWheel.getWorldPosition(rearSpot);
          const wide = 0.055 + 0.13 * Math.abs(Math.sin(nextSlide));
          const shake = burnoutNow ? (Math.random() - 0.5) * 0.3 : 0;
          addSkidMark(rearSpot.x + shake, rearSpot.z + shake * 0.6, vert.y + 0.6, wide, skidStrength, surface);
          host.dataset.skids = String(skidUsed);
          if (!burnoutNow && surface !== "road" && s > 4) {
            puffClock -= dt;
            if (puffClock <= 0) {
              puffClock = 0.05;
              spawnPuff(rearSpot.x, groundY, rearSpot.z, fx, fz, surface);
            }
          }
        } else skidHasLast = false;

        /* Chunk streaming around the bike. */
        world.update(next.x, next.z, elapsed);
        host.dataset.chunks = String(world.activeChunks);
        host.dataset.pos = `${Math.round(next.x)},${Math.round(next.z)}`;
        host.dataset.yaw = next.yaw.toFixed(3);
        host.dataset.speed = s.toFixed(2);
        host.dataset.surface = surface;
        host.dataset.air = vert.grounded ? "0" : "1";
        host.dataset.traffic = `${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
        host.dataset.wheelie = wheeliePitch.toFixed(2);
        host.dataset.wheelieCap = capNow.toFixed(2);
        host.dataset.speedOverride = sb.speedMph === null ? "saved" : String(sb.speedMph);
        host.dataset.torqueOverride = String(sb.torqueScale);
        host.dataset.time = sb.time;
        host.dataset.density = String(sb.density);

        /* Sandbox: daylight looks, headlamp and traffic density. */
        if (sb.density !== appliedDensity) {
          appliedDensity = sb.density;
          world.setTrafficDensity(sb.density);
        }
        const day = sb.time === "day";
        if (day !== appliedDay) {
          appliedDay = day;
          hemi.intensity = 1.75;
          sun.intensity = day ? 3.2 : 1.85;
          sun.color.setHex(day ? 0xfff0d9 : 0xffffff);
          scene.background = new T.Color(day ? 0x7fa8cc : 0x0a1016);
          scene.fog = new T.Fog(day ? 0x8fb2d2 : 0x0a1016, day ? 160 : 125, day ? 415 : 395);
          world.setDaylight(day);
        }
        headLight.position.set(next.x + fx * 3.4, vert.y + 1.35, next.z + fz * 3.4);
        headLight.intensity = day ? 0 : 1.6;
        headBeam.position.set(next.x + fx * 0.9, vert.y + 1.25, next.z + fz * 0.9);
        headBeam.target.position.set(next.x + fx * 13, vert.y, next.z + fz * 13);
        headBeam.intensity = day ? 0 : 230 * beam.power;

        /* Audio follows throttle, load, surface and air state. */
        audio.update({
          dt,
          speed: s,
          topSpeed: specNow.topSpeedMps,
          throttle: input.throttle,
          brake: input.brake,
          surface,
          wheelie: wheeliePitch > 0.12,
          airborne: !vert.grounded,
          paused: false,
          slip: burnoutNow ? 1 : 0,
        });

        /* Speed effects: streaks and a small dynamic FOV ease in with speed, and stop
           under reduced motion or when the rider turns effects off. */
        const mph = mphOf(s);
        const fxOn = effectsRef.current && !prefersStill();
        /* Wind streak level for the camera-view overlay: scales with speed, stays off
           under reduced motion or when effects are off, and leaves the view centre clear. */
        const windLevel = fxOn
          ? clampNum(Math.max(0, (mph - 12) / 14) * 0.35 + Math.max(0, (mph - 30) / 16) * 0.45 + Math.max(0, (mph - 55) / 45) * 0.3, 0, 1)
          : 0;
        setWind(windLevel);
        /* The view widens from walking pace up, so 20-30 mph already rushes past. */
        const fovBoost = fxOn ? 11 * clampNum((mph - 6) / 26, 0, 1) + 5 * clampNum((mph - 40) / 30, 0, 1) : 0;
        const fovTarget = (cameraRef.current === "first" ? 70 : 62) + fovBoost * (cameraRef.current === "first" ? 0.6 : 1);
        if (Math.abs(camera.fov - fovTarget) > 0.02) {
          camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3.2);
          camera.updateProjectionMatrix();
        }
        host.dataset.fov = camera.fov.toFixed(1);
        host.dataset.streaks = windLevel > 0.03 ? "1" : "0";
        host.dataset.fx = fxOn ? "on" : "off";

        /* Camera: third person by default, optional first person (no rider avatar). */
        const speedFactor = Math.min(1, s / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        if (cameraRef.current === "first") {
          /* The rider's head. It hangs off the bike, so the bars stay in view through every
             lean, wheelie and stoppie, and it moves with the trick: back over the seat as
             the front comes up, forward over the bars as the rear does. */
          const pitch = wheelieAngle - stoppieAngle + tip.angle;
          fpPitch += (pitch - fpPitch) * (still ? 1 : Math.min(1, dt * 9));
          const back = clampNum(fpPitch, 0, 1);
          const over = clampNum(-fpPitch, 0, 1);
          bikeRoot.updateMatrixWorld(true);
          fpBar.set(0, 1.09, -0.33);
          tilt.localToWorld(fpBar);
          camDesired.set(0, 1.52 - back * 0.1 + over * 0.12, (camera.aspect < 0.8 ? 0.52 : 0.36) + back * 0.3 - over * 0.24);
          tilt.localToWorld(camDesired);
          camDesired.y = Math.max(camDesired.y + bob, vert.y + 0.7);
          const fpSafe = pushOut(
            clampNum(camDesired.x, -bound, bound),
            clampNum(camDesired.z, -bound, bound),
            0.2,
          );
          camDesired.x = fpSafe.x;
          camDesired.z = fpSafe.z;
          /* Look a set angle above the bars, so they always sit low in the picture. */
          const reach = Math.max(0.12, (fpBar.x - camDesired.x) * fx + (fpBar.z - camDesired.z) * fz);
          const gaze = clampNum(Math.atan2(fpBar.y - camDesired.y, reach) + 0.42 - back * 0.3 + over * 0.12, -1.1, 0.75);
          camTarget.set(
            camDesired.x + fx * 10 * Math.cos(gaze),
            camDesired.y + 10 * Math.sin(gaze),
            camDesired.z + fz * 10 * Math.cos(gaze),
          );
          camera.position.copy(camDesired);
          host.dataset.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          host.dataset.camClip = "0";
          host.dataset.gaze = gaze.toFixed(2);
          camera.up.set(0, 1, 0);
          camera.lookAt(camTarget);
          if (!still) camera.rotateZ(next.leanRad * 0.4);
          camInit = false;
        } else {
          /* Third person: wheel zoom and right-drag orbit around the bike. */
          camZoom += (camZoomTarget - camZoom) * Math.min(1, dt * 9);
          orbitYaw += (orbitYawTarget - orbitYaw) * Math.min(1, dt * 10);
          orbitPitch += (orbitPitchTarget - orbitPitch) * Math.min(1, dt * 10);
          const dist = 4.5 * camZoom;
          const ang = next.yaw + orbitYaw;
          const ox = Math.sin(ang);
          const oz = -Math.cos(ang);
          const horiz = dist * Math.cos(orbitPitch);
          const targetY = vert.y + 1.0 + wheelieAngle * 0.5;
          camDesired.set(next.x - ox * horiz, targetY + dist * Math.sin(orbitPitch), next.z - oz * horiz);
          /* Never dip below the ground or into the bike. */
          const floor = world.heightAt(camDesired.x, camDesired.z, vert.y + 0.8) + 0.45;
          if (camDesired.y < floor) camDesired.y = floor;
          camTarget.set(next.x + fx * 1.4, targetY, next.z + fz * 1.4);
          if (!camInit) {
            camPos.copy(camDesired);
            camLook.copy(camTarget);
            camInit = true;
          } else {
            /* Past city speeds the camera is carried along, or it would be left behind. */
            const carry = clampNum((s - 14) / 30, 0, 0.94) * s * dt;
            camPos.x += fx * carry;
            camPos.z += fz * carry;
            camLook.x += fx * carry;
            camLook.z += fz * carry;
            camPos.lerp(camDesired, 1 - Math.exp(-dt * 11));
            camLook.lerp(camTarget, 1 - Math.exp(-dt * 13));
          }
          camera.position.copy(camPos);
          /* Keep the camera outside building walls: clip the view point toward the bike. */
          const wantX = clampNum(camPos.x, -bound, bound);
          const wantZ = clampNum(camPos.z, -bound, bound);
          const tClear = clearT(next.x, next.z, wantX, wantZ, 0.4);
          const camSafe = pushOut(next.x + (wantX - next.x) * tClear, next.z + (wantZ - next.z) * tClear, 0.4);
          camera.position.set(camSafe.x, camPos.y, camSafe.z);
          if (inCity) keepCameraInTunnel(next.x, next.z, vert.y, camera.position);
          host.dataset.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          host.dataset.camClip = tClear < 0.999 ? "1" : "0";
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          if (!still) camera.rotateZ(-next.leanRad * 0.08);
          host.dataset.zoom = camZoom.toFixed(2);
          host.dataset.orbit = orbitYaw.toFixed(2);
        }

        if (speedRef.current) speedRef.current.textContent = String(Math.round(mphOf(s)));

        /* Objective checks. */
        if (missions) {
          for (const e of missions.step({
            dt,
            x: next.x,
            y: vert.y,
            z: next.z,
            speed: s,
            wheelie: wheeliePitch > 0.3,
            stoppie: stoppiePitch > 0.12,
            slide: s > 3 && Math.abs(next.slideRad) > 0.12,
            air: !vert.grounded,
          }))
            onMission(e);
          pickups?.update(missions, next.x, next.z, elapsed);
          const to = missions.target();
          if (to && arrowRef.current && wayRef.current) {
            const far = Math.hypot(to.x - next.x, to.z - next.z);
            arrowRef.current.style.transform = `rotate(${Math.atan2(to.x - next.x, next.z - to.z) - next.yaw}rad)`;
            wayRef.current.textContent = `${Math.round(far)} m`;
          }
        }

        /* HUD updates, throttled so the 3D loop never re-renders React every frame. */
        hudClock += dt;
        if (hudClock > 0.15) {
          hudClock = 0;
          if (missions) {
            const job = missions.job();
            setHud({
              goals: missions.objectives(),
              job: job && { run: job.phase === "run", name: missions.target()?.name ?? "", pay: job.pay, left: Math.max(0, Math.ceil(job.left)) },
            });
          }
          setTraffic({ ...world.trafficCounts });
        }
        renderer.render(scene, camera);
      };

      raf = requestAnimationFrame(tick);

      cleanup = () => {
        if (rideTestOn) delete (window as unknown as { __rideTest?: unknown }).__rideTest;
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        host.removeEventListener("wheel", onWheel);
        host.removeEventListener("contextmenu", onContextMenu);
        host.removeEventListener("pointerdown", onOrbitDown);
        host.removeEventListener("pointermove", onOrbitMove);
        host.removeEventListener("pointerup", onOrbitUp);
        host.removeEventListener("pointercancel", onOrbitUp);
        host.removeEventListener("pointerleave", onOrbitUp);
        audio.dispose();
        audioRef.current = null;
        pickups?.dispose();
        world.dispose();
        built.dispose();
        skidMat.dispose();
        rivalMeshes?.dispose();
        foeBike?.dispose();
        smokeGeo.dispose();
        smokeMat.dispose();
        smokeTex?.dispose();
        for (const m of new Set(gameMats.values())) m.dispose();
        gameMats.clear();
        scene.traverse((obj) => {
          const mesh = obj as Mesh;
          if (mesh.geometry) mesh.geometry.dispose?.();
        });
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          /* context already gone */
        }
        if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      };
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [showToast, choices, isCourse, isDrag, words, clampSandboxSpeed, clampSandboxTorquePct]);

  const hold = (key: keyof Touch) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* not fatal */
      }
      touchRef.current[key] = true;
      if (key === "throttle") noteThrottleTap();
      if (key === "brake") noteBrakeTap();
    },
    onPointerUp: () => {
      touchRef.current[key] = false;
    },
    onPointerCancel: () => {
      touchRef.current[key] = false;
    },
    onLostPointerCapture: () => {
      touchRef.current[key] = false;
    },
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  });

  const optionsDirty = cameraMode !== "third" || brakeSetup !== "balanced" || muted || !effects;

  return (
    <div
      className="ride-root"
      ref={rootRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Ride your setup: ${spec.motorLabel}`}
    >
      <div className="ride-stage" ref={hostRef} />

      {webgl === "off" ? (
        <div className="ride-fallback" role="alert">
          <h2>Ride Your Setup needs WebGL</h2>
          <p>
            This browser or device has WebGL turned off, so the 3D ride cannot start. Your build is
            unchanged.
          </p>
          <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
            Back to the build
          </button>
        </div>
      ) : !ready ? (
        <div className="ride-loading" role="status" aria-live="polite">
          <div className="ride-loading-card">
            <span className="ride-loading-spinner" aria-hidden="true" />
            <strong>{isCourse ? words.loadingTitle : isDrag ? words.dragLoading : "Building the city…"}</strong>
            <span>{isCourse ? words.loadingBody : isDrag ? words.dragLoadingBody : "Streets, traffic and your bike are loading."}</span>
          </div>
        </div>
      ) : (
        <>
          <div className="ride-hud ride-hud-top">
            <div className="ride-hud-left">
              <div className="ride-card ride-build">
                <strong>{spec.motorLabel}</strong>
                <span className="ride-lab-top">
                  {spec.topSpeedMph.toFixed(1)}
                  {words.topSpeedTail}
                </span>
                <details className="ride-details">
                  <summary>{words.detailsCta}</summary>
                  <span>{spec.controllerLabel}</span>
                  <span>{spec.packLabel}</span>
                  <span>{spec.weightLb} lb rider</span>
                  {isCourse || isDrag ? null : (
                    <span className="ride-city" aria-live="off">
                      City: {traffic.cars} cars, {traffic.cyclists} bikes
                    </span>
                  )}
                  <span className="ride-credit">
                    Bike model:{" "}
                    <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
                      &ldquo;Electric off-road dirt bike&rdquo; by Macai140
                    </a>
                    , CC BY 4.0. Split, simplified, recolored, new running gear.
                  </span>
                </details>
              </div>
              {isCourse || isDrag ? null : (
                <div className="ride-objectives" aria-label={words.city.goalsTitle}>
                  <span className="ride-obj-head">
                    {words.city.goalsTitle}
                    <b className="ride-coins">
                      <i aria-hidden="true" />
                      {wallet.unlimited ? "∞" : wallet.coins.toLocaleString("en-US")}
                    </b>
                  </span>
                  <ul className="ride-obj-list">
                    {hud.goals.map((o) => (
                      <li key={o.id} className="ride-obj">
                        <span className="ride-obj-title">{words.city.goals[o.kind]}</span>
                        <span className="ride-obj-value">
                          {goalNumber(o.kind, o.value)} / {goalNumber(o.kind, o.goal)}
                          {words.city.units[o.kind]}
                        </span>
                        <span className="ride-obj-bar" aria-hidden="true">
                          <i style={{ transform: `scaleX(${Math.min(1, o.value / o.goal)})` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <div className="ride-actions">
              <button
                type="button"
                className="ride-btn"
                onClick={togglePause}
                aria-pressed={paused}
                aria-label={paused ? "Resume ride" : "Pause ride"}
              >
                {paused ? "Resume" : "Pause"}
              </button>
              <button
                type="button"
                className="ride-btn"
                onClick={() => {
                  setSandboxOpen(false);
                  setOptionsOpen((v) => !v);
                }}
                aria-expanded={optionsOpen}
                aria-controls="ride-options"
              >
                Options{optionsDirty ? <i className="ride-dot" aria-label="changed" /> : null}
              </button>
              {isDrag ? (
                <button type="button" className="ride-btn ride-btn-go" onClick={() => (restartRef.current = true)}>
                  {words.dragCta}
                </button>
              ) : null}
              {isCourse ? (
                <button type="button" className="ride-btn" onClick={() => (restartRef.current = true)}>
                  {words.restartCta}
                </button>
              ) : (
                <button
                  type="button"
                  className="ride-btn"
                  onClick={() => {
                    setOptionsOpen(false);
                    setSandboxOpen((v) => !v);
                  }}
                  aria-expanded={sandboxOpen}
                  aria-controls="ride-sandbox"
                >
                  Sandbox{sandboxDirty ? <i className="ride-dot" aria-label="changed" /> : null}
                </button>
              )}
              <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                Exit ride
              </button>
            </div>
          </div>

          {optionsOpen && (
            <div className="ride-sandbox ride-options" id="ride-options" role="group" aria-label="Ride options">
              <div className="ride-sandbox-head">
                <strong>Options</strong>
                <span>Camera, brakes, sound and world. Nothing here changes your saved build.</span>
                <button type="button" className="ride-btn ride-side-close" aria-label={words.options.close} onClick={() => setOptionsOpen(false)}>
                  ×
                </button>
              </div>
              <Drawer title={words.options.ride} open>
              <label className="ride-select-row">
                <span>Camera view</span>
                <select
                  className="ride-select"
                  value={cameraMode}
                  onChange={(e) => setCameraMode(e.target.value as "third" | "first")}
                >
                  <option value="third">Third person</option>
                  <option value="first">First person</option>
                </select>
              </label>
              <label className="ride-select-row">
                <span>Brakes</span>
                <select
                  className="ride-select"
                  value={brakeSetup}
                  onChange={(e) => setBrakeSetup(e.target.value as BrakeSetup)}
                  aria-label="Brake setup"
                >
                  {BRAKE_SETUP_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {BRAKE_SETUPS[id].label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="ride-select-note">{BRAKE_SETUPS[brakeSetup].blurb}</p>
              </Drawer>
              <Drawer title={words.options.world} value={sandbox.time === "day" ? "Day" : "Night"}>
              <label className="ride-select-row">
                <span>Time of day</span>
                <select
                  className="ride-select"
                  value={sandbox.time}
                  onChange={(e) => setSandbox((v) => ({ ...v, time: e.target.value as TimeOfDay }))}
                >
                  <option value="night">Night</option>
                  <option value="day">Day</option>
                </select>
              </label>
              {isCourse || isDrag ? null : <label className="ride-select-row">
                <span>Traffic</span>
                <select
                  className="ride-select"
                  value={String(sandbox.density)}
                  onChange={(e) => setSandbox((v) => ({ ...v, density: Number(e.target.value) }))}
                >
                  <option value="0">Off</option>
                  <option value="0.5">Low</option>
                  <option value="1">Normal</option>
                </select>
              </label>}
              </Drawer>
              <Drawer title={words.options.feel}>
              <div className="ride-select-row">
                <span id="ride-sound">Sound</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-sound" aria-checked={!muted} onClick={toggleMute} />
              </div>
              <div className="ride-select-row">
                <span id="ride-fx">Speed effects</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-fx" aria-checked={effects} onClick={toggleEffects} />
              </div>
              </Drawer>
              <button type="button" className="ride-btn ride-sandbox-reset" onClick={onMaps}>
                {words.mapsCta}
              </button>
            </div>
          )}

          {!isCourse && sandboxOpen && (
            <div className="ride-sandbox" id="ride-sandbox" role="group" aria-label="Sandbox settings (game only)">
              <div className="ride-sandbox-head">
                <strong>Sandbox</strong>
                <span>Game-only overrides. Your saved build is not changed.</span>
                <button type="button" className="ride-btn ride-side-close" aria-label={words.options.close} onClick={() => setSandboxOpen(false)}>
                  ×
                </button>
              </div>
              <label className="ride-sandbox-row">
                <span>
                  Top speed{" "}
                  <b>
                    {sandbox.speedMph === null
                      ? `Saved build (${spec.topSpeedMph.toFixed(0)} mph)`
                      : `${clampSandboxSpeed(sandbox.speedMph)} mph`}
                  </b>
                </span>
                <input
                  type="range"
                  min={SANDBOX_SPEED_MIN}
                  max={caps.mph}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label={`Sandbox top speed in mph, up to ${caps.mph}`}
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_SPEED_MIN}
                  max={caps.mph}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label={`Sandbox top speed in mph, typed value, 10 to ${caps.mph}`}
                />
              </label>
              <label className="ride-sandbox-row">
                <span>
                  Torque{" "}
                  <b>
                    {Math.round(clampSandboxTorquePct(sandbox.torqueScale * 100))}%
                  </b>{" "}
                  <small className="muted">100% = selected build baseline</small>
                </span>
                <input
                  type="range"
                  min={SANDBOX_TORQUE_MIN_PCT}
                  max={caps.torque}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label={`Sandbox torque percent of the build baseline, up to ${caps.torque}%`}
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_TORQUE_MIN_PCT}
                  max={caps.torque}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label={`Sandbox torque percent, typed value, 10 to ${caps.torque}`}
                />
              </label>
              {isDrag ? (
                <>
                  <label className="ride-select-row">
                    <span>{words.dragDistance}</span>
                    <select className="ride-select" value={distance} onChange={(e) => setDistance(e.target.value as Drag.DistanceId)}>
                      {Drag.DISTANCES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {words.dragDistances[d.id]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="ride-select-row">
                    <span id="ride-foe">{words.dragOpponent}</span>
                    <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-foe" aria-checked={opponent} onClick={() => setOpponent((v) => !v)} />
                  </div>
                  <p className="ride-select-note">{words.dragOpponentNote}</p>
                </>
              ) : null}
              {isDrag ? (
                <button
                  type="button"
                  className="ride-btn ride-btn-go"
                  onClick={() => {
                    setSandboxOpen(false);
                    restartRef.current = true;
                  }}
                >
                  {words.dragCta}
                </button>
              ) : null}
              <button
                type="button"
                className="ride-btn ride-sandbox-reset"
                onClick={() => setSandbox(isDrag ? { ...SANDBOX_DEFAULT, time: "day" } : SANDBOX_DEFAULT)}
                disabled={!sandboxDirty}
              >
                Reset to saved build
              </button>
            </div>
          )}

          <div className="ride-speed" aria-label="Current speed">
            <span className="ride-speed-num" ref={speedRef}>
              0
            </span>
            <span className="ride-speed-unit">mph</span>
            <span className="ride-speed-top">
              of {(sandbox.speedMph ?? Math.round(spec.topSpeedMph)).toString()} mph{" "}
              {sandbox.speedMph !== null ? "sandbox top speed" : "lab top speed"}
            </span>
          </div>

          <div className="ride-wheelie" ref={wheelieRef} hidden aria-hidden="true">
            <span className="ride-wheelie-label" ref={wheelieLabelRef}>
              Coming up
            </span>
            <span className="ride-wheelie-track">
              <i className="ride-wheelie-fill" ref={wheelieFillRef} />
            </span>
          </div>

          {isCourse && (
            <div className="ride-clock" role="timer" aria-label={words.clockLabel}>
              <b ref={clockRef}>0.00</b>
              <span className="ride-place">
                {words.placeLabel} <strong ref={placeRef}>{`1/${RIVALS + 1}`}</strong>
              </span>
              <span>
                {words.gateBefore}
                {Math.min(course.gate + (course.gate < GATES.length ? 1 : 0), GATES.length)}/{GATES.length}
              </span>
            </div>
          )}
          {hud.job && (
            <div className={`ride-job${hud.job.run ? " is-run" : ""}`} aria-label={words.city.jobLabel}>
              <i className="ride-job-arrow" ref={arrowRef} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M12 2 20 21 12 16.5 4 21z" fill="currentColor" />
                </svg>
              </i>
              <span>
                {hud.job.run ? words.city.dropAt : words.city.pickAt}
                <strong>{hud.job.name}</strong>
              </span>
              <span className="ride-job-meta">
                <b ref={wayRef} />
                {hud.job.run ? <b className={hud.job.left <= 10 ? "is-low" : undefined}>{hud.job.left} s</b> : null}
                <span className="ride-coins">
                  <i aria-hidden="true" />+{hud.job.pay}
                </span>
              </span>
            </div>
          )}
          {isDrag && (
            <div className="ride-clock" role="timer" aria-label={words.dragClock} hidden={drag.phase === "free"}>
              <b ref={clockRef}>0.00</b>
              <span>{words.dragDistances[distance]}</span>
              <span ref={gapRef} />
            </div>
          )}
          {isDrag && drag.count > 0 && (
            <div className="ride-count" key={`d${drag.count}`} role="status">
              {drag.count}
            </div>
          )}
          {drag.result && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>
                  {!drag.result.rival
                    ? words.resultTitle
                    : drag.result.rival.time === null || drag.result.time < drag.result.rival.time
                      ? words.dragWon
                      : words.dragLost}
                </h2>
                <p className="ride-result-time">{clockOf(drag.result.time)}</p>
                <p>
                  {words.dragTrapBefore}
                  <b>{Math.round(drag.result.trapMph)} mph</b>.
                  {drag.result.rival ? (
                    <>
                      {" "}
                      {words.dragFoeBefore}
                      {drag.result.rival.topMph} mph{" "}
                      {drag.result.rival.time === null ? words.dragFoeOut : `${words.dragFoeTime}${clockOf(drag.result.rival.time)}.`}
                    </>
                  ) : null}
                </p>
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => (restartRef.current = true)}>
                    {words.dragAgain}
                  </button>
                  <button type="button" className="ride-btn" onClick={() => setDrag({ phase: "free", count: 0, result: null })}>
                    {words.dragFree}
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                </div>
              </div>
            </div>
          )}
          {isCourse && course.count > 0 && (
            <div className="ride-count" key={course.count} role="status">
              {course.count}
            </div>
          )}
          {course.result && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>{course.result.record ? words.recordTitle : words.resultTitle}</h2>
                <p className="ride-result-time">{clockOf(course.result.time)}</p>
                <p>
                  {words.finishedBefore}
                  <b>{words.places[course.result.place - 1]}</b>
                  {words.finishedAfter} {words.bestBefore}
                  {clockOf(course.result.best)}.
                </p>
                <Board open />
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => (restartRef.current = true)}>
                    {words.againCta}
                  </button>
                  <button type="button" className="ride-btn" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    {words.backCta}
                  </button>
                </div>
              </div>
            </div>
          )}

          {crash && (
            <div className="ride-crash" role="status">
              <strong>{crash}</strong>
              <span>{isCourse ? words.respawn : "Respawning on the road…"}</span>
            </div>
          )}
          {toast && (
            <div className="ride-toast" role="status">
              {toast}
            </div>
          )}

          <p className="ride-disclaimer">{words.disclaimer}</p>

          <div className="ride-wind" aria-hidden="true">
            {[-90, -60, -30, 0, 30, 60, 90, 120, 150, 180, 210, 240].map((a) => (
              <i key={a} style={{ "--a": `${a}deg` } as CSSProperties} />
            ))}
          </div>

          <details className="drawer ride-help">
            <summary>Controls</summary>
            <div className="ride-legend drawer-body">
              <span><kbd>W</kbd>/<kbd>↑</kbd> throttle</span>
              <span><kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> brake</span>
              <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
              <span><kbd>W</kbd><kbd>W</kbd> hold: wheelie · brake lowers it</span>
              <span><kbd>S</kbd><kbd>S</kbd> hold while moving: stoppie · ease brake to set down</span>
              <span>Brake + throttle at rest: burnout</span>
              <span>Hard leaned brake at speed: rear slides out · ease brake to recover</span>
              <span><kbd>P</kbd>/<kbd>Esc</kbd> pause · <kbd>C</kbd> camera · <kbd>M</kbd> mute</span>
              <span>Scroll zoom · right-drag orbit</span>
              {isCourse || isDrag ? (
                <span>
                  <kbd>R</kbd> {isDrag ? words.dragCta : words.restartKey}
                </span>
              ) : null}
            </div>
          </details>

          <div className="ride-touch" aria-label="Touch controls">
            <div className="ride-touch-group ride-touch-steer">
              <button type="button" className="ride-touch-btn" aria-label="Steer left" {...hold("left")}>
                ◀
              </button>
              <button type="button" className="ride-touch-btn" aria-label="Steer right" {...hold("right")}>
                ▶
              </button>
            </div>
            <div className="ride-touch-group ride-touch-drive">
              <button type="button" className="ride-touch-btn ride-touch-brake" aria-label="Brake" {...hold("brake")}>
                Brake
              </button>
              <button
                type="button"
                className="ride-touch-btn ride-touch-throttle"
                aria-label="Throttle"
                {...hold("throttle")}
              >
                Throttle
              </button>
            </div>
          </div>

          {paused && (
            <div className="ride-pause" role="group" aria-label="Ride paused">
              <div className="ride-pause-card">
                <h2>Paused</h2>
                <p>Your build is waiting. Resume the ride or go back to the build lab.</p>
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" onClick={() => setPause(false)}>
                    Resume ride
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    Exit to build
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
