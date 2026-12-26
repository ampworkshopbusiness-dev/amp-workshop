import type * as THREE from "three";

type Three = typeof import("three");

/** What burns, drifts or crackles off a boss. */
interface Aura {
  /** Young, then old. */
  from: number;
  to: number;
  /** Bits a second, how long each lives, and how big it is in metres. */
  rate: number;
  life: number;
  size: number;
  /** Metres a second up (or down), and how much of the bike's own speed they keep. */
  rise: number;
  carry: number;
  /** Turns a second round the bike. */
  swirl?: number;
  /** Four-pointed glints instead of soft puffs. */
  glint?: boolean;
  /** Lightning arcs. */
  bolts?: boolean;
  /** Strength of one bit. Soft puffs pile up, so each has to be faint. */
  glow?: number;
  /** How solid it looks against a bright sky, 0 to 1. */
  cover: number;
}

/** In the order of `copy.labs.builder.boss.names`, each to suit its name. */
export const AURAS: Aura[] = [
  /* NightmareNova: a violet star, bits circling it. */
  { from: 0xff8cf5, to: 0x5a1cff, rate: 100, life: 1, size: 0.34, rise: 0.5, carry: 0.8, swirl: 1.1, glint: true, cover: 0.3 },
  /* IronWidow: molten metal, spat out in heavy crimson sparks. */
  { from: 0xffb08a, to: 0xb3001e, rate: 130, life: 0.6, size: 0.2, rise: 1.8, carry: 0.5, glint: true, cover: 0.45 },
  /* ColdSnap: frost falling off it. */
  { from: 0xffffff, to: 0x39b8ff, rate: 110, life: 1.1, size: 0.3, rise: -0.7, carry: 0.55, glint: true, cover: 0.4 },
  /* Voltzilla: a storm with a bike in it. */
  { from: 0xf6ffb0, to: 0x3dff5a, rate: 70, life: 0.45, size: 0.3, rise: 0.6, carry: 0.8, bolts: true, glow: 0.4, cover: 0.5 },
  /* TheLastLap: a champion's gold. */
  { from: 0xfff3c0, to: 0xffa51e, rate: 100, life: 0.95, size: 0.3, rise: 0.9, carry: 0.6, swirl: 0.5, glint: true, cover: 0.4 },
  /* GhostKing: slow green mist that hangs about. */
  { from: 0x8dffc9, to: 0x1fcf8b, rate: 60, life: 1.5, size: 0.85, rise: 0.35, carry: 0.35, glow: 0.11, cover: 0.7 },
  /* RedlineRuin: on fire. */
  { from: 0xffb52e, to: 0xff2a00, rate: 170, life: 0.62, size: 0.55, rise: 2.1, carry: 0.6, glow: 0.26, cover: 0.7 },
];

const COUNT = 200;
const ARCS = 5;
const JOINTS = 5;

