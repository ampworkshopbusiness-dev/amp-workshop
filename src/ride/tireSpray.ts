import type * as THREE from "three";
import type { SurfaceKind } from "./city/layout";

type Three = typeof import("three");

/**
 * What the tires throw up: water off a wet road and out of puddles, sand and dust on a dry
 * track, mud once it rains, soil and grass off road. Nothing at all on a dry road.
 *
 * One pool of points in one draw call. Drops and clods are small and fall fast, mist and dust
 * are big, faint and hang in the air.
 */
export interface SprayFrame {
  x: number;
  y: number;
  z: number;
  fx: number;
  fz: number;
  speed: number;
  grounded: boolean;
  /** The front wheel is on the ground too. */
  front: boolean;
  ground: SurfaceKind | "water";
  rain: boolean;
  /** Seen from the saddle, where it flies right past the eyes. */
  first: boolean;
  /** How deep in a puddle the wheels are, 0 to 1. */
  pool: number;
  throttle: number;
  slide: number;
  /** Brightness of the scene, 0 to 1. */
  light: number;
}
export interface TireSpray {
  step(dt: number, f: SprayFrame): void;
  /** Points in the air right now. */
  readonly live: number;
  dispose(): void;
}

/** `bits` are the solid pieces, `cloud` the haze behind them, with how much of each. */
interface Mix {
  bits: number[];
  cloud: number;
  much: number;
  haze: number;
  size: number;
  /** How solid the haze looks. */
  thick: number;
}
const WATER = [0xcfe4f2, 0xb4d2e6, 0xe6f2fa];
const MIXES: Record<"road" | "puddle" | "sand" | "mud" | "soil", Mix> = {
  road: { bits: WATER, cloud: 0xb9cbd8, much: 0.5, haze: 0.55, size: 0.022, thick: 0.3 },
  puddle: { bits: WATER, cloud: 0xd2e3ee, much: 1.6, haze: 0.8, size: 0.036, thick: 0.3 },
  sand: { bits: [0x7a5420, 0x94682c, 0xe9cd92], cloud: 0xf0dcb4, much: 1.3, haze: 1, size: 0.03, thick: 0.55 },
  mud: { bits: [0x5a3f22, 0x432d17, 0x74532f], cloud: 0x6d5335, much: 1.1, haze: 0.15, size: 0.036, thick: 0.3 },
  soil: { bits: [0x6b4a2b, 0x503620, 0x587a34], cloud: 0x8d7350, much: 0.8, haze: 0.7, size: 0.034, thick: 0.45 },
};
export function mixFor(ground: SprayFrame["ground"], rain: boolean, pool: number): Mix | null {
  if (ground === "water") return MIXES.puddle;
  if (ground === "dirt") return rain ? MIXES.mud : MIXES.sand;
  if (ground === "grass") return rain ? MIXES.mud : MIXES.soil;
  if (!rain) return null;
  return pool > 0.35 ? MIXES.puddle : MIXES.road;
}

