import type * as THREE from "three";

type Three = typeof import("three");

/** Four sheets of soft noise in one small tile, shared by the ground, the sea and the fog. */
let sheet: THREE.DataTexture | null = null;
export function noiseSheet(T: Three): THREE.DataTexture {
  if (sheet) return sheet;
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  let seed = 90210;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const ease = (t: number) => t * t * (3 - 2 * t);
  for (let c = 0; c < 4; c++) {
    const sum = new Float32Array(N * N);
    /* Each sheet starts finer than the one before it. */
    for (let o = 0; o < 5; o++) {
      const cells = Math.min(128, 4 * 2 ** (o + (c >> 1)));
      const grid = Float32Array.from({ length: cells * cells }, rand);
      const share = 0.5 ** o;
      for (let y = 0; y < N; y++)
        for (let x = 0; x < N; x++) {
          const [u, v] = [(x / N) * cells, (y / N) * cells];
          const [i, j] = [Math.floor(u), Math.floor(v)];
          const [a, b] = [ease(u - i), ease(v - j)];
          const at = (p: number, q: number) => grid[(p % cells) + (q % cells) * cells];
          sum[y * N + x] += share * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
        }
    }
    /* Stretched to use the whole range, so a threshold means the same on every sheet. */
    const [lo, hi] = sum.reduce(([l, h], v) => [Math.min(l, v), Math.max(h, v)], [9, -9]);
    for (let i = 0; i < sum.length; i++) data[i * 4 + c] = (255 * (sum[i] - lo)) / (hi - lo);
  }
  sheet = new T.DataTexture(data, N, N, T.RGBAFormat);
  sheet.wrapS = sheet.wrapT = T.RepeatWrapping;
  sheet.magFilter = T.LinearFilter;
  sheet.minFilter = T.LinearMipmapLinearFilter;
  sheet.generateMipmaps = true;
  sheet.anisotropy = 4;
  sheet.needsUpdate = true;
  return sheet;
}

type Solid = THREE.MeshLambertMaterial | THREE.MeshStandardMaterial;
/** A solid surface: physically based where the machine can carry it, the simple light on a phone. */
export function solid(T: Three, high: boolean, p: THREE.MeshStandardMaterialParameters): Solid {
  if (high) return new T.MeshStandardMaterial({ roughness: 0.94, metalness: 0, ...p });
  const { roughness: _r, metalness: _m, envMapIntensity: _e, ...plain } = p;
  void [_r, _m, _e];
  return new T.MeshLambertMaterial(plain as THREE.MeshLambertMaterialParameters);
}

export interface LandLook {
  /** Dry growth, bare soil and rock, and how much of the ground each takes, 0 to 1. */
  dry: number;
  soil: number;
  rock: number;
  dryness: number;
  bare: number;
  /** How strongly the lumps catch the light. */
  bump: number;
  /** Gray rock faces starting this many metres inland (toward -x), for the coast's closing wall. */
  crag?: number;
}

/**
 * Real ground from one tile: drifts of dry grass, bare soil and stone laid out by noise at four
 * sizes, with lumps that take the light. Worked out where it is drawn, so nothing repeats and
 * nothing is downloaded.
 */
export function landscape<M extends Solid>(T: Three, m: M, o: LandLook): M {
  const before = m.onBeforeCompile;
  const u = {
    landNoise: { value: noiseSheet(T) },
    landDry: { value: new T.Color(o.dry) },
    landSoil: { value: new T.Color(o.soil) },
    landRock: { value: new T.Color(o.rock) },
    landCrag: { value: o.crag ?? 0 },
    landMix: { value: new T.Vector3(o.dryness, o.bare, o.bump) },
  };
  m.onBeforeCompile = (sh, r) => {
    before.call(m, sh, r);
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vLand; varying vec2 vLandUp;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvLand = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvLandUp = vec2(normalize((modelMatrix * vec4(objectNormal, 0.0)).xyz).y, -mvPosition.z);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D landNoise; uniform vec3 landDry, landSoil, landRock, landMix; uniform float landCrag; varying vec3 vLand; varying vec2 vLandUp;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec4 land0 = texture2D(landNoise, vLand.xz * 0.0047);
        vec4 land1 = texture2D(landNoise, vLand.zx * 0.031 + 0.37);
        float landNear = 1.0 - smoothstep(26.0, 70.0, vLandUp.y);
        vec4 land2 = landNear > 0.0 ? texture2D(landNoise, vLand.xz * 0.29 + 0.11) : vec4(0.5);
        {
          float drift = land0.r * 0.55 + land1.g * 0.45;
          float light = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)) * 2.6 + 0.35;
          float dry = smoothstep(0.78 - landMix.x * 0.5, 0.95 - landMix.x * 0.5, drift);
          diffuseColor.rgb = mix(diffuseColor.rgb, landDry * light, dry * 0.8);
          float bare = smoothstep(0.86 - landMix.y * 0.5, 0.96 - landMix.y * 0.5, land1.r * 0.55 + land0.g * 0.25 + land2.b * 0.2);
          diffuseColor.rgb = mix(diffuseColor.rgb, landSoil * light, bare * 0.88);
          float steep = smoothstep(0.84, 0.62, vLandUp.x + (land1.b - 0.5) * 0.24);
          float strata = 0.8 + 0.4 * texture2D(landNoise, vec2(vLand.y * 0.09, (vLand.x + vLand.z) * 0.006)).b;
          vec3 rock = landRock * strata;
          float crag = landCrag > 0.0 ? smoothstep(landCrag, landCrag + 25.0, -vLand.x) : 0.0;
          if (crag > 0.0) {
            /* Laid on the face from the side, so it does not smear down it: big stains, then upright cracks. */
            float stain = texture2D(landNoise, vLand.zy * vec2(0.0061, 0.0043)).r;
            vec4 face = texture2D(landNoise, vLand.zy * vec2(0.034, 0.013) + stain * 0.15);
            float crack = smoothstep(0.3, 0.52, face.g);
            rock = mix(rock, vec3(0.19, 0.195, 0.19) * (0.6 + 0.75 * stain) * (0.45 + 0.55 * crack) * (0.75 + 0.5 * face.b), crag);
            steep = max(steep, crag * smoothstep(0.93, 0.8, vLandUp.x));
          }
          diffuseColor.rgb = mix(diffuseColor.rgb, rock, steep * mix(0.85, 1.0, crag));
          diffuseColor.rgb *= 0.74 + 0.3 * land1.a + 0.24 * mix(0.5, land2.g, landNear);
        }`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (vLandUp.y < 70.0) {
          vec2 e = vec2(0.0045, 0.0);
          vec2 p = vLand.xz * 0.29 + 0.11;
          vec2 dip = vec2(texture2D(landNoise, p + e.xy).g - land2.g, texture2D(landNoise, p + e.yx).g - land2.g) * 2.2;
          p = vLand.xz * 1.35;
          float grit = texture2D(landNoise, p).a;
          dip += vec2(texture2D(landNoise, p + e.xy).a - grit, texture2D(landNoise, p + e.yx).a - grit) * (1.0 - smoothstep(8.0, 30.0, vLandUp.y));
          normal = normalize(normal - landMix.z * landNear * (viewMatrix * vec4(dip.x, 0.0, dip.y, 0.0)).xyz * 5.0);
        }`,
      );
  };
  m.needsUpdate = true;
  return m;
}
