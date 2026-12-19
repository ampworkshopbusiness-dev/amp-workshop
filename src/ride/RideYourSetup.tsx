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
 * The world is a finite free-roam city (see freeRoam.ts): a fixed street grid with a
 * canal crossed by bridges, a sunken tunnel, a dirt practice lot and a hard city limit.
 * Traffic moves continuously on routes; nothing respawns in view.
 *
 * Wheelie: double-tap throttle at any speed and hold it. Torque from the saved build,
 * the current speed and the bike state decide how far the front lifts; throttle holds
 * or raises it, brake brings it down, and over-rotation loops the bike out.
 *
 * There is no rider avatar: both camera modes show the bike itself. Third person
 * is the default and shows the whole bike; first person looks over the bars.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { BufferAttribute, Material, Mesh, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import {
  createRideState,
  createVerticalState,
  MPH_TO_MPS,
  mphOf,
  rideSpec,
  stepRide,
  stepVertical,
  type RideSpec,
  type RideState,
  type VerticalState,
} from "./rideModel";
import type { FreeWorld, MinimapData } from "./freeRoam";
import { CITY_BOUND, blockIndex, blockPlan } from "./city/layout";
import { createRideAudio, type RideAudio } from "./rideAudio";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";
import "../styles/ride.css";

type Three = typeof import("three");
type CrashKind = "impact" | "car" | "tree" | "boundary" | "water" | "loopout";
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
/* Game-only sandbox caps. 100% torque is the selected build's baseline. */
const SANDBOX_SPEED_MIN = 10;
const SANDBOX_SPEED_MAX = 200;
const SANDBOX_TORQUE_MIN_PCT = 10;
const SANDBOX_TORQUE_MAX_PCT = 2000;
const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clampSandboxSpeed = (mph: number) =>
  Number.isFinite(mph) ? Math.round(clampNum(mph, SANDBOX_SPEED_MIN, SANDBOX_SPEED_MAX)) : SANDBOX_SPEED_MAX;
const clampSandboxTorquePct = (pct: number) =>
  Number.isFinite(pct) ? Math.round(clampNum(pct, SANDBOX_TORQUE_MIN_PCT, SANDBOX_TORQUE_MAX_PCT)) : 100;
const MAP_RADIUS = 95;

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

/** Cheap deterministic hash for streak scatter (0..1). */
const hash11 = (a: number, b: number) => {
  const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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

interface Hud {
  dist: number;
  wheelieBest: number;
  coins: number;
  done: Record<string, boolean>;
}

const OBJECTIVES: { id: string; title: string }[] = [
  { id: "dist", title: "Ride 250 m" },
  { id: "wheelie", title: "Wheelie for 2 s" },
  { id: "coins", title: "Collect 15 coins" },
];

const DIST_GOAL = 250;
const WHEELIE_GOAL = 2;
const COIN_GOAL = 15;

/* ------------------------------------------------------------------ minimap */

/** Draws the whole finite city to scale, with the player arrow at its true position. */
function drawMinimap(
  c: CanvasRenderingContext2D,
  data: MinimapData,
  px: number,
  pz: number,
  yaw: number,
  roadHalf: number,
  size: number,
) {
  const pad = size * 0.06;
  const span = data.bounds.x2 - data.bounds.x1;
  const s = (size - pad * 2) / span;
  const mx = (x: number) => pad + (x - data.bounds.x1) * s;
  const my = (z: number) => pad + (z - data.bounds.z1) * s;
  c.clearRect(0, 0, size, size);
  c.save();
  c.beginPath();
  c.roundRect(0, 0, size, size, size * 0.12);
  c.clip();
  c.fillStyle = "rgba(8, 12, 18, 0.88)";
  c.fillRect(0, 0, size, size);

  /* Canal water. */
  c.fillStyle = "rgba(34, 98, 128, 0.55)";
  c.fillRect(mx(data.water.x1), my(data.water.z1), (data.water.x2 - data.water.x1) * s, (data.water.z2 - data.water.z1) * s);

  /* Dirt lots and mounds. */
  for (const lot of data.lots) {
    c.fillStyle = "rgba(196, 160, 96, 0.4)";
    c.fillRect(mx(lot.x1), my(lot.z1), (lot.x2 - lot.x1) * s, (lot.z2 - lot.z1) * s);
  }
  for (const m of data.mounds) {
    c.beginPath();
    c.arc(mx(m.x), my(m.z), Math.max(1.4, m.r * s), 0, Math.PI * 2);
    c.fillStyle = "rgba(238, 204, 128, 0.75)";
    c.fill();
  }

  /* Roads: casing then fill. */
  const drawSeg = (x1: number, z1: number, x2: number, z2: number, width: number, color: string, dash?: number[]) => {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = "round";
    c.setLineDash(dash ?? []);
    c.beginPath();
    c.moveTo(mx(x1), my(z1));
    c.lineTo(mx(x2), my(z2));
    c.stroke();
    c.setLineDash([]);
  };
  const roadW = Math.max(1.6, roadHalf * 2 * s);
  for (const r of data.roads) drawSeg(r.x1, r.z1, r.x2, r.z2, roadW + 1.4, "rgba(84, 98, 116, 0.8)");
  for (const r of data.roads) drawSeg(r.x1, r.z1, r.x2, r.z2, roadW, "rgba(202, 214, 230, 0.9)");
  /* Key crossings: bridges in amber, tunnel in dashed cyan. */
  for (const b of data.bridges) drawSeg(b.x1, b.z1, b.x2, b.z2, roadW, "rgba(251, 191, 36, 0.95)");
  for (const t of data.tunnels) drawSeg(t.x1, t.z1, t.x2, t.z2, Math.max(1.2, roadW * 0.7), "rgba(34, 211, 238, 0.95)", [3, 2]);

  /* Elevated freeway deck and its ramps. */
  for (const f of data.freeway ?? []) drawSeg(f.x1, f.z1, f.x2, f.z2, Math.max(2.6, roadW * 1.25), "rgba(96, 165, 250, 0.9)");
  for (const f of data.freeway ?? []) drawSeg(f.x1, f.z1, f.x2, f.z2, Math.max(1.4, roadW * 0.6), "rgba(191, 219, 254, 0.95)", [5, 2]);
  /* Freeway on-ramps and off-ramps: solid lighter-blue lanes beside the deck. */
  for (const r of data.freewayRamps ?? []) drawSeg(r.x1, r.z1, r.x2, r.z2, Math.max(2.0, roadW * 0.9), "rgba(96, 165, 250, 0.95)");
  for (const r of data.freewayRamps ?? []) drawSeg(r.x1, r.z1, r.x2, r.z2, Math.max(1.0, roadW * 0.36), "rgba(224, 242, 254, 0.95)", [3, 2]);
  /* Freeway exits: green markers where an off-ramp meets a surface street. */
  for (const e of data.freewayExits ?? []) {
    c.beginPath();
    c.arc(mx(e.x), my(e.z), Math.max(2.4, roadW * 0.62), 0, Math.PI * 2);
    c.fillStyle = "rgba(74, 222, 128, 0.98)";
    c.fill();
    c.strokeStyle = "rgba(4, 20, 12, 0.9)";
    c.lineWidth = 1.1;
    c.stroke();
  }
  /* Sand ramps: short amber ticks. */
  for (const r of data.ramps ?? []) drawSeg(r.x1, r.z1, r.x2, r.z2, 2.6, "rgba(253, 224, 71, 0.98)");

  /* Junctions (skipped on the large grid when the dots would be denser than the roads). */
  const showJunctions = data.intersections.length <= 140;
  for (const j of showJunctions ? data.intersections : []) {
    c.beginPath();
    c.arc(mx(j.x), my(j.z), Math.max(1.1, roadW * 0.42), 0, Math.PI * 2);
    c.fillStyle = "rgba(226, 234, 246, 0.85)";
    c.fill();
  }

  /* Reachable limit: dashed line around the city edge. */
  c.strokeStyle = "rgba(248, 113, 113, 0.7)";
  c.lineWidth = 1.2;
  c.setLineDash([4, 3]);
  c.strokeRect(mx(data.bounds.x1), my(data.bounds.z1), (data.bounds.x2 - data.bounds.x1) * s, (data.bounds.z2 - data.bounds.z1) * s);
  c.setLineDash([]);

  /* Player arrow at its real position, rotated to heading. */
  c.save();
  c.translate(mx(px), my(pz));
  c.rotate(yaw);
  c.beginPath();
  c.moveTo(0, -size * 0.05);
  c.lineTo(size * 0.032, size * 0.038);
  c.lineTo(0, size * 0.021);
  c.lineTo(-size * 0.032, size * 0.038);
  c.closePath();
  c.fillStyle = "#7dd3fc";
  c.strokeStyle = "#04121c";
  c.lineWidth = 1.5;
  c.fill();
  c.stroke();
  c.restore();

  /* North marker. */
  c.fillStyle = "rgba(226, 234, 246, 0.8)";
  c.font = `700 ${Math.round(size * 0.07)}px system-ui, sans-serif`;
  c.textAlign = "center";
  c.fillText("N", size / 2, size * 0.095);
  c.restore();
}

/* ------------------------------------------------------------------ component */

export default function RideYourSetup({
  choices,
  onExit,
}: {
  choices: BuildChoices;
  onExit: () => void;
}) {
  const spec = useMemo(() => rideSpec(choices), [choices]);
  const specRef = useRef<RideSpec>(spec);
  specRef.current = spec;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const [webgl, setWebgl] = useState<"checking" | "ok" | "off">("checking");
  const [ready, setReady] = useState(false);
  const [sandbox, setSandbox] = useState<SandboxState>(SANDBOX_DEFAULT);
  const sandboxRef = useRef(sandbox);
  sandboxRef.current = sandbox;
  const [sandboxOpen, setSandboxOpen] = useState(false);
  const sandboxDirty =
    sandbox.speedMph !== null || sandbox.torqueScale !== 1 || sandbox.density !== 1 || sandbox.time !== "night";
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;
  const [crash, setCrash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const [hud, setHud] = useState<Hud>({ dist: 0, wheelieBest: 0, coins: 0, done: {} });
  const [traffic, setTraffic] = useState({ peds: 0, cyclists: 0, cars: 0 });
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
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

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
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause, toggleMute, noteThrottleTap]);

  /* Three.js scene: created only when WebGL exists, torn down completely on exit. */
  useEffect(() => {
    if (!webglAvailable()) {
      setWebgl("off");
      return;
    }
    setWebgl("ok");
    let disposed = false;
    let cleanup: (() => void) | null = null;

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

      const camera = new T.PerspectiveCamera(62, width / height, 0.08, 420);
      camera.position.set(0, 2.9, 6.4);
      camera.lookAt(0, 1.0, -10);

      const hemi = new T.HemisphereLight(0xd4e2f2, 0x262b31, 1.75);
      scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 1.85);
      sun.position.set(-8, 16, 6);
      scene.add(sun);
      /* Bike headlamp: gives the road, ramps and obstacles a readable pool of light at night. */
      const headLight = new T.PointLight(0xfff1cf, 2.6, 34, 1.3);
      scene.add(headLight);

      /* The city module is loaded on demand, so normal pages never fetch or build it. */
      const accent = accentColor();
      let world: FreeWorld;
      try {
        const mod = await import("./freeRoam");
        if (disposed) return;
        world = mod.createFreeWorld(T, scene, { seed: 20261218, accent, quality: "high" });
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (disposed) {
        world.dispose();
        return;
      }

      /* Game audio: synthesized, starts from this launch gesture, muted state remembered. */
      const audio = createRideAudio();
      audioRef.current = audio;
      audio.setMuted(mutedRef.current);
      audio.resume();

      /* Speed streaks: depth-tested world lines around the bike, drifting backwards.
         Only shown when the reader allows motion and effects. */
      const STREAK_N = 42;
      const streakPos = new Float32Array(STREAK_N * 6);
      const streakGeo = new T.BufferGeometry();
      streakGeo.setAttribute("position", new T.BufferAttribute(streakPos, 3));
      const streakMat = new T.LineBasicMaterial({ color: 0xaee2ff, transparent: true, opacity: 0, depthWrite: false });
      const streaks = new T.LineSegments(streakGeo, streakMat);
      streaks.frustumCulled = false;
      streaks.visible = false;
      scene.add(streaks);
      const streakSeeds: { f: number; lat: number; h: number }[] = [];
      for (let i = 0; i < STREAK_N; i++) {
        streakSeeds.push({
          f: -4 + ((i * 7.37) % 32),
          lat: (((i * 13.71) % 19) - 9) * 0.95,
          h: 0.35 + ((i * 5.13) % 7) * 0.42,
        });
      }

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
        solid(_part, hex) {
          const key = `s:${hex}`;
          let m = gameMats.get(key);
          if (!m) {
            m = new T.MeshLambertMaterial({ color: hex });
            gameMats.set(key, m);
            gameMats.set(`p:${_part}:${hex}`, m);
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
      const SKID_N = 90;
      const skidPos = new Float32Array(SKID_N * 6 * 3);
      const skidGeo = new T.BufferGeometry();
      skidGeo.setAttribute("position", new T.BufferAttribute(skidPos, 3));
      skidGeo.setDrawRange(0, 0);
      const skidMat = new T.MeshBasicMaterial({
        color: 0x050608,
        transparent: true,
        opacity: 0.5,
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
      let skidClock = 0;
      let skidLastX = 0;
      let skidLastZ = 0;
      let skidHasLast = false;
      const addSkidMark = (x: number, y: number, z: number, dirX: number, dirZ: number) => {
        const halfW = 0.07;
        const rxp = -dirZ * halfW;
        const rzp = dirX * halfW;
        const joined = skidHasLast && Math.hypot(x - skidLastX, z - skidLastZ) < 2.5;
        const backX = joined ? skidLastX : x - dirX * 0.26;
        const backZ = joined ? skidLastZ : z - dirZ * 0.26;
        const o = skidCursor * 18;
        const put = (k: number, px2: number, pz2: number) => {
          skidPos[o + k * 3] = px2;
          skidPos[o + k * 3 + 1] = y;
          skidPos[o + k * 3 + 2] = pz2;
        };
        put(0, backX - rxp, backZ - rzp);
        put(1, backX + rxp, backZ + rzp);
        put(2, x + rxp, z + rzp);
        put(3, backX - rxp, backZ - rzp);
        put(4, x + rxp, z + rzp);
        put(5, x - rxp, z - rzp);
        skidCursor = (skidCursor + 1) % SKID_N;
        skidUsed = Math.min(SKID_N, skidUsed + 1);
        skidMesh.visible = true;
        skidGeo.setDrawRange(0, skidUsed * 6);
        (skidGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
        skidLastX = x;
        skidLastZ = z;
        skidHasLast = true;
      };
      let mapClock = 0;
      let safe = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw };
      let safeClock = 0;
      let wheelSpin = 0;
      let elapsed = 0;
      let last = performance.now();
      let raf = 0;
      let wheeliePitch = 0;
      let wheelieRate = 0;
      let wheelieCur = 0;
      let wheelieBest = 0;
      let wheelieWasUp = false;
      /* Front-lift capability is recomputed per frame from the effective build or
         sandbox torque, so a sandbox torque change lifts like the matching build. */
      let appliedDay = false;
      let appliedDensity = 1;
      let crashReason = "";
      let traveled = 0;
      let coins = 0;
      let invuln = 0;
      let hudClock = 0;
      const doneObj: Record<string, boolean> = {};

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

      const complete = (id: string) => {
        if (doneObj[id]) return;
        doneObj[id] = true;
        const obj = OBJECTIVES.find((o) => o.id === id);
        if (obj) showToast(`Objective complete: ${obj.title}`);
      };

      const CRASH_COPY: Record<CrashKind, string> = {
        impact: "Crashed into a building",
        car: "Hit traffic",
        tree: "Hit a tree or post",
        boundary: "Hit the city limit barrier",
        water: "Crashed into the canal",
        loopout: "Wheelie looped out backwards",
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
        if (kind === "loopout") {
          /* Backwards loop-out: the bike pitches over its tail and slides back. */
          bikeBody.vel
            .copy(crashFw)
            .multiplyScalar(Math.max(0.4, speed * 0.2))
            .addScaledVector(crashRight, steerDir * 0.4)
            .add(new T.Vector3(0, 1.4, 0));
          bikeBody.ang.set(0, 0, -1 * (2.6 + Math.min(1.4, speed * 0.08)));
        } else if (kind === "car" || kind === "tree") {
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
        wheelieRate = 0;
        wheelieWasUp = false;
        invuln = 0;
        setCrash(crashReason);
        /* One crash cue per impact, louder for faster hits. Separate from landing. */
        audio.crash(0.35 + Math.min(1, speed / 18) * 0.75 + (kind === "loopout" ? -0.1 : 0.1));
      };

      const stepBody = (b: typeof bikeBody, floor: number, dt: number) => {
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
          b.vel.x *= 0.7;
          b.vel.z *= 0.7;
          b.ang.multiplyScalar(0.62);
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
        vert = createVerticalState(world.heightAt(safe.x, safe.z, 0.5));
        skidHasLast = false;
        bikeRoot.position.set(safe.x, vert.y + 0.02, safe.z);
        bikeRoot.rotation.set(0, -safe.yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        wheeliePitch = 0;
        wheelieRate = 0;
        wheelieWasUp = false;
        camera.fov = cameraRef.current === "first" ? 70 : 62;
        camera.updateProjectionMatrix();
        camInit = false;
        if (speedRef.current) speedRef.current.textContent = "0";
      };

      /* Put the bike at its spawn point before the first frame. */
      {
        const fx = Math.sin(state.yaw);
        const fz = -Math.cos(state.yaw);
        bikeRoot.position.set(state.x - fx * REAR_ABS, vert.y + 0.02, state.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -state.yaw, 0);
        world.update(state.x, state.z, 0);
        host.dataset.traffic = `${world.trafficCounts.peds},${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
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
          stepBody(bikeBody, 0.24, dt);
          bikeRoot.position.copy(bikeBody.pos);
          bikeRoot.quaternion.copy(bikeBody.quat);
          wheelSpin -= dt * 6;
          rearWheel.rotation.z = wheelSpin;
          frontWheel.rotation.z = wheelSpin;

          streaks.visible = false;
          if (cameraRef.current === "first") {
            /* First person crash: hold a steady low view along the last heading; no swing.
               The view point is pulled in front of any wall behind the bike. */
            const fpX = clampNum(bikeBody.pos.x - crashFw.x * 1.2, -CITY_BOUND + 1, CITY_BOUND - 1);
            const fpZ = clampNum(bikeBody.pos.z - crashFw.z * 1.2, -CITY_BOUND + 1, CITY_BOUND - 1);
            const tClear = camClearT(bikeBody.pos.x, bikeBody.pos.z, fpX, fpZ, 0.35);
            const fpSafe = camPushOut(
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
          const crashWantX = clampNum(camPos.x, -CITY_BOUND + 1, CITY_BOUND - 1);
          const crashWantZ = clampNum(camPos.z, -CITY_BOUND + 1, CITY_BOUND - 1);
          const crashClear = camClearT(bikeBody.pos.x, bikeBody.pos.z, crashWantX, crashWantZ, 0.4);
          const crashSafe = camPushOut(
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
        const input = {
          throttle: keys.up || touch.throttle ? 1 : 0,
          brake: keys.down || touch.brake ? 1 : 0,
          steer: (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0),
        };
        /* Sandbox overrides are game-only: they never touch the saved build. */
        const sb = sandboxRef.current;
        const baseSpec = specRef.current;
        /* Clamp even if a stored value bypassed the inputs. */
        const sbSpeed = sb.speedMph === null ? null : clampSandboxSpeed(sb.speedMph);
        const sbTorque = clampSandboxTorquePct(sb.torqueScale * 100) / 100;
        const specNow: RideSpec =
          sbSpeed !== null || sbTorque !== 1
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
        const next = stepRide(state, input, specNow, dt);
        const s = next.speedMps;
        const fx = Math.sin(next.yaw);
        const fz = -Math.cos(next.yaw);

        /* ---------------- wheelie: double-tap throttle at any speed, then balance.
           The kick and the sustained lift both fall off as speed rises: a strong build
           still lifts at speed, and a weak build barely lifts at low speed. */
        if (launchRef.current > 0 && performance.now() - launchRef.current < 320) {
          launchRef.current = 0;
          const speedLift = Math.max(0, 1 - s / (12 + capNow * 34));
          if (wheeliePitch < 0.06 && vert.grounded && !crashing) {
            if (capNow > 0.18 && speedLift > 0.12) {
              /* Enough effective launch torque at this speed: kick the front wheel up. */
              wheelieRate += (1.0 + capNow * 0.8) * (0.35 + 0.65 * speedLift);
              wheelieWasUp = true;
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
        if (wheeliePitch > 0.001 || wheelieRate > 0.001) {
          /* Throttle holds or raises the lift, gravity pulls it down, damping settles it
             near the balance point, brake drops it fast. A very strong build's full
             throttle still over-rotates past the balance zone into a loop-out. */
          const speedLiftNow = Math.max(0, 1 - s / (12 + capNow * 34));
          const lift = input.throttle * (1.05 + capNow * 1.0) * (0.3 + 0.7 * speedLiftNow);
          wheelieRate += (lift - 1.25 - wheeliePitch * 1.35 - wheelieRate * 2.2) * dt;
          if (input.brake > 0) {
            wheelieRate -= input.brake * 5.5 * dt;
            wheeliePitch -= input.brake * 1.6 * dt;
          }
          wheeliePitch += wheelieRate * dt;
          if (wheeliePitch > 1.12) {
            /* Over-rotated past the balance point: loop out backwards. */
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
          if (wheelieCur > wheelieBest) wheelieBest = wheelieCur;
        } else if (wheeliePitch <= 0.02) {
          wheelieCur = 0;
        }
        const wheelieAngle = wheeliePitch;
        if (wheelieRef.current) {
          const wEl = wheelieRef.current;
          const wOn = wheeliePitch > 0.05 || wheelieRate > 0.05;
          wEl.hidden = !wOn;
          if (wOn) {
            const zone =
              wheeliePitch > 0.98
                ? "high"
                : wheeliePitch >= 0.55
                  ? "balanced"
                  : wheelieRate > 0.05
                    ? "rising"
                    : "falling";
            wEl.dataset.zone = zone;
            if (wheelieFillRef.current) {
              wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, wheeliePitch / 1.2)).toFixed(3)})`;
            }
            if (wheelieLabelRef.current) {
              wheelieLabelRef.current.textContent =
                zone === "high"
                  ? "Too high - brake or ease off"
                  : zone === "balanced"
                    ? "Balanced - hold it here"
                    : zone === "rising"
                      ? "Coming up"
                      : "Dropping - hold throttle";
            }
          }
        }

        /* Collisions: city limit, canal, trees/posts, traffic and buildings. A glancing
           touch deflects and bleeds speed; a harder hit tips or tumbles the bike. */
        const probeX = next.x + fx * 0.55;
        const probeZ = next.z + fz * 0.55;
        const layerHint = vert.y + 0.6;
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
            /* Static obstacles: trees, rocks, lamp posts and freeway columns. */
            for (const o of world.obstaclesNear(probeX, probeZ, 1.4)) {
              if (o.h !== undefined && vert.y > o.h + 0.5) continue;
              const ox = probeX - o.x;
              const oz = probeZ - o.z;
              const od = Math.hypot(ox, oz) || 1;
              if (od > 0.45 + o.r) continue;
              const nx = ox / od;
              const nz = oz / od;
              const closing = -(fx * nx + fz * nz) * s;
              /* A tree or post stops the bike head-on; a shallow clip only deflects it. */
              if (collideAt(nx, nz, closing, "tree", o.kind === "tree" ? "tree" : "post")) {
                renderer.render(scene, camera);
                return;
              }
              break;
            }
            /* Moving traffic: cars and NPC cyclists, a capsule along their heading.
               Deck traffic on the freeway is checked only on the deck (or an airborne bike). */
            {
              for (const v of world.trafficNear(probeX, probeZ, 6)) {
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
                if (collideAt(nx, nz, closing, "car", v.kind === "car" ? "car" : "cyclist")) {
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

        Object.assign(state, next);
        traveled += s * dt;
        safeClock += dt;
        const nextSurface = world.surfaceAt(next.x, next.z, layerHint);
        if (safeClock > 0.6 && s > 0.5 && nextSurface === "road" && vert.y < 3.4) {
          safeClock = 0;
          safe = { x: next.x, z: next.z, yaw: next.yaw };
        }

        /* Terrain: follow sidewalks, dirt mounds and ramp faces; launch from the real
           slope at the lip, then land. */
        const groundY = world.heightAt(next.x, next.z, layerHint);
        const vr = stepVertical(vert, groundY, dt, s);
        vert = vr.state;
        if (vr.landing > 0) audio.landing(vr.landing);
        const surface = world.surfaceAt(next.x, next.z, layerHint);

        /* Hard braking at speed on pavement breaks traction: short screech + skid marks. */
        const skidding =
          !crashing &&
          input.brake > 0.8 &&
          s > 5 &&
          vert.grounded &&
          wheeliePitch < 0.05 &&
          surface !== "grass";
        audio.setSkid(skidding ? Math.min(1, (s - 4) / 14) : 0);
        host.dataset.skid = skidding ? "1" : "0";
        host.dataset.skids = String(skidUsed);
        if (skidding) {
          skidClock -= dt;
          if (skidClock <= 0) {
            skidClock = 0.045;
            addSkidMark(next.x - fx * 0.42, groundY + 0.05, next.z - fz * 0.42, fx, fz);
            host.dataset.skids = String(skidUsed);
          }
        } else {
          skidClock = 0;
        }

        /* Bike transform. */
        bikeRoot.position.set(next.x - fx * REAR_ABS, vert.y + 0.02, next.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -next.yaw, 0);
        pitchNode.rotation.x = wheelieAngle + (vert.grounded ? 0 : Math.max(-0.12, Math.min(0.12, vert.vy * 0.03)));
        tilt.rotation.z = next.leanRad;
        tilt.rotation.y = -next.headingRad * 0.5;
        wheelSpin -= (s * dt) / WHEEL_R;
        rearWheel.rotation.z = wheelSpin;
        frontWheel.rotation.z = wheelSpin;
        frontSteer.rotation.y = input.steer * 0.32;

        /* Coins + chunk streaming around the bike. */
        coins += world.collectCoins(next.x, next.z, 0.6);
        world.update(next.x, next.z, elapsed);
        host.dataset.chunks = String(world.activeChunks);
        host.dataset.pos = `${Math.round(next.x)},${Math.round(next.z)}`;
        host.dataset.yaw = next.yaw.toFixed(3);
        host.dataset.speed = s.toFixed(2);
        host.dataset.surface = surface;
        host.dataset.air = vert.grounded ? "0" : "1";
        host.dataset.traffic = `${world.trafficCounts.peds},${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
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
          hemi.intensity = day ? 2.5 : 1.75;
          sun.intensity = day ? 2.5 : 1.85;
          scene.background = new T.Color(day ? 0x7fa8cc : 0x0a1016);
          scene.fog = new T.Fog(day ? 0x8fb2d2 : 0x0a1016, 80, day ? 360 : 235);
          world.setDaylight(day);
        }
        headLight.position.set(next.x + fx * 3.4, vert.y + 1.35, next.z + fz * 3.4);
        headLight.intensity = day ? 0 : 2.6;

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
        });

        /* Speed effects: streaks and a small dynamic FOV ease in with speed, and stop
           under reduced motion or when the rider turns effects off. */
        const mph = mphOf(s);
        const fxOn = effectsRef.current && !prefersStill();
        const streakLevel = fxOn
          ? Math.min(1.25, Math.max(0, (mph - 18) / 14) * 0.4 + Math.max(0, (mph - 28) / 14) * 0.55 + Math.max(0, (mph - 40) / 18) * 0.5)
          : 0;
        if (fxOn && mph > 17) {
          streaks.visible = true;
          streakMat.opacity = Math.min(0.42, streakLevel * 0.3);
          const rx = -fz;
          const rz = fx;
          const streakTravel = (s * 2.4 + 2.0) * dt;
          const baseY = Math.max(0, groundY) + 0.35;
          for (let i = 0; i < STREAK_N; i++) {
            const sd = streakSeeds[i];
            sd.f -= streakTravel;
            if (sd.f < -6) {
              sd.f += 32;
              sd.lat = hash11(i, elapsed * 0.01) * 17 - 8.5;
              sd.h = 0.35 + hash11(i + 7, elapsed * 0.013) * 2.6;
            }
            const y = baseY + sd.h;
            const sx = next.x + fx * sd.f + rx * sd.lat;
            const sz = next.z + fz * sd.f + rz * sd.lat;
            const len = 0.7 + Math.min(3.4, s * 0.2);
            const o = i * 6;
            streakPos[o] = sx;
            streakPos[o + 1] = y;
            streakPos[o + 2] = sz;
            streakPos[o + 3] = sx + fx * len;
            streakPos[o + 4] = y;
            streakPos[o + 5] = sz + fz * len;
          }
          (streakGeo.getAttribute("position") as BufferAttribute).needsUpdate = true;
        } else if (streaks.visible) {
          streaks.visible = false;
          streakMat.opacity = 0;
        }
        const fovBoost = fxOn
          ? Math.min(3, Math.max(0, (mph - 28) / 12) * 3) + Math.min(5, Math.max(0, (mph - 42) / 18) * 5)
          : 0;
        const fovTarget = (cameraRef.current === "first" ? 70 : 62) + fovBoost;
        if (Math.abs(camera.fov - fovTarget) > 0.02) {
          camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3.2);
          camera.updateProjectionMatrix();
        }
        host.dataset.fov = camera.fov.toFixed(1);
        host.dataset.streaks = streaks.visible ? "1" : "0";
        host.dataset.fx = fxOn ? "on" : "off";

        /* Camera: third person by default, optional first person (no rider avatar). */
        const speedFactor = Math.min(1, s / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        if (cameraRef.current === "first") {
          const fpX = clampNum(next.x + fx * 0.22, -CITY_BOUND + 1, CITY_BOUND - 1);
          const fpZ = clampNum(next.z + fz * 0.22, -CITY_BOUND + 1, CITY_BOUND - 1);
          camDesired.set(fpX, 1.36 + bob + wheelieAngle * 0.25, fpZ);
          const fpSafe = camPushOut(fpX, fpZ, 0.35);
          camDesired.x = fpSafe.x;
          camDesired.z = fpSafe.z;
          camTarget.set(next.x + fx * 12, 1.18 + wheelieAngle * 1.8 + bob, next.z + fz * 12);
          camera.position.copy(camDesired);
          host.dataset.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          host.dataset.camClip = "0";
          camera.up.set(0, 1, 0);
          camera.lookAt(camTarget);
          if (!still) camera.rotateZ(-next.leanRad * 0.1);
          camInit = false;
        } else {
          /* Third person: wheel zoom and right-drag orbit around the bike. */
          camZoom += (camZoomTarget - camZoom) * Math.min(1, dt * 9);
          orbitYaw += (orbitYawTarget - orbitYaw) * Math.min(1, dt * 10);
          orbitPitch += (orbitPitchTarget - orbitPitch) * Math.min(1, dt * 10);
          const dist = 6.4 * camZoom;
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
            camPos.lerp(camDesired, 1 - Math.exp(-dt * 6));
            camLook.lerp(camTarget, 1 - Math.exp(-dt * 9));
          }
          camera.position.copy(camPos);
          /* Keep the camera outside building walls: clip the view point toward the bike. */
          const wantX = clampNum(camPos.x, -CITY_BOUND + 1, CITY_BOUND - 1);
          const wantZ = clampNum(camPos.z, -CITY_BOUND + 1, CITY_BOUND - 1);
          const tClear = camClearT(next.x, next.z, wantX, wantZ, 0.4);
          const camSafe = camPushOut(next.x + (wantX - next.x) * tClear, next.z + (wantZ - next.z) * tClear, 0.4);
          camera.position.set(camSafe.x, camPos.y, camSafe.z);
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
        if (traveled >= DIST_GOAL) complete("dist");
        if (wheelieBest >= WHEELIE_GOAL) complete("wheelie");
        if (coins >= COIN_GOAL) complete("coins");

        /* HUD updates, throttled so the 3D loop never re-renders React every frame. */
        hudClock += dt;
        if (hudClock > 0.15) {
          hudClock = 0;
          const doneCopy: Record<string, boolean> = {};
          for (const k of Object.keys(doneObj)) doneCopy[k] = doneObj[k];
          setHud({ dist: traveled, wheelieBest, coins, done: doneCopy });
          setTraffic({ ...world.trafficCounts });
        }
        mapClock += dt;
        if (mapClock > 0.1) {
          mapClock = 0;
          /* The minimap canvas mounts with the HUD once the city is ready, so look it
             up here rather than capturing it when the effect starts. */
          const mapCanvas = minimapRef.current;
          const mapCtx = mapCanvas ? mapCanvas.getContext("2d") : null;
          if (mapCanvas && mapCtx) {
            drawMinimap(
              mapCtx,
              world.sampleMinimap(next.x, next.z, MAP_RADIUS),
              next.x,
              next.z,
              next.yaw,
              world.roadHalf,
              mapCanvas.width,
            );
          }
        }

        renderer.render(scene, camera);
      };

      raf = requestAnimationFrame(tick);

      cleanup = () => {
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
        world.dispose();
        built.dispose();
        skidMat.dispose();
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
  }, [showToast, choices]);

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

  const objRows = OBJECTIVES.map((o) => {
    const done = !!hud.done[o.id];
    let value = "";
    let progress = 0;
    if (o.id === "dist") {
      value = `${Math.floor(hud.dist)} / ${DIST_GOAL} m`;
      progress = hud.dist / DIST_GOAL;
    } else if (o.id === "wheelie") {
      value = `${hud.wheelieBest.toFixed(1)} / ${WHEELIE_GOAL.toFixed(1)} s`;
      progress = hud.wheelieBest / WHEELIE_GOAL;
    } else {
      value = `${hud.coins} / ${COIN_GOAL}`;
      progress = hud.coins / COIN_GOAL;
    }
    return { ...o, done, value, pct: Math.max(0, Math.min(1, progress)) };
  });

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
            <strong>Building the city…</strong>
            <span>Streets, traffic and your bike are loading.</span>
          </div>
        </div>
      ) : (
        <>
          <div className="ride-hud ride-hud-top">
            <div className="ride-hud-left">
              <div className="ride-card ride-build">
                <span className="ride-kicker">Ride your setup · simulation prototype</span>
                <strong>{spec.motorLabel}</strong>
                <span>{spec.controllerLabel}</span>
                <span>{spec.packLabel}</span>
                <span className="ride-lab-top">
                  Lab top speed {spec.topSpeedMph.toFixed(1)} mph · {spec.weightLb} lb rider
                </span>
                <span className="ride-city" aria-live="off">
                  City: {traffic.cars} cars · {traffic.cyclists} cyclists · {traffic.peds} people
                </span>
                <span className="ride-credit">
                  Bike model:{" "}
                  <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
                    &ldquo;Electric off-road dirt bike&rdquo; by Macai140
                  </a>
                  , CC BY 4.0. Split, decimated, recoloured.
                </span>
              </div>
              <div className="ride-objectives" aria-label="Objectives">
                <span className="ride-obj-head">Objectives</span>
                <ul className="ride-obj-list">
                  {objRows.map((o) => (
                    <li key={o.id} className={`ride-obj${o.done ? " is-done" : ""}`}>
                      <span className="ride-obj-check" aria-hidden="true">
                        {o.done ? "✓" : "○"}
                      </span>
                      <span className="ride-obj-title">{o.title}</span>
                      <span className="ride-obj-value">{o.value}</span>
                      <span className="ride-obj-bar" aria-hidden="true">
                        <i style={{ transform: `scaleX(${o.done ? 1 : o.pct})` }} />
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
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
                onClick={() => setCameraMode((m) => (m === "third" ? "first" : "third"))}
                aria-pressed={cameraMode === "first"}
              >
                {cameraMode === "third" ? "First person" : "Third person"}
              </button>
              <button
                type="button"
                className="ride-btn"
                onClick={toggleMute}
                aria-pressed={muted}
                aria-label={muted ? "Unmute game sound" : "Mute game sound"}
              >
                {muted ? "Sound off" : "Sound on"}
              </button>
              <button
                type="button"
                className="ride-btn"
                onClick={toggleEffects}
                aria-pressed={effects}
                aria-label={effects ? "Turn speed effects off" : "Turn speed effects on"}
              >
                {effects ? "Effects on" : "Effects off"}
              </button>
              <button
                type="button"
                className="ride-btn"
                onClick={() => setSandboxOpen((v) => !v)}
                aria-expanded={sandboxOpen}
                aria-controls="ride-sandbox"
              >
                Sandbox{sandboxDirty ? " ·" : ""}
              </button>
              <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                Exit ride
              </button>
            </div>
          </div>

          {sandboxOpen && (
            <div className="ride-sandbox" id="ride-sandbox" role="group" aria-label="Sandbox settings (game only)">
              <div className="ride-sandbox-head">
                <strong>Sandbox</strong>
                <span>Game-only overrides. Your saved build is not changed.</span>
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
                  max={SANDBOX_SPEED_MAX}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label="Sandbox top speed in mph, up to 200"
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_SPEED_MIN}
                  max={SANDBOX_SPEED_MAX}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label="Sandbox top speed in mph, typed value, clamped to 10-200"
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
                  max={SANDBOX_TORQUE_MAX_PCT}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label="Sandbox torque percent of the build baseline, up to 2000%"
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_TORQUE_MIN_PCT}
                  max={SANDBOX_TORQUE_MAX_PCT}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label="Sandbox torque percent, typed value, clamped to 10-2000"
                />
              </label>
              <div className="ride-sandbox-row">
                <span>NPC density</span>
                <div className="ride-sandbox-btns">
                  {[
                    { v: 0, l: "Off" },
                    { v: 0.5, l: "Low" },
                    { v: 1, l: "Normal" },
                  ].map((b) => (
                    <button
                      key={b.l}
                      type="button"
                      className={`ride-btn${sandbox.density === b.v ? " is-on" : ""}`}
                      aria-pressed={sandbox.density === b.v}
                      onClick={() => setSandbox((v) => ({ ...v, density: b.v }))}
                    >
                      {b.l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ride-sandbox-row">
                <span>Time</span>
                <div className="ride-sandbox-btns">
                  {(["night", "day"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      className={`ride-btn${sandbox.time === t ? " is-on" : ""}`}
                      aria-pressed={sandbox.time === t}
                      onClick={() => setSandbox((v) => ({ ...v, time: t }))}
                    >
                      {t === "night" ? "Night" : "Day"}
                    </button>
                  ))}
                </div>
              </div>
              <button
                type="button"
                className="ride-btn ride-sandbox-reset"
                onClick={() => setSandbox(SANDBOX_DEFAULT)}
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

          <div className="ride-minimap" aria-label="City map">
            <canvas ref={minimapRef} width={300} height={300} aria-hidden="true" />
            <span className="ride-minimap-label">City map · blue freeway and ramps · green exits · amber bridges · yellow sand ramps · dashed tunnel</span>
          </div>

          {crash && (
            <div className="ride-crash" role="status">
              <strong>{crash}</strong>
              <span>Respawning on the road…</span>
            </div>
          )}
          {toast && (
            <div className="ride-toast" role="status">
              {toast}
            </div>
          )}

          <p className="ride-disclaimer">Simulation prototype - not real riding guidance.</p>

          <div className="ride-legend" aria-hidden="true">
            <span><kbd>W</kbd>/<kbd>↑</kbd> throttle</span>
            <span><kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> brake</span>
            <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
            <span><kbd>W</kbd><kbd>W</kbd> double-tap at any speed, hold to balance, brake to lower</span>
            <span><kbd>P</kbd>/<kbd>Esc</kbd> pause</span>
            <span><kbd>C</kbd> camera</span>
            <span><kbd>M</kbd> mute</span>
            <span>Scroll zoom · right-drag orbit</span>
          </div>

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
