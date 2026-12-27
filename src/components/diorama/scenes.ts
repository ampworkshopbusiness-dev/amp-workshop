/**
 * The six small worlds shown on the front page and the Simulation page: the garage, the lab,
 * the city, the mountain road, the drag strip and the dirt race. The road, the strip and the race are the ride's own worlds
 * with the ride's own racers in them, so a preview can never show something the game lacks.
 */
import type * as THREE from "three";
import { npcBuilds } from "../../data/npcBuilds";
import { RACE_PAINT } from "../../data/racers";
import { BUILD_DEFAULTS, type BuildChoices } from "../../lib/buildModel";
import { createCourseWorld } from "../../ride/course/world";
import { DIRT } from "../../ride/course/layout";
import type { Track } from "../../ride/course/track";
import { CIRCUITS, isCircuitId } from "../../ride/circuit/layout";
import { createCircuitWorld } from "../../ride/circuit/world";
import { createRivals, stepRivals } from "../../ride/course/rivals";
import { createRivalMeshes } from "../../ride/course/rivalMeshes";
import { createNeonSigns } from "../../ride/city/downtown";
import { createDragWorld } from "../../ride/drag/world";
import { LANE_X } from "../../ride/drag/layout";
import { spanOf } from "../../ride/mountain/layout";
import { createMountainWorld, loadMountain, type MountainWorld } from "../../ride/mountain/world";
import { createBikeFleet } from "../../ride/npcBikes";
import { rideSpec } from "../../ride/rideModel";
import { buildBikeModel, type BikeMatFactory } from "../labs/emotoBuild";
import { createGarageRoom } from "../labs/garageRoom";
import { createBuilder } from "./builder";
import { createItem } from "./item";
import { createLabRoom } from "./labRoom";

type Three = typeof import("three");
export type DioramaKind = "garage" | "lab" | "city" | "drag" | "course" | "mountain" | "circuit" | "serpent" | "needle" | "builder" | "item";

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

const night = (T: Three, scene: THREE.Scene, power = 1) => {
  scene.add(new T.HemisphereLight(0xd4e2f2, 0x262b31, 1.75 * power));
  const sun = new T.DirectionalLight(0xffffff, 1.85 * power);
  sun.position.set(24, 40, 18);
  scene.add(sun);
};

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

