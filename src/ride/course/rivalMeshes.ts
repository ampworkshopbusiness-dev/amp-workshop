import type * as THREE from "three";
import { loadGlbParts } from "../../components/labs/glbParts";
import { racers } from "../../data/racers";
import { type Rival, rivalPose } from "./rivals";

type Three = typeof import("three");

const AXLE_X = 0.635;
const WHEEL_Y = 0.3175;
type Tint = "body" | "helmet" | number;
const LOOK: Record<string, Tint> = {
  bike_paint: "body",
  bike_black: 0x1b1f25,
  bike_metal: 0x8d959f,
  bike_gold: 0xd6a951,
  front_tire: 0x17181b,
  rear_tire: 0x17181b,
  front_metal: 0x9aa2ac,
  rear_metal: 0x9aa2ac,
  rider_pants: 0x272c34,
  rider_boots: 0x0f1115,
  rider_jersey: "body",
  rider_helmet: "helmet",
  rider_goggles: 0x16263c,
};

/** Draws the field: one instanced mesh per part, so five racers cost thirteen draws. */
export function createRivalMeshes(T: Three, scene: THREE.Scene, count: number) {
  const root = new T.Group();
  scene.add(root);
  const meshes: { mesh: THREE.InstancedMesh; wheel: "front" | "rear" | null }[] = [];
  const owned: { dispose(): void }[] = [];
  let gone = false;
  void loadGlbParts("/models/rival-rider.glb").then((parts) => {
    if (gone || !parts) return;
    const tint = new T.Color();
    for (const [name, look] of Object.entries(LOOK)) {
      const geo = parts[name];
      if (!geo) continue;
      const mat = new T.MeshLambertMaterial({ color: typeof look === "number" ? look : 0xffffff, side: T.DoubleSide });
      const mesh = new T.InstancedMesh(geo, mat, count);
      mesh.frustumCulled = false;
      if (typeof look !== "number") for (let i = 0; i < count; i++) mesh.setColorAt(i, tint.setHex(look === "body" ? racers[i].color : racers[i].helmet));
      owned.push(mat, mesh);
      root.add(mesh);
      meshes.push({ mesh, wheel: name.startsWith("front") ? "front" : name.startsWith("rear") ? "rear" : null });
    }
  });

  const body = new T.Matrix4();
  const part = new T.Matrix4();
  const spinM = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const spin = new Array<number>(count).fill(0);

  return {
    update(field: Rival[], dt: number) {
      field.forEach((r, i) => {
        const p = rivalPose(r);
        spin[i] -= (r.speed * dt) / WHEEL_Y;
        /* Model faces +X. Yaw first, then nose up, then lean. */
        q.setFromEuler(e.set(-r.lean * -1, Math.PI / 2 - p.yaw, r.tip.angle, "YZX"));
        body.compose(v.set(p.x, p.y + 0.02, p.z), q, one);
        for (const { mesh, wheel } of meshes) {
          if (wheel) {
            const x = wheel === "front" ? AXLE_X : -AXLE_X;
            part.makeTranslation(x, WHEEL_Y, 0).multiply(spinM.makeRotationZ(spin[i])).multiply(spinM.clone().makeTranslation(-x, -WHEEL_Y, 0));
            mesh.setMatrixAt(i, part.premultiply(body));
          } else mesh.setMatrixAt(i, body);
        }
      });
      for (const { mesh } of meshes) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      gone = true;
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
