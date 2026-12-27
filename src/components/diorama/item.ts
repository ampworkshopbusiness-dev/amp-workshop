/** One thing from the inventory, turning on its own: the same model the garage bolts onto the bike. */
import type * as THREE from "three";
import { batteryPart, controllerPart, holds, motorPart, partPrice } from "../../config/parts";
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
  const motor = allMotors.find((m) => holds([id], motorPart(m)));
  /* Only the motor. The brake rotor and the sprocket are parts of their own. */
  if (motor) return { choices: { ...BUILD_DEFAULTS, motorId: motor.id }, pieces: motor.kind === "mid" ? /^ub_motor/ : /^ub_hub_motor/ };
  const ctrl = allControllers.find((c) => controllerPart(c) === id);
  if (ctrl) return { choices: { ...BUILD_DEFAULTS, controllerId: ctrl.id }, pieces: /^ub_controller/ };
  const pack = packSizes.find((p) => batteryPart(p.series) === id);
  if (pack) return { choices: { ...BUILD_DEFAULTS, series: pack.series, batteryId: null }, pieces: /^ub_battery/ };
  const frame = chassisList.find((f) => chassisItem(f.id) === id);
  return { choices: frame ? { ...BUILD_DEFAULTS, chassisId: frame.id } : { ...BUILD_DEFAULTS, skinId: id }, pieces: /^ub_(frame|swingarm|subframe|brackets)$/ };
}

/** Just the item, centered on nothing else: `ready` says whether there is a model to show. */
export function itemModel(T: typeof import("three"), id: string, quality: "high" | "low" = "low") {
  const { choices, pieces } = planOf(id);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  const LIFT = new T.Color(0x5a6270);
  const mats: BikeMatFactory = {
    solid: (_part, hex, o) => {
      const m = own(new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.25, ...(o as THREE.MeshStandardMaterialParameters) }));
      /* Black metal has nothing to reflect here and would show as a hole, so it is shown as dark gray paint. */
      if (Math.max(m.color.r, m.color.g, m.color.b) < 0.06) {
        m.color.lerp(LIFT, 0.5);
        m.metalness = Math.min(m.metalness, 0.3);
      }
      return m;
    },
    accent: (_kind, _part, o) => own(new T.MeshStandardMaterial({ color: 0x60a5fa, ...(o as THREE.MeshStandardMaterialParameters) })),
  };
  const bike = buildBikeModel(T, mats, choices, { quality });
  const root = new T.Group();
  root.add(bike.root);
  const ball = new T.Sphere();
  const out = {
    root,
    radius: 1,
    /** Its lowest point, from the middle. */
    low: -1,
    ready: bike.ready.then((): boolean => {
      const box = new T.Box3();
      bike.root.updateMatrixWorld(true);
      bike.root.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        if (pieces.test(o.name)) box.expandByObject(o);
        else o.layers.disableAll();
      });
      if (!bike.isReal() || box.isEmpty()) return (root.visible = false);
      box.getBoundingSphere(ball);
      bike.root.position.sub(ball.center);
      out.radius = ball.radius;
      out.low = box.min.y - ball.center.y;
      return true;
    }),
    dispose() {
      bike.dispose();
      for (const o of owned) o.dispose();
    },
  };
  return out;
}

export function createItem(T: typeof import("three"), id: string): Diorama {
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
  const item = itemModel(T, id);
  const table = new T.Group();
  table.add(item.root);
  scene.add(table);
  /* The lit ring it floats over, in the color of how rare it is. */
  const ring = new T.Group();
  const lit = own(new T.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.9 }));
  const dim = own(new T.MeshBasicMaterial({ color: glow, transparent: true, opacity: 0.1 }));
  ring.add(new T.Mesh(own(new T.TorusGeometry(0.92, 0.014, 6, 64)), lit), new T.Mesh(own(new T.TorusGeometry(0.72, 0.006, 6, 64)), lit), new T.Mesh(own(new T.CircleGeometry(0.92, 48)), dim));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);
  return {
    scene,
    camera,
    film: true,
    ready: item.ready.then((there) => {
      if (!there) return;
      ring.visible = true;
      ring.scale.setScalar(item.radius);
      ring.position.y = item.low - item.radius * 0.12;
    }),
    step(_dt, time, yaw) {
      table.rotation.y = 0.55 + time * 0.45 - yaw;
      table.position.y = item.radius * 0.035 * Math.sin(time * 1.6);
      const r = item.radius * 3;
      camera.position.set(0, r * 0.3, r);
      camera.lookAt(0, 0, 0);
      return Math.min(1, time * 3);
    },
    dispose() {
      item.dispose();
      for (const o of owned) o.dispose();
    },
  };
}
