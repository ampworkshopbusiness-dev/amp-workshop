/**
 * The vented number plate: a polished folded shell with a wire mesh window either side of the number,
 * blue titanium bolts and a clamp on each side. Laid out flat on a 1000-wide drawing seen from the
 * front, y down, then bent round the fork. The stock lamp looks through the middle, so with that one
 * the mesh moves out to the sides and the number goes below it.
 */
import type * as THREE from "three";
import { plateTexture, printed } from "./bikeTextures";
import { fuse } from "./hardware";

type Three = typeof import("three");
type P2 = readonly [number, number];

const PX = 0.00023;
const TOP = 1.058;
/** Drawing to bike: across (toward the rider's right) and up. */
const across = (px: number) => -px * PX;
const up = (py: number) => TOP - py * 0.0002;
/** How far the fork legs run forward for each meter down. */
const LEAN = 0.257 / 0.6;
/** Front of the plate. Flat in the middle, folded back at the shoulders, leaning with the fork. */
const fold = (z: number) => {
  const t = Math.max(0, Math.abs(z) - 0.066);
  return 0.4 * z * z + (t * t) / (t + 0.0228);
};
const front = (y: number, z: number) => 0.424 - (y - 0.952) * 0.36 - fold(z);
const slope = (z: number) => (fold(z + 1e-4) - fold(z - 1e-4)) / 2e-4;

const HALF: P2[] = [[0, 90], [120, 68], [260, 24], [350, 2], [420, 6], [447, 40], [455, 135], [470, 235], [498, 335], [500, 405], [476, 525], [470, 625], [466, 705], [438, 805], [374, 908], [355, 930], [334, 922], [326, 878], [292, 826], [0, 1008]];
const MESH = {
  open: [[[-448, 400], [-116, 400], [-196, 726], [-346, 726], [-446, 545]], [[140, 400], [446, 400], [446, 545], [349, 726], [58, 726]]],
  lamp: [[[-448, 400], [-252, 400], [-252, 726], [-346, 726], [-446, 545]], [[252, 400], [448, 400], [446, 545], [346, 726], [252, 726]]],
} as const satisfies Record<string, P2[][]>;
const BOLTS = { open: [[-199, 342], [199, 350], [-305, 764], [291, 768], [-462, 357], [462, 357]], lamp: [[-300, 342], [300, 342], [-305, 772], [305, 772], [-462, 357], [462, 357]] } as const;

/** Cut every triangle along lines of equal `axis`, so a flat sheet can bend without corners. */
function sliced(tris: number[][], axis: 0 | 1, cuts: number[]): number[][] {
  let list = tris;
  for (const c of cuts) {
    const next: number[][] = [];
    for (const t of list) {
      const v = [0, 1, 2].map((i) => t.slice(i * 6, i * 6 + 6));
      const over = v.map((p) => p[axis] > c);
      const n = over.filter(Boolean).length;
      if (n === 0 || n === 3) {
        next.push(t);
        continue;
      }
      const lone = over.indexOf(n === 1);
      const [a, b, d] = [v[lone], v[(lone + 1) % 3], v[(lone + 2) % 3]];
      const mix = (p: number[], q: number[]) => p.map((x, i) => x + ((q[i] - x) * (c - p[axis])) / (q[axis] - p[axis]));
      const [ab, ad] = [mix(a, b), mix(a, d)];
      next.push([...a, ...ab, ...ad], [...ab, ...b, ...d], [...ab, ...d, ...ad]);
    }
    list = next;
  }
  return list;
}

