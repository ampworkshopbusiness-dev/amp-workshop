import type * as THREE from "three";
import { crownBand, type WheelFit } from "../components/labs/wheels";

/**
 * What is stuck to the middle of the tires. Dirt, mud and water are picked up by the meter and roll
 * off again by the meter, and until they do the tires hold the road less well. The first half has
 * no three.js in it, so scripts/ride/check_physics.ts can run it.
 */
export interface Grime {
  dirt: number;
  mud: number;
  wet: number;
}
export type GrimeGround = "road" | "puddle" | "loose" | "mud";
export const cleanTires = (): Grime => ({ dirt: 0, mud: 0, wet: 0 });

/** Meters to cover a clean tire, and to roll it clean again on dry road. */
const UP = { dirt: 28, mud: 14, wet: 7 };
const OFF = { dirt: 75, mud: 130, wet: 45 };
const unit = (v: number) => Math.min(1, Math.max(0, v));

export function stepGrime(g: Grime, ground: GrimeGround, raining: boolean, meters: number, sliding = false): Grime {
  const m = Math.abs(meters);
  /* A sliding tire scrubs itself clean. Water washes. */
  const rub = (sliding ? 3.5 : 1) * (raining || ground === "puddle" ? 1.6 : 1);
  if (ground === "loose") return { dirt: unit(g.dirt + (raining ? -m / OFF.dirt : m / UP.dirt)), mud: unit(g.mud + (raining || g.wet > 0.3 ? m / UP.mud : -m / OFF.mud)), wet: unit(g.wet + (raining ? m / UP.wet : -m / 20)) };
  if (ground === "mud") return { dirt: unit(g.dirt - m / UP.mud), mud: unit(g.mud + m / 6), wet: unit(g.wet + m / UP.wet) };
  return { dirt: unit(g.dirt - (m * rub) / OFF.dirt), mud: unit(g.mud - (m * rub) / OFF.mud), wet: unit(g.wet + (raining || ground === "puddle" ? m / UP.wet : -(m * rub) / OFF.wet)) };
}

/** A burnout throws everything off and dries the tread, in about a second. */
export const spinClean = (g: Grime, dt: number): Grime => stepGrime(g, "road", false, 36 * dt, true);

/** Grip the tires have lost, 0 to about 0.3. Mud on pavement is the worst of it; on loose ground a coat of dirt changes little. */
export function grimeLoss(g: Grime, ground: GrimeGround, raining: boolean): number {
  if (ground === "loose" || ground === "mud") return 0.1 * g.mud;
  /* A wet road already has its own grip, so water on the tires only counts on a dry one. */
  return Math.max(0.28 * g.mud, 0.15 * g.dirt, raining ? 0 : 0.1 * g.wet);
}

type Three = typeof import("three");
const DIRT = 0x9a7446;
const MUD = 0x4a3220;
const WATER = 0x8aa0b4;

/** Patches of it on the tread, more of them the dirtier the tire. They turn with the wheel. */
export function createTireGrime(T: Three, bike: THREE.Object3D) {
  const N = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = N;
  const g = canvas.getContext("2d");
  if (g) {
    /* Soft spots piled up at random: the cutoff below decides how much of the pile shows. */
    let s = 7;
    const r = () => ((s = (s * 16807) % 2147483647) % 10000) / 10000;
    for (let i = 0; i < 420; i++) {
      const [x, y, size] = [r() * N, N * (0.5 + (r() - 0.5) * (0.35 + r() * 0.6)), 5 + r() * 22];
      for (const ox of [-N, 0, N]) {
        const f = g.createRadialGradient(x + ox, y, 0, x + ox, y, size);
        f.addColorStop(0, "rgba(255,255,255,0.3)");
        f.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = f;
        g.fillRect(x + ox - size, y - size, size * 2, size * 2);
      }
    }
    /* The grain of it. */
    g.globalCompositeOperation = "source-atop";
    for (let i = 0; i < 2600; i++) {
      const k = 150 + Math.floor(r() * 105);
      g.fillStyle = `rgba(${k},${k},${k},0.55)`;
      g.fillRect(r() * N, r() * N, 2, 2);
    }
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.wrapS = T.RepeatWrapping;
  map.repeat.set(5, 1);
  const mat = new T.MeshLambertMaterial({ map, alphaTest: 0.9 });
  const meshes: THREE.Mesh[] = [];
  const dirt = new T.Color(DIRT);
  const mud = new T.Color(MUD);
  const water = new T.Color(WATER);
  const find = () => {
    bike.traverse((o) => {
      if (o.name !== "ub_tire" || !o.userData.fit) return;
      const mesh = new T.Mesh(crownBand(T, o.userData.fit as WheelFit, o.userData.tread as string), mat);
      mesh.userData.fx = true;
      meshes.push(mesh);
      o.add(mesh);
    });
  };
  return {
    show(at: Grime, dim: number) {
      const most = Math.max(at.dirt, at.mud, at.wet * 0.6);
      if (most > 0.04 && !meshes.length) find();
      for (const m of meshes) m.visible = most > 0.04;
      if (most <= 0.04) return;
      const sum = at.dirt + at.mud * 1.6 + at.wet * 0.5;
      mat.color.setRGB(0, 0, 0);
      for (const [c, k] of [[dirt, at.dirt], [mud, at.mud * 1.6], [water, at.wet * 0.5]] as const) mat.color.add(c.clone().multiplyScalar((k / sum) * dim));
      mat.alphaTest = 0.93 - 0.72 * Math.min(1, most);
    },
    dispose() {
      for (const m of meshes) {
        m.geometry.dispose();
        m.removeFromParent();
      }
      map.dispose();
      mat.dispose();
    },
  };
}
