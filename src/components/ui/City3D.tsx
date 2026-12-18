import { useEffect, useRef } from "react";
import type * as ThreeNS from "three";
import "../../styles/city3d.css";
import { hasWebGL } from "../../lib/webgl";

/**
 * City3D — the site-wide night city, rendered with three.js.
 *
 * Replaces the 2D SVG backdrop with a real scene: a ground plane with roads,
 * lane dashes, crosswalks and raised sidewalks; three rows of instanced
 * buildings with lit windows; moving traffic with head/tail lights; drifting
 * clouds; a slow day/night cycle in the same navy/cyan palette; pointer
 * parallax; a varied skyline of plain towers, setback towers, slabs, spired
 * towers and towers with rooftop plant; and a passing e-bike easter egg.
 *
 * Cost control:
 * - `three` is imported dynamically inside the effect, so it stays out of the
 *   initial bundle and the prerendered HTML is just an empty host div.
 * - Rendering pauses when the host is off-screen or the tab is hidden.
 * - Pixel ratio is capped at 1.5 (high) / 1.0 (low); low quality also drops
 *   building/car counts and clouds.
 * - Reduced motion (or `data-motion="off" | "calm"`) draws one still frame.
 * - Everything is procedural: no textures or models are fetched.
 */

export interface City3DProps {
  quality?: "high" | "low";
  /** Slow day/night cycle in the same navy/cyan palette. Default true. */
  cycle?: boolean;
  className?: string;
}

/* ------------------------------------------------------------------ helpers */

/** Deterministic PRNG so every mount builds the same city. */
function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type BuildingKind = "box" | "setback" | "slab" | "spire" | "penta";

interface Building {
  x: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: BuildingKind;
  /** Height of the highest point (roof, crown or mast tip). */
  topY: number;
}

/** One instanced part: a unit box or cylinder scaled and placed in the city. */
interface Part {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

interface Car {
  x: number;
  z: number;
  dir: 1 | -1;
  speed: number;
  len: number;
}

interface Cloud {
  mesh: ThreeNS.Mesh;
  speed: number;
}

/** A small canvas of lit windows: warm-white and cyan only. */
function makeWindowTexture(THREE: typeof import("three")): ThreeNS.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#07162e";
    ctx.fillRect(0, 0, 128, 256);
    const rand = seeded(991);
    const cols = 6;
    const rows = 12;
    const cw = 128 / cols;
    const ch = 256 / rows;
    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        const lit = rand() < 0.44;
        const warm = rand() < 0.68;
        ctx.fillStyle = lit ? (warm ? "#ffe6b8" : "#67e8f9") : "#0a1e3c";
        const w = cw * 0.52;
        const h = ch * 0.5;
        ctx.fillRect(col * cw + (cw - w) / 2, r * ch + (ch - h) / 2, w, h);
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 2;
  return tex;
}

