import type * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { chassisOf, type ChassisId } from "../../data/chassis";

/**
 * The four frames. Each one is the finished bike bent into another shape, plus the tubes and plates
 * that make it what it is. All of it is in the model file's own coordinates (x forward, y up), so
 * the forks, swingarm, chain and shock keep working wherever the axles end up.
 */
type Three = typeof import("three");
type P3 = [number, number, number];

interface Shape {
  /** How far the back and front axles move out, and how much the body is raised. */
  rear: number;
  front: number;
  up: number;
  /** Width of the frame, and how much metal is added to the spars. */
  wide: number;
  thick: number;
  /** Length of the tail, and how far its tip is lifted. */
  tail: number;
  tailUp: number;
  bar: number;
  fork: number;
  seat: number;
}
const SHAPES: Record<ChassisId, Shape> = {
  mid: { rear: 0, front: 0, up: 0, wide: 1, thick: 0, tail: 1, tailUp: 0, bar: 0, fork: 0, seat: 0 },
  heavy: { rear: 0.035, front: 0.035, up: 0.04, wide: 1.1, thick: 0.0068, tail: 1, tailUp: 0, bar: 0.02, fork: 0.0055, seat: 0.0127 },
  long: { rear: 0.19, front: 0.1, up: -0.055, wide: 0.96, thick: 0.001, tail: 1, tailUp: -0.03, bar: -0.03, fork: 0, seat: 0 },
  short: { rear: -0.06, front: -0.045, up: 0.035, wide: 1, thick: 0.0018, tail: 0.74, tailUp: 0.03, bar: 0.045, fork: 0, seat: 0 },
};
export const shapeOf = (id: unknown): Shape => SHAPES[chassisOf(id).id];

const REAR_X = -0.635;
const FRONT_X = 0.635;
const WHEEL_Y = 0.3175;
const PIVOT_X = -0.165;
const STEM_Y = 0.985;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Where a point of the midsize bike ends up on this frame. `name` is the part it belongs to. */
export function bend(s: Shape, [x0, y0, z0]: readonly [number, number, number], name = "", steer = false): P3 {
  let [x, y, z] = [x0, y0, z0];
  if (steer) {
    const down = /^ub_(caliper_f|axle_f|rotor_guard_f|fork_foot)/.test(name) ? 1 : clamp01((STEM_Y - y) / (STEM_Y - WHEEL_Y));
    if (/^ub_(bar$|grip|throttle|display|lever|brake_line_f|cable_)/.test(name)) y += s.bar * clamp01((y - STEM_Y) / 0.06);
    return [x + s.front * down, y + s.up * (1 - down), z];
  }
  /* Bolted to the back axle, so it moves with it whole. */
  if (/^ub_(caliper_r|axle_r|rotor_guard_r)/.test(name)) return [x - s.rear, y, z];
  if (/^ub_(shock|peg|motor|sprocket_drive|crank)/.test(name)) return [x, y + s.up, z];
  const low = x < PIVOT_X && y < 0.56 && !/seat|subframe|fair|tail/.test(name);
  if (low || /swingarm|chain_guide|mudguard/.test(name)) {
    const back = low ? clamp01((PIVOT_X - x) / (PIVOT_X - REAR_X)) : 0;
    x -= s.rear * back;
    y += s.up * (1 - back);
  } else {
    y += s.up;
    if (x < -0.15 && y > 0.6) {
      x = -0.15 + (x + 0.15) * s.tail;
      y += s.tailUp * clamp01((-0.15 - x) / 0.35);
    }
  }
  if (/^ub_(frame|subframe|brackets|fair_medium|fair_kit|seat|trim)/.test(name)) z *= s.wide;
  return [x, y, z];
}

