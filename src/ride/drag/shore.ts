import type * as THREE from "three";
import { FOAM_GLSL, SWELL_GLSL } from "./foam";
import { BEND_GLSL } from "./layout";

type Three = typeof import("three");

/**
 * The wet band along the water's edge. Dry sand fades through damp sand into dark wet sand at the
 * waterline, the wet part takes the colour of the sky, and the foam follows the water up the beach
 * and is left behind as it runs back. It shares the sea's colours and clock, so it matches the waves beside
 * it and follows day and night. Drawn over the dry sand and faded out at its inland edge.
 */
export function createShoreMat(T: Three, o: { sea: Record<string, THREE.IUniform>; waterline: number; shore: number }) {
  return new T.ShaderMaterial({
    uniforms: { ...o.sea, uLine: { value: o.waterline }, uShore: { value: o.shore } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `${BEND_GLSL} varying float vX; varying float vZ;
      void main(){
        vX = position.x - seaBend(position.z); vZ = position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D seaNoise; uniform float seaDay, seaLight, uLine, uShore; uniform vec3 seaLow, seaHigh; ${SWELL_GLSL} ${FOAM_GLSL}
      varying float vX; varying float vZ;
      void main(){
        float d = vX - uLine; /* metres inland (negative) or under the waterline (positive) */
        float dim = mix(0.28, 1.0, seaDay);
        /* Dry sand, damp sand, then dark wet sand at the waterline. */
        vec3 dry = vec3(0.61, 0.46, 0.25);
        vec3 damp = vec3(0.42, 0.3, 0.16);
        vec3 wet = vec3(0.16, 0.115, 0.07);
        vec4 patchy = texture2D(seaNoise, vec2(vX, vZ) * 0.03);
        float w = d + (patchy.g - 0.5) * 7.0;
        vec3 c = mix(dry, damp, smoothstep(-15.0, -10.0, w));
        c = mix(c, wet, smoothstep(-10.0, -3.5, w));
        c *= 0.86 + 0.28 * texture2D(seaNoise, vec2(vX, vZ) * 0.61).a;
        /* The wet sand mirrors a little of the sky. */
        float sheen = smoothstep(-9.0, -1.0, d);
        c = mix(c, mix(seaLow, seaHigh, 0.55), sheen * sheen * 0.16);
        /* Under the surface: dark teal sand. */
        c = mix(c, wet * vec3(0.72, 0.98, 0.98), smoothstep(0.0, 3.0, d));
        /* How far the sand here stands above the water, which is the wave sheet's own height. */
        vec2 at = vec2(vX - uShore, vZ);
        float dry0 = -d / 24.0 - seaUp(at);
        /* The strip the wash has just run over is darker and glossy. */
        c = mix(c, mix(wet, mix(seaLow, seaHigh, 0.4), 0.13), (1.0 - smoothstep(0.0, 0.34, dry0)) * 0.75);
        c *= seaLight * dim;
        /* A lip of foam on the edge of the water, and lace left on the sand above it. */
        float much = max(1.0 - smoothstep(0.0, 0.045, dry0), 0.5 * (1.0 - smoothstep(0.03, 0.34, dry0)));
        float web = foamWeb(at);
        c = mix(c, foamColor(web, much, seaDay), foamAt(web, much) * 0.9);
        gl_FragColor = vec4(c, smoothstep(-16.0, -11.0, w));
        #include <colorspace_fragment>
      }`,
  });
}
