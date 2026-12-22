import type * as THREE from "three";
import { COINS, type Missions } from "./missions";

const SEEN = 170;

/** Draws the coins near the rider and the light column over the next stop. */
export function createPickups(T: typeof import("three"), parent: THREE.Object3D) {
  const root = new T.Group();
  parent.add(root);
  const disc = new T.CylinderGeometry(0.46, 0.46, 0.1, 18).rotateX(Math.PI / 2);
  const gold = new T.MeshStandardMaterial({ color: 0xffc93c, emissive: 0xffb300, emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.3 });
  const coins = new T.InstancedMesh(disc, gold, COINS.length);
  coins.frustumCulled = false;
  coins.name = "coins";
  const column = new T.CylinderGeometry(3.4, 3.4, 46, 24, 1, true).translate(0, 23, 0);
  const light = new T.MeshBasicMaterial({ color: 0x35f0ff, transparent: true, opacity: 0.26, side: T.DoubleSide, depthWrite: false, fog: false });
  const ringGeo = new T.TorusGeometry(5.4, 0.16, 8, 40).rotateX(Math.PI / 2).translate(0, 0.2, 0);
  const ringMat = new T.MeshBasicMaterial({ color: 0x35f0ff });
  const beacon = new T.Group();
  beacon.add(new T.Mesh(column, light), new T.Mesh(ringGeo, ringMat));
  root.add(coins, beacon);
  const m = new T.Matrix4();

  return {
    update(missions: Missions, x: number, z: number, time: number) {
      let n = 0;
      for (let i = 0; i < COINS.length; i++) {
        const c = COINS[i];
        if (Math.abs(c.x - x) > SEEN || Math.abs(c.z - z) > SEEN || !missions.coinUp(i)) continue;
        m.makeRotationY(time * 2.6 + i * 0.5).setPosition(c.x, c.y + 0.95, c.z);
        coins.setMatrixAt(n++, m);
      }
      coins.count = n;
      coins.instanceMatrix.needsUpdate = true;
      const to = missions.target();
      beacon.visible = to !== null;
      if (to) {
        beacon.position.set(to.x, to.y, to.z);
        const hex = missions.job()?.phase === "run" ? 0xffb020 : 0x35f0ff;
        light.color.setHex(hex);
        ringMat.color.setHex(hex);
        beacon.children[1].scale.setScalar(1 + Math.sin(time * 3) * 0.06);
      }
    },
    dispose() {
      parent.remove(root);
      coins.dispose();
      for (const d of [disc, gold, column, light, ringGeo, ringMat]) d.dispose();
    },
  };
}
