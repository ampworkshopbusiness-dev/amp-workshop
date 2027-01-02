import type * as THREE from "three";
import type { BuildChoices } from "../lib/buildModel";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";
import { FORK_UP, STEM } from "../components/labs/ultraBee";

type Three = typeof import("three");

/** One bike design in the fleet: a real build, with an optional paint color of its own. */
export interface FleetBike {
  choices: BuildChoices;
  paint?: number;
}

/** How a bike is sitting: bars in radians (left positive), nose down in radians, springs squashed in metres. */
export interface BikeSet {
  bars: number;
  dive: number;
  sag: number;
}

export interface BikeFleet {
  /** Put copy `slot` of bike `design` somewhere. `spin` is the wheel angle. Null parks it. */
  place(design: number, slot: number, at: THREE.Matrix4 | null, spin?: number, set?: BikeSet): void;
  /** Push this frame's positions to the graphics card. */
  commit(): void;
  /** Share of their color the bikes keep, 0 to 1: less after dark. */
  dim(k: number): void;
  /** Settles once every design is built. */
  readonly ready: Promise<void>;
  dispose(): void;
}

/** For a bike that turns up in the middle of a ride: a little work each frame, one bike after another. */
export interface Pace {
  gentle(): boolean;
  after: Promise<unknown>;
}
/** Corners worked through before looking at the clock again. */
const BITE = 1500;

/** How far off a bike turns into its simple version, in meters. */
const FAR_BIKE = 17;

type Role = "body" | "steer" | "front" | "rear";
/** Parts too small to see from the player's seat. */
const SKIP = /bolt|nut$|pads|cable|connectors|mount|display|bulb|shunt/;

/**
 * Riderless bikes for the computer. Each design is the build lab's own model with its own
 * parts, folded down to a body, a front end that steers and two wheels, so a whole field costs a few draws per bike.
 * Dense parts are thinned to `grain` metres: nobody rides close enough to a car-length-away bike
 * to count the facets on its motor.
 */
