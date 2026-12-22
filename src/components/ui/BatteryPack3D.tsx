/**
 * BatteryPack3D — an interactive e-bike battery pack drawn with three.js.
 *
 * Used on /labs?lab=packs (interactive: bound to the series / parallel values that
 * screen edits) and on /diagnose (inspection only). The geometry rebuilds its cell
 * grid live when the series or parallel count changes, so one component covers any
 * pack from 1S1P up to a 40S8P ladder.
 *
 * Rules kept here:
 *  - `three` is loaded with a dynamic import inside the effect, so it never lands in the
 *    shell chunk and never runs during prerender.
 *  - No model file: the grid has to follow any series / parallel count, so it is built here.
 *  - The wiring is real. Neighbouring groups stand opposite ways up, each nickel plate joins
 *    one group's plus to the next group's minus, and the plates alternate top / bottom. A
 *    strip running straight down the pack would be a dead short, so never draw one.
 *  - The scene runs one rAF loop only while on screen and the tab is visible, and paints a
 *    single static frame under reduced motion / motion off / calm.
 *  - Surfaces are neutral; the active theme accent (preset-aware tokens) carries highlights.
 *  - WebGL unavailable: a flat 2D dot grid of the same pack is drawn instead.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import "../../styles/battery3d.css";
import { clamp, webglSupported } from "../labs/webgl";
import { addStudio } from "../labs/glbParts";

type Three = typeof import("three");

export type BatteryPackQuality = "high" | "low";
export type BatteryPackMode = "interactive" | "view" | "inspect";

export interface BatteryPackCell {
  index: number;
  /** 1-based series group (1..series). */
  group: number;
  /** 1-based parallel position inside the group (1..parallel). */
  parallel: number;
}

export interface BatteryPack3DProps {
  mode?: BatteryPackMode;
  /** Cell indices (0-based, up to series*parallel) to glow. */
  highlight?: number[];
  onCellSelect?: (cell: BatteryPackCell) => void;
  quality?: BatteryPackQuality;
  className?: string;
  /** Units in series (default 13). Clamped to 1..40. */
  series?: number;
  /** Rows in parallel (default 4). Clamped to 1..8. */
  parallel?: number;
  /** Nominal volts per unit, used by the click tooltip (default 3.6 for Li-ion). */
  cellVolts?: number;
  /** Footer legend text; defaults to the series/parallel summary. */
  legend?: string;
  /** Footer hint text; defaults per mode. */
  hint?: string;
  /** Accessible stage label override. */
  label?: string;
}

const MAX_SERIES = 40;
const MAX_PARALLEL = 8;
const MAX_CELLS = MAX_SERIES * MAX_PARALLEL;
const CELL_H = 1.7;
const CAM_BASE = 10.4;
const ZOOM_MIN = 0.62;
const ZOOM_MAX = 1.4;

const normSeries = (n: number) => clamp(Math.round(Number.isFinite(n) ? n : 13), 1, MAX_SERIES);
const normParallel = (n: number) => clamp(Math.round(Number.isFinite(n) ? n : 4), 1, MAX_PARALLEL);

interface Layout {
  series: number;
  parallel: number;
  cells: number;
  pitchX: number;
  pitchZ: number;
  cellR: number;
  gridW: number;
  gridD: number;
  boxW: number;
  boxD: number;
  boxH: number;
  baseDist: number;
}

/** Cell grid dimensions for a pack. 13S4P reproduces the original 52-cell pack exactly. */
function layoutOf(seriesIn: number, parallelIn: number): Layout {
  const series = normSeries(seriesIn);
  const parallel = normParallel(parallelIn);
  const pitchX = series > 1 ? Math.max(0.2, Math.min(0.52, 7.2 / (series - 1))) : 0.52;
  const pitchZ = parallel > 1 ? Math.max(0.3, Math.min(0.52, 2.8 / (parallel - 1))) : 0.52;
  const cellR = Math.min(0.22, pitchX * 0.42, pitchZ * 0.42);
  const gridW = (series - 1) * pitchX;
  const gridD = (parallel - 1) * pitchZ;
  const boxW = gridW + 0.7;
  const boxD = gridD + 0.7;
  const boxH = CELL_H + 0.5;
  const baseDist = CAM_BASE * Math.max(1, (boxW + 1.1) / 6.9, boxD / 2.3); // the plug sticks out past the case
  return { series, parallel, cells: series * parallel, pitchX, pitchZ, cellR, gridW, gridD, boxW, boxD, boxH, baseDist };
}

