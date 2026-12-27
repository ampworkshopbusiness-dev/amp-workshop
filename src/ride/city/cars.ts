import { dent } from "../damage";
import type * as THREE from "three";
import { AFTER_DARK } from "../sunlight";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Three = typeof import("three");

/**
 * Car bodies for traffic and parking lots. Each kind is lofted once from a handful of
 * stations, then drawn as instances: one draw for all the paint of a kind and one for its
 * glass and trim, however many are on the road. Local axes: +x forward, +y up, +z right.
 */
export type CarVariant = "sedan" | "suv" | "van" | "taxi" | "sports" | "pickup" | "truck" | "police" | "ambulance" | "bus";
export const CAR_VARIANTS: CarVariant[] = ["sedan", "suv", "van", "taxi", "sports", "pickup", "truck", "police", "ambulance", "bus"];

/** Footprints are what traffic and collisions use, so a body must stay inside its own. */
export const CAR_SPEC: Record<CarVariant, { len: number; wid: number; sf: number }> = {
  sedan: { len: 4.0, wid: 1.76, sf: 1.0 },
  suv: { len: 4.5, wid: 1.9, sf: 0.97 },
  van: { len: 5.2, wid: 2.0, sf: 0.9 },
  taxi: { len: 4.0, wid: 1.76, sf: 0.98 },
  sports: { len: 4.15, wid: 1.88, sf: 1.2 },
  pickup: { len: 5.1, wid: 1.95, sf: 0.93 },
  truck: { len: 6.8, wid: 2.3, sf: 0.76 },
  police: { len: 4.3, wid: 1.8, sf: 1.14 },
  ambulance: { len: 5.4, wid: 2.08, sf: 1.06 },
  bus: { len: 8.8, wid: 2.5, sf: 0.8 },
};

type V3 = [number, number, number];
/** Station along the car: x, sill, shoulder, top of the panel, half width. */
type Station = [x: number, sill: number, shoulder: number, top: number, half: number];
interface Cabin {
  /** Windshield foot, roof front, roof rear, back window foot. */
  x: [number, number, number, number];
  base: number;
  roof: number;
  half: number;
  roofHalf: number;
  /** Side windows as spans of the cabin length. */
  side: [number, number][];
  rearGlass: boolean;
}
interface Shape {
  body: Station[];
  cabin: Cabin;
  axles: number[];
  wheel: number;
  /** Lamp heights and the half gap between them. */
  lamp: { front: number; rear: number; z: number };
}

const GLASS = 0x0d141b;
const BLACK = 0x101215;
const DARK = 0x1d2126;
const CHROME = 0xb9c0c7;
const LENS = 0xe9edf0;
const REAR = 0x6b0d0d;

const sedan: Shape = {
  body: [
    [-2.0, 0.44, 0.76, 0.84, 0.72],
    [-1.88, 0.28, 0.86, 0.95, 0.83],
    [-1.3, 0.2, 0.9, 0.98, 0.88],
    [-0.2, 0.18, 0.88, 0.95, 0.88],
    [0.85, 0.18, 0.86, 0.93, 0.88],
    [1.5, 0.2, 0.78, 0.86, 0.865],
    [1.86, 0.26, 0.68, 0.76, 0.8],
    [2.0, 0.38, 0.58, 0.64, 0.68],
  ],
  cabin: { x: [0.98, 0.3, -0.78, -1.5], base: 0.92, roof: 1.42, half: 0.8, roofHalf: 0.6, side: [[0.1, 0.46], [0.5, 0.88]], rearGlass: true },
  axles: [-1.24, 1.26],
  wheel: 0.33,
  lamp: { front: 0.64, rear: 0.78, z: 0.62 },
};

