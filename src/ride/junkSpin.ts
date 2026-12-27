import type * as THREE from "three";
import { TIERS, tierOf, type Tier } from "../config/junkyard";
import type { Prize } from "../lib/junk";
import { itemModel } from "../components/diorama/item";

/**
 * The junkyard spin, drawn in the ride's own renderer.
 *
 * The press crushes the part, its sparks feed a reactor, and the reactor's rings charge one
 * after another in the rarity colors: gray, green, blue, purple, yellow. It stops at the tier
 * that was really rolled and never teases the next one, holds its breath for a beat, and then
 * the reveal is as big as the tier. The part on the stand is the real model off the bike.
 */
type Three = typeof import("three");
export interface SpinSounds {
  press(): void;
  tick(pitch: number): void;
  hush(seconds: number): void;
  reveal(rank: number): void;
}
export type SpinPhase = "idle" | "press" | "roll" | "hush" | "show";

const T_PRESS = 1.5;
const T_BUILD = 0.6;
/** Seconds each ring takes to charge. Rarer rings take longer. */
const CHARGE = [0.7, 0.8, 1, 1.3, 1.8];
const LEDS = 48;
const RANK: Record<Tier, number> = { common: 0, uncommon: 1, rare: 2, epic: 3, legendary: 4 };
const HUSH = [0.35, 0.45, 0.65, 0.9, 1.2];
const SPARKS = 1400;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (t: number) => t * t * (3 - 2 * t);