/** Deterministic per-cell values: same cell, same numbers on every render and reload. */
export function batteryCellInfo(
  index: number,
  series = 13,
  parallel = 4,
): BatteryPackCell & { health: number; volts: number } {
  const S = normSeries(series);
  const P = normParallel(parallel);
  const cells = S * P;
  const safe = Math.max(0, Math.min(cells - 1, Math.floor(index)));
  const group = Math.floor(safe / P) + 1;
  const par = (safe % P) + 1;
  const health = 96 - ((group * 7 + par * 3) % 9);
  const volts = 3.62 + ((group * 5 + par * 11) % 7) * 0.02;
  return { index: safe, group, parallel: par, health, volts };
}

function prefersStill(): boolean {
  if (typeof window === "undefined") return true;
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

function resolveToken(name: string, fallback: string): string {
  if (typeof document === "undefined") return fallback;
  try {
    const probe = document.createElement("span");
    probe.style.cssText = `position:absolute;left:-9999px;top:-9999px;color:var(${name})`;
    document.body.appendChild(probe);
    const value = getComputedStyle(probe).color;
    probe.remove();
    return value && value !== "rgba(0, 0, 0, 0)" ? value : fallback;
  } catch {
    return fallback;
  }
}

interface Handle {
  setHighlight(indices: number[]): void;
  setSelected(index: number | null): void;
  setLayout(layout: Layout): void;
  paint(): void;
}

/** Flat 2D grid of the pack, shown when WebGL is unavailable. */
function Pack2D({ series, parallel, highlight, cellVolts }: { series: number; parallel: number; highlight?: number[]; cellVolts: number }) {
  const S = normSeries(series);
  const P = normParallel(parallel);
  const hl = new Set(highlight ?? []);
  const stepX = S > 1 ? 280 / (S - 1) : 0;
  const stepY = P > 1 ? 92 / (P - 1) : 0;
  const r = Math.max(2.2, Math.min(5.6, Math.min(S > 1 ? stepX : 12, (P > 1 ? stepY : 12)) * 0.42));
  return (
    <svg className="battery3d-fallback" viewBox="0 0 320 140" role="img" aria-label={`${S}-series, ${P}-parallel battery pack, ${S * P} cells`}>
      <rect x="8" y="8" width="304" height="124" rx="10" fill="var(--well-deep)" stroke="var(--line)" strokeWidth="1" />
      {Array.from({ length: S * P }, (_, n) => {
        const i = n % S;
        const j = Math.floor(n / S);
        const cx = S > 1 ? 20 + i * stepX : 160;
        const cy = P > 1 ? 26 + j * stepY : 70;
        const on = hl.has(n);
        return (
          <circle
            key={n}
            cx={cx}
            cy={cy}
            r={on ? r * 1.25 : r}
            fill={on ? "var(--accent-hi)" : "var(--accent)"}
            opacity={on ? 1 : 0.35 + ((P - j) / P) * 0.45}
            stroke={on ? "var(--accent-soft)" : "var(--line-strong)"}
            strokeWidth="0.7"
            data-cell={n}
            data-group={Math.floor(n / P) + 1}
            data-par={i + 1}
            data-volts={(cellVolts + (((Math.floor(n / P) + 1) * 5 + ((n % P) + 1) * 11) % 7) * 0.02).toFixed(2)}
          />
        );
      })}
    </svg>
  );
}

function mount(
  T: Three,
  renderer: import("three").WebGLRenderer,
  stage: HTMLDivElement,
  canvas: HTMLCanvasElement,
  quality: BatteryPackQuality,
  mode: BatteryPackMode,
  initial: { layout: Layout; highlight: number[] },
  handleRef: { current: Handle | null },
  setTip: (tip: { index: number; x: number; y: number } | null) => void,
  selectRef: { current: ((cell: BatteryPackCell) => void) | undefined },
): () => void {
  const high = quality === "high";
  const accentColor = resolveToken("--accent", "rgb(96, 165, 250)");
  const accentHi = resolveToken("--accent-hi", "rgb(147, 197, 253)");
  const accentSoft = resolveToken("--accent-soft", "rgb(191, 219, 254)");

  const seg = high ? 18 : 10;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.6 : 1));
  renderer.setClearAlpha(0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(34, 1, 0.1, 80);
  const pack = new T.Group();
  pack.position.y = 0.05;
  scene.add(pack);

  /* ---- lights (neutral white + accent glow) --------------------------- */
  scene.add(new T.HemisphereLight(0xdfe8ff, 0x05070b, 0.8));
  const key = new T.DirectionalLight(0xffffff, 2.0);
  key.position.set(5, 8, 6);
  scene.add(key);
  const fill = new T.DirectionalLight(0xc3d0e2, 0.7);
  fill.position.set(-6, 3, -5);
  scene.add(fill);
  const glow = new T.PointLight(new T.Color(accentColor), 14, 20, 2);
  glow.position.set(0, 3.2, 2.4);
  scene.add(glow);

  /* ---- materials ------------------------------------------------------ */
  const matCell = new T.MeshStandardMaterial({
    color: 0x2a3646,
    metalness: 0.1,
    roughness: 0.36,
    emissive: new T.Color(accentColor),
    emissiveIntensity: 0.16,
  });
  const matRing = new T.MeshBasicMaterial({ color: accentHi });
  const matSteel = new T.MeshStandardMaterial({ color: 0xa9b6c8, metalness: 0.9, roughness: 0.24 });
  const matDark = new T.MeshStandardMaterial({ color: 0x10151d, metalness: 0.45, roughness: 0.5 });
  const matFrame = new T.MeshStandardMaterial({ color: 0x3a4759, metalness: 0.65, roughness: 0.35 });
  const matNickel = new T.MeshStandardMaterial({ color: 0xa8a49a, metalness: 0.95, roughness: 0.38 });
  const matWrap = new T.MeshStandardMaterial({ color: 0xe9edf2, metalness: 0, roughness: 0.6 });
  const matHolder = new T.MeshStandardMaterial({ color: 0x171b21, metalness: 0.05, roughness: 0.7 });
  const matPcb = new T.MeshStandardMaterial({ color: 0x14532f, metalness: 0.15, roughness: 0.45 });
  const matPlus = new T.MeshStandardMaterial({ color: 0xc23329, metalness: 0.05, roughness: 0.45 });
  const matMinus = new T.MeshStandardMaterial({ color: 0x14171b, metalness: 0.05, roughness: 0.5 });
  const matPlug = new T.MeshStandardMaterial({ color: 0xe0b11c, metalness: 0.05, roughness: 0.45 });
  const matShell = new T.MeshStandardMaterial({
    color: new T.Color(accentColor),
    transparent: true,
    opacity: 0.07,
    roughness: 0.1,
    metalness: 0.2,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const matEdge = new T.LineBasicMaterial({ color: new T.Color(accentColor), transparent: true, opacity: 0.55 });
  const matGlow = new T.MeshBasicMaterial({
    color: new T.Color(accentHi),
    transparent: true,
    opacity: 0.4,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const matSelect = new T.MeshBasicMaterial({
    color: new T.Color(accentSoft),
    transparent: true,
    opacity: 0.55,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
  });
  const matFloor = new T.MeshBasicMaterial({
    color: new T.Color(accentColor),
    transparent: true,
    opacity: 0.055,
    depthWrite: false,
  });

  /* ---- unit geometries + instanced cells (one draw call each) --------- */
  /* One cell, 1 unit tall and 1 unit in radius, plus end up: the printed sleeve with its
     crimp groove, the bare metal ends (raised button on plus, flat can on minus), and the
     white insulator that keeps the button away from the can. */
  const turn = (pts: [number, number][]) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg);
  const cellGeo = turn([[0.93, -0.5], [0.985, -0.494], [1, -0.48], [1, 0.4], [0.94, 0.415], [0.94, 0.43], [1, 0.445], [1, 0.49], [0.95, 0.5], [0.82, 0.5]]);
  const cells = new T.InstancedMesh(cellGeo, matCell, MAX_CELLS);
  cells.frustumCulled = false;
  cells.count = 0;
  const endGeo = turn([[0, -0.502], [0.94, -0.5], [0.94, -0.49], [0, -0.49], [0, 0.49], [0.5, 0.49], [0.5, 0.52], [0.44, 0.528], [0, 0.528]]);
  const ends = new T.InstancedMesh(endGeo, matSteel, MAX_CELLS);
  const insGeo = new T.RingGeometry(0.5, 0.86, seg);
  insGeo.rotateX(-Math.PI / 2);
  insGeo.translate(0, 0.503, 0);
  const insulators = new T.InstancedMesh(insGeo, matWrap, MAX_CELLS);
  for (const m of [ends, insulators]) {
    m.frustumCulled = false;
    m.count = 0;
  }
  const unitBoxGeo = new T.BoxGeometry(1, 1, 1);
  const shellGeo = new T.EdgesGeometry(unitBoxGeo);
  const shell = new T.Mesh(unitBoxGeo, matShell);
  shell.renderOrder = 2;
  const edges = new T.LineSegments(shellGeo, matEdge);
  const tray = new T.Mesh(unitBoxGeo, matDark);
  const frameX1 = new T.Mesh(unitBoxGeo, matFrame);
  const frameX2 = new T.Mesh(unitBoxGeo, matFrame);
  const frameZ1 = new T.Mesh(unitBoxGeo, matFrame);
  const frameZ2 = new T.Mesh(unitBoxGeo, matFrame);
  const holders = [0, 1].map(() => new T.Mesh(unitBoxGeo, matHolder));
  /* Nickel plates: at most one more than half the groups on each end, plus the two ends. */
  const plates = new T.InstancedMesh(unitBoxGeo, matNickel, MAX_SERIES + 2);
  const weldGeo = new T.CylinderGeometry(0.022, 0.022, 0.01, 6);
  const welds = new T.InstancedMesh(weldGeo, matFrame, high ? MAX_CELLS * 4 : 0);
  const taps = new T.InstancedMesh(unitBoxGeo, matWrap, MAX_SERIES + 1);
  for (const m of [plates, welds, taps]) m.frustumCulled = false;
  const wiring = new T.Group();
  pack.add(cells, ends, insulators, shell, edges, tray, frameX1, frameX2, frameZ1, frameZ2, ...holders, plates, welds, taps, wiring);

  const glowGeo = new T.CylinderGeometry(1, 1, 1, seg, 1, true);
  const highlightMesh = new T.InstancedMesh(glowGeo, matGlow, MAX_CELLS);
  highlightMesh.count = 0;
  highlightMesh.frustumCulled = false;
  pack.add(highlightMesh);
  const selectMesh = new T.Mesh(glowGeo, matSelect);
  selectMesh.visible = false;
  pack.add(selectMesh);

  /* ---- BMS board, terminals, handle ----------------------------------- */
  const bms = new T.Group();
  const part = (w: number, h: number, d: number, m: import("three").Material, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    bms.add(mesh);
    return mesh;
  };
  part(1.1, 0.045, 1.5, matPcb, 0, 0, 0);
  for (let i = 0; i < 8; i++) {
    /* Two rows of power MOSFETs: charge and discharge switches. */
    const z = -0.52 + (i % 4) * 0.2;
    const x = i < 4 ? -0.12 : 0.2;
    part(0.17, 0.05, 0.14, matMinus, x, 0.05, z);
    part(0.06, 0.02, 0.14, matSteel, x + 0.11, 0.035, z);
  }
  for (let i = 0; i < 3; i++) part(0.09, 0.04, 0.22, matSteel, 0.44, 0.045, -0.46 + i * 0.26); // current-sense shunts
  part(0.26, 0.05, 0.26, matMinus, 0.12, 0.05, 0.42); // controller chip
  part(0.14, 0.12, 1.2, matWrap, -0.44, 0.08, 0); // balance connector
  part(0.12, 0.02, 0.16, matNickel, 0.44, 0.035, 0.42); // P- pad
  const led = new T.Mesh(new T.SphereGeometry(0.035, 10, 8), matRing);
  led.position.set(0.34, 0.05, 0.64);
  bms.add(led);
  pack.add(bms);

  const handle = new T.Group();
  const postGeo = new T.CylinderGeometry(0.05, 0.05, 0.9, 10);
  for (const z of [-0.45, 0.45]) {
    const post = new T.Mesh(postGeo, matSteel);
    post.position.set(0, 0.55, z);
    handle.add(post);
  }
  const grip = new T.Mesh(new T.CylinderGeometry(0.06, 0.06, 1.0, 12), matFrame);
  grip.rotation.x = Math.PI / 2;
  grip.position.set(0, 1.0, 0);
  handle.add(grip);
  pack.add(handle);

  const floor = new T.Mesh(new T.CircleGeometry(5.6, 48), matFloor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.28;
  scene.add(floor);

  /* ---- state ---------------------------------------------------------- */
  let lay: Layout = initial.layout;
  let yaw = mode === "interactive" ? -0.55 : -0.5;
  let pitch = 0.16;
  let zoom = 1;
  let visible = true;
  let raf = 0;
  let last = 0;
  let clock = 0;
  let dragging = false;
  let moved = 0;
  let lastX = 0;
  let lastY = 0;
  const pointers = new Map<number, { x: number; y: number }>();
  let pinchZoom = 1;
  let pinchDist = 0;
  let still = prefersStill();
  let hoverIndex: number | null = null;
  const raycaster = new T.Raycaster();
  const ndc = new T.Vector2();
  const dummy = new T.Object3D();

  const cellPos = (index: number): [number, number, number] => {
    const g = Math.floor(index / lay.parallel);
    const p = index % lay.parallel;
    return [(g - (lay.series - 1) / 2) * lay.pitchX, 0, (p - (lay.parallel - 1) / 2) * lay.pitchZ];
  };

  const setInstance = (mesh: import("three").InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy: number, sz: number) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  };

  const buildCells = () => {
    for (const m of [cells, ends, insulators]) m.count = lay.cells;
    for (let i = 0; i < lay.cells; i++) {
      const [x, y, z] = cellPos(i);
      /* Even groups stand plus-up, odd groups plus-down. */
      dummy.position.set(x, y, z);
      dummy.rotation.set(Math.floor(i / lay.parallel) % 2 ? Math.PI : 0, 0, 0);
      dummy.scale.set(lay.cellR, CELL_H, lay.cellR);
      dummy.updateMatrix();
      for (const m of [cells, ends, insulators]) m.setMatrixAt(i, dummy.matrix);
    }
    for (const m of [cells, ends, insulators]) {
      m.instanceMatrix.needsUpdate = true;
      m.computeBoundingSphere();
    }
  };

  const groupX = (g: number) => (g - (lay.series - 1) / 2) * lay.pitchX;
  const PLATE_Y = CELL_H / 2 + 0.055;

  /** Nickel, spot welds, balance taps and the main leads for the current layout. */
  const buildWiring = () => {
    const S = lay.series;
    const depth = Math.max(lay.cellR * 1.3, (lay.parallel - 1) * lay.pitchZ + lay.cellR * 1.3);
    let n = 0;
    /* Junction j sits between group j-1 and group j; 0 and S are the pack's own ends. */
    for (let j = 0; j <= S; j++) {
      const side = j % 2 ? 1 : -1; // group 0's minus is underneath, so odd junctions are on top
      const a = Math.max(0, j - 1);
      const b = Math.min(S - 1, j);
      const w = (b - a) * lay.pitchX + lay.cellR * 1.3;
      setInstance(plates, n++, (groupX(a) + groupX(b)) / 2, side * PLATE_Y, 0, w, 0.022, depth);
      /* Balance tap: a short lead off each junction, up to the loom along the top edge. */
      const zEdge = depth / 2 + 0.03;
      const yTop = CELL_H / 2 + 0.16;
      const x = j === 0 ? groupX(0) : j === S ? groupX(S - 1) : (groupX(a) + groupX(b)) / 2;
      const y0 = side * PLATE_Y;
      setInstance(taps, j, x, (y0 + yTop) / 2, zEdge, 0.022, yTop - y0, 0.022);
    }
    plates.count = n;
    plates.instanceMatrix.needsUpdate = true;
    taps.count = S + 1;
    taps.instanceMatrix.needsUpdate = true;
    if (high) {
      let k = 0;
      for (let i = 0; i < lay.cells; i++) {
        const [x, , z] = cellPos(i);
        for (const side of [-1, 1]) {
          for (const d of [-0.07, 0.07]) setInstance(welds, k++, x + d, side * (PLATE_Y + 0.013), z, 1, 1, 1);
        }
      }
      welds.count = k;
      welds.instanceMatrix.needsUpdate = true;
    }

    for (const old of [...wiring.children]) {
      wiring.remove(old);
      (old as import("three").Mesh).geometry.dispose();
    }
    const lead = (pts: [number, number, number][], r: number, m: import("three").Material) => {
      const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)));
      wiring.add(new T.Mesh(new T.TubeGeometry(curve, high ? 32 : 16, r, high ? 10 : 6, false), m));
    };
    const block = (w: number, h: number, d: number, m: import("three").Material, x: number, y: number, z: number) => {
      const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z);
      wiring.add(mesh);
    };
    const zLoom = depth / 2 + 0.03;
    const yLoom = CELL_H / 2 + 0.16;
    const bx = bms.position.x;
    const by = bms.position.y;
    const right = lay.gridW / 2;
    /* Loom: collects the balance leads along the edge and turns in to the BMS connector. */
    lead([[-right, yLoom, zLoom], [bx - 0.62, yLoom, zLoom], [bx - 0.5, by + 0.04, zLoom * 0.6], [bx - 0.45, by + 0.1, 0.2]], 0.035, matWrap);
    /* B-: group 0's minus, underneath, runs back under the lid to the BMS. */
    const left = groupX(0) - lay.cellR - 0.06;
    lead([[groupX(0), -PLATE_Y, -depth / 2 + 0.05], [left, -PLATE_Y + 0.1, -depth / 2], [left, yLoom, -depth / 2], [left + 0.4, yLoom + 0.06, -depth / 2], [bx - 0.7, yLoom + 0.06, -depth / 2], [bx - 0.3, by + 0.05, -0.62]], 0.05, matMinus);
    /* Main leads out of the case to the plug: red straight from the last plus, black from P-. */
    const plugX = lay.boxW / 2 + 0.42;
    const plusSide = lay.series % 2 ? 1 : -1;
    lead([[groupX(S - 1), plusSide * PLATE_Y, -0.1], [right + 0.12, plusSide * (PLATE_Y - 0.12), -0.13], [lay.boxW / 2 + 0.2, 0.22, -0.13], [plugX, 0.12, -0.13]], 0.055, matPlus);
    lead([[bx + 0.44, by + 0.05, 0.42], [right + 0.14, by - 0.12, 0.3], [lay.boxW / 2 + 0.2, 0.24, 0.13], [plugX, 0.12, 0.13]], 0.055, matMinus);
    block(0.3, 0.24, 0.52, matPlug, plugX + 0.15, 0.12, 0);
    block(0.2, 0.17, 0.42, matPlug, plugX + 0.4, 0.12, 0);
    for (const z of [-0.1, 0.1]) block(0.06, 0.08, 0.08, matNickel, plugX + 0.5, 0.12, z);
  };

  const buildEnclosure = () => {
    shell.scale.set(lay.boxW, lay.boxH, lay.boxD);
    edges.scale.set(lay.boxW, lay.boxH, lay.boxD);
    tray.scale.set(lay.boxW + 0.08, 0.12, lay.boxD + 0.08);
    tray.position.set(0, -CELL_H / 2 - 0.12, 0);
    const topY = CELL_H / 2 + 0.24;
    frameX1.scale.set(lay.boxW + 0.04, 0.06, 0.09);
    frameX1.position.set(0, topY, -lay.boxD / 2);
    frameX2.scale.set(lay.boxW + 0.04, 0.06, 0.09);
    frameX2.position.set(0, topY, lay.boxD / 2);
    frameZ1.scale.set(0.09, 0.06, lay.boxD + 0.04);
    frameZ1.position.set(-lay.boxW / 2, topY, 0);
    frameZ2.scale.set(0.09, 0.06, lay.boxD + 0.04);
    frameZ2.position.set(lay.boxW / 2, topY, 0);
    const block = [(lay.series - 1) * lay.pitchX + lay.cellR * 2 + 0.05, (lay.parallel - 1) * lay.pitchZ + lay.cellR * 2 + 0.05];
    holders.forEach((h, i) => {
      h.scale.set(block[0], 0.13, block[1]);
      h.position.set(0, (i ? 1 : -1) * (CELL_H / 2 - 0.14), 0);
    });
    bms.position.set(lay.gridW / 2 - 0.62, CELL_H / 2 + 0.2, 0);
    buildWiring();
    handle.position.set(-lay.gridW / 2 - 0.2, 0, 0);
  };

  let highlightList: number[] = [];
  const applyHighlight = (indices: number[]) => {
    const clean = Array.from(new Set(indices.map((n) => Math.floor(n)))).filter(
      (n) => Number.isFinite(n) && n >= 0 && n < lay.cells,
    );
    highlightList = clean;
    highlightMesh.count = clean.length;
    for (let i = 0; i < clean.length; i++) {
      const [x, y, z] = cellPos(clean[i]);
      setInstance(highlightMesh, i, x, y, z, lay.cellR + 0.035, CELL_H + 0.06, lay.cellR + 0.035);
    }
    highlightMesh.instanceMatrix.needsUpdate = true;
  };

  const applySelection = (index: number | null) => {
    if (index === null || index < 0 || index >= lay.cells) {
      selectMesh.visible = false;
      return;
    }
    const [x, y, z] = cellPos(index);
    selectMesh.position.set(x, y, z);
    selectMesh.scale.set((lay.cellR + 0.035) * 1.12, (CELL_H + 0.06) * 1.03, (lay.cellR + 0.035) * 1.12);
    selectMesh.visible = true;
  };

  const dist = () => lay.baseDist * zoom;
  const paint = () => {
    pack.rotation.y = yaw;
    pack.rotation.x = pitch;
    const d = dist();
    camera.position.set(0, 3.6 + d * 0.12 * (lay.baseDist / CAM_BASE), d);
    camera.lookAt(0, 0.1, 0);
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
      matGlow.opacity = 0.42;
      paint();
      return;
    }
    still = false;
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    clock += dt;
    if ((mode === "view" || mode === "inspect") && !dragging) yaw += dt * 0.24;
    if (highlightMesh.count > 0) matGlow.opacity = 0.34 + 0.16 * Math.sin(clock * 3.2);
    paint();
    raf = requestAnimationFrame(frame);
  };

  const kick = () => {
    if (raf) return;
    if (!visible || document.hidden) return;
    if (prefersStill()) {
      still = true;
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

  /* ---- pointer / wheel / keyboard ------------------------------------- */
  const pick = (clientX: number, clientY: number): number | null => {
    const rect = canvas.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return null;
    ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(cells, false);
    const id = hits.length ? hits[0].instanceId : undefined;
    return typeof id === "number" && id < lay.cells ? id : null;
  };

  const onPointerDown = (e: PointerEvent) => {
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      /* capture is a nicety; dragging still works without it */
    }
    if (pointers.size === 1) {
      dragging = true;
      moved = 0;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.style.cursor = "grabbing";
    } else if (pointers.size === 2) {
      const [a, b] = Array.from(pointers.values());
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
      pinchZoom = zoom;
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) {
      if (mode === "interactive") {
        const hit = pick(e.clientX, e.clientY);
        hoverIndex = hit;
        canvas.style.cursor = hit !== null ? "pointer" : "grab";
      }
      return;
    }
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && mode === "interactive") {
      const [a, b] = Array.from(pointers.values());
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinchDist > 0 && d > 0) {
        zoom = clamp(pinchZoom * (d / pinchDist), ZOOM_MIN, ZOOM_MAX);
      }
      moved = 99;
      paint();
      return;
    }
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    yaw += dx * 0.008;
    pitch = clamp(pitch + dy * 0.005, -0.5, 0.62);
    paint();
  };

  const onPointerUp = (e: PointerEvent) => {
    const wasDrag = dragging;
    pointers.delete(e.pointerId);
    try {
      canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
    if (pointers.size === 0) {
      dragging = false;
      canvas.style.cursor = mode === "interactive" ? (hoverIndex !== null ? "pointer" : "grab") : "grab";
    }
    if (!wasDrag || moved > 6) return;
    if (mode !== "interactive") return;
    const hit = pick(e.clientX, e.clientY);
    if (hit === null) {
      applySelection(null);
      setTip(null);
      paint();
      return;
    }
    applySelection(hit);
    const rect = stage.getBoundingClientRect();
    const x = Math.max(104, Math.min(rect.width - 104, e.clientX - rect.left));
    const y = Math.max(72, e.clientY - rect.top);
    setTip({ index: hit, x, y });
    selectRef.current?.(batteryCellInfo(hit, lay.series, lay.parallel));
    paint();
  };

  const onPointerCancel = (e: PointerEvent) => {
    pointers.delete(e.pointerId);
    if (pointers.size === 0) {
      dragging = false;
      canvas.style.cursor = "grab";
    }
  };
  const onPointerLeave = () => {
    hoverIndex = null;
  };

  const onWheel = (e: WheelEvent) => {
    if (mode !== "interactive") return;
    e.preventDefault();
    zoom = clamp(zoom * Math.exp(e.deltaY * 0.0012), ZOOM_MIN, ZOOM_MAX);
    paint();
  };

  const onKey = (e: KeyboardEvent) => {
    let used = true;
    if (e.key === "ArrowLeft") yaw -= 0.16;
    else if (e.key === "ArrowRight") yaw += 0.16;
    else if (e.key === "ArrowUp") pitch = clamp(pitch - 0.1, -0.5, 0.62);
    else if (e.key === "ArrowDown") pitch = clamp(pitch + 0.1, -0.5, 0.62);
    else if ((e.key === "+" || e.key === "=") && mode === "interactive") zoom = clamp(zoom * 0.9, ZOOM_MIN, ZOOM_MAX);
    else if ((e.key === "-" || e.key === "_") && mode === "interactive") zoom = clamp(zoom * 1.1, ZOOM_MIN, ZOOM_MAX);
    else if (e.key === "Escape") {
      applySelection(null);
      setTip(null);
    } else used = false;
    if (!used) return;
    e.preventDefault();
    paint();
  };

  canvas.style.cursor = "grab";
  canvas.style.touchAction = "none";
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerCancel);
  canvas.addEventListener("pointerleave", onPointerLeave);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  stage.addEventListener("keydown", onKey);

  /* ---- visibility + motion preference --------------------------------- */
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
      matGlow.opacity = 0.42;
      paint();
    } else kick();
  };
  mq.addEventListener("change", onMq);

  const mo =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          if (prefersStill()) {
            stop();
            matGlow.opacity = 0.42;
            paint();
          } else kick();
        })
      : null;
  mo?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });

  /* Accent preset changes repaint the accent-linked materials live. */
  const accentWatch =
    typeof MutationObserver !== "undefined"
      ? new MutationObserver(() => {
          const a = new T.Color(resolveToken("--accent", "rgb(96, 165, 250)"));
          const hi = new T.Color(resolveToken("--accent-hi", "rgb(147, 197, 253)"));
          const soft = new T.Color(resolveToken("--accent-soft", "rgb(191, 219, 254)"));
          matCell.emissive.copy(a);
          matRing.color.copy(hi);
          matShell.color.copy(a);
          matEdge.color.copy(a);
          matGlow.color.copy(hi);
          matSelect.color.copy(soft);
          matFloor.color.copy(a);
          glow.color.copy(a);
          paint();
        })
      : null;
  accentWatch?.observe(document.documentElement, { attributes: true, attributeFilter: ["data-accent"] });

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : null;
  ro?.observe(stage);

  buildCells();
  buildEnclosure();
  applyHighlight(initial.highlight);
  const dropStudio = addStudio(T, renderer, scene, 0.8, () => paint());
  resize();
  paint();
  kick();

  handleRef.current = {
    setHighlight: (indices) => {
      applyHighlight(indices);
      paint();
    },
    setSelected: (index) => {
      applySelection(index);
      paint();
    },
    setLayout: (next) => {
      lay = next;
      buildCells();
      buildEnclosure();
      applyHighlight(highlightList);
      selectMesh.visible = false;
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
    mo?.disconnect();
    accentWatch?.disconnect();
    dropStudio();
    canvas.removeEventListener("pointerdown", onPointerDown);
    canvas.removeEventListener("pointermove", onPointerMove);
    canvas.removeEventListener("pointerup", onPointerUp);
    canvas.removeEventListener("pointercancel", onPointerCancel);
    canvas.removeEventListener("pointerleave", onPointerLeave);
    canvas.removeEventListener("wheel", onWheel);
    stage.removeEventListener("keydown", onKey);
    handleRef.current = null;
    scene.traverse((obj) => {
      const mesh = obj as import("three").Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
    });
    shellGeo.dispose();
    for (const m of [matCell, matRing, matSteel, matDark, matFrame, matShell, matEdge, matNickel, matWrap, matHolder, matPcb, matPlus, matMinus, matPlug, matGlow, matSelect, matFloor]) {
      m.dispose();
    }
    renderer.dispose();
  };
}

