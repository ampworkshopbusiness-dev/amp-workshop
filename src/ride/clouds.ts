import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Two layers of drifting cloud on a dome that follows the camera. The picture is painted once and
 * then only slides, so it costs next to nothing to draw.
 */
export function createClouds(T: Three, scene: THREE.Scene, o: { still: boolean; neon: boolean; dark?: boolean }) {
  const W = 512;
  const H = 256;
  /* Smooth noise that repeats, so the seam never shows. */
  const lattice = (n: number, seed: number) => Array.from({ length: n * n }, (_, i) => {
    const v = Math.sin(i * 91.7 + seed * 47.3) * 43758.5453;
    return v - Math.floor(v);
  });
  const layers = [[4, 0.5], [8, 0.27], [16, 0.14], [32, 0.09]].map(([n, k], s) => ({ n, k, g: lattice(n, s + 1) }));
  const ease = (t: number) => t * t * (3 - 2 * t);
  const field = (u: number, v: number) => {
    let sum = 0;
    for (const { n, k, g } of layers) {
      const [x, y] = [u * n, v * n];
      const [i, j] = [Math.floor(x), Math.floor(y)];
      const [a, b] = [ease(x - i), ease(y - j)];
      const at = (p: number, q: number) => g[(p % n) + (q % n) * n];
      sum += k * ((at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b);
    }
    return sum;
  };
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d");
  if (g) {
    const img = g.createImageData(W, H);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = field(x / W, y / H);
        const a = Math.min(1, Math.max(0, (d - 0.47) * 4.6));
        /* Lit from above: the side with less cloud over it is brighter. */
        const lit = 0.68 + Math.min(0.32, Math.max(-0.3, (d - field(x / W, ((y + 6) % H) / H)) * 5));
        const i = (y * W + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * lit);
        img.data[i + 3] = Math.round(255 * a);
      }
    g.putImageData(img, 0, 0);
  }
  const make = (repeat: number, y: number) => {
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    /* A shallow bowl: thick overhead, thinning away before the horizon. */
    const rings = new T.RingGeometry(1, 620, 40, 6).rotateX(Math.PI / 2);
    const p = rings.attributes.position;
    const color = new Float32Array(p.count * 4);
    const uv = rings.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      const r = Math.hypot(x, z) / 620;
      p.setY(i, y * (1 - r * r * 0.86));
      color.set([1, 1, 1, Math.min(1, Math.max(0, (1 - r) * 2.6))], i * 4);
      uv.setXY(i, (x / 620) * repeat, (z / 620) * repeat);
    }
    rings.setAttribute("color", new T.BufferAttribute(color, 4));
    const mat = new T.MeshBasicMaterial({ map: tex, vertexColors: true, transparent: true, depthWrite: false, fog: false, side: T.DoubleSide });
    const mesh = new T.Mesh(rings, mat);
    mesh.renderOrder = -9;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { mesh, tex, mat, geo: rings };
  };
  const low = make(1.1, 170);
  const high = make(0.6, 250);
  const all = [low, high];
  return {
    /** Day or night, dry or raining. In the city the glow of the signs reaches the cloud base. */
    set(day: boolean, rain: boolean) {
      low.mat.color.setHex(day ? (rain ? 0x8d979f : 0xffffff) : o.neon ? 0x4a2f6e : o.dark ? 0x0b0e15 : 0x2b3448);
      high.mat.color.setHex(day ? (rain ? 0x7b868f : 0xf4f8ff) : o.neon ? 0x1d3a5c : o.dark ? 0x080a10 : 0x1f2738);
      low.mat.opacity = day ? (rain ? 0.95 : 0.82) : 0.8;
      high.mat.opacity = day ? 0.6 : 0.6;
    },
    step(x: number, y: number, z: number, time: number) {
      const t = o.still ? 0 : time;
      for (const c of all) c.mesh.position.set(x, y, z);
      low.tex.offset.set(x * 0.0006 + t * 0.0035, z * 0.0006 + t * 0.0012);
      high.tex.offset.set(x * 0.0002 + t * 0.0016, z * 0.0002);
    },
    dispose() {
      for (const c of all) {
        scene.remove(c.mesh);
        c.geo.dispose();
        c.tex.dispose();
        c.mat.dispose();
      }
    },
  };
}
