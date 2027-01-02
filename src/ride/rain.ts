import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Rain for the ride: falling drops, damp ground and soaked spots that catch a blurred bit of the scene.
 *
 * The mirror is the last finished frame, looked up where the reflected ray lands on screen. A computer
 * already has that frame as a texture. A phone copies the screen every few frames.
 * Ground materials opt in with `userData.wet`: 1 is asphalt, lower is dirt or grass.
 */
export interface Rain {
  /** Keep the finished picture for the puddles to mirror. Call once it is on the screen. `drawn` hands that picture over as a texture, where there is one. */
  keep(camera: THREE.Camera, drawn?: () => THREE.Texture | null): void;
  /** `dew` leaves the ground damp when no rain falls, 0 to 1. */
  set(on: boolean, day: boolean, dew?: number): void;
  /** `covered` is inside a tunnel, where nothing falls. */
  step(dt: number, time: number, covered: boolean): void;
  /** How deep the puddle is here on the road, 0 to 1: the same noise the road is drawn with. */
  puddle(x: number, z: number): number;
  dispose(): void;
}

const NOISE = `
uniform float uWet, uWetTime, uPuddle, uRain;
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
/* The last picture, smeared up and down the way rough wet asphalt smears it, more the further the thing mirrored is. */
vec3 wetShot(vec3 ray, float smear) {
  vec4 c = uShotView * vec4(vWetAt + ray * 42.0, 1.0);
  vec2 at = c.xy / max(c.w, 0.01) * 0.5 + 0.5;
  float seen = smoothstep(0.0, 0.3, 1.0 - at.y) * smoothstep(-0.02, 0.14, at.x) * smoothstep(-0.02, 0.14, 1.0 - at.x) * step(0.0, c.w);
  at = clamp(at, 0.002, 0.998);
  vec3 s = vec3(0.0);
  for (int i = -2; i <= 2; i++) {
    float k = float(i);
    vec3 a = texture2D(uShot, clamp(at + vec2(mod(k, 2.0) * 0.25, k) * smear, 0.002, 0.998)).rgb;
    s += a * a * (0.3 - 0.05 * abs(k));
  }
  return mix(uWetSky, s * 0.83, seen);
}
`;
const WET = `
if (uWet > 0.01) {
  float away = length(vWetAt - cameraPosition);
  /* Damp ground is only darker. Everything that mirrors is worked out where water stands, and only the near spots. */
  outgoingLight *= 1.0 - 0.28 * uPuddle * uWet;
  if (uRain < 0.5) {
    /* Dew: no puddles, only the sky caught at a low angle. */
    vec3 flatness = normalize(cross(dFdx(vWetAt), dFdy(vWetAt)));
    float edge = pow(1.0 - abs(dot(flatness, (cameraPosition - vWetAt) / away)), 3.0);
    outgoingLight += uWetSky * (0.04 + 0.12 * edge) * uWet * uPuddle * smoothstep(0.65, 0.98, abs(flatness.y));
  }
  float n = away > 56.0 || uRain < 0.5 ? 0.0 : texture2D(uNoise, vWetAt.xz * 0.0106).r * 0.65 + texture2D(uNoise, vWetAt.xz * 0.0381 + 0.31).r * 0.35;
  float near = uPuddle * (1.0 - smoothstep(40.0, 56.0, away));
  if (n > 0.47 && near > 0.01) {
    near *= smoothstep(0.9, 0.985, abs(normalize(cross(dFdx(vWetAt), dFdy(vWetAt))).y));
    vec3 look = (vWetAt - cameraPosition) / away;
    vec2 grain = texture2D(uNoise, vWetAt.xz * 0.56).rg - 0.5;
    float rough = (texture2D(uNoise, vWetAt.xz * 0.17 + 0.6).r - 0.5) * 0.07 + grain.x * 0.035;
    /* A dark soaked patch with a ragged edge, and a thin film of water only in the low middle of it. */
    float damp = smoothstep(0.5, 0.56, n + rough) * near;
    float film = smoothstep(0.55, 0.66, n + rough * 1.3) * near;
    outgoingLight *= 1.0 - 0.42 * damp;
    vec2 stir = grain * 0.03;
    float ring = 0.0;
    /* Drops only show up close. */
    if (away < 24.0) {
      vec2 drops = wetRings(vWetAt.xz * 2.3) * (1.0 - smoothstep(12.0, 24.0, away)) * 0.05;
      ring = length(drops);
      stir += drops;
    }
    vec3 ray = reflect(look, normalize(vec3(stir.x, 1.0, stir.y)));
    ray.y = abs(ray.y);
    /* Water hardly mirrors from above and mirrors well from low down. Soaked asphalt only shines a little. */
    float graze = 0.03 + 0.97 * pow(1.0 - clamp(-look.y, 0.0, 1.0), 4.0);
    float shine = min(0.5, graze) * (0.22 * damp + 0.78 * film);
    if (shine > 0.004) outgoingLight = mix(outgoingLight, wetShot(ray, mix(0.03, 0.011, film)), shine);
    outgoingLight += vec3(0.5, 0.6, 0.75) * ring * 0.5 * film;
  }
}
`;

