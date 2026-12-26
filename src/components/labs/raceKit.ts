import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { modLevel, type Mods } from "../../data/mods";

type Three = typeof import("three");
type P3 = [number, number, number];

export interface RaceKitTarget {
  root: THREE.Object3D;
  /** Slides with the fork legs. */
  forkLow: THREE.Object3D;
  /** Front and rear wheel, and how far out each one's spokes reach, in the wheel's own units. */
  wheels: [THREE.Object3D, THREE.Object3D];
  rims: [number, number];
  paint: THREE.Material;
  black: THREE.Material;
  screen: THREE.Material;
  /** Running lights in the nose. */
  glow: THREE.Material;
  metal: THREE.Material;
  /** Lays the paint's print over a new shape. */
  wrap: (geo: THREE.BufferGeometry) => THREE.BufferGeometry;
  track: (g: { dispose(): void }) => void;
  high: boolean;
  /** How far the drawn frame is scaled up, so discs keep their real distance from the brakes. */
  scale: number;
}

/** A smooth value through evenly spaced ones, at `t` 0..1. */
const through = (list: number[], t: number): number => {
  const k = t * (list.length - 1);
  const i = Math.min(list.length - 2, Math.floor(k));
  const f = k - i;
  const at = (n: number) => list[Math.min(list.length - 1, Math.max(0, n))];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
};

/*
 * A track fairing, drawn as panels that meet on hard creases. Each panel is a grid of points on the
 * bike's right side, front to back and top to bottom, and is mirrored for the left.
 */
