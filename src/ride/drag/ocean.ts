import type * as THREE from "three";
import type { TimeOfDay } from "../../config/rooms";
import { lowSun, sunAt } from "../sunlight";
import { CHOP_GLSL } from "../chop";
import { noiseSheet } from "../terrain";
import { foamSheet } from "./foam";
import { BEND_GLSL } from "./layout";

type Three = typeof import("three");

/** Out to the horizon. */
export const SEA_REACH = 5600;

/**
 * The color of the Pacific, one set of lines for the water by the shore and the open water
 * behind them, so there is no join: turquoise over the shallows, kelp beds, deep blue further out,
 * the sky lying on it, and sun on the ripples.
 */
export const SEA_GLSL = /* glsl */ `${CHOP_GLSL}
uniform sampler2D seaNoise; uniform vec3 seaDeep, seaMid, seaShoal, seaLow, seaHigh, seaSun, seaDir; uniform float seaShore, seaLight, seaDay, seaUnder; uniform vec4 seaHaze;
/* Seen from below: dark water with lighter, moving patches, never the sky. */
vec3 seaUnderColor(vec3 at, float foam){
  vec4 mid = texture2D(seaNoise, at.zx * 0.0043 + seaClock * 0.0009);
  vec2 b = texture2D(seaNoise, at.zx * vec2(0.083, 0.061) + seaClock * vec2(0.026, -0.031)).ab - 0.5;
  vec3 c = seaDeep * 0.3 + seaShoal * (0.08 + 0.2 * mid.g) * seaLight;
  c *= 0.8 + 0.45 * (b.x + 0.5);
  c = mix(c, seaShoal * 1.25, clamp(foam, 0.0, 1.0) * 0.5);
  /* The bright round window straight up, then the water closes in. */
  float off = distance(at.xz, cameraPosition.xz) / max(0.3, at.y - cameraPosition.y);
  c += mix(seaShoal, seaHigh, 0.4) * seaLight * (0.06 + 0.5 * seaDay) * (1.0 - smoothstep(0.5, 1.25, off + b.x * 0.5));
  return mix(c, seaHaze.rgb, smoothstep(0.0, seaHaze.a, distance(at, cameraPosition)));
}
vec3 seaColor(vec3 at, vec3 N, float foam, float lift){
  vec3 to = cameraPosition - at; float far = length(to); vec3 V = to / far;
  float out0 = at.x - seaBend(at.z) - seaShore;
  vec4 big = texture2D(seaNoise, at.xz * 0.00071 + 0.2);
  vec4 mid = texture2D(seaNoise, at.zx * 0.0043 + seaClock * 0.0009);
  float calm = exp(-far / 520.0);
  vec2 a = texture2D(seaNoise, at.xz * vec2(0.021, 0.034) + seaClock * vec2(-0.021, 0.009)).ga - 0.5;
  vec2 b = texture2D(seaNoise, at.zx * vec2(0.083, 0.061) + seaClock * vec2(0.026, -0.031)).ab - 0.5;
  N = normalize(N + vec3(a.x * 0.42 + b.x * 0.36 * calm, 0.0, a.y * 0.42 + b.y * 0.36 * calm) * (0.3 + 0.7 * calm));
  /* Close by, every ripple has a shape of its own. */
  float by = 1.0 - smoothstep(60.0, 140.0, far);
  vec3 chop = far < 140.0 ? chopAt(at.xz, seaClock, far) : vec3(0.0);
  N = normalize(N - vec3(chop.x, 0.0, chop.y));
  float d = out0 + (big.g - 0.5) * 90.0 + (mid.r - 0.5) * 40.0;
  vec3 c = mix(seaShoal, seaMid, smoothstep(24.0, 150.0, d));
  c = mix(c, seaDeep, smoothstep(130.0, 620.0, d));
  /* Kelp beds, brown and flat, a little way out. */
  float kelp = smoothstep(0.6, 0.72, big.b * 0.55 + mid.g * 0.45) * smoothstep(90.0, 150.0, d) * (1.0 - smoothstep(420.0, 640.0, d));
  c = mix(c, vec3(0.05, 0.043, 0.036) * (0.15 + 0.85 * seaDay), kelp * 0.55);
  /* Wind on the water, lighter and darker lanes. */
  c *= 0.84 + 0.34 * mid.b * (1.0 - kelp);
  /* Slow turquoise currents drifting along the coast. */
  if (d < 900.0) {
    float drift = texture2D(seaNoise, at.xz * vec2(0.0031, 0.0012) + seaClock * vec2(0.0011, 0.0032)).g;
    c += seaShoal * 0.3 * smoothstep(0.5, 0.78, drift) * (1.0 - smoothstep(300.0, 900.0, d)) * (1.0 - kelp);
  }
  c = mix(c, seaShoal * 1.1, smoothstep(0.25, 0.8, lift) * 0.55);
  /* Light gets into the top of a ripple and not into the trough. */
  c = mix(c, c * (0.5 + 0.75 * chop.z) + seaShoal * 0.22 * chop.z * chop.z, by);
  c *= seaLight;
  float face = max(0.1 * (1.0 - by) + 0.02, dot(N, V));
  float shine = 0.02 + (0.3 + 0.5 * by) * pow(1.0 - face, 5.0);
  vec3 R = reflect(-V, N);
  c = mix(c, mix(seaLow, seaHigh, smoothstep(0.0, 0.5, abs(R.y))), shine * (1.0 - kelp * 0.5));
  float hot = max(0.0, dot(R, seaDir));
  c += seaSun * (pow(hot, 240.0) * 1.7 * step(0.5, b.x + 0.5) + pow(hot, 22.0) * 0.1);
  /* Glints that wink on and off in a wide path under the sun or the moon. */
  float path = pow(hot, 9.0) * 1.5 * exp(-far / 700.0);
  if (path > 0.004) {
    float wink = texture2D(seaNoise, at.xz * 0.19 + seaClock * vec2(0.05, -0.037)).b * texture2D(seaNoise, at.zx * 0.23 - seaClock * vec2(0.043, 0.031)).a;
    c += seaSun * smoothstep(0.36, 0.5, wink) * path;
  }
  c = mix(c, vec3(0.86, 0.91, 0.93) * seaLight, clamp(foam, 0.0, 1.0));
  /* Under water the distance turns to deep blue water instead of haze. */
  c = mix(c, vec3(0.004, 0.02, 0.05), (1.0 - exp(-far / 3.5)) * seaUnder);
  /* Low banks of sea mist sliding over the water, far out. */
  if (far > 160.0) {
    float mist = smoothstep(0.48, 0.74, texture2D(seaNoise, at.xz * vec2(0.00065, 0.0002) + seaClock * vec2(0.0003, 0.0007)).g) * smoothstep(160.0, 1100.0, far) * (1.0 - seaUnder);
    c = mix(c, seaLow, 0.32 * mist);
  }
  /* Air between here and there, never quite hiding it: the line of the horizon stays blue. */
  return mix(c, seaLow, 0.34 * (1.0 - exp(-far / 3600.0)) * (1.0 - seaUnder));
}`;