const SHAPES: Record<CarVariant, Shape> = {
  sedan,
  taxi: sedan,
  police: {
    ...sedan,
    body: sedan.body.map(([x, a, b, c, h]) => [x * 1.075, a, b, c, h * 1.022] as Station),
    axles: [-1.34, 1.36],
  },
  sports: {
    body: [
      [-2.07, 0.42, 0.72, 0.8, 0.8],
      [-1.95, 0.26, 0.8, 0.88, 0.9],
      [-1.35, 0.17, 0.8, 0.88, 0.94],
      [-0.2, 0.14, 0.72, 0.8, 0.9],
      [0.8, 0.14, 0.72, 0.8, 0.91],
      [1.45, 0.16, 0.7, 0.76, 0.935],
      [1.9, 0.2, 0.54, 0.6, 0.86],
      [2.07, 0.3, 0.44, 0.48, 0.7],
    ],
    cabin: { x: [0.72, -0.1, -0.7, -1.68], base: 0.78, roof: 1.17, half: 0.76, roofHalf: 0.53, side: [[0.16, 0.66]], rearGlass: true },
    axles: [-1.3, 1.32],
    wheel: 0.33,
    lamp: { front: 0.56, rear: 0.72, z: 0.68 },
  },
  suv: {
    body: [
      [-2.25, 0.5, 0.92, 1.0, 0.8],
      [-2.12, 0.34, 1.0, 1.08, 0.92],
      [-1.3, 0.28, 1.02, 1.1, 0.95],
      [0.2, 0.26, 1.0, 1.08, 0.95],
      [1.0, 0.26, 0.98, 1.06, 0.95],
      [1.75, 0.28, 0.92, 1.0, 0.93],
      [2.12, 0.34, 0.82, 0.9, 0.87],
      [2.25, 0.48, 0.7, 0.76, 0.76],
    ],
    cabin: { x: [1.12, 0.45, -1.72, -2.12], base: 1.05, roof: 1.7, half: 0.87, roofHalf: 0.7, side: [[0.1, 0.38], [0.41, 0.66], [0.69, 0.92]], rearGlass: true },
    axles: [-1.4, 1.42],
    wheel: 0.37,
    lamp: { front: 0.78, rear: 0.98, z: 0.7 },
  },
  pickup: {
    body: [
      [-2.55, 0.5, 1.0, 1.08, 0.88],
      [-2.42, 0.4, 1.04, 1.12, 0.95],
      [-0.75, 0.32, 1.04, 1.12, 0.96],
      [0.4, 0.3, 1.02, 1.1, 0.96],
      [1.3, 0.3, 1.0, 1.08, 0.96],
      [2.1, 0.32, 0.94, 1.02, 0.94],
      [2.42, 0.38, 0.84, 0.92, 0.89],
      [2.55, 0.5, 0.72, 0.78, 0.8],
    ],
    cabin: { x: [1.42, 0.8, -0.5, -0.74], base: 1.07, roof: 1.74, half: 0.87, roofHalf: 0.7, side: [[0.12, 0.52], [0.56, 0.92]], rearGlass: true },
    axles: [-1.62, 1.66],
    wheel: 0.39,
    lamp: { front: 0.82, rear: 0.94, z: 0.76 },
  },
  van: {
    body: [
      [-2.6, 0.42, 1.06, 1.14, 0.94],
      [-2.5, 0.32, 1.08, 1.16, 0.99],
      [0.6, 0.28, 1.08, 1.16, 1.0],
      [1.5, 0.28, 1.04, 1.12, 0.99],
      [2.2, 0.3, 0.94, 1.02, 0.96],
      [2.5, 0.36, 0.8, 0.88, 0.9],
      [2.6, 0.5, 0.68, 0.74, 0.8],
    ],
    cabin: { x: [2.0, 1.2, -2.46, -2.56], base: 1.12, roof: 2.28, half: 0.96, roofHalf: 0.84, side: [[0.08, 0.27]], rearGlass: false },
    axles: [-1.6, 1.66],
    wheel: 0.36,
    lamp: { front: 0.78, rear: 1.0, z: 0.82 },
  },
  ambulance: {
    body: [
      [-2.7, 0.44, 1.1, 1.18, 0.98],
      [-2.6, 0.34, 1.12, 1.2, 1.03],
      [0.6, 0.3, 1.12, 1.2, 1.04],
      [1.6, 0.3, 1.08, 1.16, 1.03],
      [2.3, 0.32, 0.98, 1.06, 0.99],
      [2.6, 0.38, 0.84, 0.92, 0.92],
      [2.7, 0.52, 0.7, 0.76, 0.82],
    ],
    cabin: { x: [2.05, 1.25, -2.58, -2.66], base: 1.16, roof: 2.5, half: 1.0, roofHalf: 0.94, side: [[0.08, 0.26]], rearGlass: false },
    axles: [-1.7, 1.74],
    wheel: 0.37,
    lamp: { front: 0.8, rear: 1.02, z: 0.84 },
  },
  bus: {
    body: [
      [-4.4, 0.5, 1.1, 1.24, 1.12],
      [-4.28, 0.34, 1.16, 1.3, 1.25],
      [4.2, 0.34, 1.16, 1.3, 1.25],
      [4.38, 0.44, 1.0, 1.16, 1.14],
    ],
    cabin: { x: [4.34, 4.22, -4.3, -4.38], base: 1.3, roof: 3.02, half: 1.23, roofHalf: 1.18, side: [[0.02, 0.1], [0.12, 0.3], [0.32, 0.5], [0.52, 0.7], [0.72, 0.94]], rearGlass: true },
    axles: [-2.7, 2.75],
    wheel: 0.48,
    lamp: { front: 0.72, rear: 0.86, z: 0.98 },
  },
  truck: {
    body: [
      [1.3, 0.5, 1.2, 1.26, 1.06],
      [1.42, 0.44, 1.22, 1.28, 1.1],
      [2.9, 0.44, 1.2, 1.26, 1.1],
      [3.3, 0.46, 1.1, 1.18, 1.04],
      [3.4, 0.6, 0.96, 1.02, 0.94],
    ],
    cabin: { x: [3.24, 2.9, 1.42, 1.34], base: 1.24, roof: 2.42, half: 1.05, roofHalf: 0.94, side: [[0.1, 0.62]], rearGlass: false },
    axles: [-2.15, 2.4],
    wheel: 0.46,
    lamp: { front: 0.84, rear: 0.78, z: 0.86 },
  },
};

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Triangles with a color, turned into flat-by-angle shaded geometry. */
class Panel {
  pos: number[] = [];
  col: number[] = [];

