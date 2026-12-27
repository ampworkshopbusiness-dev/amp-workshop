/** The small live rooms: the garage and the lab on their cards, a part on the builder's stage, a part in the inventory. */
import type * as THREE from "three";
import type { BuildChoices } from "../../lib/buildModel";
import { buildBikeModel, type BikeMatFactory } from "../labs/emotoBuild";
import { createGarageRoom } from "../labs/garageRoom";
import { createBuilder } from "./builder";
import { createFault } from "./fault";
import { createItem } from "./item";
import { createLabRoom } from "./labRoom";

type Three = typeof import("three");
export type DioramaKind = "garage" | "lab" | "builder" | "item" | "fault";

export interface Diorama {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  /** Filmic color for rooms lit by lamps; the ride worlds are drawn as the ride draws them. */
  film: boolean;
  /** Settles once everything worth seeing is in. The card stays blank until then. */
  ready?: Promise<unknown>;
  /** `yaw` is how far the visitor has dragged the view round. Returns a fade, 0 to 1. */
  step(dt: number, time: number, yaw: number): number;
  dispose(): void;
}

const ACCENT = 0x60a5fa;

function base(T: Three, fov: number, far: number) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(fov, 1.6, 0.05, far);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  return { scene, camera, own, free: () => owned.forEach((o) => o.dispose()) };
}

/** Wider views on tall phone cards, so the subject is never cut off at the sides. */
export const fitFov = (fov: number, aspect: number) => (aspect >= 1.35 ? fov : Math.min(82, fov * (1.35 / aspect) ** 0.8));

function garage(T: Three, choices: BuildChoices): Diorama {
  const { scene, camera, own, free } = base(T, 40, 40);
  const room = createGarageRoom(T, scene, new T.Color(ACCENT));
  const mats: BikeMatFactory = {
    solid: (_part, hex, o) => own(new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.25, ...(o as THREE.MeshStandardMaterialParameters) })),
    accent: (_kind, _part, o) => own(new T.MeshStandardMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 0.5, ...(o as THREE.MeshStandardMaterialParameters) })),
  };
  const bike = buildBikeModel(T, mats, choices, { quality: "low" });
  scene.add(bike.root);
  scene.add(new T.HemisphereLight(0xcfe0ff, 0x1a1f28, 1.7));
  const key = new T.DirectionalLight(0xffffff, 2.6);
  key.position.set(2, 4, 3);
  scene.add(key);
  return {
    scene,
    camera,
    film: true,
    ready: bike.ready.then(() => {
      bike.root.visible = bike.isReal();
    }),
    step(dt, time, yaw) {
      const a = 0.72 + time * 0.11 - yaw;
      camera.position.set(Math.cos(a) * 3.15, 1.25 + Math.sin(time * 0.21) * 0.16, Math.sin(a) * 3.15);
      camera.lookAt(0, 0.74, 0);
      room.look(camera.position);
      room.step(dt, null, false);
      return 1;
    },
    dispose() {
      room.dispose();
      bike.dispose();
      free();
    },
  };
}

export function buildDiorama(T: Three, kind: DioramaKind, choices: BuildChoices, item = ""): Diorama {
  if (kind === "builder") return createBuilder(T, item);
  if (kind === "item") return createItem(T, item);
  if (kind === "fault") return createFault(T, item);
  if (kind === "garage") return garage(T, choices);
  return createLabRoom(T);
}
