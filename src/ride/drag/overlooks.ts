import type * as THREE from "three";
import { copy } from "../../data/copy";
import type { Obstacle } from "../city/layout";

type Three = typeof import("three");

/** Where the overlooks sit down the road: one every kilometer. */
const LOTS = Array.from({ length: 6 }, (_, i) => -600 - i * 1000);
const [IN, WALL, EDGE] = [9.8, 15.28, 15.5];
const [HALF, MOUTH] = [7.5, 12];

/** Is this on the paved part of an overlook? `pad` widens it. */
export const onOverlook = (x: number, z: number, pad = 0): boolean => {
  if (x < IN - pad || x > EDGE + pad) return false;
  const reach = MOUTH - ((Math.max(IN, x) - IN) / (EDGE - IN)) * (MOUTH - HALF);
  return LOTS.some((at) => Math.abs(z - at) < reach + pad);
};
/** The land repeats every 1200 m and the overlooks every 1000, so a plant is kept off all the places one can land. */
export const overlookLane = (z: number): boolean => {
  const t = (((z % 200) + 200) % 200);
  return Math.min(t, 200 - t) < MOUTH + 1;
};

/** Paved places to pull over and look at the sea: three bays, a stone wall, a bench and a coin viewer. */
export function createOverlooks(T: Three, root: THREE.Object3D, own: <X extends { dispose(): void }>(x: X) => X, rand: () => number): Obstacle[] {
  const words = copy.labs.ride.overlook;
  const solid: Obstacle[] = [];
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    [cv.width, cv.height] = [w, h];
    const g = cv.getContext("2d");
    if (g) {
      g.textAlign = "center";
      g.textBaseline = "middle";
      draw(g);
    }
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  /* Every box is one draw, and so is every post. */
  const o = new T.Object3D();
  const batch = (geo: THREE.BufferGeometry) => {
    const list: [THREE.Matrix4, THREE.Color][] = [];
    return {
      add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation) {
        o.position.set(x, y, z);
        o.scale.set(sx, sy, sz);
        o.updateMatrix();
        list.push([o.matrix.clone(), new T.Color(color)]);
      },
      done() {
        const mesh = own(new T.InstancedMesh(own(geo), own(new T.MeshLambertMaterial({ color: 0xffffff })), list.length));
        list.forEach(([m, c], i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, c);
        });
        mesh.frustumCulled = false;
        root.add(mesh);
      },
    };
  };
  const box = batch(new T.BoxGeometry(1, 1, 1));
  const post = batch(new T.CylinderGeometry(0.5, 0.5, 1, 10));
  const pos: number[] = [];
  const uv: number[] = [];
  const signs: [THREE.Texture, number, number, number, number, number, number][] = [];
  const blue = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = "#1c5fb8";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = "#f3f6fa";
    g.lineWidth = 7;
    g.strokeRect(8, 8, w - 16, h - 16);
  };
  const plaque = paint(1024, 232, (g) => {
    g.fillStyle = "#efe7d4";
    g.fillRect(0, 0, 1024, 232);
    g.strokeStyle = g.fillStyle = "#1e3d4a";
    g.lineWidth = 8;
    g.strokeRect(16, 16, 992, 200);
    g.font = "700 84px Georgia, serif";
    g.fillText(words.plaque, 512, 122, 930);
  });
  const here = paint(256, 256, (g) => {
    blue(g, 256, 256);
    g.font = "800 140px Arial, sans-serif";
    g.fillText(words.park, 128, 102);
    g.font = "700 38px Arial, sans-serif";
    g.fillText(words.sign, 128, 208, 220);
  });
  const ahead = paint(512, 160, (g) => {
    blue(g, 512, 160);
    g.font = "800 112px Arial, sans-serif";
    g.fillText(words.park, 130, 86);
    g.lineWidth = 20;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(240, 80);
    g.lineTo(430, 80);
    g.moveTo(385, 40);
    g.lineTo(430, 80);
    g.lineTo(385, 120);
    g.stroke();
  });
  const stone = () => {
    const [n, k] = [rand(), 0.72 + rand() * 0.3];
    return new T.Color().setRGB((0.54 + 0.13 * n) * k, (0.5 + 0.11 * n) * k, (0.43 + 0.09 * n) * k, T.SRGBColorSpace);
  };
  const [PAINT, WOOD, STEEL] = [0xe8ecee, 0x7a4e2f, 0x3a414b];

  for (const z of LOTS) {
    const rim: [number, number][] = [[IN, -MOUTH], [EDGE, -HALF], [EDGE, HALF], [IN, MOUTH]];
    for (const i of [0, 2, 1, 0, 3, 2]) {
      const [x, dz] = rim[i];
      pos.push(x, 0.012, z + dz);
      uv.push(x / 2.8, (z + dz) / 2.8);
    }
    for (const dz of [-7.5, -2.5, 2.5, 7.5]) box.add(11.53, 0.016, z + dz, 2.66, 0.008, 0.09, PAINT);
    box.add(12.92, 0.016, z, 0.09, 0.008, 15, PAINT);
    /* The wall: two rows of stones, each its own size and shade, and a flat cap. */
    box.add(WALL, -0.3, z, 0.42, 0.64, 14.4, 0x6b6355);
    for (const [y, tall, shift] of [[0.142, 0.255, 0], [0.4, 0.255, 0.35]])
      for (let i = 0; i < 20; i++) {
        const long = 0.69;
        box.add(WALL, y, z - 6.56 + i * long + (i && i < 19 ? shift * 0.5 : 0), 0.36 + rand() * 0.06, tall - 0.012, long - 0.015 + (shift && (i === 0 || i === 19) ? 0.1 : 0), stone());
      }
    for (let i = 0; i < 10; i++) box.add(WALL, 0.575, z - 6.21 + i * 1.38, 0.5, 0.09, 1.365, stone());
    for (const s of [-1, 1]) {
      box.add(WALL, 0.27, z + s * 7.16, 0.56, 0.68, 0.56, stone());
      box.add(WALL, 0.64, z + s * 7.16, 0.66, 0.09, 0.66, stone());
    }
    for (let dz = -7.1; dz <= 7.15; dz += 0.71) solid.push({ x: WALL, z: z + dz, r: 0.3, h: 0.62, kind: "prop" });
    /* A bench with its back to the sea wall. */
    for (const dx of [-0.16, 0, 0.16]) box.add(14.45 + dx, 0.46, z + 1.8, 0.13, 0.045, 1.8, WOOD);
    for (const [x, y] of [[14.67, 0.67], [14.71, 0.85]]) box.add(x, y, z + 1.8, 0.04, 0.13, 1.8, WOOD);
    for (const s of [-1, 1]) {
      box.add(14.45, 0.22, z + 1.8 + s * 0.72, 0.42, 0.44, 0.07, STEEL);
      box.add(14.72, 0.66, z + 1.8 + s * 0.72, 0.05, 0.5, 0.07, STEEL);
      solid.push({ x: 14.5, z: z + 1.8 + s * 0.5, r: 0.3, h: 0.9, kind: "prop" });
    }
    /* Coin viewer, looking out over the wall. */
    post.add(14.68, 0.04, z - 0.6, 0.44, 0.08, 0.44, STEEL);
    post.add(14.68, 0.58, z - 0.6, 0.12, 1.06, 0.12, STEEL);
    box.add(14.7, 1.19, z - 0.6, 0.42, 0.26, 0.34, 0x5f7f8c);
    for (const s of [-1, 1]) {
      box.add(14.47, 1.2, z - 0.6 + s * 0.08, 0.08, 0.08, 0.08, 0x14181c);
      box.add(14.93, 1.2, z - 0.6 + s * 0.08, 0.06, 0.11, 0.11, 0x14181c);
    }
    solid.push({ x: 14.68, z: z - 0.6, r: 0.18, h: 1.3, kind: "prop" });
    post.add(14.72, 0.36, z + 4.7, 0.46, 0.72, 0.46, 0x33473b);
    post.add(14.72, 0.75, z + 4.7, 0.52, 0.06, 0.52, 0x1f2c24);
    solid.push({ x: 14.72, z: z + 4.7, r: 0.26, h: 0.8, kind: "prop" });
    /* Signs: one on the wall, one at the lot, and one well before it. Each has a plain back. */
    signs.push([plaque, 15.02, 0.33, z - 4.2, 2, 0.45, -Math.PI / 2]);
    const board = (tex: THREE.Texture, x: number, y: number, at: number, w: number, h: number) => {
      signs.push([tex, x, y, at, w, h, 0]);
      box.add(x, y, at - 0.03, w, h, 0.04, 0x8b939b);
      post.add(x, y / 2, at - 0.08, 0.08, y + h * 0.8, 0.08, 0x7c848c);
      solid.push({ x, z: at - 0.08, r: 0.1, h: y + h / 2, kind: "prop" });
    };
    board(here, 14.9, 2.1, z + 8.9, 0.95, 0.95);
    board(ahead, 11.4, 2.05, z + 55, 1.72, 0.54);
  }
  box.done();
  post.done();

  const tar = paint(256, 256, (g) => {
    g.fillStyle = "#51555b";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,.07)" : "rgba(14,16,20,.2)";
      g.fillRect(rand() * 256, rand() * 256, 1 + rand(), 1 + rand());
    }
  });
  tar.wrapS = tar.wrapT = T.RepeatWrapping;
  const lot = own(new T.BufferGeometry());
  lot.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  lot.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  lot.computeVertexNormals();
  const floor = new T.Mesh(lot, own(new T.MeshLambertMaterial({ map: tar, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 })));
  floor.frustumCulled = false;
  root.add(floor);

  /* One draw for each kind of sign. */
  for (const tex of [plaque, here, ahead]) {
    const list = signs.filter((s) => s[0] === tex);
    const mesh = own(new T.InstancedMesh(own(new T.PlaneGeometry(1, 1)), own(new T.MeshLambertMaterial({ map: tex })), list.length));
    list.forEach(([, x, y, z, w, h, yaw], i) => mesh.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(0, yaw, 0)), new T.Vector3(w, h, 1))));
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  return solid;
}
