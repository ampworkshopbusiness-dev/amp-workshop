import type * as THREE from "three";
import type { BuildChoices } from "../../lib/buildModel";
import { createBikeFleet } from "../npcBikes";
import type { Track } from "./track";

type Three = typeof import("three");

/** The rider's best lap, replayed as a see-through bike. Kept on this device only. */
const KEYS: Record<Track["id"], string> = { dirt: "amp.course.ghost.v1", circuit: "amp.circuit.ghost.v1", serpent: "amp.serpent.ghost.v1", needle: "amp.needle.ghost.v1" };
const STEP_S = 0.1;
const MAX = 6000;
const WHEEL_R = 0.3175;

/** Five whole numbers a step: x, y and z in centimeters, heading and wheelie angle in thousandths. */
export function readGhost(track: Track["id"] = "dirt"): number[] | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEYS[track]) ?? "null") as unknown;
    return Array.isArray(v) && v.length >= 20 && v.length % 5 === 0 && v.length <= MAX * 5 && v.every(Number.isFinite) ? (v as number[]) : null;
  } catch {
    return null;
  }
}

/**
 * How far the ghost is leaned over, right positive, `k` steps into the lap. Worked out from how fast
 * it was going and how quickly it was turning, so laps saved before this lean too.
 */
export function ghostLean(lap: number[], k: number): number {
  const last = lap.length / 5 - 1;
  const at = (n: number) => Math.min(last, Math.max(0, n)) * 5;
  /** Over four tenths of a second, which is about how long a bike takes to tip in. */
  const lean = (n: number) => {
    const [a, b] = [at(n - 2), at(n + 2)];
    const secs = ((b - a) / 5) * STEP_S || 1;
    const d = (lap[b + 3] - lap[a + 3]) / 1000;
    const speed = Math.hypot(lap[b] - lap[a], lap[b + 2] - lap[a + 2]) / 100 / secs;
    return Math.max(-0.87, Math.min(0.87, Math.atan((speed * Math.atan2(Math.sin(d), Math.cos(d))) / secs / 9.8)));
  };
  const i = Math.floor(k);
  return lean(i) + (lean(i + 1) - lean(i)) * (k - i);
}

export function createGhost(T: Three, scene: THREE.Scene, choices: BuildChoices, track: Track["id"] = "dirt") {
  let lap = readGhost(track);
  let taping: number[] = [];
  const root = new T.Group();
  scene.add(root);
  const shine = new T.MeshBasicMaterial({ color: 0x59d8ff, transparent: true, opacity: 0.13, depthWrite: false, blending: T.AdditiveBlending });
  /* The bike is only built when there is a lap to show. */
  let fleet = lap ? createBikeFleet(T, root as unknown as THREE.Scene, [{ choices }], 1) : null;
  const at = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const p = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  let spin = 0;
  let last = 0;
  return {
    ready: fleet?.ready,
    restart(): void {
      taping = [];
      spin = last = 0;
    },
    /** One moment of the lap being ridden. */
    tape(time: number, x: number, y: number, z: number, yaw: number, lift: number): void {
      while (taping.length / 5 <= time / STEP_S && taping.length < MAX * 5)
        taping.push(Math.round(x * 100), Math.round(y * 100), Math.round(z * 100), Math.round(yaw * 1000), Math.round(lift * 1000));
    },
    keep(): void {
      lap = taping;
      fleet ??= createBikeFleet(T, root as unknown as THREE.Scene, [{ choices }], 1);
      try {
        localStorage.setItem(KEYS[track], JSON.stringify(taping));
      } catch {
        /* Private mode: the ghost lasts for this visit. */
      }
    },
    show(time: number, on: boolean): void {
      if (!fleet) return;
      const k = time / STEP_S;
      const i = Math.floor(k) * 5;
      if (!on || !lap || i + 10 > lap.length) {
        fleet.place(0, 0, null);
        fleet.commit();
        return;
      }
      const f = k - Math.floor(k);
      const v = (n: number) => lap![i + n] + (lap![i + 5 + n] - lap![i + n]) * f;
      /* Headings wrap, so the short way round is taken. */
      const a = lap[i + 3] / 1000;
      const turn = Math.atan2(Math.sin(lap[i + 8] / 1000 - a), Math.cos(lap[i + 8] / 1000 - a));
      const step = Math.hypot(lap[i + 5] - lap[i], lap[i + 7] - lap[i + 2]) / 100 / STEP_S;
      spin -= (step * Math.max(0, time - last)) / WHEEL_R;
      last = time;
      q.setFromEuler(e.set(ghostLean(lap, k), Math.PI / 2 - (a + turn * f), v(4) / 1000, "YZX"));
      fleet.place(0, 0, at.compose(p.set(v(0) / 100, v(1) / 100 + 0.02, v(2) / 100), q, one), spin);
      fleet.commit();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.material !== shine) m.material = shine;
      });
    },
    dispose(): void {
      fleet?.dispose();
      scene.remove(root);
      shine.dispose();
    },
  };
}