function city(T: Three, choices: BuildChoices): Diorama {
  const { scene, camera, own, free } = base(T, 58, 320);
  scene.background = new T.Color(0x070716);
  scene.fog = new T.Fog(0x130a26, 24, 190);
  scene.add(new T.HemisphereLight(0x8fa6ff, 0x3a1140, 1.5));
  const NEON = [0xff2e93, 0x19e3ff, 0x8a5bff, 0xffb02e, 0x2effa4];
  const SPAN = 240;
  const seeded = (n: number) => ((Math.sin(n * 127.1) * 43758.5453) % 1 + 1) % 1;

  /* The road, its bike lanes and the walks. */
  const road = new T.Mesh(own(new T.PlaneGeometry(16, SPAN * 2)), own(new T.MeshStandardMaterial({ color: 0x12141d, roughness: 0.35, metalness: 0.35 })));
  road.rotation.x = -Math.PI / 2;
  scene.add(road);
  const flat = (w: number, l: number, color: number, x: number, y: number, lit = false) => {
    const m = new T.Mesh(own(new T.BoxGeometry(w, 0.1, l)), own(lit ? new T.MeshBasicMaterial({ color }) : new T.MeshLambertMaterial({ color })));
    m.position.set(x, y, 0);
    scene.add(m);
  };
  for (const s of [-1, 1]) {
    flat(2, SPAN * 2, 0x0f7a4b, s * 6.9, -0.035);
    flat(5, SPAN * 2, 0x2a2c3a, s * 10.5, 0.06);
    flat(0.1, SPAN * 2, s > 0 ? 0x19e3ff : 0xff2e93, s * 8.02, 0.1, true);
  }
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const sc = new T.Vector3();
  const tint = new T.Color();
  /** Everything that repeats down the street sits in one group that slides toward the camera. */
  const street = new T.Group();
  scene.add(street);
  const many = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, parent: THREE.Object3D = street) => {
    const mesh = own(new T.InstancedMesh(own(geo), own(mat), n));
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  };
  const dash = many(new T.PlaneGeometry(0.16, 3).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xd9dff0 }), 40);
  for (let i = 0; i < 40; i++) dash.setMatrixAt(i, m4.makeTranslation(0, 0.02, -i * 9 + 60));

  const win = document.createElement("canvas");
  win.width = 128;
  win.height = 256;
  const g = win.getContext("2d");
  if (g) {
    g.fillStyle = "#07060f";
    g.fillRect(0, 0, 128, 256);
    for (let i = 0; i < 128; i++) {
      const lit = seeded(i + 3);
      g.fillStyle = lit < 0.5 ? "#110f20" : ["#ffd9a0", "#9fd8ff", "#ff8fd0", "#c4a8ff"][Math.floor(seeded(i * 7 + 1) * 4)];
      g.globalAlpha = lit < 0.5 ? 1 : 0.55 + seeded(i * 3) * 0.45;
      g.fillRect((i % 8) * 16 + 3, Math.floor(i / 8) * 16 + 3, 10, 9);
    }
  }
  const map = own(new T.CanvasTexture(win));
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = map.wrapT = T.RepeatWrapping;
  const LOTS = 24;
  const PITCH = 15;
  const signs = createNeonSigns(T);
  own(signs.texture);
  const signMat = own(new T.MeshBasicMaterial({ map: signs.texture }));
  const edges = many(new T.BoxGeometry(1, 1, 1), new T.MeshBasicMaterial(), LOTS * 4);
  for (const s of [-1, 1]) {
    for (let i = 0; i < LOTS; i++) {
      const n = i * 2 + (s > 0 ? 1 : 0);
      const h = 18 + seeded(n + 11) * 52;
      const w = 11 + seeded(n + 5) * 3;
      const geo = own(new T.BoxGeometry(12, h, w));
      const uv = geo.attributes.uv;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, uv.getY(k) * (h / 24));
      const glow = own(new T.MeshStandardMaterial({ color: 0x1c1b2c, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.8, roughness: 0.6 }));
      const z = 45 - i * PITCH;
      const tower = new T.Mesh(geo, glow);
      tower.position.set(s * 19.2, h / 2, z);
      street.add(tower);
      const hue = NEON[n % NEON.length];
      for (const [k, y] of [h * 0.98, 4.4].entries()) {
        edges.setMatrixAt(n * 2 + k, m4.compose(v.set(s * 13.15, y, z), q.identity(), sc.set(0.14, 0.16, w)));
        edges.setColorAt(n * 2 + k, tint.setHex(k ? NEON[(n + 2) % NEON.length] : hue));
      }
      const blade = new T.Mesh(own(signs.card(n % 3 ? "blade" : "board", n)), signMat);
      if (n % 3) {
        blade.scale.set(1.9, 7.4, 0.3);
        blade.position.set(s * 11.9, 9.5, z + w / 2 - 1.5);
      } else {
        blade.scale.set(9, 2.3, 0.3);
        blade.rotation.y = (-s * Math.PI) / 2;
        blade.position.set(s * 12.9, 6.6, z);
      }
      street.add(blade);
    }
  }
  /* Street lamps with a pool of light under each. */
  const lampAt = Array.from({ length: LOTS }, (_, i) => [i % 2 ? 8.6 : -8.6, 40 - i * PITCH] as const);
  const post = many(new T.CylinderGeometry(0.06, 0.09, 6, 6), new T.MeshLambertMaterial({ color: 0x39405a }), LOTS);
  const bulb = many(new T.BoxGeometry(1.6, 0.1, 0.3), new T.MeshBasicMaterial({ color: 0xfff0d2 }), LOTS);
  lampAt.forEach(([x, z], i) => {
    post.setMatrixAt(i, m4.makeTranslation(x, 3, z));
    bulb.setMatrixAt(i, m4.makeTranslation(x - Math.sign(x) * 0.7, 6, z));
  });

  /* Traffic: two lanes away, two toward. */
  const CARS = 12;
  const shape = new T.Shape();
  for (const [i, [x, y]] of [[-2.2, 0.3], [-2.2, 0.85], [-1.7, 0.98], [-1.1, 1.42], [0.45, 1.42], [1.15, 0.95], [2.1, 0.78], [2.2, 0.3]].entries()) i ? shape.lineTo(x, y) : shape.moveTo(x, y);
  const shell = many(new T.ExtrudeGeometry(shape, { depth: 1.7, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2 }).translate(0, 0, -0.85).rotateY(Math.PI / 2), new T.MeshStandardMaterial({ roughness: 0.3, metalness: 0.5 }), CARS, scene);
  const glass = many(new T.BoxGeometry(1.74, 0.34, 1.9).translate(0, 1.18, 0.2), new T.MeshStandardMaterial({ color: 0x06080f, roughness: 0.1 }), CARS, scene);
  const head = many(new T.BoxGeometry(1.5, 0.12, 0.08).translate(0, 0.66, -2.27), new T.MeshBasicMaterial({ color: 0xfaf6e4 }), CARS, scene);
  const tail = many(new T.BoxGeometry(1.6, 0.1, 0.08).translate(0, 0.76, 2.27), new T.MeshBasicMaterial({ color: 0xff1f3d }), CARS, scene);
  const cars = Array.from({ length: CARS }, (_, i) => ({ away: i % 2 === 0, x: (i % 2 ? -1 : 1) * (i % 4 < 2 ? 1.8 : 5), z: 30 - i * 19, v: 7 + seeded(i + 40) * 5 }));
  cars.forEach((_, i) => shell.setColorAt(i, tint.setHex([0xe9edf5, 0x20242e, 0xb51f35, 0x1c4fbd, 0xf0b62a, 0x6a6f7d][i % 6])));

  const fleet = createBikeFleet(T, scene, [{ choices }], 1);
  const beam = new T.SpotLight(0xfff0cf, 90, 40, 0.42, 0.7, 1.4);
  scene.add(beam, beam.target);
  const X = 3.4;
  let gone = 0;
  let spin = 0;
  return {
    scene,
    camera,
    film: true,
    step(dt, time, yaw) {
      const speed = 13;
      gone = (gone + speed * dt) % PITCH;
      street.position.z = 0;
      /* One lot forward, then back: every lot is the same width, and the fog hides the seam. */
      street.position.z = gone;
      cars.forEach((c, i) => {
        c.z += (c.away ? speed - c.v * 1.6 : speed + c.v) * dt;
        if (c.z > 30) c.z -= 230;
        if (c.z < -200) c.z += 230;
        m4.compose(v.set(c.x, 0.02, c.z), q.setFromEuler(e.set(0, c.away ? 0 : Math.PI, 0)), sc.set(1, 1, 1));
        for (const m of [shell, glass, head, tail]) m.setMatrixAt(i, m4);
      });
      for (const m of [shell, glass, head, tail]) m.instanceMatrix.needsUpdate = true;
      spin -= (speed * dt) / 0.3175;
      const sway = Math.sin(time * 0.7);
      fleet.place(0, 0, m4.compose(v.set(X + sway * 0.4, 0.03, 0), q.setFromEuler(e.set(Math.cos(time * 0.7) * 0.1, Math.PI / 2, 0, "YZX")), sc.set(1, 1, 1)), spin);
      fleet.commit();
      beam.position.set(X + sway * 0.4, 1.1, -0.8);
      beam.target.position.set(X + sway * 0.4, 0, -14);
      const a = 0.34 + Math.sin(time * 0.17) * 0.42 + yaw;
      camera.position.set(X + Math.sin(a) * 4.2, 1.75 + Math.sin(time * 0.23) * 0.4, Math.cos(a) * 4.2);
      camera.lookAt(X, 1.35, -4);
      return 1;
    },
    dispose() {
      fleet.dispose();
      free();
    },
  };
}

