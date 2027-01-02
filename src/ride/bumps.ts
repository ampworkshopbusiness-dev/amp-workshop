import type * as THREE from "three";

type Three = typeof import("three");

/* How rough the ground is, in meters up or down, at any spot. Only what is seen and felt: the bike's
   speed and grip never ask. The same spot is always the same, so a pothole is hit where it is drawn. */
const hash = (i: number, j: number) => {
  const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return v - Math.floor(v);
};
const noise = (x: number, z: number) => {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [a, b] = [x - i, z - j].map((t) => t * t * (3 - 2 * t));
  return ((hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b) * 2 - 1;
};

/** One mark to a patch of ground this wide, at most. */
const CELL = 19;
const RING = 5;
interface Mark {
  x: number;
  z: number;
  r: number;
  turn: number;
  hole: boolean;
}
/** The pothole or tar patch in a cell, if it has one. */
const markIn = (i: number, j: number): Mark | null => {
  const n = hash(i + 31, j + 7);
  if (n > 0.62) return null;
  return { x: (i + 0.12 + hash(i, j + 53) * 0.76) * CELL, z: (j + 0.12 + hash(i + 71, j) * 0.76) * CELL, r: 0.42 + hash(i + 5, j + 19) * 0.4, turn: n * 20, hole: n < 0.34 };
};

/** Height of the roughness at a spot. `worn` is a public road, with potholes and patches; a race track has none. */
export const roughAt = (x: number, z: number, loose: boolean, worn: boolean): number => {
  if (loose) return noise(x * 0.42, z * 0.42) * 0.05 + noise(x * 1.15 + 9, z * 1.15) * 0.05 + noise(x * 2.9, z * 2.9 + 4) * 0.022;
  let y = noise(x * 0.3, z * 0.3) * 0.008 + noise(x * 1.9, z * 1.9) * 0.004;
  if (!worn) return y * 0.6;
  const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
  const m = markIn(i, j);
  if (m) {
    const d = Math.hypot(x - m.x, z - m.z) / m.r;
    if (m.hole && d < 1.25) y += d < 1 ? -0.075 * (1 - d ** 4) : 0.012;
    else if (!m.hole && d < 1.4) y += 0.022;
  }
  return y;
};

/** Potholes and old tar patches drawn on the road round the bike, in the cells `roughAt` reads. */
export function createRoadMarks(T: Three, scene: THREE.Scene, o: { heightAt: (x: number, z: number, hint: number) => number; isRoad: (x: number, z: number, hint: number) => boolean }) {
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const paint = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    if (g) draw(g);
    const t = own(new T.CanvasTexture(c));
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };
  const blob = (g: CanvasRenderingContext2D, r: number, color: string, seed: number, dy = 0) => {
    g.beginPath();
    for (let k = 0; k < 26; k++) {
      const a = (k / 26) * 6.2832;
      const d = r * (0.84 + 0.3 * hash(k, seed));
      g.lineTo(64 + Math.cos(a) * d, 64 + dy + Math.sin(a) * d);
    }
    g.closePath();
    g.fillStyle = color;
    g.fill();
  };
  const cracks = (g: CanvasRenderingContext2D, n: number, from: number, color: string) => {
    g.strokeStyle = color;
    for (let k = 0; k < n; k++) {
      let [x, y, a] = [64, 64, (k / n) * 6.28 + hash(k, 3)];
      [x, y] = [x + Math.cos(a) * from, y + Math.sin(a) * from];
      g.lineWidth = 1.6;
      g.beginPath();
      g.moveTo(x, y);
      for (let s = 0; s < 4; s++) {
        a += (hash(k, s + 20) - 0.5) * 1.3;
        g.lineTo((x += Math.cos(a) * 7), (y += Math.sin(a) * 7));
      }
      g.stroke();
    }
  };
  /* A broken edge, a dark wall on the near side, and gravel lying at the bottom. */
  const hole = paint((g) => {
    cracks(g, 9, 34, "rgba(20,21,24,.7)");
    blob(g, 42, "rgba(150,148,142,.55)", 1);
    blob(g, 37, "#17181a", 2);
    blob(g, 29, "#3a3733", 5, 4);
    for (let k = 0; k < 90; k++) {
      const [a, d] = [hash(k, 1) * 6.28, hash(k, 2) * 27];
      g.fillStyle = hash(k, 4) < 0.5 ? "rgba(150,140,124,.6)" : "rgba(12,12,14,.6)";
      g.fillRect(64 + Math.cos(a) * d, 67 + Math.sin(a) * d, 2.4, 2);
    }
  });
  const patch = paint((g) => {
    g.fillStyle = "rgba(48,50,54,.42)";
    g.fillRect(16, 24, 96, 80);
    for (let k = 0; k < 500; k++) {
      g.fillStyle = hash(k, 6) < 0.5 ? "rgba(130,132,136,.28)" : "rgba(20,21,24,.3)";
      g.fillRect(17 + hash(k, 8) * 92, 25 + hash(k, 9) * 76, 2, 2);
    }
    g.strokeStyle = "rgba(24,25,28,.6)";
    g.lineWidth = 3;
    g.strokeRect(16, 24, 96, 80);
    cracks(g, 4, 42, "rgba(18,19,22,.55)");
  });
  const geo = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const most = (RING * 2 + 1) ** 2;
  const [holes, patches] = [hole, patch].map((map) => {
    const mesh = own(new T.InstancedMesh(geo, own(new T.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })), most));
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.userData.noShade = true;
    scene.add(mesh);
    return mesh;
  });
  const obj = new T.Object3D();
  const [up, lean] = [new T.Vector3(0, 1, 0), new T.Vector3()];
  const spin = new T.Quaternion();
  /** Where each cell's mark lies, worked out once. */
  const laid = new Map<string, { hole: boolean; m: THREE.Matrix4 } | null>();
  const lay = (i: number, j: number, y: number) => {
    const m = markIn(i, j);
    if (!m) return null;
    /* All of it on the pavement, never half over a curb. */
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) if (!o.isRoad(m.x + dx * 1.1, m.z + dz * 1.1, y)) return null;
    const h = (dx: number, dz: number) => o.heightAt(m.x + dx, m.z + dz, y);
    lean.set(h(-0.7, 0) - h(0.7, 0), 1.4, h(0, -0.7) - h(0, 0.7)).normalize();
    obj.position.set(m.x, h(0, 0) + 0.012, m.z);
    obj.quaternion.setFromUnitVectors(up, lean).multiply(spin.setFromAxisAngle(up, m.hole ? m.turn : 0));
    obj.scale.setScalar(m.r * (m.hole ? 3.1 : 2.7));
    obj.updateMatrix();
    return { hole: m.hole, m: obj.matrix.clone() };
  };
  const none = new T.Matrix4().makeScale(0, 0, 0);
  let [atI, atJ] = [NaN, NaN];
  return {
    step(x: number, y: number, z: number) {
      const [i0, j0] = [Math.floor(x / CELL), Math.floor(z / CELL)];
      if (i0 === atI && j0 === atJ) return;
      [atI, atJ] = [i0, j0];
      if (laid.size > 3000) laid.clear();
      let [a, b] = [0, 0];
      for (let i = i0 - RING; i <= i0 + RING; i++)
        for (let j = j0 - RING; j <= j0 + RING; j++) {
          const key = `${i},${j}`;
          let was = laid.get(key);
          if (was === undefined) laid.set(key, (was = lay(i, j, y)));
          if (!was) continue;
          if (was.hole) holes.setMatrixAt(a++, was.m);
          else patches.setMatrixAt(b++, was.m);
        }
      /* Always at least one, even if it has no size, so the loading screen readies both. */
      if (!a) holes.setMatrixAt(a++, none);
      if (!b) patches.setMatrixAt(b++, none);
      [holes.count, patches.count] = [a, b];
      holes.instanceMatrix.needsUpdate = patches.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      scene.remove(holes, patches);
      for (const x of owned) x.dispose();
    },
  };
}

/** A weight on a spring: how a head or a camera rides over bumps. */
export const newSway = () => ({ x: 0, v: 0 });
export const stepSway = (s: { x: number; v: number }, to: number, hz: number, dt: number) => {
  const w = hz * 6.2832;
  for (let left = Math.min(dt, 0.1); left > 1e-5; ) {
    const h = Math.min(left, 1 / 120);
    s.v += ((to - s.x) * w * w - s.v * w * 0.8) * h;
    s.x += s.v * h;
    left -= h;
  }
  return s.x;
};