export function createRain(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, opts: { small: boolean; still: boolean }): Rain {
  const wet = { value: 0 };
  const falling = { value: 0 };
  const time = { value: 0 };
  const sky = { value: new T.Color(0x0c0a1c) };
  const shot: { value: THREE.Texture | null } = { value: null };
  let copy: THREE.FramebufferTexture | null = null;
  const shotView = { value: new T.Matrix4() };
  /* Soft noise that tiles, worked out once instead of for every pixel of road. The same every time, so the puddles are too. */
  const M = 128;
  const CELLS = 16;
  const lattice = Float32Array.from({ length: CELLS * CELLS * 2 }, (_, i) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5453) % 1);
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
      Object.assign(sh.uniforms, { uWet: wet, uRain: falling, uWetTime: time, uShot: shot, uShotView: shotView, uWetSky: sky, uNoise: { value: noise }, uPuddle: { value: amount } });
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vWetAt;")
        .replace("#include <project_vertex>", "#include <project_vertex>\nvec4 wetAt = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\nwetAt = instanceMatrix * wetAt;\n#endif\nvWetAt = (modelMatrix * wetAt).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\n${NOISE}`).replace("#include <opaque_fragment>", `${WET}\n#include <opaque_fragment>`);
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
  let beat = 0;
  /** Keep the finished picture for the puddles to mirror. */
  const keep = (cam: THREE.Camera, drawn?: () => THREE.Texture | null) => {
    if (seen) move.copy(cam.position).sub(last);
    last.copy(cam.position);
    seen = true;
    if (!on) return;
    if (drawn) {
      if (beat++ % 2 && shot.value) return;
      shot.value = drawn();
      shotView.value.copy(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      return;
    }
    /* Copying the finished picture is the dear part, above all on a phone, so it is done a few times a second.
       The look-up knows where the camera stood when it was taken, so an old one still lines up. */
    if (beat++ % (opts.small ? 8 : 5) && copy) return;
    renderer.getDrawingBufferSize(size);
    if (!copy || copy.image.width !== size.x || copy.image.height !== size.y) {
      copy?.dispose();
      copy = new T.FramebufferTexture(size.x, size.y);
      copy.minFilter = copy.magFilter = T.LinearFilter;
    }
    shot.value = copy;
    renderer.copyFramebufferToTexture(copy);
    shotView.value.copy(vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  };

  return {
    keep,
    set(want, day, dew = 0) {
      on = want;
      falling.value = want ? 1 : 0;
      wet.value = want ? 1 : dew;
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
      scene.remove(drops);
      geo.dispose();
      mat.dispose();
      copy?.dispose();
      noise.dispose();
    },
  };
}
