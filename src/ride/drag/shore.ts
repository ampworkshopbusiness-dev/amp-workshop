import type * as THREE from "three";

type Three = typeof import("three");

const WASH_RATE = ((Math.PI * 2) / 7).toFixed(3);

/**
 * The wet band along the water's edge. Dry sand fades through damp sand into dark wet sand at the
 * waterline, the wet part takes the colour of the sky, and a moving line of foam runs up the beach
 * and back with every wash. It shares the sea's colours and clock, so it matches the waves beside
 * it and follows day and night. Drawn over the dry sand and faded out at its inland edge.
 */
export function createShoreMat(T: Three, o: { foam: THREE.Texture; sea: Record<string, THREE.IUniform>; waterline: number }) {
  return new T.ShaderMaterial({
    uniforms: { ...o.sea, uFoam: { value: o.foam }, uLine: { value: o.waterline } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `varying float vX; varying float vZ;
      void main(){
        vX = position.x; vZ = position.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform sampler2D uFoam; uniform float seaClock, seaDay, seaLight, uLine; uniform vec3 seaLow, seaHigh;
      varying float vX; varying float vZ;
      void main(){
        float d = vX - uLine; /* metres inland (negative) or under the waterline (positive) */
        float dim = mix(0.28, 1.0, seaDay);
        /* Dry sand, damp sand, then dark wet sand at the waterline. */
        vec3 dry = vec3(0.61, 0.46, 0.25);
        vec3 damp = vec3(0.42, 0.3, 0.16);
        vec3 wet = vec3(0.16, 0.115, 0.07);
        vec3 c = mix(dry, damp, smoothstep(-17.0, -10.0, d));
        c = mix(c, wet, smoothstep(-10.0, -2.5, d));
        /* The wet sand mirrors a little of the sky. */
        float sheen = smoothstep(-9.0, -1.0, d);
        c = mix(c, mix(seaLow, seaHigh, 0.55), sheen * sheen * 0.3);
        /* Under the surface: dark teal sand. */
        c = mix(c, wet * vec3(0.72, 0.98, 0.98), smoothstep(0.0, 3.0, d));
        /* The wash runs up the sand and back; foam gathers at its edge. */
        float wash = sin(seaClock * ${WASH_RATE} + vZ * 0.018);
        float lace1 = texture2D(uFoam, vec2(vX * 0.03, vZ * 0.02)).a;
        float edge = -0.6 + wash * 2.2 + lace1 * 0.9;
        float band = smoothstep(1.8, 0.25, abs(d - edge));
        float lace2 = texture2D(uFoam, vec2(vX * 0.07 + seaClock * 0.012, vZ * 0.05)).a;
        float foam = band * smoothstep(0.16, 0.6, lace2 + 0.32 * smoothstep(0.45, 0.0, abs(d - edge)));
        /* The strip the wash has just run over is darker and glossy. */
        c = mix(c, wet * 1.25, smoothstep(edge + 3.6, edge + 0.4, d) * 0.4);
        /* Foam residue: lace and bubbles left on the wet sand after the wash runs back down the beach. */
        float lace3 = texture2D(uFoam, vec2(vX * 0.31 + 0.17, vZ * 0.27)).a;
        float froth = texture2D(uFoam, vec2(vX * 0.19 + seaClock * 0.004, vZ * 0.17)).a;
        float behind = smoothstep(edge + 0.4, edge - 0.8, d) * smoothstep(edge - 9.5, edge - 1.0, d);
        float residue = behind * (0.58 * smoothstep(0.3, 0.7, lace2) + 0.52 * smoothstep(0.36, 0.76, lace3) + 0.34 * smoothstep(0.42, 0.8, froth));
        c *= seaLight * dim;
        c = mix(c, vec3(0.9, 0.95, 0.96) * dim, clamp(foam + residue, 0.0, 1.0) * 0.93);
        gl_FragColor = vec4(c, smoothstep(-18.0, -12.0, d));
        #include <colorspace_fragment>
      }`,
  });
}