  tri(a: V3, b: V3, c: V3, rgb: V3) {
    this.pos.push(...a, ...b, ...c);
    this.col.push(...rgb, ...rgb, ...rgb);
  }

  quad(a: V3, b: V3, c: V3, d: V3, rgb: V3) {
    this.tri(a, b, c, rgb);
    this.tri(a, c, d, rgb);
  }

  build(T: Three): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.col, 3));
    const out = toCreasedNormals(g, 0.6);
    if (out !== g) g.dispose();
    out.computeBoundingSphere();
    return out;
  }
}

function buildCar(T: Three, variant: CarVariant): { paint: THREE.BufferGeometry; trim: THREE.BufferGeometry } {
  const s = SHAPES[variant];
  const paint = new Panel();
  const trim = new Panel();
  const white: V3 = [1, 1, 1];
  const c = new T.Color();
  const rgb = (hex: number): V3 => {
    c.setHex(hex);
    return [c.r, c.g, c.b];
  };
  /** Axis-aligned box, faces wound outward. */
  const box = (p: Panel, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: V3) => {
    const v = (x: number, y: number, z: number): V3 => [x, y, z];
    p.quad(v(x1, y0, z1), v(x1, y0, z0), v(x1, y1, z0), v(x1, y1, z1), color);
    p.quad(v(x0, y0, z0), v(x0, y0, z1), v(x0, y1, z1), v(x0, y1, z0), color);
    p.quad(v(x0, y1, z1), v(x1, y1, z1), v(x1, y1, z0), v(x0, y1, z0), color);
    p.quad(v(x0, y0, z1), v(x1, y0, z1), v(x1, y1, z1), v(x0, y1, z1), color);
    p.quad(v(x1, y0, z0), v(x0, y0, z0), v(x0, y1, z0), v(x1, y1, z0), color);
  };
  const ring = ([x, sill, shoulder, top, half]: Station): V3[] => {
    const right: V3[] = [
      [x, sill, half * 0.9],
      [x, sill + (shoulder - sill) * 0.3, half * 0.985],
      [x, sill + (shoulder - sill) * 0.8, half],
      [x, shoulder, half * 0.965],
      [x, top, half * 0.86],
    ];
    const left = right.map(([a, b, z]): V3 => [a, b, -z]).reverse();
    return [...right, [x, top + 0.025, 0], ...left];
  };
  const rings = s.body.map(ring);
  for (let i = 0; i < rings.length - 1; i++)
    for (let j = 0; j < rings[i].length - 1; j++) paint.quad(rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1], white);
  const cap = (r: V3[], front: boolean) => {
    for (let j = 1; j < r.length - 1; j++) {
      if (front) paint.tri(r[0], r[j + 1], r[j], white);
      else paint.tri(r[0], r[j], r[j + 1], white);
    }
  };
  cap(rings[0], false);
  cap(rings[rings.length - 1], true);
  /* Floor pan, so nothing shows through under the sills. */
  const x0 = s.body[0][0];
  const x1 = s.body[s.body.length - 1][0];
  const halfW = CAR_SPEC[variant].wid / 2;
  box(trim, x0 + 0.12, x1 - 0.12, 0.2, 0.42, -halfW * 0.84, halfW * 0.84, rgb(BLACK));

  /* Cabin: painted panels with glass let into them. */
  const k = s.cabin;
  const foot = (x: number, z: number): V3 => [x, k.base, z * k.half];
  const eave = (x: number, z: number): V3 => [x, k.roof, z * k.roofHalf];
  const [wx, rf, rr, bx] = k.x;
  const pane = (a: V3, b: V3, d: V3, e: V3, u0: number, u1: number, v0: number, v1: number, out: V3) => {
    /* a-b along the foot, e-d along the top. */
    const at = (u: number, v: number): V3 => {
      const p = lerp3(lerp3(a, b, u), lerp3(e, d, u), v);
      return [p[0] + out[0], p[1] + out[1], p[2] + out[2]];
    };
    trim.quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), rgb(GLASS));
  };
  paint.quad(foot(wx, 1), foot(wx, -1), eave(rf, -1), eave(rf, 1), white);
  pane(foot(wx, 1), foot(wx, -1), eave(rf, -1), eave(rf, 1), 0.05, 0.95, 0.03, 0.93, [0.008, 0.008, 0]);
  paint.quad(foot(bx, -1), foot(bx, 1), eave(rr, 1), eave(rr, -1), white);
  if (k.rearGlass) pane(foot(bx, -1), foot(bx, 1), eave(rr, 1), eave(rr, -1), 0.08, 0.92, 0.12, 0.9, [-0.008, 0.008, 0]);
  paint.quad(foot(bx, 1), foot(wx, 1), eave(rf, 1), eave(rr, 1), white);
  paint.quad(foot(wx, -1), foot(bx, -1), eave(rr, -1), eave(rf, -1), white);
  for (const [u0, u1] of k.side) {
    pane(foot(wx, -1), foot(bx, -1), eave(rr, -1), eave(rf, -1), u0, u1, 0.1, 0.86, [0, 0, -0.008]);
    pane(foot(bx, 1), foot(wx, 1), eave(rf, 1), eave(rr, 1), 1 - u1, 1 - u0, 0.1, 0.86, [0, 0, 0.008]);
  }
  /* A roof with a slight crown. */
  const ridge = (x: number): V3 => [x, k.roof + 0.035, 0];
  paint.quad(eave(rr, 1), eave(rf, 1), ridge(rf - 0.08), ridge(rr + 0.08), white);
  paint.quad(ridge(rr + 0.08), ridge(rf - 0.08), eave(rf, -1), eave(rr, -1), white);
  paint.tri(eave(rf, 1), eave(rf, -1), ridge(rf - 0.08), white);
  paint.tri(eave(rr, -1), eave(rr, 1), ridge(rr + 0.08), white);

  /* Wheel wells, seams, handles and mirrors. */
  const zAt = (x: number) => {
    let i = 0;
    while (i < s.body.length - 2 && s.body[i + 1][0] < x) i++;
    const a = s.body[i];
    const b = s.body[i + 1];
    return a[4] + ((b[4] - a[4]) * (x - a[0])) / (b[0] - a[0]);
  };
  for (const side of [-1, 1]) {
    for (const ax of s.axles) {
      const z = side * ((variant === "truck" && ax < 0 ? halfW - 0.12 : zAt(ax)) + 0.006);
      const R = s.wheel + 0.065;
      const pts: V3[] = [];
      for (let i = 0; i <= 14; i++) {
        const a = -0.35 + (i / 14) * (Math.PI + 0.7);
        pts.push([ax + Math.cos(a) * R, Math.max(0.2, s.wheel + Math.sin(a) * R), z]);
      }
      for (let i = 1; i < pts.length - 1; i++) {
        if (side > 0) trim.tri(pts[0], pts[i], pts[i + 1], rgb(BLACK));
        else trim.tri(pts[0], pts[i + 1], pts[i], rgb(BLACK));
      }
    }
    const seams = variant === "truck" ? [1.7, 2.75] : k.side.length > 1 ? [wx - 0.12, (wx + bx) / 2 + 0.02, bx + 0.42] : [wx - 0.12, wx - 1.2];
    for (const x of seams) {
      const z = side * (zAt(x) + 0.004);
      const lo = s.body[2][1] + 0.12;
      const hi = s.body[2][2] - 0.02;
      box(trim, x - 0.008, x + 0.008, lo, hi, Math.min(z, z * 0.99), Math.max(z, z * 0.99), rgb(BLACK));
    }
    for (const x of seams.slice(1)) {
      const z = side * zAt(x);
      box(trim, x + 0.1, x + 0.27, s.body[2][2] - 0.13, s.body[2][2] - 0.095, z - 0.018, z + 0.018, rgb(CHROME));
    }
    const mz = side * (k.half + 0.09);
    box(paint, wx - 0.36, wx - 0.24, k.base + 0.06, k.base + 0.2, mz - 0.07, mz + 0.07, white);
  }

  /* Nose and tail: grille, bumpers, lamp housings, plates. */
  const nose = s.body[s.body.length - 1];
  const tail = s.body[0];
  const fz = nose[4];
  const lz = s.lamp.z;
  box(trim, x1 - 0.1, x1 + 0.012, nose[1] + 0.02, nose[2] - 0.03, -fz * 0.62, fz * 0.62, rgb(BLACK));
  box(trim, x1 - 0.1, x1 + 0.016, (nose[1] + nose[2]) / 2 - 0.01, (nose[1] + nose[2]) / 2 + 0.012, -fz * 0.6, fz * 0.6, rgb(CHROME));
  box(trim, x1 - 0.26, x1 - 0.02, 0.27, nose[1] + 0.01, -fz * 0.94, fz * 0.94, rgb(DARK));
  box(trim, x0 + 0.01, x0 + 0.3, 0.29, tail[1] + 0.02, -tail[4] * 0.96, tail[4] * 0.96, rgb(DARK));
  box(trim, x0 - 0.012, x0 + 0.05, tail[1] + 0.06, tail[1] + 0.18, -0.2, 0.2, rgb(0xe8e6de));
  for (const side of [-1, 1]) {
    const z = side * lz;
    box(trim, x1 - 0.32, x1 - 0.015, s.lamp.front - 0.065, s.lamp.front + 0.065, z - 0.17, z + 0.17, rgb(LENS));
    if (variant !== "truck") box(trim, x0 - 0.004, x0 + 0.12, s.lamp.rear - 0.07, s.lamp.rear + 0.07, z - 0.15, z + 0.15, rgb(REAR));
  }

  if (variant === "pickup") {
    box(trim, -2.36, -0.82, 1.1, 1.142, -0.76, 0.76, rgb(BLACK));
    for (const z of [-0.86, 0.86]) box(paint, -2.46, -0.76, 1.08, 1.22, z - 0.07, z + 0.07, white);
    box(paint, -2.53, -2.4, 0.9, 1.22, -0.92, 0.92, white);
  } else if (variant === "suv") {
    for (const z of [-0.6, 0.6]) box(trim, -1.7, 0.36, 1.74, 1.78, z - 0.025, z + 0.025, rgb(DARK));
  } else if (variant === "sports") {
    box(trim, -2.05, -1.82, 1.02, 1.05, -0.78, 0.78, rgb(BLACK));
    for (const z of [-0.55, 0.55]) box(trim, -1.96, -1.88, 0.84, 1.03, z - 0.03, z + 0.03, rgb(BLACK));
  } else if (variant === "taxi") {
    box(trim, -0.42, -0.06, 1.45, 1.61, -0.34, 0.34, rgb(0xfff1c4));
    for (let i = 0; i < 14; i++)
      for (const side of [-1, 1]) {
        const x = -1.05 + i * 0.14;
        const y = i % 2 ? 0.7 : 0.77;
        const z = side * (zAt(x) + 0.003);
        box(trim, x, x + 0.14, y, y + 0.07, Math.min(z, z * 0.995), Math.max(z, z * 0.995), rgb(BLACK));
      }
  } else if (variant === "police") {
    for (const side of [-1, 1]) {
      const z = side * (zAt(0) + 0.002);
      box(trim, -1.0, 0.86, 0.3, 0.84, Math.min(z, z * 0.99), Math.max(z, z * 0.99), rgb(0x14181f));
    }
    box(trim, -0.36, -0.14, 1.45, 1.49, -0.56, 0.56, rgb(BLACK));
    box(trim, -0.37, -0.13, 1.49, 1.6, -0.54, -0.06, rgb(0xe02a2a));
    box(trim, -0.37, -0.13, 1.49, 1.6, 0.06, 0.54, rgb(0x2a62f0));
  } else if (variant === "ambulance") {
    for (const side of [-1, 1]) {
      const z = side * 1.036;
      box(trim, -2.5, 2.1, 0.86, 1.06, Math.min(z, z * 0.99), Math.max(z, z * 0.99), rgb(0xd02525));
    }
    box(trim, 0.92, 1.18, 2.5, 2.54, -0.8, 0.8, rgb(BLACK));
    box(trim, 0.9, 1.2, 2.54, 2.67, -0.78, -0.08, rgb(0xe02a2a));
    box(trim, 0.9, 1.2, 2.54, 2.67, 0.08, 0.78, rgb(0x2a62f0));
  } else if (variant === "truck") {
    box(trim, -3.36, 1.3, 0.62, 0.8, -0.5, 0.5, rgb(DARK));
    box(trim, -3.38, 1.18, 0.86, 3.06, -halfW + 0.02, halfW - 0.02, rgb(0xdedbd3));
    for (const side of [-1, 1]) {
      const z = side * (halfW - 0.012);
      box(paint, -3.3, 1.1, 1.5, 1.9, Math.min(z, z * 0.99), Math.max(z, z * 0.99), white);
      box(trim, -1.35, 0.95, 0.48, 0.56, z * 0.93 - 0.02, z * 0.93 + 0.02, rgb(CHROME));
      box(trim, -3.4, -3.34, 0.7, 0.84, side * 0.86 - 0.16, side * 0.86 + 0.16, rgb(REAR));
    }
    box(trim, -3.392, -3.37, 0.9, 3.02, -0.012, 0.012, rgb(DARK));
  }
  return { paint: paint.build(T), trim: trim.build(T) };
}

