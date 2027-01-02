import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Shafts of daylight coming down through the water around the camera. Each belongs to a square of the
 * sea and stays there, so you swim past them. One mesh, and every move is worked out on the graphics card.
 */
export function createSunrays(T: Three, root: THREE.Object3D, o: { sea: number; small: boolean; water: Record<string, THREE.IUniform> }) {
  const across = o.small ? 5 : 7;
  const spots: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < across * across; i++) {
    const [cx, cz] = [(i % across) - (across - 1) / 2, Math.floor(i / across) - (across - 1) / 2];
    for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) spots.push(cx, cz, u, v);
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(new Array((spots.length / 4) * 3).fill(0), 3));
  geo.setAttribute("spot", new T.Float32BufferAttribute(spots, 4));
  geo.setIndex(index);
  const { seaClock, seaSun, seaShoal, seaDir, seaDay, seaLight } = o.water;
  const mat = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    uniforms: { seaClock, seaSun, seaShoal, seaDir, seaDay, seaLight },
    vertexShader: /* glsl */ `
      attribute vec4 spot; uniform float seaClock; uniform vec3 seaDir;
      varying vec2 vRay; varying float vGlow; varying vec3 vRayAt;
      vec3 dice(vec2 p){ return fract(sin(vec3(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)), dot(p, vec2(419.2, 371.9)))) * 43758.5453); }
      void main() {
        const float CELL = 2.7;
        vec2 cell = floor(cameraPosition.xz / CELL) + spot.xy;
        vec3 d = dice(mod(cell, 289.0));
        vec2 top = (cell + 0.5 + (d.xy - 0.5) * 0.9) * CELL + vec2(sin(seaClock * 0.31 + d.z * 6.3), cos(seaClock * 0.27 + d.x * 6.3)) * 0.35;
        /* Water bends the light steeper than it came in. */
        vec3 axis = normalize(vec3(-seaDir.x * 0.5, -1.0, -seaDir.z * 0.5));
        vec3 at = vec3(top.x, ${o.sea.toFixed(2)} + 0.25, top.y) + axis * spot.w * 11.0;
        vec3 side = normalize(cross(axis, at - cameraPosition));
        at += side * spot.z * (0.16 + 0.5 * d.z) * (1.0 + spot.w * 0.9);
        float wink = 0.5 + 0.5 * sin(seaClock * (0.35 + d.x * 0.5) + d.y * 6.3);
        float far = distance(top + axis.xz * 2.0, cameraPosition.xz);
        vGlow = (0.2 + 0.8 * wink * wink) * smoothstep(0.5, 2.0, far) * (1.0 - smoothstep(5.0, 9.0, far));
        vRay = spot.zw; vRayAt = at;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 seaSun, seaShoal; uniform float seaDay, seaLight, seaClock;
      varying vec2 vRay; varying float vGlow; varying vec3 vRayAt;
      void main() {
        float edge = 1.0 - vRay.x * vRay.x;
        float streak = 0.75 + 0.25 * sin(vRay.x * 9.0 + seaClock * 0.8 + vRayAt.x);
        float a = edge * edge * streak * vGlow * exp(-vRay.y * 2.4) * smoothstep(0.0, 0.09, vRay.y) * (1.0 - smoothstep(0.75, 1.0, vRay.y));
        gl_FragColor = vec4(mix(seaShoal, seaSun, 0.45) * a * seaLight * mix(0.12, 0.34, seaDay), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "sunrays";
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  mesh.visible = false;
  mesh.userData.noShade = true;
  root.add(mesh);
  return {
    show: (on: boolean) => void (mesh.visible = on),
    dispose() {
      root.remove(mesh);
      geo.dispose();
      mat.dispose();
    },
  };
}