function drag(T: Three, choices: BuildChoices): Diorama {
  const { scene, camera, free } = base(T, 46, 1400);
  night(T, scene);
  const world = createDragWorld(T, scene);
  const fleet = createBikeFleet(T, scene, [{ choices }, { choices: npcBuilds[2], paint: RACE_PAINT[3] }], 1);
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const LONG = 12;
  let t = 0;
  let win = 1;
  /* Off the line hard, then settling toward top speed. */
  const run = (at: number, top: number, wait: number) => {
    const k = Math.max(0, at - wait);
    return top * (k + 2.6 * (Math.exp(-k / 2.6) - 1));
  };
  return {
    scene,
    camera,
    film: false,
    step(dt, _time, yaw) {
      t += dt;
      if (t > LONG) {
        t = 0;
        win = -win;
      }
      const s = [run(t, 62 + win * 1.6, 1.4), run(t, 62 - win * 1.6, 1.32)];
      s.forEach((d, i) => {
        const up = t > 1.4 ? 0.34 * Math.exp(-Math.max(0, t - 1.4 - i * 0.2) * 0.8) * Math.min(1, (t - 1.3) * 5) : 0;
        /* The nose lifts about the rear axle, not the middle of the bike. */
        const x = i ? -LANE_X : LANE_X;
        q.setFromEuler(e.set(0, Math.PI / 2, up, "YZX"));
        v.set(x, 0.02 + Math.sin(up) * 0.635, -d);
        fleet.place(i, 0, m4.compose(v, q, one), -d / 0.3175);
      });
      fleet.commit();
      const mid = -(s[0] + s[1]) / 2;
      world.update(0, mid, t);
      const a = 0.5 + t * 0.075 + yaw;
      const r = 5.6 + Math.sin(t * 0.4) * 0.6;
      camera.position.set(Math.sin(a) * r, 1.25 + t * 0.05, mid + Math.cos(a) * r);
      camera.lookAt(0, 0.8, mid - 1.4);
      return Math.min(1, t * 2.2, (LONG - t) * 2.2);
    },
    dispose() {
      fleet.dispose();
      world.dispose();
      free();
    },
  };
}

