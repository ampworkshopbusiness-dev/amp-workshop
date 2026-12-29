import type * as THREE from "three";
import { npcBuilds, raceBuilds } from "../../data/npcBuilds";
import { RACE_PAINT } from "../../data/racers";
import { createBikeFleet } from "../npcBikes";
import { RIDERS, type Rival, rivalPose } from "./rivals";
import type { Track } from "./track";

type Three = typeof import("three");
const WHEEL_R = 0.3175;

/** Rear axle, where a wheelie turns. */
const REAR_X = -0.635;

/** Draws the field: every rider on their own build, in their own color. */
export function createRivalMeshes(T: Three, scene: THREE.Scene, track?: Track) {
  const fleet = createBikeFleet(
    T,
    scene,
    RIDERS.map((_, i) => ({ choices: (track && track.id !== "dirt" ? raceBuilds : npcBuilds)[i], paint: RACE_PAINT[i % RACE_PAINT.length] })),
    1,
  );
  const at = new T.Matrix4();
  const up = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const spin = RIDERS.map(() => 0);

  return {
    ready: fleet.ready,
    dim: fleet.dim,
    update(field: Rival[], dt: number, burning?: (r: Rival) => boolean) {
      for (let i = 0; i < RIDERS.length; i++) if (!field.some((r) => r.who === i)) fleet.place(i, 0, null);
      for (const r of field) {
        const p = rivalPose(r, track);
        spin[r.who] -= ((burning?.(r) ? 36 : r.speed) * dt) / WHEEL_R;
        /* Model faces +X. Yaw first, then nose up, then lean to the right. A bike on its side rests on its bars. */
        q.setFromEuler(e.set(r.lean, Math.PI / 2 - p.yaw - r.twist, r.tip.angle, "YZX"));
        at.compose(v.set(p.x, p.y + 0.02 + Math.max(0, Math.abs(r.lean) - 0.9) * 0.36, p.z), q, one);
        /* Up about the rear axle, or down over the front one for a stoppie. */
        const X = r.nose > 0 ? REAR_X : -REAR_X;
        if (Math.abs(r.nose) > 0.005) at.multiply(up.makeRotationZ(r.nose).setPosition(X * (1 - Math.cos(r.nose)) + WHEEL_R * Math.sin(r.nose), WHEEL_R * (1 - Math.cos(r.nose)) - X * Math.sin(r.nose), 0));
        fleet.place(r.who, 0, at, spin[r.who], { bars: -r.bars, dive: r.dive, sag: r.sag });
      }
      fleet.commit();
    },
    dispose: () => fleet.dispose(),
  };
}
