import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Rain for the ride: falling drops, a wet sheen on the ground and puddles that mirror the scene.
 *
 * The mirror is the last finished frame, looked up where the reflected ray lands on screen. That
 * costs one copy a frame instead of drawing the whole map a second time, so a phone can run it.
 * Ground materials opt in with `userData.wet`: 1 is asphalt, lower is dirt or grass.
 */
export interface Rain {
  set(on: boolean, day: boolean): void;
  /** `covered` is inside a tunnel, where nothing falls. */
  step(dt: number, time: number, covered: boolean): void;
  /** How deep the puddle is here on the road, 0 to 1: the same noise the road is drawn with. */
  puddle(x: number, z: number): number;
  dispose(): void;
}

const NOISE = `
uniform float uWet, uWetTime, uPuddle;
uniform sampler2D uShot, uNoise;
uniform mat4 uShotView;
uniform vec3 uWetSky;
varying vec3 vWetAt;
float wetHash(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
/* Rings where drops land: one per cell, each on its own clock. */
vec2 wetRings(vec2 p) {
  vec2 id = floor(p), f = fract(p) - 0.5;
  float seed = wetHash(id + 7.0);
  float t = fract(uWetTime * 1.1 + seed);
  vec2 d = f - (vec2(wetHash(id + 3.0), wetHash(id + 11.0)) - 0.5) * 0.4;
  float r = length(d) + 1e-4;
  return d / r * sin((r - t * 0.45) * 60.0) * smoothstep(0.07, 0.0, abs(r - t * 0.45)) * (1.0 - t);
}
vec3 wetShot(vec3 ray, float blur) {
  vec4 c = uShotView * vec4(vWetAt + ray * 42.0, 1.0);
  vec2 at = c.xy / max(c.w, 0.01) * 0.5 + 0.5;
  float seen = smoothstep(0.0, 0.3, 1.0 - at.y) * smoothstep(-0.02, 0.14, at.x) * smoothstep(-0.02, 0.14, 1.0 - at.x) * step(0.0, c.w);
  at = clamp(at, 0.002, 0.998);
#ifdef WET_LITE
  vec3 s = texture2D(uShot, at).rgb;
#else
  vec3 s = (texture2D(uShot, at + vec2(0.0, blur)).rgb + texture2D(uShot, at - vec2(0.0, blur)).rgb) * 0.5;
#endif
  return mix(uWetSky, s * s, seen);
}
`;
const WET = `
if (uWet > 0.01) {
  vec3 wetUp = normalize(cross(dFdx(vWetAt), dFdy(vWetAt)));
  float flatness = smoothstep(0.9, 0.985, abs(wetUp.y));
  float n = texture2D(uNoise, vWetAt.xz * 0.0106).r * 0.65 + texture2D(uNoise, vWetAt.xz * 0.0381 + 0.31).r * 0.35;
  float pool = smoothstep(0.565, 0.615, n) * uPuddle * flatness;
  vec3 look = normalize(vWetAt - cameraPosition);
  float away = length(vWetAt - cameraPosition);
  float near = 1.0 - smoothstep(14.0, 34.0, away);
  vec2 stir = vec2(0.0);
  /* Drops only show up close and in standing water, so only there are they worked out. */
  if (near * pool > 0.02) {
    stir = wetRings(vWetAt.xz * 2.3);
#ifndef WET_LITE
    stir += wetRings(vWetAt.xz * 3.1 + 5.3);
#endif
    stir *= near * pool * 0.05;
  }
  float ring = length(stir);
  stir += (texture2D(uNoise, vWetAt.xz * 0.56).rg - 0.5) * mix(0.09, 0.006, pool);
  vec3 up = normalize(vec3(stir.x, 1.0, stir.y));
  vec3 ray = reflect(look, up);
  ray.y = abs(ray.y);
  float graze = pow(1.0 - clamp(-look.y, 0.0, 1.0), 3.0);
  float shine = mix(0.05 + 0.42 * graze, 0.24 + 0.7 * graze, pool) * uWet * mix(0.35, 1.0, uPuddle) * flatness;
  outgoingLight *= mix(1.0, mix(0.66, 0.3, pool), uWet * flatness);
  /* Damp road seen from above hardly mirrors, so it skips the look-up. */
  if (shine > 0.05) outgoingLight = mix(outgoingLight, outgoingLight * 0.4 + wetShot(ray, mix(0.035, 0.004, pool)) * 1.15, shine);
  outgoingLight += vec3(0.5, 0.6, 0.75) * ring * 1.2 * pool * near;
}
`;

