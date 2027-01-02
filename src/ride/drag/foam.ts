import type * as THREE from "three";
import { BEND_GLSL } from "./layout";

type Three = typeof import("three");

/*
 * Swells coming in to the shore, one wave at a time. Each has its own height, which also changes
 * along the coast, so a crest starts and ends instead of running on forever. They stand up and get
 * steep over the shallows, break, and push a wash up the sand. `at.x` is metres out to sea from the
 * sheet's edge, `at.y` is along the shore. The waves, the wet sand and the foam on the rocks all use this.
 */
export const SWELL_GLSL = /* glsl */ `${BEND_GLSL}
uniform float seaClock;
/* x: where in the wave, 0 on the crest, below 0 on its front. y: how big this wave is. z: which wave. */
vec3 swell(vec2 at){
  float p = (at.x * 0.13 - 2.2 * exp(-max(at.x, -5.0) / 38.0) + 0.9 * sin(at.y * 0.022) + 0.5 * sin(at.y * 0.057 + at.x * 0.011 + 2.0) + seaClock * 0.92) / 6.28319;
  float n = floor(p);
  return vec3((p - n - 0.5) * 6.28319, clamp(0.6 + 0.3 * sin(n * 2.4 + at.y * 0.013) + 0.24 * sin(n * 4.1 - at.y * 0.031), 0.1, 1.1), n);
}
float seaUp(vec2 at){
  vec3 w = swell(at);
  float over = (at.x - 64.0) / 34.0;
  float stand = exp(-over * over);
  float body = exp(-w.x * w.x * (w.x < 0.0 ? 1.0 + 2.6 * stand : 0.6));
  float roll = (1.3 * body * w.y - 0.36) * (0.75 + 0.8 * stand) * smoothstep(2.0, 50.0, at.x);
  float cross = 0.25 * sin(at.x * 0.071 + at.y * 0.047 + seaClock * 0.7) + 0.14 * sin(at.x * 0.19 - at.y * 0.11 + seaClock * 1.2);
  float wash = 0.3 * sin(0.9 * sin(at.y * 0.022) + 0.5 * sin(at.y * 0.057 + 2.0) + seaClock * 0.92 + 1.2) + 0.05 * sin(at.y * 0.21 + seaClock * 0.5);
  return (roll + cross * smoothstep(8.0, 40.0, at.x)) * (1.0 - smoothstep(560.0, 780.0, at.x)) + wash * (1.0 - smoothstep(0.0, 34.0, at.x));
}
`;

/** `seaUp` again, for what floats: how far the swell lifts the water at one spot. Keep the two the same. */
export function seaUpAt(x: number, y: number, clock: number): number {
  const { exp, sin, floor, max, min } = Math;
  const ease = (a: number, b: number, v: number) => {
    const t = min(1, max(0, (v - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const p = (x * 0.13 - 2.2 * exp(-max(x, -5) / 38) + 0.9 * sin(y * 0.022) + 0.5 * sin(y * 0.057 + x * 0.011 + 2) + clock * 0.92) / 6.28319;
  const n = floor(p);
  const wx = (p - n - 0.5) * 6.28319;
  const wy = min(1.1, max(0.1, 0.6 + 0.3 * sin(n * 2.4 + y * 0.013) + 0.24 * sin(n * 4.1 - y * 0.031)));
  const over = (x - 64) / 34;
  const stand = exp(-over * over);
  const body = exp(-wx * wx * (wx < 0 ? 1 + 2.6 * stand : 0.6));
  const roll = (1.3 * body * wy - 0.36) * (0.75 + 0.8 * stand) * ease(2, 50, x);
  const cross = 0.25 * sin(x * 0.071 + y * 0.047 + clock * 0.7) + 0.14 * sin(x * 0.19 - y * 0.11 + clock * 1.2);
  const wash = 0.3 * sin(0.9 * sin(y * 0.022) + 0.5 * sin(y * 0.057 + 2) + clock * 0.92 + 1.2) + 0.05 * sin(y * 0.21 + clock * 0.5);
  return (roll + cross * ease(8, 40, x)) * (1 - ease(560, 780, x)) + wash * (1 - ease(0, 34, x));
}

/*
 * Foam is a web of bubbles. The less of it there is, the more the web opens up, so a patch thins
 * out into lace and threads. Full at 1, gone at 0.
 */
export const FOAM_GLSL = /* glsl */ `
uniform sampler2D seaFoam;
float foamWeb(vec2 at){
  vec2 p = at + vec2(seaClock * 0.22, 0.0);
  p += 1.3 * sin(p.yx * 0.31 + seaClock * 0.21);
  return 0.58 * texture2D(seaFoam, p * 0.052).r + 0.42 * texture2D(seaFoam, mat2(0.8, 0.6, -0.6, 0.8) * p * 0.139).g;
}
float foamAt(float web, float much){ return smoothstep(0.92 - much, 1.22 - much, web) * smoothstep(0.02, 0.2, much); }
/* Thick foam is lumpy: lit on top, blue-grey in the hollows. After dark, tiny sea life in it glows blue where the water is stirred up. */
vec3 foamColor(float web, float much, float day){ return mix(vec3(0.55, 0.68, 0.74), vec3(0.93, 0.96, 0.96), smoothstep(0.0, 0.62, web + 0.25 * (1.0 - much))) * (0.13 + 0.87 * day) + vec3(0.02, 0.34, 0.5) * (1.0 - day) * smoothstep(0.25, 0.95, much) * (0.65 + 0.35 * sin(seaClock * 1.3 + web * 9.0)); }
`;

/** The bubble web, as a tile: big cells in red, small ones in green. */
export function foamSheet(T: Three): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4).fill(255);
  let seed = 4127;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  [11, 17].forEach((cells, c) => {
    const dots = Float32Array.from({ length: cells * cells * 3 }, rand);
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        /* Pushed about a little, so the cell walls curve. */
        const u = ((x + 5 * Math.sin((y / N) * Math.PI * 6) + 3 * Math.sin((y / N) * Math.PI * 14)) / N) * cells;
        const v = ((y + 5 * Math.sin((x / N) * Math.PI * 4) + 3 * Math.sin((x / N) * Math.PI * 16)) / N) * cells;
        const [i, j] = [Math.floor(u), Math.floor(v)];
        let [first, next, thick] = [9, 9, 0];
        for (let q = -1; q <= 1; q++)
          for (let p = -1; p <= 1; p++) {
            const k = (((j + q + cells) % cells) * cells + ((i + p + cells) % cells)) * 3;
            const d = Math.hypot(i + p + dots[k] - u, j + q + dots[k + 1] - v);
            if (d < first) [next, first, thick] = [first, d, dots[k + 2]];
            else if (d < next) next = d;
          }
        /* White on the walls between bubbles, and some bubbles filled in. */
        const wall = Math.max(0, 1 - (next - first) / (0.32 + thick * 0.5));
        data[(y * N + x) * 4 + c] = 255 * Math.min(1, wall * 0.85 + 0.15 * thick + (rand() - 0.5) * 0.1);
      }
  });
  const tex = new T.DataTexture(data, N, N, T.RGBAFormat);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}