/** Tire with a spoked rim on each side, axle along z. */
function buildWheel(T: Three): THREE.BufferGeometry {
  const p = new Panel();
  const c = new T.Color();
  const rgb = (hex: number): V3 => {
    c.setHex(hex);
    return [c.r, c.g, c.b];
  };
  const n = 16;
  const at = (i: number, r: number, z: number): V3 => [Math.cos((i / n) * Math.PI * 2) * r, Math.sin((i / n) * Math.PI * 2) * r, z];
  const W = 0.32;
  for (let i = 0; i < n; i++) {
    p.quad(at(i, 1, -W), at(i, 1, W), at(i + 1, 1, W), at(i + 1, 1, -W), rgb(0x15171a));
    for (const s of [-1, 1]) {
      const a = at(i, 1, s * W);
      const b = at(i + 1, 1, s * W);
      const d = at(i + 1, 0.68, s * W * 1.02);
      const e = at(i, 0.68, s * W * 1.02);
      const h: V3 = [0, 0, s * W * 0.86];
      const spoke = rgb(i % 3 === 0 ? 0x2a2e33 : 0xa9b0b7);
      if (s > 0) {
        p.quad(a, e, d, b, rgb(0x1b1d20));
        p.tri(e, h, d, spoke);
      } else {
        p.quad(a, b, d, e, rgb(0x1b1d20));
        p.tri(e, d, h, spoke);
      }
    }
  }
  return p.build(T);
}

