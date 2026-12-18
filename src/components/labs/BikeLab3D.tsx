import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type * as THREE from "three";
import "../../styles/bikelab.css";
import { hasWebGL } from "../../lib/webgl";
import { buildBikeModel, type BikeMatFactory } from "./emotoBuild";
import type { BuildChoices } from "../../lib/buildModel";

/**
 * BikeLab3D — a rotatable 3D e-bike with an eased acceleration model.
 *
 * Everything is built from primitives at mount (no downloads, no new dependency):
 * frame, wheels, hub motor, battery pack, controller, display. There is no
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
  /** Optional action slot under the header, used by /labs for the Ride Your Setup entry. */
  rideEntry?: ReactNode;
  /** The saved build to show on the shared bike model. Falls back to stock defaults. */
  choices?: BuildChoices;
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
  choices?: BuildChoices,
): () => void {
  const high = quality === "high";
  const renderer = new T.WebGLRenderer({ canvas, antialias: high, alpha: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1));
  renderer.setClearColor(0x000000, 0);

  const scene = new T.Scene();
  /* Night-sky gradient: deep navy overhead, warmer city glow at the horizon. */
  const skyCanvas = document.createElement("canvas");
  skyCanvas.width = 16;
  skyCanvas.height = 256;
  const skyCtx = skyCanvas.getContext("2d");
  if (skyCtx) {
    const grad = skyCtx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, "#02061a");
    grad.addColorStop(0.42, "#081532");
    grad.addColorStop(0.7, "#12345a");
    grad.addColorStop(1, "#2b5574");
    skyCtx.fillStyle = grad;
    skyCtx.fillRect(0, 0, 16, 256);
    let seedStars = 7;
    for (let i = 0; i < 70; i++) {
      seedStars = (seedStars * 1664525 + 1013904223) >>> 0;
      const sx = (seedStars / 4294967296) * 16;
      seedStars = (seedStars * 1664525 + 1013904223) >>> 0;
      const sy = (seedStars / 4294967296) * 150;
      seedStars = (seedStars * 1664525 + 1013904223) >>> 0;
      const a = 0.25 + (seedStars / 4294967296) * 0.65;
      skyCtx.fillStyle = `rgba(220,235,255,${a.toFixed(2)})`;
      skyCtx.fillRect(sx, sy, 0.16, 0.3);
    }
  }
  const skyTex = new T.CanvasTexture(skyCanvas);
  skyTex.colorSpace = T.SRGBColorSpace;
  scene.background = skyTex;
  scene.fog = new T.Fog(0x0c1d33, 13, 54);

  const camera = new T.PerspectiveCamera(38, 1, 0.1, 120);
  const target = new T.Vector3(0, 0.7, 0);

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

  /* ---------------------------------------------------------------- shared bike model */
  /* Same builder and asset mapping as Build a Bike and Ride Your Setup, so the banner
     always shows the bike the reader is about to ride (saved build when there is one). */
  const bikeMats = new Map<string, THREE.Material>();
  const matFactory: BikeMatFactory = {
    solid(_part, hex, opts) {
      const key = `s:${hex}:${JSON.stringify(opts ?? {})}`;
      let m = bikeMats.get(key);
      if (!m) {
        m = mat(hex, (opts as THREE.MeshStandardMaterialParameters) ?? {});
        bikeMats.set(key, m);
      }
      return m;
    },
    accent(kind, _part, opts) {
      const key = `a:${kind}:${JSON.stringify(opts ?? {})}`;
      let m = bikeMats.get(key);
      if (!m) {
        const c = kind === "hi" ? 0xfff3d6 : 0x22d3ee;
        m = mat(c, {
          metalness: 0.4,
          roughness: 0.32,
          emissive: c,
          emissiveIntensity: 0.24,
          ...(opts as THREE.MeshStandardMaterialParameters),
        });
        bikeMats.set(key, m);
      }
      return m;
    },
  };
  const built = buildBikeModel(T, matFactory, choices, { quality: high ? "high" : "low" });
  const bike = new T.Group();
  bike.add(built.root);
  bike.position.y = 0.012;
  scene.add(bike);
  const rearWheel = built.rearWheel;
  const frontWheel = built.frontWheel;
  const wheelRadius = built.wheelRadius;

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

  /* ---------------------------------------------------------------- city street */
  /* Representative free-roam scenery, kept light: no world chunks, traffic or audio. */
  const ground = new T.Mesh(new T.PlaneGeometry(120, 120), mat(0x0d1712, { roughness: 1, metalness: 0 }));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const road = new T.Mesh(new T.PlaneGeometry(120, 5.6), mat(0x232a33, { roughness: 0.9, metalness: 0.05 }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.006;
  scene.add(road);

  const walkMat = mat(0x3a414c, { roughness: 0.92, metalness: 0.03 });
  const curbMat = mat(0x555e6b, { roughness: 0.8, metalness: 0.05 });
  for (const z of [-3.3, 3.3]) {
    const walk = new T.Mesh(new T.BoxGeometry(120, 0.14, 1.0), walkMat);
    walk.position.set(0, 0.07, z);
    scene.add(walk);
    const curb = new T.Mesh(new T.BoxGeometry(120, 0.04, 0.16), curbMat);
    curb.position.set(0, 0.15, z - Math.sign(z) * 0.42);
    scene.add(curb);
  }

  const paintMat = new T.MeshBasicMaterial({ color: 0xd8dee6 });
  const dashMat = new T.MeshBasicMaterial({ color: 0xe8c14a });
  const dashes: THREE.Mesh[] = [];
  const DASH_SPAN = 36;
  for (let i = 0; i < 16; i++) {
    const dash = box(1.4, 0.012, 0.14, dashMat, -DASH_SPAN / 2 + i * (DASH_SPAN / 16), 0.016, 0, scene);
    dashes.push(dash);
  }
  /* One crosswalk on each side of the hero bike, like the free-roam junctions. */
  for (const cx of [-5.4, 5.4]) {
    for (let k = -3; k <= 3; k++) {
      box(0.56, 0.012, 0.52, paintMat, cx, 0.018, k * 0.74, scene);
    }
    box(0.22, 0.012, 2.3, paintMat, cx + Math.sign(cx) * 0.72, 0.018, Math.sign(cx) * 1.35, scene);
  }

  /* Low-poly buildings with lit window grids, a streetlamp and a tree on each lot. */
  let seed = 20261217;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const city = new T.Group();
  scene.add(city);
  const buildings: THREE.Group[] = [];
  const buildingCount = high ? 14 : 7;
  const bColors = [0x1e2632, 0x252e3b, 0x1a222d, 0x2a3341, 0x242b38];
  const winOffMat = mat(0x0a1424, { roughness: 0.3, metalness: 0.2 });
  const winLitMat = mat(0x9ad8f5, { emissive: 0x67c8f0, emissiveIntensity: 1.2, roughness: 0.4 });
  const winWarmMat = mat(0xffe2a8, { emissive: 0xffc46b, emissiveIntensity: 1.15, roughness: 0.4 });
  const trunkMat = mat(0x3a2c20, { roughness: 0.95 });
  const leafMats = [mat(0x214534), mat(0x2a5238), mat(0x1b3b2c)];
  const poleMat = mat(0x2f3640, { metalness: 0.35, roughness: 0.5 });
  const lampMat = mat(0xfff0cc, { emissive: 0xffe6b0, emissiveIntensity: 1.3 });
  const treeGeo = new T.ConeGeometry(0.62, 1.7, 7);
  const trunkGeo = new T.CylinderGeometry(0.08, 0.12, 1.0, 6);
  for (let i = 0; i < buildingCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const g = new T.Group();
    const w = 2.0 + rnd() * 2.0;
    const h = 2.4 + rnd() * 4.6;
    const d = 2.2 + rnd() * 1.8;
    const body = new T.Mesh(new T.BoxGeometry(w, h, d), mat(bColors[i % bColors.length], { roughness: 0.85, metalness: 0.12 }));
    body.position.y = h / 2;
    g.add(body);
    const parapet = new T.Mesh(new T.BoxGeometry(w + 0.12, 0.16, d + 0.12), mat(bColors[(i + 2) % bColors.length], { roughness: 0.8 }));
    parapet.position.y = h + 0.08;
    g.add(parapet);
    const rows = Math.max(2, Math.floor(h / 0.85));
    const cols = Math.max(2, Math.floor(w / 0.62));
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const lit = rnd();
        const wm = lit > 0.72 ? (rnd() > 0.55 ? winWarmMat : winLitMat) : winOffMat;
        const win = new T.Mesh(new T.BoxGeometry(0.28, 0.36, 0.03), wm);
        win.position.set(-w / 2 + 0.42 + c * ((w - 0.84) / Math.max(1, cols - 1)), 0.55 + r * ((h - 0.9) / Math.max(1, rows - 1)), -side * (d / 2 + 0.016));
        g.add(win);
      }
    }
    /* Steady scrolling keeps the street from ever running dry. */
    g.position.set(-18 + (i / buildingCount) * 36 + rnd() * 1.2, 0, side * (6.4 + rnd() * 2.6));
    /* Tree on the sidewalk in front of the lot. */
    const tree = new T.Group();
    const trunk = new T.Mesh(trunkGeo, trunkMat);
    trunk.position.y = 0.5;
    tree.add(trunk);
    const leaf = new T.Mesh(treeGeo, leafMats[i % leafMats.length]);
    leaf.position.y = 1.75;
    tree.add(leaf);
    tree.position.set((rnd() - 0.5) * 1.4, 0, -side * (5.15 + rnd() * 0.25));
    tree.scale.setScalar(0.72 + rnd() * 0.22);
    g.add(tree);
    /* Streetlamp on the other edge of the lot. */
    const lamp = new T.Group();
    const pole = new T.Mesh(new T.CylinderGeometry(0.045, 0.065, 3.4, 6), poleMat);
    pole.position.y = 1.7;
    lamp.add(pole);
    const arm = box(1.0, 0.06, 0.06, poleMat, -side * 0.5, 3.35, 0, lamp);
    arm.rotation.y = 0.04;
    box(0.42, 0.1, 0.2, lampMat, -side * 0.95, 3.29, 0, lamp);
    lamp.position.set(-(rnd() - 0.5) * 1.6, 0, side * (5.05 + rnd() * 0.2));
    g.add(lamp);
    city.add(g);
    buildings.push(g);
  }

  /* Distant hills ring the scene and sit in the fog. */
  const hillMats = [new T.MeshBasicMaterial({ color: 0x11263f }), new T.MeshBasicMaterial({ color: 0x162f4d }), new T.MeshBasicMaterial({ color: 0x0d1d33 })];
  const hillGeo = new T.ConeGeometry(1, 1, 7);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + 0.2;
    const rad = 26 + rnd() * 10;
    const h = 4.5 + rnd() * 5.5;
    const hill = new T.Mesh(hillGeo, hillMats[i % hillMats.length]);
    hill.scale.set(6 + rnd() * 5, h, 6 + rnd() * 4);
    hill.position.set(Math.sin(a) * rad, h / 2 - 0.2, Math.cos(a) * rad);
    scene.add(hill);
  }
  /* Moon low over the skyline. */
  const moon = new T.Mesh(new T.SphereGeometry(1.05, 18, 14), new T.MeshBasicMaterial({ color: 0xdbe8ff }));
  moon.position.set(-11, 10.5, -24);
  scene.add(moon);

  /* Drifting clouds. */
  const clouds: THREE.Mesh[] = [];
  const cloudMat = new T.MeshBasicMaterial({ color: 0x2b4f76, transparent: true, opacity: 0.34 });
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
  let pitch = 0.24;
  let yawTarget = yaw;
  let pitchTarget = pitch;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let lastActive = 0;
  let speedMps = 0;
  let wheelAngle = 0;
  let lastNeedleAngle = NaN;
  let lastSpeedText = "";
  let raf = 0;
  let running = false;
  let onScreen = true;
  let last = performance.now();

  const placeCamera = () => {
    /* Radius stays inside the 5 m sidewalk line so trees and lamps never block the bike. */
    const r = 4.0;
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
    wheelAngle += (speedMps / wheelRadius) * dt;
    rearWheel.rotation.z = -wheelAngle;
    frontWheel.rotation.z = -wheelAngle;

    /* Road, buildings and clouds scroll past. */
    for (const dash of dashes) {
      dash.position.x -= speedMps * dt;
      if (dash.position.x < -DASH_SPAN / 2) dash.position.x += DASH_SPAN;
    }
    for (const b of buildings) {
      b.position.x -= speedMps * dt * 0.35;
      if (b.position.x < -18) b.position.x += 36;
    }
    for (const c of clouds) {
      c.position.x -= dt * 0.25;
      if (c.position.x < -12) c.position.x += 24;
    }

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

    /* Gauge needle + numeric readout, written straight to the DOM. Only write when the value
       actually moves: the needle has a CSS transition, and re-setting the same (or a
       sub-0.1-degree) angle every frame restarted that transition forever. */
    const angle = Math.round((-120 + clamp(speedMph / GAUGE_MAX, 0, 1) * 240) * 10) / 10;
    if (needleRef.current && angle !== lastNeedleAngle) {
      lastNeedleAngle = angle;
      needleRef.current.style.transform = `rotate(${angle}deg)`;
    }
    const speedText = String(Math.round(speedMph));
    if (speedRef.current && speedText !== lastSpeedText) {
      lastSpeedText = speedText;
      speedRef.current.textContent = speedText;
    }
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
      pitchTarget = 0.24;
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
    built.dispose();
    skyTex.dispose();
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(m)) m.forEach((x) => x.dispose());
      else m?.dispose();
    });
    for (const m of bikeMats.values()) m.dispose();
    renderer.dispose();
  };
}

export function BikeLab3D({ quality = "high", className, rideEntry, choices }: BikeLab3DProps) {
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
  const choicesRef = useRef<BuildChoices | undefined>(choices);
  choicesRef.current = choices;
  const c = choices;
  const buildKey = [
    c?.frameId, c?.wheelId, c?.frontWheelId, c?.treadId, c?.colorId, c?.batteryId,
    c?.series, c?.ampHours, c?.motorId, c?.controllerId, c?.suspId,
  ].join("|");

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
        cleanup = mount(T, host, canvas, quality, paramsRef, stillRef, apiRef, needleRef, speedRef, choicesRef.current);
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
    // The shared bike model rebuilds when the saved build changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quality, buildKey]);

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

      {rideEntry ? <div className="bikelab-ride">{rideEntry}</div> : null}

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
