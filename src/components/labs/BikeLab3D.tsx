import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import type * as THREE from "three";
import "../../styles/bikelab.css";
import { hasWebGL } from "../../lib/webgl";

/**
 * BikeLab3D — a rotatable 3D e-bike with an eased acceleration model.
 *
 * Everything is built from primitives at mount (no downloads, no new dependency):
 * frame, wheels, hub motor, battery pack, controller, display, rider. There is no
 * exhaust, no engine block and no fuel tank — it is an e-bike.
 *
 * `three` is imported dynamically inside the effect, so the page's first paint never
 * waits on it. The render loop pauses off-screen and when the tab is hidden, and it
 * does not run at all under reduced motion: the scene is posed once and the readouts
 * update when a control changes.
 */

export type BikeLabQuality = "high" | "low";

export interface BikeLab3DProps {
  quality?: BikeLabQuality;
  className?: string;
}

interface Params {
  throttle: number;
  voltage: number;
  ah: number;
}

interface Api {
  paint: () => void;
  setStill: (still: boolean) => void;
  resetView: () => void;
  orbit: (dyaw: number, dpitch: number) => void;
}

const PRESETS = [
  { id: "stock", label: "Stock", throttle: 50, voltage: 48, ah: 14 },
  { id: "commuter", label: "Commuter", throttle: 35, voltage: 48, ah: 20 },
  { id: "max", label: "Max", throttle: 100, voltage: 72, ah: 30 },
] as const;

type PresetId = (typeof PRESETS)[number]["id"];

const WHEEL_R = 0.34;
const WEIGHT_KG = 95;
const GAUGE_MAX = 50;
const MPS_TO_MPH = 2.23694;

