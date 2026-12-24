import type * as THREE from "three";

type Three = typeof import("three");

/** Metres between one wave and the next, how fast they come in, and how high the big ones stand. */
const SPACING = 34;
const PACE = 7.2;
const TALL = 5.6;
const LEVEL = -3.05;
/** The crest sits here in each wave, 0 at its foot to 1 at the next one's. */
const CREST = 0.42;

const fract = (v: number) => v - Math.floor(v);
const smooth = (a: number, b: number, v: number) => {
  const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/* The same few lines as the shader below, so spray flies from where the water really is. */
const bend = (z: number) => 0.34 * Math.sin(z * 0.0131) + 0.16 * Math.sin(z * 0.031 + 1.7);
const sizeOf = (k: number, z: number) => (0.5 + 0.5 * fract(Math.sin(k * 12.9898) * 43758.5453)) * (0.72 + 0.28 * Math.sin(z * 0.021 + k * 2.3));
const shoal = (d: number) => (0.3 + 0.7 * smooth(170, 48, d)) * (0.1 + 0.9 * smooth(3, 34, d));

const GLSL = /* glsl */ `
uniform float uTime;
varying float vFoam; varying float vLift; varying vec2 vSea;
float seaSize(float k, float z){ return (0.5 + 0.5 * fract(sin(k * 12.9898) * 43758.5453)) * (0.72 + 0.28 * sin(z * 0.021 + k * 2.3)); }
vec3 seaAt(vec2 at, out float foam, out float lift){
  float d = at.x;
  float p = (d + uTime * ${PACE.toFixed(2)}) / ${SPACING.toFixed(1)} + 0.34 * sin(at.y * 0.0131) + 0.16 * sin(at.y * 0.031 + 1.7);
  float k = floor(p); float f = fract(p);
  float big = seaSize(k, at.y);
  float env = (0.3 + 0.7 * (1.0 - smoothstep(48.0, 170.0, d))) * (0.1 + 0.9 * smoothstep(3.0, 34.0, d));
  /* A steep face toward the beach and a long back behind it. */
  float s = smoothstep(0.2, ${CREST.toFixed(2)}, f) * pow(1.0 - smoothstep(${CREST.toFixed(2)}, 1.0, f), 1.5);
  float h = ${TALL.toFixed(1)} * big * env * s;
  float breaking = (1.0 - smoothstep(38.0, 88.0 - 30.0 * big, d)) * smoothstep(0.35, 0.6, big);
  lift = h / ${TALL.toFixed(1)};
  foam = breaking * smoothstep(0.2, 0.34, f) * (1.0 - smoothstep(0.44, 0.92, f)) + 0.8 * (1.0 - smoothstep(4.0, 30.0, d));
  /* The top of a breaking wave throws itself forward over its own face. */
  float curl = breaking * pow(s, 3.0) * 3.4 * big;
  float swash = 0.42 * (1.0 - smoothstep(0.0, 34.0, d)) * (0.5 + 0.5 * sin(uTime * ${((PACE / SPACING) * Math.PI * 2).toFixed(3)} + at.y * 0.03));
  float chop = 0.1 * sin(at.x * 0.9 + uTime * 1.7 + at.y * 0.35) + 0.08 * sin(at.y * 0.8 - uTime * 1.3 + at.x * 0.2);
  return vec3(at.x - curl, h + swash + chop, at.y);
}
`;

/**
 * Surf rolling onto the beach beside the strip. The water is one sheet that follows the bike; the
 * waves belong to the coast, not to the sheet, so they stay put as it goes by. Spray blows off the
 * crests, and every wave that meets a sea stack goes up in a plume.
 */
export function createWaves(T: Three, root: THREE.Object3D, o: { shore: number; foam: THREE.Texture; stacks: { x: number; z: number; r: number; h: number }[]; small: boolean }) {
  const cols: number[] = [];
  for (let d = -5, step = o.small ? 2.4 : 1.5; d < 330; d += step) {
    cols.push(d);
    if (d > 108) step *= 1.12;
  }
  const [near, far, gap] = [170, 820, o.small ? 10 : 6.5];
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
  geo.setAttribute("normal", new T.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  geo.setIndex(idx);
  const [uTime, uAt, uGlow] = [{ value: 0 }, { value: 0 }, { value: 1 }];
  const mat = new T.MeshPhongMaterial({ color: 0xffffff, shininess: 120, specular: 0x8fa4ac, side: T.FrontSide });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uTime, uAt, uGlow, uFoam: { value: o.foam } });
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uAt;\n${GLSL}`)
      .replace(
        "#include <beginnormal_vertex>",
        `vec2 seaP = vec2(position.x, position.z + uAt); float f0; float l0; float f1; float l1;
        vec3 sea = seaAt(seaP, f0, l0); vec3 seaX = seaAt(seaP + vec2(0.7, 0.0), f1, l1); vec3 seaZ = seaAt(seaP + vec2(0.0, 2.0), f1, l1);
        vec3 objectNormal = normalize(cross(seaZ - sea, seaX - sea)); if (objectNormal.y < 0.0) objectNormal = -objectNormal;
        vFoam = f0; vLift = l0; vSea = seaP + vec2(uTime * ${PACE.toFixed(2)}, 0.0);`,
      )
      .replace("#include <begin_vertex>", "vec3 transformed = vec3(sea.x, sea.y, position.z);");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D uFoam; uniform float uGlow; varying float vFoam; varying float vLift; varying vec2 vSea;")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float lace = texture2D(uFoam, vSea * vec2(0.11, 0.075)).a * 0.6 + texture2D(uFoam, vSea.yx * vec2(0.031, 0.043)).a * 0.7;
        float white = clamp(smoothstep(0.95 - vFoam, 1.35 - vFoam, lace + vFoam * 0.42), 0.0, 1.0);
        vec3 water = mix(vec3(0.012, 0.115, 0.19), vec3(0.03, 0.36, 0.38), smoothstep(0.05, 0.62, vLift));
        diffuseColor.rgb *= mix(water, vec3(0.94, 0.97, 0.98), white);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        /* Sun coming through the thin top of a wave. */
        totalEmissiveRadiance += uGlow * (1.0 - white) * vec3(0.02, 0.2, 0.17) * smoothstep(0.34, 0.85, vLift);`,
      );
  };
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "waves";
  mesh.frustumCulled = false;
  mesh.userData.noShade = true;
  mesh.position.set(o.shore, LEVEL, 0);
  root.add(mesh);

  /* ---- spray */
  const N = o.small ? 170 : 420;
  const [at, tone] = [new Float32Array(N * 3).fill(-999), new Float32Array(N * 4)];
  const bits = Array.from({ length: N }, () => ({ vx: 0, vy: 0, vz: 0, life: 0, max: 1 }));
  const mist = new T.BufferGeometry();
  mist.setAttribute("position", new T.BufferAttribute(at, 3));
  mist.setAttribute("color", new T.BufferAttribute(tone, 4));
  const dot = document.createElement("canvas");
  dot.width = dot.height = 32;
  const g = dot.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(16, 16, 1, 16, 16, 15);
    grd.addColorStop(0, "rgba(255,255,255,.9)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 32, 32);
  }
  const dotTex = new T.CanvasTexture(dot);
  const mistMat = new T.PointsMaterial({ map: dotTex, size: 3.4, vertexColors: true, transparent: true, depthWrite: false });
  const points = new T.Points(mist, mistMat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  root.add(points);
  let next = 0;
  const throwUp = (x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number) => {
    Object.assign(bits[next], { vx, vy, vz, life, max: life });
    at.set([x, y, z], next * 3);
    next = (next + 1) % N;
  };
  const met = o.stacks.map(() => -1);
  let last = 0;
  let roar = 0;
  let owed = 0;

  return {
    mesh,
    /** How loud the surf is beside the bike right now, 0 to 1. */
    roar: () => roar,
    set(day: boolean, rain: boolean) {
      mat.color.setHex(day ? (rain ? 0xa7b4ba : 0xffffff) : 0x34435a);
      mat.specular.setHex(day ? (rain ? 0x46525a : 0xcfc2a4) : 0x26344a);
      mistMat.color.setHex(day ? 0xffffff : 0x55657c);
      uGlow.value = day ? (rain ? 0.3 : 1) : 0.05;
    },
    step(z: number, now: number) {
      const dt = Math.min(0.1, Math.max(0, now - last));
      last = now;
      uTime.value = now;
      const snap = Math.round(z / gap) * gap;
      uAt.value = snap;
      mesh.position.z = snap;
      const travel = now * PACE;
      /** How far out the crest of wave `k` is, level with `zz`. */
      const crestAt = (k: number, zz: number) => (k + CREST - bend(zz)) * SPACING - travel;
      const first = Math.ceil((travel + 30) / SPACING - CREST + bend(z));

      owed = Math.min(12, owed + dt * (o.small ? 45 : 130));
      for (; owed >= 1; owed--) {
        const zz = z + 40 - Math.random() * 260;
        const k = first + Math.floor(Math.random() * 3);
        const d = crestAt(k, zz);
        const big = sizeOf(k, zz);
        if (d < 16 || d > 76 - 20 * big || big < 0.45) continue;
        const h = TALL * big * shoal(d);
        /* The wind off the land lifts it back over the wave. */
        throwUp(o.shore + d - 3 * big, LEVEL + h * 0.95, zz, -2 + Math.random() * 6, 1.6 + Math.random() * 4 * big, (Math.random() - 0.5) * 2, 0.7 + Math.random() * 0.6);
      }
      o.stacks.forEach((s, i) => {
        if (s.z > z + 60 || s.z < z - 420) return;
        const d = s.x + s.r * 0.6 - o.shore;
        const k = Math.floor((d + travel) / SPACING + bend(s.z) - CREST);
        if (met[i] === k) return;
        const fresh = met[i] >= 0;
        met[i] = k;
        const big = sizeOf(k + 1, s.z) * shoal(d);
        if (!fresh || big < 0.2) return;
        for (let n = 0; n < (o.small ? 16 : 38); n++) {
          const a = (Math.random() - 0.5) * 2.4;
          const up = (7 + Math.random() * 8.5) * (0.55 + big * 0.7);
          throwUp(s.x + s.r * 0.9 * Math.cos(a), LEVEL + 1.4, s.z + s.r * 1.1 * Math.sin(a), 1 + Math.random() * 3 * Math.cos(a), up, Math.sin(a) * (2 + Math.random() * 3), 1.1 + Math.random() * 0.8);
        }
      });
      bits.forEach((b, i) => {
        if (b.life <= 0) return;
        b.life -= dt;
        b.vy -= 9.8 * dt;
        b.vx *= 1 - 0.6 * dt;
        at[i * 3] += b.vx * dt;
        at[i * 3 + 1] += b.vy * dt;
        at[i * 3 + 2] += b.vz * dt;
        const k = Math.max(0, b.life / b.max);
        tone.set([1, 1, 1, Math.min(1, (1 - k) * 8) * k * 0.62], i * 4);
        if (b.life <= 0) at[i * 3 + 1] = -999;
      });
      mist.attributes.position.needsUpdate = true;
      mist.attributes.color.needsUpdate = true;

      /* Loudest as a big one comes down. */
      let loud = 0;
      for (let k = first - 1; k < first + 2; k++) {
        const d = crestAt(k, z);
        loud = Math.max(loud, sizeOf(k, z) * smooth(80, 34, d) * smooth(2, 24, d));
      }
      roar += (0.25 + 0.75 * loud - roar) * Math.min(1, dt * 2.4);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
      mist.dispose();
      mistMat.dispose();
      dotTex.dispose();
    },
  };
}