/** Axles, swingarm pivot, steering stem and tail hinge of a frame. */
export function pointsOf(id: unknown, stem: readonly [number, number], forkUp: readonly [number, number], tail: readonly [number, number]) {
  const s = shapeOf(id);
  const top = bend(s, [stem[0], stem[1], 0], "", true);
  const foot = bend(s, [stem[0] - forkUp[0] * 0.6, stem[1] - forkUp[1] * 0.6, 0], "", true);
  const long = Math.hypot(top[0] - foot[0], top[1] - foot[1]);
  const hinge = bend(s, [tail[0], tail[1], 0], "ub_tail");
  return {
    rearX: REAR_X - s.rear,
    frontX: FRONT_X + s.front,
    up: s.up,
    stem: [top[0], top[1]] as [number, number],
    forkUp: [(top[0] - foot[0]) / long, (top[1] - foot[1]) / long] as [number, number],
    tail: [hinge[0], hinge[1]] as [number, number],
  };
}

export interface ChassisPaint {
  paint: THREE.Material;
  black: THREE.Material;
  steel: THREE.Material;
  /** Lays a frame skin over new metal. */
  wrap: (geo: THREE.BufferGeometry) => THREE.BufferGeometry;
}

/** Bends the finished bike into the frame picked and bolts on what that frame adds. */
export function applyChassis(T: Three, id: unknown, root: THREE.Object3D, steerRoot: THREE.Object3D, swingParts: THREE.Object3D, forkLow: THREE.Object3D, high: boolean, m: ChassisPaint, track: (g: { dispose(): void }) => void): void {
  const which = chassisOf(id).id;
  root.userData.chassis = which;
  if (which === "mid") return;
  const s = SHAPES[which];
  root.updateMatrixWorld(true);
  const home = new T.Matrix4().copy(root.matrixWorld).invert();
  const v = new T.Vector3();
  const move = (at: THREE.Vector3, name: string, steer: boolean) => at.set(...bend(s, [at.x, at.y, at.z], name, steer));

  const walk = (o: THREE.Object3D, steer: boolean) => {
    /* Wheels sit on the moved axles already, and the chain is laid out between them. */
    if (/^ub_(wheel_|chain$)/.test(o.name) || o.userData.placed) return;
    const turns = steer || o === steerRoot;
    const here = new T.Matrix4().multiplyMatrices(home, o.matrixWorld);
    if (o.userData.whole) {
      /* Something with a hinge or a shaft of its own: it moves as one piece. */
      v.setFromMatrixPosition(here);
      move(v, o.name, turns);
      o.position.copy(v.applyMatrix4(new T.Matrix4().multiplyMatrices(home, o.parent!.matrixWorld).invert()));
      return;
    }
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      const back = here.clone().invert();
      const many = mesh as THREE.InstancedMesh;
      if (many.isInstancedMesh) {
        const one = new T.Matrix4();
        for (let i = 0; i < many.count; i++) {
          many.getMatrixAt(i, one);
          one.premultiply(here);
          v.setFromMatrixPosition(one);
          move(v, o.name, turns);
          one.setPosition(v).premultiply(back);
          many.setMatrixAt(i, one);
        }
        many.instanceMatrix.needsUpdate = true;
      } else {
        const fat = o.name === "ub_frame" ? s.thick : o.name === "ub_seat" ? s.seat : /^ub_fork_(outer|stanchion)$/.test(o.name) ? s.fork : 0;
        const geo = mesh.geometry.clone();
        if (fat) thicken(T, geo, fat);
        const pos = geo.getAttribute("position");
        for (let i = 0; i < pos.count; i++) {
          v.fromBufferAttribute(pos, i).applyMatrix4(here);
          move(v, o.name, turns);
          v.applyMatrix4(back);
          pos.setXYZ(i, v.x, v.y, v.z);
        }
        pos.needsUpdate = true;
        geo.computeBoundingSphere();
        geo.computeBoundingBox();
        track(geo);
        mesh.geometry = geo;
      }
    }
    for (const c of [...o.children]) walk(c, turns);
  };
  for (const c of [...root.children]) walk(c, false);
  addMetal(T, which, s, root, swingParts, forkLow, high, m, track);
}