/** A soft round light. */
function lampGlow(T: Three): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, a] of [[0, 1], [0.14, 0.9], [0.3, 0.26], [1, 0]]) grd.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }
  return new T.CanvasTexture(c);
}

/** Two bikes working through the real switchbacks after dark, a bend at a time. */
function mountain(T: Three, choices: BuildChoices): Diorama {
  const { scene, camera, own, free } = base(T, 50, 1000);
  /* After dark, like the ride: a low moon, and the bikes' own lamps on the lines and signs. */
  scene.add(new T.HemisphereLight(0xd9e8f2, 0x3a4030, 0.5));
  const moon = new T.DirectionalLight(0x9db4ff, 0.9);
  moon.position.set(-20, 40, 18);
  const beam = new T.SpotLight(0xfff1cf, 60, 46, 0.6, 0.6, 1.1);
  scene.add(moon, beam, beam.target);
  const shine = own(lampGlow(T));
  const lamps = [0, 1].map(() => {
    const s = new T.Sprite(own(new T.SpriteMaterial({ map: shine, color: 0xfff1cf, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })));
    s.scale.setScalar(1.1);
    scene.add(s);
    return s;
  });
  const fleet = createBikeFleet(T, scene, [{ choices }, { choices: npcBuilds[1], paint: RACE_PAINT[1] }], 1);
  let world: MountainWorld | null = null;
  let gone = false;
  void loadMountain()
    .then((map) => {
      if (gone) return;
      world = createMountainWorld(T, scene, map, { quality: "low" });
      world.setDaylight(false);
      world.setTrafficDensity(0);
    })
    .catch(() => {
      /* The card keeps its glow and its words. */
    });
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const want = new T.Vector3();
  const look = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const [FROM, TO] = spanOf("switchbacks");
  let s = FROM;
  let clock = 0;
  return {
    scene,
    camera,
    film: false,
    step(dt, _time, yaw) {
      if (!world) return 0;
      const { map } = world;
      clock += dt;
      s += Math.min(13, map.bendSpeed(s) * 1.1) * dt;
      if (s > TO) [s, clock] = [FROM, 0];
      [s, s - 5 - Math.sin(clock * 0.5)].forEach((at, i) => {
        const p = map.pointAt(at, 1.4 + i * 0.9);
        const y = map.heightAt(p.x, p.z);
        const lean = Math.max(-0.6, Math.min(0.6, map.bendAt(at) * 16));
        q.setFromEuler(e.set(lean, Math.PI / 2 - p.yaw, Math.atan2(map.levelAt(at + 2) - map.levelAt(at - 2), 4), "YZX"));
        fleet.place(i, 0, m4.compose(v.set(p.x, y + 0.02, p.z), q, one), s / 0.3175);
        lamps[i].position.set(0.78, 0.98, 0).applyMatrix4(m4);
        if (i) return;
        beam.position.copy(lamps[0].position);
        beam.target.position.set(9, 0.2, 0).applyMatrix4(m4);
      });
      world.shine(beam, 1);
      fleet.commit();
      /* The camera rides just ahead, looking back up the road. */
      const c = map.pointAt(s + 7.5, -0.6);
      const to = map.pointAt(s - 1.5, 1.8);
      const a = p2(c, to, yaw);
      want.set(a.x, map.heightAt(c.x, c.z) + 1.7, a.z);
      const cut = clock <= dt;
      camera.position.lerp(want, cut ? 1 : 1 - Math.exp(-dt * 6));
      look.lerp(want.set(to.x, map.heightAt(to.x, to.z) + 0.75, to.z), cut ? 1 : 1 - Math.exp(-dt * 8));
      camera.lookAt(look);
      world.update(to.x, to.z, clock);
      return Math.min(1, clock * 1.4, Math.max(0, (TO - s) / 18));
    },
    dispose() {
      gone = true;
      fleet.dispose();
      world?.dispose();
      free();
    },
  };
}
/** The camera's spot, swung round what it looks at. */
const p2 = (from: { x: number; z: number }, to: { x: number; z: number }, turn: number) => {
  const [dx, dz] = [from.x - to.x, from.z - to.z];
  return { x: to.x + dx * Math.cos(turn) - dz * Math.sin(turn), z: to.z + dx * Math.sin(turn) + dz * Math.cos(turn) };
};