export interface CarPose {
  variant: CarVariant;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Nose up is positive. */
  pitch: number;
  paint: THREE.Color;
  /** Rolled distance, turns the wheels. */
  spin: number;
}

export interface CarLights {
  brake: boolean;
  /** -1 left, 1 right, 0 off. */
  signal: number;
  blink: boolean;
  /** Flashing the high beams. */
  beam?: boolean;
  /** Police lights: which side is lit right now, -1 red or 1 blue. */
  siren?: number;
}

export interface CarFleet {
  begin(): void;
  /** `near` cars get wheels and lamps; far ones are a few pixels tall and do without. */
  add(car: CarPose, lights: CarLights | null, near: boolean, bare?: boolean): void;
  end(): void;
}

export interface CarKit {
  /** `still` is for parked cars: they are placed once, so the ones out of view can be skipped. */
  fleet(parent: THREE.Object3D, max: number, lit: boolean, still?: boolean): CarFleet;
  /** One crumpled body, hit at (x, y, z) in the car's own frame. Dispose it when the car goes. */
  wreck(variant: CarVariant, paint: THREE.Color, at: THREE.Vector3, dir: THREE.Vector3, depth: number): { body: THREE.Group; dispose(): void };
  setNight(night: boolean): void;
  /** Gold rush: every car turns to gold. */
  setGold(on: boolean): void;
}

