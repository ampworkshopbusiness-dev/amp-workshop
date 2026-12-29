import type * as THREE from "three";
import { further } from "../detail";
import type { FreeWorld } from "../city/layout";
import { createRanges } from "../ranges";
import { landscape, solid } from "../terrain";
import { createLand } from "./land";
import { createOcean, SEA_REACH } from "./ocean";
import { createScenery } from "./scenery";
import { createWaves } from "./waves";
import { DISTANCES, HALF_WIDTH, ROAD_END, START, STRIP_LENGTH } from "./layout";

type Three = typeof import("three");
const BEHIND = 160;
/** The road runs along a cliff, like Highway 1: how far the beach sits below it, and how far out. */
const DROP = 26;
const OUT = 22;

/** The coast strip, drawn with the same world contract as the city, so the ride loop is shared. */
export function createDragWorld(T: Three, scene: THREE.Scene, small = false): FreeWorld {
  const root = new T.Group();
  scene.add(root);
  /* Everything at sea level is laid out from the foot of the cliff. */
  const shore = new T.Group();
  shore.position.set(OUT, -DROP, 0);
  root.add(shore);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => {
    owned.push(o);
    return o;
  };
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => own(new T.MeshLambertMaterial({ color, ...extra }));
  let seed = 9173;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  const long = STRIP_LENGTH + BEHIND;

  /* A cliff road: calm water far below on the right, bluffs on the left, and the strip between them. */
  const grains = (base: string, inks: string[], n = 1300) => (g: CanvasRenderingContext2D) => {
    g.fillStyle = base;
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < n; i++) {
      g.fillStyle = inks[Math.floor(rand() * inks.length)];
      g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1 + rand() * 2);
    }
  };
  /** A ribbon along the whole road: `rows` are [x, y] from one side to the other. */
  const ribbon = (rows: [number, number][], mat: THREE.Material, perM: number, wobble = 0, steep = false) => {
    const steps = wobble ? Math.round(long / 24) : 1;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= steps; k++) {
      const z = BEHIND + 400 - ((long + 900) * k) / steps;
      rows.forEach(([x, y], r) => {
        const w = wobble && r > 0 && r < rows.length - 1 ? Math.sin(z * 0.013 + r * 1.9) * 0.55 + Math.sin(z * 0.041 + r) * 0.3 : 0;
        pos.push(x + w * wobble * 2.2, y * (1 + w * wobble * 0.32), z);
        uv.push((steep ? x - y : x) * perM, z * perM);
        if (k && r) {
          const a = k * rows.length + r;
          idx.push(a - 1, a, a - rows.length - 1, a, a - rows.length, a - rows.length - 1);
        }
      });
    }
    const g = own(new T.BufferGeometry());
    g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const mesh = new T.Mesh(g, mat);
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const E = HALF_WIDTH + 0.2;
  const sand = paint(256, 256, grains("#cdb588", ["rgba(120,96,58,.25)", "rgba(244,228,188,.4)", "rgba(96,78,50,.2)"]));
  const sandMat = lambert(0xffffff, { map: sand, side: T.DoubleSide });
  const BEACH: [number, number][] = [[E, -0.06], [E + 6, -0.5], [E + 14, -1.7], [E + 24, -2.7], [E + 48, -3.7]];
  /** How high the sand is, this far out from the road. */
  const beach = (x: number) => {
    const i = Math.max(1, BEACH.findIndex((b) => b[0] >= x));
    const [[x0, y0], [x1, y1]] = [BEACH[i - 1], BEACH[i]];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  shore.add(ribbon(BEACH, sandMat, 0.11, 1));
  const wetSand = lambert(0x8d7655, { side: T.DoubleSide });
  shore.add(ribbon([[E + 17, beach(E + 17) + 0.03], [E + 24, -2.66], [E + 48, -3.64]], wetSand, 0.1));
  const cliff = paint(256, 256, (g) => {
    grains("#978772", ["rgba(70,60,50,.34)", "rgba(206,194,170,.34)", "rgba(92,104,62,.3)"], 1500)(g);
    for (let y = 0; y < 256; y += 12 + rand() * 16) {
      g.fillStyle = `rgba(84,62,40,${0.16 + rand() * 0.26})`;
      g.fillRect(0, y, 256, 2 + rand() * 5);
    }
  });
  const land = createLand(T, root, { edge: E, small, rand });
  const ocean = createOcean(T, root, { shore: OUT + E + 20, level: -DROP - 3.05, small });
  const foamTex = paint(256, 64, (g) => {
    g.clearRect(0, 0, 256, 64);
    for (let i = 0; i < 520; i++) {
      const y = 64 * rand() ** 0.55;
      g.fillStyle = `rgba(255,255,255,${0.12 + (y / 64) * 0.5})`;
      g.beginPath();
      g.arc(rand() * 256, y, 1 + rand() * 4.5, 0, 7);
      g.fill();
    }
  });
  /* Rocks standing in the shallows, green on top, with a few smaller ones round their feet. */
  const stackGeo = [0, 1, 2].map((kind) => {
    const g = own(new T.CylinderGeometry(0.42, 1, 1, 9, 5));
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, x);
      const k = Math.hypot(x, z) < 0.01 ? 0 : 0.8 + 0.22 * Math.sin(a * 3 + kind * 2 + y * 5) + 0.12 * Math.sin(a * 7 + y * 13 + kind);
      p.setXYZ(i, x * k, y + 0.5 + 0.06 * Math.sin(a * 5 + kind), z * k);
    }
    g.computeVertexNormals();
    return g;
  });
  const stackMat = lambert(0xffffff, { map: cliff, flatShading: true });
  const capMat = lambert(0x6d7a3f, { flatShading: true });
  const stacks: { x: number; z: number; r: number; h: number }[] = [];
  for (let z = 60; z > -STRIP_LENGTH - 500; z -= 130 + rand() * 210)
    for (let n = 1 + Math.floor(rand() * 2.4); n > 0; n--) {
      const k = rand();
      const s = { x: E + 38 + rand() * 62, z: z + (rand() - 0.5) * 60, r: 3 + k * 5, h: 5 + k * 13 };
      stacks.push(s);
      const m = new T.Mesh(stackGeo[stacks.length % 3], stackMat);
      m.scale.set(s.r, s.h, s.r * (0.8 + rand() * 0.6));
      m.rotation.y = rand() * 6;
      m.position.set(s.x, -5, s.z);
      shore.add(m);
      const cap = new T.Mesh(stackGeo[(stacks.length + 1) % 3], capMat);
      cap.scale.set(s.r * 0.62, 1.1, s.r * 0.56);
      cap.position.set(s.x, s.h - 5.55, s.z);
      shore.add(cap);
      for (let i = small ? 1 : 3; i > 0; i--) {
        const [a, r] = [rand() * 6.28, 0.6 + rand() * 1.5];
        const low = new T.Mesh(stackGeo[i % 3], stackMat);
        low.scale.set(r, 2.4 + rand() * 1.6, r * 1.2);
        low.position.set(s.x + Math.cos(a) * (s.r + 1 + rand() * 4), -5, s.z + Math.sin(a) * (s.r + 1 + rand() * 4));
        shore.add(low);
      }
    }
  /* Headlands: the cliff pushes out to sea every few hundred metres, so its height shows from the road. */
  const headGeo = own(new T.CylinderGeometry(0.8, 1, 1, 22, 6));
  {
    const [p, uv] = [headGeo.attributes.position, headGeo.attributes.uv];
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, x);
      const k = 1 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7 + y * 4) + 0.05 * Math.sin(a * 13 + y * 9);
      p.setXYZ(i, x * k, y - 0.5, z * k);
      if (i < 23 * 7) uv.setXY(i, uv.getY(i) * 1.1, uv.getX(i) * 9);
      else uv.setXY(i, x * 2.4, z * 2.4);
    }
    headGeo.computeVertexNormals();
  }
  const headMat = own(landscape(T, solid(T, !small, { color: 0x67703f }), { dry: 0xa9925a, soil: 0x8a5f40, rock: 0x9b8468, dryness: 0.5, bare: 0.34, bump: 1.3 }));
  const heads: { x: number; y: number; z: number; reach: number; wide: number }[] = [];
  for (let z = -150; z > -STRIP_LENGTH - 700; z -= 330 + rand() * 260) {
    const m = new T.Mesh(headGeo, headMat);
    const [reach, wide] = [32 + rand() * 24, 24 + rand() * 26];
    m.scale.set(reach, DROP + 5, wide);
    m.position.set(E + 9, -1.4 - rand() * 1.6, z);
    root.add(m);
    heads.push({ x: E + 9, y: m.position.y, z, reach, wide });
  }
  const waves = createWaves(T, shore, { shore: E + 20, foam: foamTex, small, sea: ocean.uniforms });
  ocean.uniforms.seaWide.value = waves.wide;
  const road = paint(512, 512, (g) => {
    g.fillStyle = "#83868a";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,.09)" : "rgba(30,32,36,.16)";
      g.fillRect(rand() * 512, rand() * 512, 1.5, 1.5);
    }
    for (const c of [256 - 109, 256 + 109]) {
      const grd = g.createLinearGradient(c - 34, 0, c + 34, 0);
      grd.addColorStop(0, "rgba(38,40,44,0)");
      grd.addColorStop(0.5, "rgba(38,40,44,.42)");
      grd.addColorStop(1, "rgba(38,40,44,0)");
      g.fillStyle = grd;
      g.fillRect(c - 34, 0, 68, 512);
    }
    g.fillStyle = "#eef1f4";
    g.fillRect(12, 0, 6, 512);
    g.fillRect(494, 0, 6, 512);
    /* Solid double yellow, like the real road. */
    g.fillStyle = "#e9b526";
    g.fillRect(247, 0, 5, 512);
    g.fillRect(260, 0, 5, 512);
  });
  const paved = ROAD_END + BEHIND;
  const middle = BEHIND - paved / 2;
  road.repeat.set(1, paved / 16);
  const strip = new T.Mesh(own(new T.PlaneGeometry(HALF_WIDTH * 2, paved)), own(solid(T, !small, { map: road, roughness: 0.8 })));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0, middle);
  root.add(strip);
  (strip.material as THREE.Material).userData.wet = 1;
  (sandMat as THREE.Material).userData.wet = 0.2;

  /* Steel guard rail on posts, the length of the road, with reflectors that make the speed readable. */
  const railTex = paint(64, 64, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 64);
    [["0", "#dfe5ea"], ["0.2", "#8c959e"], ["0.42", "#f2f5f7"], ["0.55", "#79828b"], ["0.8", "#e3e8ec"], ["1", "#6d757e"]].forEach(([at, c]) => grd.addColorStop(Number(at), c));
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "rgba(30,36,42,.6)";
    g.fillRect(0, 0, 1.5, 64);
  });
  railTex.repeat.set(paved / 4, 1);
  const railGeo = own(new T.BoxGeometry(paved, 0.42, 0.09));
  const railMat = lambert(0xffffff, { map: railTex });
  const curbGeo = own(new T.BoxGeometry(0.34, 0.86, paved));
  const curbMat = lambert(0xa9a89f);
  for (const x of [-1, 1]) {
    const w = new T.Mesh(railGeo, railMat);
    w.rotation.y = Math.PI / 2;
    w.position.set(x * (HALF_WIDTH + 0.12), 0.72, middle);
    root.add(w);
    /* A concrete curb fills in under the rail, down past the edge of the pavement. */
    const curb = new T.Mesh(curbGeo, curbMat);
    curb.position.set(x * (HALF_WIDTH + 0.16), 0.11, middle);
    root.add(curb);
  }

  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const at = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx) =>
    m4.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), new T.Vector3(sx, sy, sz)).clone();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], to: THREE.Object3D = root) => {
    const mesh = own(new T.InstancedMesh(geo, mat, list.length));
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    to.add(mesh);
  };
  const metal = lambert(0x3a414b);
  const posts: THREE.Matrix4[] = [];
  const eyes: THREE.Matrix4[] = [];
  for (let z = BEHIND; z > -ROAD_END; z -= 4)
    for (const x of [-1, 1]) {
      posts.push(at(x * (HALF_WIDTH + 0.27), 0.3, z));
      if (z % 12 === 0) eyes.push(at(x * (HALF_WIDTH + 0.06), 1, z));
    }
  scatter(own(new T.BoxGeometry(0.16, 1.4, 0.18)), lambert(0x5d4a37), posts);
  scatter(own(new T.BoxGeometry(0.05, 0.14, 0.1)), own(new T.MeshBasicMaterial({ color: 0xffa62b })), eyes);

  /* Driftwood and rocks on the beach. */
  const put = (n: number, geo: THREE.BufferGeometry, mat: THREE.Material, place: () => THREE.Matrix4, to?: THREE.Object3D) => scatter(own(geo), mat, Array.from({ length: n }, place), to);
  const along = () => BEHIND - rand() * long;
  const onSand = (out: number, up: number, turn: number, ...size: number[]) => at(E + out, beach(E + out) + up, along(), turn, ...size);
  put(70, new T.CylinderGeometry(0.16, 0.24, 1, 6).rotateX(Math.PI / 2), lambert(0xa99a86), () => onSand(13 + rand() * 9, 0.12, rand() * 6, 1, 1, 2 + rand() * 4), shore);
  put(260, new T.DodecahedronGeometry(1, 0), lambert(0x6d6155, { flatShading: true }), () => onSand(20 + rand() * 16, 0.05, rand() * 6, 0.5 + rand() * 1.6, 0.4 + rand() * 1.1), shore);
  /* Dune plants under the cliff and a line of kelp left by the last tide. */
  const some = small ? 0.4 : 1;
  scatter(land.brush[1], land.kit.leaves, Array.from({ length: Math.round(420 * some) }, () => onSand(1 + rand() ** 1.6 * 11, -0.1, rand() * 6, 0.4 + rand() * 0.8, 0.35 + rand() * 0.4)), shore);
  put(Math.round(700 * some), new T.IcosahedronGeometry(0.5, 0).scale(1, 0.16, 0.5), lambert(0x4a4024, { flatShading: true }), () => onSand(16.5 + rand() * 1.6, 0.05, rand() * 6, 0.4 + rand() * 1.4), shore);
  /* Brush, rocks and wind-bent cypress on top of each headland. */
  const onHead = (h: (typeof heads)[number], size: number, tall: number, edge = 0.72) => {
    const [a, r] = [rand() * 3.14 - 1.57, Math.sqrt(rand()) * edge];
    return at(h.x + Math.cos(a) * r * h.reach, h.y - 0.15 * size, h.z + Math.sin(a) * r * h.wide, rand() * 6, size, size * tall);
  };
  const perHead = (n: number, make: (h: (typeof heads)[number]) => THREE.Matrix4) => heads.flatMap((h) => Array.from({ length: n }, () => make(h)));
  scatter(land.brush[0], land.kit.leaves, perHead(small ? 14 : 40, (h) => onHead(h, 0.7 + rand() * 1.3, 0.7)));
  scatter(own(new T.DodecahedronGeometry(1, 0)), stackMat, perHead(small ? 4 : 12, (h) => onHead(h, 0.4 + rand() * 1.4, 0.7, 0.78)));
  const bent = perHead(small ? 2 : 4, (h) => onHead(h, 0.8 + rand() * 0.5, 0.85, 0.55));
  scatter(land.kit.parts.cypress.bark, land.kit.bark, bent);
  scatter(land.kit.parts.cypress.leaves, land.kit.leaves, bent);
  /* Arches at the start and at each finish line. */
  const sign = (text: string, bg: string, fg: string) =>
    paint(1024, 160, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 1024, 160);
      g.fillStyle = fg;
      g.font = "800 104px Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 512, 86);
    });
  const checks = paint(256, 64, (g) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? "#f4f6f8" : "#14181f";
        g.fillRect(i * 16, j * 16, 16, 16);
      }
  });
  const legGeo = own(new T.BoxGeometry(0.45, 7.4, 0.45));
  const faceGeo = own(new T.BoxGeometry(HALF_WIDTH * 2 + 2, 2.2, 0.4));
  const lineGeo = own(new T.PlaneGeometry(HALF_WIDTH * 2, 1.8));
  const checkMat = lambert(0xffffff, { map: checks });
  const arch = (z: number, text: string, bg: string, fg = "#ffffff") => {
    const face = own(new T.MeshBasicMaterial({ map: sign(text, bg, fg) }));
    const b = new T.Mesh(faceGeo, [metal, metal, metal, metal, face, face]);
    b.position.set(0, 6.6, z);
    root.add(b);
    for (const x of [-1, 1]) {
      const l = new T.Mesh(legGeo, metal);
      l.position.set(x * (HALF_WIDTH + 0.8), 3.7, z);
      root.add(l);
    }
    checkMat.polygonOffset = true;
    checkMat.polygonOffsetFactor = -1;
    checkMat.polygonOffsetUnits = -4;
    const line = new T.Mesh(lineGeo, checkMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.012, z);
    root.add(line);
  };
  arch(-1.4, "AMP WORKSHOP", "#0b1017");
  const LABEL: Record<string, string> = { eighth: "1/8 MILE", quarter: "1/4 MILE", half: "1/2 MILE" };
  for (const d of DISTANCES) arch(-d.meters, LABEL[d.id], "#c2342a");
  arch(-STRIP_LENGTH + 700, "BRAKE", "#f2c230", "#14181f");

  /* The end: a slide has taken the road. Cones across it, slabs broken loose, and the hill lying on the rest. */
  {
    const dirt = new T.Mesh(own(new T.PlaneGeometry(HALF_WIDTH * 2 + 1, 700).rotateX(-Math.PI / 2)), lambert(0x7a6246, { map: sand }));
    dirt.position.set(0, -0.1, -ROAD_END - 349);
    root.add(dirt);
    const slab = own(solid(T, !small, { color: 0x6d7074, roughness: 0.9 }));
    const slabs: THREE.Matrix4[] = [];
    for (let i = 0; i < 26; i++) {
      const [out, big] = [1.5 + (i / 26) * 12, 1.1 + rand() * 1.7];
      const tip = Math.min(0.55, 0.08 + out * 0.04);
      slabs.push(m4.compose(new T.Vector3((rand() - 0.5) * 14.5, -0.1 + tip * big * 0.25, -ROAD_END - out), q.setFromEuler(e.set((rand() - 0.5) * tip * 2, rand() * 6, (rand() - 0.5) * tip * 2)), new T.Vector3(big, 0.24, big * (0.6 + rand() * 0.5))).clone());
    }
    scatter(own(new T.BoxGeometry(1, 1, 1)), slab, slabs);
    const slide = new T.Mesh(headGeo, headMat);
    slide.scale.set(17, 13, 24);
    slide.position.set(-5, 1.2, -ROAD_END - 36);
    root.add(slide);
    scatter(own(new T.DodecahedronGeometry(1, 0)), stackMat, Array.from({ length: small ? 24 : 60 }, () => {
      const out = 9 + rand() * 14;
      return at((rand() - 0.5) * 15, 0.1, -ROAD_END - out, rand() * 6, 0.25 + rand() * out * 0.06, 0.25 + rand() * out * 0.05);
    }));
    const cones: THREE.Matrix4[] = [];
    for (let i = 0; i < 9; i++) cones.push(at(-7.2 + i * 1.8, 0, -ROAD_END));
    /* Two lines of them close in from the rails, so the end is seen coming. */
    for (let i = 1; i < 9; i++) for (const side of [-1, 1]) cones.push(at(side * Math.min(7.3, 4.6 + i * 0.4), 0, -ROAD_END + i * 9));
    const profile = [[0.3, 0], [0.3, 0.05], [0.19, 0.06], [0.04, 0.86], [0, 0.86]].map(([r, y]) => new T.Vector2(r, y));
    scatter(own(new T.LatheGeometry(profile, 12)), lambert(0xff5a14, { emissive: 0x3a1200 }), cones);
    scatter(own(new T.CylinderGeometry(0.105, 0.145, 0.2, 12, 1, true).translate(0, 0.44, 0)), own(new T.MeshBasicMaterial({ color: 0xf4f6f8 })), cones);
  }

  const scenery = createScenery(T, root, { small, rand, along, dropTo: -DROP });

  /* A sky that travels with the bike. */
  const skyGeo = own(new T.SphereGeometry(900, 24, 12));
  const sky = new T.Mesh(skyGeo, own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  /* Mountains on the land side, coming down to the sea in capes far ahead. */
  const ranges = createRanges(T, sky, { map: "drag", small, tall: 300, mask: (dx) => Math.min(1, Math.max(0, (0.34 - dx) / 0.5)) });
  const setDaylight = (day: boolean, rain = false) => {
    const grey = day && rain;
    const p = skyGeo.attributes.position;
    const low = new T.Color(grey ? 0xa3b0b8 : day ? 0xd4e6ee : 0x1b2236);
    const high = new T.Color(grey ? 0x5b6671 : day ? 0x3b82cb : 0x04070e);
    const out = new Float32Array(p.count * 3);
    const c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      c.copy(low).lerp(high, Math.min(1, Math.max(0, p.getY(i) / 700)) ** 0.6);
      out.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new T.BufferAttribute(out, 3));
    ocean.set(day, rain, low, high);
    scenery.set(day, rain);
    ranges.set(day, rain, low.getHex());
    scene.fog = new T.Fog(low.getHex(), day ? (rain ? 140 : 240) : 120, (day ? (rain ? 760 : 900) : 760) * further());
  };
  setDaylight(false);
  land.step(START.z);

  const bounds = { minX: -HALF_WIDTH, maxX: HALF_WIDTH, minZ: -STRIP_LENGTH, maxZ: BEHIND };
  const box = { x1: bounds.minX, z1: bounds.minZ, x2: bounds.maxX, z2: bounds.maxZ };
  return {
    far: SEA_REACH + 400,
    spawn: START,
    activeChunks: 1,
    totalChunks: 1,
    trafficCounts: { cyclists: 0, cars: 0 },
    roadHalf: HALF_WIDTH,
    bounds,
    ramps: [],
    obstacles: [],
    update: (x, z, now) => {
      sky.position.set(x, 0, z);
      /* The ranges ahead start twice as far off and creep closer all the way down the road. */
      ranges.root.scale.z = 1.9 - 0.9 * Math.min(1, Math.max(0, -z / ROAD_END)) ** 0.6;
      land.step(z);
      waves.step(z, now);
      ocean.step(x, z, now, OUT + E + 20, waves.span(z));
      scenery.step(x, z, now);
    },
    roar: waves.roar,
    collides: () => false,
    inWater: () => false,
    outOfBounds: () => false,
    heightAt: () => 0,
    surfaceAt: () => "road",
    sampleMinimap: () => ({ roads: [], bridges: [], tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: () => [],
    trafficNear: () => [],
    setTrafficDensity: () => {},
    setDaylight,
    districtAt: () => "Drag strip",
    dispose() {
      waves.dispose();
      ocean.dispose();
      land.dispose();
      scenery.dispose();
      ranges.dispose();
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
