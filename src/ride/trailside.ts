import type * as THREE from "three";
import { boxInto, Sheet, type RGB } from "./sheet";
import { trailStrip, type Spot } from "./trails";

/** A bench and which way it looks out. */
export interface Rest {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** One footpath as it is seen: worn earth on the ground, a sign at each end, and a bench at the top. */
export function trailside(T: typeof import("three"), o: {
  line: readonly Spot[];
  rest: Rest | null;
  ground(x: number, z: number): number;
  /** The ground as drawn, when that is not quite what the wheels feel. */
  drawn(x: number, z: number): number;
  path: THREE.Material;
  plain: THREE.Material;
  sign(miles: string): THREE.Material;
  own<X extends { dispose(): void }>(x: X): X;
}): THREE.Group {
  const { line, rest, ground, own } = o;
  const group = new T.Group();
  const strip = new T.Mesh(own(trailStrip(T, line, o.drawn)), o.path);
  strip.receiveShadow = true;
  group.add(strip);
  const wood = new Sheet();
  const plane = own(new T.PlaneGeometry(1.7, 0.425));
  const face1 = o.sign(`${((line.length * 1.6) / 1609.34).toFixed(1)} mi`);
  for (const way of [1, -1]) {
    const [a, b] = way > 0 ? [line[3], line[6]] : [line[line.length - 4], line[line.length - 7]];
    const far = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const [fx, fz] = [(b.x - a.x) / far, (b.z - a.z) / far];
    const [x, z] = [a.x - fz * 1.9, a.z + fx * 1.9];
    const [y, face] = [ground(x, z), Math.atan2(fx, -fz)];
    const front = new T.Mesh(plane, face1);
    front.position.set(x, y + 1.35, z);
    front.rotation.y = -face;
    front.translateZ(0.1);
    group.add(front);
    boxInto(wood, [x, y + 1.11, z], face, [1.8, 0.48, 0.07], [0.3, 0.2, 0.12]);
    for (const k of [-0.7, 0.7]) boxInto(wood, [x + Math.cos(face) * k, y - 0.3, z + Math.sin(face) * k], face, [0.12, 1.95, 0.12], [0.34, 0.23, 0.14]);
  }
  if (rest) {
    const [c, s] = [Math.cos(rest.yaw), Math.sin(rest.yaw)];
    const put = (right: number, ahead: number, up: number, size: RGB, tone: RGB) => boxInto(wood, [rest.x + c * right + s * ahead, rest.y + up, rest.z + s * right - c * ahead], rest.yaw, size, tone);
    for (const d of [-0.18, 0, 0.18]) put(0, d, 0.44, [1.9, 0.07, 0.16], [0.36, 0.22, 0.12]);
    for (const up of [0.62, 0.82]) put(0, -0.32, up, [1.9, 0.14, 0.06], [0.36, 0.22, 0.12]);
    for (const k of [-0.7, 0.7]) put(k, -0.05, -0.3, [0.14, 0.75, 0.5], [0.26, 0.17, 0.1]);
  }
  group.add(new T.Mesh(own(wood.build(T)), o.plain));
  return group;
}
