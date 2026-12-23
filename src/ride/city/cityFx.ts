import type * as THREE from "three";
import { POWERS, POWER_SPOTS, type Powerups } from "./powerups";
import type { Daily } from "./daily";

const SEEN = 180;
const BITS = 260;

/** Power-up capsules, today's camera and hidden item, and the burst when a gold statue breaks. */
export function createCityFx(T: typeof import("three"), parent: THREE.Object3D) {
  const root = new T.Group();
  parent.add(root);
  const bin: { dispose(): void }[] = [];
  const own = <G extends { dispose(): void }>(g: G): G => (bin.push(g), g);

  /* Each boost: a glass ball with its symbol inside, readable from down the street. */
  const ball = own(new T.SphereGeometry(1.05, 20, 14));
  const plate = own(new T.PlaneGeometry(1.35, 1.35));
  /* The shell has cells and seams like a battery casing, and two rings turning round it. */
  const skin = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const g = c.getContext("2d");
    if (g) {
      g.fillStyle = "#6d6d6d";
      g.fillRect(0, 0, 512, 256);
      for (let row = 0; row < 9; row++)
        for (let k = 0; k < 17; k++) {
          const [x, y] = [k * 32 + (row % 2) * 16, row * 30 + 8];
          g.beginPath();
          for (let a = 0; a < 6; a++) g.lineTo(x + Math.cos((a * Math.PI) / 3 + 0.52) * 17, y + Math.sin((a * Math.PI) / 3 + 0.52) * 17);
          g.closePath();
          const lit = (row * 7 + k * 5) % 6 === 0;
          g.fillStyle = lit ? "#ffffff" : "#8f8f8f";
          g.globalAlpha = lit ? 0.75 : 0.35;
          g.fill();
          g.globalAlpha = 1;
          g.strokeStyle = "#f4f4f4";
          g.lineWidth = 2.4;
          g.stroke();
        }
    }
    const t = own(new T.CanvasTexture(c));
    t.wrapS = T.RepeatWrapping;
    return t;
  })();
  const hoop = own(new T.TorusGeometry(1.24, 0.05, 6, 40));
  const symbol = (id: string, css: string) => {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const g = c.getContext("2d")!;
    g.fillStyle = "#fff";
    g.strokeStyle = "#07070e";
    g.lineWidth = 12;
    g.lineJoin = "round";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const path = (pts: number[][]) => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.stroke();
      g.fill();
    };
    if (id === "gold") {
      g.fillStyle = css;
      path([[20, 104], [30, 66], [54, 60], [68, 38], [108, 38], [122, 60], [142, 68], [144, 104]]);
      g.fillStyle = "#07070e";
      for (const x of [50, 114]) {
        g.beginPath();
        g.arc(x, 106, 15, 0, 7);
        g.fill();
      }
    } else if (id === "torque") path([[92, 10], [38, 88], [74, 88], [62, 150], [122, 66], [84, 66]]);
    else if (id === "speed") for (const x of [0, 46]) path([[24 + x, 34], [70 + x, 80], [24 + x, 126], [46 + x, 126], [92 + x, 80], [46 + x, 34]]);
    else {
      g.font = "900 84px Inter, system-ui, sans-serif";
      g.fillStyle = css;
      g.strokeText("2x", 80, 84);
      g.fillText("2x", 80, 84);
    }
    const t = own(new T.CanvasTexture(c));
    t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  const kinds = POWERS.map((p, k) => {
    const n = POWER_SPOTS.filter((s) => s.kind === k).length;
    const shell = own(new T.InstancedMesh(ball, own(new T.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveMap: skin, map: skin, emissiveIntensity: 0.95, transparent: true, opacity: 0.5, roughness: 0.1, metalness: 0.1, depthWrite: false })), n));
    const face = own(new T.InstancedMesh(plate, own(new T.MeshBasicMaterial({ map: symbol(p.id, `#${p.color.toString(16).padStart(6, "0")}`), transparent: true, alphaTest: 0.2, side: T.DoubleSide })), n));
    const hoops = own(new T.InstancedMesh(hoop, own(new T.MeshBasicMaterial({ color: p.color })), n * 2));
    shell.frustumCulled = face.frustumCulled = hoops.frustumCulled = false;
    shell.renderOrder = 4;
    root.add(face, shell, hoops);
    return { shell, face, hoops };
  });

  /* Today's speed camera: an arch that flashes, and the hidden golden wrench. */
  const flashMat = own(new T.MeshBasicMaterial({ color: 0x5fd4ff }));
  const arch = new T.Group();
  const bar = own(new T.BoxGeometry(1, 1, 1));
  for (const [w, h, x, y] of [[0.3, 6.6, -9, 3.3], [0.3, 6.6, 9, 3.3], [18.3, 0.3, 0, 6.6]]) {
    const m = new T.Mesh(bar, flashMat);
    m.scale.set(w, h, 0.3);
    m.position.set(x, y, 0);
    arch.add(m);
  }
  const wrench = new T.Group();
  const goldMat = own(new T.MeshStandardMaterial({ color: 0xffcf3f, emissive: 0xffa200, emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.2 }));
  const grip = new T.Mesh(own(new T.CapsuleGeometry(0.13, 1.1, 4, 10)), goldMat);
  const jaw = new T.Mesh(own(new T.TorusGeometry(0.3, 0.12, 8, 18, Math.PI * 1.45)), goldMat);
  jaw.position.y = 0.92;
  jaw.rotation.z = Math.PI * 0.78;
  wrench.add(grip, jaw);
  arch.visible = wrench.visible = false;
  root.add(arch, wrench);

  /* Gold rubble. */
  const bits = own(new T.InstancedMesh(own(new T.TetrahedronGeometry(0.24)), own(new T.MeshStandardMaterial({ color: 0xffc93c, emissive: 0xff9a00, emissiveIntensity: 0.55, metalness: 0.6, roughness: 0.25 })), BITS));
  bits.frustumCulled = false;
  root.add(bits);
  const p = new Float32Array(BITS * 3);
  const v = new Float32Array(BITS * 3);
  const life = new Float32Array(BITS);
  const floor = new Float32Array(BITS);
  let next = 0;
  let wasLive = true;
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const at = new T.Vector3();
  const size = new T.Vector3();

  return {
    /** Breaks a statue at (x, y, z). `vx, vz` is how fast it was hit, so the pieces fly on. */
    smash(x: number, y: number, z: number, vx: number, vz: number, big: boolean) {
      for (let i = 0; i < (big ? 70 : 26); i++) {
        const k = next++ % BITS;
        const spread = big ? 1.7 : 0.4;
        p.set([x + (Math.random() - 0.5) * spread * 2, y + 0.3 + Math.random() * (big ? 1.2 : 1.6), z + (Math.random() - 0.5) * spread * 2], k * 3);
        v.set([vx * (0.3 + Math.random() * 0.7) + (Math.random() - 0.5) * 9, 2 + Math.random() * 7, vz * (0.3 + Math.random() * 0.7) + (Math.random() - 0.5) * 9], k * 3);
        life[k] = 1.1 + Math.random() * 0.9;
        floor[k] = y + 0.08;
      }
    },
    update(o: { powers: Powerups; daily: Daily; x: number; z: number; time: number; dt: number }) {
      const count = [0, 0, 0, 0];
      POWER_SPOTS.forEach((s, i) => {
        if (!o.powers.up(i) || Math.hypot(s.x - o.x, s.z - o.z) > SEEN) return;
        const n = count[s.kind]++;
        const y = s.y + 1.45 + Math.sin(o.time * 2.2 + i) * 0.16;
        kinds[s.kind].shell.setMatrixAt(n, m.makeRotationY(o.time * 0.9 + i).setPosition(s.x, y, s.z));
        for (const k of [0, 1]) kinds[s.kind].hoops.setMatrixAt(n * 2 + k, m.makeRotationFromEuler(e.set(o.time * (k ? 1.3 : -0.9) + i, o.time * 0.8 + k * 1.57, 0)).setPosition(s.x, y, s.z));
        kinds[s.kind].face.setMatrixAt(n, m.makeRotationY(Math.atan2(o.x - s.x, o.z - s.z) + Math.sin(o.time * 1.6 + i) * 0.35).setPosition(s.x, y, s.z));
      });
      kinds.forEach((k, i) => {
        k.shell.count = k.face.count = count[i];
        k.hoops.count = count[i] * 2;
        k.hoops.instanceMatrix.needsUpdate = true;
        k.shell.instanceMatrix.needsUpdate = k.face.instanceMatrix.needsUpdate = true;
      });
      const { camera, hidden } = o.daily.plan;
      arch.visible = o.daily.needs("camera");
      if (arch.visible) {
        arch.position.set(camera.x, camera.y, camera.z);
        /* Stops sit mid-block; square the arch to whichever way the street runs. */
        arch.rotation.y = Math.abs((((camera.x % 64) + 64) % 64) - 32) < 1 ? Math.PI / 2 : 0;
        flashMat.color.setHex(o.time % 1.4 < 0.12 ? 0xffffff : 0x2f8dff);
      }
      wrench.visible = o.daily.needs("hidden");
      if (wrench.visible) {
        wrench.position.set(hidden.x, hidden.y + 3 + Math.sin(o.time * 2) * 0.15, hidden.z);
        wrench.rotation.set(0, o.time * 1.7, 0.5);
      }
      let live = false;
      for (let i = 0; i < BITS; i++) {
        if (life[i] > 0) {
          live = true;
          life[i] -= o.dt;
          const j = i * 3;
          v[j + 1] -= 18 * o.dt;
          for (let a = 0; a < 3; a++) p[j + a] += v[j + a] * o.dt;
          if (p[j + 1] < floor[i]) {
            p[j + 1] = floor[i];
            v[j + 1] *= -0.4;
            v[j] *= 0.6;
            v[j + 2] *= 0.6;
          }
        }
        const s = life[i] > 0 ? Math.min(1, life[i] * 2) * (0.6 + (i % 5) * 0.25) : 0;
        if (live || wasLive) bits.setMatrixAt(i, m.compose(at.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), q.setFromEuler(e.set(life[i] * 9, life[i] * 7 + i, 0)), size.setScalar(s)));
      }
      if (live || wasLive) bits.instanceMatrix.needsUpdate = true;
      bits.visible = live;
      wasLive = live;
    },
    dispose() {
      parent.remove(root);
      for (const d of bin) d.dispose();
    },
  };
}
