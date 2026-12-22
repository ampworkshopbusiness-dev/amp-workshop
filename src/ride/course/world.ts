import type * as THREE from "three";
import type { FreeWorld, Obstacle, SurfaceKind } from "../city/layout";
import { createTreeKit, evenLight, type TreeKind } from "../trees";
import {
  BOUNDS,
  FOLDS,
  GATES,
  HALF_WIDTH,
  LAP,
  RAMP_FACES,
  SEGMENTS,
  SKIRT,
  SOLIDS,
  START,
  courseHeight,
  heightOn,
  locate,
  onTrack,
  pointAt,
} from "./layout";

type Three = typeof import("three");

export interface CourseWorld extends FreeWorld {
  /** Light up the gate the rider must take next (GATES.length = the finish). */
  setNextGate(index: number): void;
}

const INNER = { x: (BOUNDS.minX + BOUNDS.maxX) / 2, z: (BOUNDS.minZ + BOUNDS.maxZ) / 2 };

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** The obstacle course drawn with the same world contract as the city, so the ride loop is shared. */
export function createCourseWorld(T: Three, scene: THREE.Scene, opts: { accent: number }): CourseWorld {
  const root = new T.Group();
  scene.add(root);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => {
    owned.push(o);
    return o;
  };
  const rand = rng(4711);
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
    own(new T.MeshLambertMaterial({ color, ...extra }));

  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(canvas));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  /** Speckled ground: many soft dabs over a base color, wrapped at the edges. */
  const speckle = (base: string, dabs: [string, number, number, number][]) =>
    paint(
      512,
      512,
      (g) => {
        g.fillStyle = base;
        g.fillRect(0, 0, 512, 512);
        for (const [color, count, min, max] of dabs) {
          g.fillStyle = color;
          for (let i = 0; i < count; i++) {
            const x = rand() * 512;
            const y = rand() * 512;
            const r = min + rand() * (max - min);
            for (const ox of [-512, 0, 512])
              for (const oy of [-512, 0, 512]) {
                if (x + ox < -r || x + ox > 512 + r || y + oy < -r || y + oy > 512 + r) continue;
                g.beginPath();
                g.ellipse(x + ox, y + oy, r, r * (0.5 + rand() * 0.5), rand() * 3, 0, 7);
                g.fill();
              }
          }
        }
      },
      true,
    );

  const dirtTex = speckle("#b08a58", [
    ["rgba(116,82,46,0.16)", 90, 20, 60],
    ["rgba(222,186,134,0.2)", 90, 14, 48],
    ["rgba(92,64,36,0.4)", 700, 1, 3.4],
    ["rgba(205,172,132,0.5)", 500, 0.8, 2.6],
  ]);
  const grassTex = speckle("#55703a", [
    ["rgba(40,60,28,0.22)", 90, 18, 60],
    ["rgba(140,150,78,0.16)", 80, 14, 46],
    ["rgba(32,50,22,0.55)", 1500, 0.8, 2.4],
    ["rgba(150,168,88,0.45)", 1200, 0.7, 2],
  ]);
  const plankTex = paint(256, 256, (g) => {
    for (let i = 0; i < 8; i++) {
      const l = 44 + rand() * 12;
      g.fillStyle = `hsl(31 34% ${l}%)`;
      g.fillRect(0, i * 32, 256, 32);
      g.fillStyle = "rgba(60,38,20,0.28)";
      for (let k = 0; k < 7; k++) g.fillRect(rand() * 200, i * 32 + 4 + rand() * 24, 40 + rand() * 90, 1.2);
      g.fillStyle = "rgba(20,12,6,0.85)";
      g.fillRect(0, i * 32, 256, 2.5);
      for (const x of [14, 242]) {
        g.beginPath();
        g.arc(x, i * 32 + 17, 2.4, 0, 7);
        g.fill();
      }
    }
  }, true);

  /* ------------------------------------------------------------- ground and track */
  const ground = new T.Mesh(own(new T.PlaneGeometry(900, 900, 70, 70)), lambert(0xffffff, { map: grassTex }));
  {
    const p = ground.geometry.attributes.position;
    const uv = ground.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + INNER.x;
      const z = -p.getY(i) + INNER.z;
      /* Low hills well outside the fence close off the horizon. */
      const far = Math.max(0, Math.hypot(Math.max(0, Math.abs(x - INNER.x) - (BOUNDS.maxX - BOUNDS.minX) / 2), Math.max(0, Math.abs(z - INNER.z) - (BOUNDS.maxZ - BOUNDS.minZ) / 2)) - 28);
      p.setXYZ(i, x, Math.min(26, far * 0.22 * (0.7 + 0.6 * Math.sin(x * 0.045) * Math.cos(z * 0.06))), z);
      uv.setXY(i, x / 6, z / 6);
    }
    ground.geometry.computeVertexNormals();
  }
  root.add(ground);

  /** A strip that follows the lap from s0 to s1 across the given offsets. */
  const strip = (stations: number[], offsets: number[], lift: number, scale: number, shade?: (s: number, d: number) => number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    stations.forEach((s, i) => {
      for (const d of offsets) {
        const p = pointAt(s, d);
        pos.push(p.x, heightOn(((s % LAP) + LAP) % LAP, d) + lift, p.z);
        uv.push(d / scale, s / scale);
        const c = shade ? shade(s, d) : 1;
        col.push(c, c, c);
      }
      if (!i) return;
      const n = offsets.length;
      for (let k = 0; k < n - 1; k++) {
        const a = (i - 1) * n + k;
        const b = i * n + k;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const geo = own(new T.BufferGeometry());
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const stations: number[] = [];
  for (let s = 0; s < LAP; s += 0.5) stations.push(s);
  stations.push(LAP);
  /* Two rows a hair apart at each fold, so lips are sharp and drops are vertical. */
  for (const f of FOLDS) stations.push(f - 0.002, f + 0.002);
  stations.sort((a, b) => a - b);
  const H = HALF_WIDTH;
  const dirtMat = lambert(0xffffff, { map: dirtTex, vertexColors: true, side: T.DoubleSide });
  const noise = (s: number, d: number) => Math.sin(s * 0.7 + d) * 0.03 + Math.sin(s * 0.23 - d * 2) * 0.04;
  const track = new T.Mesh(
    strip(stations, [-H - SKIRT, -H - 0.35, -H, -5.1, -4.2, -3.3, -2.4, -1.5, -0.6, 0.3, 1.2, 2.2, 3.2, 4.2, 5.1, H, H + 0.35, H + SKIRT], 0.012, 4, (s, d) => {
      const rut = Math.abs(d + 0.6) < 0.1 || Math.abs(d - 1.2) < 0.1 ? 0.74 : Math.abs(d) > H - 0.1 ? 1.08 : 0.94;
      return rut + noise(s, d);
    }),
    dirtMat,
  );
  root.add(track);

  /* Wooden take-off faces with a yellow lip and closed-in sides. */
  const woodMat = lambert(0xffffff, { map: plankTex, side: T.DoubleSide });
  const sideMat = lambert(0x5b412a, { side: T.DoubleSide });
  const lipMat = lambert(0xf2c230, { side: T.DoubleSide });
  for (const [a, b] of RAMP_FACES) {
    const at: number[] = [];
    for (let i = 0; i <= 10; i++) at.push(a + ((b - 0.002 - a) * i) / 10);
    const w = H - 0.25;
    root.add(new T.Mesh(strip(at, [-w, 0, w], 0.05, 2), woodMat));
    root.add(new T.Mesh(strip([b - 0.4, b - 0.002], [-w, w], 0.062, 2), lipMat));
    /* The open back of the ramp. */
    const top = heightOn(b - 0.002, 0) + 0.05;
    const p = pointAt(b);
    const back = new T.Mesh(own(new T.PlaneGeometry(w * 2, top)), sideMat);
    back.position.set(p.x, top / 2, p.z);
    back.rotation.y = -p.yaw;
    root.add(back);
  }

  /* ------------------------------------------------------------- solid things */
  const m4 = new T.Matrix4();
  const q4 = new T.Quaternion();
  const e4 = new T.Euler();
  const one = new T.Vector3(1, 1, 1);
  const v4 = new T.Vector3();
  const tint = new T.Color();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], colors?: number[]) => {
    if (!list.length) return null;
    const mesh = own(new T.InstancedMesh(geo, mat, list.length));
    list.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      if (colors) mesh.setColorAt(i, tint.setHex(colors[i % colors.length]));
    });
    root.add(mesh);
    return mesh;
  };
  const place = (x: number, y: number, z: number, yaw = 0, scale = 1, pitch = 0, roll = 0) =>
    m4.compose(v4.set(x, y, z), q4.setFromEuler(e4.set(pitch, yaw, roll, "YXZ")), one.clone().multiplyScalar(scale)).clone();

  const strawTex = paint(256, 256, (g) => {
    g.fillStyle = "#c9a552";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1500; i++) {
      g.strokeStyle = `hsl(${40 + rand() * 9} ${45 + rand() * 20}% ${38 + rand() * 34}%)`;
      g.lineWidth = 1 + rand();
      const x = rand() * 256;
      const y = rand() * 256;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (rand() - 0.5) * 44, y + (rand() - 0.5) * 12);
      g.stroke();
    }
    g.fillStyle = "#6d4f22";
    g.fillRect(0, 74, 256, 5);
    g.fillRect(0, 176, 256, 5);
  });
  const bales = SOLIDS.filter((o) => o.kind === "bale");
  scatter(
    own(new T.BoxGeometry(0.72, 0.88, 1.3)),
    lambert(0xffffff, { map: strawTex }),
    bales.map((o) => place(o.x, 0.44, o.z, -o.yaw + (rand() - 0.5) * 0.16)),
    [0xffffff, 0xf0e4c8, 0xfff3d6],
  );
  const tireGeo = own(new T.TorusGeometry(0.33, 0.14, 8, 18));
  const tireStacks = SOLIDS.filter((o) => o.kind === "tires").flatMap((o) =>
    [0, 1, 2].flatMap((k) => [-0.36, 0.36].map((dx) => place(o.x + Math.cos(o.yaw) * 0 + Math.sin(o.yaw) * dx, 0.14 + k * 0.27, o.z - Math.cos(o.yaw) * dx, 0, 1, Math.PI / 2))),
  );
  scatter(tireGeo, lambert(0xffffff), tireStacks, [0x1b1d21, 0x1b1d21, 0xd9dde2, 0x1b1d21, 0xc23a30]);
  const drums = SOLIDS.filter((o) => o.kind === "drum");
  scatter(own(new T.CylinderGeometry(0.29, 0.29, 0.9, 20)), lambert(0xe8641e), drums.map((o) => place(o.x, 0.5, o.z)));
  scatter(own(new T.CylinderGeometry(0.3, 0.3, 0.17, 20)), lambert(0xf5f7fa), drums.flatMap((o) => [0.3, 0.7].map((y) => place(o.x, y, o.z))));

  /* ------------------------------------------------------------- gates */
  const metal = lambert(0x2c323b);
  const nextMat = own(new T.MeshBasicMaterial({ color: 0x46e08a }));
  const waitMat = own(new T.MeshBasicMaterial({ color: opts.accent }));
  const doneMat = own(new T.MeshBasicMaterial({ color: 0x4b5563 }));
  const post = own(new T.CylinderGeometry(0.09, 0.11, 4.2, 10));
  const beam = own(new T.BoxGeometry(2 * H + 2.6, 0.34, 0.2));
  const tubes = GATES.map((s) => {
    const p = pointAt(s);
    const g = new T.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -p.yaw;
    for (const x of [-H - 1.2, H + 1.2]) {
      const leg = new T.Mesh(post, metal);
      leg.position.set(x, 2.1, 0);
      g.add(leg);
    }
    const bar = new T.Mesh(beam, waitMat);
    bar.position.y = 4.2;
    g.add(bar);
    root.add(g);
    return bar;
  });

  const bannerTex = paint(1024, 192, (g) => {
    g.fillStyle = "#0b1017";
    g.fillRect(0, 0, 1024, 192);
    for (let i = 0; i < 64; i++)
      for (const [row, y] of [[0, 0], [1, 16], [0, 160], [1, 176]] as const) {
        g.fillStyle = (i + row) % 2 ? "#f4f6f8" : "#0b1017";
        g.fillRect(i * 16, y, 16, 16);
      }
    g.fillStyle = "#ffffff";
    g.font = "800 92px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("AMP WORKSHOP", 512, 98);
  });
  {
    /* Start and finish truss. */
    const p = pointAt(0);
    const g = new T.Group();
    g.position.set(p.x, 0, p.z);
    const leg = own(new T.BoxGeometry(0.36, 5.4, 0.36));
    for (const x of [-H - 1.3, H + 1.3]) {
      const l = new T.Mesh(leg, metal);
      l.position.set(x, 2.7, 0);
      g.add(l);
    }
    const w = 2 * H + 3;
    const face = new T.MeshBasicMaterial({ map: bannerTex });
    own(face);
    const plain = lambert(0x0b1017);
    const banner = new T.Mesh(own(new T.BoxGeometry(w, 1.7, 0.24)), [plain, plain, plain, plain, face, face]);
    banner.position.y = 4.9;
    g.add(banner);
    root.add(g);
    const line = paint(256, 64, (c) => {
      for (let i = 0; i < 16; i++)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = (i + j) % 2 ? "#f4f6f8" : "#14181f";
          c.fillRect(i * 16, j * 16, 16, 16);
        }
    });
    const check = new T.Mesh(own(new T.PlaneGeometry(2 * H, 1.6)), lambert(0xffffff, { map: line }));
    check.rotation.x = -Math.PI / 2;
    check.position.set(p.x, 0.085, p.z);
    root.add(check);
  }

  /* Arrow boards on the outside of each turn. */
  const arrowTex = paint(256, 128, (g) => {
    g.fillStyle = "#f2c230";
    g.fillRect(0, 0, 256, 128);
    g.fillStyle = "#12161c";
    for (const x of [28, 104, 180]) {
      g.beginPath();
      g.moveTo(x, 18);
      g.lineTo(x + 26, 18);
      g.lineTo(x + 58, 64);
      g.lineTo(x + 26, 110);
      g.lineTo(x, 110);
      g.lineTo(x + 32, 64);
      g.fill();
    }
  });
  const arrowMat = lambert(0xffffff, { map: arrowTex, side: T.DoubleSide });
  const board = own(new T.PlaneGeometry(2.4, 1.2));
  const boardPost = own(new T.BoxGeometry(0.1, 1.2, 0.1));
  for (const seg of SEGMENTS) {
    if (!seg.r) continue;
    const side = -Math.sign(seg.r);
    for (const f of [0.22, 0.6]) {
      const p = pointAt(seg.s0 + seg.len * f, side * (H + SKIRT + 1.9));
      /* Face the rider coming in. */
      const from = pointAt(seg.s0 + seg.len * f - 9);
      const yaw = Math.atan2(from.x - p.x, from.z - p.z);
      const m = new T.Mesh(board, arrowMat);
      m.position.set(p.x, 1.7, p.z);
      m.rotation.y = yaw;
      if (seg.r < 0) m.rotation.z = Math.PI;
      root.add(m);
      const l = new T.Mesh(boardPost, metal);
      l.position.set(p.x - Math.sin(yaw) * 0.08, 0.6, p.z - Math.cos(yaw) * 0.08);
      root.add(l);
    }
  }

  /* ------------------------------------------------------------- fence, stand, lights */
  const fenceTex = paint(1024, 64, (g) => {
    const colors = ["#c23a30", "#f4f6f8", "#1d4f91", "#f4f6f8"];
    for (let i = 0; i < 8; i++) {
      g.fillStyle = colors[i % 4];
      g.fillRect(i * 128, 0, 128, 64);
    }
    g.font = "800 34px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? "#14181f" : "#ffffff";
      g.fillText(i % 2 ? "E-BIKES" : "AMP", i * 128 + 64, 34);
    }
  }, true);
  const corners = [
    [BOUNDS.minX, BOUNDS.minZ],
    [BOUNDS.maxX, BOUNDS.minZ],
    [BOUNDS.maxX, BOUNDS.maxZ],
    [BOUNDS.minX, BOUNDS.maxZ],
  ];
  const fenceMat = lambert(0xffffff, { map: fenceTex, side: T.DoubleSide });
  const posts: THREE.Matrix4[] = [];
  corners.forEach(([x, z], i) => {
    const [x2, z2] = corners[(i + 1) % 4];
    const len = Math.hypot(x2 - x, z2 - z);
    const geo = own(new T.PlaneGeometry(len, 0.85));
    const uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * Math.round(len / 14));
    const panel = new T.Mesh(geo, fenceMat);
    panel.position.set((x + x2) / 2, 0.62, (z + z2) / 2);
    /* Lettering reads the right way from inside. */
    panel.rotation.y = Math.atan2(INNER.x - panel.position.x, INNER.z - panel.position.z);
    panel.rotation.y = Math.round(panel.rotation.y / (Math.PI / 2)) * (Math.PI / 2);
    root.add(panel);
    for (let d = 0; d < len; d += 3.5) posts.push(place(x + ((x2 - x) * d) / len, 0.6, z + ((z2 - z) * d) / len));
  });
  scatter(own(new T.BoxGeometry(0.1, 1.2, 0.1)), metal, posts);

  {
    /* A small stand of people beside the opening straight. */
    const steps: THREE.Matrix4[] = [];
    const bodies: THREE.Matrix4[] = [];
    const heads: THREE.Matrix4[] = [];
    const x0 = BOUNDS.minX - 1.5;
    for (let row = 0; row < 5; row++) {
      steps.push(place(x0 - row * 0.9, 0.35 + row * 0.45, -26));
      for (let i = 0; i < 30; i++) {
        if (rand() < 0.22) continue;
        const z = -37 + i * 0.76 + (rand() - 0.5) * 0.2;
        const y = 0.6 + row * 0.45;
        bodies.push(place(x0 - row * 0.9, y + 0.38, z, rand() - 0.5, 0.94 + rand() * 0.12));
        heads.push(place(x0 - row * 0.9, y + 0.86, z));
      }
    }
    scatter(own(new T.BoxGeometry(0.9, 0.5, 24)), lambert(0x8d949e), steps);
    scatter(own(new T.CapsuleGeometry(0.19, 0.36, 3, 8)), lambert(0xffffff), bodies, [0x2f6ea8, 0xb83a32, 0xe0b23a, 0x3a7a58, 0xd8dce2, 0x363c46, 0x7a4c8f]);
    scatter(own(new T.SphereGeometry(0.13, 10, 8)), lambert(0xffffff), heads, [0xc98f6b, 0x8a5a3c, 0xe3b594, 0x5f3d2a]);
  }

  const lampMat = own(new T.MeshBasicMaterial({ color: 0xfff6dc }));
  const pole = own(new T.CylinderGeometry(0.14, 0.22, 13, 8));
  const head = own(new T.BoxGeometry(2.6, 1.1, 0.4));
  const floods: THREE.DirectionalLight[] = [];
  for (const [x, z] of corners) {
    const g = new T.Group();
    g.position.set(x, 0, z);
    const mast = new T.Mesh(pole, metal);
    mast.position.y = 6.5;
    const lamp = new T.Mesh(head, [metal, metal, metal, metal, lampMat, metal]);
    lamp.position.y = 13;
    g.add(mast, lamp);
    g.rotation.y = Math.atan2(INNER.x - x, INNER.z - z);
    root.add(g);
  }
  for (const [x, z] of [corners[0], corners[2]]) {
    const l = new T.DirectionalLight(0xfff1d6, 0);
    l.position.set(x - INNER.x, 34, z - INNER.z);
    root.add(l);
    floods.push(l);
  }

  /* ------------------------------------------------------------- trees and grass */
  const trees = own(createTreeKit(T));
  const kinds: TreeKind[] = ["oak", "elm", "pine", "pine", "oak"];
  const byKind = new Map<TreeKind, THREE.Matrix4[]>();
  for (let i = 0; i < 340; i++) {
    const a = (i / 340) * Math.PI * 2;
    const out = 1.03 + rand() * 0.5;
    /* A ring just outside the fence, getting thinner with distance. */
    const hw = (BOUNDS.maxX - BOUNDS.minX) / 2 + 6;
    const hd = (BOUNDS.maxZ - BOUNDS.minZ) / 2 + 6;
    const k = 1 / Math.max(Math.abs(Math.cos(a)) / hw, Math.abs(Math.sin(a)) / hd);
    const x = INNER.x + Math.cos(a) * k * out;
    const z = INNER.z + Math.sin(a) * k * out;
    if (x < BOUNDS.minX && x > BOUNDS.minX - 9 && z > -42 && z < -10) continue;
    const kind = kinds[Math.floor(rand() * kinds.length)];
    const list = byKind.get(kind) ?? [];
    list.push(place(x, -0.05, z, rand() * 6.28, 0.8 + rand() * 0.6));
    byKind.set(kind, list);
  }
  for (const [kind, list] of byKind) {
    scatter(trees.parts[kind].bark, trees.bark, list);
    scatter(trees.parts[kind].leaves, trees.leaves, list, [0xffffff, 0xe6f0d0, 0xf6e6b8, 0xd2e4c4]);
  }
  {
    const tuftTex = paint(128, 128, (g) => {
      for (let i = 0; i < 46; i++) {
        const x = 24 + rand() * 80;
        g.strokeStyle = `hsl(${78 + rand() * 22} 38% ${24 + rand() * 22}%)`;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, 128);
        g.quadraticCurveTo(x, 80, x + (rand() - 0.5) * 60, 24 + rand() * 60);
        g.stroke();
      }
    });
    const blade = own(new T.PlaneGeometry(0.7, 0.45));
    blade.translate(0, 0.2, 0);
    const n = blade.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const list: THREE.Matrix4[] = [];
    for (let i = 0; i < 3200; i++) {
      const x = BOUNDS.minX + rand() * (BOUNDS.maxX - BOUNDS.minX);
      const z = BOUNDS.minZ + rand() * (BOUNDS.maxZ - BOUNDS.minZ);
      if (Math.abs(locate(x, z).d) < H + SKIRT + 0.2) continue;
      list.push(place(x, 0, z, rand() * 3.14, 0.7 + rand() * 0.8));
    }
    scatter(blade, evenLight(lambert(0xffffff, { map: tuftTex, alphaTest: 0.4, side: T.DoubleSide })), list);
  }

  /* ------------------------------------------------------------- sky */
  const skyGeo = own(new T.SphereGeometry(600, 24, 12));
  const skyMat = own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
  const sky = new T.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  const paintSky = (low: number, high: number) => {
    const p = skyGeo.attributes.position;
    const a = new T.Color(low);
    const b = new T.Color(high);
    const c = new T.Color();
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      c.copy(a).lerp(b, Math.pow(Math.min(1, Math.max(0, p.getY(i) / 600)), 0.6));
      out.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new T.BufferAttribute(out, 3));
  };
  const setDaylight = (day: boolean) => {
    paintSky(day ? 0xdce9f2 : 0x1a2436, day ? 0x3f7fc0 : 0x05080f);
    scene.fog = new T.Fog(day ? 0xcfdfe9 : 0x121a28, day ? 90 : 70, day ? 420 : 300);
    for (const l of floods) l.intensity = day ? 0 : 1.05;
  };
  setDaylight(false);

  root.updateMatrixWorld(true);
  root.traverse((o) => {
    o.matrixAutoUpdate = false;
  });

  const obstacles: Obstacle[] = SOLIDS.map((o) => ({ x: o.x, z: o.z, r: o.r, h: o.h, kind: "prop" }));
  const none = { peds: 0, cyclists: 0, cars: 0 };
  const box = { x1: BOUNDS.minX, z1: BOUNDS.minZ, x2: BOUNDS.maxX, z2: BOUNDS.maxZ };

  return {
    spawn: START,
    activeChunks: 1,
    totalChunks: 1,
    trafficCounts: none as FreeWorld["trafficCounts"],
    roadHalf: H,
    bounds: BOUNDS,
    ramps: [],
    obstacles,
    update: () => {},
    collides: () => false,
    inWater: () => false,
    outOfBounds: (x, z) => x < BOUNDS.minX + 0.5 || x > BOUNDS.maxX - 0.5 || z < BOUNDS.minZ + 0.5 || z > BOUNDS.maxZ - 0.5,
    heightAt: courseHeight,
    surfaceAt: (x, z): SurfaceKind => (onTrack(x, z) ? "dirt" : "grass"),
    sampleMinimap: () => ({ roads: [], bridges: [], tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: (x, z, r) => obstacles.filter((o) => Math.abs(o.x - x) < r + o.r && Math.abs(o.z - z) < r + o.r),
    trafficNear: () => [],
    setTrafficDensity: () => {},
    setDaylight,
    districtAt: () => "Course",
    setNextGate(index) {
      tubes.forEach((bar, i) => {
        bar.material = i === index ? nextMat : i < index ? doneMat : waitMat;
      });
    },
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
