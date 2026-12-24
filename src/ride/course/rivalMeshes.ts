import type * as THREE from "three";
import { npcBuilds } from "../../data/npcBuilds";
import { RACE_PAINT } from "../../data/racers";
import { createBikeFleet } from "../npcBikes";
import { type Rival, rivalPose } from "./rivals";
import type { Track } from "./track";

type Three = typeof import("three");
const WHEEL_R = 0.3175;

/** Draws the field: a different build for every racer, painted in its own color. */
export function createRivalMeshes(T: Three, scene: THREE.Scene, count: number, track?: Track) {
  const fleet = createBikeFleet(
    T,
    scene,
    Array.from({ length: count }, (_, i) => ({ choices: npcBuilds[i % npcBuilds.length], paint: RACE_PAINT[i % RACE_PAINT.length] })),
    1,
  );
  const at = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const spin = new Array<number>(count).fill(0);

  return {
    ready: fleet.ready,
    dim: fleet.dim,
    update(field: Rival[], dt: number) {
      field.forEach((r, i) => {
        const p = rivalPose(r, track);
        spin[i] -= (r.speed * dt) / WHEEL_R;
        /* Model faces +X. Yaw first, then nose up, then lean. A bike on its side rests on its bars. */
        q.setFromEuler(e.set(r.lean, Math.PI / 2 - p.yaw, r.tip.angle, "YZX"));
        fleet.place(i, 0, at.compose(v.set(p.x, p.y + 0.02 + Math.max(0, Math.abs(r.lean) - 0.7) * 0.25, p.z), q, one), spin[i]);
      });
      fleet.commit();
    },
    dispose: () => fleet.dispose(),
  };
}
