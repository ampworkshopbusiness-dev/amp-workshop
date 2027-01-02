import type * as THREE from "three";
import { FOAM_GLSL, SWELL_GLSL } from "./foam";

type Three = typeof import("three");

/** Meshes with this name stand in the sea and get foam round them. */
export const SEA_ROCK = "sea rock";

/**
 * White water round every rock and island. Each one is cut at sea level to find its real outline, and
 * a band of foam is laid round that, all in one mesh. It rides up and down on the same waves.
 */
export function createRockFoam(T: Three, root: THREE.Object3D, o: { level: number; shore: number; small: boolean; sea: Record<string, THREE.IUniform> }) {
  const pos: number[] = [];
  const out: number[] = [];
  const idx: number[] = [];
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const mid = new T.Vector3();
  root.updateMatrixWorld(true);
  root.traverse((rock) => {
    if (rock.name !== SEA_ROCK || !(rock instanceof T.Mesh)) return;
    const geo = rock.geometry as THREE.BufferGeometry;
    const p = geo.attributes.position;
    const order = geo.index;
    mid.setFromMatrixPosition(rock.matrixWorld);
    /* Where its faces cross the water. */
    const cut: [number, number][] = [];
    for (let i = 0; i < (order ? order.count : p.count); i += 3) {
      [a, b, c].forEach((v, k) => v.fromBufferAttribute(p, order ? order.getX(i + k) : i + k).applyMatrix4(rock.matrixWorld));
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        if (u.y > o.level === v.y > o.level) continue;
        const k = (o.level - u.y) / (v.y - u.y);
        cut.push([u.x + (v.x - u.x) * k - mid.x, u.z + (v.z - u.z) * k - mid.z]);
      }
    }
    if (cut.length < 3) return;
    const ring = cut.map(([x, z]) => ({ x, z, turn: Math.atan2(z, x), r: Math.hypot(x, z) })).sort((m, n) => m.turn - n.turn);
    const size = Math.max(...ring.map((e) => e.r));
    const wide = Math.min(8, 1.6 + size * 0.45);
    const parts = Math.min(ring.length * 2, size > 20 ? 64 : o.small ? 12 : 20);
    const from = pos.length / 3;
    for (let i = 0; i <= parts; i++) {
      const turn = -Math.PI + (i / parts) * Math.PI * 2;
      const at = ring.findIndex((e) => e.turn >= turn);
      const [e, f] = [ring[(Math.max(0, at) + ring.length - 1) % ring.length], ring[Math.max(0, at)]];
      const gap = (f.turn - e.turn + Math.PI * 2) % (Math.PI * 2);
      const r = e.r + (f.r - e.r) * (gap > 1e-4 ? ((turn - e.turn + Math.PI * 2) % (Math.PI * 2)) / gap : 0);
      for (const [k, edge] of [[r * 0.94, 0], [r + wide * 0.4, 0.4], [r + wide, 1]]) {
        pos.push(mid.x + Math.cos(turn) * k, 0, mid.z + Math.sin(turn) * k);
        out.push(edge);
      }
      if (i) for (const k of [0, 1]) {
        const n = from + i * 3 + k;
        idx.push(n - 3, n, n - 2, n, n + 1, n - 2);
      }
    }
  });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("away", new T.Float32BufferAttribute(out, 1));
  geo.setIndex(idx);
  const mat = new T.ShaderMaterial({
    uniforms: { ...o.sea, uShore: { value: o.shore }, uLevel: { value: o.level } },
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    vertexShader: `attribute float away; uniform float uShore, uLevel; varying float vAway; varying vec2 vSea; ${SWELL_GLSL}
      void main(){
        vAway = away;
        vSea = vec2(position.x - seaBend(position.z) - uShore, position.z);
        vec4 w = viewMatrix * vec4(position.x, uLevel + seaUp(vSea), position.z, 1.0);
        gl_Position = projectionMatrix * w;
        /* Drawn a little nearer than it is, so the wave sheet under it never covers it. */
        vec4 near = projectionMatrix * (w * vec4(vec3(1.0 - min(0.3, 1.4 / max(0.1, length(w.xyz)))), 1.0));
        gl_Position.z = near.z / near.w * gl_Position.w;
      }`,
    fragmentShader: `uniform float seaDay, seaUnder; varying float vAway; varying vec2 vSea; ${SWELL_GLSL} ${FOAM_GLSL}
      void main(){
        /* More of it as a wave goes by, and it drains away before the next. */
        vec3 w = swell(vSea);
        float hit = exp(-w.x * w.x * (w.x < 0.0 ? 2.0 : 0.35)) * w.y;
        float much = (0.62 + 0.6 * hit) * (1.0 - smoothstep(0.1, 0.55 + 0.45 * hit, vAway));
        float web = foamWeb(vSea);
        gl_FragColor = vec4(foamColor(web, much, seaDay), foamAt(web, much) * 0.95 * (1.0 - seaUnder));
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "rock foam";
  mesh.frustumCulled = false;
  mesh.userData.noShade = true;
  root.add(mesh);
  return {
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
