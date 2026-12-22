/** The race footage: the site's own track, racers and jump physics, filmed with film cameras. */
import * as THREE from "three";
import { createCourseWorld } from "../../src/ride/course/world";
import { createRivalMeshes } from "../../src/ride/course/rivalMeshes";
import { createRivals, stepRivals, type Rival } from "../../src/ride/course/rivals";
import { LAP, heightOn, pointAt } from "../../src/ride/course/layout";

export type Shot = {
  /** Length in film seconds, and film speed (0.5 = slow motion). */
  dur: number; rate: number;
  /** Where the pack is on the lap at the start, and how fast it moves. */
  at: number; v: number; still?: boolean;
  /** Each racer's metres ahead of the pack at the start and at the end. */
  a: number[]; b: number[]; d?: number[];
  cam: (p: number, f: Rival[], t: number) => { eye: V; look: V; fov: number };
};
type V = [number, number, number];
const HZ = 120;
const spec = { topSpeedMps: 20, accelMps2: 7 } as never;
const mod = (s: number) => ((s % LAP) + LAP) % LAP;
/** A point on the course: metres round, metres right of centre, metres above the dirt there. */
export const on = (s: number, d: number, h: number): V => {
  const p = pointAt(s, d);
  return [p.x, heightOn(mod(s), Math.max(-6, Math.min(6, d))) * (Math.abs(d) < 6.5 ? 1 : 0) + h, p.z];
};
export const mix = (a: number, b: number, p: number) => a + (b - a) * p;
export const ease = (p: number) => p * p * (3 - 2 * p);

export const lead = (f: Rival[]) => Math.max(...f.map((r) => r.s));

export function createStage(w: number, h: number, shots: Shot[]) {

  /* Ride every shot once up front, so any frame can be drawn in any order. */
  const takes = shots.map((shot) => {
    const field = createRivals();
    const warm = shot.still ? 0 : 1.6;
    field.forEach((r, i) => { r.s = shot.at + shot.a[i] - shot.v * warm; r.d = shot.d?.[i] ?? [2.4, -1.4, 3.8, -3.6, 0.6][i]; r.speed = shot.v; });
    field.forEach((r) => { r.vert = { ...r.vert, y: heightOn(mod(r.s), r.d) }; });
    const frames: Rival[][] = [];
    const total = shot.dur * shot.rate;
    const nobody = { s: -9999, d: 0, speed: 0 } as never;
    for (let k = -Math.round(warm * HZ); k <= total * HZ + 2; k++) {
      if (k >= 0) frames.push(field.map((r) => ({ ...r, vert: { ...r.vert }, tip: { ...r.tip } })));
      if (shot.still) continue;
      const t = k / HZ;
      const p = ease(Math.min(1, Math.max(0, t / total)));
      const keep = field.map((r) => r.d);
      field.forEach((r, i) => {
        const want = shot.at + shot.v * t + mix(shot.a[i], shot.b[i], p);
        r.speed = Math.max(0, shot.v + (want - r.s) * 5);
        r.finish = null;
      });
      stepRivals(field, spec, nobody, 0, 1 / HZ);
      if (shot.d) field.forEach((r, i) => { r.d = keep[i]; r.vd = 0; });
    }
    return frames;
  });

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(w, h, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fb8dc);
  scene.fog = new THREE.Fog(0xa9c6dd, 120, 420);
  scene.add(new THREE.HemisphereLight(0xd4e2f2, 0x4a3f33, 1.9));
  const sun = new THREE.DirectionalLight(0xfff0d9, 3.4);
  sun.position.set(-8, 16, 9);
  scene.add(sun);
  const world = createCourseWorld(THREE, scene, { accent: 0x60a5fa });
  world.setDaylight(true);
  world.setNextGate(0);
  const riders = createRivalMeshes(THREE, scene, 5);
  /* Round shadows, so nobody floats. */
  const blob = new THREE.Mesh(new THREE.CircleGeometry(0.75, 20), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.32, depthWrite: false }));
  const blobs = Array.from({ length: 5 }, () => { const m = blob.clone(); m.rotation.order = "YXZ"; scene.add(m); return m; });
  const camera = new THREE.PerspectiveCamera(60, w / h, 0.1, 900);

  return {
    canvas: renderer.domElement,
    ready: async () => {
      for (let i = 0; i < 400 && scene.getObjectsByProperty("isInstancedMesh", true).length < 6; i++) await new Promise((r) => setTimeout(r, 25));
      await new Promise((r) => setTimeout(r, 300));
    },
    /** Racer order, first to last, at a moment of a shot. */
    order(shot: number, t: number) {
      const f = takes[shot][Math.min(takes[shot].length - 1, Math.max(0, Math.round(t * shots[shot].rate * HZ)))];
      return [0, 1, 2, 3, 4].sort((a, b) => f[b].s - f[a].s);
    },
    draw(shot: number, t: number) {
      const s = shots[shot];
      const f = takes[shot][Math.min(takes[shot].length - 1, Math.max(0, Math.round(t * s.rate * HZ)))];
      riders.update(f, 0.021 * (s.still ? 0 : 1));
      f.forEach((r, i) => {
        const [x, y, z] = on(r.s, r.d, 0.05);
        const slope = Math.atan2(heightOn(mod(r.s + 0.5), r.d) - heightOn(mod(r.s - 0.5), r.d), 1);
        blobs[i].position.set(x, y, z);
        blobs[i].rotation.set(-Math.PI / 2 + slope, -pointAt(r.s, r.d).yaw, 0);
        blobs[i].scale.set(0.5, 1.15, 1);
      });
      const c = s.cam(Math.min(1, Math.max(0, t / s.dur)), f, t);
      camera.fov = c.fov;
      camera.updateProjectionMatrix();
      camera.position.set(...c.eye);
      camera.lookAt(...c.look);
      renderer.render(scene, camera);
    },
  };
}