export function createBikeFleet(T: Three, parent: THREE.Object3D, bikes: FleetBike[], slots: number, grain = 0.006, pace?: Pace): BikeFleet {
  const root = new T.Group();
  parent.add(root);
  const owned: { dispose(): void }[] = [];
  let gone = false;
  type Draw = { mesh: THREE.InstancedMesh; role: Role };
  const draws: Draw[][] = bikes.map(() => []);
  /* Each design rolls on its own wheel size. */
  const axles = bikes.map(() => ({ front: new T.Vector3(0.635, 0.3175, 0), rear: new T.Vector3(-0.635, 0.3175, 0) }));
  /* The steering stem of each: a point on it, and its direction. */
  const stems = bikes.map(() => ({ at: new T.Vector3(...STEM, 0), up: new T.Vector3(...FORK_UP, 0).normalize() }));
  const off = new T.Matrix4().makeScale(0, 0, 0);

  const mats = new Set<THREE.Material>();
  const factory: BikeMatFactory = {
    solid(_part, hex, opts) {
      const o = (opts ?? {}) as { map?: THREE.Texture; transparent?: boolean };
      const m = new T.MeshLambertMaterial({ color: hex, map: o.map ?? null, transparent: !!o.transparent });
      mats.add(m);
      return m;
    },
    accent(kind) {
      const m = new T.MeshLambertMaterial({ color: kind === "hi" ? 0xfff3d6 : 0x60a5fa });
      mats.add(m);
      return m;
    },
  };

  /* Remembered, so a bike built after dark comes out as dark as the rest. */
  const own = new Map<THREE.MeshLambertMaterial, THREE.Color>();
  let shade = 1;
  /* Stops for breath at every `yield`, so a friend joining never holds the picture still. */
  function* fold(built: ReturnType<typeof buildBikeModel>, design: number): Generator<void> {
    const done: Draw[] = [];
    built.root.updateMatrixWorld(true);
    const inv = { body: new T.Matrix4(), steer: new T.Matrix4(), front: new T.Matrix4(), rear: new T.Matrix4() };
    for (const [role, wheel] of [["front", built.frontWheel], ["rear", built.rearWheel]] as const) {
      const hub = axles[design][role].setFromMatrixPosition(wheel.matrixWorld);
      inv[role].makeTranslation(-hub.x, -hub.y, -hub.z);
    }
    stems[design].at.set(...built.stem.at, 0).applyMatrix4(built.root.matrixWorld);
    stems[design].up.set(...built.stem.up, 0).normalize();
    const plain: Record<Role, { p: number[]; n: number[]; c: number[]; i: number[] }> = {
      body: { p: [], n: [], c: [], i: [] },
      steer: { p: [], n: [], c: [], i: [] },
      front: { p: [], n: [], c: [], i: [] },
      rear: { p: [], n: [], c: [], i: [] },
    };
    const v = new T.Vector3();
    const nm = new T.Matrix3();
    const link = new T.BoxGeometry(0.017, 0.011, 0.012);
    const roleOf = (o: THREE.Object3D): Role | null => {
      let role: Role = "body";
      for (let q: THREE.Object3D | null = o; q; q = q.parent) {
        if (!q.visible) return null;
        if (q === built.frontWheel) role = "front";
        if (q === built.rearWheel) role = "rear";
        if (q === built.frontSteer && role === "body") role = "steer";
      }
      return role;
    };
    /** Corners that share a cell become one, and triangles that close up are dropped. */
    const thin = function* (geo: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.Color, role: Role): Generator<void> {
      const out = plain[role];
      const pos = geo.getAttribute("position");
      const nor = geo.getAttribute("normal");
      nm.getNormalMatrix(m);
      const cells = new Map<string, { id: number; n: number; p: THREE.Vector3; q: THREE.Vector3 }>();
      const of: { id: number }[] = [];
      for (let i = 0; i < pos.count; i++) {
        if (i % BITE === BITE - 1) {
          yield;
          nm.getNormalMatrix(m);
        }
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        const p = v.clone();
        const q = v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize().clone();
        /* Faces that look different ways stay apart, so edges keep their shading. */
        const key = [p.x, p.y, p.z].map((k) => Math.round(k / grain)).join() + (Math.abs(q.z) > 0.7 ? (q.z > 0 ? "a" : "b") : "");
        const cell = cells.get(key) ?? { id: -1, n: 0, p: new T.Vector3(), q: new T.Vector3() };
        cell.p.add(p);
        cell.q.add(q);
        cell.n++;
        cells.set(key, cell);
        of.push(cell);
      }
      for (const c of cells.values()) {
        c.id = out.p.length / 3;
        c.p.divideScalar(c.n);
        c.q.normalize();
        out.p.push(c.p.x, c.p.y, c.p.z);
        out.n.push(c.q.x, c.q.y, c.q.z);
        out.c.push(color.r, color.g, color.b);
      }
      const idx = geo.getIndex();
      const total = idx ? idx.count : pos.count;
      const seen = new Set<string>();
      for (let i = 0; i < total; i += 3) {
        if (i % (BITE * 3) === 0) yield;
        const [a, b, c] = [0, 1, 2].map((k) => of[idx ? idx.getX(i + k) : i + k].id);
        if (a === b || b === c || a === c) continue;
        const key = [a, b, c].sort((x, y) => x - y).join();
        if (seen.has(key)) continue;
        seen.add(key);
        out.i.push(a, b, c);
      }
    };
    const add = (geo: THREE.BufferGeometry, m: THREE.Matrix4, color: THREE.Color, role: Role) => {
      const out = plain[role];
      const from = out.p.length / 3;
      const pos = geo.getAttribute("position");
      const nor = geo.getAttribute("normal");
      nm.getNormalMatrix(m);
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m);
        out.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
        out.n.push(v.x, v.y, v.z);
        out.c.push(color.r, color.g, color.b);
      }
      const idx = geo.getIndex();
      if (idx) for (let i = 0; i < idx.count; i++) out.i.push(from + idx.getX(i));
      else for (let i = 0; i < pos.count; i++) out.i.push(from + i);
    };
    /** The same corners joined up more simply: every one within `cell` meters of another shares its place. */
    const simpler = function* (d: { p: number[]; i: number[] }, g: THREE.BufferGeometry, cell: number): Generator<void, THREE.BufferGeometry> {
      const first = new Map<string, number>();
      const to = new Uint32Array(d.p.length / 3);
      for (let k = 0; k < to.length; k++) {
        if (k % BITE === 0) yield;
        const key = `${Math.round(d.p[k * 3] / cell)},${Math.round(d.p[k * 3 + 1] / cell)},${Math.round(d.p[k * 3 + 2] / cell)}`;
        const at = first.get(key);
        if (at === undefined) first.set(key, (to[k] = k));
        else to[k] = at;
      }
      const seen = new Set<string>();
      const index: number[] = [];
      for (let k = 0; k < d.i.length; k += 3) {
        if (k % (BITE * 3) === 0) yield;
        const [a, b, c] = [to[d.i[k]], to[d.i[k + 1]], to[d.i[k + 2]]];
        if (a === b || b === c || a === c) continue;
        const key = [a, b, c].sort((x, y) => x - y).join();
        if (seen.has(key)) continue;
        seen.add(key);
        index.push(a, b, c);
      }
      const far = new T.BufferGeometry();
      for (const name of ["position", "normal", "color"]) far.setAttribute(name, g.getAttribute(name));
      far.setIndex(index);
      owned.push(far);
      return far;
    };
    const eye = new T.Vector3();
    /** From `FAR_BIKE` meters on, the simple version is drawn. Picked for the next frame as this one is drawn. */
    const byDistance = (mesh: THREE.InstancedMesh, near: THREE.BufferGeometry, far: THREE.BufferGeometry) => {
      mesh.onBeforeRender = (_r, _s, camera) => {
        eye.setFromMatrixPosition(camera.matrixWorld);
        const at = mesh.instanceMatrix.array;
        let best = Infinity;
        for (let k = 0; k < mesh.count; k++) best = Math.min(best, (at[k * 16 + 12] - eye.x) ** 2 + (at[k * 16 + 13] - eye.y) ** 2 + (at[k * 16 + 14] - eye.z) ** 2);
        mesh.geometry = best > (mesh.geometry === far ? FAR_BIKE - 2 : FAR_BIKE) ** 2 ? far : near;
      };
    };
    const draw = (geo: THREE.BufferGeometry, mat: THREE.Material, role: Role): THREE.InstancedMesh => {
      if (mat instanceof T.MeshLambertMaterial && !own.has(mat)) {
        own.set(mat, mat.color.clone());
        mat.color.multiplyScalar(shade);
      }
      const mesh = new T.InstancedMesh(geo, mat, slots);
      mesh.frustumCulled = false;
      for (let i = 0; i < slots; i++) mesh.setMatrixAt(i, off);
      owned.push(mesh);
      root.add(mesh);
      done.push({ mesh, role });
      return mesh;
    };
    const parts: THREE.Mesh[] = [];
    built.root.traverse((o) => void ((o as THREE.Mesh).isMesh && !SKIP.test(o.name) && parts.push(o as THREE.Mesh)));
    for (const mesh of parts) {
      yield;
      const role = roleOf(mesh);
      const mat = mesh.material as THREE.MeshLambertMaterial;
      /* Clear parts are left off, except a fairing's screen, which is drawn smoked. */
      const screen = /screen$/.test(mesh.name);
      if (!role || Array.isArray(mesh.material) || (mat.transparent && !screen)) continue;
      if (screen) mat.color.setHex(0x1b2531);
      const at = inv[role].clone().multiply(mesh.matrixWorld);
      const many = mesh as THREE.InstancedMesh;
      if (many.isInstancedMesh) {
        const one = new T.Matrix4();
        for (let i = 0; i < many.count; i++) {
          many.getMatrixAt(i, one);
          add(link, at.clone().multiply(one), mat.color, role);
        }
      } else if (mat.map) {
        const g = mesh.geometry.clone().applyMatrix4(at);
        owned.push(g);
        mat.side = T.DoubleSide;
        draw(g, mat, role);
      } else {
        const g = mesh.geometry;
        const dense = (g.index ?? g.getAttribute("position")).count > 900 && !/spokes/.test(mesh.name);
        if (dense) yield* thin(g, at, mat.color, role);
        else add(g, at, mat.color, role);
      }
    }
    link.dispose();
    const skin = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    owned.push(skin);
    for (const role of ["body", "steer", "front", "rear"] as const) {
      const d = plain[role];
      if (!d.p.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(d.p, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(d.n, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(d.c, 3));
      g.setIndex(d.i);
      owned.push(g);
      byDistance(draw(g, skin, role), g, yield* simpler(d, g, 0.034));
    }
    /* All of it at once, never half a bike. */
    draws[design].push(...done);
  }

  const ready = (async () => {
    await pace?.after;
    /* One at a time, so building the field never stalls a frame for long. */
    for (const [i, bike] of bikes.entries()) {
      if (gone) return;
      const built = buildBikeModel(T, factory, bike.choices, { quality: "low", paint: bike.paint });
      owned.push(built);
      await built.ready;
      if (gone) return;
      const work = fold(built, i);
      for (let from = performance.now(); !work.next().done; ) {
        const gentle = pace?.gentle();
        if (performance.now() - from < (gentle ? 3 : 40)) continue;
        await new Promise((r) => (gentle ? requestAnimationFrame(r) : setTimeout(r, 0)));
        if (gone) return;
        from = performance.now();
      }
      await new Promise((r) => setTimeout(r, 0));
    }
  })();

  const turn = new T.Matrix4();
  const m = new T.Matrix4();
  const steered = new T.Matrix4();
  const sprung = new T.Matrix4();
  const quat = new T.Quaternion();
  /* Copies placed since the last commit. Parked ones after them are not drawn at all. */
  const used = bikes.map(() => 0);
  return {
    ready,
    dim(k) {
      shade = k;
      for (const [m, c] of own) m.color.copy(c).multiplyScalar(k);
    },
    place(design, slot, at, spin = 0, set) {
      /* The frame moves on its springs while the wheels stay on the ground, and the front end turns on the stem. */
      sprung.identity();
      steered.identity();
      if (set) {
        const { at: stem, up } = stems[design];
        sprung.makeRotationZ(-set.dive).setPosition(0, -set.sag, 0);
        steered.makeRotationFromQuaternion(quat.setFromAxisAngle(up, set.bars));
        steered.setPosition(new T.Vector3().copy(stem).applyQuaternion(quat).negate().add(stem));
      }
      if (at) used[design] = Math.max(used[design], slot + 1);
      for (const { mesh, role } of draws[design]) {
        if (!at) mesh.setMatrixAt(slot, off);
        else if (role === "body") mesh.setMatrixAt(slot, m.multiplyMatrices(at, sprung));
        else if (role === "steer") mesh.setMatrixAt(slot, m.multiplyMatrices(at, sprung).multiply(steered));
        else {
          const hub = axles[design][role];
          m.makeTranslation(hub.x, hub.y, hub.z).multiply(turn.makeRotationZ((spin * 0.3175) / hub.y));
          if (role === "front") m.premultiply(steered);
          mesh.setMatrixAt(slot, m.premultiply(at));
        }
      }
    },
    commit() {
      draws.forEach((list, i) => {
        for (const { mesh } of list) {
          mesh.count = used[i];
          mesh.visible = used[i] > 0;
          mesh.instanceMatrix.needsUpdate = true;
        }
        used[i] = 0;
      });
    },
    dispose() {
      gone = true;
      parent.remove(root);
      for (const o of owned) o.dispose();
      for (const o of mats) o.dispose();
    },
  };
}