export function createRain(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, opts: { small: boolean; still: boolean }): Rain {
  const wet = { value: 0 };
  const time = { value: 0 };
  const sky = { value: new T.Color(0x0c0a1c) };
  const shot: { value: THREE.FramebufferTexture | null } = { value: null };
  const shotView = { value: new T.Matrix4() };
  /* Soft noise that tiles, worked out once instead of for every pixel of road. */
  const M = 128;
  const CELLS = 16;
  const lattice = Float32Array.from({ length: CELLS * CELLS * 2 }, () => Math.random());
  const grid = new Uint8Array(M * M * 4);
  const soft = (v: number) => v * v * (3 - 2 * v);
  for (let y = 0; y < M; y++)
    for (let x = 0; x < M; x++)
      for (let c = 0; c < 2; c++) {
        const [u, v] = [(x / M) * CELLS, (y / M) * CELLS];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const at = (a: number, b: number) => lattice[((b % CELLS) * CELLS + (a % CELLS)) * 2 + c];
        const [p, q] = [soft(u - i), soft(v - j)];
        grid[(y * M + x) * 4 + c] = 255 * ((at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q);
      }
  const noise = new T.DataTexture(grid, M, M, T.RGBAFormat);
  noise.wrapS = noise.wrapT = T.RepeatWrapping;
  noise.magFilter = T.LinearFilter;
  noise.minFilter = T.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;

  const done = new Set<THREE.Material>();
  const soak = (m: THREE.Material) => {
    const amount = m.userData.wet as number | undefined;
    if (!amount || done.has(m)) return;
    done.add(m);
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      Object.assign(sh.uniforms, { uWet: wet, uWetTime: time, uShot: shot, uShotView: shotView, uWetSky: sky, uNoise: { value: noise }, uPuddle: { value: amount } });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWetAt;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 wetAt = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwetAt = instanceMatrix * wetAt;\n#endif\nvWetAt = (modelMatrix * wetAt).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${opts.small ? "#define WET_LITE\n" : ""}${NOISE}`).replace("#include <opaque_fragment>", `${WET}\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => `wet${before.toString()}`;
    m.needsUpdate = true;
  };
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (m) (Array.isArray(m) ? m : [m]).forEach(soak);
  });

  /* Drops: thin quads in a box that travels with the camera, leaning into the speed of the bike. */
  const count = opts.small ? 700 : 2000;
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
  geo.setAttribute("aSeed", new T.InstancedBufferAttribute(seeds, 4));
  geo.instanceCount = count;
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { uShift: { value: new T.Vector3() }, uFall: { value: new T.Vector3(0, -1, 0) }, uColor: { value: new T.Color(0xa9c4ee) }, uFade: { value: 0 } },
    vertexShader: `
      attribute vec4 aSeed; uniform vec3 uShift; uniform vec3 uFall; varying float vA; varying float vT;
      const vec3 ROOM = vec3(34.0, 18.0, 34.0);
      void main() {
        vec3 p = mod(aSeed.xyz * ROOM + uShift * vec3(1.0, 0.85 + aSeed.w * 0.3, 1.0), ROOM) - ROOM * 0.5 + cameraPosition;
        vec3 along = uFall * (0.6 + aSeed.w * 0.5);
        vec3 side = normalize(cross(along, p - cameraPosition));
        float far = length(p - cameraPosition);
        p += along * position.y + side * position.x * (0.004 + far * 0.0007);
        vA = smoothstep(1.2, 3.5, far) * (1.0 - smoothstep(12.0, 17.0, far)); vT = position.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uFade; varying float vA; varying float vT; void main() { gl_FragColor = vec4(uColor, vA * uFade * vT * 0.5); }`,
  });
  const drops = new T.Mesh(geo, mat);
  drops.frustumCulled = false;
  drops.renderOrder = 20;
  scene.add(drops);

  const size = new T.Vector2();
  const vp = new T.Matrix4();
  const last = new T.Vector3();
  const move = new T.Vector3();
  let seen = false;
  let on = false;
  const shift = mat.uniforms.uShift.value as THREE.Vector3;
  const oldAfter = scene.onAfterRender;
  let beat = 0;
  scene.onAfterRender = (...a) => {
    oldAfter.apply(scene, a);
    const cam = a[2] as THREE.Camera;
    if (seen) move.copy(cam.position).sub(last);
    last.copy(cam.position);
    seen = true;
    if (!on) return;
    /* Every other frame is plenty, or every third on a phone: the look-up knows where the camera stood when it was taken. */
    if (beat++ % (opts.small ? 3 : 2) && shot.value) return;
    renderer.getDrawingBufferSize(size);
    const now = shot.value;
    if (!now || now.image.width !== size.x || now.image.height !== size.y) {
      now?.dispose();
      const next = new T.FramebufferTexture(size.x, size.y);
      next.minFilter = next.magFilter = T.LinearFilter;
      shot.value = next;
    }
    renderer.copyFramebufferToTexture(shot.value!);
    shotView.value.copy(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  };

  return {
    set(want, day) {
      on = want;
      wet.value = want ? 1 : 0;
      sky.value.setHex(day ? 0x6d7883 : 0x120d26);
      (mat.uniforms.uColor.value as THREE.Color).setHex(day ? 0xe8f0f8 : 0xa9c4ee);
    },
    step(dt, now, covered) {
      time.value = now;
      const fade = mat.uniforms.uFade;
      const to = on && !covered && !opts.still ? 1 : 0;
      fade.value += (to - fade.value) * Math.min(1, dt * 6);
      drops.visible = fade.value > 0.02;
      /* The room is fixed to the world, so drops fall straight and the bike rides through them. */
      if (move.lengthSq() < 25) shift.sub(move);
      shift.y -= dt * 13;
      const fall = mat.uniforms.uFall.value as THREE.Vector3;
      const k = dt > 0.001 ? 0.045 / dt : 0;
      fall.set(-move.x * k, -0.6 - move.y * k, -move.z * k).clampLength(0.3, 2.2);
    },
    puddle(x, z) {
      const at = (u: number, v: number) => {
        const cell = (t: number) => Math.floor((t - Math.floor(t)) * M) % M;
        return grid[(cell(v) * M + cell(u)) * 4] / 255;
      };
      const n = at(x * 0.0106, z * 0.0106) * 0.65 + at(x * 0.0381 + 0.31, z * 0.0381 + 0.31) * 0.35;
      return Math.min(1, Math.max(0, (n - 0.565) / 0.05));
    },
    dispose() {
      scene.onAfterRender = oldAfter;
      scene.remove(drops);
      geo.dispose();
      mat.dispose();
      shot.value?.dispose();
      noise.dispose();
    },
  };
}
