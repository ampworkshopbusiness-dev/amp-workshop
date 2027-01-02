import type * as THREE from "three";
import type { Pose } from "../config/rooms";
import type { BuildChoices } from "../lib/buildModel";
import { createBikeFleet, type BikeFleet } from "./npcBikes";

type Three = typeof import("three");
const WHEEL_R = 0.3175;
const REAR_X = -0.635;

export interface Shown {
  key: string;
  name: string;
  choices: BuildChoices;
  paint?: number;
  pose: Pose;
  color: string;
  /** Too far off to draw. The bike is kept: building it again when it comes back stops the ride for a moment. */
  far?: boolean;
}

/** Friends, challengers and the mountain riders: any number of bikes that come and go, each with a name over it. */
export function createRiders(T: Three, scene: THREE.Scene) {
  const root = new T.Group();
  root.userData.cost = "riders";
  scene.add(root);
  interface One {
    fleet: BikeFleet;
    tag: THREE.Sprite;
    spin: number;
    was: number;
    name: string;
    from: BuildChoices;
  }
  const all = new Map<string, One>();
  let shade = 1;
  const at = new T.Matrix4();
  const up = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const p = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);

  const label = (name: string, color: string) => {
    const cv = document.createElement("canvas");
    [cv.width, cv.height] = [512, 96];
    const g = cv.getContext("2d")!;
    g.font = "700 50px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 10;
    g.strokeStyle = "rgba(4,6,12,.85)";
    g.strokeText(name, 256, 48, 490);
    g.fillStyle = color;
    g.fillText(name, 256, 48, 490);
    const map = new T.CanvasTexture(cv);
    map.colorSpace = T.SRGBColorSpace;
    const tag = new T.Sprite(new T.SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
    root.add(tag);
    return tag;
  };
  /* A friend can turn up on any map at any time. Drawn once behind the loading screen, hidden after, so
     the graphics card already knows what their bike and name are made of. */
  const dummy = new T.BufferGeometry().setFromPoints([new T.Vector3(), new T.Vector3(), new T.Vector3()]);
  dummy.computeVertexNormals();
  dummy.setAttribute("color", new T.Float32BufferAttribute(new Float32Array(9), 3));
  dummy.setAttribute("uv", new T.Float32BufferAttribute(new Float32Array(6), 2));
  const known: THREE.Object3D[] = [label(" ", "#fff")];
  const map = (known[0] as THREE.Sprite).material.map;
  for (const mat of [new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), new T.MeshLambertMaterial({ map, side: T.DoubleSide })]) known.push(new T.InstancedMesh(dummy, mat, 1));
  for (const o of known) {
    o.visible = false;
    root.add(o);
  }
  let riding = false;
  let line: Promise<unknown> = Promise.resolve();
  const drop = (key: string, o: One) => {
    o.fleet.dispose();
    root.remove(o.tag);
    o.tag.material.map?.dispose();
    o.tag.material.dispose();
    all.delete(key);
  };

  return {
    root,
    show(list: Shown[], dt: number, eye: THREE.Vector3): void {
      for (const [key, o] of all) {
        const s = list.find((v) => v.key === key);
        if (s && s.name === o.name && s.choices === o.from) continue;
        drop(key, o);
      }
      for (const s of list) {
        let o = all.get(s.key);
        if (!o) {
          const fleet = createBikeFleet(T, root, [{ choices: s.choices, paint: s.paint }], 1, undefined, { gentle: () => riding, after: line });
          line = fleet.ready;
          fleet.dim(shade);
          all.set(s.key, (o = { fleet, tag: label(s.name, s.color), spin: 0, was: 0, name: s.name, from: s.choices }));
        }
        if (s.far) {
          o.tag.visible = false;
          o.fleet.commit();
          continue;
        }
        const [x, y, z, yaw, lean, nose, speed, bars] = s.pose;
        o.spin -= (speed * dt) / WHEEL_R;
        const slow = dt > 0 ? (o.was - speed) / dt : 0;
        o.was = speed;
        q.setFromEuler(e.set(lean, Math.PI / 2 - yaw, 0, "YZX"));
        at.compose(p.set(x, y + 0.02 + Math.max(0, Math.abs(lean) - 0.9) * 0.36, z), q, one);
        if (Math.abs(nose) > 0.005) {
          /* Up about the rear wheel in a wheelie, about the front one in a stoppie. */
          const X = nose > 0 ? REAR_X : -REAR_X;
          at.multiply(up.makeRotationZ(nose).setPosition(X * (1 - Math.cos(nose)) + WHEEL_R * Math.sin(nose), WHEEL_R * (1 - Math.cos(nose)) - X * Math.sin(nose), 0));
        }
        o.fleet.place(0, 0, at, o.spin, { bars, dive: Math.max(-0.03, Math.min(0.05, slow * 0.006)), sag: 0 });
        o.fleet.commit();
        const far = eye.distanceTo(p);
        const k = Math.min(3.2, Math.max(0.9, far * 0.045));
        o.tag.position.set(x, y + 1.75 + k * 0.2, z);
        o.tag.scale.set(k * 2.1, k * 0.39, 1);
        o.tag.visible = far < 260 && far > 2.5;
      }
    },
    /** Settles once every bike shown so far is built. */
    ready: (): Promise<unknown> => Promise.all([...all.values()].map((o) => o.fleet.ready)),
    /** The ride has begun: bikes from here on are built a little each frame. */
    calm(): void {
      riding = true;
    },
    dim(k: number): void {
      shade = k;
      for (const o of all.values()) o.fleet.dim(k);
    },
    dispose(): void {
      for (const [key, o] of [...all]) drop(key, o);
      dummy.dispose();
      for (const o of known) ((o as THREE.Mesh).material as THREE.Material).dispose();
      map?.dispose();
      scene.remove(root);
    },
  };
}
export type Riders = ReturnType<typeof createRiders>;

/** The next corner of the street race: a column of light with an arrow showing the way out of it. */
export function createBeacon(T: Three, scene: THREE.Scene) {
  const root = new T.Group();
  root.visible = false;
  const glow = new T.MeshBasicMaterial({ color: 0x23e6ff, transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending, fog: false });
  const solid = new T.MeshBasicMaterial({ color: 0x7ff4ff, fog: false });
  const column = new T.Mesh(new T.CylinderGeometry(6, 6, 34, 28, 1, true).translate(0, 17, 0), glow);
  const ring = new T.Mesh(new T.TorusGeometry(6, 0.12, 6, 40).rotateX(Math.PI / 2).translate(0, 0.25, 0), solid);
  const shape = new T.Shape([[0, 2], [1.7, 0], [0.7, 0], [0.7, -2], [-0.7, -2], [-0.7, 0], [-1.7, 0]].map(([x, y]) => new T.Vector2(x, y)));
  /* Lying down it points along -z, the way a heading of zero does. */
  const arrow = new T.Mesh(new T.ExtrudeGeometry(shape, { depth: 0.25, bevelEnabled: false }).rotateX(-Math.PI / 2 + 0.5), solid);
  arrow.position.y = 5.4;
  root.add(column, ring, arrow);
  scene.add(root);
  return {
    set(spot: [number, number] | null, after?: [number, number], ground = 0): void {
      root.visible = !!spot;
      if (!spot) return;
      root.position.set(spot[0], ground, spot[1]);
      arrow.visible = !!after;
      if (after) arrow.rotation.y = -Math.atan2(after[0] - spot[0], -(after[1] - spot[1]));
    },
  };
}