export function createCarKit(
  T: Three,
  own: <G extends { dispose(): void }>(g: G) => G,
  tex: { soft: THREE.Texture; reflection: THREE.Texture },
): CarKit {
  const paintMat = own(new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.25, envMap: tex.reflection, envMapIntensity: 0.9, side: T.DoubleSide }));
  const trimMat = own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.14, metalness: 0.1, envMap: tex.reflection, envMapIntensity: 0.9, side: T.DoubleSide }));
  const wheelMat = own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  const lampMat = own(new T.MeshBasicMaterial({ toneMapped: false }));
  const haloMat = own(new T.MeshBasicMaterial({ map: tex.soft, transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
  const shadeMat = own(new T.MeshBasicMaterial({ map: tex.soft, color: 0x000000, transparent: true, opacity: 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const geo = Object.fromEntries(
    CAR_VARIANTS.map((v) => {
      const g = buildCar(T, v);
      own(g.paint);
      own(g.trim);
      return [v, g];
    }),
  ) as Record<CarVariant, ReturnType<typeof buildCar>>;
  const wheelGeo = own(buildWheel(T));
  const lampGeo = own(new T.BoxGeometry(1, 1, 1));
  const cardGeo = own(new T.PlaneGeometry(1, 1).rotateY(Math.PI / 2));
  const flatGeo = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const halos: THREE.Object3D[] = [];
  let night = true;

  const HEAD = new T.Color(1, 0.94, 0.8);
  const TAIL = new T.Color(0.42, 0.02, 0.02);
  const BRAKE = new T.Color(1, 0.09, 0.05);
  const AMBER = new T.Color(1, 0.55, 0.04);
  const GLOW_HEAD = new T.Color(0.75, 0.68, 0.52);
  const GLOW_BEAM = new T.Color(1.5, 1.45, 1.3);
  const GLOW_TAIL = new T.Color(0.24, 0.02, 0.015);
  const GLOW_BRAKE = new T.Color(0.85, 0.08, 0.05);
  const GLOW_AMBER = new T.Color(0.7, 0.36, 0.03);
  const POOL = new T.Color(0.2, 0.18, 0.13);
  const SIREN_RED = new T.Color(1, 0.12, 0.1);
  const SIREN_BLUE = new T.Color(0.15, 0.35, 1);
  const GLOW_RED = new T.Color(0.95, 0.06, 0.05);
  const GLOW_BLUE = new T.Color(0.08, 0.22, 1.1);

  const setNight = (on: boolean) => {
    night = on;
    paintMat.envMapIntensity = trimMat.envMapIntensity = on ? 0.08 : 0.9;
    /* Lamps are their own material, so they stay as bright as ever. */
    for (const m of [paintMat, trimMat, wheelMat]) m.color.setScalar(on ? AFTER_DARK : 1);
    shadeMat.opacity = on ? 0.4 : 0.62;
    /* The glow layer stays on by day for high beams; it is empty unless someone flashes. */
    for (const h of halos) h.visible = true;
  };

  const setGold = (on: boolean) => {
    for (const m of [paintMat, trimMat, wheelMat]) {
      m.emissive.setHex(on ? 0xd98200 : 0x000000);
      m.emissiveIntensity = on ? (m === paintMat ? 0.75 : 0.4) : 1;
    }
    paintMat.metalness = on ? 0.7 : 0.25;
  };

  const fleet = (parent: THREE.Object3D, max: number, lit: boolean, still = false): CarFleet => {
    const layer = (g: THREE.BufferGeometry, m: THREE.Material, count: number, order = 0, colored = false) => {
      const mesh = own(new T.InstancedMesh(g, m, count));
      mesh.frustumCulled = false;
      mesh.count = 0;
      mesh.renderOrder = order;
      if (!still) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if (colored) mesh.setColorAt(0, HEAD);
      parent.add(mesh);
      return mesh;
    };
    const paint = {} as Record<CarVariant, THREE.InstancedMesh>;
    const trim = {} as Record<CarVariant, THREE.InstancedMesh>;
    for (const v of CAR_VARIANTS) {
      paint[v] = layer(geo[v].paint, paintMat, max, 0, true);
      trim[v] = layer(geo[v].trim, trimMat, max);
    }
    const wheels = layer(wheelGeo, wheelMat, max * 4);
    const shade = layer(flatGeo, shadeMat, max, 1);
    const lamps = lit ? layer(lampGeo, lampMat, max * 8, 0, true) : null;
    const glow = lit ? layer(cardGeo, haloMat, max * 8, 3, true) : null;
    const pools = lit ? layer(flatGeo, haloMat, max, 2, true) : null;
    if (glow) halos.push(glow);
    if (pools) halos.push(pools);
    const all = [...Object.values(paint), ...Object.values(trim), wheels, shade, ...(lamps && glow && pools ? [lamps, glow, pools] : [])];

    const body = new T.Matrix4();
    const part = new T.Matrix4();
    const quat = new T.Quaternion();
    const euler = new T.Euler(0, 0, 0, "YZX");
    const pos = new T.Vector3();
    const size = new T.Vector3();
    const put = (mesh: THREE.InstancedMesh, x: number, y: number, z: number, sx: number, sy: number, sz: number, roll = 0, color?: THREE.Color) => {
      if (mesh.count >= mesh.instanceMatrix.count) return;
      euler.set(0, 0, roll);
      part.compose(pos.set(x, y, z), quat.setFromEuler(euler), size.set(sx, sy, sz)).premultiply(body);
      mesh.setMatrixAt(mesh.count, part);
      if (color) mesh.setColorAt(mesh.count, color);
      mesh.count++;
    };

    return {
      begin() {
        for (const m of all) m.count = 0;
      },
      add(car, lights, near, bare = false) {
        const s = SHAPES[car.variant];
        const spec = CAR_SPEC[car.variant];
        euler.set(0, car.yaw, car.pitch);
        body.compose(pos.set(car.x, car.y, car.z), quat.setFromEuler(euler), size.set(1, 1, 1));
        /* A crumpled car brings its own body. */
        if (!bare) {
          put(paint[car.variant], 0, 0, 0, 1, 1, 1, 0, car.paint);
          put(trim[car.variant], 0, 0, 0, 1, 1, 1);
        }
        if (!near) return;
        put(shade, 0, 0.05, 0, spec.len * 1.3, 1, spec.wid * 1.5);
        const half = spec.wid / 2;
        for (const ax of s.axles)
          for (const side of [-1, 1]) put(wheels, ax, s.wheel, side * (half - 0.12), s.wheel, s.wheel, 0.38, -car.spin / s.wheel);
        if (!lights || !lamps || !glow || !pools) return;
        if (lights.siren) {
          const red = lights.siren < 0;
          put(lamps, -0.25, 1.55, lights.siren * 0.3, 0.28, 0.13, 0.5, 0, red ? SIREN_RED : SIREN_BLUE);
          put(glow, -0.05, 1.62, lights.siren * 0.3, 1, 3.6, 3.6, 0, red ? GLOW_RED : GLOW_BLUE);
          put(pools, 0, 0.09, 0, 11, 1, 11, 0, red ? GLOW_RED : GLOW_BLUE);
        }
        const nose = spec.len / 2;
        const { front, rear, z } = s.lamp;
        for (const side of [-1, 1]) {
          if (night || lights.beam) {
            const wide = lights.beam ? 3.4 : 1.25;
            put(lamps, nose - 0.02, front, side * z, 0.05, 0.1, 0.3, 0, HEAD);
            put(glow, nose + 0.1, front, side * z, 1, wide, wide, 0, lights.beam ? GLOW_BEAM : GLOW_HEAD);
          }
          const stop = lights.brake;
          if (stop || night) {
            put(lamps, -nose - 0.012, rear, side * z, 0.03, 0.12, 0.28, 0, stop ? BRAKE : TAIL);
            if (night) put(glow, -nose - 0.1, rear, side * z, 1, stop ? 1.3 : 0.7, stop ? 1.3 : 0.7, 0, stop ? GLOW_BRAKE : GLOW_TAIL);
          }
          if (lights.blink && lights.signal === side) {
            const at = side * Math.min(half - 0.1, z + 0.12);
            put(lamps, nose - 0.1, front - 0.02, at, 0.14, 0.09, 0.14, 0, AMBER);
            put(lamps, -nose - 0.016, rear + 0.1, at, 0.05, 0.08, 0.16, 0, AMBER);
            if (night) put(glow, -nose - 0.12, rear + 0.1, at, 1, 0.8, 0.8, 0, GLOW_AMBER);
          }
        }
        if (lights.brake) put(lamps, s.cabin.x[2] - 0.05, s.cabin.roof - 0.05, 0, 0.05, 0.035, 0.34, 0, BRAKE);
        if (night) put(pools, nose + 5.2, 0.09, 0, 10.5, 1, 5.2, 0, POOL);
      },
      end() {
        for (const m of all) {
          m.instanceMatrix.needsUpdate = true;
          if (m.instanceColor) m.instanceColor.needsUpdate = true;
          if (!still) continue;
          if (!m.count) m.removeFromParent();
          else m.computeBoundingSphere();
          m.frustumCulled = true;
        }
      },
    };
  };
  const wreck: CarKit["wreck"] = (variant, paint, at, dir, depth) => {
    const body = new T.Group();
    const skin = paintMat.clone();
    skin.color.multiply(paint);
    const shapes = [dent(T, geo[variant].paint, at, dir, depth), dent(T, geo[variant].trim, at, dir, depth)];
    body.add(new T.Mesh(shapes[0], skin), new T.Mesh(shapes[1], trimMat));
    return {
      body,
      dispose() {
        body.removeFromParent();
        skin.dispose();
        for (const g of shapes) g.dispose();
      },
    };
  };
  return { fleet, setGold, setNight, wreck };
}

