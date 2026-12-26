/** The page `scripts/make-peeks.mjs` opens: builds the site's bike and takes one picture per option. */
import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { buildBikeModel } from "../../src/components/labs/emotoBuild";
import { looksSetups } from "../../src/data/cosmetics";
import { PEEKS, peekFile } from "../../src/data/peeks";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";

const [W, H] = [640, 480];
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
r.setSize(W, H);
const env = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
const mats = {
  solid: (_: string, hex: number, more: object) => new T.MeshStandardMaterial({ color: hex, ...more }),
  accent: () => new T.MeshStandardMaterial({ color: 0x60a5fa }),
};
type V = [number, number, number];
const WHOLE: [V, V] = [[0.02, 0.6, 0], [1.35, 1.15, 2.5]];
/** What the camera looks at, and from where. */
const SHOTS: Record<string, [V, V]> = {
  seatId: [[-0.3, 0.86, 0], [0.12, 1.5, 0.92]],
  lightId: [[0.46, 0.98, 0], [1.5, 1.22, 0.62]],
  lensId: [[0.46, 0.98, 0], [1.4, 1.2, 0.55]],
  plateId: [[0.46, 0.96, 0], [1.6, 1.12, 0.6]],
  plateDesignId: [[0.46, 0.96, 0], [1.55, 1.05, 0.42]],
  caseId: [[0.09, 0.69, 0], [0.42, 0.9, 0.95]],
  brakeId: [[0.6, 0.34, -0.05], [0.74, 0.44, -0.8]],
  rearShockId: [[-0.13, 0.6, 0], [0.15, 0.78, 0.95]],
  wheelFinishId: [[0.63, 0.32, 0], [1.05, 0.55, 1.25]],
  tread: [[0.63, 0.34, 0], [1.42, 0.72, 0.6]],
};
const EXTRA: Record<string, object> = { lensId: { lightId: "baja" } };
const FIELD: Record<string, string> = { color: "colorId", skin: "skinId", tread: "treadId" };

const shots = Object.entries(PEEKS).flatMap(([kind, list]) => list.map((o) => ({ kind, id: o.id, file: peekFile(kind, o.id) })));
async function shoot(i: number): Promise<string> {
  const { kind, id } = shots[i];
  const scene = new T.Scene();
  scene.background = new T.Color(0x74879f);
  scene.environment = env;
  const sun = new T.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 4, 3);
  const floor = new T.Mesh(new T.PlaneGeometry(9, 9).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x4a586c, roughness: 0.9 }));
  scene.add(sun, floor);
  const set = kind === "setup" ? looksSetups.find((s) => s.id === id)!.set : { [FIELD[kind] ?? kind]: id };
  const bike = buildBikeModel(T as never, mats as never, { ...BUILD_DEFAULTS, motorId: "bafang-bbshd", frameId: "dirt", ...EXTRA[kind], ...set } as never, { quality: "high" });
  scene.add(bike.root);
  await bike.ready;
  const [at, from] = SHOTS[kind] ?? WHOLE;
  const cam = new T.PerspectiveCamera(32, W / H, 0.02, 30);
  cam.position.set(...from);
  cam.lookAt(...at);
  r.render(scene, cam);
  const small = document.createElement("canvas");
  [small.width, small.height] = [320, 240];
  const ink = small.getContext("2d")!;
  ink.imageSmoothingQuality = "high";
  ink.drawImage(r.domElement, 0, 0, 320, 240);
  return small.toDataURL("image/webp", 0.8);
}
Object.assign(window, { shots, shoot });