/** Top of the nose, from the screen down to the brow over the ducts. */
const NOSE: P3[][] = [
  [[0.515, 1.04, 0], [0.505, 1.04, 0.05], [0.478, 1.05, 0.1], [0.425, 1.08, 0.138]],
  [[0.6, 0.968, 0], [0.588, 0.97, 0.055], [0.54, 0.98, 0.118], [0.428, 1.0, 0.168]],
  [[0.668, 0.885, 0], [0.65, 0.896, 0.05], [0.585, 0.922, 0.132], [0.42, 0.93, 0.186]],
];
/** The blade between the two ducts. */
const BEAK: P3[][] = [
  [[0.668, 0.885, 0], [0.658, 0.891, 0.028]],
  [[0.655, 0.845, 0], [0.642, 0.848, 0.026]],
  [[0.62, 0.8, 0], [0.606, 0.8, 0.036]],
];
const CHEEK: P3[][] = [
  [[0.585, 0.922, 0.132], [0.505, 0.928, 0.165], [0.42, 0.93, 0.186]],
  [[0.562, 0.872, 0.132], [0.49, 0.862, 0.172], [0.402, 0.855, 0.198]],
  [[0.538, 0.815, 0.108], [0.47, 0.795, 0.155], [0.385, 0.785, 0.186]],
];
/** Under the ducts and back below the nose. */
const CHIN: P3[][] = [
  [[0.62, 0.8, 0], [0.606, 0.8, 0.036], [0.538, 0.815, 0.108], [0.47, 0.795, 0.155]],
  [[0.565, 0.778, 0], [0.553, 0.778, 0.04], [0.5, 0.785, 0.098], [0.445, 0.775, 0.14]],
];
const DUCT: P3[][] = [
  [[0.652, 0.893, 0.028], [0.626, 0.905, 0.082], [0.583, 0.92, 0.13]],
  [[0.585, 0.85, 0.03], [0.555, 0.855, 0.08], [0.525, 0.87, 0.125]],
  [[0.604, 0.802, 0.036], [0.572, 0.807, 0.075], [0.538, 0.817, 0.108]],
];
const LAMP: P3[] = [[0.628, 0.889, 0.044], [0.603, 0.897, 0.085], [0.566, 0.908, 0.124]];
const SCREEN: P3[][] = [
  [[0.36, 1.225, 0], [0.357, 1.222, 0.04], [0.345, 1.205, 0.076], [0.33, 1.18, 0.098]],
  [[0.462, 1.15, 0], [0.455, 1.148, 0.05], [0.425, 1.14, 0.094], [0.382, 1.13, 0.12]],
  [[0.518, 1.038, 0], [0.508, 1.038, 0.051], [0.481, 1.048, 0.101], [0.427, 1.078, 0.139]],
];
/** Side panel above the crease, from the cheek back beside the frame. */
const SIDE_TOP: P3[][] = [
  [[0.42, 0.93, 0.186], [0.33, 0.885, 0.186], [0.2, 0.83, 0.17], [0.045, 0.79, 0.15]],
  [[0.402, 0.855, 0.198], [0.31, 0.815, 0.207], [0.17, 0.75, 0.192], [-0.05, 0.695, 0.158]],
];
/** From the crease to the lower edge, tucked in like a waist. */
const SIDE_LOW: P3[][] = [
  [[0.402, 0.855, 0.198], [0.31, 0.815, 0.207], [0.17, 0.75, 0.192], [-0.05, 0.695, 0.158]],
  [[0.378, 0.72, 0.172], [0.29, 0.69, 0.182], [0.165, 0.655, 0.178], [0.0, 0.628, 0.156]],
  [[0.33, 0.575, 0.165], [0.255, 0.555, 0.184], [0.16, 0.54, 0.182], [0.055, 0.53, 0.162]],
  [[0.292, 0.45, 0.148], [0.225, 0.435, 0.168], [0.145, 0.425, 0.17], [0.062, 0.42, 0.164]],
];
/** Belly pan, closed under the motor. Its top edge starts out along the bottom of the side panel. */
const BELLY: P3[][] = [
  [[0.292, 0.45, 0.148], [0.225, 0.435, 0.168], [0.145, 0.425, 0.17], [0.062, 0.42, 0.164], [-0.03, 0.322, 0.166], [-0.2, 0.345, 0.15]],
  [[0.262, 0.35, 0.124], [0.13, 0.315, 0.15], [-0.03, 0.285, 0.15], [-0.225, 0.305, 0.132]],
  [[0.225, 0.292, 0.07], [0.1, 0.266, 0.088], [-0.05, 0.258, 0.09], [-0.225, 0.276, 0.085]],
  [[0.215, 0.28, 0], [0.09, 0.257, 0], [-0.06, 0.25, 0], [-0.22, 0.268, 0]],
];
const TAIL_TOP: P3[][] = [
  [[-0.41, 0.94, 0], [-0.475, 1.045, 0], [-0.6, 1.07, 0], [-0.79, 1.075, 0]],
  [[-0.395, 0.935, 0.066], [-0.468, 1.03, 0.062], [-0.6, 1.05, 0.056], [-0.785, 1.066, 0.026]],
];
const TAIL_SIDE: P3[][] = [
  [[-0.395, 0.935, 0.066], [-0.468, 1.03, 0.062], [-0.6, 1.05, 0.056], [-0.785, 1.066, 0.026]],
  [[-0.35, 0.91, 0.118], [-0.47, 0.95, 0.114], [-0.6, 0.992, 0.088], [-0.775, 1.05, 0.03]],
  [[-0.32, 0.845, 0.112], [-0.45, 0.872, 0.096], [-0.585, 0.935, 0.062], [-0.765, 1.04, 0.014]],
];
/** Four corners on a panel, as shares of it: front top, back top, back bottom, front bottom. */
type Quad = [[number, number], [number, number], [number, number], [number, number]];
/** Shapes pressed into the panels, and how far each stands out. */
const RAISED: { level: number; grid: P3[][]; quad: Quad; h: number }[] = [
  { level: 1, grid: NOSE, quad: [[0.2, 0.16], [0.4, 0.16], [0.56, 0.93], [0.3, 0.95]], h: 0.011 },
  { level: 1, grid: CHEEK, quad: [[0.42, 0.5], [0.97, 0.42], [0.97, 0.88], [0.3, 0.86]], h: 0.008 },
  { level: 2, grid: SIDE_TOP, quad: [[0.08, 0.38], [0.97, 0.5], [0.88, 0.86], [0.12, 0.84]], h: 0.01 },
  { level: 2, grid: SIDE_LOW, quad: [[0.22, 0.7], [0.97, 0.6], [0.9, 0.8], [0.1, 0.93]], h: 0.012 },
  { level: 2, grid: BELLY, quad: [[0.1, 0.16], [0.52, 0.2], [0.46, 0.5], [0.16, 0.56]], h: 0.011 },
  { level: 3, grid: TAIL_SIDE, quad: [[0.2, 0.55], [0.86, 0.5], [0.84, 0.72], [0.26, 0.86]], h: 0.008 },
];
/** Dark openings: gills behind the vents, the belly outlet and the tail outlet. */
const OPENINGS: { level: number; grid: P3[][]; quad: Quad }[] = [
  ...[0, 1, 2].map((i) => ({ level: 2, grid: SIDE_LOW, quad: [[0.62 + i * 0.02, 0.37 + i * 0.062], [0.92, 0.36 + i * 0.062], [0.9, 0.39 + i * 0.062], [0.64 + i * 0.02, 0.4 + i * 0.062]] as Quad })),
  { level: 2, grid: BELLY, quad: [[0.6, 0.2], [0.8, 0.2], [0.76, 0.48], [0.63, 0.44]] },
  { level: 3, grid: TAIL_SIDE, quad: [[0.36, 0.2], [0.8, 0.22], [0.74, 0.4], [0.42, 0.42]] },
];
/** Vent openings on the lower side panel: corners as shares of the panel, front to back and down. */
const VENTS: [number, number][][] = [
  [[0.3, 0.13], [0.84, 0.17], [0.76, 0.29], [0.42, 0.25]],
  [[0.2, 0.32], [0.5, 0.34], [0.43, 0.62]],
];