export function createOcean(T: Three, root: THREE.Object3D, o: { shore: number; level: number; small: boolean }) {
  const foam = foamSheet(T);
  const uniforms = {
    seaNoise: { value: noiseSheet(T) },
    seaFoam: { value: foam },
    seaDeep: { value: new T.Color() },
    seaMid: { value: new T.Color() },
    seaShoal: { value: new T.Color() },
    seaLow: { value: new T.Color() },
    seaHigh: { value: new T.Color() },
    seaSun: { value: new T.Color() },
    seaDir: { value: new T.Vector3(...sunAt("drag", "day")).normalize() },
    seaShore: { value: 0 },
    seaClock: { value: 0 },
    seaLight: { value: 1 },
    seaDay: { value: 0 },
    /** 1 while the camera is under water. */
    seaUnder: { value: 0 },
    /** The color the water closes into under the surface, and how far off. */
    seaHaze: { value: new T.Vector4(0, 0, 0, 5) },
    /** The stretch the near water covers, which this sheet leaves to them. */
    seaWaves: { value: new T.Vector3() },
    seaWide: { value: 0 },
  };
  /* Rings that grow with distance: detail near, almost nothing far. */
  const [around, rings] = o.small ? [48, 10] : [72, 14];
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j <= rings; j++)
    for (let i = 0; i <= around; i++) {
      const r = j ? 90 * (SEA_REACH / 90) ** ((j - 1) / (rings - 1)) : 0;
      const a = (i / around) * Math.PI * 2;
      pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
      if (i && j) {
        const [p, q] = [j * (around + 1) + i, (j - 1) * (around + 1) + i];
        idx.push(p - 1, q - 1, p, p, q - 1, q);
      }
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const mat = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: "varying vec3 vAt; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vAt = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: `varying vec3 vAt; uniform vec3 seaWaves; uniform float seaWide, seaClock; ${BEND_GLSL} ${SEA_GLSL}
      void main(){
        float d = vAt.x - seaBend(vAt.z) - seaWaves.x;
        if (d < -4.0 || (d < seaWide && vAt.z < seaWaves.y && vAt.z > seaWaves.z)) discard;
        gl_FragColor = vec4(gl_FrontFacing ? seaColor(vAt, vec3(0.0, 1.0, 0.0), 0.0, 0.0) : seaUnderColor(vAt, 0.0), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.userData.cost = "water";
  mesh.name = "ocean";
  mesh.frustumCulled = false;
  mesh.position.y = o.level;
  root.add(mesh);
  return {
    uniforms,
    set(time: TimeOfDay, rain: boolean, low: THREE.Color, high: THREE.Color) {
      const [day, dawn] = [time !== "night", time === "sunrise"];
      const u = uniforms;
      u.seaDeep.value.setHex(day ? (rain ? 0x2a4658 : 0x083566) : 0x040d1a);
      u.seaMid.value.setHex(day ? (rain ? 0x3a5c68 : 0x0e5680) : 0x071828);
      u.seaShoal.value.setHex(day ? (rain ? 0x5b7f80 : 0x35a3a4) : 0x0e2a38);
      u.seaLow.value.copy(low);
      u.seaHigh.value.copy(high);
      u.seaSun.value.setHex(day ? (rain ? 0x000000 : dawn ? 0xffc89e : time === "sunset" ? 0xff9f62 : 0xffe7bd) : 0x3a4a72);
      u.seaLight.value = lowSun(time) ? (dawn ? 0.85 : 0.75) : 1;
      u.seaDir.value.set(...sunAt("drag", time)).normalize();
      u.seaDay.value = day ? 1 : 0;
    },
    /** `waves` is the wave sheet's near and far end, in world z. */
    step(x: number, z: number, now: number, shoreX: number, waves: [number, number]) {
      mesh.position.x = x;
      mesh.position.z = z;
      uniforms.seaClock.value = now;
      uniforms.seaShore.value = shoreX;
      uniforms.seaWaves.value.set(shoreX, waves[0], waves[1]);
    },
    dispose() {
      root.remove(mesh);
      geo.dispose();
      mat.dispose();
      foam.dispose();
    },
  };
}
