import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Road paint and signs that throw a headlamp's light back to the rider, the way glass beads in real
 * paint and prismatic sign faces do. They stay bright far past where the lamp lights the ground, and
 * go dark the moment the lamp turns away.
 */
export function createReflectors(T: Three) {
  const uniforms = {
    uLampAt: { value: new T.Vector3() },
    uLampDir: { value: new T.Vector3(0, 0, -1) },
    uLampGlow: { value: new T.Color(0, 0, 0) },
    /** Cosine of the beam's outer edge. */
    uLampEdge: { value: 0.9 },
  };
  const aim = new T.Vector3();
  return {
    /** Only the painted lines of a road picture shine; a sign shines all over. */
    coat(m: THREE.Material, sheet: boolean) {
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, uniforms, { uSheet: { value: sheet ? 1 : 0 } });
        sh.vertexShader = sh.vertexShader
          .replace("#include <common>", "#include <common>\nvarying vec3 vBeadAt;")
          .replace("#include <project_vertex>", "#include <project_vertex>\nvBeadAt = (modelMatrix * vec4(transformed, 1.0)).xyz;");
        sh.fragmentShader = sh.fragmentShader
          .replace(
            "#include <common>",
            "#include <common>\nvarying vec3 vBeadAt;\nuniform vec3 uLampAt;\nuniform vec3 uLampDir;\nuniform vec3 uLampGlow;\nuniform float uLampEdge;\nuniform float uSheet;",
          )
          .replace(
            "#include <opaque_fragment>",
            `if (uLampGlow.g + uLampGlow.b + uLampGlow.r > 0.0) {
  vec3 toLamp = uLampAt - vBeadAt;
  float away = length(toLamp);
  toLamp /= max(away, 0.01);
  float inBeam = dot(-toLamp, uLampDir);
  /* The bright middle, and the soft light round it that still finds a line on the inside of a hairpin. */
  float lit = smoothstep(uLampEdge - 0.06, uLampEdge + 0.05, inBeam) + mix(0.4, 0.7, uSheet) * smoothstep(0.1, 0.85, inBeam);
  float back = 0.4 + 0.6 * pow(max(dot(toLamp, normalize(cameraPosition - vBeadAt)), 0.0), 6.0);
  float fall = 1.0 / (1.0 + away * away * mix(0.0011, 0.00035, uSheet));
  float bead = mix(smoothstep(0.24, 0.5, max(diffuseColor.r, diffuseColor.g)), 1.0, uSheet);
  outgoingLight += diffuseColor.rgb * uLampGlow * (bead * lit * back * fall * mix(1.4, 3.0, uSheet));
}
#include <opaque_fragment>`,
          );
      };
    },
    /** Where the lamp is now. `power` 0 is daylight, or no lamp. */
    aim(lamp: THREE.SpotLight, power: number) {
      uniforms.uLampAt.value.copy(lamp.position);
      uniforms.uLampDir.value.copy(aim.copy(lamp.target.position).sub(lamp.position).normalize());
      uniforms.uLampEdge.value = Math.cos(lamp.angle);
      uniforms.uLampGlow.value.copy(lamp.color).multiplyScalar(power);
    },
  };
}