function makeCloudTexture(THREE: typeof import("three")): ThreeNS.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createRadialGradient(64, 32, 4, 64, 32, 62);
    g.addColorStop(0, "rgba(165,243,252,0.5)");
    g.addColorStop(0.5, "rgba(103,232,249,0.16)");
    g.addColorStop(1, "rgba(103,232,249,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeTrailTexture(THREE: typeof import("three")): ThreeNS.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext("2d");
  if (ctx) {
    const g = ctx.createLinearGradient(0, 0, 128, 0);
    g.addColorStop(0, "rgba(34,211,238,0)");
    g.addColorStop(0.7, "rgba(34,211,238,0.35)");
    g.addColorStop(1, "rgba(165,243,252,0.95)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ scene */

function init(
  THREE: typeof import("three"),
  host: HTMLDivElement,
  quality: "high" | "low",
  cycle: boolean,
): () => void {
  const high = quality === "high";
  if (!hasWebGL()) return () => {};

  let renderer: ThreeNS.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      antialias: high,
      alpha: false,
      powerPreference: high ? "high-performance" : "low-power",
    });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 1));
  renderer.setClearColor(0x02060f, 1);
  const canvas = renderer.domElement;
  canvas.className = "city3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const nightSky = new THREE.Color(0x02060f);
  const dawnSky = new THREE.Color(0x0b2144);
  const nightFog = new THREE.Color(0x040c1c);
  const dawnFog = new THREE.Color(0x12305c);
  const sky = nightSky.clone();
  scene.background = sky;
  scene.fog = new THREE.Fog(0x040c1c, 55, 205);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 420);
  const baseCam = new THREE.Vector3(0, 16, 48);
  const lookAt = new THREE.Vector3(0, 7, -18);
  camera.position.copy(baseCam);
  camera.lookAt(lookAt);

  /* ---- lights (no shadow maps) ---- */
  const hemi = new THREE.HemisphereLight(0x67e8f9, 0x02060f, 0.8);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xbfe9ff, 0.85);
  sun.position.set(30, 60, 40);
  scene.add(sun);

  /* ---- ground, roads, sidewalks ---- */
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x040b18 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(420, 420), groundMat);
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);

  const roadMat = new THREE.MeshLambertMaterial({ color: 0x071120 });
  const avenue = new THREE.Mesh(new THREE.PlaneGeometry(240, 12), roadMat);
  avenue.rotation.x = -Math.PI / 2;
  avenue.position.set(0, 0.02, 8);
  scene.add(avenue);
  for (const rx of [-44, 44]) {
    const cross = new THREE.Mesh(new THREE.PlaneGeometry(8, 120), roadMat);
    cross.rotation.x = -Math.PI / 2;
    cross.position.set(rx, 0.021, -30);
    scene.add(cross);
  }

  const walkMat = new THREE.MeshLambertMaterial({ color: 0x0b2144 });
  const walkGeo = new THREE.BoxGeometry(1, 1, 1);
  const walks = new THREE.InstancedMesh(walkGeo, walkMat, 4);
  walks.frustumCulled = false;
  const dummy = new THREE.Object3D();
  const walkDefs: [number, number, number, number, number][] = [
    [0, 0.15, 1.4, 240, 2.4],
    [0, 0.15, 15.2, 240, 2.4],
    [-40.2, 0.15, -30, 2.4, 120],
    [40.2, 0.15, -30, 2.4, 120],
  ];
  walkDefs.forEach(([x, y, z, sx, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, 0.3, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    walks.setMatrixAt(i, dummy.matrix);
  });
  walks.instanceMatrix.needsUpdate = true;
  scene.add(walks);

  /* ---- lane dashes + crosswalks ---- */
  const dashMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.55 });
  const dashGeo = new THREE.BoxGeometry(1, 1, 1);
  const dashPos: [number, number, number, number, number][] = [];
  for (let x = -116; x <= 116; x += 7) {
    if (Math.abs(x + 44) < 6 || Math.abs(x - 44) < 6) continue;
    dashPos.push([x, 0.04, 8, 2.6, 0.16]);
  }
  for (const rx of [-44, 44]) {
    for (let z = -84; z <= 0; z += 7) dashPos.push([rx, 0.04, z, 0.16, 2.6]);
  }
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, dashPos.length);
  dashes.frustumCulled = false;
  dashPos.forEach(([x, y, z, sx, sz], i) => {
    dummy.position.set(x, y, z);
    dummy.scale.set(sx, 0.02, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    dashes.setMatrixAt(i, dummy.matrix);
  });
  dashes.instanceMatrix.needsUpdate = true;
  scene.add(dashes);

  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xd9f7ff, transparent: true, opacity: 0.42 });
  const zebraPos: [number, number][] = [];
  for (const rx of [-44, 44]) {
    for (let z = 2.8; z <= 13.2; z += 1.6) zebraPos.push([rx, z]);
  }
  const zebras = new THREE.InstancedMesh(dashGeo, zebraMat, zebraPos.length);
  zebras.frustumCulled = false;
  zebraPos.forEach(([x, z], i) => {
    dummy.position.set(x, 0.045, z);
    dummy.scale.set(0.55, 0.02, 1.0);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    zebras.setMatrixAt(i, dummy.matrix);
  });
  zebras.instanceMatrix.needsUpdate = true;
  scene.add(zebras);

  /* ---- buildings ---- */
  const rand = seeded(20261217);
  const buildings: Building[] = [];
  const rows = [
    { z: -8, count: high ? 14 : 9, wMin: 6, wMax: 10, hMin: 9, hMax: 24, dMin: 6, dMax: 9 },
    { z: -27, count: high ? 16 : 10, wMin: 7, wMax: 12, hMin: 16, hMax: 40, dMin: 8, dMax: 12 },
    { z: -50, count: high ? 18 : 11, wMin: 8, wMax: 14, hMin: 24, hMax: 58, dMin: 10, dMax: 14 },
  ];
  /* Kind mix: the near row is mostly plain blocks and slabs; the back rows carry
     more setback towers, spires and rooftop plant so the skyline has depth. */
  const pickKind = (rowIndex: number): BuildingKind => {
    const r = rand();
    if (rowIndex === 0) {
      if (r < 0.36) return "box";
      if (r < 0.58) return "slab";
      if (r < 0.84) return "setback";
      if (r < 0.94) return "penta";
      return "spire";
    }
    if (r < 0.22) return "box";
    if (r < 0.5) return "setback";
    if (r < 0.8) return "spire";
    if (r < 0.92) return "penta";
    return "slab";
  };
  rows.forEach((row, ri) => {
    const span = 190;
    const step = span / row.count;
    for (let i = 0; i < row.count; i++) {
      const x = -span / 2 + step * (i + 0.5) + (rand() - 0.5) * step * 0.25;
      if (Math.abs(x + 44) < 8 || Math.abs(x - 44) < 8) continue;
      const w = row.wMin + rand() * (row.wMax - row.wMin);
      const d = row.dMin + rand() * (row.dMax - row.dMin);
      const kind = pickKind(ri);
      let h = row.hMin + rand() * (row.hMax - row.hMin);
      if (kind === "slab") h *= 0.58;
      if (kind === "setback") h *= 1.08;
      buildings.push({ x, z: row.z + (rand() - 0.5) * 3, w, h, d, kind, topY: h });
    }
  });

  /* Each silhouette is assembled from a few instanced parts: windowed tiers in one
     mesh, and unlit roof plant (penthouses, water tanks, masts) in three more. */
  const tiers: Part[] = [];
  const roofBoxes: Part[] = [];
  const masts: Part[] = [];
  const tanks: Part[] = [];
  const beaconDefs: { x: number; y: number; z: number }[] = [];

  for (const b of buildings) {
    const { x, z, w, h, d } = b;
    if (b.kind === "slab") {
      tiers.push({ x, y: 0, z, sx: w * 1.5, sy: h, sz: d * 1.05 });
      b.topY = h;
      roofBoxes.push({ x: x - w * 0.46, y: h, z, sx: w * 0.5, sy: 1.2, sz: d * 0.62 });
      roofBoxes.push({ x: x + w * 0.4, y: h, z, sx: w * 0.3, sy: 0.8, sz: d * 0.5 });
    } else if (b.kind === "setback") {
      const h1 = h * 0.58;
      const h2 = (h - h1) * 0.7;
      const h3 = h - h1 - h2;
      tiers.push({ x, y: 0, z, sx: w, sy: h1, sz: d });
      tiers.push({ x, y: h1, z, sx: w * 0.7, sy: h2, sz: d * 0.7 });
      tiers.push({ x, y: h1 + h2, z, sx: w * 0.42, sy: h3, sz: d * 0.42 });
      b.topY = h;
      if (rand() < 0.55) {
        const mh = 2 + rand() * 3.5;
        masts.push({ x, y: h, z, sx: 1, sy: mh, sz: 1 });
        b.topY = h + mh;
      }
    } else if (b.kind === "spire") {
      const bw = w * 0.84;
      const bd = d * 0.84;
      const crown = Math.max(0.9, h * 0.08);
      const shaft = h - crown;
      tiers.push({ x, y: 0, z, sx: bw, sy: shaft, sz: bd });
      tiers.push({ x, y: shaft, z, sx: bw * 0.62, sy: crown, sz: bd * 0.62 });
      const mh = 4 + rand() * 7;
      masts.push({ x, y: h, z, sx: 1, sy: mh, sz: 1 });
      b.topY = h + mh;
    } else if (b.kind === "penta") {
      tiers.push({ x, y: 0, z, sx: w, sy: h, sz: d });
      b.topY = h;
      const pw = w * (0.34 + rand() * 0.2);
      const ph = 1.2 + rand() * 1.8;
      roofBoxes.push({ x: x - w * 0.14, y: h, z: z + d * 0.08, sx: pw, sy: ph, sz: pw * 0.9 });
      if (rand() < 0.6) {
        const dia = Math.min(w * 0.2, 2.1);
        tanks.push({ x: x + w * 0.24, y: h, z: z - d * 0.12, sx: dia, sy: 1.6 + rand() * 0.9, sz: dia });
      }
    } else {
      tiers.push({ x, y: 0, z, sx: w, sy: h, sz: d });
      b.topY = h;
      if (rand() < 0.4) {
        roofBoxes.push({
          x: x + (rand() - 0.5) * w * 0.3,
          y: h,
          z,
          sx: w * 0.32,
          sy: 0.7 + rand() * 0.8,
          sz: d * 0.32,
        });
      }
    }
    if (b.h > 26 || b.kind === "spire") beaconDefs.push({ x, y: b.topY + 0.6, z });
  }

  const winTex = makeWindowTexture(THREE);
  const bGeo = new THREE.BoxGeometry(1, 1, 1);
  /* Map the top and bottom faces to the dark facade margin so roofs do not show windows. */
  const uv = bGeo.attributes.uv as ThreeNS.BufferAttribute;
  for (let i = 8; i < 16; i++) uv.setXY(i, 0.02, 0.02);
  uv.needsUpdate = true;
  bGeo.translate(0, 0.5, 0);
  const bMat = new THREE.MeshLambertMaterial({
    map: winTex,
    emissive: 0xffffff,
    emissiveMap: winTex,
    emissiveIntensity: 1.15,
  });

  const addParts = (geo: ThreeNS.BufferGeometry, mat: ThreeNS.Material, parts: Part[]): void => {
    if (!parts.length) return;
    const mesh = new THREE.InstancedMesh(geo, mat, parts.length);
    mesh.frustumCulled = false;
    parts.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.scale.set(p.sx, p.sy, p.sz);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    scene.add(mesh);
  };

  addParts(bGeo, bMat, tiers);

  const roofGeo = new THREE.BoxGeometry(1, 1, 1);
  roofGeo.translate(0, 0.5, 0);
  addParts(roofGeo, new THREE.MeshLambertMaterial({ color: 0x0f2a52, emissive: 0x07162e, emissiveIntensity: 0.5 }), roofBoxes);

  const mastGeo = new THREE.CylinderGeometry(0.09, 0.14, 1, 6);
  mastGeo.translate(0, 0.5, 0);
  addParts(mastGeo, new THREE.MeshLambertMaterial({ color: 0x1e4a7a, emissive: 0x0b2144, emissiveIntensity: 0.6 }), masts);

  const tankGeo = new THREE.CylinderGeometry(0.5, 0.5, 1, 10);
  tankGeo.translate(0, 0.5, 0);
  addParts(tankGeo, new THREE.MeshLambertMaterial({ color: 0x14335e, emissive: 0x07162e, emissiveIntensity: 0.4 }), tanks);

  /* ---- rooftop beacons ---- */
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, opacity: 0.9 });
  const beacons = new THREE.InstancedMesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), beaconMat, Math.max(1, beaconDefs.length));
  beacons.frustumCulled = false;
  beaconDefs.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.set(1, 1, 1);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    beacons.setMatrixAt(i, dummy.matrix);
  });
  beacons.instanceMatrix.needsUpdate = true;
  beacons.count = beaconDefs.length;
  scene.add(beacons);

  /* ---- traffic ---- */
  const carCount = high ? 18 : 8;
  const cars: Car[] = [];
  for (let i = 0; i < carCount; i++) {
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    cars.push({
      x: -110 + rand() * 220,
      z: dir === 1 ? 5.2 : 10.8,
      dir,
      speed: 9 + rand() * 7,
      len: 2.4 + rand() * 0.9,
    });
  }
  const carGeo = new THREE.BoxGeometry(1, 1, 1);
  const carMat = new THREE.MeshLambertMaterial({ color: 0x12305c, emissive: 0x0b2144, emissiveIntensity: 0.6 });
  const carMesh = new THREE.InstancedMesh(carGeo, carMat, cars.length);
  carMesh.frustumCulled = false;
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const lightMesh = new THREE.InstancedMesh(carGeo, lightMat, cars.length * 4);
  lightMesh.frustumCulled = false;
  const headCol = new THREE.Color(0xfff3d6);
  const tailCol = new THREE.Color(0x22d3ee);
  cars.forEach((_, i) => {
    lightMesh.setColorAt(i * 4, headCol);
    lightMesh.setColorAt(i * 4 + 1, headCol);
    lightMesh.setColorAt(i * 4 + 2, tailCol);
    lightMesh.setColorAt(i * 4 + 3, tailCol);
  });
  if (lightMesh.instanceColor) lightMesh.instanceColor.needsUpdate = true;
  scene.add(carMesh);
  scene.add(lightMesh);

  /* ---- clouds ---- */
  const clouds: Cloud[] = [];
  let cloudTex: ThreeNS.CanvasTexture | null = null;
  if (high) {
    cloudTex = makeCloudTexture(THREE);
    const cloudMat = new THREE.MeshBasicMaterial({
      map: cloudTex,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      fog: false,
    });
    const cloudGeo = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 5; i++) {
      const mesh = new THREE.Mesh(cloudGeo, cloudMat);
      mesh.position.set(-130 + rand() * 260, 28 + rand() * 16, -58 - rand() * 34);
      mesh.scale.set(46 + rand() * 26, 15 + rand() * 9, 1);
      scene.add(mesh);
      clouds.push({ mesh, speed: 0.6 + rand() * 0.9 });
    }
  }

  /* ---- passing e-bike easter egg (no exhaust, no engine) ---- */
  const ebike = new THREE.Group();
  const ebikeDark = new THREE.MeshLambertMaterial({ color: 0x0b2144 });
  const ebikeCyan = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const ebikeBright = new THREE.MeshBasicMaterial({ color: 0x67e8f9 });
  const ebikeTire = new THREE.MeshLambertMaterial({ color: 0x050d1c });
  const spokes: ThreeNS.Mesh[] = [];
  for (const wx of [-0.78, 0.78]) {
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.08, 8, 18), ebikeTire);
    tire.position.set(wx, 0.58, 0);
    ebike.add(tire);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.03, 6, 16), ebikeBright);
    rim.position.set(wx, 0.58, 0);
    ebike.add(rim);
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.04), ebikeBright);
    spoke.position.set(wx, 0.58, 0);
    ebike.add(spoke);
    spokes.push(spoke);
  }
  const tube = (w: number, h: number, d: number, x: number, y: number, rot: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ebikeDark);
    m.position.set(x, y, 0);
    m.rotation.z = rot;
    ebike.add(m);
  };
  tube(1.0, 0.09, 0.09, 0.0, 0.92, 0.18);
  tube(1.05, 0.09, 0.09, 0.12, 0.72, -0.55);
  tube(0.09, 0.7, 0.09, -0.32, 0.9, 0.2);
  tube(0.09, 0.62, 0.09, 0.56, 0.95, -0.25);
  const battery = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.24, 0.2), ebikeCyan);
  battery.position.set(0.06, 0.78, 0);
  battery.rotation.z = -0.55;
  ebike.add(battery);
  const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.24, 12), ebikeCyan);
  motor.rotation.x = Math.PI / 2;
  motor.position.set(-0.05, 0.56, 0);
  ebike.add(motor);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.62), ebikeDark);
  bar.position.set(0.62, 1.28, 0);
  ebike.add(bar);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.2), ebikeDark);
  seat.position.set(-0.42, 1.24, 0);
  ebike.add(seat);
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.58, 0.32), ebikeDark);
  torso.position.set(-0.16, 1.58, 0);
  torso.rotation.z = 0.28;
  ebike.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), ebikeDark);
  head.position.set(0.02, 2.0, 0);
  ebike.add(head);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.09, 0.09), ebikeDark);
  arm.position.set(0.28, 1.52, 0);
  arm.rotation.z = -0.5;
  ebike.add(arm);
  for (const lz of [-0.12, 0.12]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.55, 0.1), ebikeDark);
    leg.position.set(-0.1, 1.05, lz);
    leg.rotation.z = 0.15;
    ebike.add(leg);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), ebikeBright);
  lamp.position.set(0.7, 1.12, 0);
  ebike.add(lamp);
  const trailTex = makeTrailTexture(THREE);
  const trail = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.7),
    new THREE.MeshBasicMaterial({
      map: trailTex,
      transparent: true,
      opacity: 0.6,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    }),
  );
  trail.position.set(-2.3, 0.75, 0);
  ebike.add(trail);
  ebike.visible = false;
  scene.add(ebike);

  /* ---- state ---- */
  let nx = 0;
  let ny = 0;
  let camX = 0;
  let camY = 0;
  let t = 0;
  let raf = 0;
  let last = 0;
  let visible = true;
  let still = false;

  function updateCars(dt: number) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      c.x += (c.dir * c.speed * dt) / 1000;
      if (c.dir === 1 && c.x > 118) c.x = -118 - (i % 5) * 4;
      if (c.dir === -1 && c.x < -118) c.x = 118 + (i % 5) * 4;
      dummy.position.set(c.x, 0.55, c.z);
      dummy.scale.set(c.len, 0.85, 1.35);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      carMesh.setMatrixAt(i, dummy.matrix);
      const fx = c.x + c.dir * (c.len / 2 + 0.06);
      const rx = c.x - c.dir * (c.len / 2 + 0.06);
      dummy.scale.set(0.12, 0.2, 0.26);
      dummy.position.set(fx, 0.55, c.z - 0.42);
      dummy.updateMatrix();
      lightMesh.setMatrixAt(i * 4, dummy.matrix);
      dummy.position.set(fx, 0.55, c.z + 0.42);
      dummy.updateMatrix();
      lightMesh.setMatrixAt(i * 4 + 1, dummy.matrix);
      dummy.position.set(rx, 0.55, c.z - 0.42);
      dummy.updateMatrix();
      lightMesh.setMatrixAt(i * 4 + 2, dummy.matrix);
      dummy.position.set(rx, 0.55, c.z + 0.42);
      dummy.updateMatrix();
      lightMesh.setMatrixAt(i * 4 + 3, dummy.matrix);
    }
    carMesh.instanceMatrix.needsUpdate = true;
    lightMesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt: number) {
    /* day/night cycle in the same palette */
    const phase = cycle ? 0.5 - 0.5 * Math.cos((t / 90000) * Math.PI * 2) : 0;
    sky.copy(nightSky).lerp(dawnSky, phase);
    const bg = scene.background as ThreeNS.Color;
    bg.copy(sky);
    const fog = scene.fog as ThreeNS.Fog;
    fog.color.copy(nightFog).lerp(dawnFog, phase);
    bMat.emissiveIntensity = 1.2 - 0.35 * phase;
    hemi.intensity = 0.8 + 0.2 * phase;

    /* parallax */
    const px = still ? 0 : nx;
    const py = still ? 0 : ny;
    const k = dt > 0 ? 1 - Math.exp(-dt / 260) : 1;
    camX += (px * 2.4 - camX) * k;
    camY += (-py * 1.4 - camY) * k;
    camera.position.set(baseCam.x + camX, baseCam.y + camY, baseCam.z);
    camera.lookAt(lookAt.x + camX * 0.35, lookAt.y, lookAt.z);

    /* beacons pulse */
    beaconMat.opacity = 0.45 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.003));

    /* clouds drift */
    for (const c of clouds) {
      c.mesh.position.x += (c.speed * dt) / 1000;
      if (c.mesh.position.x > 150) c.mesh.position.x = -150;
    }

    updateCars(dt);

    /* e-bike pass: 7 s across, every 22 s */
    const ebPhase = t % 22000;
    if (ebPhase < 7000) {
      const p = ebPhase / 7000;
      ebike.visible = true;
      ebike.position.set(-125 + p * 250, 0.04 * Math.sin(t * 0.012), 13.6);
      const spin = (dt / 1000) * 14;
      for (const s of spokes) s.rotation.z -= spin;
    } else {
      ebike.visible = false;
    }
  }

  /* ---- loop control ---- */
  const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motionOff = () => {
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  };
  still = mq.matches || motionOff();

  function frame(now: number) {
    raf = 0;
    if (still || !visible || document.hidden) return;
    const dt = Math.min(50, Math.max(0, now - last));
    last = now;
    t += dt;
    update(dt);
    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  function kick() {
    if (raf || still || !visible || document.hidden) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  }
  function stop() {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }
  function syncMotion() {
    const next = mq.matches || motionOff();
    if (next === still) return;
    still = next;
    if (still) {
      stop();
      t = 0;
      camX = 0;
      camY = 0;
      update(0);
      renderer.render(scene, camera);
    } else {
      kick();
    }
  }

  /* ---- pointer: parallax only, no raycast or hover state ---- */
  const onPointerMove = (e: PointerEvent) => {
    nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    ny = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
  };
  const onPointerLeave = () => {
    nx = 0;
    ny = 0;
  };
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("blur", onPointerLeave);
  document.documentElement.addEventListener("pointerleave", onPointerLeave);

  /* ---- visibility ---- */
  const io = new IntersectionObserver(
    (entries) => {
      visible = entries[0]?.isIntersecting ?? true;
      if (visible) kick();
      else stop();
    },
    { threshold: 0 },
  );
  io.observe(host);
  const onVis = () => {
    if (document.hidden) stop();
    else kick();
  };
  document.addEventListener("visibilitychange", onVis);

  /* ---- resize ---- */
  function resize() {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (still) renderer.render(scene, camera);
  }
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  /* ---- motion preference changes ---- */
  mq.addEventListener("change", syncMotion);
  const mo = new MutationObserver(syncMotion);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

  /* ---- first paint ---- */
  update(0);
  renderer.render(scene, camera);
  kick();

  return () => {
    stop();
    io.disconnect();
    ro.disconnect();
    mo.disconnect();
    mq.removeEventListener("change", syncMotion);
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("blur", onPointerLeave);
    document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    document.removeEventListener("visibilitychange", onVis);
    scene.traverse((obj) => {
      const mesh = obj as ThreeNS.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = mesh.material as ThreeNS.Material | ThreeNS.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    winTex.dispose();
    cloudTex?.dispose();
    trailTex.dispose();
    try {
      renderer.dispose();
      renderer.forceContextLoss();
    } catch {
      /* context already gone */
    }
    canvas.remove();
  };
}

/* ------------------------------------------------------------------ mount */

export function City3D({ quality = "high", cycle = true, className }: City3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let cleanup: (() => void) | null = null;
    void (async () => {
      let THREE: typeof import("three");
      try {
        THREE = await import("three");
      } catch {
        return;
      }
      if (cancelled) return;
      cleanup = init(THREE, host, quality, cycle);
    })();
    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [quality, cycle]);

  return (
    <div className={`city3d${className ? ` ${className}` : ""}`} aria-hidden="true">
      <div className="city3d-host" ref={hostRef} />
    </div>
  );
}
