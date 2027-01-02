import type * as THREE from "three";

type Three = typeof import("three");

/** How far the bike leans over onto its stand, radians. To the rider's left. */
export const STAND_LEAN = 0.15;

/**
 * A folding stand by the left foot peg. Lives in the bike's own space, where +X is forward and the
 * rider's right is +Z. `ground` is how high the road is there. `set` takes 0 for folded, 1 for down.
 */
export function createKickstand(T: Three, root: THREE.Object3D, ground: number) {
  const hinge = new T.Group();
  hinge.name = "ride-kickstand";
  hinge.position.set(-0.1, 0.3, -0.1);
  const mat = new T.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.7, roughness: 0.35 });
  /* The leaning bike brings the foot down onto the road, so it stops a little short of it standing straight. */
  const out = 0.17;
  const foot = new T.Vector3(0.05, ground + (out + 0.1) * Math.tan(STAND_LEAN) - hinge.position.y, -out);
  const long = foot.length();
  const leg = new T.Mesh(new T.CylinderGeometry(0.011, 0.009, long, 8).translate(0, -long / 2, 0), mat);
  leg.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), foot.clone().normalize());
  const pad = new T.Mesh(new T.CylinderGeometry(0.026, 0.03, 0.008, 12), mat);
  pad.position.copy(foot);
  pad.rotation.x = -STAND_LEAN;
  const knuckle = new T.Mesh(new T.CylinderGeometry(0.018, 0.018, 0.04, 10).rotateX(Math.PI / 2), mat);
  hinge.add(leg, pad, knuckle);
  for (const m of [leg, pad, knuckle]) m.castShadow = true;
  root.add(hinge);
  return {
    set(k: number) {
      hinge.rotation.z = -(1 - k) * 1.42;
    },
    dispose() {
      root.remove(hinge);
      for (const m of [leg, pad, knuckle]) m.geometry.dispose();
      mat.dispose();
    },
  };
}