/** Either lap race, watched from just ahead of the pack. */
function course(T: Three, kind: DioramaKind): Diorama {
  const plan = isCircuitId(kind) ? CIRCUITS[kind] : null;
  const track: Track = plan?.track ?? DIRT;
  const { LAP, pointAt, heightOn } = track;
  const paved = plan !== null;
  const { scene, camera, free } = base(T, 48, 700);
  night(T, scene, paved ? 1.7 : 1);
  const world = plan ? createCircuitWorld(T, scene, { accent: ACCENT }, plan) : createCourseWorld(T, scene, { accent: ACCENT });
  const meshes = createRivalMeshes(T, scene, track);
  const stock = rideSpec(BUILD_DEFAULTS);
  const spec = paved ? { ...stock, topSpeedMph: 62, topSpeedMps: 27.7, accelMps2: 6 } : stock;
  let field = createRivals(Math.random, 1, track);
  let clock = 0;
  const look = new T.Vector3();
  const want = new T.Vector3();
  let cut = true;
  const wrap = (s: number) => ((s % LAP) + LAP) % LAP;
  return {
    scene,
    camera,
    film: false,
    step(dt, time, yaw) {
      /* Small steps, as the race runs them, so jumps land the same at any frame rate. */
      for (let left = dt; left > 0; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        clock += h;
        const s = field.reduce((n, r) => n + r.s, 0) / field.length;
        stepRivals(field, spec, { s, d: 40, speed: 0 }, clock, h, track);
      }
      const lead = Math.max(...field.map((r) => r.s));
      if (lead > LAP - 6) {
        field = createRivals(Math.random, 1, track);
        clock = 0;
        cut = true;
      }
      meshes.update(field, dt);
      /* The camera flies ahead of the pack at the edge of the track, looking back at it. */
      const mid = field.map((r) => r.s).sort((a, b) => a - b)[2];
      const at = pointAt(wrap(mid + 9), 4.5 * Math.sin(time * 0.16));
      const to = pointAt(wrap(mid), 0);
      const ground = heightOn(wrap(mid + 9), 0);
      want.set(at.x + Math.sin(yaw) * 5, Math.max(ground, heightOn(wrap(mid), 0)) + 2.3, at.z);
      const ease = cut ? 1 : 1 - Math.exp(-dt * 3);
      camera.position.lerp(want, ease);
      look.lerp(want.set(to.x, heightOn(wrap(mid), 0) + 0.7, to.z), cut ? 1 : 1 - Math.exp(-dt * 5));
      cut = false;
      camera.lookAt(look);
      world.update(to.x, to.z, time);
      return Math.min(1, clock * 1.6, Math.max(0, (LAP - 6 - lead) / 8));
    },
    dispose() {
      meshes.dispose();
      world.dispose();
      free();
    },
  };
}

export function buildDiorama(T: Three, kind: DioramaKind, choices: BuildChoices, item = ""): Diorama {
  if (kind === "builder") return createBuilder(T, item);
  if (kind === "item") return createItem(T, item);
  if (kind === "garage") return garage(T, choices);
  if (kind === "lab") return createLabRoom(T);
  if (kind === "city") return city(T, choices);
  if (kind === "mountain") return mountain(T, choices);
  return kind === "drag" ? drag(T, choices) : course(T, kind);
}