export function BatteryPack3D({
  mode = "interactive",
  highlight,
  onCellSelect,
  quality = "high",
  className,
  series = 13,
  parallel = 4,
  cellVolts = 3.6,
  legend,
  hint,
  label,
}: BatteryPack3DProps) {
  const S = normSeries(series);
  const P = normParallel(parallel);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const handleRef = useRef<Handle | null>(null);
  const highlightRef = useRef<number[]>(highlight ?? []);
  const selectRef = useRef(onCellSelect);
  const [tip, setTip] = useState<{ index: number; x: number; y: number } | null>(null);
  const [fallback, setFallback] = useState(false);

  selectRef.current = onCellSelect;
  highlightRef.current = highlight ?? [];

  const layout = useMemo(() => layoutOf(S, P), [S, P]);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const firstLayout = useRef(true);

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
          mode,
          { layout: layoutRef.current, highlight: highlightRef.current },
          handleRef,
          setTip,
          selectRef,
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
  }, [mode, quality]);

  /* Layout can change without remounting the scene: rebuild the instance grid in place. */
  useEffect(() => {
    if (firstLayout.current) {
      firstLayout.current = false;
      return;
    }
    setTip(null);
    handleRef.current?.setLayout(layout);
  }, [layout]);

  useEffect(() => {
    handleRef.current?.setHighlight(highlight ?? []);
  }, [highlight]);

  const info = tip ? batteryCellInfo(tip.index, S, P) : null;
  const tipVolts = info ? cellVolts + (((info.group * 5 + info.parallel * 11) % 7) * 0.02) : 0;

  const aria =
    label ??
    `${S}-series, ${P}-parallel battery pack with ${S * P} cells. ${
      mode === "interactive"
        ? "Drag to rotate, arrow keys rotate, plus and minus zoom, click a cell for its position."
        : mode === "inspect"
          ? "Drag or use the arrow keys to rotate and inspect the pack."
          : "Drag or use the arrow keys to rotate. Glowing cells mark the highlighted group."
    }`;

  const defaultHint =
    mode === "interactive"
      ? "Drag to rotate · scroll to zoom · click a cell"
      : mode === "inspect"
        ? "Drag to rotate · inspection only"
        : "Drag to rotate · glowing cells show the highlighted group";
  const defaultLegend = `${S}S${P}P · ${S * P} ${S * P === 1 ? "cell" : "cells"} · ${(S * cellVolts).toFixed(1)} V nominal`;

  return (
    <div
      className={`battery3d${mode === "view" ? " battery3d--view" : ""}${mode === "inspect" ? " battery3d--inspect" : ""}${className ? ` ${className}` : ""}`}
    >
      <div ref={stageRef} className="battery3d-stage" role="img" tabIndex={0} aria-label={aria}>
        {fallback ? (
          <Pack2D series={S} parallel={P} highlight={highlight} cellVolts={cellVolts} />
        ) : (
          <canvas ref={canvasRef} className="battery3d-canvas" aria-hidden="true" />
        )}
        {info && !fallback ? (
          <div className="battery3d-tooltip" role="status" aria-live="polite" style={{ left: tip?.x, top: tip?.y }}>
            <strong>
              Group {info.group} · cell {info.parallel}
            </strong>
            <span>{tipVolts.toFixed(2)} V nominal</span>
          </div>
        ) : null}
      </div>
      <div className="battery3d-foot">
        <span className="battery3d-hint">{fallback ? "Still view - 3D is off on this device." : hint ?? defaultHint}</span>
        <span className="battery3d-legend" aria-hidden="true">
          <i /> {legend ?? defaultLegend}
        </span>
      </div>
    </div>
  );
}
