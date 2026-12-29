import { further } from "../detail";
import type * as THREE from "three";

type Three = typeof import("three");

/**
 * The rest of the city, past the fog: three rows of towers in silhouette, taller in some directions
 * than others, with lit windows, neon edges and red lights on the roofs. One draw for all of them,
 * worked out in the shader, moving with the rider so the city never ends.
 */
export function createSkyline(T: Three, parent: THREE.Object3D, o: { small: boolean; colors: number[] }) {
  const hash = (a: number, b: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const box = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const list: { x: number; z: number; w: number; d: number; h: number; y: number; row: number; neon: number }[] = [];
  /** Where the tall districts stand. */
  const peak = (a: number) => Math.max(0, Math.sin(a * 2 + 0.8)) ** 2 * 0.75 + Math.max(0, Math.sin(a * 5 + 2)) ** 4 * 0.35;
  const rows: [number, number, number, number][] = o.small ? [[440, 54, 40, 90], [600, 60, 60, 190]] : [[430, 84, 34, 80], [560, 96, 50, 170], [760, 104, 70, 300]];
  rows.forEach(([r0, n, low, more], row) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + hash(i, row) * 0.7) / n) * Math.PI * 2;
      const r = r0 + hash(i, row + 9) * 80;
      const w = (r0 * 6.283 * (0.5 + hash(i, row + 3) * 0.75)) / n;
      const h = low * (0.5 + hash(i, row + 5) * 0.8) + more * peak(a) * (0.35 + hash(i, row + 7) * 0.85);
      const at = { x: Math.cos(a) * r, z: Math.sin(a) * r, row, neon: hash(i, row + 13) };
      list.push({ ...at, w, d: w * 0.8, h, y: -40 });
      /* A narrower top, and a mast on the tallest. */
      if (hash(i, row + 17) < 0.55) list.push({ ...at, w: w * 0.62, d: w * 0.5, h: h * (0.16 + hash(i, row + 19) * 0.3), y: h - 40, neon: hash(i, row + 23) });
      if (h > 150) list.push({ ...at, w: 1.6, d: 1.6, h: h * 0.34, y: h * 1.05 - 40, neon: 2 });
    }
  });
  const u = {
    body: { value: new T.Color() },
    haze: { value: new T.Color() },
    foot: { value: new T.Color() },
    night: { value: 1 },
    time: { value: 0 },
  };
  const mat = new T.ShaderMaterial({
    uniforms: u,
    fog: false,
    vertexShader: `attribute vec3 tint; attribute vec4 look; varying vec3 vTint, vAt, vUnit; varying vec4 vLook;
      void main(){ vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vUnit = position; vAt = position * s; vTint = tint; vLook = vec4(look.xyz, instanceMatrix[3].y + vAt.y);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 body, haze, foot; uniform float night, time; varying vec3 vTint, vAt, vUnit; varying vec4 vLook;
      float h2(vec2 p){ p = fract(p * vec2(0.1031, 0.1130) + 0.17); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
      void main(){
        /* look: row, neon, id. */
        float x = abs(vUnit.x) > 0.499 ? vAt.z : vAt.x;
        float edge = abs(vUnit.x) > 0.499 ? abs(vUnit.z) : abs(vUnit.x);
        float deep = vLook.x * 0.24;
        vec3 c = mix(body, haze, deep);
        vec2 cell = vec2(x / 5.2, vAt.y / 4.4);
        vec2 id = floor(cell), f = fract(cell);
        float dim = 0.34 + 0.2 * sin(vLook.z * 40.0);
        float on = step(1.0 - dim * (0.55 + 0.45 * h2(vec2(floor(id.y / 5.0), vLook.z * 91.0))), h2(id + vLook.z * 57.0));
        float pane = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.78);
        /* Too small to draw one by one, they settle into an even glow. */
        float far = smoothstep(0.35, 0.95, max(fwidth(cell.x), fwidth(cell.y)));
        float lit = mix(on * pane, dim * 0.34, far) * step(vLook.y, 1.5);
        float warm = h2(id * 1.7 + vLook.z);
        vec3 lamp = warm < 0.55 ? vec3(1.0, 0.7, 0.38) : warm < 0.8 ? vec3(0.7, 0.86, 1.0) : vTint;
        c += night * lit * lamp * (0.62 - deep * 0.5);
        /* Neon up the corners of some, round the crown of others. */
        float tube = vLook.y < 0.2 ? smoothstep(0.47, 0.485, edge) : vLook.y < 0.36 ? step(0.965, vUnit.y) : vLook.y < 0.46 ? step(abs(vUnit.y - 0.72), 0.008) + step(abs(vUnit.y - 0.8), 0.008) : 0.0;
        c = mix(c, vTint * (1.0 - deep * 0.6), night * tube * 0.9);
        if (vLook.y > 1.5) c += night * vec3(1.0, 0.1, 0.08) * step(0.96, vUnit.y) * (0.45 + 0.55 * step(0.0, sin(time * 2.2 + vLook.z * 30.0))) * 2.0;
        /* Street glow and haze gather at the foot. */
        c = mix(foot, c, smoothstep(-14.0, 74.0 + 40.0 * vLook.x, vLook.w));
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.InstancedMesh(box, mat, list.length);
  /* It stands just past the fog, wherever that is. */
  mesh.scale.setScalar(further());
  const m = new T.Object3D();
  const [tint, look] = [new Float32Array(list.length * 3), new Float32Array(list.length * 4)];
  const c = new T.Color();
  list.forEach((b, i) => {
    m.position.set(b.x, b.y, b.z);
    m.rotation.y = -Math.atan2(b.z, b.x) + (hash(i, 31) - 0.5) * 0.5;
    m.scale.set(b.w, b.h, b.d);
    m.updateMatrix();
    mesh.setMatrixAt(i, m.matrix);
    c.setHex(o.colors[Math.floor(hash(i, 37) * o.colors.length)]).toArray(tint, i * 3);
    look.set([b.row, b.neon, hash(i, 41), 0], i * 4);
  });
  box.setAttribute("tint", new T.InstancedBufferAttribute(tint, 3));
  box.setAttribute("look", new T.InstancedBufferAttribute(look, 4));
  mesh.frustumCulled = false;
  mesh.renderOrder = -6.5;
  mesh.name = "skyline";
  parent.add(mesh);
  return {
    set(day: boolean, rain: boolean, horizon: THREE.Color) {
      u.night.value = day ? 0 : 1;
      u.haze.value.copy(horizon);
      u.foot.value.copy(horizon);
      if (day) u.body.value.setHex(rain ? 0x77838d : 0x6d87a0).lerp(horizon, 0.35);
      else {
        u.body.value.setHex(0x07050f);
        u.haze.value.setHex(0x1d0f33);
        u.foot.value.setHex(rain ? 0x2b1440 : 0x331548);
      }
    },
    step(now: number) {
      u.time.value = now;
    },
    dispose() {
      parent.remove(mesh);
      box.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
