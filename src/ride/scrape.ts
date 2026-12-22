import type * as THREE from "three";

const SPARKS = 260;
const FLAMES = 90;

/** Sparks and fire off a rear fender dragging on the road. */
export function createScrape(T: typeof import("three"), scene: THREE.Object3D) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, "rgba(255,255,255,1)");
  f.addColorStop(0.35, "rgba(255,255,255,.55)");
  f.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  const tex = new T.CanvasTexture(c);
  const pool = (n: number, size: number) => {
    const pos = new Float32Array(n * 3).fill(-999);
    const col = new Float32Array(n * 3);
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.BufferAttribute(pos, 3));
    geo.setAttribute("color", new T.BufferAttribute(col, 3));
    const mat = new T.PointsMaterial({ size, map: tex, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
    const pts = new T.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);
    return { n, pos, col, vel: new Float32Array(n * 3), life: new Float32Array(n), full: new Float32Array(n), geo, mat, pts, next: 0 };
  };
  const sparks = pool(SPARKS, 0.09);
  const flames = pool(FLAMES, 0.5);
  const light = new T.PointLight(0xff7a20, 0, 9, 1.8);
  scene.add(light);
  let owed = 0;
  let floor = 0;
  let live = false;
  const add = (p: typeof sparks, x: number, y: number, z: number, vx: number, vy: number, vz: number, secs: number) => {
    const k = p.next++ % p.n;
    p.pos.set([x, y, z], k * 3);
    p.vel.set([vx, vy, vz], k * 3);
    p.life[k] = p.full[k] = secs;
  };
  const rnd = (s: number) => (Math.random() - 0.5) * s;
  return {
    /** `heat` 0..1 is how hard it drags; (fx, fz) is the way the bike is going. */
    step(dt: number, heat: number, x: number, y: number, z: number, fx: number, fz: number, speed: number) {
      if (heat > 0) {
        floor = y;
        live = true;
        owed += dt * (70 + 150 * heat);
        for (; owed >= 1; owed--) {
          const back = -(0.1 + Math.random() * 0.5) * speed;
          add(sparks, x + rnd(0.12), y + 0.04, z + rnd(0.12), fx * (speed + back) + rnd(3), 0.8 + Math.random() * 3.4 * heat, fz * (speed + back) + rnd(3), 0.3 + Math.random() * 0.5);
          if (Math.random() < 0.34) add(flames, x + rnd(0.14), y + 0.1, z + rnd(0.14), fx * speed * 0.45 + rnd(0.5), 0.7 + Math.random() * 1.2, fz * speed * 0.45 + rnd(0.5), 0.22 + Math.random() * 0.3);
        }
      }
      light.position.set(x, y + 0.35, z);
      light.intensity = heat > 0 ? (14 + Math.random() * 12) * heat : 0;
      if (!live) return;
      live = heat > 0;
      for (const p of [sparks, flames]) {
        const hot = p === flames;
        for (let i = 0; i < p.n; i++) {
          if (p.life[i] <= 0) continue;
          live = true;
          p.life[i] -= dt;
          const j = i * 3;
          if (p.life[i] <= 0) {
            p.pos[j + 1] = -999;
            continue;
          }
          p.vel[j + 1] += (hot ? 2.2 : -11) * dt;
          for (let a = 0; a < 3; a++) p.pos[j + a] += p.vel[j + a] * dt;
          if (!hot && p.pos[j + 1] < floor + 0.02) {
            p.pos[j + 1] = floor + 0.02;
            p.vel[j + 1] *= -0.45;
          }
          /* White-hot, then orange, then a dull red. */
          const k = p.life[i] / p.full[i];
          const b = hot ? k * 0.75 : 1;
          p.col.set([b * Math.min(1, 0.45 + k), b * k * (hot ? 0.55 : 0.85), b * k * k * (hot ? 0.12 : 0.5)], j);
        }
        p.geo.attributes.position.needsUpdate = true;
        p.geo.attributes.color.needsUpdate = true;
        p.pts.visible = live;
      }
    },
    dispose() {
      tex.dispose();
      for (const p of [sparks, flames]) {
        scene.remove(p.pts);
        p.geo.dispose();
        p.mat.dispose();
      }
      scene.remove(light);
    },
  };
}