/** One aura for the ride. Call `step` every frame with where the boss is, or null to let it die away. */
export function createBossAura(T: Three, scene: THREE.Scene, who: number, still: boolean) {
  const a = AURAS[who % AURAS.length];
  const [young, old] = [new T.Color(a.from), new T.Color(a.to)];
  const at = new Float32Array(COUNT * 3);
  const tint = new Float32Array(COUNT * 4);
  const big = new Float32Array(COUNT);
  const vel = new Float32Array(COUNT * 3);
  const age = new Float32Array(COUNT).fill(9);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(at, 3));
  geo.setAttribute("tint", new T.BufferAttribute(tint, 4));
  geo.setAttribute("big", new T.BufferAttribute(big, 1));
  const mat = new T.ShaderMaterial({
    uniforms: { tall: { value: 600 }, cover: { value: a.cover }, glint: { value: a.glint ? 1 : 0 } },
    vertexShader: `attribute vec4 tint; attribute float big; uniform float tall; varying vec4 v;
      void main() { v = tint; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_PointSize = min(220.0, big * tall * projectionMatrix[1][1] * 0.5 / max(0.4, -p.z)); }`,
    fragmentShader: `uniform float cover; uniform float glint; varying vec4 v;
      void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = length(q);
        float soft = pow(max(0.0, 1.0 - r), 1.6);
        float star = max(0.0, 1.0 - 7.0 * abs(q.x * q.y) - r) + soft * 0.35;
        float k = mix(soft, star, glint) * v.a; if (k < 0.01) discard;
        gl_FragColor = vec4(v.rgb * k, k * cover); 
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
    /* Adds light, and covers a little too, so it still shows in front of a pale sky. */
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
  });
  const bits = new T.Points(geo, mat);
  bits.frustumCulled = false;
  const size = new T.Vector2();
  bits.onBeforeRender = (r) => {
    mat.uniforms.tall.value = r.getDrawingBufferSize(size).y;
  };
  /* A pool of the same light on the ground. */
  const pool = new T.Mesh(
    new T.CircleGeometry(1.7, 32).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({
      uniforms: { hue: { value: old }, power: { value: 0 } },
      vertexShader: "varying vec2 q; void main() { q = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: "uniform vec3 hue; uniform float power; varying vec2 q; void main() { float k = pow(max(0.0, 1.0 - length(q)), 1.5) * power; gl_FragColor = vec4(hue * k, 0.0);\n#include <colorspace_fragment>\n}",
      transparent: true,
      depthWrite: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneFactor,
    }),
  );
  const arcGeo = new T.BufferGeometry();
  const arcs = new Float32Array(ARCS * (JOINTS - 1) * 6);
  arcGeo.setAttribute("position", new T.BufferAttribute(arcs, 3));
  const bolts = a.bolts ? new T.LineSegments(arcGeo, new T.LineBasicMaterial({ color: a.from, transparent: true, opacity: 0.95, depthWrite: false })) : null;
  if (bolts) bolts.frustumCulled = false;
  scene.add(bits, pool);
  if (bolts) scene.add(bolts);
  const c = new T.Color();
  let owed = 0;
  let next = 0;
  let time = 0;
  let strike = 0;
  const any = (n: number) => (Math.random() - 0.5) * 2 * n;

  return {
    /** `yaw` is the way it is heading and `speed` how fast, in metres a second. */
    step(dt: number, boss: { x: number; y: number; z: number; yaw: number; speed: number } | null) {
      time += dt;
      const fx = boss ? Math.sin(boss.yaw) : 0;
      const fz = boss ? -Math.cos(boss.yaw) : 0;
      pool.visible = !!boss;
      if (boss) {
        pool.position.set(boss.x, boss.y + 0.05, boss.z);
        (pool.material as THREE.ShaderMaterial).uniforms.power.value = 0.75 + (still ? 0 : Math.sin(time * 7) * 0.15);
        owed = Math.min(12, owed + a.rate * (still ? 0.3 : 1) * dt);
      }
      for (; boss && owed >= 1; owed--) {
        const i = next++ % COUNT;
        const along = any(0.75);
        const out = any(0.32);
        age[i] = 0;
        at.set([boss.x + fx * along - fz * out, boss.y + 0.15 + Math.random() * 0.95, boss.z + fz * along + fx * out], i * 3);
        const keep = boss.speed * a.carry;
        vel.set([fx * keep + any(0.4), a.rise * (0.6 + Math.random() * 0.7), fz * keep + any(0.4)], i * 3);
      }
      for (let i = 0; i < COUNT; i++) {
        if (age[i] >= a.life) {
          big[i] = 0;
          tint[i * 4 + 3] = 0;
          continue;
        }
        age[i] += dt;
        const k = Math.min(1, age[i] / a.life);
        for (let n = 0; n < 3; n++) at[i * 3 + n] += vel[i * 3 + n] * dt;
        if (a.swirl && boss) {
          const turn = a.swirl * Math.PI * 2 * dt;
          const dx = at[i * 3] - boss.x;
          const dz = at[i * 3 + 2] - boss.z;
          at[i * 3] = boss.x + dx * Math.cos(turn) - dz * Math.sin(turn);
          at[i * 3 + 2] = boss.z + dx * Math.sin(turn) + dz * Math.cos(turn);
        }
        c.copy(young).lerp(old, Math.min(1, k * 1.5));
        tint.set([c.r, c.g, c.b, Math.min(1, k * 8) * (1 - k) * (a.glow ?? 1)], i * 4);
        big[i] = a.size * (0.7 + k * 0.6);
      }
      for (const name of ["position", "tint", "big"]) geo.attributes[name].needsUpdate = true;
      if (!bolts) return;
      bolts.visible = !!boss && !still;
      if (!boss || still) return;
      bolts.position.set(boss.x, boss.y, boss.z);
      strike -= dt;
      if (strike > 0) return;
      strike = 0.06;
      for (let b = 0; b < ARCS; b++) {
        const p = [fx * any(0.7) - fz * any(0.3), 0.3 + Math.random() * 0.8, fz * any(0.7) + fx * any(0.3)];
        const go = [any(0.3), 0.05 + any(0.28), any(0.3)];
        for (let j = 0; j < JOINTS - 1; j++) {
          arcs.set(p, (b * (JOINTS - 1) + j) * 6);
          for (let n = 0; n < 3; n++) p[n] += go[n] + any(0.13);
          arcs.set(p, (b * (JOINTS - 1) + j) * 6 + 3);
        }
      }
      arcGeo.attributes.position.needsUpdate = true;
    },
  };
}