export function createJunkSpin(T: Three, sounds: SpinSounds, calm: boolean, renderer?: THREE.WebGLRenderer) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x05030c);
  scene.fog = new T.Fog(0x05030c, 16, 46);
  const camera = new T.PerspectiveCamera(46, 1, 0.1, 120);
  const bin: { dispose(): void }[] = [];
  const own = <G extends { dispose(): void }>(g: G): G => (bin.push(g), g);
  const add = <M extends THREE.Object3D>(m: M, x = 0, y = 0, z = 0, to: THREE.Object3D = scene): M => {
    m.position.set(x, y, z);
    to.add(m);
    return m;
  };

  /* ---- soft round light, used for halos and sparks */
  const dot = document.createElement("canvas");
  dot.width = dot.height = 128;
  {
    const g = dot.getContext("2d")!;
    const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    f.addColorStop(0, "rgba(255,255,255,1)");
    f.addColorStop(0.25, "rgba(255,255,255,.5)");
    f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  const soft = own(new T.CanvasTexture(dot));
  const glowMat = (opacity: number) => own(new T.MeshBasicMaterial({ map: soft, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false }));

  /* What the metal reflects: a dark hall with bright panels in it. */
  if (renderer) {
    const hall = new T.Scene();
    hall.background = new T.Color(0x0b0d18);
    const panel = new T.PlaneGeometry(1, 1);
    const sheets = ([[0xffffff, 0, 6, 0, 7, 3, 9], [0x9fd4ff, -7, 1, 2, 2, 7, 5], [0xffb0f0, 7, 1, 1, 2, 7, 4], [0xffffff, 0, 2, 8, 8, 1, 5], [0xffc37a, 3, -4, 4, 5, 1, 2]] as const).map(([c, x, y, z, w, h, k]) => {
      const m = new T.Mesh(panel, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide }));
      m.position.set(x, y, z);
      m.scale.set(w, h, 1);
      m.lookAt(0, 0, 0);
      hall.add(m);
      return m;
    });
    const maker = new T.PMREMGenerator(renderer);
    const env = own(maker.fromScene(hall, 0.03));
    scene.environment = env.texture;
    scene.environmentIntensity = 0.7;
    maker.dispose();
    panel.dispose();
    for (const m of sheets) (m.material as THREE.Material).dispose();
  }

  /** A ring of light, brightest at 0.7 of the way out. */
  const hoop = document.createElement("canvas");
  hoop.width = hoop.height = 256;
  {
    const g = hoop.getContext("2d")!;
    const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, a] of [[0.42, 0], [0.6, 0.2], [0.7, 0.85], [0.8, 0.2], [1, 0]]) f.addColorStop(at, `rgba(255,255,255,${a})`);
    g.fillStyle = f;
    g.fillRect(0, 0, 256, 256);
  }
  const ringGlow = own(new T.CanvasTexture(hoop));

  /* ---- the room */
  const box = own(new T.BoxGeometry(1, 1, 1));
  const steel = own(new T.MeshStandardMaterial({ color: 0x2a2d38, metalness: 0.7, roughness: 0.42 }));
  const dark = own(new T.MeshStandardMaterial({ color: 0x11131b, metalness: 0.4, roughness: 0.6 }));
  const hazard = own(new T.MeshStandardMaterial({ color: 0xf2b705, metalness: 0.2, roughness: 0.55 }));
  const neon = own(new T.MeshBasicMaterial({ color: 0xffffff }));
  const block = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, to: THREE.Object3D = scene) => {
    const b = add(new T.Mesh(box, m), x, y, z, to);
    b.scale.set(w, h, d);
    return b;
  };
  const floor = add(new T.Mesh(own(new T.PlaneGeometry(90, 60)), own(new T.MeshStandardMaterial({ color: 0x14121f, metalness: 0.55, roughness: 0.35 }))), 0, -2.2, -6);
  floor.rotation.x = -Math.PI / 2;
  for (let i = -6; i <= 6; i++) {
    const z = -13 - (i % 2 ? 2 : 0);
    block(dark, 1.4, 14, 1.4, i * 6.2, 4, z);
    /* Strips of light up the pillars, in the color of the moment. */
    for (const s of [-0.5, 0.5]) block(neon, 0.07, 13, 0.07, i * 6.2 + s, 4, z + 0.72);
  }
  /* Rings let into the floor, and a stand that rises under the prize. */
  const inlay = own(new T.MeshBasicMaterial({ transparent: true, opacity: 0.5, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
  for (const r of [2.2, 4.4, 7.4, 11]) {
    const ring = add(new T.Mesh(own(new T.RingGeometry(r, r + 0.05, 96)), inlay), 0, -2.18, 1.2);
    ring.rotation.x = -Math.PI / 2;
  }
  const stand = add(new T.Group(), 0, -6, 2.2);
  add(new T.Mesh(own(new T.CylinderGeometry(1.35, 1.7, 0.8, 64)), steel), 0, 0, 0, stand);
  add(new T.Mesh(own(new T.TorusGeometry(1.37, 0.035, 10, 96).rotateX(Math.PI / 2)), neon), 0, 0.4, 0, stand);
  add(new T.Mesh(own(new T.TorusGeometry(1.62, 0.025, 10, 96).rotateX(Math.PI / 2)), neon), 0, -0.2, 0, stand);
  /* The reactor: five rings of lights, one per rarity, round a glowing core. */
  const reactor = add(new T.Group(), 0, 0.6, 0);
  const unlit = own(new T.MeshStandardMaterial({ color: 0x3a4152, metalness: 0.6, roughness: 0.4 }));
  const rings = TIERS.map((tier, i) => {
    const r = 1.25 + i * 0.52;
    const holder = add(new T.Group(), 0, 0, -i * 0.12, reactor);
    const lay = (m: THREE.Material, size: number) => {
      const lights = new T.InstancedMesh(box, m, LEDS);
      const o = new T.Object3D();
      for (let k = 0; k < LEDS; k++) {
        const a = Math.PI / 2 - (k / LEDS) * Math.PI * 2;
        o.position.set(Math.cos(a) * r, Math.sin(a) * r, size > 1 ? 0.03 : 0);
        o.rotation.z = a;
        o.scale.set(0.2 * size, ((Math.PI * 2 * r) / LEDS) * 0.62 * size, 0.1 * size);
        o.updateMatrix();
        lights.setMatrixAt(k, o.matrix);
      }
      lights.frustumCulled = false;
      holder.add(lights);
      return lights;
    };
    lay(unlit, 1);
    const lit = lay(own(new T.MeshBasicMaterial({ color: tier.color, fog: false })), 1.14);
    lit.count = 0;
    /* A smooth tube of light behind the segments, and the haze it gives off. */
    const tubeMat = own(new T.MeshBasicMaterial({ color: tier.color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    add(new T.Mesh(own(new T.TorusGeometry(r, 0.045, 10, 128)), tubeMat), 0, 0, 0.1, holder);
    const hazeMat = own(new T.MeshBasicMaterial({ map: ringGlow, color: tier.color, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
    add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), hazeMat), 0, 0, 0.06, holder).scale.setScalar((r * 2) / 0.7);
    return { holder, lit, tubeMat, hazeMat };
  });
  /* Arcs that jump from the core to the ring being charged. */
  const ARCS = 4;
  const BENDS = 12;
  const arcAt = new Float32Array(ARCS * BENDS * 6);
  const arcGeo = own(new T.BufferGeometry());
  arcGeo.setAttribute("position", new T.BufferAttribute(arcAt, 3));
  const arcMat = own(new T.LineBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  const arcs = add(new T.LineSegments(arcGeo, arcMat), 0, 0, 0.25, reactor);
  arcs.frustumCulled = false;
  let arcClock = 0;
  const strike = (r: number, lead: number) => {
    for (let a = 0; a < ARCS; a++) {
      const turn = a ? Math.random() * Math.PI * 2 : lead;
      let [px, py, pz] = [Math.cos(turn) * 0.4, Math.sin(turn) * 0.4, 0];
      for (let k = 0; k < BENDS; k++) {
        const f = (k + 1) / BENDS;
        const loose = Math.sin(f * Math.PI) * 0.34;
        const [d, side] = [0.4 + (r - 0.4) * f, (Math.random() - 0.5) * loose];
        const next = [Math.cos(turn) * d - Math.sin(turn) * side, Math.sin(turn) * d + Math.cos(turn) * side, (Math.random() - 0.5) * loose];
        arcAt.set([px, py, pz, ...next], (a * BENDS + k) * 6);
        [px, py, pz] = next;
      }
    }
    arcGeo.attributes.position.needsUpdate = true;
  };
  const core = add(new T.Mesh(own(new T.IcosahedronGeometry(0.62, 2)), own(new T.MeshBasicMaterial({ color: 0xffffff, wireframe: true, fog: false }))), 0, 0, 0.2, reactor);
  const heart = add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), glowMat(0.9)), 0, 0, 0.1, reactor);
  /* The press that closes on the part. */
  const press = new T.Group();
  block(steel, 5, 1.6, 2.6, 0, 0, 0, press);
  block(hazard, 5.06, 0.25, 2.66, 0, -0.62, 0, press);
  block(dark, 1, 8, 1, 0, 4.6, 0, press);
  add(press, 0, 8, 2.6);
  const scrap = add(new T.Mesh(own(new T.TorusKnotGeometry(0.5, 0.2, 60, 8, 2, 5)), hazard), 0, 6, 2.6);

  /* ---- lights */
  const key = add(new T.PointLight(0xffffff, 60, 40, 1.5), 0, 4.5, 6);
  const rim = add(new T.PointLight(0xffffff, 50, 40, 1.5), 0, 0, -4);
  add(new T.HemisphereLight(0x8a90c0, 0x120a20, 0.9));
  /* On the prize alone, so a black part still shows its edges. */
  const spot = add(new T.DirectionalLight(0xffffff, 0), 3, 6, 9);
  const edge = add(new T.DirectionalLight(0xffffff, 0), -6, 3, -4);
  spot.target.position.set(0, 0, 2);
  scene.add(spot.target);
  const halo = add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), glowMat(0)), 0, 0.2, -1.6);
  const spill = add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), glowMat(0.5)), 0, -2.17, 2);
  spill.rotation.x = -Math.PI / 2;
  spill.scale.set(16, 9, 1);

  /* ---- light beams behind the prize */
  const beams = new T.Group();
  const beamMat = own(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
  {
    const g = own(new T.BufferGeometry());
    const pos: number[] = [];
    const col: number[] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const w = 0.07 + (i % 3) * 0.035;
      const r = 13 + (i % 4) * 3;
      pos.push(0, 0, 0, Math.cos(a - w) * r, Math.sin(a - w) * r, 0, Math.cos(a + w) * r, Math.sin(a + w) * r, 0);
      col.push(0.8, 0.8, 0.8, 0, 0, 0, 0, 0, 0);
    }
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    beams.add(new T.Mesh(g, beamMat));
    const back = new T.Mesh(g, beamMat);
    back.scale.setScalar(0.7);
    back.position.z = -0.4;
    beams.add(back);
  }
  add(beams, 0, 0.2, -1.8);
  const waves = [0, 1, 2].map(() => {
    const m = own(new T.MeshBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    return { m, mesh: add(new T.Mesh(own(new T.RingGeometry(0.93, 1, 64)), m), 0, 0.2, 0.4) };
  });

  /* A column of light through the prize, a wave across the floor, and the flash of the moment itself. */
  const fade = document.createElement("canvas");
  fade.width = 4;
  fade.height = 128;
  {
    const g = fade.getContext("2d")!;
    const f = g.createLinearGradient(0, 0, 0, 128);
    f.addColorStop(0, "rgba(255,255,255,0)");
    f.addColorStop(1, "rgba(255,255,255,.9)");
    g.fillStyle = f;
    g.fillRect(0, 0, 4, 128);
  }
  const pillarMat = own(new T.MeshBasicMaterial({ map: own(new T.CanvasTexture(fade)), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.BackSide, fog: false }));
  const pillars = [1.3, 0.85].map((r) => add(new T.Mesh(own(new T.CylinderGeometry(r * 0.8, r, 13, 48, 1, true)), pillarMat), 0, 4.6, 2.2));
  const rollMat = own(new T.MeshBasicMaterial({ map: ringGlow, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  const roller = add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), rollMat), 0, -2.1, 2.2);
  roller.rotation.x = -Math.PI / 2;
  const flashMat = own(new T.MeshBasicMaterial({ map: soft, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, fog: false }));
  const flash = add(new T.Mesh(own(new T.PlaneGeometry(1, 1)), flashMat));
  flash.renderOrder = 10;
  let flare = 0;
  /* Foil that flutters down for the best ones. */
  const FOIL = 170;
  const foil = add(own(new T.InstancedMesh(own(new T.PlaneGeometry(0.11, 0.17)), own(new T.MeshStandardMaterial({ color: 0xffffff, metalness: 0.6, roughness: 0.3, side: T.DoubleSide })), FOIL)));
  foil.frustumCulled = false;
  foil.visible = false;
  const leaf = Array.from({ length: FOIL }, () => ({ x: 0, y: 0, z: 0, spin: 0, fall: 0 }));
  const one = new T.Object3D();
  /** Dust in the light. */
  const MOTES = 150;
  const motes = new Float32Array(MOTES * 3).map((_, i) => (i % 3 === 1 ? Math.random() * 8 - 2 : i % 3 ? Math.random() * 12 - 5 : (Math.random() - 0.5) * 18));
  const moteGeo = own(new T.BufferGeometry());
  moteGeo.setAttribute("position", new T.BufferAttribute(motes, 3));
  const moteMat = own(new T.PointsMaterial({ size: 0.07, map: soft, transparent: true, opacity: 0.7, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  add(new T.Points(moteGeo, moteMat)).frustumCulled = false;

  /* ---- sparks */
  const sp = new Float32Array(SPARKS * 3).fill(-99);
  const sc = new Float32Array(SPARKS * 3);
  const sv = new Float32Array(SPARKS * 3);
  const life = new Float32Array(SPARKS);
  const full = new Float32Array(SPARKS * 3);
  const fall = new Float32Array(SPARKS);
  const sparkGeo = own(new T.BufferGeometry());
  sparkGeo.setAttribute("position", new T.BufferAttribute(sp, 3));
  sparkGeo.setAttribute("color", new T.BufferAttribute(sc, 3));
  const sparks = add(new T.Points(sparkGeo, own(new T.PointsMaterial({ size: 0.17, map: soft, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }))));
  sparks.frustumCulled = false;
  /* Each one drags a tail behind it, as long as it is fast. */
  const tailAt = new Float32Array(SPARKS * 6).fill(-99);
  const tailTint = new Float32Array(SPARKS * 6);
  const tailGeo = own(new T.BufferGeometry());
  tailGeo.setAttribute("position", new T.BufferAttribute(tailAt, 3));
  tailGeo.setAttribute("color", new T.BufferAttribute(tailTint, 3));
  add(new T.LineSegments(tailGeo, own(new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false })))).frustumCulled = false;
  let nextSpark = 0;
  const tint = new T.Color();
  const burst = (n: number, x: number, y: number, z: number, color: string | number, speed: number, up: number, secs: number, drop = 7) => {
    for (let i = 0; i < n; i++) {
      const k = nextSpark++ % SPARKS;
      const a = Math.random() * Math.PI * 2;
      const e = Math.acos(2 * Math.random() - 1);
      const v = speed * (0.35 + Math.random() * 0.65);
      sp.set([x, y, z], k * 3);
      sv.set([Math.sin(e) * Math.cos(a) * v, Math.cos(e) * v + up, Math.sin(e) * Math.sin(a) * v * 0.7], k * 3);
      tint.set(color).lerp(white, Math.random() * 0.45);
      full.set([tint.r, tint.g, tint.b], k * 3);
      life[k] = secs * (0.5 + Math.random() * 0.5);
      fall[k] = drop;
    }
  };
  const white = new T.Color(0xffffff);

  /* ---- the prize, as a thing */
  const stage = add(new T.Group(), 0, 0.2, 2.2);
  const lit = own(new T.MeshStandardMaterial({ metalness: 0.75, roughness: 0.22, emissiveIntensity: 0.35 }));
  const gold = own(new T.MeshStandardMaterial({ color: 0xffd34d, metalness: 0.25, roughness: 0.3, emissive: 0xffb300, emissiveIntensity: 0.42 }));
  const chrome = own(new T.MeshStandardMaterial({ color: 0xdfe4f2, metalness: 0.85, roughness: 0.2, emissive: 0x30344a }));
  const rimGeo = own(new T.TorusGeometry(1, 0.06, 8, 40));
  const pale = own(new T.MeshStandardMaterial({ color: 0xfff0b0, metalness: 0.2, roughness: 0.3, emissive: 0xffd45a, emissiveIntensity: 0.6 }));
  const cyl = own(new T.CylinderGeometry(1, 1, 1, 64));
  /** The real part, fetched while the press comes down. */
  let real: ReturnType<typeof itemModel> | null = null;
  let there = false;
  const fetch = (p: Prize) => {
    real?.dispose();
    real = null;
    there = false;
    if (p.kind === "coins") return;
    const mine = (real = itemModel(T, p.id, "high"));
    void mine.ready.then((ok) => {
      if (real !== mine || !ok) return;
      there = true;
      if (phase === "show" && prize) show(prize);
    }).catch(() => undefined);
  };
  const show = (p: Prize) => {
    stage.clear();
    if (real && there) {
      stage.add(real.root);
      real.root.scale.setScalar((p.kind === "skin" ? 1.75 : 1.5) / real.radius);
      real.root.rotation.y = 0.5;
      stage.rotation.set(0, 0, 0);
      return;
    }
    lit.color.set(tierOf(p.tier).color);
    lit.emissive.set(tierOf(p.tier).color);
    const part = (geo: THREE.BufferGeometry, m: THREE.Material, w: number, h: number, d: number, x = 0, y = 0, z = 0, rx = 0, rz = 0) => {
      const o = add(new T.Mesh(geo, m), x, y, z, stage);
      o.scale.set(w, h, d);
      o.rotation.set(rx, 0, rz);
      return o;
    };
    if (p.kind === "coins") {
      const n = 3 + RANK[p.tier] * 3;
      for (let i = 0; i < n; i++) part(cyl, gold, 0.5, 0.11, 0.5, ((i % 3) - 1) * 0.72, -0.6 + Math.floor(i / 3) * 0.16, i % 3 === 1 ? 0.35 : 0, 0.04 * (i % 2));
      part(cyl, gold, 0.72, 0.14, 0.72, 0, 0.75, 0, Math.PI / 2);
      /* A raised rim and a bolt of lightning, so the big one reads as a coin. */
      for (const s of [-1, 1]) {
        const rim = add(new T.Mesh(rimGeo, pale), 0, 0.75, s * 0.07, stage);
        rim.scale.setScalar(0.66);
        part(box, pale, 0.13, 0.46, 0.03, 0.09, 0.9, s * 0.08, 0, -0.45);
        part(box, pale, 0.13, 0.46, 0.03, -0.09, 0.6, s * 0.08, 0, -0.45);
      }
    } else if (p.kind === "motor") {
      part(cyl, chrome, 1.05, 0.5, 1.05, 0, 0, 0, Math.PI / 2);
      part(cyl, lit, 0.92, 0.62, 0.92, 0, 0, 0, Math.PI / 2);
      part(cyl, chrome, 0.22, 1.4, 0.22, 0, 0, 0, Math.PI / 2);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        part(box, dark, 0.34, 0.09, 0.66, Math.cos(a) * 0.6, Math.sin(a) * 0.6, 0, 0, a);
      }
    } else if (p.kind === "battery") {
      part(box, dark, 1.15, 1.7, 0.66);
      for (const y of [-0.55, 0, 0.55]) part(box, lit, 1.2, 0.2, 0.71, 0, y);
      part(box, chrome, 0.62, 0.12, 0.2, 0, 1.02);
      for (const x of [-0.26, 0.26]) part(box, chrome, 0.1, 0.22, 0.2, x, 0.92);
    } else if (p.kind === "controller") {
      part(box, lit, 1.9, 0.5, 1.15);
      for (let i = 0; i < 11; i++) part(box, chrome, 0.07, 0.24, 1.15, -0.85 + i * 0.17, 0.36);
      for (let i = 0; i < 5; i++) part(cyl, i % 2 ? gold : dark, 0.07, 0.6, 0.07, -0.6 + i * 0.3, -0.05, 0.8, Math.PI / 2);
    } else {
      part(cyl, lit, 0.55, 1.3, 0.55, 0, -0.15);
      part(cyl, chrome, 0.5, 0.14, 0.5, 0, 0.57);
      part(cyl, dark, 0.2, 0.3, 0.2, 0, 0.78);
      part(cyl, chrome, 0.57, 0.08, 0.57, 0, -0.78);
    }
    stage.rotation.set(0.25, 0, 0);
  };

  let phase: SpinPhase = "idle";
  let rush = 1;
  let t = 0;
  let prize: Prize | null = null;
  let ring = 0;
  let lastTick = 0;
  let shake = 0;
  let pressed = false;
  let volley = 0;
  const light = new T.Color(TIERS[0].color);
  const want = new T.Color();
  const look = new T.Vector3();
  const eye = new T.Vector3();
  const seat = new T.Vector3();
  const aim = new T.Vector3();
  let cut = true;

  const go = (p: SpinPhase) => {
    phase = p;
    t = 0;
  };
  const reveal = () => {
    if (!prize) return;
    const rank = RANK[prize.tier];
    const { color } = tierOf(prize.tier);
    go("show");
    show(prize);
    core.visible = heart.visible = false;
    rings.forEach((r, i) => (r.lit.count = i <= rank ? LEDS : 0));
    sounds.reveal(rank);
    shake = calm ? 0 : 0.12 + rank * 0.13;
    burst(calm ? 40 : 160 + rank * 200, 0, 0.2, 2, color, 5 + rank * 2.2, 1.5, 1.3 + rank * 0.35);
    volley = 0;
    boomed = false;
    flare = calm ? 0 : 0.5 + rank * 0.07;
    foil.visible = rank >= 3 && !calm;
    leaf.forEach((l, i) => {
      Object.assign(l, { x: (Math.random() - 0.5) * 9, y: 4.5 + Math.random() * 7, z: 0.2 + Math.random() * 4.5, spin: Math.random() * 6, fall: 0.9 + Math.random() * 0.9 });
      foil.setColorAt(i, tint.set(rank === 4 && i % 3 ? "#ffd34d" : i % 2 ? color : "#ffffff"));
    });
    if (foil.instanceColor) foil.instanceColor.needsUpdate = true;
  };
  let boomed = false;

  return {
    scene,
    camera,
    get phase() {
      return phase;
    },
    get prize() {
      return prize;
    },
    /** Each tap runs the show quicker, up to six times. What it lands on was settled before it began. */
    hurry() {
      rush = Math.min(6, rush + 1.5);
    },
    start(p: Prize) {
      rush = 1;
      prize = p;
      cut = true;
      flare = 0;
      foil.visible = false;
      ring = 0;
      lastTick = 0;
      for (const r of rings) r.lit.count = 0;
      core.visible = heart.visible = true;
      pressed = false;
      stage.clear();
      scrap.visible = true;
      press.visible = true;
      light.set(0xff7a2f);
      go("press");
      fetch(p);
      if (calm) reveal();
    },
    skip() {
      if (phase !== "idle" && phase !== "show") {
        press.visible = scrap.visible = false;
        reveal();
      }
    },
    stop() {
      go("idle");
    },
    /** Moves everything on by `dt` seconds. `aspect` is the canvas's width over its height. */
    step(dt: number, aspect: number) {
      if (phase === "idle" || !prize) return;
      if (phase !== "show") dt *= rush;
      t += dt;
      const rank = RANK[prize.tier];
      /* A phone held upright sees a narrow slice, so it stands further back. */
      const back = clamp(1.25 / aspect, 1, 1.75);
      let fov = 46;
      if (phase === "press") {
        const k = clamp(t / 0.95);
        scrap.position.y = k < 0.62 ? 6 - 6.6 * (k / 0.62) ** 2 : -0.6;
        scrap.rotation.set(t * 5, t * 3, 0);
        press.position.y = k < 0.7 ? 8 : 8 - 7.6 * ((k - 0.7) / 0.3) ** 3;
        if (k >= 1 && !pressed) {
          pressed = true;
          scrap.visible = false;
          shake = 0.55;
          sounds.press();
          burst(260, 0, -0.6, 3, 0xff8a2f, 9, 2, 0.9, 14);
        }
        if (pressed) press.position.y = 0.4 + smooth(clamp((t - 0.95) / 0.5)) * 9;
        want.set(0xff7a2f);
        const p = smooth(clamp(t / T_PRESS));
        eye.set(-8.5 + p * 3, 4.6 - p * 1.6, 11.5 - p * 1.5).multiplyScalar(back);
        look.set(0, 0.6 - p * 0.4, 1);
        if (t >= T_PRESS) {
          press.visible = false;
          go("roll");
        }
      } else if (phase === "roll") {
        /* One ring at a time, each in its own color, up to the tier that was rolled. */
        const k = clamp((t - (ring ? 0 : T_BUILD)) / CHARGE[ring]);
        const n = Math.floor(LEDS * k ** (1.5 + ring * 0.15));
        rings[ring].lit.count = n;
        if (Math.floor(n / 4) !== lastTick) {
          lastTick = Math.floor(n / 4);
          sounds.tick((ring + k) / 5);
          const a = Math.PI / 2 - (n / LEDS) * Math.PI * 2;
          const r = 1.25 + ring * 0.52;
          burst(6, Math.cos(a) * r, 0.6 + Math.sin(a) * r, 0.3, TIERS[ring].color, 2.4, 0.4, 0.5);
        }
        want.set(TIERS[ring].color);
        const total = (ring + k) / 5;
        eye.set(Math.sin(t * 0.8 + ring) * 1.6 * (1 - k), 0.9 + (1 - k) * 0.6, 9.4 - total * 2.2 - k * 0.7).multiplyScalar(back);
        look.set(0, 0.5, 0);
        fov = 48 - k * 5;
        if (k >= 1) {
          shake = calm ? 0 : 0.12 + ring * 0.09;
          burst(50 + ring * 45, 0, 0.6, 0.4, TIERS[ring].color, 5 + ring, 0.6, 0.8);
          lastTick = 0;
          if (ring === rank) {
            sounds.hush(HUSH[rank]);
            go("hush");
          } else {
            ring++;
            t = 0;
          }
        }
      } else if (phase === "hush") {
        /* A held breath: the room dims and the core pulls everything in. */
        const k = clamp(t / HUSH[rank]);
        want.set(tierOf(prize.tier).color).multiplyScalar(0.35 + k * 0.4);
        eye.set(0, 0.7, 7 - k * 1.6).multiplyScalar(back);
        look.set(0, 0.5, 0);
        fov = 43 - k * 6;
        if (Math.random() < 0.5) burst(2 + rank, (Math.random() - 0.5) * 5, -1.7, 1, tierOf(prize.tier).color, 0.5, 2.6 + rank, 0.7, 0);
        if (k >= 1) reveal();
      } else {
        const { color } = tierOf(prize.tier);
        want.set(color);
        const pop = 1 + Math.exp(-t * 5) * Math.sin(t * 16) * 0.5;
        const grow = clamp(t / 0.25) * pop * (0.95 + rank * 0.05);
        stage.scale.setScalar(Math.max(0.001, grow));
        stage.rotation.y = t * (0.9 + 5 * Math.exp(-t * 1.6));
        stage.position.y = 0.45 + Math.sin(t * 1.7) * 0.09;
        /* A held moment for the good ones: everything hangs in the air, then goes. */
        if (rank >= 2 && !calm && !boomed && t > 0.5) {
          boomed = true;
          flare = 0.25 + rank * 0.05;
          shake = 0.1 + rank * 0.08;
          burst(120 + rank * 70, 0, 0.3, 2, color, 9 + rank * 1.6, 2.5, 1.4, 5);
        }
        /* Whips past the prize, then settles into a slow orbit. */
        const w = 1 - Math.exp(-t * 2.2);
        const swing = calm ? 0 : (1 - w) * 2.2 + Math.sin(t * 0.35) * 0.28;
        const r = (5.4 + (1 - w) * 2.4) * back;
        eye.set(Math.sin(swing) * r, 0.9 + (1 - w) * 2, 2.2 + Math.cos(swing) * r);
        look.set(0, 0.35, 1.6);
        fov = 46 - (1 - w) * 12;
        if (rank >= 2 && !calm && t > 0.5 && volley < rank * 2 && t > 0.5 + volley * 0.42) {
          volley++;
          const hue = rank === 4 ? TIERS[volley % 5].color : color;
          burst(110, (Math.random() - 0.5) * 9, 1.4 + Math.random() * 2.4, -0.5, hue, 5, 1, 1.3, 4);
        }
        if (rank === 4 && Math.random() < 0.7) burst(2, (Math.random() - 0.5) * 11, 5, 0.5, "#ffc62e", 0.6, -1, 2.4, 1.5);
      }

      /* ---- light, beams, waves */
      const slow = phase === "show" && rank >= 2 && !calm && t > 0.09 && t < 0.5 ? 0.14 : 1;
      light.lerp(want, 1 - Math.exp(-dt * (phase === "roll" ? 14 : 6)));
      neon.color.copy(light).lerp(white, 0.12);
      key.color.copy(light).lerp(white, 0.35);
      rim.color.copy(light);
      const showing = phase === "show";
      const power = showing ? 0.8 + rank * 0.08 : phase === "hush" ? 0.35 : 0.8;
      key.intensity = 55 * power;
      rim.intensity = 60 * power;
      const hm = halo.material as THREE.MeshBasicMaterial;
      hm.color.copy(light);
      hm.opacity += ((showing ? 0.34 + rank * 0.03 : 0.18) - hm.opacity) * Math.min(1, dt * 8);
      halo.scale.setScalar(showing ? 9 + rank * 2.4 + Math.sin(t * 2) * 0.5 : 11);
      (spill.material as THREE.MeshBasicMaterial).color.copy(light);
      beamMat.color.copy(light);
      beamMat.opacity = showing ? clamp(t * 4) * (0.12 + rank * 0.05) : 0;
      beams.children[0].rotation.z += dt * 0.22;
      beams.children[1].rotation.z -= dt * 0.34;
      waves.forEach((v, i) => {
        const k = showing && i <= rank ? clamp((t - i * 0.14) / 0.75) : 0;
        v.m.opacity = k > 0 && k < 1 ? (1 - k) * 0.8 : 0;
        v.m.color.copy(light);
        v.mesh.scale.setScalar(0.5 + k * (8 + rank * 2));
      });
      spot.intensity = showing ? 4.2 : 0;
      edge.intensity = showing ? 4 : 0;
      edge.color.copy(light);
      inlay.color.copy(light);
      inlay.opacity = 0.35 + 0.2 * Math.sin(t * 3);
      moteMat.color.copy(light).lerp(white, 0.35);
      for (let i = 0; i < MOTES; i++) {
        motes[i * 3] += Math.sin(t * 0.4 + i) * dt * 0.09;
        motes[i * 3 + 1] += dt * (phase === "hush" ? 1.6 : 0.16);
        if (motes[i * 3 + 1] > 6) motes[i * 3 + 1] = -2;
      }
      moteGeo.attributes.position.needsUpdate = true;
      stand.position.y = showing ? -6 + 4.1 * smooth(clamp(t / 0.35)) : -6;
      pillarMat.color.copy(light);
      pillarMat.opacity = showing && rank >= 1 ? clamp(t * 5) * (0.05 + rank * 0.035) * (1 + 0.15 * Math.sin(t * 5)) : 0;
      pillars.forEach((p, i) => (p.rotation.y += dt * (i ? -0.5 : 0.4)));
      const roll = showing ? clamp(t / (1.1 + rank * 0.12)) : 0;
      rollMat.color.copy(light);
      rollMat.opacity = roll > 0 && roll < 1 ? (1 - roll) ** 1.5 : 0;
      roller.scale.setScalar(2 + (1 - (1 - roll) ** 2.4) * (20 + rank * 5));
      flare *= Math.exp(-dt * 6);
      flashMat.color.copy(light).lerp(white, 0.5);
      flashMat.opacity = flare;
      if (foil.visible) {
        leaf.forEach((l, i) => {
          l.y -= l.fall * dt;
          if (l.y < -2.1) l.y = 6 + Math.random() * 2;
          one.position.set(l.x + Math.sin(t * 1.3 + l.spin) * 0.4, l.y, l.z);
          one.rotation.set(t * 2.2 + l.spin, t * 1.4 + l.spin * 2, l.spin);
          one.updateMatrix();
          foil.setMatrixAt(i, one.matrix);
        });
        foil.instanceMatrix.needsUpdate = true;
      }
      /* The ring being filled spits arcs, more of them the rarer it is. */
      const sparking = phase === "roll" && !calm;
      arcs.visible = sparking || phase === "hush";
      arcMat.color.copy(light).lerp(white, 0.55);
      arcClock -= dt;
      if (arcs.visible && arcClock <= 0) {
        arcClock = 0.05;
        strike(phase === "hush" ? 1.25 + rank * 0.52 : 1.25 + ring * 0.52, Math.PI / 2 - (rings[ring].lit.count / LEDS) * Math.PI * 2);
        arcMat.opacity = Math.random() < 0.28 ? 0.12 : 0.5 + ring * 0.1;
      }
      const speed = phase === "roll" ? 1 + ring * 0.7 : showing ? 0.5 : 0.25;
      rings.forEach((r, i) => {
        r.holder.rotation.z += dt * speed * (i % 2 ? -0.28 : 0.22);
        const size = showing ? 1 + smooth(clamp(t / 0.6)) * 0.45 : phase === "hush" ? 1 - smooth(clamp(t / HUSH[rank])) * 0.16 : 1;
        r.holder.scale.setScalar(size);
        const filled = r.lit.count / LEDS;
        r.tubeMat.opacity = filled * 0.85;
        r.hazeMat.opacity = filled * (i === ring && phase === "roll" ? 0.5 : 0.26) * (1 + 0.2 * Math.sin(t * 7 + i));
      });
      reactor.visible = phase !== "press";
      core.rotation.set(core.rotation.x + dt * speed, core.rotation.y + dt * speed * 1.6, 0);
      core.scale.setScalar(phase === "hush" ? 1 - clamp(t / HUSH[rank]) * 0.75 : 1 + Math.sin(t * 9) * 0.05);
      (core.material as THREE.MeshBasicMaterial).color.copy(light).lerp(white, 0.4);
      (heart.material as THREE.MeshBasicMaterial).color.copy(light);
      heart.scale.setScalar(phase === "hush" ? 3.4 - clamp(t / HUSH[rank]) * 2 : 3 + ring * 0.5);

      for (let i = 0; i < SPARKS; i++) {
        if (life[i] <= 0) continue;
        life[i] -= dt * slow;
        const j = i * 3;
        if (life[i] <= 0) {
          sp[j + 1] = -99;
          tailAt.fill(-99, i * 6, i * 6 + 6);
          continue;
        }
        const drag = Math.exp(-dt * slow * 1.5);
        sv[j] *= drag;
        sv[j + 1] = sv[j + 1] * drag - fall[i] * dt * slow;
        sv[j + 2] *= drag;
        for (let a = 0; a < 3; a++) sp[j + a] += sv[j + a] * dt * slow;
        if (sp[j + 1] < -2.1) {
          sp[j + 1] = -2.1;
          sv[j + 1] *= -0.35;
        }
        const f = Math.min(1, life[i] * 2.4);
        for (let a = 0; a < 3; a++) {
          sc[j + a] = full[j + a] * f;
          tailAt[i * 6 + a] = sp[j + a];
          tailAt[i * 6 + 3 + a] = sp[j + a] - sv[j + a] * 0.05;
          tailTint[i * 6 + a] = full[j + a] * f;
          tailTint[i * 6 + 3 + a] = 0;
        }
      }
      sparkGeo.attributes.position.needsUpdate = true;
      sparkGeo.attributes.color.needsUpdate = true;
      tailGeo.attributes.position.needsUpdate = true;
      tailGeo.attributes.color.needsUpdate = true;

      shake *= Math.exp(-dt * 5);
      camera.aspect = aspect;
      camera.fov = fov;
      camera.updateProjectionMatrix();
      /* The camera glides from one shot to the next. */
      const glide = cut ? 1 : 1 - Math.exp(-dt * (phase === "show" ? 7 : 11));
      cut = false;
      seat.lerp(eye, glide);
      aim.lerp(look, glide);
      camera.position.copy(seat);
      if (!calm) {
        camera.position.x += Math.sin(t * 61) * shake * 0.5;
        camera.position.y += Math.sin(t * 73 + 1) * shake * 0.5;
      }
      camera.lookAt(aim);
      flash.position.copy(camera.position).lerp(aim, 0.3);
      flash.quaternion.copy(camera.quaternion);
      flash.scale.setScalar(camera.position.distanceTo(aim) * 1.1 * Math.max(1, aspect));
    },
    dispose() {
      real?.dispose();
      for (const d of bin) d.dispose();
      scene.clear();
    },
  };
}
export type JunkSpin = ReturnType<typeof createJunkSpin>;