/** Teaching model, not a sizing tool: power -> drag-limited top speed, eased by mass. */
function physics(p: Params) {
  const currentA = (p.throttle / 100) * (6 + p.ah * 1.5);
  const powerW = p.voltage * currentA * 0.85;
  const vmaxMps = Math.cbrt(Math.max(0, powerW) / 0.55);
  const vmaxMph = vmaxMps * MPS_TO_MPH;
  const whPerMile = 18 + 0.02 * vmaxMph * vmaxMph;
  const rangeMi = (p.voltage * p.ah * 0.85) / whPerMile;
  const tau = 1.1 + WEIGHT_KG / 100;
  const unsafe = powerW > 3000 || currentA > 40;
  return { currentA, powerW, vmaxMph, rangeMi, tau, unsafe };
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

/** Builds the scene and returns a cleanup function. Called only in the browser. */
function mount(
  T: typeof import("three"),
  host: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: BikeLabQuality,
  paramsRef: { current: Params },
  stillRef: { current: boolean },
  apiRef: { current: Api | null },
  needleRef: { current: SVGGElement | null },
  speedRef: { current: HTMLSpanElement | null },
): () => void {
  const high = quality === "high";
  const renderer = new T.WebGLRenderer({ canvas, antialias: high, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1));
  renderer.setClearColor(0x000000, 0);

  const scene = new T.Scene();
  scene.fog = new T.Fog(0x040c1c, 9, 24);

  const camera = new T.PerspectiveCamera(38, 1, 0.1, 80);
  const target = new T.Vector3(0, 0.9, 0);

  /* ---------------------------------------------------------------- lights */
  scene.add(new T.HemisphereLight(0x9fdcff, 0x02060f, 1.15));
  const sun = new T.DirectionalLight(0xffffff, 1.7);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const rim = new T.PointLight(0x22d3ee, 14, 9);
  rim.position.set(-1.5, 1.6, 2.2);
  scene.add(rim);

  /* ---------------------------------------------------------------- materials */
  const mat = (color: number, opts: THREE.MeshStandardMaterialParameters = {}) =>
    new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.3, ...opts });
  const frameMat = mat(0x1e4a7a, { metalness: 0.7, roughness: 0.32 });
  const frameAccent = mat(0x22d3ee, { metalness: 0.4, roughness: 0.3, emissive: 0x0891b2, emissiveIntensity: 0.5 });
  const tireMat = mat(0x0a1220, { roughness: 0.95, metalness: 0.05 });
  const rimMat = mat(0x67e8f9, { metalness: 0.8, roughness: 0.25, emissive: 0x0891b2, emissiveIntensity: 0.25 });
  const spokeMat = mat(0x8fb0c9, { metalness: 0.9, roughness: 0.3 });
  const steelMat = mat(0x5f84a3, { metalness: 0.85, roughness: 0.35 });
  const darkMat = mat(0x07162e, { metalness: 0.4, roughness: 0.55 });
  const batteryMat = mat(0x0b2144, { metalness: 0.5, roughness: 0.4 });
  const glowMat = mat(0x22d3ee, { emissive: 0x22d3ee, emissiveIntensity: 1.4, roughness: 0.3 });
  const riderMat = mat(0x12305c, { roughness: 0.7, metalness: 0.1 });
  const helmetMat = mat(0x22d3ee, { roughness: 0.35, metalness: 0.3, emissive: 0x0891b2, emissiveIntensity: 0.35 });

  /* ---------------------------------------------------------------- helpers */
  const up = new T.Vector3(0, 1, 0);
  const tube = (
    a: [number, number, number],
    b: [number, number, number],
    r: number,
    m: THREE.Material,
    parent: THREE.Object3D,
  ) => {
    const va = new T.Vector3(...a);
    const vb = new T.Vector3(...b);
    const dir = new T.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new T.Mesh(new T.CylinderGeometry(r, r, len, 8), m);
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

  /* ---------------------------------------------------------------- bike */
  const bike = new T.Group();
  scene.add(bike);

  const makeWheel = (x: number) => {
    const g = new T.Group();
    g.position.set(x, WHEEL_R, 0);
    g.add(new T.Mesh(new T.TorusGeometry(0.3, 0.045, 10, 28), tireMat));
    g.add(new T.Mesh(new T.TorusGeometry(0.245, 0.016, 8, 28), rimMat));
    for (let i = 0; i < 10; i++) {
      const spoke = new T.Mesh(new T.CylinderGeometry(0.004, 0.004, 0.47, 5), spokeMat);
      spoke.rotation.z = (i / 10) * Math.PI;
      g.add(spoke);
    }
    const hub = new T.Mesh(new T.CylinderGeometry(0.035, 0.035, 0.11, 12), steelMat);
    hub.rotation.x = Math.PI / 2;
    g.add(hub);
    bike.add(g);
    return g;
  };
  const rearWheel = makeWheel(-0.72);
  const frontWheel = makeWheel(0.72);

  /* Hub motor in the rear wheel: the only motor on the bike. */
  const motor = new T.Mesh(new T.CylinderGeometry(0.125, 0.125, 0.13, 20), steelMat);
  motor.rotation.x = Math.PI / 2;
  rearWheel.add(motor);
  const motorRing = new T.Mesh(new T.TorusGeometry(0.128, 0.012, 8, 24), glowMat);
  rearWheel.add(motorRing);

  /* Frame geometry (bike faces +X). */
  const BB: [number, number, number] = [-0.05, 0.42, 0];
  const headBottom: [number, number, number] = [0.5, 0.82, 0];
  const headTop: [number, number, number] = [0.44, 1.02, 0];
  const seatTop: [number, number, number] = [-0.3, 1.02, 0];
  const rearAxle: [number, number, number] = [-0.72, WHEEL_R, 0];
  const frontAxle: [number, number, number] = [0.72, WHEEL_R, 0];

  tube(BB, headBottom, 0.032, frameMat, bike); // down tube
  tube(seatTop, headTop, 0.028, frameMat, bike); // top tube
  tube(BB, seatTop, 0.03, frameMat, bike); // seat tube
  tube(headBottom, headTop, 0.036, frameAccent, bike); // head tube
  tube(BB, rearAxle, 0.022, frameMat, bike); // chain stay
  tube(seatTop, rearAxle, 0.02, frameMat, bike); // seat stay
  tube(headBottom, frontAxle, 0.026, frameMat, bike); // fork
  tube([0.5, 0.82, 0.06], [0.72, WHEEL_R, 0.06], 0.016, frameMat, bike);
  tube([0.5, 0.82, -0.06], [0.72, WHEEL_R, -0.06], 0.016, frameMat, bike);

  /* Seat post + saddle. */
  tube(seatTop, [-0.35, 1.12, 0], 0.02, steelMat, bike);
  box(0.28, 0.055, 0.13, darkMat, -0.37, 1.15, 0, bike);

  /* Stem, handlebar, display. */
  tube(headTop, [0.46, 1.13, 0], 0.022, steelMat, bike);
  const bar = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.58, 8), darkMat);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(0.46, 1.13, 0);
  bike.add(bar);
  box(0.1, 0.065, 0.15, darkMat, 0.5, 1.18, 0, bike);
  box(0.012, 0.04, 0.11, glowMat, 0.552, 1.18, 0, bike);

  /* Battery pack on the down tube, with a cyan charge stripe. */
  const downAngle = Math.atan2(headBottom[1] - BB[1], headBottom[0] - BB[0]);
  const battery = box(0.5, 0.15, 0.13, batteryMat, 0.225, 0.64, 0, bike);
  battery.rotation.z = downAngle;
  const stripe = box(0.42, 0.022, 0.136, glowMat, 0.225, 0.64, 0, bike);
  stripe.rotation.z = downAngle;
  stripe.position.y += 0.062 * Math.cos(downAngle);
  stripe.position.x -= 0.062 * Math.sin(downAngle);

  /* Controller box near the bottom bracket. */
  box(0.19, 0.1, 0.11, darkMat, -0.02, 0.56, 0, bike);
  box(0.12, 0.012, 0.115, frameAccent, -0.02, 0.615, 0, bike);

  /* Crank + pedals. */
  const crank = new T.Mesh(new T.CylinderGeometry(0.025, 0.025, 0.22, 8), steelMat);
  crank.rotation.x = Math.PI / 2;
  crank.position.set(BB[0], BB[1], 0);
  bike.add(crank);
  box(0.16, 0.025, 0.02, steelMat, BB[0] + 0.06, BB[1] - 0.06, 0.12, bike);
  box(0.16, 0.025, 0.02, steelMat, BB[0] - 0.06, BB[1] + 0.06, -0.12, bike);
  box(0.1, 0.02, 0.07, darkMat, BB[0] + 0.13, BB[1] - 0.07, 0.16, bike);
  box(0.1, 0.02, 0.07, darkMat, BB[0] - 0.13, BB[1] + 0.07, -0.16, bike);

  /* Rider: hip pivot so a forward lean tilts the whole body. */
  const rider = new T.Group();
  rider.position.set(-0.22, 1.08, 0);
  bike.add(rider);
  tube([0, 0, 0], [0.34, 0.5, 0], 0.085, riderMat, rider); // torso
  const head = new T.Mesh(new T.SphereGeometry(0.105, 14, 12), riderMat);
  head.position.set(0.44, 0.68, 0);
  rider.add(head);
  const helmet = new T.Mesh(new T.SphereGeometry(0.118, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62), helmetMat);
  helmet.position.set(0.44, 0.69, 0);
  rider.add(helmet);
  tube([0.32, 0.46, 0.16], [0.66, 0.12, 0.24], 0.038, riderMat, rider); // arms
  tube([0.32, 0.46, -0.16], [0.66, 0.12, -0.24], 0.038, riderMat, rider);
  tube([0, -0.05, 0.1], [0.24, -0.32, 0.13], 0.05, riderMat, rider); // legs
  tube([0.24, -0.32, 0.13], [0.2, -0.62, 0.14], 0.042, riderMat, rider);
  tube([0, -0.05, -0.1], [0.24, -0.32, -0.13], 0.05, riderMat, rider);
  tube([0.24, -0.32, -0.13], [0.2, -0.62, -0.14], 0.042, riderMat, rider);

  /* ---------------------------------------------------------------- world */
  const ground = new T.Mesh(new T.PlaneGeometry(80, 80), mat(0x040c1c, { roughness: 1, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const road = new T.Mesh(new T.PlaneGeometry(80, 5.4), mat(0x07162e, { roughness: 0.9, metalness: 0.05 }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.006;
  scene.add(road);

  const walkMat = mat(0x0b2144, { roughness: 0.9, metalness: 0.05 });
  for (const z of [-3.1, 3.1]) {
    const walk = new T.Mesh(new T.BoxGeometry(80, 0.08, 0.8), walkMat);
    walk.position.set(0, 0.04, z);
    scene.add(walk);
  }

  const dashMat = mat(0x67e8f9, { emissive: 0x22d3ee, emissiveIntensity: 0.7, roughness: 0.4 });
  const dashes: THREE.Mesh[] = [];
  const DASH_SPAN = 28;
  for (let i = 0; i < 14; i++) {
    const dash = box(0.7, 0.012, 0.09, dashMat, -DASH_SPAN / 2 + i * (DASH_SPAN / 14), 0.014, 0, scene);
    dashes.push(dash);
  }

  /* Buildings on both sides, with a few lit windows. */
  let seed = 20261217;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const city = new T.Group();
  scene.add(city);
  const buildings: THREE.Group[] = [];
  const buildingCount = high ? 16 : 8;
  const bColors = [0x0b2144, 0x0e2a52, 0x12305c, 0x0a1d3a];
  for (let i = 0; i < buildingCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const g = new T.Group();
    const w = 1.1 + rnd() * 1.4;
    const h = 1.6 + rnd() * 3.4;
    const d = 1.4 + rnd() * 1.2;
    const body = new T.Mesh(new T.BoxGeometry(w, h, d), mat(bColors[i % bColors.length], { roughness: 0.8, metalness: 0.15 }));
    body.position.y = h / 2;
    g.add(body);
    const winMat = mat(0x67e8f9, { emissive: 0x22d3ee, emissiveIntensity: 1.1, roughness: 0.4 });
    const rows = high ? 3 : 2;
    for (let r = 0; r < rows; r++) {
      const win = new T.Mesh(new T.BoxGeometry(w * 0.5, 0.08, 0.02), winMat);
      win.position.set((rnd() - 0.5) * w * 0.3, h * (0.3 + r * 0.22), -side * (d / 2 + 0.011));
      g.add(win);
    }
    g.position.set(-16 + (i / buildingCount) * 32 + rnd() * 1.2, 0, side * (6.4 + rnd() * 2.6));
    city.add(g);
    buildings.push(g);
  }

  /* Drifting clouds. */
  const clouds: THREE.Mesh[] = [];
  const cloudMat = new T.MeshBasicMaterial({ color: 0x1e4a7a, transparent: true, opacity: 0.45 });
  for (let i = 0; i < (high ? 4 : 2); i++) {
    const cloud = new T.Mesh(new T.SphereGeometry(1, 10, 8), cloudMat);
    cloud.scale.set(2.4, 0.32, 0.9);
    cloud.position.set(-8 + i * 5, 5.2 + rnd() * 1.4, -5 - rnd() * 4);
    scene.add(cloud);
    clouds.push(cloud);
  }

  /* Wind streaks: horizontal lines whose count and speed scale with velocity. */
  const WIND_N = high ? 48 : 24;
  const windPos = new Float32Array(WIND_N * 6);
  const wx = new Float32Array(WIND_N);
  const wy = new Float32Array(WIND_N);
  const wz = new Float32Array(WIND_N);
  const wlen = new Float32Array(WIND_N);
  for (let i = 0; i < WIND_N; i++) {
    wx[i] = -4 + rnd() * 8;
    wy[i] = 0.3 + rnd() * 1.7;
    wz[i] = -1.8 + rnd() * 3.6;
    wlen[i] = 0.25 + rnd() * 0.45;
  }
  const windGeo = new T.BufferGeometry();
  windGeo.setAttribute("position", new T.BufferAttribute(windPos, 3));
  windGeo.setDrawRange(0, 0);
  const windMat = new T.LineBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0 });
  const wind = new T.LineSegments(windGeo, windMat);
  wind.frustumCulled = false;
  scene.add(wind);

  /* ---------------------------------------------------------------- state */
  let yaw = 0.62;
  let pitch = 0.2;
  let yawTarget = yaw;
  let pitchTarget = pitch;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastActive = 0;
  let speedMps = 0;
  let wheelAngle = 0;
  let lean = 0;
  let raf = 0;
  let running = false;
  let onScreen = true;
  let last = performance.now();

  const placeCamera = () => {
    const r = 4.6;
    const cp = Math.cos(pitch);
    camera.position.set(target.x + r * cp * Math.sin(yaw), target.y + r * Math.sin(pitch), target.z + r * cp * Math.cos(yaw));
    camera.lookAt(target);
  };

  const update = (dt: number, now: number) => {
    const p = paramsRef.current;
    const phys = physics(p);
    const targetMps = phys.vmaxMph / MPS_TO_MPH;
    if (dt > 0) {
      const tau = targetMps > speedMps ? phys.tau : 0.8;
      speedMps += (targetMps - speedMps) * (1 - Math.exp(-dt / tau));
    }
    const speedMph = speedMps * MPS_TO_MPH;

    /* Wheels roll with road speed. */
    wheelAngle += (speedMps / WHEEL_R) * dt;
    rearWheel.rotation.z = -wheelAngle;
    frontWheel.rotation.z = -wheelAngle;

    /* Road, buildings and clouds scroll past. */
    for (const dash of dashes) {
      dash.position.x -= speedMps * dt;
      if (dash.position.x < -DASH_SPAN / 2) dash.position.x += DASH_SPAN;
    }
    for (const b of buildings) {
      b.position.x -= speedMps * dt * 0.35;
      if (b.position.x < -16) b.position.x += 32;
    }
    for (const c of clouds) {
      c.position.x -= dt * 0.25;
      if (c.position.x < -12) c.position.x += 24;
    }

    /* Rider leans forward with acceleration. */
    const accel = targetMps - speedMps;
    const leanTarget = clamp(accel * 0.28, 0, 0.2);
    lean += (leanTarget - lean) * (1 - Math.exp(-dt * 4));
    rider.rotation.z = -lean;

    /* Wind streaks. */
    const visible = Math.min(WIND_N, Math.floor((speedMph / GAUGE_MAX) * WIND_N * 1.25));
    for (let i = 0; i < visible; i++) {
      wx[i] -= (4 + speedMph * 0.55) * dt;
      if (wx[i] < -4) {
        wx[i] = 4 + rnd() * 2;
        wy[i] = 0.3 + rnd() * 1.7;
        wz[i] = -1.8 + rnd() * 3.6;
      }
      const o = i * 6;
      windPos[o] = wx[i];
      windPos[o + 1] = wy[i];
      windPos[o + 2] = wz[i];
      windPos[o + 3] = wx[i] + wlen[i];
      windPos[o + 4] = wy[i];
      windPos[o + 5] = wz[i];
    }
    (windGeo.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    windGeo.setDrawRange(0, visible * 2);
    windMat.opacity = Math.min(0.75, speedMph / 60);

    /* Camera orbit: drag wins, then a slow auto-rotate when idle. */
    if (!dragging && now - lastActive > 2500 && !stillRef.current) yawTarget += dt * 0.12;
    yaw += (yawTarget - yaw) * (1 - Math.exp(-dt * 8));
    pitch += (pitchTarget - pitch) * (1 - Math.exp(-dt * 8));
    placeCamera();

    /* Gauge needle + numeric readout, written straight to the DOM. */
    const angle = -120 + clamp(speedMph / GAUGE_MAX, 0, 1) * 240;
    if (needleRef.current) needleRef.current.style.transform = `rotate(${angle}deg)`;
    if (speedRef.current) speedRef.current.textContent = String(Math.round(speedMph));
  };

  const render = () => renderer.render(scene, camera);

  const paint = () => {
    if (stillRef.current) {
      const phys = physics(paramsRef.current);
      speedMps = phys.vmaxMph / MPS_TO_MPH;
    }
    update(0, performance.now());
    render();
  };

  const step = (now: number) => {
    if (!running) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    update(dt, now);
    render();
    if (stillRef.current || !onScreen || document.hidden) {
      running = false;
      return;
    }
    raf = requestAnimationFrame(step);
  };

  const start = () => {
    if (running || stillRef.current || !onScreen || document.hidden) return;
    running = true;
    last = performance.now();
    raf = requestAnimationFrame(step);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(raf);
  };

  const resize = () => {
    const w = host.clientWidth || 640;
    const h = host.clientHeight || 360;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!running) {
      update(0, performance.now());
      render();
    }
  };

  /* ---------------------------------------------------------------- events */
  const onPointerDown = (e: PointerEvent) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    lastActive = performance.now();
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    yawTarget -= dx * 0.008;
    pitchTarget = clamp(pitchTarget + dy * 0.006, -0.08, 0.85);
    lastActive = performance.now();
    if (stillRef.current) {
      yaw = yawTarget;
      pitch = pitchTarget;
      update(0, performance.now());
      render();
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    dragging = false;
    lastActive = performance.now();
    canvas.releasePointerCapture?.(e.pointerId);
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  const onVisibility = () => {
    if (document.hidden) stop();
    else start();
  };
  document.addEventListener("visibilitychange", onVisibility);

  const io = new IntersectionObserver(
    (entries) => {
      onScreen = entries.some((e) => e.isIntersecting);
      if (onScreen) start();
      else stop();
    },
    { threshold: 0.05 },
  );
  io.observe(host);

  const ro = new ResizeObserver(resize);
  ro.observe(host);

  apiRef.current = {
    paint,
    setStill: (s: boolean) => {
      if (s) {
        stop();
        paint();
      } else {
        start();
      }
    },
    resetView: () => {
      yawTarget = 0.62;
      pitchTarget = 0.2;
      lastActive = performance.now();
      if (stillRef.current) {
        yaw = yawTarget;
        pitch = pitchTarget;
        update(0, performance.now());
        render();
      }
    },
    orbit: (dyaw: number, dpitch: number) => {
      yawTarget += dyaw;
      pitchTarget = clamp(pitchTarget + dpitch, -0.08, 0.85);
      lastActive = performance.now();
      if (stillRef.current) {
        yaw = yawTarget;
        pitch = pitchTarget;
        update(0, performance.now());
        render();
      }
    },
  };

  /* ---------------------------------------------------------------- boot */
  resize();
  if (stillRef.current) {
    paint();
  } else {
    update(0, performance.now());
    render();
    start();
  }

  return () => {
    stop();
    io.disconnect();
    ro.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerUp);
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
    renderer.dispose();
  };
}

export function BikeLab3D({ quality = "high", className }: BikeLab3DProps) {
  const [throttle, setThrottle] = useState<number>(PRESETS[0].throttle);
  const [voltage, setVoltage] = useState<number>(PRESETS[0].voltage);
  const [ah, setAh] = useState<number>(PRESETS[0].ah);
  const [preset, setPreset] = useState<PresetId | null>("stock");
  const [still, setStill] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);

  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const needleRef = useRef<SVGGElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const paramsRef = useRef<Params>({ throttle, voltage, ah });
  const stillRef = useRef(false);

  const stats = useMemo(() => physics({ throttle, voltage, ah }), [throttle, voltage, ah]);

  /* Reduced motion: OS setting or the site's Motion Off / Calm. */
  useEffect(() => {
    const mq = matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => {
      const m = document.documentElement.dataset.motion;
      setStill(mq.matches || m === "off" || m === "calm");
    };
    read();
    mq.addEventListener("change", read);
    const mo = new MutationObserver(read);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
    return () => {
      mq.removeEventListener("change", read);
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    paramsRef.current = { throttle, voltage, ah };
    apiRef.current?.paint();
  }, [throttle, voltage, ah]);

  useEffect(() => {
    stillRef.current = still;
    apiRef.current?.setStill(still);
  }, [still]);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;
    let disposed = false;
    let cleanup: (() => void) | null = null;
    void (async () => {
      try {
        const T = await import("three");
        if (disposed) return;
        if (!hasWebGL()) {
          setFailed(true);
          return;
        }
        cleanup = mount(T, host, canvas, quality, paramsRef, stillRef, apiRef, needleRef, speedRef);
        if (!disposed) setReady(true);
      } catch {
        if (!disposed) setFailed(true);
      }
    })();
    return () => {
      disposed = true;
      cleanup?.();
      apiRef.current = null;
    };
  }, [quality]);

  const applyPreset = (id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPreset(id);
    setThrottle(p.throttle);
    setVoltage(p.voltage);
    setAh(p.ah);
  };

  const reset = () => {
    applyPreset("stock");
    apiRef.current?.resetView();
  };

  const onCanvasKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (e.key === "ArrowLeft") apiRef.current?.orbit(-0.2, 0);
    else if (e.key === "ArrowRight") apiRef.current?.orbit(0.2, 0);
    else if (e.key === "ArrowUp") apiRef.current?.orbit(0, 0.08);
    else if (e.key === "ArrowDown") apiRef.current?.orbit(0, -0.08);
    else if (e.key === "Home") apiRef.current?.resetView();
    else return;
    e.preventDefault();
  };

  return (
    <section className={`bikelab ${className ?? ""}`.trim()} aria-labelledby="bikelab-title">
      <header className="bikelab-head">
        <div>
          <p className="bikelab-kicker">Simulation</p>
          <h2 id="bikelab-title" className="bikelab-title">
            Ride the setup
          </h2>
        </div>
        <div className="bikelab-presets" role="group" aria-label="Presets">
          {PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`ds-chip bikelab-preset${preset === p.id ? " is-on" : ""}`}
              aria-pressed={preset === p.id}
              onClick={() => applyPreset(p.id)}
            >
              {p.label}
            </button>
          ))}
          <button type="button" className="ds-btn bikelab-reset" onClick={reset}>
            Reset
          </button>
        </div>
      </header>

      <div className="bikelab-stage">
        <div className="bikelab-canvas-wrap" ref={hostRef}>
          <canvas
            ref={canvasRef}
            className="bikelab-canvas"
            tabIndex={0}
            role="img"
            aria-label="3D e-bike on a road. Drag or use the arrow keys to rotate."
            onKeyDown={onCanvasKey}
          />
          {!ready && !failed ? (
            <div className="bikelab-loading" role="status">
              Loading 3D…
            </div>
          ) : null}
          {failed ? <div className="bikelab-fallback">3D view unavailable. Numbers still work.</div> : null}

          <div className="bikelab-gauge" aria-hidden="true">
            <svg viewBox="0 0 120 120">
              <path className="bikelab-gauge-track" d="M 21.9 86 A 44 44 0 1 1 98.1 86" />
              <path className="bikelab-gauge-fill" d="M 21.9 86 A 44 44 0 1 1 98.1 86" />
              {[-120, -60, 0, 60, 120].map((a) => {
                const rad = (a * Math.PI) / 180;
                return (
                  <line
                    key={a}
                    className="bikelab-gauge-tick"
                    x1={60 + 38 * Math.sin(rad)}
                    y1={64 - 38 * Math.cos(rad)}
                    x2={60 + 44 * Math.sin(rad)}
                    y2={64 - 44 * Math.cos(rad)}
                  />
                );
              })}
              <g ref={needleRef} className="bikelab-needle">
                <line x1="60" y1="64" x2="60" y2="26" />
                <circle cx="60" cy="64" r="4.5" />
              </g>
            </svg>
            <div className="bikelab-speed">
              <span ref={speedRef}>0</span>
              <small>mph</small>
            </div>
          </div>

          {stats.unsafe ? (
            <div className="bikelab-warn" role="status">
              Hot setup — check limits
            </div>
          ) : null}
          <p className="bikelab-hint">Drag to rotate</p>
        </div>

        <div className="bikelab-controls">
          <label className="bikelab-slider">
            <span className="bikelab-slider-top">
              <span>Throttle</span>
              <output>{throttle}%</output>
            </span>
            <input
              type="range"
              aria-label="Throttle"
              min={0}
              max={100}
              step={1}
              value={throttle}
              onChange={(e) => {
                setThrottle(Number(e.target.value));
                setPreset(null);
              }}
            />
          </label>
          <label className="bikelab-slider">
            <span className="bikelab-slider-top">
              <span>Pack voltage</span>
              <output>{voltage} V</output>
            </span>
            <input
              type="range"
              aria-label="Pack voltage"
              min={36}
              max={72}
              step={1}
              value={voltage}
              onChange={(e) => {
                setVoltage(Number(e.target.value));
                setPreset(null);
              }}
            />
          </label>
          <label className="bikelab-slider">
            <span className="bikelab-slider-top">
              <span>Pack size</span>
              <output>{ah} Ah</output>
            </span>
            <input
              type="range"
              aria-label="Pack size"
              min={8}
              max={30}
              step={1}
              value={ah}
              onChange={(e) => {
                setAh(Number(e.target.value));
                setPreset(null);
              }}
            />
          </label>

          <dl className="bikelab-readouts">
            <div>
              <dt>Power</dt>
              <dd>{Math.round(stats.powerW)} W</dd>
            </div>
            <div>
              <dt>Current</dt>
              <dd>{stats.currentA.toFixed(1)} A</dd>
            </div>
            <div>
              <dt>Top speed</dt>
              <dd>{stats.vmaxMph.toFixed(0)} mph</dd>
            </div>
            <div>
              <dt>Range</dt>
              <dd>{stats.rangeMi.toFixed(1)} mi</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>
  );
}
