import type * as THREE from "three";
import type { FreeWorld } from "../city/layout";
import { createRanges } from "../ranges";
import { createScenery } from "./scenery";
import { createWaves } from "./waves";
import { DISTANCES, HALF_WIDTH, START, STRIP_LENGTH } from "./layout";

type Three = typeof import("three");
const BEHIND = 160;
/** The road runs along a cliff, like Highway 1: how far the beach sits below it, and how far out. */
const DROP = 15;
const OUT = 16;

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
  const mid = -STRIP_LENGTH / 2 + BEHIND / 2;
  const long = STRIP_LENGTH + BEHIND;

  /* A cliff road: surf far below on the right, bluffs on the left, and the strip between them. */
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
  const turf = paint(256, 256, grains("#6f7a45", ["rgba(52,66,30,.5)", "rgba(168,160,92,.4)", "rgba(120,104,62,.35)", "rgba(178,92,140,.25)"], 2200));
  const cliff = paint(256, 256, (g) => {
    grains("#978772", ["rgba(70,60,50,.34)", "rgba(206,194,170,.34)", "rgba(92,104,62,.3)"], 1500)(g);
    for (let y = 0; y < 256; y += 12 + rand() * 16) {
      g.fillStyle = `rgba(84,62,40,${0.16 + rand() * 0.26})`;
      g.fillRect(0, y, 256, 2 + rand() * 5);
    }
  });
  const turfMat = lambert(0xffffff, { map: turf, side: T.DoubleSide });
  const cliffMat = lambert(0xffffff, { map: cliff, side: T.DoubleSide });
  ribbon([[-E, -0.06], [-E - 3, -0.02], [-E - 12, 0.4], [-E - 20, 1.6]], turfMat, 0.09);
  /* The ocean side: a strip of turf behind the rail, then straight down. */
  ribbon([[E, -0.06], [E + 1.6, -0.12], [E + 3.4, -0.5]], turfMat, 0.09);
  ribbon([[E + 3.2, -0.42], [E + 5, -4.5], [E + 8.5, -10], [E + 12, -13.6], [E + OUT + 2, -DROP - 0.2]], cliffMat, 0.06, 1, true);
  ribbon([[-E - 19, 1.3], [-E - 23, 6], [-E - 28, 12.5], [-E - 33, 17]], cliffMat, 0.06, 1.7);
  ribbon([[-E - 32, 16.2], [-E - 52, 21], [-E - 95, 31], [-E - 170, 52], [-E - 300, 74], [-E - 420, 66]], turfMat, 0.03, 1);

  /* The sea: one sheet of ripples sliding under another, and lines of surf coming in. */
  const ripples = paint(256, 256, (g) => {
    g.fillStyle = "#1f6f8c";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const [x, y, w] = [rand() * 256, rand() * 256, 14 + rand() * 46];
      g.strokeStyle = rand() < 0.5 ? "rgba(150,216,226,.3)" : "rgba(8,48,72,.4)";
      g.lineWidth = 1 + rand() * 2;
      for (const ox of [0, -256]) {
        g.beginPath();
        g.moveTo(x + ox, y);
        g.quadraticCurveTo(x + ox + w / 2, y - 5, x + ox + w, y);
        g.stroke();
      }
    }
  });
  const seaMat = own(new T.MeshPhongMaterial({ color: 0xffffff, map: ripples, shininess: 70, specular: 0x557788 }));
  const sea = new T.Mesh(own(new T.PlaneGeometry(860, long + 1600).rotateX(-Math.PI / 2)), seaMat);
  ripples.repeat.set(34, (long + 1600) / 25);
  sea.position.set(E + 40 + 430, -3.7, mid);
  sea.userData.noShade = true;
  shore.add(sea);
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
  /* Rocks standing in the surf, for the waves to break on. */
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
  for (let z = -150; z > -STRIP_LENGTH - 700; z -= 330 + rand() * 260) {
    const m = new T.Mesh(headGeo, [cliffMat, turfMat, turfMat]);
    const [reach, wide] = [24 + rand() * 16, 24 + rand() * 20];
    m.scale.set(reach, DROP + 5, wide);
    m.position.set(E + 9, -1.4 - rand() * 1.6, z);
    root.add(m);
  }
  const waves = createWaves(T, shore, { shore: E + 20, foam: foamTex, stacks, small });
  const road = paint(512, 512, (g) => {
    g.fillStyle = "#35383d";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.14)";
      g.fillRect(rand() * 512, rand() * 512, 1.5, 1.5);
    }
    for (const c of [256 - 109, 256 + 109]) {
      const grd = g.createLinearGradient(c - 34, 0, c + 34, 0);
      grd.addColorStop(0, "rgba(6,7,9,0)");
      grd.addColorStop(0.5, "rgba(6,7,9,.62)");
      grd.addColorStop(1, "rgba(6,7,9,0)");
      g.fillStyle = grd;
      g.fillRect(c - 34, 0, 68, 512);
    }
    g.fillStyle = "#eef1f4";
    g.fillRect(12, 0, 6, 512);
    g.fillRect(494, 0, 6, 512);
    g.fillStyle = "#f2c230";
    g.fillRect(252, 0, 8, 256);
  });
  road.repeat.set(1, long / 16);
  const strip = new T.Mesh(own(new T.PlaneGeometry(HALF_WIDTH * 2, long)), lambert(0xffffff, { map: road }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0, mid);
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
  railTex.repeat.set(long / 4, 1);
  const railGeo = own(new T.BoxGeometry(long, 0.42, 0.09));
  const railMat = lambert(0xffffff, { map: railTex });
  for (const x of [-1, 1]) {
    const w = new T.Mesh(railGeo, railMat);
    w.rotation.y = Math.PI / 2;
    w.position.set(x * (HALF_WIDTH + 0.12), 0.72, mid);
    root.add(w);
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
  const lampMat = own(new T.MeshBasicMaterial({ color: 0xfff0cc }));
  const poles: THREE.Matrix4[] = [];
  const heads: THREE.Matrix4[] = [];
  for (let z = BEHIND - 20; z > -STRIP_LENGTH; z -= 40)
    for (const x of [-1, 1]) {
      poles.push(at(x * (HALF_WIDTH + 1.6), 4.5, z));
      heads.push(at(x * (HALF_WIDTH + 0.6), 9, z));
    }
  scatter(own(new T.CylinderGeometry(0.09, 0.14, 9, 6)), metal, poles);
  scatter(own(new T.BoxGeometry(2.2, 0.16, 0.5)), lampMat, heads);
  const posts: THREE.Matrix4[] = [];
  const eyes: THREE.Matrix4[] = [];
  for (let z = BEHIND; z > -STRIP_LENGTH; z -= 4)
    for (const x of [-1, 1]) {
      posts.push(at(x * (HALF_WIDTH + 0.27), 0.3, z));
      if (z % 12 === 0) eyes.push(at(x * (HALF_WIDTH + 0.06), 1, z));
    }
  scatter(own(new T.BoxGeometry(0.16, 1.4, 0.18)), lambert(0x5d4a37), posts);
  scatter(own(new T.BoxGeometry(0.05, 0.14, 0.1)), own(new T.MeshBasicMaterial({ color: 0xffa62b })), eyes);

  /* Dune grass, driftwood, sea stacks, wind-bent cypress and palms. */
  const put = (n: number, geo: THREE.BufferGeometry, mat: THREE.Material, place: () => THREE.Matrix4, to?: THREE.Object3D) => scatter(own(geo), mat, Array.from({ length: n }, place), to);
  const along = () => BEHIND - rand() * long;
  const onSand = (out: number, up: number, turn: number, ...size: number[]) => at(E + out, beach(E + out) + up, along(), turn, ...size);
  const blade: number[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * 6.283;
    const [c, n] = [Math.cos(a), Math.sin(a)];
    blade.push(c * 0.1 - n * 0.05, 0, n * 0.1 + c * 0.05, c * 0.1 + n * 0.05, 0, n * 0.1 - c * 0.05, c * 0.62, 0.95 - (i % 3) * 0.2, n * 0.62);
  }
  const tuft = new T.BufferGeometry();
  tuft.setAttribute("position", new T.Float32BufferAttribute(blade, 3));
  tuft.computeVertexNormals();
  put(2600, tuft, lambert(0x9aa05a, { side: T.DoubleSide }), () => at(E + 0.5 + rand() * 2.9, -0.35, along(), rand() * 6, 0.6 + rand() * 0.8));
  put(2200, tuft.clone(), lambert(0x6f7d3c, { side: T.DoubleSide }), () => at(-E - 2 - rand() * 14, 0, along(), rand() * 6, 0.7 + rand() * 1));
  put(760, new T.IcosahedronGeometry(1, 1), lambert(0x4e6a3a, { flatShading: true }), () => at(-E - 8 - rand() * 9, 0.4, along(), rand() * 6, 0.6 + rand() * 1.2, 0.5 + rand() * 0.6));
  put(70, new T.CylinderGeometry(0.16, 0.24, 1, 6).rotateX(Math.PI / 2), lambert(0xa99a86), () => onSand(13 + rand() * 9, 0.12, rand() * 6, 1, 1, 2 + rand() * 4), shore);
  put(46, new T.DodecahedronGeometry(1, 1), lambert(0x5a4d42, { flatShading: true }), () => at(E + 95 + rand() * 190, -4, along(), rand() * 6, 6 + rand() * 12, 8 + rand() * 24, 6 + rand() * 12), shore);
  put(260, new T.DodecahedronGeometry(1, 0), lambert(0x6d6155, { flatShading: true }), () => onSand(20 + rand() * 16, 0.05, rand() * 6, 0.5 + rand() * 1.6, 0.4 + rand() * 1.1), shore);
  const cypress: THREE.Matrix4[] = [];
  for (let i = 0; i < 420; i++) {
    const back = rand() * 70;
    cypress.push(at(-E - 36 - back, 16.6 + back * 0.21, along(), -0.4 + rand() * 0.8, 0.8 + rand() * 0.9));
  }
  scatter(own(new T.CylinderGeometry(0.16, 0.34, 5, 6).translate(0, 2.2, 0)), lambert(0x5c4a3a), cypress);
  /* The wind off the sea has pushed every crown inland. */
  const crown = new T.IcosahedronGeometry(1, 1);
  crown.scale(3.6, 1, 2.6).translate(-1.7, 5.2, 0);
  scatter(own(crown), lambert(0x2f4a30, { flatShading: true }), cypress);
  const palms: THREE.Matrix4[] = [];
  for (let z = 40; z > -STRIP_LENGTH; z -= 40) palms.push(at(-E - 5 - rand() * 2, 0, z, rand() * 6, 0.9 + rand() * 0.35));
  scatter(own(new T.CylinderGeometry(0.15, 0.27, 9.4, 7).translate(0, 4.7, 0)), lambert(0x8a7256), palms);
  const frond: number[] = [];
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * 6.283;
    const droop = 0.4 + (i % 3) * 0.55;
    const p = (r: number, w: number): [number, number, number] => [Math.cos(a) * r - Math.sin(a) * w, 9.4 + Math.sin(r * 0.95) * 0.9 - droop * (r / 3.1) ** 2, Math.sin(a) * r + Math.cos(a) * w];
    for (let k = 0; k < 4; k++) {
      const [r0, r1] = [(k * 3.1) / 4, ((k + 1) * 3.1) / 4];
      const [w0, w1] = [0.36 * Math.sin(0.5 + r0 * 0.8), 0.36 * Math.sin(0.5 + r1 * 0.8)];
      const [q0, q1, q2, q3] = [p(r0, -w0), p(r0, w0), p(r1, w1), p(r1, -w1)];
      frond.push(...q0, ...q1, ...q2, ...q0, ...q2, ...q3);
    }
  }
  const fronds = own(new T.BufferGeometry());
  fronds.setAttribute("position", new T.Float32BufferAttribute(frond, 3));
  fronds.computeVertexNormals();
  scatter(fronds, lambert(0x4a7a3c, { side: T.DoubleSide }), palms);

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
  const LABEL: Record<string, string> = { eighth: "1/8 MILE", quarter: "1/4 MILE", mile: "1 MILE" };
  for (const d of DISTANCES) arch(-d.meters, LABEL[d.id], "#c2342a");
  arch(-STRIP_LENGTH + 700, "BRAKE", "#f2c230", "#14181f");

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
    seaMat.color.setHex(day ? (rain ? 0x8fa0a6 : 0xc4d8dc) : 0x2c3a50);
    waves.set(day, rain);
    scenery.set(day, rain);
    ranges.set(day, rain, low.getHex());
    scene.fog = new T.Fog(low.getHex(), day ? 220 : 120, day ? 980 : 760);
  };
  setDaylight(false);

  const bounds = { minX: -HALF_WIDTH, maxX: HALF_WIDTH, minZ: -STRIP_LENGTH, maxZ: BEHIND };
  const box = { x1: bounds.minX, z1: bounds.minZ, x2: bounds.maxX, z2: bounds.maxZ };
  return {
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
      ripples.offset.set(now * 0.02, now * 0.011);
      waves.step(z, now);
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
      scenery.dispose();
      ranges.dispose();
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
