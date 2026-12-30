import type * as THREE from "three";
import { SEA_GLSL } from "./ocean";

type Three = typeof import("three");

const LEVEL = -3.05;
/** Seconds between one small wash up the sand and the next. */
const WASH = 7;
const WASH_RATE = (Math.PI * 2) / WASH;

/*
 * Rolling swells coming in to the shore: a sharp main swell, a longer second one behind it and
 * shorter cross chop on top. The crests are sharp and white; the troughs are wide and dark. Near
 * the sand the swell lies down into a wash up the beach and back. `at.x` is metres out to sea,
 * `at.y` is along the shore.
 */
const GLSL = /* glsl */ `
uniform float uTime;
varying float vEdge; varying float vLift; varying vec2 vSea;
float seaUp(vec2 at){
  float phase = at.x * 0.13 + sin(at.y * 0.022) * 1.1 + uTime * 0.92;
  float peak = pow(max(0.0, sin(phase)) + 1e-4, 1.8) - 0.3;
  float second = pow(max(0.0, sin(phase * 0.53 + at.y * 0.031 + 1.7)) + 1e-4, 2.4) - 0.24;
  float cross = 0.16 * sin(at.x * 0.21 + at.y * 0.061 + uTime * 1.15 + 0.7);
  float chop = 0.06 * sin(at.x * 0.53 - at.y * 0.34 - uTime * 1.7);
  float shoreFade = smoothstep(0.0, 24.0, at.x) * (1.0 - smoothstep(560.0, 780.0, at.x));
  float wash = 0.34 * sin(uTime * ${WASH_RATE.toFixed(3)} + at.y * 0.018) * (1.0 - smoothstep(0.0, 30.0, at.x));
  return (0.86 * peak + 0.42 * second + cross + chop) * shoreFade + wash;
}
`;

/**
 * The breaking water beside the strip. One sheet that follows the bike; the swell belongs to the
 * coast, not to the sheet, so it stays put as the bike goes by. Crests roll in to the shore with
 * white water on top and foam trails on their faces; the shallows near the sand turn turquoise and
 * pick up the warm colour of the beach, and a thin line of foam slides up the sand and back.
 */
export function createWaves(T: Three, root: THREE.Object3D, o: { shore: number; waterline: number; foam: THREE.Texture; small: boolean; sea: Record<string, THREE.IUniform> }) {
  const cols: number[] = [];
  for (let d = -5, step = o.small ? 4 : 2.6; d < 780; d += step) {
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
    /* Both faces: from under water the surface must still hide the sky. */
    side: T.DoubleSide,
    uniforms: { ...o.sea, uTime, uAt, uFoam: { value: o.foam }, uLine: { value: o.waterline } },
    vertexShader: `uniform float uAt; varying vec3 vAt, vN; ${GLSL}
      void main(){
        vec2 p = vec2(position.x, position.z + uAt);
        float h = seaUp(p);
        vN = normalize(vec3((h - seaUp(p + vec2(1.5, 0.0))) / 1.5, 1.0, (h - seaUp(p + vec2(0.0, 1.5))) / 1.5));
        vLift = h; vEdge = p.x; vSea = p;
        vec4 w = modelMatrix * vec4(position.x, h, position.z, 1.0); vAt = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform sampler2D uFoam; uniform float uTime; uniform float uLine; varying float vEdge; varying float vLift; varying vec2 vSea; varying vec3 vAt, vN; ${SEA_GLSL}
      void main(){
        float lace = texture2D(uFoam, vSea * vec2(0.09, 0.05) + vec2(uTime * 0.012, 0.0)).a * 0.6 + texture2D(uFoam, vSea.yx * vec2(0.031, 0.043)).a * 0.6;
        float streak = texture2D(uFoam, vSea * vec2(0.021, 0.026) - vec2(0.0, uTime * 0.02)).a;
        float crest = smoothstep(0.3, 1.0, vLift);
        float trough = smoothstep(0.05, -0.4, vLift);
        /* White water breaks along the crests and trails down their faces. */
        float cap = smoothstep(0.16, 0.52, vLift) * smoothstep(0.2, 0.56, lace + streak * 0.3);
        float trail = smoothstep(0.06, 0.45, vLift) * smoothstep(0.5, 0.86, streak);
        float out0 = vEdge - uLine;
        float line = (1.0 - smoothstep(4.0, 34.0, out0)) * smoothstep(0.24, 0.78, lace + 0.3 * streak);
        float foam = clamp(max(max(cap * 1.15, trail * 0.5), line * 0.95), 0.0, 1.0);
        vec3 c = seaColor(vAt, normalize(vN), foam, vLift * 0.55);
        /* Crests catch the light; troughs sink into deep blue. */
        c *= 1.0 - 0.28 * trough;
        c += vec3(0.04, 0.1, 0.11) * crest * (0.35 + 0.65 * seaDay);
        /* Turquoise shallows over the sand, with the warm sand showing through at the waterline. */
        float shallow = 1.0 - smoothstep(6.0, 46.0, out0);
        vec3 aqua = mix(seaShoal * 1.4, vec3(0.42, 0.72, 0.68), 0.35 + 0.25 * seaDay);
        c = mix(c, aqua, shallow * 0.62 * (0.35 + 0.65 * seaDay));
        c = mix(c, vec3(0.56, 0.46, 0.3) * (0.3 + 0.7 * seaDay), (1.0 - smoothstep(3.0, 15.0, out0)) * 0.32);
        c = mix(c, vec3(0.88, 0.94, 0.95) * (0.42 + 0.58 * seaDay), foam);
        /* From below the sheet is the dark underside of the sea, not the sunny top. */
        if (!gl_FrontFacing) c = seaUnderColor(vAt, foam * 0.7);
        gl_FragColor = vec4(c, 1.0);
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
    roar: () => 0.2 + 0.14 * Math.sin((now * Math.PI * 2) / WASH),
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
