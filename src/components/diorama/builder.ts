/** The builder stage: one mythic part turning on a lit plinth. What is not built yet shows as a blueprint. */
import type * as THREE from "three";
import { mythicControllers, mythicMotors, mythicPacks } from "../../data/mythics";
import { FIRST, FLASH, LAST } from "./buildTimes";
import type { Diorama } from "./scenes";

type Three = typeof import("three");
const RED = 0xff3b6b;
const ease = (v: number) => {
  const x = Math.min(1, Math.max(0, v));
  return x * x * (3 - 2 * x);
};

/** `item` is a part id, then what to show: nothing for the finished part, `~40` for 40% of its blueprints, `~build` to put it together. */
export function createBuilder(T: Three, item: string): Diorama {
  const [id, mode = ""] = item.split("~");
  const scene = new T.Scene();
  scene.background = new T.Color(0x07060c);
  scene.fog = new T.Fog(0x07060c, 7, 16);
  const camera = new T.PerspectiveCamera(32, 1.6, 0.05, 40);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  const mat = (hex: number, metal = 0.6, rough = 0.35, glow = 0) =>
    own(new T.MeshStandardMaterial({ color: hex, metalness: metal, roughness: rough, emissive: glow ? hex : 0, emissiveIntensity: glow }));
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D) => {
    const o = new T.Mesh(own(g), m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  /** Lying along z, like a motor in a frame. */
  const can = (r: number, d: number, n = 56, r2 = r) => new T.CylinderGeometry(r, r2, d, n).rotateX(Math.PI / 2);
  const black = mat(0x24272f, 0.55, 0.45);
  const steel = mat(0xc9d0d9, 0.95, 0.22);
  const red = mat(0xc31c48, 0.85, 0.26, 0.12);
  const copper = mat(0xe07a35, 0.85, 0.32, 0.18);
  const orange = mat(0xff7a1a, 0.1, 0.5, 0.12);
  const gold = mat(0xe8b23a, 0.9, 0.25);
  const glow = own(new T.MeshBasicMaterial({ color: RED }));

  const words = (text: string, w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = 512;
    cv.height = Math.round((512 * h) / w);
    const g = cv.getContext("2d");
    if (g) {
      g.fillStyle = "#0b0c10";
      g.fillRect(0, 0, cv.width, cv.height);
      g.strokeStyle = "#ff3b6b";
      g.lineWidth = 8;
      g.strokeRect(12, 12, cv.width - 24, cv.height - 24);
      g.fillStyle = "#fff";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `700 ${Math.round(cv.height * 0.52)}px "Barlow Condensed", system-ui, sans-serif`;
      g.fillText(text, cv.width / 2, cv.height * 0.54, cv.width - 60);
    }
    const map = own(new T.CanvasTexture(cv));
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return own(new T.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.55, roughness: 0.5 }));
  };

  /* ---- the part */
  const part = new T.Group();
  part.position.y = 1.02;
  scene.add(part);
  const cable = (pts: [number, number, number][], r: number, m: THREE.Material) =>
    add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p))), 24, r, 8), m, 0, 0, 0, part);
  const motor = mythicMotors.find((m) => m.id === id);
  const ctrl = mythicControllers.find((c) => c.id === id);
  const pack = mythicPacks.find((b) => b.id === id);
  const spin = new T.Group();
  if (motor) {
    const k = 0.86 + (motor.watts / 80000) * 0.24;
    part.scale.setScalar(k);
    add(can(0.5, 0.56), black, 0, 0, 0, part);
    for (let i = 0; i < 9; i++) add(new T.TorusGeometry(0.52, 0.018, 8, 60), black, 0, 0, -0.24 + i * 0.06, part);
    /* Windows in the front cover, with the windings turning behind them. */
    add(can(0.44, 0.04), mat(0x08090c, 0.2, 0.9), 0, 0, 0.285, part);
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const c = add(box(0.15, 0.062, 0.07), copper, Math.cos(a) * 0.32, Math.sin(a) * 0.32, 0.31, spin);
      c.rotation.z = a;
    }
    add(new T.TorusGeometry(0.44, 0.045, 12, 64), red, 0, 0, 0.32, part);
    add(can(0.19, 0.12, 40), red, 0, 0, 0.32, part);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      add(box(0.27, 0.05, 0.05), red, Math.cos(a) * 0.31, Math.sin(a) * 0.31, 0.36, part).rotation.z = a;
      add(can(0.026, 0.05, 6), steel, Math.cos(a + 0.52) * 0.44, Math.sin(a + 0.52) * 0.44, 0.37, part);
    }
    add(can(0.05, 0.3, 24), steel, 0, 0, 0.46, spin);
    add(can(0.14, 0.035, 36), gold, 0, 0, 0.53, spin);
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * Math.PI * 2;
      add(box(0.045, 0.03, 0.03), gold, Math.cos(a) * 0.155, Math.sin(a) * 0.155, 0.53, spin).rotation.z = a;
    }
    add(can(0.055, 0.05, 6), steel, 0, 0, 0.58, spin);
    add(box(0.34, 0.12, 0.24), black, 0, 0.55, -0.05, part);
    for (const x of [-0.1, 0, 0.1]) cable([[x, 0.58, -0.05], [x * 1.1, 0.72, -0.16], [x * 1.4, 0.7, -0.4], [x * 1.8, 0.42, -0.56]], 0.034, orange);
    add(new T.PlaneGeometry(0.42, 0.17), words(`${motor.watts / 1000} kW`, 0.42, 0.17), 0, 0.02, 0, part).position.set(0, -0.02, -0.29);
    part.children[part.children.length - 1].rotation.y = Math.PI;
    part.add(spin);
  } else if (ctrl) {
    const k = 0.88 + (ctrl.phaseAmps / 3000) * 0.2;
    part.scale.setScalar(k);
    add(box(1.3, 0.24, 0.84), black, 0, -0.1, 0, part);
    for (let i = 0; i < 17; i++) add(box(0.026, 0.22, 0.8), i % 4 === 0 ? red : black, -0.6 + i * 0.075, 0.12, 0, part);
    for (const s of [-1, 1]) add(box(0.05, 0.36, 0.88), red, s * 0.665, -0.04, 0, part);
    add(new T.PlaneGeometry(0.62, 0.19), words(`${ctrl.phaseAmps.toLocaleString("en-US")} A`, 0.62, 0.19), 0, -0.1, 0.425, part);
    for (let i = 0; i < 5; i++) {
      const x = -0.42 + i * 0.21;
      add(can(0.05, 0.1, 6), gold, x, -0.08, -0.46, part);
      cable([[x, -0.08, -0.48], [x, -0.1, -0.66], [x * 1.2, -0.3, -0.82], [x * 1.3, -0.5, -0.84]], 0.045, i < 3 ? orange : i === 3 ? red : black);
    }
    for (const x of [-0.58, 0.58]) for (const z of [-0.34, 0.34]) add(new T.CylinderGeometry(0.03, 0.03, 0.05, 6), steel, x, 0.03, z, part);
    add(box(0.02, 0.02, 0.6), glow, 0.7, 0.05, 0, part);
    add(box(0.02, 0.02, 0.6), glow, -0.7, 0.05, 0, part);
  } else if (pack) {
    const k = 0.86 + (pack.series / 66) * 0.2;
    part.scale.setScalar(k);
    add(box(0.95, 1.05, 0.5), black, 0, 0, 0, part);
    for (const y of [-0.5, 0.5]) add(box(0.99, 0.08, 0.54), red, 0, y, 0, part);
    for (const x of [-0.47, 0.47]) for (const z of [-0.24, 0.24]) add(box(0.06, 1.02, 0.06), red, x, 0, z, part);
    /* A window onto the cells. */
    add(box(0.72, 0.44, 0.02), mat(0x0a0b0f, 0.1, 0.8), 0, -0.2, 0.252, part);
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 7; i++) add(can(0.042, 0.05, 18), i % 2 ? copper : steel, -0.3 + i * 0.1, -0.35 + r * 0.1, 0.265, part);
    const label = words(pack.voltsLabel, 0.62, 0.22);
    add(new T.PlaneGeometry(0.62, 0.22), label, 0, 0.24, 0.255, part);
    add(new T.PlaneGeometry(0.62, 0.22), label, 0, 0.1, -0.255, part).rotation.y = Math.PI;
    add(new T.TorusGeometry(0.2, 0.032, 10, 30, Math.PI), black, 0, 0.55, 0, part);
    add(box(0.18, 0.1, 0.16), gold, 0.32, 0.6, 0, part);
    for (const z of [-0.04, 0.04]) cable([[0.32, 0.63, z], [0.36, 0.8, z], [0.62, 0.76, z * 2], [0.72, 0.4, z * 3]], 0.03, z < 0 ? black : orange);
    for (let i = 0; i < 6; i++) add(box(0.05, 0.02, 0.012), glow, -0.2 + i * 0.08, 0.06, 0.258, part);
  }

  /* ---- a glowing outline until it is built, brighter with every blueprint */
  const pieces = [...part.children];
  const planned = /^\d+$/.test(mode);
  const building = mode === "build";
  const bright = planned ? 0.1 + Number(mode) * 0.0022 : 0.32;
  const plan = own(new T.MeshBasicMaterial({ color: 0x1f8bff, wireframe: true, transparent: true, opacity: bright, depthWrite: false }));
  const asPlan = (o: THREE.Object3D) => o.traverse((m) => ((m as THREE.Mesh).isMesh ? ((m as THREE.Mesh).material = plan) : null));
  if (planned) pieces.forEach(asPlan);
  /* While it goes together, the outline of each piece waits until the real one lands on it. */
  const ghosts = building
    ? pieces.map((o) => {
        const g = o.clone();
        asPlan(g);
        part.add(g);
        return g;
      })
    : [];
  const homes = pieces.map((o) => o.position.clone());
  const turns = pieces.map((o) => o.rotation.clone());
  const from = pieces.map((_, i) => new T.Vector3(Math.sin(i * 2.4) * 2.6, 1.1 + (i % 5) * 0.4, Math.cos(i * 2.4) * 1.9));
  const landAt = pieces.map((_, i) => FIRST + (i / Math.max(1, pieces.length - 1)) * (LAST - FIRST));
  const landed = pieces.map(() => false);
  /* Sparks off every landing, kept in one buffer. */
  const SPARKS = 420;
  const dots = own(new T.BufferGeometry());
  const at = new Float32Array(SPARKS * 3).fill(-50);
  const fly = new Float32Array(SPARKS * 4);
  dots.setAttribute("position", new T.BufferAttribute(at, 3));
  const sparks = new T.Points(dots, own(new T.PointsMaterial({ color: 0xffc27a, size: 0.035, transparent: true, blending: T.AdditiveBlending, depthWrite: false })));
  sparks.frustumCulled = false;
  if (building) scene.add(sparks);
  let nextSpark = 0;
  const burst = (p: THREE.Vector3, n: number, power: number) => {
    for (let k = 0; k < n; k++) {
      const i = nextSpark++ % SPARKS;
      at.set([p.x, p.y, p.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const v = power * (0.4 + Math.random());
      fly.set([Math.cos(a) * v, Math.random() * v * 1.3, Math.sin(a) * v, 0.35 + Math.random() * 0.5], i * 4);
    }
  };
  const spot = new T.Vector3();
  let jolt = 0;
  let flashed = false;
  const wave = add(new T.RingGeometry(0.9, 1, 80).rotateX(-Math.PI / 2), own(new T.MeshBasicMaterial({ color: 0xffd9e4, transparent: true, opacity: 0, side: T.DoubleSide, blending: T.AdditiveBlending, depthWrite: false })), 0, 0.37, 0, scene);

  /* ---- the hall */
  add(new T.CircleGeometry(9, 48).rotateX(-Math.PI / 2), mat(0x0d0c14, 0.3, 0.62), 0, 0, 0, scene);
  add(new T.CylinderGeometry(0.95, 1.05, 0.34, 64), mat(0x14131d, 0.8, 0.3), 0, 0.17, 0, scene);
  const rim = add(new T.TorusGeometry(0.96, 0.016, 8, 90).rotateX(Math.PI / 2), glow, 0, 0.345, 0, scene);
  const rings = [1.35, 1.7].map((r, i) => {
    const m = own(new T.MeshBasicMaterial({ color: i ? 0x7a5cff : RED, transparent: true, opacity: 0.55 - i * 0.2 }));
    return add(new T.TorusGeometry(r, 0.008, 6, 90, Math.PI * 1.55).rotateX(Math.PI / 2), m, 0, 0.02, 0, scene);
  });
  for (let i = 0; i < 9; i++) {
    const a = -2.5 + (i / 8) * 5 - Math.PI / 2;
    const m = own(new T.MeshBasicMaterial({ color: i % 2 ? 0x7a5cff : RED, transparent: true, opacity: 0.5 }));
    add(box(0.05, 3.4, 0.05), m, Math.cos(a) * 5.2, 1.7, Math.sin(a) * 5.2, scene);
  }
  scene.add(new T.HemisphereLight(0xb9c4ff, 0x2a1626, 2));
  const key = new T.SpotLight(0xffffff, 70, 14, 0.5, 0.6, 1.6);
  key.position.set(1.6, 4.6, 3.2);
  key.target = part;
  const left = new T.PointLight(RED, 26, 9, 1.6);
  left.position.set(-2.4, 1.4, 1.2);
  const right = new T.PointLight(0x7a5cff, 26, 9, 1.6);
  right.position.set(2.4, 2.4, -1.4);
  const fill = new T.DirectionalLight(0xffffff, 2.6);
  fill.position.set(-1, 1.2, 3);
  scene.add(key, left, right, fill);

  return {
    scene,
    camera,
    film: true,
    step(dt, time, yaw) {
      /* A build turns so its good side meets the camera at the flash. */
      part.rotation.y = building ? (time - FLASH) * 0.3 + 0.35 - yaw : time * 0.35 - yaw + 0.5;
      part.position.y = 1.02 + Math.sin(time * 1.3) * 0.025;
      spin.rotation.z -= dt * 1.4;
      if (planned) plan.opacity = bright * (mode === "100" ? 0.8 + Math.sin(time * 4) * 0.35 : 1);
      if (building) {
        pieces.forEach((o, i) => {
          const p = Math.min(1, Math.max(0, 1 - (landAt[i] - time) / 0.55));
          o.visible = p > 0;
          ghosts[i].visible = p < 1;
          o.position.copy(homes[i]).addScaledVector(from[i], 1 - p * p * p);
          if (o !== spin) o.rotation.set(turns[i].x + (1 - p) * 3, turns[i].y + (1 - p) * 4, turns[i].z);
          if (p < 1 || landed[i]) return;
          landed[i] = true;
          jolt = 1;
          part.localToWorld(spot.copy(homes[i]));
          burst(spot, 9, 1.5);
        });
        if (time > FLASH && !flashed) {
          flashed = true;
          jolt = 3;
          burst(part.position, 170, 3.4);
        }
        for (let i = 0; i < SPARKS; i++) {
          if (fly[i * 4 + 3] <= 0) continue;
          fly[i * 4 + 3] -= dt;
          fly[i * 4 + 1] -= 4.5 * dt;
          for (let k = 0; k < 3; k++) at[i * 3 + k] = fly[i * 4 + 3] <= 0 ? -50 : at[i * 3 + k] + fly[i * 4 + k] * dt;
        }
        dots.attributes.position.needsUpdate = true;
        jolt *= Math.exp(-dt * 9);
        const flare = Math.max(0, 1 - Math.abs(time - FLASH - 0.08) * (time > FLASH ? 1 : 6));
        left.intensity = 26 + flare * 260 + jolt * 14;
        right.intensity = 26 + flare * 260;
        fill.intensity = 2.6 + flare * 7;
        const out = Math.max(0, time - FLASH);
        wave.scale.setScalar(1 + out * 5);
        (wave.material as THREE.MeshBasicMaterial).opacity = out > 0 ? Math.max(0, 0.9 - out * 0.9) : 0;
      }
      rim.scale.setScalar(1 + Math.sin(time * 2.2) * 0.004);
      rings.forEach((r, i) => (r.rotation.y += dt * (i ? -0.3 : 0.42)));
      if (building) {
        /* Creeps in and round while the pieces land, then falls back for the flash. */
        const near = ease(time / 3.6) * (1 - ease((time - FLASH + 0.35) / 0.8));
        const r = 4.3 - near * 1.55;
        const a = near * 0.55;
        const shake = jolt * 0.012;
        camera.position.set(Math.sin(a) * r + Math.sin(time * 91) * shake, 1.5 - near * 0.2 + Math.sin(time * 73) * shake, Math.cos(a) * r);
        camera.lookAt(0, 0.86 + near * 0.14, 0);
      } else {
        camera.position.set(0, 1.5, 4.3);
        camera.lookAt(0, 0.86, 0);
      }
      return Math.min(1, time * 2.4);
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}
