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
 * The world is a free-roam city generated in deterministic 64 m chunks (see
 * freeRoam.ts): go left, right or straight at any junction, ride into new chunks
 * that stream in ahead of you, and come back to the same streets.
 *
 * There is no rider avatar: both camera modes show the bike itself. Third person
 * is the default and shows the whole bike; first person looks over the bars.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Material, Mesh, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import {
  createRideState,
  mphOf,
  rideSpec,
  stepRide,
  type RideSpec,
  type RideState,
} from "./rideModel";
import { createFreeWorld } from "./freeRoam";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";
import "../styles/ride.css";

type Three = typeof import("three");

const WHEELIE_MAX = 0.42;

/* ------------------------------------------------------------------ input */

interface Keys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
  wheelie: boolean;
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
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;
  const [crash, setCrash] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef(0);
  const [hud, setHud] = useState<Hud>({ dist: 0, wheelieBest: 0, coins: 0, done: {} });

  const keysRef = useRef<Keys>({ up: false, down: false, left: false, right: false, wheelie: false });
  const touchRef = useRef<Touch>({ throttle: false, brake: false, left: false, right: false });

  const setPause = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
    if (v) {
      keysRef.current = { up: false, down: false, left: false, right: false, wheelie: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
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
      } else if (k === "r" || k === "R") {
        e.preventDefault();
        keys.wheelie = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") keys.up = false;
      else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") keys.down = false;
      else if (k === "a" || k === "A" || k === "ArrowLeft") keys.left = false;
      else if (k === "d" || k === "D" || k === "ArrowRight") keys.right = false;
      else if (k === "r" || k === "R") keys.wheelie = false;
    };
    const onBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false, wheelie: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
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
      scene.background = new T.Color(0x0a1016);
      scene.fog = new T.Fog(0x0a1016, 80, 235);

      const camera = new T.PerspectiveCamera(62, width / height, 0.08, 420);
      camera.position.set(0, 2.9, 6.4);
      camera.lookAt(0, 1.0, -10);

      scene.add(new T.HemisphereLight(0xd4e2f2, 0x262b31, 1.75));
      const sun = new T.DirectionalLight(0xffffff, 1.85);
      sun.position.set(-8, 16, 6);
      scene.add(sun);

      const accent = accentColor();
      const world = createFreeWorld(T, scene, { seed: 20261218, accent, quality: "high" });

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
      let safe = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw };
      let safeClock = 0;
      let wheelSpin = 0;
      let elapsed = 0;
      let last = performance.now();
      let raf = 0;
      let wheelie = 0;
      let wheelieCur = 0;
      let wheelieBest = 0;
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

      const startCrash = (speed: number, steerDir: number) => {
        crashing = true;
        crashT = 0;
        const yaw = state.yaw;
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        crashFw = new T.Vector3(fx, 0, fz);
        crashRight = new T.Vector3(-fz, 0, fx);
        crashGroundY = 0;
        /* Crash camera stays put behind the impact and watches the tumbling bike. */
        crashCamBase.set(
          bikeRoot.position.x - fx * 6.2 + crashRight.x * 1.8,
          3.0,
          bikeRoot.position.z - fz * 6.2 + crashRight.z * 1.8,
        );
        const chance = Math.sin(elapsed * 13.7 + 3);
        const flip = chance > 0 ? 1 : -1;
        bikeRoot.updateMatrixWorld(true);
        bikeBody.pos.copy(bikeRoot.position);
        bikeBody.quat.copy(bikeRoot.quaternion);
        bikeBody.vel
          .copy(crashFw)
          .multiplyScalar(speed * 0.6 + 1.4)
          .addScaledVector(crashRight, steerDir * 1.8)
          .add(new T.Vector3(0, 3.0 + Math.min(2.6, speed * 0.24), 0));
        bikeBody.ang.set(flip * (4 + Math.abs(chance) * 5), -steerDir * 3, flip * (5 + Math.abs(chance) * 4));
        wheelie = 0;
        invuln = 0;
        setCrash("Crashed into a building");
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
        setCrash(null);
        invuln = 1.3;
        state.speedMps = 0;
        state.leanRad = 0;
        state.headingRad = 0;
        state.x = safe.x;
        state.z = safe.z;
        state.yaw = safe.yaw;
        bikeRoot.position.set(safe.x, 0.02, safe.z);
        bikeRoot.rotation.set(0, -safe.yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        camInit = false;
        if (speedRef.current) speedRef.current.textContent = "0";
      };

      /* Put the bike at its spawn point before the first frame. */
      {
        const fx = Math.sin(state.yaw);
        const fz = -Math.cos(state.yaw);
        bikeRoot.position.set(state.x - fx * REAR_ABS, 0.02, state.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -state.yaw, 0);
        world.update(state.x, state.z, 0);
      }

      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
        last = now;
        if (pausedRef.current || document.hidden) return;
        elapsed += dt;
        invuln = Math.max(0, invuln - dt);

        /* ---------------- crash branch: tumble, then respawn */
        if (crashing) {
          crashT += dt;
          stepBody(bikeBody, 0.24, dt);
          bikeRoot.position.copy(bikeBody.pos);
          bikeRoot.quaternion.copy(bikeBody.quat);
          wheelSpin -= dt * 6;
          rearWheel.rotation.z = wheelSpin;
          frontWheel.rotation.z = wheelSpin;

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
          camera.position.copy(camPos);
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
        const next = stepRide(state, input, specRef.current, dt);

        const s = next.speedMps;
        const wheelieWant = keys.wheelie && s > 0.8 ? 1 : 0;
        wheelie += (wheelieWant - wheelie) * Math.min(1, dt * (wheelieWant ? 4.2 : 5.5));
        const wheelieAngle = wheelie * WHEELIE_MAX * Math.min(1, Math.max(0.35, s / 4));
        if (wheelie > 0.06 && s > 0.8) {
          wheelieCur += dt;
          if (wheelieCur > wheelieBest) wheelieBest = wheelieCur;
        } else if (wheelieWant === 0 && wheelie < 0.06) {
          wheelieCur = 0;
        }

        /* Building collision: crash and respawn at the last safe spot on the road. */
        const fx = Math.sin(next.yaw);
        const fz = -Math.cos(next.yaw);
        if (invuln <= 0 && s > 1.2 && world.collides(next.x + fx * 0.55, next.z + fz * 0.55, 0.42)) {
          startCrash(s, input.steer);
          renderer.render(scene, camera);
          return;
        }

        Object.assign(state, next);
        traveled += s * dt;
        safeClock += dt;
        if (safeClock > 0.6 && s > 0.5) {
          safeClock = 0;
          safe = { x: next.x, z: next.z, yaw: next.yaw };
        }

        /* Bike transform. */
        bikeRoot.position.set(next.x - fx * REAR_ABS, 0.02, next.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -next.yaw, 0);
        pitchNode.rotation.x = wheelieAngle;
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

        /* Camera: third person by default, optional first person (no rider avatar). */
        const speedFactor = Math.min(1, s / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        if (cameraRef.current === "first") {
          camDesired.set(next.x + fx * 0.22, 1.36 + bob + wheelieAngle * 0.25, next.z + fz * 0.22);
          camTarget.set(next.x + fx * 12, 1.18 + wheelieAngle * 1.8 + bob, next.z + fz * 12);
          camera.position.copy(camDesired);
          camera.up.set(0, 1, 0);
          camera.lookAt(camTarget);
          if (!still) camera.rotateZ(-next.leanRad * 0.1);
          camInit = false;
        } else {
          /* Third person sits back far enough to show the whole bike and both wheels. */
          camDesired.set(next.x - fx * 6.4, 3.0, next.z - fz * 6.4);
          camTarget.set(next.x + fx * 5, 1.0, next.z + fz * 5);
          if (!camInit) {
            camPos.copy(camDesired);
            camLook.copy(camTarget);
            camInit = true;
          } else {
            camPos.lerp(camDesired, 1 - Math.exp(-dt * 6));
            camLook.lerp(camTarget, 1 - Math.exp(-dt * 9));
          }
          camera.position.copy(camPos);
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          if (!still) camera.rotateZ(-next.leanRad * 0.08);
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
        }

        renderer.render(scene, camera);
      };

      raf = requestAnimationFrame(tick);

      cleanup = () => {
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        world.dispose();
        built.dispose();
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
            <span><kbd>R</kbd> wheelie</span>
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
