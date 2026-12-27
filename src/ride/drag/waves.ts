import type * as THREE from "three";
import { SEA_GLSL } from "./ocean";

type Three = typeof import("three");

const LEVEL = -3.05;
/** Seconds between one small wash up the sand and the next. */
const WASH = 7;

/* Three long, low swells crossing at different speeds. Nothing breaks: the water just breathes. */
const GLSL = /* glsl */ `
uniform float uTime;
varying float vEdge; varying float vLift; varying vec2 vSea;
float seaUp(vec2 at){
  float h = 0.26 * sin(at.x * 0.115 + at.y * 0.021 + uTime * 0.62)
          + 0.17 * sin(at.x * 0.052 - at.y * 0.083 + uTime * 0.47 + 1.3)
          + 0.07 * sin(at.x * 0.31 + at.y * 0.23 - uTime * 0.95);
  float wash = 0.2 * sin(uTime * ${((Math.PI * 2) / WASH).toFixed(3)} + at.y * 0.017) * (1.0 - smoothstep(0.0, 26.0, at.x));
  return h * (0.25 + 0.75 * smoothstep(2.0, 40.0, at.x)) * (1.0 - smoothstep(230.0, 316.0, at.x)) + wash;
}
`;

/**
 * The calm water beside the strip. One sheet that follows the bike; the swell belongs to the coast,
 * not to the sheet, so it stays put as the bike goes by. A thin line of foam slides up the sand and back.
 */
export function createWaves(T: Three, root: THREE.Object3D, o: { shore: number; foam: THREE.Texture; small: boolean; sea: Record<string, THREE.IUniform> }) {
  const cols: number[] = [];
  for (let d = -5, step = o.small ? 4 : 2.6; d < 330; d += step) {
    cols.push(d);
    if (d > 60) step *= 1.1;
  }
  const [near, far, gap] = [170, 820, o.small ? 14 : 9];
  const rows = Math.round((near + far) / gap);
  const pos = new Float32Array(cols.length * (rows + 1) * 3);
  const idx: number[] = [];
  for (let j = 0; j <= rows; j++)
    cols.forEach((d, i) => {
      pos.set([d, 0, near - j * gap], (j * cols.length + i) * 3);
      if (i && j) {
        const a = j * cols.length + i;
        idx.push(a - cols.length - 1, a, a - 1, a - cols.length - 1, a - cols.length, a);
      }
    });
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setIndex(idx);
  const [uTime, uAt] = [{ value: 0 }, { value: 0 }];
  const mat = new T.ShaderMaterial({
    uniforms: { ...o.sea, uTime, uAt, uFoam: { value: o.foam } },
    vertexShader: `uniform float uAt; varying vec3 vAt, vN; ${GLSL}
      void main(){
        vec2 p = vec2(position.x, position.z + uAt);
        float h = seaUp(p);
        vN = normalize(vec3((h - seaUp(p + vec2(1.5, 0.0))) / 1.5, 1.0, (h - seaUp(p + vec2(0.0, 1.5))) / 1.5));
        vLift = h; vEdge = p.x; vSea = p;
        vec4 w = modelMatrix * vec4(position.x, h, position.z, 1.0); vAt = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D uFoam; uniform float uTime; varying float vEdge; varying float vLift; varying vec2 vSea; varying vec3 vAt, vN; ${SEA_GLSL}
      void main(){
        float lace = texture2D(uFoam, vSea * vec2(0.09, 0.05) + vec2(uTime * 0.012, 0.0)).a * 0.6 + texture2D(uFoam, vSea.yx * vec2(0.031, 0.043)).a * 0.6;
        float line = (1.0 - smoothstep(3.0, 13.0, vEdge)) * smoothstep(0.45, 1.0, lace);
        gl_FragColor = vec4(seaColor(vAt, normalize(vN), line * 0.6, vLift * 0.35), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "waves";
  mesh.frustumCulled = false;
  mesh.userData.noShade = true;
  mesh.position.set(o.shore, LEVEL, 0);
  root.add(mesh);
  let now = 0;
  return {
    /** How far out it goes. */
    wide: cols[cols.length - 1] - 3,
    /** Its two ends beside a rider at `z`. */
    span: (z: number): [number, number] => [Math.round(z / gap) * gap + near - 4, Math.round(z / gap) * gap - rows * gap + near + 4],
    /** How loud the water is beside the bike, 0 to 1: a soft wash that comes and goes. */
    roar: () => 0.16 + 0.12 * Math.sin((now * Math.PI * 2) / WASH),
    step(z: number, t: number) {
      now = t;
      uTime.value = t;
      const snap = Math.round(z / gap) * gap;
      uAt.value = snap;
      mesh.position.z = snap;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
