import type * as THREE from "three";
import type { BuildChoices } from "../lib/buildModel";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";

type Three = typeof import("three");

/** One bike design in the fleet: a real build, with an optional paint color of its own. */
export interface FleetBike {
  choices: BuildChoices;
  paint?: number;
}

export interface BikeFleet {
  /** Put copy `slot` of bike `design` somewhere. `spin` is the wheel angle. Null parks it. */
  place(design: number, slot: number, at: THREE.Matrix4 | null, spin?: number): void;
  /** Push this frame's positions to the graphics card. */
  commit(): void;
  dispose(): void;
}

type Role = "body" | "front" | "rear";
/** Parts too small to see from the player's seat. */
const SKIP = /bolts|pads|cable|connectors|mount|display|bulb|shunt/;

/**
 * Riderless bikes for the computer. Each design is the build lab's own model with its own
 * parts, folded down to a body and two wheels, so a whole field costs a few draws per bike.
 */
export function createBikeFleet(T: Three, parent: THREE.Object3D, bikes: FleetBike[], slots: number): BikeFleet {
  const root = new T.Group();
  parent.add(root);
  const owned: { dispose(): void }[] = [];
  let gone = false;
  type Draw = { mesh: THREE.InstancedMesh; role: Role };
  const draws: Draw[][] = bikes.map(() => []);
  /* Each design rolls on its own wheel size. */
  const axles = bikes.map(() => ({ front: new T.Vector3(0.635, 0.3175, 0), rear: new T.Vector3(-0.635, 0.3175, 0) }));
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

  const fold = (built: ReturnType<typeof buildBikeModel>, design: number) => {
    built.root.updateMatrixWorld(true);
    const inv = { body: new T.Matrix4(), front: new T.Matrix4(), rear: new T.Matrix4() };
    for (const [role, wheel] of [["front", built.frontWheel], ["rear", built.rearWheel]] as const) {
      const hub = axles[design][role].setFromMatrixPosition(wheel.matrixWorld);
      inv[role].makeTranslation(-hub.x, -hub.y, -hub.z);
    }
    const plain: Record<Role, { p: number[]; n: number[]; c: number[]; i: number[] }> = {
      body: { p: [], n: [], c: [], i: [] },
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
      }
      return role;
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
    const draw = (geo: THREE.BufferGeometry, mat: THREE.Material, role: Role) => {
      const mesh = new T.InstancedMesh(geo, mat, slots);
      mesh.frustumCulled = false;
      for (let i = 0; i < slots; i++) mesh.setMatrixAt(i, off);
      owned.push(mesh);
      root.add(mesh);
      draws[design].push({ mesh, role });
    };
    built.root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh || SKIP.test(mesh.name)) return;
      const role = roleOf(mesh);
      const mat = mesh.material as THREE.MeshLambertMaterial;
      if (!role || Array.isArray(mesh.material) || mat.transparent) return;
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
      } else add(mesh.geometry, at, mat.color, role);
    });
    link.dispose();
    const skin = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
    owned.push(skin);
    for (const role of ["body", "front", "rear"] as const) {
      const d = plain[role];
      if (!d.p.length) continue;
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(d.p, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(d.n, 3));
      g.setAttribute("color", new T.Float32BufferAttribute(d.c, 3));
      g.setIndex(d.i);
      owned.push(g);
      draw(g, skin, role);
    }
  };

  void (async () => {
    /* One at a time, so building the field never stalls a frame for long. */
    for (const [i, bike] of bikes.entries()) {
      if (gone) return;
      const built = buildBikeModel(T, factory, bike.choices, { quality: "low", paint: bike.paint });
      owned.push(built);
      await built.ready;
      if (gone) return;
      fold(built, i);
      await new Promise((r) => setTimeout(r, 0));
    }
  })();

  const turn = new T.Matrix4();
  const m = new T.Matrix4();
  /* Copies placed since the last commit. Parked ones after them are not drawn at all. */
  const used = bikes.map(() => 0);
  return {
    place(design, slot, at, spin = 0) {
      if (at) used[design] = Math.max(used[design], slot + 1);
      for (const { mesh, role } of draws[design]) {
        if (!at) mesh.setMatrixAt(slot, off);
        else if (role === "body") mesh.setMatrixAt(slot, at);
        else {
          const hub = axles[design][role];
          m.makeTranslation(hub.x, hub.y, hub.z).multiply(turn.makeRotationZ((spin * 0.3175) / hub.y));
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
