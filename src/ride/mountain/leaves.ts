import type * as THREE from "three";

type Three = typeof import("three");

/** Metres across and high of the box of air around the rider that has leaves in it. */
const WIDE = 52;
const HIGH = 13;

/**
 * A few leaves drifting down through the redwoods. The graphics card moves them, so they cost one
 * draw: each one falls, sways and tumbles, and comes back at the top on the other side of the box.
 */
export function createLeaves(T: Three, root: THREE.Object3D, small: boolean) {
  const count = small ? 70 : 150;
  const geo = new T.InstancedBufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute([0, 0, -1, 0.42, 0.1, -0.1, -0.42, 0.1, -0.1, 0.42, 0.1, -0.1, 0, 0, 0.95, -0.42, 0.1, -0.1], 3));
  const seed = new Float32Array(count * 4).map(() => Math.random());
  geo.setAttribute("seed", new T.InstancedBufferAttribute(seed, 4));
  geo.instanceCount = count;
  const u = { uTime: { value: 0 }, uAt: { value: new T.Vector3() }, uLight: { value: 1 } };
  const mat = new T.ShaderMaterial({
    uniforms: u,
    side: T.DoubleSide,
    vertexShader: `attribute vec4 seed; uniform float uTime; uniform vec3 uAt; varying vec3 vC; varying float vFace;
      void main(){
        float fall = 0.55 + seed.w * 0.6;
        vec3 box = vec3(${WIDE.toFixed(1)}, ${HIGH.toFixed(1)}, ${WIDE.toFixed(1)});
        vec3 at = seed.xyz * box + vec3(uTime * 0.45 + sin(uTime * 0.9 + seed.x * 40.0) * 0.8, -uTime * fall, sin(uTime * 0.7 + seed.y * 40.0) * 0.9);
        at = uAt - box * vec3(0.5, 0.12, 0.5) + mod(at - uAt, box);
        float a = uTime * (0.9 + seed.z) + seed.y * 30.0; float b = sin(uTime * 1.7 + seed.z * 30.0) * 1.1;
        vec3 p = position * (0.055 + seed.w * 0.05);
        p.yz = mat2(cos(b), -sin(b), sin(b), cos(b)) * p.yz;
        p.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * p.xz;
        vFace = 0.75 + 0.35 * cos(b);
        vC = seed.w < 0.4 ? vec3(0.62, 0.36, 0.1) : seed.w < 0.75 ? vec3(0.74, 0.55, 0.14) : vec3(0.4, 0.46, 0.14);
        gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.0);
      }`,
    fragmentShader: `uniform float uLight; varying vec3 vC; varying float vFace;
      void main(){ gl_FragColor = vec4(vC * vFace * uLight, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "leaves";
  mesh.frustumCulled = false;
  mesh.userData.noShade = true;
  root.add(mesh);
  return {
    /** Rain keeps most of them on the ground. */
    set(day: boolean, rain: boolean) {
      u.uLight.value = day ? (rain ? 0.6 : 0.95) : 0.1;
      geo.instanceCount = rain ? count >> 2 : count;
    },
    step(x: number, y: number, z: number, now: number) {
      u.uAt.value.set(x, y, z);
      u.uTime.value = now;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
