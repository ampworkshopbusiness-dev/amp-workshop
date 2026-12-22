import type * as THREE from "three";
import { COINS, SCRAP, type Missions } from "./missions";
import { JUNKYARD, terrainHeight } from "./layout";

const SEEN = 130;

/** Draws the coins near the rider and the light column over the next stop. */
export function createPickups(T: typeof import("three"), parent: THREE.Object3D) {
  const root = new T.Group();
  parent.add(root);
  const disc = new T.CylinderGeometry(0.46, 0.46, 0.1, 12).rotateX(Math.PI / 2);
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
  /* Lost parts: a gear and hub that hover in their own shaft of light. */
  const teeth = Array.from({ length: 48 }, (_, i) => {
    const a = (i / 48) * Math.PI * 2;
    const r = i % 4 < 2 ? 0.62 : 0.5;
    return new T.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  });
  const cog = new T.Shape(teeth);
  cog.holes.push(new T.Path().absarc(0, 0, 0.2, 0, Math.PI * 2, true));
  const gearGeo = new T.ExtrudeGeometry(cog, { depth: 0.18, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -0.09);
  const gearMat = new T.MeshStandardMaterial({ color: 0xc8ff5a, emissive: 0x7dff1f, emissiveIntensity: 0.5, metalness: 0.5, roughness: 0.3 });
  const gears = new T.InstancedMesh(gearGeo, gearMat, SCRAP.length);
  const shaftGeo = new T.CylinderGeometry(0.75, 0.95, 9, 16, 1, true).translate(0, 4.5, 0);
  const shaftMat = new T.MeshBasicMaterial({ color: 0x9dff2e, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
  const shafts = new T.InstancedMesh(shaftGeo, shaftMat, SCRAP.length);
  gears.frustumCulled = shafts.frustumCulled = false;
  const yardMat = new T.MeshBasicMaterial({ color: 0xb8ff2e });
  const yard = new T.Mesh(ringGeo, yardMat);
  yard.position.set(JUNKYARD.drop.x, terrainHeight(JUNKYARD.drop.x, JUNKYARD.drop.z) + 0.05, JUNKYARD.drop.z);
  const yardLight = new T.Mesh(column, new T.MeshBasicMaterial({ color: 0xb8ff2e, transparent: true, opacity: 0.2, side: T.DoubleSide, depthWrite: false, fog: false }));
  yard.add(yardLight);
  root.add(gears, shafts, yard);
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
      let g = 0;
      for (let i = 0; i < SCRAP.length; i++) {
        const c = SCRAP[i];
        if (Math.hypot(c.x - x, c.z - z) > SEEN || !missions.scrapUp(i)) continue;
        gears.setMatrixAt(g, m.makeRotationY(time * 1.8 + i).setPosition(c.x, c.y + 1.15 + Math.sin(time * 2 + i) * 0.12, c.z));
        shafts.setMatrixAt(g++, m.makeTranslation(c.x, c.y, c.z));
      }
      gears.count = shafts.count = g;
      gears.instanceMatrix.needsUpdate = shafts.instanceMatrix.needsUpdate = true;
      yardLight.visible = missions.bag() > 0;
      yard.scale.setScalar(1.2 + Math.sin(time * 3) * 0.05);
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
      gears.dispose();
      shafts.dispose();
      yardLight.material.dispose();
      for (const d of [gearGeo, gearMat, shaftGeo, shaftMat, yardMat, disc, gold, column, light, ringGeo, ringMat]) d.dispose();
    },
  };
}