/** Grows a shape along its own surface, welded first so no seam opens up. */
function thicken(T: Three, geo: THREE.BufferGeometry, by: number): void {
  const bare = new T.BufferGeometry();
  bare.setAttribute("position", geo.getAttribute("position").clone());
  if (geo.index) bare.setIndex(geo.index.clone());
  const solid = mergeVertices(bare, 1e-4);
  solid.computeVertexNormals();
  const key = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => `${Math.round(a.getX(i) * 5000)},${Math.round(a.getY(i) * 5000)},${Math.round(a.getZ(i) * 5000)}`;
  const at = new Map<string, number>();
  const from = solid.getAttribute("position");
  const out = solid.getAttribute("normal");
  for (let i = 0; i < from.count; i++) at.set(key(from, i), i);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const j = at.get(key(pos, i));
    if (j !== undefined) pos.setXYZ(i, pos.getX(i) + out.getX(j) * by, pos.getY(i) + out.getY(j) * by, pos.getZ(i) + out.getZ(j) * by);
  }
  bare.dispose();
  solid.dispose();
}

function addMetal(T: Three, which: ChassisId, s: Shape, root: THREE.Object3D, swingParts: THREE.Object3D, forkLow: THREE.Object3D, high: boolean, m: ChassisPaint, track: (g: { dispose(): void }) => void): void {
  const at = (p: P3, name: string) => new T.Vector3(...bend(s, p, name));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, to: THREE.Object3D = root, name = "ub_frame_extra") => {
    const g = mat === m.paint ? m.wrap(geo) : geo;
    track(geo);
    const mesh = new T.Mesh(g, mat);
    mesh.name = name;
    mesh.userData.part = "frame";
    to.add(mesh);
    return mesh;
  };
  const tube = (pts: P3[], r: number, mat: THREE.Material, soft = 0.35, name = "ub_frame_extra", to = root) => {
    const line = new T.CatmullRomCurve3(pts.map((p) => at(p, name)), false, "catmullrom", soft);
    add(new T.TubeGeometry(line, (high ? 12 : 5) * (pts.length - 1), r / 1.1, high ? 14 : 7), mat, to);
    for (const e of [pts[0], pts[pts.length - 1]]) add(new T.SphereGeometry(r / 1.1, high ? 14 : 7, high ? 10 : 5), mat, to).position.copy(at(e, name));
  };
  const plate = (pts: [number, number][], z: number, deep: number, mat: THREE.Material, holes: P3[] = []) => {
    const outline = new T.Shape(pts.map(([x, y]) => new T.Vector2(x, y)));
    for (const [x, y, r] of holes) {
      const h = new T.Path();
      h.absarc(x, y, r, 0, Math.PI * 2, true);
      outline.holes.push(h);
    }
    const geo = new T.ExtrudeGeometry(outline, { depth: deep, bevelEnabled: true, bevelSize: 0.0022, bevelThickness: 0.0022, bevelSegments: high ? 2 : 1, curveSegments: high ? 18 : 8 }).translate(0, 0, z - deep / 2);
    const pos = geo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) pos.setXYZ(i, ...bend(s, [pos.getX(i), pos.getY(i), pos.getZ(i)], "ub_frame_extra"));
    geo.computeVertexNormals();
    add(geo, mat);
  };
  for (const z of [-1, 1]) {
    if (which === "heavy") {
      /* A full double cradle: down from the head, under the motor and up to the swingarm pivot. */
      tube([[0.285, 0.8, z * 0.07], [0.215, 0.6, z * 0.105], [0.135, 0.36, z * 0.122], [0.05, 0.262, z * 0.115], [-0.11, 0.262, z * 0.115], [-0.185, 0.33, z * 0.128], [-0.18, 0.43, z * 0.13]], 0.0155, m.paint);
      tube([[-0.125, 0.52, z * 0.128], [-0.25, 0.68, z * 0.09], [-0.36, 0.815, z * 0.072]], 0.012, m.paint);
      /* Crash bars. */
      tube([[0.19, 0.56, z * 0.112], [0.17, 0.52, z * 0.185], [0.09, 0.42, z * 0.205], [0, 0.335, z * 0.18], [-0.02, 0.275, z * 0.122]], 0.0115, m.black);
      plate([[0.335, 0.925], [0.2, 0.845], [0.225, 0.735], [0.3, 0.75]], z * 0.118, 0.007, m.paint, [[0.272, 0.842, 0.016], [0.25, 0.79, 0.012]]);
      const bolt = new T.CylinderGeometry(0.0062, 0.0062, 0.011, 6).rotateX(Math.PI / 2);
      for (const [x, y] of [[0.316, 0.9], [0.222, 0.838], [0.238, 0.752], [0.29, 0.764]]) add(bolt, m.steel).position.copy(at([x, y, z * 0.126], "ub_frame_extra"));
    }
    if (which === "long") {
      /* A braced arm carries the extra length, and a long low pan sits under the motor. */
      const arm = "ub_swingarm_extra";
      tube([[-0.2, 0.36, z * 0.1], [-0.33, 0.262, z * 0.112], [-0.52, 0.25, z * 0.118], [-0.625, 0.31, z * 0.121]], 0.0105, m.paint, 0.3, arm, swingParts);
      for (const [x, y, x2, y2] of [[-0.34, 0.262, -0.27, 0.4], [-0.34, 0.262, -0.45, 0.365], [-0.5, 0.25, -0.45, 0.365]]) tube([[x, y, z * 0.112], [x2, y2, z * 0.104]], 0.0062, m.paint, 0, arm, swingParts);
      plate([[0.15, 0.4], [0.095, 0.31], [0.06, 0.272], [-0.17, 0.272], [-0.2, 0.315], [-0.12, 0.345], [0.05, 0.345], [0.105, 0.4]], z * 0.121, 0.006, m.black, [[-0.13, 0.309, 0.012], [-0.08, 0.309, 0.012], [-0.03, 0.309, 0.012], [0.02, 0.309, 0.012]]);
    }
    if (which === "short") {
      /* An open triangle behind the motor stiffens the short back end. */
      tube([[-0.165, 0.47, z * 0.125], [-0.235, 0.62, z * 0.095], [-0.33, 0.795, z * 0.066]], 0.0115, m.paint);
      tube([[-0.1, 0.7, z * 0.115], [-0.235, 0.62, z * 0.095]], 0.009, m.paint);
      tube([[0.185, 0.7, z * 0.118], [0.13, 0.5, z * 0.127], [0.02, 0.35, z * 0.12], [-0.1, 0.285, z * 0.118], [-0.165, 0.33, z * 0.125], [-0.17, 0.43, z * 0.128]], 0.0115, m.paint);
      /* Stunt pegs on both axles, on the parts that travel with the wheels. */
      for (const [x, away, to] of [[REAR_X - s.rear, 0.161, swingParts], [FRONT_X + s.front, 0.151, forkLow]] as const) {
        add(new T.CylinderGeometry(0.0175, 0.0175, 0.068, high ? 20 : 10).rotateX(Math.PI / 2), m.paint, to).position.set(x, WHEEL_Y, z * away);
        for (const q of [-0.018, 0, 0.018]) add(new T.TorusGeometry(0.0177, 0.0015, 6, high ? 22 : 12), m.black, to).position.set(x, WHEEL_Y, z * away + q);
      }
    }
  }
  if (which === "heavy") {
    plate([[0.165, 0.37], [0.15, 0.375], [0.055, 0.258], [-0.13, 0.247], [-0.19, 0.29], [-0.18, 0.268], [-0.13, 0.232], [0.065, 0.243]], 0, 0.2, m.steel);
    for (const [x, y] of [[0.14, 0.37], [-0.11, 0.262]]) tube([[x, y, -0.115], [x, y, 0.115]], 0.012, m.paint);
  }
}