/** Bends flat triangles (across, up, out; then their normals) round the fork, with the print laid on from the front. */
function bent(T: Three, tris: number[][]): THREE.BufferGeometry {
  const [pos, nor, uv]: [number[], number[], number[]] = [[], [], []];
  const n = new T.Vector3();
  for (const t of tris)
    /* The drawing is seen from the front, which turns every triangle round: back to front keeps the face outside. */
    for (const i of [12, 6, 0]) {
      const [z, y, d, nz, ny, nd] = t.slice(i, i + 6);
      pos.push(front(y, z) + d, y, z);
      n.set(nd, ny + nd * 0.36, nz + nd * slope(z)).normalize();
      nor.push(n.x, n.y, n.z);
      uv.push((0.13 - z) / 0.26, (y - 0.829) / 0.26);
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.Float32BufferAttribute(nor, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  return geo;
}

/** The stretch of a line inside a window, or null. */
function inside(a: P2, b: P2, win: readonly P2[]): [P2, P2] | null {
  let [t0, t1] = [0, 1];
  const d = [b[0] - a[0], b[1] - a[1]];
  for (let i = 0; i < win.length; i++) {
    const [p, q] = [win[i], win[(i + 1) % win.length]];
    const nx = -(q[1] - p[1]);
    const ny = q[0] - p[0];
    const [at, by] = [(a[0] - p[0]) * nx + (a[1] - p[1]) * ny, d[0] * nx + d[1] * ny];
    if (Math.abs(by) < 1e-9) {
      if (at < 0) return null;
    } else if (by > 0) t0 = Math.max(t0, -at / by);
    else t1 = Math.min(t1, -at / by);
  }
  const point = (t: number): P2 => [a[0] + d[0] * t, a[1] + d[1] * t];
  return t1 - t0 > 1e-3 ? [point(t0), point(t1)] : null;
}

function wires(T: Three, windows: readonly (readonly P2[])[], high: boolean): THREE.BufferGeometry {
  const tris: number[][] = [];
  const w = 0.00052;
  const wire = (a: P2, b: P2, d: number) => {
    const steps = high ? 5 : 2;
    const p = (k: number) => [across(a[0] + ((b[0] - a[0]) * k) / steps), up(a[1] + ((b[1] - a[1]) * k) / steps)];
    const [z0, y0] = p(0);
    const [z1, y1] = p(steps);
    const l = Math.hypot(z1 - z0, y1 - y0);
    const [sz, sy] = [(-(y1 - y0) / l) * w, ((z1 - z0) / l) * w];
    for (let k = 0; k < steps; k++) {
      const [s, e] = [p(k), p(k + 1)];
      /* Two faces that meet in a ridge, which is all a thin wire ever shows. */
      for (const m of [1, -1]) {
        const n = [(sz / w) * m * 0.7, (sy / w) * m * 0.7, 0.7];
        const edge = (q: number[]) => [q[0] + sz * m, q[1] + sy * m, d, ...n];
        const ridge = (q: number[]) => [q[0], q[1], d + w, 0, 0, 1];
        tris.push([...edge(s), ...edge(e), ...ridge(s)], [...ridge(s), ...edge(e), ...ridge(e)]);
      }
    }
  };
  for (const win of windows)
    for (let c = -1400; c < 1900; c += high ? 42 : 60)
      for (const m of [0.66, -0.66]) {
        const got = inside([-600, c - 600 * m], [600, c + 600 * m], win);
        if (got) wire(...got, m > 0 ? -0.0036 : -0.003);
      }
  return bent(T, tris);
}

/** The plate itself, and where it leaves the lamp room. */
function shell(T: Three, windowed: boolean, high: boolean): THREE.BufferGeometry {
  const at = ([x, y]: P2) => new T.Vector2(across(x), up(y));
  const bevel = 0.0016;
  const outline = new T.Shape([...HALF, ...HALF.slice(1, -1).reverse().map(([x, y]): P2 => [-x, y])].map(at));
  for (const win of MESH[windowed ? "lamp" : "open"]) outline.holes.push(new T.Path((win as readonly P2[]).map(at)));
  if (windowed) {
    const [h, r, y] = [0.0505, 0.016, 0.952];
    const hole = new T.Path();
    hole.absarc(h - r, y + h - r, r, 0, Math.PI / 2, false);
    hole.absarc(r - h, y + h - r, r, Math.PI / 2, Math.PI, false);
    hole.absarc(r - h, y - h + r, r, Math.PI, Math.PI * 1.5, false);
    hole.absarc(h - r, y - h + r, r, Math.PI * 1.5, Math.PI * 2, false);
    hole.closePath();
    outline.holes.push(hole);
  }
  const flat = new T.ExtrudeGeometry(outline, { depth: 0.0035, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: high ? 3 : 1, curveSegments: high ? 6 : 3 }).translate(0, 0, -0.0035 - bevel);
  const [p, n] = [flat.getAttribute("position"), flat.getAttribute("normal")];
  const tris: number[][] = [];
  for (let i = 0; i < p.count; i += 3) tris.push([i, i + 1, i + 2].flatMap((k) => [p.getX(k), p.getY(k), p.getZ(k), n.getX(k), n.getY(k), n.getZ(k)]));
  flat.dispose();
  /* The shoulders bend the most, so most of the cuts go there. */
  const side = high ? [0.03, 0.06, 0.068, 0.074, 0.08, 0.087, 0.095, 0.104] : [0.05, 0.072, 0.09];
  return bent(T, sliced(tris, 0, [...side.map((v) => -v).reverse(), 0, ...side]));
}

/** What is printed on it. Plain and race number are black ink on bare metal; the other designs cover the metal. */
function print(T: Three, design: string, windowed: boolean): THREE.Texture | null {
  if (design !== "black" && design !== "number") return plateTexture(T, design, windowed);
  return printed(T, (g, n) => {
    const x = (px: number) => n * (0.5 + (px * PX) / 0.26);
    const y = (py: number) => n * (1 - (up(py) - 0.829) / 0.26);
    const k = (n * PX) / 0.26;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, n, n);
    /* The satin face between the two polished shoulders. */
    g.fillStyle = "#a4a9b0";
    g.fillRect(x(-330), 0, x(330) - x(-330), n);
    for (let i = 0; i < 1400; i++) {
      g.fillStyle = i % 2 ? "rgba(255,255,255,.16)" : "rgba(40,44,52,.14)";
      g.fillRect(x(-330) + ((i * 7919) % 1000) / 1000 * (x(330) - x(-330)), ((i * 104729) % 9973) / 9973 * n, 1.5, 1.5);
    }
    g.fillStyle = g.strokeStyle = "#0b0c0f";
    g.textAlign = "center";
    g.textBaseline = "middle";
    const word = (text: string, px: number, py: number, size: number, style: string, wide: number) => {
      g.font = `${style} ${size * k}px Arial, sans-serif`;
      g.fillText(text, x(px), y(py), wide * k);
    };
    word("AMP", -148, 158, 84, "900", 170);
    word("WORKSHOP", 130, 158, 70, "400", 330);
    g.lineWidth = 5 * k;
    g.beginPath();
    g.moveTo(x(-54), y(122));
    g.lineTo(x(-54), y(194));
    g.moveTo(x(-480), y(windowed ? 222 : 232));
    g.lineTo(x(480), y(windowed ? 222 : 232));
    g.stroke();
    /* A lightning bolt at each end of the name. */
    for (const s of [-368, 368]) {
      g.beginPath();
      for (const [a, b] of [[14, -52], [-34, 12], [-4, 12], [-16, 54], [34, -12], [4, -12]]) g.lineTo(x(s + a), y(154 + b));
      g.fill();
    }
    if (design === "number") word("7", windowed ? 0 : 12, windowed ? 858 : 540, windowed ? 96 : 560, "italic 900", 300);
    else {
      /* The big slanted 1. */
      const [s, ox, oy] = windowed ? [0.2, 0, 808] : [1, 0, 280];
      g.beginPath();
      const q = (a: number, b: number): [number, number] => [x(ox + a * s), y(oy + b * s)];
      g.moveTo(...q(204, 0));
      g.lineTo(...q(-20, 0));
      g.quadraticCurveTo(...q(-70, 4), ...q(-98, 46));
      g.lineTo(...q(-152, 108));
      g.lineTo(...q(-98, 108));
      g.lineTo(...q(-182, 440));
      g.quadraticCurveTo(...q(-190, 480), ...q(-158, 508));
      g.lineTo(...q(74, 508));
      g.quadraticCurveTo(...q(34, 480), ...q(44, 440));
      g.lineTo(...q(138, 92));
      g.quadraticCurveTo(...q(150, 50), ...q(204, 0));
      g.fill();
    }
    if (!windowed) word("AMP WORKSHOP", 0, 850, 46, "italic 900", 320);
  });
}

export interface PlateMetals {
  face: (map: THREE.Texture | null) => THREE.Material;
  wire: THREE.Material;
  clamp: THREE.Material;
  strap: THREE.Material;
  bolt: THREE.Material;
  socket: THREE.Material;
}

export function drawVentedPlate(T: Three, o: { design: string; windowed: boolean; high: boolean }, m: PlateMetals, put: (geo: THREE.BufferGeometry, mat: THREE.Material, name: string) => void): THREE.Texture | null {
  const map = print(T, o.design, o.windowed);
  const set = o.windowed ? "lamp" : "open";
  put(shell(T, o.windowed, o.high), m.face(map), "plate");
  put(wires(T, MESH[set], o.high), m.wire, "plate_mesh");
  const turn = new T.Quaternion();
  const place = (geo: THREE.BufferGeometry, [px, py]: P2) => {
    const [z, y] = [across(px), up(py)];
    turn.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(1, 0.36, slope(z)).normalize());
    return geo.applyQuaternion(turn).translate(front(y, z), y, z);
  };
  const r = 0.0062;
  const seg = o.high ? 20 : 8;
  const [domes, sockets, knuckles, straps]: THREE.BufferGeometry[][] = [[], [], [], []];
  for (const b of BOLTS[set]) {
    const dome = [[r, 0], [r, 0.0008], [r * 0.9, 0.0022], [r * 0.7, 0.0032], [r * 0.45, 0.0036], [r * 0.4, 0.0012]].map(([x, y]) => new T.Vector2(x, y));
    domes.push(place(new T.LatheGeometry(dome, seg), b));
    sockets.push(place(new T.CircleGeometry(r * 0.42, 6).rotateX(-Math.PI / 2).translate(0, 0.0014, 0), b));
  }
  /* The clamp on each side: a band round the fork leg, an arm forward to the plate and three knuckles on one pin. */
  for (const s of [-1, 1])
    for (const [py, h, wide] of [[652, 0.0098, 0.0052], [706, 0.0098, 0.0042], [760, 0.0098, 0.0052]]) {
      const [z, y] = [s * 0.1115, up(py)];
      knuckles.push(new T.CylinderGeometry(wide, wide, h, o.high ? 18 : 8).translate(front(y, z) - 0.003, y, z));
    }
  for (const s of [-1, 1]) {
    const y = up(706);
    const x = 0.309 + (1.022 - y) * LEAN;
    const band = [[0.0262, -0.012], [0.029, -0.012], [0.029, 0.012], [0.0262, 0.012]].map(([a, b]) => new T.Vector2(a, b));
    straps.push(new T.LatheGeometry(band, o.high ? 28 : 12).rotateZ(Math.atan(LEAN)).translate(x, y, s * 0.086));
    const reach = front(y, s * 0.1115) - 0.003 - x;
    straps.push(new T.BoxGeometry(reach, 0.02, 0.0035).translate(x + reach / 2, y, s * 0.1125));
  }
  put(fuse(T, domes), m.bolt, "plate_bolt");
  put(fuse(T, sockets), m.socket, "plate_bolt_socket");
  put(fuse(T, knuckles), m.clamp, "plate_clamp");
  put(fuse(T, straps), m.strap, "plate_strap");
  return map;
}
