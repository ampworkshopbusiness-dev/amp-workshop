/** One thing from the inventory, turning on its own: the same model the garage bolts onto the bike. */
import type * as THREE from "three";
import { batteryPart, controllerPart, motorPart, partPrice } from "../../config/parts";
import { colorOfRank, tierOfPrice } from "../../config/junkyard";
import { itemValue } from "../../config/coins";
import { chassisItem, chassisList } from "../../data/chassis";
import { packSizes } from "../../data/packs";
import { rarityOfPart } from "../../data/rarity";
import { BUILD_DEFAULTS, allControllers, allMotors, type BuildChoices } from "../../lib/buildModel";
import { buildBikeModel, type BikeMatFactory } from "../labs/emotoBuild";
import type { Diorama } from "./scenes";

/** Which build has the item on it, and which of its pieces are the item. */
function planOf(id: string): { choices: BuildChoices; pieces: RegExp } {
  const motor = allMotors.find((m) => motorPart(m) === id);
  if (motor) return { choices: { ...BUILD_DEFAULTS, motorId: motor.id }, pieces: motor.kind === "mid" ? /^ub_(motor|sprocket_drive)/ : /^ub_(hub_motor|hub_r|sprocket_r|disc_r)/ };
  const ctrl = allControllers.find((c) => controllerPart(c) === id);
  if (ctrl) return { choices: { ...BUILD_DEFAULTS, controllerId: ctrl.id }, pieces: /^ub_controller/ };
  const pack = packSizes.find((p) => batteryPart(p.series) === id);
  if (pack) return { choices: { ...BUILD_DEFAULTS, series: pack.series, batteryId: null }, pieces: /^ub_battery/ };
  const frame = chassisList.find((f) => chassisItem(f.id) === id);
  return { choices: frame ? { ...BUILD_DEFAULTS, chassisId: frame.id } : { ...BUILD_DEFAULTS, skinId: id }, pieces: /^ub_(frame|swingarm|subframe|brackets)$/ };
}

export function createItem(T: typeof import("three"), id: string): Diorama {
  const { choices, pieces } = planOf(id);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  const glow = new T.Color(colorOfRank(partPrice(id) ? rarityOfPart(id) : tierOfPrice(itemValue(id))));
  const scene = new T.Scene();
  scene.background = new T.Color(0x0a101b).lerp(glow, 0.035);
  const camera = new T.PerspectiveCamera(30, 1.4, 0.02, 20);
  scene.add(new T.HemisphereLight(0xe6eefc, 0x3b4454, 3.4));
  const key = new T.DirectionalLight(0xffffff, 3.4);
  key.position.set(1.4, 2.2, 2.4);
  const rim = new T.DirectionalLight(glow, 5);
  rim.position.set(-2, 1, -2.2);
  scene.add(key, rim);
  const mats: BikeMatFactory = {
    solid: (_part, hex, o) => own(new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.25, ...(o as THREE.MeshStandardMaterialParameters) })),
    accent: (_kind, _part, o) => own(new T.MeshStandardMaterial({ color: 0x60a5fa, ...(o as THREE.MeshStandardMaterialParameters) })),
  };
  const bike = buildBikeModel(T, mats, choices, { quality: "low" });
  const table = new T.Group();
  table.add(bike.root);
  scene.add(table);
  const ball = new T.Sphere();
  return {
    scene,
    camera,
    film: true,
    ready: bike.ready.then(() => {
      const box = new T.Box3();
      bike.root.updateMatrixWorld(true);
      bike.root.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        if (pieces.test(o.name)) box.expandByObject(o);
        else o.layers.disableAll();
      });
      if (!bike.isReal() || box.isEmpty()) bike.root.visible = false;
      else box.getBoundingSphere(ball);
      bike.root.position.sub(ball.center);
    }),
    step(_dt, time, yaw) {
      table.rotation.y = 0.55 + time * 0.45 - yaw;
      const r = ball.radius * 3;
      camera.position.set(0, r * 0.3, r);
      camera.lookAt(0, 0, 0);
      return Math.min(1, time * 3);
    },
    dispose() {
      bike.dispose();
      for (const o of owned) o.dispose();
    },
  };
}