/** Fairings, wheel discs and the front motor: everything the mods bolt onto the bike. */
export function addRaceKit(T: Three, mods: Mods, k: RaceKitTarget): void {
  const [cols, rows] = k.high ? [22, 8] : [12, 5];
  /** A curved sheet from a function of two shares, 0..1. */
  const sheet = (f: (u: number, v: number) => P3): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        pos.push(...f(c / cols, r / rows));
        uv.push(c / cols, r / rows);
        if (r === rows || c === cols) continue;
        const a = r * (cols + 1) + c;
        idx.push(a, a + 1, a + cols + 1, a + 1, a + cols + 2, a + cols + 1);
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  /** Panels waiting to be joined, so a full fairing costs a handful of draws and not forty. */
  const joined = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (name: string, geo: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D, part = "frame") => {
    const fit = m === k.paint ? k.wrap(geo) : geo;
    k.track(geo);
    if (fit !== geo) k.track(fit);
    if (to === k.root) {
      const flat = fit.index ? fit.toNonIndexed() : fit;
      if (flat !== fit) k.track(flat);
      joined.set(m, [...(joined.get(m) ?? []), flat]);
      return;
    }
    const mesh = new T.Mesh(fit, m);
    mesh.name = `ub_${name}`;
    mesh.userData.part = part;
    to.add(mesh);
  };

  /** A point on a panel, `out` metres off its face. */
  const on = (grid: P3[][], u: number, v: number, out = 0): P3 => {
    const at = (n: 0 | 1 | 2) => through(grid.map((row) => through(row.map((q) => q[n]), u)), v);
    return [at(0), at(1), at(2) + out];
  };
  const flip = ([x, y, z]: P3): P3 => [x, y, -z];
  /** One panel on both sides of the bike. The left is drawn back to front, so it faces out too. */
  const panel = (name: string, grid: P3[][], m: THREE.Material, to: THREE.Object3D = k.root) => {
    add(name, sheet((u, v) => on(grid, u, v)), m, to);
    add(name, sheet((u, v) => flip(on(grid, 1 - u, v))), m, to);
  };

  /** A point `h` metres out from a panel's face, square to it. */
  const off = (grid: P3[][], u: number, v: number, h: number): P3 => {
    const e = 0.02;
    const [p, a, b] = [on(grid, u, v), on(grid, u + (u > 0.5 ? -e : e), v), on(grid, u, v + (v > 0.5 ? -e : e))].map((q) => new T.Vector3(...q));
    const n = a.sub(p).cross(b.sub(p)).normalize();
    /* Outward is away from the middle of the bike. */
    if (n.dot(new T.Vector3(p.x - (p.x < -0.3 ? p.x : 0.2), p.y - (p.y < 0.45 ? 0.45 : p.y > 0.86 ? 0.8 : p.y), p.z)) < 0) n.negate();
    p.addScaledVector(n, h);
    return [p.x, p.y, p.z];
  };
  /** A shape on both sides of the bike that rises from the panel with rolled edges. */
  const press = (name: string, grid: P3[][], [a, b, c, d]: Quad, h: number, m: THREE.Material) => {
    const point = (u: number, v: number): P3 => {
      const at = (n: 0 | 1) => (a[n] * (1 - u) + b[n] * u) * (1 - v) + (d[n] * (1 - u) + c[n] * u) * v;
      const edge = Math.min(1, Math.min(u, 1 - u) * 9, Math.min(v, 1 - v) * 4.5);
      return off(grid, at(0), at(1), h > 0.004 ? -0.002 + (h + 0.002) * edge : h);
    };
    add(name, sheet(point), m, k.root);
    add(name, sheet((u, v) => flip(point(1 - u, v))), m, k.root);
  };
  for (const x of RAISED) if (mods.fairing >= x.level) press("fair_kit_line", x.grid, x.quad, x.h, k.paint);
  for (const x of OPENINGS) if (mods.fairing >= x.level) press("fair_kit_vent", x.grid, x.quad, 0.0035, k.black);

  if (mods.fairing >= 1) {
    /* Winglets: a curved blade off each cheek with a turned-down tip. */
    const wing = (u: number, v: number, under: number): P3 => [
      0.548 - 0.105 * u - 0.03 * v,
      0.884 - 0.018 * u + 0.012 * v - under * Math.sin(Math.PI * Math.min(1, u + 0.04)) ** 0.6,
      0.128 + 0.046 * u + (0.1 - 0.02 * u) * v,
    ];
    const tip = (u: number, v: number): P3 => {
      const [x, y, z] = wing(u, 1, 0);
      return [x - 0.012 * v, y - 0.05 * v * (1 - 0.35 * u), z + 0.01 * Math.sin((v * Math.PI) / 2)];
    };
    for (const turn of [(q: P3) => q, flip]) {
      add("fair_kit_wing", sheet((u, v) => turn(wing(u, v, 0))), k.paint, k.root);
      add("fair_kit_wing", sheet((u, v) => turn(wing(u, v, 0.008))), k.black, k.root);
      add("fair_kit_wing", sheet((u, v) => turn(tip(u, v))), k.paint, k.root);
    }
    /* Bolted to the frame like a race bike's, so the bars turn behind it. */
    panel("fair_kit_nose", NOSE, k.paint);
    panel("fair_kit_beak", BEAK, k.paint);
    panel("fair_kit_cheek", CHEEK, k.paint);
    panel("fair_kit_chin", CHIN, k.paint);
    panel("fair_kit_duct", DUCT, k.black);
    panel("fair_kit_screen", SCREEN, k.screen);
    for (const side of [1, -1]) {
      const lamp = new T.TubeGeometry(new T.CatmullRomCurve3(LAMP.map(([x, y, z]) => new T.Vector3(x, y, z * side))), 14, 0.0055, 6);
      add("fair_kit_lamp", lamp, k.glow, k.root);
      /* Screen bolts along the cowl. */
      for (const u of [0.3, 0.62, 0.92]) {
        const bolt = new T.SphereGeometry(0.0055, 8, 6);
        const [x, y, z] = on(NOSE, u, 0.07);
        bolt.translate(x + 0.002, y + 0.002, z * side);
        add("fair_kit_bolt", bolt, k.metal, k.root);
      }
    }
  }

  if (mods.fairing >= 2) {
    panel("fair_kit_side", SIDE_TOP, k.paint);
    panel("fair_kit_side", SIDE_LOW, k.paint);
    panel("fair_kit_belly", BELLY, k.paint);
    /** A flat shape laid on the lower side panel. */
    const decal = (name: string, shape: [number, number][], out: number, m: THREE.Material) => {
      for (const side of [1, -1]) {
        const pts = shape.map(([u, v]) => on(SIDE_LOW, u, v, out));
        const mid = [0, 1, 2].map((n) => pts.reduce((sum, q) => sum + q[n], 0) / pts.length) as P3;
        /* Wound the other way on the left, so each side faces out. */
        const ring = side < 0 ? [...pts].reverse() : pts;
        const pos = ring.flatMap((q, i) => [...mid, ...q, ...ring[(i + 1) % ring.length]]);
        if (side < 0) for (let i = 2; i < pos.length; i += 3) pos[i] = -pos[i];
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute("uv", new T.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
        geo.computeVertexNormals();
        add(name, geo, m, k.root);
      }
    };
    for (const v of VENTS) {
      decal("fair_kit_vent", v, 0.0035, k.black);
      /* The lip air comes out from under. */
      for (const side of [1, -1]) {
        const lip = new T.TubeGeometry(new T.CatmullRomCurve3([v[v.length - 1], v[0], v[1]].map(([u, w]) => { const [x, y, z] = on(SIDE_LOW, u, w, 0.004); return new T.Vector3(x, y, z * side); }), false, "catmullrom", 0.1), 20, 0.0045, 5);
        add("fair_kit_lip", lip, k.paint, k.root);
      }
    }
  }

  if (mods.fairing >= 3) {
    panel("fair_kit_tail", TAIL_TOP, k.paint);
    panel("fair_kit_tail", TAIL_SIDE, k.paint);
  }

  for (const [m, list] of joined) {
    const geo = mergeGeometries(list);
    if (!geo) continue;
    k.track(geo);
    const mesh = new T.Mesh(geo, m);
    mesh.name = "ub_fair_kit_body";
    mesh.userData.part = "frame";
    k.root.add(mesh);
  }

  for (const [i, wheel] of k.wheels.entries()) {
    if (mods.discs < (i === 0 ? 2 : 1)) continue;
    /* Inside the rim, and between the spokes and the brake disc. */
    const [out, z] = [k.rims[i] * 0.975, (i === 0 ? 0.04 : 0.056) / k.scale];
    for (const side of [1, -1]) {
      const plate = new T.LatheGeometry([[0.05, 0.004], [out * 0.55, 0.002], [out * 0.94, -0.004], [out, -0.007]].map(([r, h]) => new T.Vector2(r, h)), k.high ? 48 : 26);
      plate.rotateX((side * Math.PI) / 2);
      plate.translate(0, 0, side * z);
      add("disc_cover", plate, k.paint, wheel, "wheels");
      const band = new T.TorusGeometry(out * 0.8, 0.0025, 5, k.high ? 48 : 26);
      band.translate(0, 0, side * (z + 0.002));
      add("disc_cover_band", band, k.black, wheel, "wheels");
    }
  }

  const second = modLevel("second", mods).motor ?? 0;
  if (second) {
    const r = Math.min(k.rims[0] * 0.62, second < 1 ? 0.082 : 0.108);
    const half = 0.042 / k.scale;
    const shell = new T.CylinderGeometry(r, r, half * 2, k.high ? 40 : 22);
    shell.rotateX(Math.PI / 2);
    add("front_motor", shell, k.metal, k.wheels[0], "motor");
    for (const s of [1, -1]) {
      const cap = new T.CylinderGeometry(r * 0.72, r * 0.94, 0.007, k.high ? 40 : 22);
      cap.rotateX((s * Math.PI) / 2);
      cap.translate(0, 0, s * (half + 0.003));
      add("front_motor_cap", cap, k.black, k.wheels[0], "motor");
    }
    /* Its lead runs up the back of the fork leg. */
    const lead = new T.TubeGeometry(new T.CatmullRomCurve3([[0.62, 0.32, -0.07], [0.575, 0.36, -0.118], [0.5, 0.58, -0.128], [0.44, 0.7, -0.128]].map((p) => new T.Vector3(...p))), 18, 0.006, 6);
    add("front_motor_lead", lead, k.black, k.forkLow, "motor");
  }
}
