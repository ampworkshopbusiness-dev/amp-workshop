import { LAP } from "../../src/ride/course/layout";
import { createStage as stage, ease, lead, mix, on, type Shot } from "../shared/stage";

export function createStage(w: number, h: number, beat: number) {
  const B = (n: number) => n * beat;
  const shots: Shot[] = [
    { dur: B(6), rate: 1, at: 0, v: 0, still: true, a: [-2.4, -2.4, -2.4, -2.4, -2.4], b: [-2.4, -2.4, -2.4, -2.4, -2.4], d: [2.3, 1.15, 0, -1.15, -2.3],
      cam: (p) => ({ eye: on(6.9 - p * 0.6, mix(0.5, -0.5, ease(p)), 1.0), look: on(-2.4, 0, 1.15), fov: 62 }) },
    { dur: B(6), rate: 1, at: 0, v: 10, d: [1.9, 0.3, 3.1, -1.3, 1], a: [2, 1, 0, -1, -4], b: [2.4, 4, 1, 0, -8],
      cam: (_p, f) => ({ eye: on(lead(f) + 5.4, 0.2, 0.9), look: on(lead(f) - 4, 0.9, 1.15), fov: 64 }) },
    { dur: B(6), rate: 0.52, at: 158, v: 13.5, a: [0, 2.6, -2.6, 1.2, -7], b: [0.5, 3, -2.5, 1, -7],
      cam: (p) => ({ eye: on(mix(171, 174, p), -5.2, 1.1), look: on(mix(161, 168, p), 0.6, mix(1.6, 2.4, p)), fov: 64 }) },
    { dur: B(6), rate: 1, at: 246, v: 11.5, a: [1, 3, -1, 0, -9], b: [2, 3, -1, 0, -10],
      cam: (_p, f) => ({ eye: on(f[4].s - 4.6, f[4].d + 0.9, 2.3), look: on(f[4].s + 6, f[4].d * 0.8, 0.9), fov: 64 }) },
    { dur: B(6), rate: 0.9, at: 806, v: 14, d: [0.4, 1.8, 3.2, 4.4, -1.4], a: [0.6, 1.5, -1.4, -2.6, -5.5], b: [1.4, 0.2, -2.4, -4, 2.2],
      cam: (p, f) => ({ eye: on(f[4].s + mix(2.6, 1.2, p), -9, 1.7), look: on(f[4].s + mix(2.2, -0.4, p), 0, 1.3), fov: 64 }) },
    { dur: B(6), rate: 0.4, at: 1334.1, v: 15, a: [-3.6, -5.4, -7.5, -9, -5.2], b: [-3.4, -5.4, -7.6, -9.2, -2.5], d: [1.6, 2.6, 0.4, 3.4, -1],
      cam: (p) => ({ eye: on(LAP + 0.1, -6.3, 1.15), look: on(LAP - mix(9.5, 0.5, Math.min(1, p * 1.2)), 0, 1.05), fov: 64 }) },
    { dur: B(8), rate: 1, at: 8, v: 6, a: [-8, -10, -12, -14, 2], b: [-10, -13, -16, -20, 3], d: [1.5, -2, 2.6, -1, 0],
      cam: (p, f) => ({ eye: on(f[4].s + mix(3.6, 4.6, p), mix(1.7, -1.3, ease(p)), 0.9), look: on(f[4].s - 1.2, f[4].d, 1.75), fov: 60 }) },
  ];
  return stage(w, h, shots);
}
