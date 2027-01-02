import type * as THREE from "three";

/*
 * Small waves for water seen up close. Each pass is a narrow-crested ripple at a new angle, bent by
 * the ones before it, so no pattern shows. Passes too fine for the distance fade out, which also
 * keeps far water from sparkling. Nothing here is worked out past 140 m.
 */
export const CHOP_GLSL = /* glsl */ `
/* xy: how the water slopes along x and z. z: how high it stands, 0 to 1. */
vec3 chopAt(vec2 p, float t, float far){
  vec2 slope = vec2(0.0);
  float up = 0.0, sum = 0.0, freq = 0.85, high = 1.0, turn = 0.6;
  for (int i = 0; i < 9; i++) {
    vec2 dir = vec2(sin(turn), cos(turn));
    float at = dot(dir, p) * freq + t * (0.9 + 1.05 * sqrt(freq)) + turn;
    float wave = exp(sin(at) - 1.0);
    vec2 push = dir * wave * cos(at);
    float seen = high / (1.0 + pow(far * freq * 0.011, 2.0));
    slope += push * freq * seen;
    up += wave * seen;
    sum += seen;
    p -= push * high * 0.24 / freq;
    high *= 0.66;
    freq *= 1.42;
    turn += 2.17;
  }
  return vec3(slope * 0.085, up / sum) * (1.0 - smoothstep(90.0, 140.0, far));
}`;

/** Gives a plain lit material moving ripples and the sky lying on it at a low angle. `run` is how fast the ripples are carried along x, meters a second. */
export function choppy<M extends THREE.Material>(mat: M, clock: THREE.IUniform<number>, run = 0): M {
  mat.onBeforeCompile = (s) => {
    s.uniforms.chopClock = clock;
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vChop;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvChop = (modelMatrix * vec4(position, 1.0)).xyz;");
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>\nvarying vec3 vChop; uniform float chopClock;\n${CHOP_GLSL}`)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        float chopFar = distance(cameraPosition, vChop);
        vec3 chop = vec3(0.0, 0.0, 0.5);
        /* Water that falls has no ripples lying on it. */
        float chopFlat = smoothstep(0.55, 0.95, abs(inverseTransformDirection(normal, viewMatrix).y));
        if (chopFar < 140.0 && chopFlat > 0.0) {
          chop = mix(chop, chopAt(vChop.xz - vec2(chopClock * ${run.toFixed(2)}, 0.0), chopClock, chopFar), chopFlat);
          normal = normalize(normal - (viewMatrix * vec4(chop.x, 0.0, chop.y, 0.0)).xyz * faceDirection);
        }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `float chopLow = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 4.0);
        outgoingLight *= 0.72 + 0.56 * chop.z;
        #ifdef USE_FOG
          outgoingLight = mix(outgoingLight, fogColor, 0.55 * chopLow * chopFlat);
        #endif
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => `chop${run}`;
  return mat;
}
