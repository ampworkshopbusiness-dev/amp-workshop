import type * as THREE from "three";
import { FOAM_GLSL, seaUpAt, SWELL_GLSL } from "./foam";
import { SEA_GLSL } from "./ocean";

type Three = typeof import("three");

const LEVEL = -3.05;
/** Seconds between one wave and the next. */
const WASH = 6.83;

/**
 * The breaking water beside the strip. One sheet that follows the bike; the swell belongs to the
 * coast, not to the sheet, so it stays put as the bike goes by. Waves break over the shallows: solid
 * white on the front, thinning to lace behind. The water clears to the sand as it gets shallow.
 */
export function createWaves(T: Three, root: THREE.Object3D, o: { shore: number; waterline: number; small: boolean; sea: Record<string, THREE.IUniform> }) {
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
  const uAt = { value: 0 };
  const mat = new T.ShaderMaterial({
    /* Both faces: from under water the surface must still hide the sky. */
    side: T.DoubleSide,
    uniforms: { ...o.sea, uAt, uLine: { value: o.waterline } },
    vertexShader: `uniform float uAt; varying vec3 vAt; varying vec2 vSea; ${SWELL_GLSL}
      void main(){
        vSea = vec2(position.x, position.z + uAt);
        vec4 w = modelMatrix * vec4(position.x + seaBend(vSea.y), seaUp(vSea), position.z, 1.0); vAt = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `uniform float uLine, uAt; varying vec3 vAt; varying vec2 vSea; ${SWELL_GLSL} ${FOAM_GLSL} ${SEA_GLSL}
      void main(){
        if (!gl_FrontFacing) {
          /* From below the sheet is the dark underside of the sea, not the sunny top. Nothing else is worked out:
             down there it covers the whole screen. */
          float froth = smoothstep(0.35, 0.8, texture2D(seaNoise, vSea * 0.021 + vec2(seaClock * 0.004, 0.0)).g);
          /* The day shines through in moving flecks overhead. */
          vec2 flecks = texture2D(seaFoam, vSea * 0.21 + seaClock * vec2(0.03, 0.019)).rg;
          float near = exp(-distance(cameraPosition, vAt) * 0.2);
          gl_FragColor = vec4(seaUnderColor(vAt, froth * 0.4) + seaShoal * smoothstep(0.3, 0.9, flecks.r * 0.6 + flecks.g * 0.5) * near * (0.25 + 1.1 * seaDay) * seaLight, 1.0);
          #include <colorspace_fragment>
          return;
        }
        vec3 w = swell(vSea);
        float h = seaUp(vSea);
        /* A few hundred meters off a wave is thinner than a pixel, so its slope is left out. */
        vec3 N = vec3(0.0, 1.0, 0.0);
        float close = 1.0 - smoothstep(180.0, 300.0, distance(cameraPosition, vAt));
        if (close > 0.0) N = normalize(vec3((h - seaUp(vSea + vec2(0.8, 0.0))) * close, 0.8, (h - seaUp(vSea + vec2(0.0, 0.8))) * close));
        float out0 = vSea.x - uLine;
        /* How much water there is over the sand: the beach, then the shelf. */
        float deep = max(0.0, h + (vSea.x < 28.0 ? out0 / 24.0 : 0.65 + (vSea.x - 28.0) * 0.11));
        vec4 wind = texture2D(seaNoise, vSea * 0.0052 + vec2(seaClock * 0.0012, 0.0));
        /* White water: solid down the front of a broken wave, thinning out behind it. */
        float broke = (1.0 - smoothstep(44.0, 78.0, out0 + 15.0 * sin(w.z * 3.3 + vSea.y * 0.023) + 26.0 * (wind.b - 0.5))) * smoothstep(0.22, 0.6, w.y);
        float much = broke * smoothstep(-1.25, -0.45, w.x) * (w.x < 0.0 ? 1.0 : 1.0 * exp(-w.x * 0.85) * (1.0 - smoothstep(2.0, 3.1, w.x)));
        /* What the last ones left lying on the water. */
        much = max(much, 0.56 * smoothstep(0.3, 0.75, wind.g) * (1.0 - smoothstep(26.0, 84.0, out0)));
        /* Out at sea the wind takes the top off a big one here and there. */
        much = max(much, 0.8 * smoothstep(0.6, 0.78, wind.r) * smoothstep(0.7, 0.95, w.y) * smoothstep(-0.35, 0.0, w.x) * exp(-max(0.0, w.x) * 1.6));
        /* And a line of it where the water meets the sand. */
        much = max(much, 0.95 * (1.0 - smoothstep(0.02, 0.13, deep)));
        /* The sheet ends a little way behind the bike, so its foam thins out before that. */
        much *= 1.0 - smoothstep(95.0, 160.0, vSea.y - uAt);
        float web = much > 0.01 ? foamWeb(vSea) : 0.0;
        float foam = much > 0.01 ? foamAt(web, much) : 0.0;
        float day = 0.3 + 0.7 * seaDay;
        vec3 c = seaColor(vAt, N, 0.0, 0.0);
        /* Light comes through the thin top of a wave as it stands up. */
        float thin = smoothstep(0.3, 1.2, h) * smoothstep(0.02, 0.4, length(N.xz));
        c += seaShoal * vec3(0.5, 0.9, 0.75) * thin * 0.5 * seaLight;
        /* The sand shows through, turning green as the water gets deeper. */
        c = mix(c, seaShoal * 1.15, 0.5 * exp(-deep * 0.55));
        c = mix(c, vec3(0.3, 0.235, 0.14) * day, 0.9 * exp(-deep * 3.2));
        /* Sunlight bent by the ripples, a bright net moving over the sand. */
        if (deep < 9.0) {
          float net = texture2D(seaFoam, vSea * 0.071 + seaClock * vec2(0.021, 0.013)).g * texture2D(seaFoam, vSea.yx * 0.083 - seaClock * vec2(0.017, 0.019)).g;
          c += vec3(0.75, 0.95, 0.8) * smoothstep(0.12, 0.5, net) * 0.34 * exp(-deep * 0.5) * smoothstep(0.05, 0.3, deep) * seaDay * seaLight;
        }
        /* After dark the water itself lights up as a wave stands and breaks. */
        float stir = (1.0 - seaDay) * (1.0 - smoothstep(70.0, 190.0, out0)) * w.y;
        c += vec3(0.01, 0.3, 0.46) * stir * (thin * 0.8 + smoothstep(-1.4, -0.3, w.x) * (1.0 - smoothstep(-0.3, 0.9, w.x)) * 0.5);
        float lit = 0.78 + 0.3 * max(0.0, dot(N, seaDir));
        gl_FragColor = vec4(mix(c, foamColor(web, much, seaDay) * lit, foam * 0.95), 1.0);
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
    /**
     * How high the sheet is drawn, `d` out from the shore line. The swell is only worked out at the sheet's corners and runs flat
     * between them, so a swimmer held up by the exact swell would have the water over their eyes.
     */
    up: (d: number, z: number, clock: number) => {
      let i = 1;
      while (i < cols.length - 1 && cols[i] < d) i++;
      const u = Math.min(1, Math.max(0, (d - cols[i - 1]) / (cols[i] - cols[i - 1])));
      const row = (near - z) / gap;
      const j = Math.floor(row);
      const v = row - j;
      const at = (col: number, r: number) => seaUpAt(cols[col], near - r * gap, clock);
      const [a, c] = [at(i - 1, j), at(i, j + 1)];
      if (u > v) {
        const b = at(i, j);
        return a + u * (b - a) + v * (c - b);
      }
      const b = at(i - 1, j + 1);
      return a + v * (b - a) + u * (c - b);
    },
    /** How loud the water is beside the bike, 0 to 1: a soft wash that comes and goes. */
    roar: () => 0.2 + 0.14 * Math.sin((now * Math.PI * 2) / WASH),
    /** Counts up as each wave comes down on the sand. */
    wave: () => Math.floor(now / WASH),
    step(z: number, t: number) {
      now = t;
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
