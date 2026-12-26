import type * as THREE from "three";

/** How long a spark's streak is, in seconds of its own travel. */
const STREAK = 0.034;

/**
 * Sparks and fire off metal dragging on the road: a fender, a peg or a crashed bike. Big on purpose
 * (owner's call). `lite` is for phones: fewer of everything.
 */
export function createScrape(T: typeof import("three"), scene: THREE.Object3D, lite = false) {
  const SPARKS = lite ? 380 : 900;
  const FLAMES = lite ? 80 : 180;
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
  const sparks = pool(SPARKS, 0.1);
  const flames = pool(FLAMES, 0.8);
  /* Every spark drags a bright line behind it, so a shower reads as streaks and not dots. */
  const linePos = new Float32Array(SPARKS * 6).fill(-999);
  const lineCol = new Float32Array(SPARKS * 6);
  const lineGeo = new T.BufferGeometry();
  lineGeo.setAttribute("position", new T.BufferAttribute(linePos, 3));
  lineGeo.setAttribute("color", new T.BufferAttribute(lineCol, 3));
  const lineMat = new T.LineBasicMaterial({ vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false });
  const lines = new T.LineSegments(lineGeo, lineMat);
  lines.frustumCulled = false;
  lines.visible = false;
  scene.add(lines);
  const light = new T.PointLight(0xff7a20, 0, 16, 1.6);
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
        owed += dt * (lite ? 0.45 : 1) * (240 + 620 * heat);
        for (; owed >= 1; owed--) {
          const back = -(0.1 + Math.random() * 0.5) * speed;
          add(sparks, x + rnd(0.12), y + 0.04, z + rnd(0.12), fx * (speed + back) + rnd(5.5), 1 + Math.random() * 5.6 * heat, fz * (speed + back) + rnd(5.5), 0.35 + Math.random() * 0.75);
          if (Math.random() < 0.2) add(flames, x + rnd(0.2), y + 0.12, z + rnd(0.2), fx * speed * 0.5 + rnd(0.8), 0.9 + Math.random() * 1.8, fz * speed * 0.5 + rnd(0.8), 0.25 + Math.random() * 0.35);
        }
      }
      light.position.set(x, y + 0.35, z);
      light.intensity = heat > 0 ? (34 + Math.random() * 30) * heat : 0;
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
            if (!hot) linePos[i * 6 + 1] = linePos[i * 6 + 4] = -999;
            continue;
          }
          p.vel[j + 1] += (hot ? 2.2 : -11) * dt;
          for (let a = 0; a < 3; a++) p.pos[j + a] += p.vel[j + a] * dt;
          if (!hot && p.pos[j + 1] < floor + 0.02) {
            p.pos[j + 1] = floor + 0.02;
            p.vel[j + 1] *= -0.55;
          }
          /* White-hot, then orange, then a dull red. */
          const k = p.life[i] / p.full[i];
          const b = hot ? k * 0.75 : 1;
          p.col.set([b * Math.min(1, 0.45 + k), b * k * (hot ? 0.55 : 0.85), b * k * k * (hot ? 0.12 : 0.5)], j);
          if (hot) continue;
          for (let a = 0; a < 3; a++) {
            linePos[i * 6 + a] = p.pos[j + a];
            linePos[i * 6 + 3 + a] = p.pos[j + a] - p.vel[j + a] * STREAK;
            lineCol[i * 6 + a] = p.col[j + a];
            lineCol[i * 6 + 3 + a] = p.col[j + a] * 0.12;
          }
        }
        p.geo.attributes.position.needsUpdate = true;
        p.geo.attributes.color.needsUpdate = true;
        p.pts.visible = live;
      }
      lineGeo.attributes.position.needsUpdate = true;
      lineGeo.attributes.color.needsUpdate = true;
      lines.visible = live;
    },
    dispose() {
      tex.dispose();
      for (const p of [sparks, flames]) {
        scene.remove(p.pts);
        p.geo.dispose();
        p.mat.dispose();
      }
      scene.remove(light);
      scene.remove(lines);
      lineGeo.dispose();
      lineMat.dispose();
    },
  };
}