export function createTireSpray(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, small: boolean): TireSpray {
  const N = small ? 420 : 900;
  const at = new Float32Array(N * 3);
  const tone = new Float32Array(N * 3);
  const look = new Float32Array(N * 2);
  const vel = new Float32Array(N * 3);
  const age = new Float32Array(N).fill(1);
  const span = new Float32Array(N).fill(1);
  const base = new Float32Array(N);
  /** 0 for a solid piece, or how solid its haze is. */
  const haze = new Float32Array(N);
  const floor = new Float32Array(N);
  const geo = new T.BufferGeometry();
  const attr = (name: string, a: Float32Array, n: number) => {
    const b = new T.BufferAttribute(a, n);
    b.setUsage(T.DynamicDrawUsage);
    geo.setAttribute(name, b);
    return b;
  };
  const [aAt, aTone, aLook] = [attr("position", at, 3), attr("aTone", tone, 3), attr("aLook", look, 2)];
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uHigh: { value: 800 }, uFirst: { value: 0 } },
    vertexShader: `
      attribute vec3 aTone; attribute vec2 aLook; uniform float uHigh, uFirst; varying vec3 vTone; varying float vA; varying float vSoft; varying float vNear;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * p;
        vNear = uFirst * (1.0 - smoothstep(1.0, 8.0, -p.z));
        gl_PointSize = (1.0 + vNear * 0.6) * min(aLook.x * projectionMatrix[1][1] * uHigh * 0.5 / max(0.2, -p.z), uHigh * 0.3);
        /* Smaller than three dots across turns to hard squares, so it is drawn bigger and fainter. */
        float dots = gl_PointSize;
        gl_PointSize = aLook.x > 0.0 ? max(dots, 3.0) : 0.0;
        vTone = aTone; vA = aLook.y * smoothstep(0.25, 0.9, -p.z) * min(1.0, dots / 3.0); vSoft = step(0.12, aLook.x);
      }`,
    fragmentShader: `
      varying vec3 vTone; varying float vA; varying float vSoft; varying float vNear;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = mix(1.0 - smoothstep(0.35, 1.0, r), (1.0 - r) * (1.0 - r), vSoft);
        a = mix(a, min(a, exp(-4.0 * r * r) * (1.0 - r * r) * 0.9), vNear);
        if (r > 1.0 || vA * a < 0.004) discard;
        gl_FragColor = vec4(vTone, vA * a);
        #include <colorspace_fragment>
      }`,
  });
  const points = new T.Points(geo, mat);
  points.name = "tire_spray";
  points.frustumCulled = false;
  points.renderOrder = 3;
  points.visible = false;
  const size = new T.Vector2();
  points.onBeforeRender = () => {
    mat.uniforms.uHigh.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y;
  };
  scene.add(points);

  const color = new T.Color();
  let cursor = 0;
  let owed = 0;
  let live = 0;
  const near = (v: number) => (Math.random() - 0.5) * v;
  const throwOne = (f: SprayFrame, m: Mix, cloud: boolean, back: boolean, trail: number) => {
    const i = cursor;
    cursor = (cursor + 1) % N;
    /* `trail` spreads one frame's worth along the ground just covered, so slow frames don't clump. */
    const along = (back ? -0.72 : 0.62) - Math.random() * trail;
    const k = i * 3;
    at[k] = f.x + f.fx * along + near(0.12);
    at[k + 1] = f.y + 0.05;
    at[k + 2] = f.z + f.fz * along + near(0.12);
    /* A tire drags the ground along with it: up and out to the sides, falling behind the bike. */
    const v = Math.min(f.speed, 26);
    const spin = back ? f.throttle * 2.4 : 0;
    const side = near(cloud ? 1.2 : 1.4 + v * 0.13 + Math.abs(f.slide) * 5);
    const go = v * (cloud ? 0.2 : 0.3 + Math.random() * 0.2) - spin;
    vel[k] = f.fx * go - f.fz * side;
    vel[k + 1] = cloud ? 0.5 + Math.random() * 0.7 : 0.9 + Math.random() * (1.2 + v * 0.13);
    vel[k + 2] = f.fz * go + f.fx * side;
    color.setHex(cloud ? m.cloud : m.bits[Math.floor(Math.random() * m.bits.length)]).multiplyScalar(f.light);
    tone.set([color.r, color.g, color.b], k);
    haze[i] = cloud ? m.thick : 0;
    base[i] = cloud ? 0.3 + Math.random() * 0.25 : m.size * (0.6 + Math.random());
    span[i] = cloud ? 0.5 + Math.random() * 0.5 : 0.35 + Math.random() * 0.4;
    age[i] = 0;
    floor[i] = f.y;
  };
  return {
    step(dt, f) {
      mat.uniforms.uFirst.value = f.first ? 1 : 0;
      const m = f.grounded && f.speed > 1.5 ? mixFor(f.ground, f.rain, f.pool) : null;
      if (m) {
        const push = Math.min(1, f.speed / 16) + (f.ground === "road" || f.ground === "walk" ? 0 : f.throttle * 0.35) + Math.min(1, Math.abs(f.slide) * 2);
        owed = Math.min(40, owed + dt * push * m.much * (small ? 340 : 680));
        while (owed >= 1) {
          owed--;
          throwOne(f, m, Math.random() < m.haze * 0.4, !f.front || Math.random() < 0.68, f.speed * dt);
        }
      } else owed = 0;
      live = 0;
      for (let i = 0; i < N; i++) {
        if (age[i] >= 1) continue;
        age[i] += dt / span[i];
        const k = i * 3;
        const hit = !haze[i] && at[k + 1] <= floor[i] && vel[k + 1] < 0;
        if (age[i] >= 1 || hit) {
          age[i] = 1;
          look[i * 2] = look[i * 2 + 1] = 0;
          continue;
        }
        live++;
        const drag = Math.max(0, 1 - dt * (haze[i] ? 2.2 : 0.7));
        vel[k] *= drag;
        vel[k + 2] *= drag;
        vel[k + 1] = haze[i] ? vel[k + 1] * drag : vel[k + 1] - 9.8 * dt;
        at[k] += vel[k] * dt;
        at[k + 1] += vel[k + 1] * dt;
        at[k + 2] += vel[k + 2] * dt;
        look[i * 2] = haze[i] ? base[i] * (1 + age[i] * 2.4) : base[i];
        look[i * 2 + 1] = haze[i] ? haze[i] * (1 - age[i]) : 0.9 * Math.min(1, (1 - age[i]) * 4);
      }
      points.visible = live > 0;
      if (live) aAt.needsUpdate = aTone.needsUpdate = aLook.needsUpdate = true;
    },
    get live() {
      return live;
    },
    dispose() {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
    },
  };
}
