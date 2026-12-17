/**
 * Ride Your Setup - optional rideable prototype, lazily loaded from Build a Bike.
 *
 * Contract with BuildLab:
 *   default export RideYourSetup({ choices, onExit })
 *   - choices: the current BuildChoices from the build lab
 *   - onExit(): close the ride and return to the same build
 *
 * The ride is a fictional simulation prototype. It turns the build lab's own
 * estimates (top speed, launch torque, peak power, weight) into a speed and an
 * acceleration so two builds feel different. It is not real riding guidance.
 *
 * Everything heavy (three.js, the world, this stylesheet) lives inside this
 * module so Vite keeps it in a separate chunk that loads only when launched.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Group, Material, Mesh, Scene, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import {
  createRideState,
  mphOf,
  rideSpec,
  stepRide,
  type RideSpec,
  type RideState,
} from "./rideModel";
import "../styles/ride.css";

type Three = typeof import("three");

const SEG_LEN = 46;
const SEG_COUNT = 8;
const ROAD_W = 9.6;
const WHEEL_R = 0.33;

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

/** Deterministic pseudo-random so the street is the same every visit. */
const rand = (seed: number) => {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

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

interface Car {
  group: Group;
  lane: number;
  speed: number;
  dir: 1 | -1;
  z: number;
}

interface World {
  segments: Group[];
  cars: Car[];
  bike: Group;
  tilt: Group;
  frontWheel: Group;
  rearWheel: Group;
  dispose: () => void;
}

function buildWorld(T: Three, scene: Scene, accent: number): World {
  const geometries = new Set<{ dispose: () => void }>();
  const materials = new Set<{ dispose: () => void }>();
  const geo = <G extends { dispose: () => void }>(g: G): G => {
    geometries.add(g);
    return g;
  };
  const mat = <M extends { dispose: () => void }>(m: M): M => {
    materials.add(m);
    return m;
  };

  const asphalt = mat(new T.MeshLambertMaterial({ color: 0x1b1f26 }));
  const crossMat = mat(new T.MeshLambertMaterial({ color: 0x1f242c }));
  const walkMat = mat(new T.MeshLambertMaterial({ color: 0x343a44 }));
  const lineMat = mat(new T.MeshLambertMaterial({ color: 0xc9d1db, emissive: 0x2a2e34 }));
  const poleMat = mat(new T.MeshLambertMaterial({ color: 0x3b414a }));
  const lampMat = mat(new T.MeshBasicMaterial({ color: 0xfff0cc }));
  const bldMats = [0x232830, 0x2a303a, 0x1f242c, 0x2e3540].map((c) =>
    mat(new T.MeshLambertMaterial({ color: c })),
  );
  const winMat = mat(new T.MeshBasicMaterial({ color: 0x7d90a5 }));
  const winLitMat = mat(new T.MeshBasicMaterial({ color: accent }));

  const roadGeo = geo(new T.BoxGeometry(ROAD_W, 0.1, SEG_LEN));
  const walkGeo = geo(new T.BoxGeometry(2.4, 0.18, SEG_LEN));
  const dashGeo = geo(new T.BoxGeometry(0.14, 0.02, 2.6));
  const edgeGeo = geo(new T.BoxGeometry(0.1, 0.02, SEG_LEN));
  const crossGeo = geo(new T.BoxGeometry(30, 0.08, 7.6));
  const stripeGeo = geo(new T.BoxGeometry(0.55, 0.02, 3.4));
  const poleGeo = geo(new T.CylinderGeometry(0.07, 0.09, 5.4, 8));
  const lampGeo = geo(new T.BoxGeometry(0.55, 0.12, 0.28));
  const bldGeo = geo(new T.BoxGeometry(1, 1, 1));
  const winGeo = geo(new T.BoxGeometry(0.06, 0.5, 1.6));

  const segments: Group[] = [];
  for (let i = 0; i < SEG_COUNT; i++) {
    const seg = new T.Group();
    seg.position.z = -i * SEG_LEN;

    const road = new T.Mesh(roadGeo, asphalt);
    road.position.y = -0.05;
    seg.add(road);

    for (const side of [-1, 1]) {
      const walk = new T.Mesh(walkGeo, walkMat);
      walk.position.set(side * (ROAD_W / 2 + 1.2), 0.02, 0);
      seg.add(walk);
      const edge = new T.Mesh(edgeGeo, lineMat);
      edge.position.set(side * (ROAD_W / 2 - 0.35), 0.012, 0);
      seg.add(edge);
    }

    for (let d = 0; d < 3; d++) {
      const dash = new T.Mesh(dashGeo, lineMat);
      dash.position.set(0, 0.012, -SEG_LEN / 2 + 7.5 + d * 15.5);
      seg.add(dash);
    }

    /* Every third segment is a cross street with a crosswalk. */
    if (i % 3 === 0) {
      const cross = new T.Mesh(crossGeo, crossMat);
      cross.position.set(0, -0.04, -SEG_LEN / 2);
      seg.add(cross);
      for (const side of [-1, 1]) {
        for (let s = 0; s < 4; s++) {
          const stripe = new T.Mesh(stripeGeo, lineMat);
          stripe.position.set(side * 3.4, 0.012, -SEG_LEN / 2 + (s - 1.5) * 1.05);
          seg.add(stripe);
        }
      }
    }

    /* One building each side, with two lit window bands facing the road. */
    for (const side of [-1, 1]) {
      const seed = i * 7 + (side > 0 ? 3 : 11);
      const w = 5 + rand(seed) * 4;
      const d = 7 + rand(seed + 1) * 7;
      const h = 7 + rand(seed + 2) * 22;
      const b = new T.Mesh(bldGeo, bldMats[Math.floor(rand(seed + 3) * bldMats.length)]);
      b.scale.set(w, h, d);
      const bx = side * (ROAD_W / 2 + 4.4 + w / 2);
      const bz = -SEG_LEN / 2 + (rand(seed + 4) - 0.5) * 12;
      b.position.set(bx, h / 2, bz);
      seg.add(b);
      for (let k = 0; k < 2; k++) {
        const win = new T.Mesh(winGeo, rand(seed + 5 + k) > 0.45 ? winLitMat : winMat);
        const wh = 0.5 + rand(seed + 7 + k) * 0.5;
        win.scale.set(1, wh, 0.55 + rand(seed + 9 + k) * 0.4);
        win.position.set(bx - side * (w / 2 + 0.04), h * (0.35 + k * 0.3), bz);
        seg.add(win);
      }
    }

    /* Street light, alternating sides. */
    const side = i % 2 === 0 ? -1 : 1;
    const pole = new T.Mesh(poleGeo, poleMat);
    pole.position.set(side * (ROAD_W / 2 + 0.7), 2.7, -SEG_LEN / 2);
    seg.add(pole);
    const lamp = new T.Mesh(lampGeo, lampMat);
    lamp.position.set(side * (ROAD_W / 2 - 0.1), 5.35, -SEG_LEN / 2);
    seg.add(lamp);

    scene.add(seg);
    segments.push(seg);
  }

  /* ---- traffic: a few simple cars in both lanes ---- */
  const carBodyGeo = geo(new T.BoxGeometry(1.8, 0.62, 4.1));
  const carCabGeo = geo(new T.BoxGeometry(1.55, 0.5, 1.9));
  const carWheelGeo = geo(new T.BoxGeometry(0.22, 0.56, 0.56));
  const carLightGeo = geo(new T.BoxGeometry(0.34, 0.12, 0.05));
  const carMats = [0x3d4654, 0x4b3d3d, 0x2f4a44, 0x4a4a3a, 0x394a63, 0x44404f].map((c) =>
    mat(new T.MeshLambertMaterial({ color: c })),
  );
  const carDark = mat(new T.MeshLambertMaterial({ color: 0x0d0f12 }));
  const tailMat = mat(new T.MeshBasicMaterial({ color: 0xff5a4d }));
  const headMat = mat(new T.MeshBasicMaterial({ color: 0xfff3d6 }));

  const cars: Car[] = [];
  for (let i = 0; i < 6; i++) {
    const g = new T.Group();
    const body = new T.Mesh(carBodyGeo, carMats[i % carMats.length]);
    body.position.y = 0.62;
    g.add(body);
    const cab = new T.Mesh(carCabGeo, carDark);
    cab.position.set(0, 1.12, -0.15);
    g.add(cab);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const w = new T.Mesh(carWheelGeo, carDark);
        w.position.set(sx * 0.82, 0.3, sz * 1.3);
        g.add(w);
      }
    }
    for (const sx of [-1, 1]) {
      const tail = new T.Mesh(carLightGeo, tailMat);
      tail.position.set(sx * 0.58, 0.68, 2.06);
      g.add(tail);
      const head = new T.Mesh(carLightGeo, headMat);
      head.position.set(sx * 0.58, 0.68, -2.06);
      g.add(head);
    }
    const dir: 1 | -1 = i % 2 === 0 ? -1 : 1;
    const lane = dir === -1 ? 2.35 : -2.35;
    const speed = dir === -1 ? 7 + rand(i + 21) * 4 : 8 + rand(i + 31) * 4;
    const z = -40 - i * 52 - rand(i + 41) * 20;
    g.position.set(lane, 0, z);
    if (dir === 1) g.rotation.y = Math.PI;
    scene.add(g);
    cars.push({ group: g, lane, speed, dir, z });
  }

  /* ---- the electric dirt bike (no exhaust, no engine block) ---- */
  const bike = new T.Group();
  const tilt = new T.Group();
  bike.add(tilt);

  const tireMat = mat(new T.MeshLambertMaterial({ color: 0x0d0f12 }));
  const frameMat = mat(new T.MeshLambertMaterial({ color: 0x4b5563 }));
  const metalMat = mat(new T.MeshLambertMaterial({ color: 0x8d97a5 }));
  const accentMat = mat(new T.MeshLambertMaterial({ color: accent, emissive: accent, emissiveIntensity: 0.4 }));
  const seatMat = mat(new T.MeshLambertMaterial({ color: 0x15171b }));
  const lightMat = mat(new T.MeshBasicMaterial({ color: 0xfff3d6 }));

  const tireGeo = geo(new T.TorusGeometry(0.255, 0.075, 8, 20));
  tireGeo.rotateY(Math.PI / 2);
  const hubGeo = geo(new T.CylinderGeometry(0.055, 0.055, 0.14, 10));
  hubGeo.rotateZ(Math.PI / 2);

  const makeWheel = () => {
    const g = new T.Group();
    g.add(new T.Mesh(tireGeo, tireMat));
    g.add(new T.Mesh(hubGeo, metalMat));
    return g;
  };
  const rearWheel = makeWheel();
  rearWheel.position.set(0, WHEEL_R, 0.72);
  tilt.add(rearWheel);
  const frontWheel = makeWheel();
  frontWheel.position.set(0, WHEEL_R, -0.72);
  frontWheel.rotation.order = "YXZ";
  tilt.add(frontWheel);

  const box = (w: number, h: number, d: number, material: Material, x: number, y: number, z: number, rx = 0) => {
    const m = new T.Mesh(geo(new T.BoxGeometry(w, h, d)), material);
    m.position.set(x, y, z);
    if (rx) m.rotation.x = rx;
    tilt.add(m);
    return m;
  };

  /* Frame, swingarm, fork, bars, seat, fenders. */
  box(0.14, 0.16, 1.05, frameMat, 0, 0.82, 0.02);
  box(0.1, 0.1, 0.95, frameMat, 0, 0.62, -0.24, -0.55);
  for (const sx of [-1, 1]) {
    box(0.06, 0.08, 0.74, frameMat, sx * 0.14, 0.42, 0.4);
    const fork = new T.Mesh(geo(new T.CylinderGeometry(0.035, 0.035, 0.74, 8)), metalMat);
    fork.position.set(sx * 0.13, 0.68, -0.62);
    fork.rotation.x = 0.3;
    tilt.add(fork);
  }
  box(0.64, 0.045, 0.045, metalMat, 0, 1.14, -0.5);
  box(0.26, 0.1, 0.62, seatMat, 0, 0.98, 0.32);
  box(0.18, 0.04, 0.5, frameMat, 0, 0.74, 0.62);
  box(0.16, 0.04, 0.42, frameMat, 0, 0.68, -0.72);
  box(0.3, 0.26, 0.04, frameMat, 0, 0.92, -0.84);
  box(0.16, 0.1, 0.05, lightMat, 0, 0.92, -0.87);

  /* Battery pack (accent) and motor (metal cylinder). */
  box(0.26, 0.36, 0.52, accentMat, 0, 0.72, -0.02);
  const motor = new T.Mesh(geo(new T.CylinderGeometry(0.17, 0.17, 0.24, 14)), metalMat);
  motor.rotation.z = Math.PI / 2;
  motor.position.set(0, 0.44, 0.06);
  tilt.add(motor);

  scene.add(bike);

  return {
    segments,
    cars,
    bike,
    tilt,
    frontWheel,
    rearWheel,
    dispose: () => {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
    },
  };
}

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
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;

  const keysRef = useRef<Keys>({ up: false, down: false, left: false, right: false });
  const touchRef = useRef<Touch>({ throttle: false, brake: false, left: false, right: false });

  const setPause = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
    if (v) keysRef.current = { up: false, down: false, left: false, right: false };
  }, []);
  const togglePause = useCallback(() => setPause(!pausedRef.current), [setPause]);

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
      const tag = (t as HTMLElement | null)?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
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
      /* Let a focused button handle its own Space/Enter activation. */
      if ((k === " " || k === "Enter") && (e.target as HTMLElement | null)?.tagName === "BUTTON") return;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") {
        e.preventDefault();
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
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause]);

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
      scene.background = new T.Color(0x070a0f);
      scene.fog = new T.Fog(0x070a0f, 55, 155);

      const camera = new T.PerspectiveCamera(62, width / height, 0.1, 280);
      camera.position.set(0, 2.6, 6.4);
      camera.lookAt(0, 1.0, -10);

      const hemi = new T.HemisphereLight(0xcfe0f2, 0x20242b, 1.65);
      scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 1.9);
      sun.position.set(-8, 16, 6);
      scene.add(sun);

      const world = buildWorld(T, scene, accentColor());
      const state: RideState = createRideState();
      let wheelSpin = 0;
      let elapsed = 0;
      let last = performance.now();
      let raf = 0;
      let bumpCooldown = 0;
      const still = prefersStill();

      const onResize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      };
      window.addEventListener("resize", onResize);

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (pausedRef.current || document.hidden) return;
        elapsed += dt;
        bumpCooldown = Math.max(0, bumpCooldown - dt);

        const keys = keysRef.current;
        const touch = touchRef.current;
        const input = {
          throttle: keys.up || touch.throttle ? 1 : 0,
          brake: keys.down || touch.brake ? 1 : 0,
          steer: (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0),
        };
        const next = stepRide(state, input, specRef.current, dt);
        Object.assign(state, next);

        /* Recycle road segments and move traffic. */
        const dz = state.speedMps * dt;
        for (const seg of world.segments) {
          seg.position.z += dz;
          if (seg.position.z > SEG_LEN + 12) seg.position.z -= SEG_LEN * SEG_COUNT;
        }
        for (const car of world.cars) {
          car.z += (state.speedMps + car.dir * car.speed) * dt;
          if (car.z > 30) {
            car.z = -SEG_LEN * SEG_COUNT - 10 - rand(car.lane + car.z) * 40;
          } else if (car.z < -SEG_LEN * SEG_COUNT - 60) {
            car.z = 26;
          }
          car.group.position.z = car.z;
          /* Soft bump if the rider steers into a car. */
          if (bumpCooldown <= 0 && Math.abs(car.z) < 2.9 && Math.abs(car.lane - state.lateralM) < 1.35) {
            state.speedMps *= 0.45;
            state.lateralM += car.lane > state.lateralM ? -0.25 : 0.25;
            bumpCooldown = 0.8;
          }
        }

        /* Bike visuals. */
        world.bike.position.x = state.lateralM;
        world.bike.rotation.y = state.headingRad;
        world.tilt.rotation.z = state.leanRad;
        wheelSpin += (state.speedMps * dt) / WHEEL_R;
        world.rearWheel.rotation.x = wheelSpin;
        world.frontWheel.rotation.x = wheelSpin;
        world.frontWheel.rotation.y = input.steer * 0.35;

        /* Camera: third person by default, optional first person. */
        const speedFactor = Math.min(1, state.speedMps / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        if (cameraRef.current === "first") {
          camera.position.set(state.lateralM, 1.42 + bob * 0.5, -0.12);
          camera.lookAt(state.lateralM + Math.sin(state.headingRad) * 10, 1.22, -12);
        } else {
          camera.position.set(state.lateralM * 0.55, 2.55 + bob, 6.35);
          camera.lookAt(state.lateralM * 0.8, 1.02, -10);
        }
        camera.rotation.z = still ? 0 : -state.leanRad * 0.12;

        renderer.render(scene, camera);
        if (speedRef.current) speedRef.current.textContent = String(Math.round(mphOf(state.speedMps)));
      };
      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        world.dispose();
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
  }, []);

  const hold = (key: keyof Touch) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* not fatal */
      }
      touchRef.current[key] = true;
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
      ) : (
        <>
          <div className="ride-hud ride-hud-top">
            <div className="ride-card ride-build">
              <span className="ride-kicker">Ride your setup · simulation prototype</span>
              <strong>{spec.motorLabel}</strong>
              <span>{spec.controllerLabel}</span>
              <span>{spec.packLabel}</span>
              <span className="ride-lab-top">
                Lab top speed {spec.topSpeedMph.toFixed(1)} mph · {spec.weightLb} lb rider
              </span>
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
              <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                Exit ride
              </button>
            </div>
          </div>

          <div className="ride-speed" aria-label="Current speed">
            <span className="ride-speed-num" ref={speedRef}>
              0
            </span>
            <span className="ride-speed-unit">mph</span>
            <span className="ride-speed-top">of {spec.topSpeedMph.toFixed(0)} mph lab top speed</span>
          </div>

          <p className="ride-disclaimer">Simulation prototype - not real riding guidance.</p>

          <div className="ride-legend" aria-hidden="true">
            <span><kbd>W</kbd>/<kbd>↑</kbd> throttle</span>
            <span><kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> brake</span>
            <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
            <span><kbd>P</kbd>/<kbd>Esc</kbd> pause</span>
            <span><kbd>C</kbd> camera</span>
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
