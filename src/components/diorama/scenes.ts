/**
 * The small worlds shown on the front page and the Simulation page: the garage, the lab, the
 * mountain road, the drag strip and the race tracks. The rides are the game's own worlds with the
 * game's own racers in them, so a preview can never show something the game lacks.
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
export type DioramaKind = "garage" | "lab" | "drag" | "course" | "mountain" | "circuit" | "serpent" | "needle" | "builder" | "item";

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

function drag(T: Three, choices: BuildChoices): Diorama {
  const { scene, camera, free } = base(T, 46, 6000);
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
  if (kind === "mountain") return mountain(T, choices);
  return kind === "drag" ? drag(T, choices) : course(T, kind);
}
