import { createStage as stage, ease, mix, on, type Shot } from "../shared/stage";

/* Racer order: 0 red, 1 blue, 2 green, 3 orange, 4 purple. */
export function createStage(w: number, h: number, beat: number) {
  const B = (n: number) => n * beat;
  /** One rider close up, the rest of the ride around them. */
  const star = (i: number, at: number, v: number, a: number[], b: number[], d: number[], side: number, dur = 6): Shot => ({
    dur: B(dur), rate: 1, at, v, a, b, d,
    cam: (p, f) => ({ eye: on(f[i].s + mix(3.9, 3.3, p), f[i].d + side * mix(1.5, 0.8, ease(p)), 1.05), look: on(f[i].s - 1, f[i].d, 1.25), fov: 60 }),
  });
  const shots: Shot[] = [
    { dur: B(6), rate: 1, at: 2, v: 5, a: [0, 0.6, 0.2, 0.5, 0], b: [0, 0.6, 0.2, 0.5, 0], d: [2.3, 1.15, 0, -1.15, -2.3],
      cam: (_p, f) => ({ eye: on(f[2].s + 9, 0.3, 1.1), look: on(f[2].s, 0, 1.15), fov: 62 }) },
    star(3, 14, 5, [6, 7, 9, 1, 8], [16, 18, 20, -4, 19], [2.6, -2, 0.6, 0, -0.8], 1),
    star(2, 310, 9, [-4, -6, 0, -5, -7], [-4, -6, 0, -5, -7], [-2, 2, 0, 0.6, -0.8], -1),
    star(1, 632, 8, [-1.4, 0, -1.6, -5, -6], [-1.2, 0, -1.4, -5, -6], [1.3, 0, -1.3, 2.4, -2.6], 1),
    { dur: B(6), rate: 1, at: 330, v: 10, d: [0, 1.6, -1.6, 0.6, -0.6], a: [-5, 5, 6, 8, 9], b: [-9, 9, 10, 13, 14],
      cam: (_p, f) => ({ eye: on(f[0].s - 4.4, 0.8, 2.2), look: on(f[0].s + 6, 0.1, 0.9), fov: 62 }) },
    { dur: B(14), rate: 0.55, at: 158, v: 13.5, d: [1.8, 3, -1.8, -3, 0], a: [-9, -11, -13, -15, 0.6], b: [-24, -28, -32, -36, 6],
      cam: (p, f) => ({ eye: on(f[4].s + mix(6.5, 4.4, Math.min(1, p * 2)), -1.6, 1.3), look: on(f[4].s, 0, 1.3 + f[4].vert.y * 0.75), fov: 62 }) },
  ];
  return stage(w, h, shots);
}
