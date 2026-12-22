/**
 * The Lab's room: a battery on a bench in a dark warehouse, with three live monitors behind it.
 *
 * `set()` takes the settings from the panel. A new battery drops onto the bench while the old
 * one fades, and every monitor redraws from the same figures the panel shows. The Simulation
 * page uses the same room with the starting settings as its preview.
 */
import type * as THREE from "three";
import { copy } from "../../data/copy";
import { CELLS, cellOf, CHARGES, graphOf, LAB_DEFAULTS, liveAt, POINTS, runLab, SAG_OFF, SAG_ON, SAG_SECONDS, SAG_TRIP, type Axis, type Graph, type GraphId, type LabSettings } from "../../lib/labModel";
import type { Diorama } from "./scenes";

type Three = typeof import("three");
/** The first five are buttons and tap targets. The last two are where a tab opens. */
export type LabView = "speed" | "limits" | "room" | "pack" | "one" | "two" | "big";

const TONES = { blue: "#35c8ff", pink: "#ff5fae", green: "#2effa4", ink: "#e8f1ff", red: "#ff5a6b", amber: "#ffc53d" } as const;

/** What the camera frames in each view: a point, and how much around it has to fit. */
const VIEWS: Record<LabView, { at: [number, number, number]; w: number; h: number; tilt: number; yaw?: number }> = {
  room: { at: [0, 1.86, -0.72], w: 2.6, h: 2.62, tilt: 0.17 },
  pack: { at: [0, 1.0, 0.06], w: 1.6, h: 0.85, tilt: 0.5 },
  speed: { at: [-0.2, 2.24, -1.2], w: 2.5, h: 2.1, tilt: 0.02, yaw: 0.26 },
  limits: { at: [-0.06, 2.24, -1.2], w: 2.5, h: 2.1, tilt: 0.02, yaw: -0.26 },
  one: { at: [-0.62, 1.6, -1.15], w: 1.24, h: 0.8, tilt: 0.02 },
  two: { at: [0.62, 1.6, -1.15], w: 1.24, h: 0.8, tilt: 0.02 },
  big: { at: [0, 2.6, -1.3], w: 2.5, h: 1.42, tilt: 0 },
};

export function createLab(T: Three, o: { small?: boolean; still?: boolean; onLand?: () => void; onCell?: () => void } = {}) {
  const scene = new T.Scene();
  scene.background = new T.Color(0x04060b);
  scene.fog = new T.Fog(0x04060b, 6, 17);
  const camera = new T.PerspectiveCamera(36, 1.4, 0.05, 40);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(x: O): O => (owned.push(x), x);
  const mat = (color: number, roughness: number, metalness: number, more: THREE.MeshStandardMaterialParameters = {}) => own(new T.MeshStandardMaterial({ color, roughness, metalness, ...more }));
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = scene) => {
    const mesh = new T.Mesh(own(geo), m);
    mesh.position.set(x, y, z);
    to.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => new T.BoxGeometry(w, h, d);
  const steel = mat(0x2a313c, 0.5, 0.7);
  const dark = mat(0x10141b, 0.8, 0.2);
  const strip = own(new T.MeshBasicMaterial({ color: 0x35c8ff }));
  const pink = own(new T.MeshBasicMaterial({ color: 0xd64bff }));

  /* The shell of the building: floor, back wall, roof trusses, racks fading into the dark. */
  put(new T.PlaneGeometry(30, 30).rotateX(-Math.PI / 2), mat(0x14181f, 0.32, 0.45), 0, 0, 0);
  put(box(16, 6, 0.2), mat(0x151a23, 0.9, 0.1), 0, 3, -3.4);
  for (let i = -4; i <= 4; i++) put(box(0.12, 6, 0.16), steel, i * 1.9, 3, -3.25);
  put(box(16, 0.03, 0.03), strip, 0, 0.16, -3.2);
  put(box(16, 0.03, 0.03), pink, 0, 4.05, -3.2);
  for (const z of [-2, 1, 4]) {
    put(box(16, 0.14, 0.14), steel, 0, 4.9, z);
    put(box(16, 0.08, 0.08), steel, 0, 4.4, z);
    for (let i = -6; i <= 6; i++) put(box(0.05, 0.6, 0.05), steel, i * 1.15, 4.65, z).rotation.z = i % 2 ? 0.6 : -0.6;
  }
  for (const s of [-1, 1]) {
    for (const y of [0.5, 1.4, 2.3]) {
      put(box(1, 0.05, 5), steel, s * 4.8, y, -0.4);
      for (let i = 0; i < 6; i++) put(box(0.5, 0.36 + ((i * 7) % 3) * 0.08, 0.55), i % 3 ? dark : mat(0x24303f, 0.8, 0.1), s * 4.8, y + 0.24, -2.5 + i * 0.82);
    }
    for (const z of [-2.9, 2.1]) put(box(0.07, 3, 0.07), steel, s * 4.35, 1.5, z);
  }

  /* The bench. */
  put(box(2.7, 0.07, 1.15), mat(0x272d37, 0.38, 0.5), 0, 0.86, 0);
  put(box(2.72, 0.012, 0.012), strip, 0, 0.885, 0.58);
  for (const x of [-1.25, 1.25]) for (const z of [-0.48, 0.48]) put(box(0.07, 0.84, 0.07), steel, x, 0.42, z);
  put(box(2.4, 0.04, 0.9), steel, 0, 0.24, 0);
  put(box(0.5, 0.26, 0.4), dark, -0.7, 0.39, 0);
  put(box(1.0, 0.008, 0.62), mat(0x0c3b46, 0.9, 0), 0, 0.9, 0);

  scene.traverse((x) => ((x as THREE.Mesh).receiveShadow = true));

  /* Lights: one over the bench, a blue and a violet wash on the wall. */
  const over = new T.SpotLight(0xdcebff, 34, 8, 0.62, 0.8, 1.5);
  over.position.set(0.7, 3.9, 1.9);
  over.target.position.set(0, 0.9, 0);
  over.castShadow = !o.small;
  over.shadow.mapSize.set(1024, 1024);
  over.shadow.bias = -0.0006;
  over.shadow.radius = 5;
  const wash = new T.PointLight(0x2fb8ff, 10, 7, 1.6);
  wash.position.set(-1.9, 2.2, -2.3);
  const wash2 = new T.PointLight(0xb646ff, 9, 7, 1.6);
  wash2.position.set(2.1, 2.4, -2.3);
  const glow = new T.PointLight(0x35c8ff, 2.2, 3, 1.8);
  glow.position.set(0, 1.7, -0.6);
  scene.add(over, over.target, wash, wash2, glow, new T.HemisphereLight(0xa9c6f0, 0x1a2030, 1.15));

  /* ---- the battery ---- */
  interface Pack {
    group: THREE.Group;
    mats: { m: THREE.Material; full: number }[];
    parts: { dispose(): void }[];
    /** Cells, their caps and their charge: one copy each per cell. */
    cells: THREE.InstancedMesh;
    tops: THREE.InstancedMesh;
    charge: THREE.InstancedMesh;
    /** Everything that joins the cells up. It comes off before any cell moves, and goes on last. */
    joins: THREE.Group;
    spots: Spot[];
    scale: number;
    tall: number;
    /** Seconds since it started coming together, and when its plates go on. */
    age: number;
    shut: number;
    landed: boolean;
    /** Cells that have clicked into place so far. */
    seated: number;
  }
  /** One cell. Positions are in the room, so a cell keeps its place when the pack around it is redrawn. */
  interface Spot {
    key: string;
    x: number;
    z: number;
    group: number;
    /** Where it set off from, how big it was drawn there, and how long it waits first. */
    from: { x: number; y: number; z: number; k: number };
    now: { x: number; y: number; z: number; k: number };
    wait: number;
    move: "drop" | "slide" | "hop" | "leave" | "rest";
  }
  const REST_Y = 0.905;
  const REST_Z = 0.02;
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const v = new T.Vector3();
  const sv = new T.Vector3();
  const tone = new T.Color();

  /** Where a cell belongs, in the room. */
  const home = (p: Pack, c: Spot) => ({ x: c.x * p.scale, y: 0, z: c.z * p.scale, k: 1 });
  function build(s: LabSettings): Pack {
    const c = cellOf(s.chemId);
    const block = c.id === "sla";
    const grow = block ? Math.cbrt(s.cellAh / 12) : 1;
    const px = block ? 0.151 * grow + 0.005 : c.r * 2 + 0.0008;
    const pz = block ? 0.098 * grow + 0.005 : px;
    const h = c.h * grow;
    /* Fold the chain and arrange the packs whichever way shows them biggest on the bench. */
    let best = { scale: 0, fold: 1, gx: 1, gz: 1, cols: 1, w: 1, d: 1 };
    for (let fold = 1; fold <= 4; fold++) {
      for (let gz = 1; gz <= 2; gz++) {
        const gx = Math.ceil(s.packs / gz);
        const cols = Math.ceil(s.series / fold);
        const w = cols * px + 0.014;
        const d = fold * s.parallel * pz + 0.03;
        const scale = Math.min(block ? 1.7 : 2.6, 1.72 / (gx * (w + 0.03)), 0.86 / (gz * (d + 0.02)));
        if (scale > best.scale * 1.04) best = { scale, fold, gx, gz, cols, w, d };
      }
    }
    const { gx, gz, cols, w, d } = best;
    const parts: { dispose(): void }[] = [];
    const mats: Pack["mats"] = [];
    const joins = new T.Group();
    const keep = <O extends { dispose(): void }>(x: O): O => (parts.push(x), x);
    const skin = (color: number, roughness: number, metalness: number, full = 1) => {
      const m = keep(new T.MeshStandardMaterial({ color, roughness, metalness, transparent: true, opacity: full }));
      mats.push({ m, full });
      return m;
    };
    const group = new T.Group();
    group.scale.setScalar(best.scale);
    const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new T.Mesh(keep(geo), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      joins.add(mesh);
      return mesh;
    };
    const tray = skin(0x171c25, 0.6, 0.3);
    const nickel = skin(0xc3c9d2, 0.26, 0.95);
    const board = skin(0x0d5a3a, 0.6, 0.1);
    const chip = skin(0x0b0d11, 0.5, 0.2);
    const red = skin(0xd62f2f, 0.5, 0);
    const black = skin(0x111317, 0.5, 0);
    const spots: Pack["spots"] = [];
    const base = 0.004;
    for (let n = 0; n < s.packs; n++) {
      const ox = ((n % gx) - (Math.min(gx, s.packs - Math.floor(n / gx) * gx) - 1) / 2) * (w + 0.03);
      const oz = (Math.floor(n / gx) - (gz - 1) / 2) * (d + 0.02);
      add(box(w, base, d), tray, ox, base / 2, oz);
      const where = (g: number) => {
        const row = Math.floor(g / cols);
        const i = g % cols;
        return [ox + ((row % 2 ? cols - 1 - i : i) - (cols - 1) / 2) * px, oz - 0.006 + (row - (best.fold - 1) / 2) * s.parallel * pz] as const;
      };
      for (let g = 0; g < s.series; g++) for (let p = 0; p < s.parallel; p++) {
        const [x, z] = [where(g)[0], where(g)[1] + (p - (s.parallel - 1) / 2) * pz];
        spots.push({ key: `${n}.${g}.${p}`, x, z, group: g, from: { x: 0, y: 0, z: 0, k: 1 }, now: { x: 0, y: 0, z: 0, k: 1 }, wait: 0, move: "rest" });
      }
      /* Plates on top join the groups in series, two at a time. The other joins are underneath. */
      const deep = s.parallel * pz * (block ? 0.35 : 0.9);
      for (let g = 0; g < s.series; g += 2) {
        const a = where(g);
        const b = where(Math.min(g + 1, s.series - 1));
        add(box(Math.abs(b[0] - a[0]) + px * 0.82, 0.0012, Math.abs(b[1] - a[1]) + deep), nickel, (a[0] + b[0]) / 2, base + h + 0.0035, (a[1] + b[1]) / 2);
      }
      if (!block) {
        /* The protection board along the front edge, with its balance leads. */
        const long = Math.min(w * 0.8, 0.13);
        add(box(long, 0.022, 0.003), board, ox, 0.026, oz + d / 2 - 0.004);
        for (let i = 0; i < 6; i++) add(box(long / 12, 0.008, 0.003), chip, ox + (i - 2.5) * (long / 7), 0.024, oz + d / 2 - 0.002);
      }
      const from = ox + w / 2;
      const end = 1.02 / best.scale;
      for (const [k, m] of [red, black].entries()) {
        const z = oz + (k ? 0.012 : -0.012);
        const lead = new T.CatmullRomCurve3([[from - 0.008, base + h * 0.8, z], [from + (end - from) * 0.25, base + h * 0.75, z], [from + (end - from) * 0.6, 0.006, z * 0.6], [end, 0.02, k ? 0.02 : -0.02]].map((p) => new T.Vector3(...(p as [number, number, number]))));
        add(new T.TubeGeometry(lead, 30, 0.0028, 8), m, 0, 0, 0);
      }
    }
    const round = o.small ? 14 : 24;
    const body = block ? box(px - 0.005, h, pz - 0.005) : new T.CylinderGeometry(c.r, c.r, h, round);
    const cells = keep(new T.InstancedMesh(keep(body), keep(new T.MeshStandardMaterial({ color: c.wrap, roughness: 0.36, metalness: 0.15 })), spots.length));
    const tops = keep(new T.InstancedMesh(keep(block ? box(px * 0.12, 0.004, px * 0.12) : new T.CylinderGeometry(c.r * 0.45, c.r * 0.5, 0.003, round)), keep(new T.MeshStandardMaterial({ color: 0xc3c9d2, roughness: 0.26, metalness: 0.95 })), spots.length));
    const light = keep(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending }));
    const sleeve = block ? box(px - 0.003, 1, pz - 0.003) : new T.CylinderGeometry(c.r * 1.03, c.r * 1.03, 1, round, 1, true);
    const charge = keep(new T.InstancedMesh(keep(sleeve.translate(0, 0.5, 0)), light, spots.length));
    for (const x of [cells, tops, charge]) x.frustumCulled = false;
    cells.castShadow = true;
    group.add(cells, tops, charge, joins);
    group.position.set(0, REST_Y, REST_Z);
    scene.add(group);
    const p: Pack = { group, mats, parts, cells, tops, charge, joins, spots, scale: best.scale, tall: h, age: 0, shut: 0, landed: false, seated: 0 };
    for (const c of spots) Object.assign(c.now, home(p, c));
    return p;
  }
  const drop = (p: Pack) => {
    scene.remove(p.group);
    for (const x of p.parts) x.dispose();
  };
  const fade = (p: Pack, k: number) => {
    for (const { m, full } of p.mats) m.opacity = full * k;
  };
  /** Moves every cell on by one frame and draws it. Returns how many are in place. */
  const FALL = 0.3;
  const place = (p: Pack, level: number, hue: number, wave: (group: number) => number): number => {
    let seated = 0;
    p.spots.forEach((c, i) => {
      const t = p.age - c.wait;
      const end = home(p, c);
      const { from, now } = c;
      if (c.move === "rest") Object.assign(now, end);
      else if (c.move === "leave") {
        /* Straight up out of its holder, then gone. */
        const k = Math.max(0, t / 0.42);
        now.y = from.y + 0.42 * k * k;
        now.k = from.k * Math.max(0, 1 - Math.max(0, k - 0.55) / 0.45);
      } else if (c.move === "drop") {
        const k = Math.max(0, t / FALL);
        Object.assign(now, end);
        now.y = k < 1 ? from.y * (1 - k * k) : 0.018 * Math.abs(Math.sin((t - FALL) * 16)) * Math.exp(-(t - FALL) * 13);
        now.k = Math.min(1, Math.max(0, t / 0.1));
        if (k >= 1) seated++;
      } else {
        const k = Math.min(1, Math.max(0, t / 0.34));
        const e = k * k * (3 - 2 * k);
        now.x = from.x + (end.x - from.x) * e;
        now.z = from.z + (end.z - from.z) * e;
        now.k = from.k + (1 - from.k) * e;
        now.y = from.y * (1 - e) + (c.move === "hop" ? 0.07 * Math.sin(k * Math.PI) : 0);
      }
      const s = Math.max(0.0001, now.k);
      const [x, y, z] = [now.x / p.scale, now.y / p.scale, now.z / p.scale];
      p.cells.setMatrixAt(i, m4.compose(v.set(x, y + 0.004 + (p.tall / 2) * s, z), q, sv.setScalar(s)));
      p.tops.setMatrixAt(i, m4.compose(v.set(x, y + 0.004 + (p.tall + 0.0015) * s, z), q, sv));
      const w = wave(c.group);
      p.charge.setMatrixAt(i, m4.compose(v.set(x, y + 0.004, z), q, sv.set(s, p.tall * s * Math.min(0.99, Math.max(0.03, level + w)), s)));
      p.charge.setColorAt(i, tone.setHSL(hue, 0.95, 0.34 + w));
    });
    for (const x of [p.cells, p.tops, p.charge]) x.instanceMatrix.needsUpdate = true;
    if (p.charge.instanceColor) p.charge.instanceColor.needsUpdate = true;
    return seated;
  };
  /**
   * The new pack takes over cell by cell. A cell both packs have slides to its new spot, one that
   * is gone lifts out, and a new one drops into the space. Only then do the plates go on.
   */
  const rebuild = (old: Pack | null, next: Pack, sameCell: boolean, resized: boolean) => {
    const had = new Map(old?.spots.filter((c) => c.move !== "leave").map((c) => [c.key, c]) ?? []);
    const fresh = next.spots.filter((c) => !sameCell || !had.has(c.key));
    const gap = Math.min(0.06, 0.75 / Math.max(1, fresh.length));
    const clear = had.size > 0 ? 0.2 : 0;
    let n = 0;
    let last = clear;
    for (const c of next.spots) {
      const was = sameCell ? had.get(c.key) : undefined;
      if (was) {
        had.delete(c.key);
        c.from = { ...was.now, k: (was.now.k * (old?.scale ?? 1)) / next.scale };
        c.move = resized ? "hop" : "slide";
        /* Another capacity is another cell: a ripple runs down the pack. */
        c.wait = resized ? clear + c.group * 0.03 : was.now.y > 0.002 ? 0 : clear;
      } else {
        c.from = { ...home(next, c), y: 0.55, k: 0 };
        c.move = "drop";
        c.wait = clear + (sameCell ? 0.14 : 0.34) + n++ * gap;
      }
      last = Math.max(last, c.wait);
      c.now = { ...c.from };
    }
    next.shut = last + FALL + 0.16;
    fade(next, 0);
    if (!old) return;
    let k = 0;
    const out = old.spots.filter((c) => had.has(c.key));
    const step = Math.min(0.05, 0.4 / Math.max(1, out.length));
    for (const c of old.spots) {
      const goes = had.has(c.key);
      c.from = { ...c.now, k: goes ? c.now.k : 0 };
      c.now = { ...c.from };
      c.wait = goes ? 0.12 + (out.length - 1 - k++) * step : 0;
      c.move = "leave";
    }
    old.age = 0;
    old.shut = 0.12 + out.length * step + 0.45;
    leaving.push(old);
    while (leaving.length > 3) drop(leaving.shift()!);
  };
  let pack: Pack | null = null;
  const leaving: Pack[] = [];
  /* A ring of light runs out across the bench where the battery lands. */
  const ringMat = own(new T.MeshBasicMaterial({ color: 0x35c8ff, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending }));
  const ring = put(new T.RingGeometry(0.94, 1, 72).rotateX(-Math.PI / 2), ringMat, 0, 0.907, 0.02);
  let bang = 9;

  /* ---- the monitors ---- */
  const css = typeof document === "undefined" ? null : getComputedStyle(document.documentElement);
  const font = css?.getPropertyValue("--font-head").trim() || "system-ui, sans-serif";
  const w3 = copy.labs.room.screens;
  interface Screen {
    g: CanvasRenderingContext2D | null;
    map: THREE.CanvasTexture;
    w: number;
    h: number;
    face: THREE.Mesh;
  }
  const screen = (x: number, y: number, z: number, w: number, h: number, wide: number, turn: number, edge: number): Screen => {
    const canvas = document.createElement("canvas");
    const k = o.small ? 0.7 : 1;
    canvas.width = Math.round(wide * k);
    canvas.height = Math.round((canvas.width * h) / w);
    const g = canvas.getContext("2d");
    g?.scale(canvas.width / 1000, canvas.width / 1000);
    const map = own(new T.CanvasTexture(canvas));
    map.colorSpace = T.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = T.LinearFilter;
    map.anisotropy = 8;
    const frame = new T.Group();
    frame.position.set(x, y, z);
    frame.rotation.y = turn;
    scene.add(frame);
    put(box(w + 0.05, h + 0.05, 0.045), dark, 0, 0, -0.026, frame);
    put(box(w + 0.05, 0.008, 0.05), own(new T.MeshBasicMaterial({ color: edge })), 0, -h / 2 - 0.029, -0.024, frame);
    put(new T.CylinderGeometry(0.022, 0.022, 0.5, 12).rotateX(Math.PI / 2), steel, 0, 0, -0.29, frame);
    const face = put(new T.PlaneGeometry(w, h), own(new T.MeshBasicMaterial({ map, fog: false, toneMapped: false })), 0, 0, 0, frame);
    return { g, map, w: 1000, h: (1000 * h) / w, face };
  };
  const big = screen(0, 2.6, -1.3, 2.34, 1.28, 1280, 0, 0x35c8ff);
  const one = screen(-0.62, 1.6, -1.15, 1.12, 0.68, 820, 0.1, 0xff4fa3);
  const two = screen(0.62, 1.6, -1.15, 1.12, 0.68, 820, -0.1, 0x2effa4);
  /* A steel frame carries all three. */
  for (const x of [-1.24, 1.24]) put(box(0.06, 3.5, 0.06), steel, x, 1.75, -1.62);
  for (const y of [1.6, 2.6]) put(box(2.5, 0.05, 0.05), steel, 0, y, -1.6);

  type G = CanvasRenderingContext2D;
  const type = (g: G, size: number, weight = 600) => (g.font = `${weight} ${size}px ${font}`);
  const wipe = (g: G, s: Screen) => {
    g.fillStyle = "#040a15";
    g.fillRect(0, 0, s.w, s.h);
  };
  const say = (g: G, text: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = "left", weight = 600) => {
    type(g, size, weight);
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(text, x, y);
  };
  interface Plot { x: number; y: number; w: number; h: number }
  const grid = (g: G, p: Plot) => {
    g.strokeStyle = "rgba(130,180,240,.17)";
    g.lineWidth = 1.5;
    g.beginPath();
    for (let i = 0; i <= 8; i++) (g.moveTo(p.x + (p.w * i) / 8, p.y), g.lineTo(p.x + (p.w * i) / 8, p.y + p.h));
    for (let i = 0; i <= 4; i++) (g.moveTo(p.x, p.y + (p.h * i) / 4), g.lineTo(p.x + p.w, p.y + (p.h * i) / 4));
    g.stroke();
  };
  const line = (g: G, p: Plot, y: ArrayLike<number>, color: string, upTo = 1, dash = false, fill = false) => {
    g.save();
    g.beginPath();
    g.rect(p.x, p.y - 4, p.w * upTo + 2, p.h + 8);
    g.clip();
    g.beginPath();
    for (let i = 0; i < POINTS; i++) g.lineTo(p.x + (p.w * i) / (POINTS - 1), p.y + p.h * (1 - y[i]));
    g.strokeStyle = color;
    g.lineWidth = dash ? 4 : 6;
    g.lineJoin = "round";
    g.setLineDash(dash ? [16, 12] : []);
    g.shadowColor = color;
    g.shadowBlur = o.small ? 0 : 16;
    g.stroke();
    g.shadowBlur = 0;
    if (fill) {
      g.lineTo(p.x + p.w, p.y + p.h);
      g.lineTo(p.x, p.y + p.h);
      g.globalAlpha = 0.13;
      g.fillStyle = color;
      g.fill();
    }
    g.restore();
  };
  const heightAt = (y: ArrayLike<number>, x: number) => {
    const i = Math.min(POINTS - 1.001, Math.max(0, x * (POINTS - 1)));
    const k = Math.floor(i);
    return y[k] + (y[k + 1] - y[k]) * (i - k);
  };
  const dot = (g: G, p: Plot, y: ArrayLike<number>, x: number) => {
    g.beginPath();
    g.arc(p.x + p.w * x, p.y + p.h * (1 - heightAt(y, x)), 11, 0, 7);
    g.fillStyle = "#fff";
    g.fill();
  };

  let settings = LAB_DEFAULTS;
  /** How far along the big graph the reading is, 0 to 1. */
  let sweep = 0;
  let sweepFrom = 0;
  let sweepId = "";
  let figures = runLab(settings);
  let graph: Graph = graphOf("ride", settings, figures);
  let runGraph: Graph = graphOf("run", settings, figures);
  /** The lines as drawn, chasing the ones asked for, so a change is seen to move. */
  let shown = graph.lines.map((l) => Float32Array.from(l.y));
  let ghost: Float32Array[] = [];
  let ghostAge = 9;
  let marks = graph.marks.map((m) => m.y);
  const speedLine = Float32Array.from(runGraph.lines[0].y);
  let wipeIn = 0;
  let runClock = 0;

  /** Real seconds for one pass. A ride and a charge are sped up; a run and a load are close to life. */
  const sweepAt = (time: number): number => {
    if (sweepId !== graph.id) {
      sweepId = graph.id;
      sweepFrom = time;
    }
    if (graph.id === "run") return Math.min(1, runClock / graph.scale.x.to);
    if (graph.id === "push") return Math.min(1, liveAt(settings, figures, runClock).mph / graph.scale.x.to);
    const start = graph.id === "ride" ? [0, 0.4, 0.78][Math.max(0, CHARGES.indexOf(settings.charge as never))] : 0;
    const [pass, hold] = graph.id === "sag" ? [SAG_SECONDS * 0.8, 1] : [14 * (1 - start), 1.6];
    return Math.min(1, start + ((((time - sweepFrom) % (pass + hold)) / pass) * (1 - start)));
  };
  const levelAt = (x: number): number =>
    graph.id === "ride" ? 1 - x : graph.id === "charge" ? heightAt(graph.lines[0].y, x) : [1, 0.6, 0.22][Math.max(0, CHARGES.indexOf(settings.charge as never))] - 0.03;
  const drawBig = (g: G, s: Screen) => {
    wipe(g, s);
    const p = { x: 118, y: 112, w: 830, h: 340 };
    say(g, w3.graphs[graph.id], 40, 62, 40, "#f2f7ff");
    say(g, graph.read, 948, 70, 58, TONES.blue, "right", 700);
    grid(g, p);
    /* Every grid line has its number, so the graph can be read and not just watched. */
    const { x: ax, y: ay } = graph.scale;
    const mark = (a: Axis, k: number) => (a.from + (a.to - a.from) * k).toFixed(a.digits);
    for (let i = 0; i <= 4; i++) {
      say(g, `${mark(ay, i / 4)}${i === 4 ? ` ${ay.unit}` : ""}`, p.x - 10, p.y + p.h * (1 - i / 4) + 8, 23, "#93a9c8", "right");
      say(g, `${mark(ax, i / 4)}${i === 4 ? ` ${ax.unit}` : ""}`, p.x + (p.w * i) / 4, p.y + p.h + 32, 23, "#93a9c8", i === 0 ? "left" : i === 4 ? "right" : "center");
    }
    if (ghostAge < 3) {
      g.globalAlpha = 0.3 * (1 - ghostAge / 3);
      ghost.forEach((y) => line(g, p, y, "#9fb4d4", 1, true));
      g.globalAlpha = 1;
    }
    graph.marks.forEach((m, i) => {
      const y = p.y + p.h * (1 - marks[i]);
      g.strokeStyle = TONES[m.tone];
      g.lineWidth = 3;
      g.setLineDash([12, 10]);
      g.beginPath();
      g.moveTo(p.x, y);
      g.lineTo(p.x + p.w, y);
      g.stroke();
      g.setLineDash([]);
      say(g, m.text, m.tone === "red" ? p.x + 10 : p.x + p.w - 8, y - 9, 25, TONES[m.tone], m.tone === "red" ? "left" : "right");
    });
    if (graph.post) {
      const x = p.x + p.w * graph.post.x;
      g.strokeStyle = TONES.amber;
      g.lineWidth = 2.5;
      g.beginPath();
      g.moveTo(x, p.y);
      g.lineTo(x, p.y + p.h);
      g.stroke();
      const tag = graph.id === "sag" ? (figures.state === "trips" ? w3.cuts : w3.eases) : graph.post.text;
      if (tag) say(g, tag, x + 12, p.y + p.h - 14, 26, TONES.amber);
    }
    graph.lines.forEach((l, i) => line(g, p, shown[i], TONES[l.tone], wipeIn, l.dash, graph.lines.length === 1));
    if (wipeIn >= 1) {
      /* Between the motor's three limits, the lowest is the one that counts. */
      const track = graph.id === "push" ? shown[0].map((y, i) => Math.min(y, shown[1][i], shown[2][i])) : shown[0];
      dot(g, p, track, sweep);
      const y = heightAt(track, sweep);
      const words = `${mark(ay, y)} ${ay.unit}, ${mark(ax, sweep)} ${ax.unit}`;
      type(g, 27, 700);
      const wide = g.measureText(words).width;
      const bx = Math.min(p.x + p.w - wide - 24, Math.max(p.x + 6, p.x + p.w * sweep - wide / 2));
      const by = Math.max(p.y + 4, p.y + p.h * (1 - y) - 58);
      g.fillStyle = "rgba(4,10,21,.86)";
      g.fillRect(bx, by, wide + 20, 38);
      say(g, words, bx + 10, by + 28, 27, "#fff", "left", 700);
    }
    let x = 60;
    for (const l of graph.lines) {
      const name = w3.keys[l.key as keyof typeof w3.keys];
      g.fillStyle = TONES[l.tone];
      g.fillRect(x, s.h - 31, 28, 6);
      say(g, name, x + 38, s.h - 20, 25, "#c9d8ee");
      x += 38 + g.measureText(name).width + 36;
    }
  };
  const drawOne = (g: G, s: Screen) => {
    wipe(g, s);
    const r = figures.speed;
    say(g, w3.one, 44, 72, 50, "#ffd3e8");
    say(g, r.topMph.toFixed(1), 44, 208, 150, "#ffffff", "left", 700);
    const wide = g.measureText(r.topMph.toFixed(1)).width;
    say(g, w3.mph, 60 + wide, 206, 54, "#9fb4d4");
    say(g, `${w3.in5} ${r.speedAt5sMph.toFixed(0)} ${w3.mph}`, 956, 142, 42, TONES.amber, "right");
    say(g, r.zeroTo30s === null ? w3.never30 : `${w3.to30} ${r.zeroTo30s.toFixed(1)} s`, 956, 200, 42, TONES.amber, "right");
    const p = { x: 44, y: 250, w: 912, h: s.h - 290 };
    grid(g, p);
    line(g, p, speedLine, TONES.pink, 1, false, true);
    dot(g, p, speedLine, Math.min(1, runClock / parseFloat(runGraph.x[1])));
  };
  const bar = (g: G, y: number, label: string, now: number, max: number, color: string) => {
    say(g, label, 44, y, 40, "#c9d8ee");
    say(g, `${now.toFixed(0)} / ${max} A`, 956, y, 40, "#fff", "right");
    g.fillStyle = "#13213a";
    g.fillRect(44, y + 16, 912, 22);
    g.fillStyle = color;
    g.fillRect(44, y + 16, 912 * Math.min(1, now / max), 22);
  };
  const drawTwo = (g: G, s: Screen) => {
    wipe(g, s);
    const now = liveAt(settings, figures, runClock);
    say(g, w3.two, 44, 72, 50, "#c9ffe6");
    say(g, `${now.mph.toFixed(1)}`, 860, 100, 104, "#fff", "right", 700);
    say(g, w3.mph, 956, 98, 44, "#9fb4d4", "right");
    bar(g, 178, w3.battery, now.amps, settings.batteryAmps, TONES.blue);
    bar(g, 278, w3.phase, now.phase, settings.phaseAmps, TONES.pink);
    const name = `${settings.series}S${settings.parallel}P${settings.packs > 1 ? ` ×${settings.packs}` : ""}`;
    const cells: [string, string][] = [[w3.pack, name], [w3.volts, `${figures.nom.toFixed(1)} V`], [w3.size, `${figures.ah.toFixed(1)} Ah`], [w3.energy, `${Math.round(figures.wh)} Wh`]];
    cells.forEach(([label, value], i) => {
      const x = 44 + (i % 2) * 470;
      const y = 392 + Math.floor(i / 2) * 110;
      say(g, label, x, y, 36, "#93a9c8");
      say(g, value, x, y + 52, 56, i ? "#fff" : TONES.green, "left", 700);
    });
  };
  const screens: [Screen, (g: G, s: Screen) => void][] = [[big, drawBig], [one, drawOne], [two, drawTwo]];
  let turn = 0;

  /* ---- camera ---- */
  let view: LabView = "room";
  const at = new T.Vector3(...VIEWS.room.at);
  const frame = { w: VIEWS.room.w, h: VIEWS.room.h, tilt: VIEWS.room.tilt, yaw: 0 };
  const look = { yaw: 0, tilt: 0, zoom: 1 };
  const ray = new T.Raycaster();

  const fresh = (s: LabSettings) => [s.chemId, s.series, s.parallel, s.packs, s.cellAh].join();
  const aimAt = (id: GraphId) => {
    const next = graphOf(id, settings, figures);
    if (next.id !== graph.id || next.lines.length !== shown.length) {
      shown = next.lines.map((l) => Float32Array.from(l.y));
      marks = next.marks.map((m) => m.y);
      ghostAge = 9;
      wipeIn = o.still ? 1 : 0;
    } else if (next.lines.some((l, i) => Math.abs(l.y[40] - graph.lines[i].y[40]) + Math.abs(l.y[70] - graph.lines[i].y[70]) > 0.004)) {
      if (ghostAge > 1) ghost = shown.map((y) => Float32Array.from(y));
      ghostAge = 0;
    }
    graph = next;
  };

  return {
    scene,
    camera,
    set(next: LabSettings, id: GraphId) {
      const swap = !pack || fresh(next) !== fresh(settings);
      const before = settings;
      settings = next;
      figures = runLab(next);
      runGraph = graphOf("run", next, figures);
      aimAt(id);
      if (!swap) return false;
      const first = !pack;
      const old = pack;
      pack = build(next);
      if (first || o.still) {
        if (old) drop(old);
        pack.age = 99;
        pack.landed = true;
      } else rebuild(old, pack, before.chemId === next.chemId, before.cellAh !== next.cellAh);
      return !first;
    },
    view(next: LabView) {
      view = next;
      look.yaw = 0;
      look.tilt = 0;
      look.zoom = 1;
    },
    orbit(dx: number, dy: number) {
      const wide = view === "pack" ? Infinity : view === "room" ? 1 : 0.5;
      look.yaw = Math.min(wide, Math.max(-wide, look.yaw - dx));
      look.tilt = Math.min(view === "pack" ? 0.8 : 0.6, Math.max(view === "pack" ? -0.5 : -0.12, look.tilt + dy));
    },
    zoom(by: number) {
      look.zoom = Math.min(1.35, Math.max(0.45, look.zoom * by));
    },
    /** What is under the pointer, given as -1 to 1 across the canvas. */
    pick(x: number, y: number): LabView | null {
      ray.setFromCamera(new T.Vector2(x, y), camera);
      const hits = ray.intersectObjects([big.face, one.face, two.face, ...(pack ? [pack.group] : [])], true);
      const hit = hits[0]?.object;
      if (!hit) return null;
      return hit === big.face ? "big" : hit === one.face ? "one" : hit === two.face ? "two" : "pack";
    },
    /** `free` is the width over height of the part of the picture no panel covers. */
    step(dt: number, time: number, free: number, drift = 0) {
      const { still } = o;
      runClock = time % (Math.min(figures.speed.curve[figures.speed.curve.length - 1]?.t ?? 0, 40) + 3);
      const k = still || !dt ? 1 : 1 - Math.exp(-dt * 7);
      shown.forEach((y, i) => graph.lines[i].y.forEach((to, j) => (y[j] += (to - y[j]) * k)));
      marks = marks.map((y, i) => y + ((graph.marks[i]?.y ?? y) - y) * k);
      runGraph.lines[0].y.forEach((to, j) => (speedLine[j] += (to - speedLine[j]) * k));
      ghostAge += dt;
      wipeIn = still ? 1 : Math.min(1, wipeIn + dt * 1.3);

      /* The plates and leads lift off a pack that is being changed, and drop onto the finished one. */
      if (pack && !pack.landed) {
        pack.age += dt;
        const k = Math.min(1, Math.max(0, (pack.age - pack.shut) / 0.26));
        fade(pack, Math.min(1, k * 2.5));
        pack.joins.visible = k > 0;
        pack.joins.position.y = (0.16 * (1 - k * k)) / pack.scale;
        if (k >= 1) {
          pack.landed = true;
          for (const c of pack.spots) c.move = "rest";
          bang = 0;
          o.onLand?.();
        }
      }
      for (let i = leaving.length - 1; i >= 0; i--) {
        const p = leaving[i];
        p.age += dt;
        const k = Math.min(1, p.age / 0.24);
        fade(p, 1 - k);
        p.joins.visible = k < 1;
        p.joins.position.y = (0.14 * k) / p.scale;
        place(p, 0.6, 0.47, () => 0);
        if (p.age < p.shut) continue;
        drop(p);
        leaving.splice(i, 1);
      }
      bang += dt;
      ring.scale.setScalar(0.3 + bang * 2.4);
      ringMat.opacity = still ? 0 : Math.max(0, 0.7 - bang * 1.5);
      ring.visible = ringMat.opacity > 0;

      /* Each cell glows as high as it is charged, and follows the big graph: it drains over a ride,
         fills on the charger, and turns red when the load pulls it under its cutoff. */
      sweep = still ? 0 : sweepAt(time);
      if (pack) {
        const level = levelAt(sweep);
        const loaded = graph.id === "sag" && sweep > SAG_ON && sweep < (figures.state === "trips" ? SAG_TRIP : SAG_OFF);
        const hue = loaded ? (figures.state === "trips" ? 0.985 : 0.1) : graph.id === "ride" && level < 0.2 ? 0.985 : graph.id === "charge" ? 0.38 : 0.47;
        const pull = still ? 0 : loaded || graph.id === "run" || graph.id === "push" ? 0.07 : 0.025;
        const seated = place(pack, level, hue, (g) => pull * Math.sin(time * 3.4 - g * 0.55));
        if (!pack.landed && seated > pack.seated) o.onCell?.();
        pack.seated = seated;
      }

      /* One monitor a frame keeps the drawing cheap; nobody can see the difference. */
      const all = !turn || still;
      for (const [i, [s, draw]] of screens.entries()) {
        if (!s.g || (!all && turn % 3 !== i)) continue;
        draw(s.g, s);
        s.map.needsUpdate = true;
      }
      turn++;

      const to = VIEWS[view];
      const ease = still || !dt ? 1 : 1 - Math.exp(-dt * 3);
      at.lerp(v.set(...to.at), ease);
      frame.w += (to.w - frame.w) * ease;
      frame.h += (to.h - frame.h) * ease;
      frame.tilt += (to.tilt - frame.tilt) * ease;
      frame.yaw += ((to.yaw ?? 0) - frame.yaw) * ease;
      const half = Math.tan((camera.fov * Math.PI) / 360);
      const far = Math.max(frame.h / 2 / half, frame.w / 2 / (half * free)) * look.zoom;
      const yaw = frame.yaw + look.yaw + drift;
      const tilt = frame.tilt + look.tilt;
      const shake = still ? 0 : 0.008 * Math.exp(-bang * 9) * Math.sin(bang * 60);
      camera.position.set(at.x + Math.sin(yaw) * Math.cos(tilt) * far, Math.max(0.3, at.y + Math.sin(tilt) * far + shake), at.z + Math.cos(yaw) * Math.cos(tilt) * far);
      camera.lookAt(at);
    },
    dispose() {
      for (const p of [...leaving, ...(pack ? [pack] : [])]) drop(p);
      for (const x of owned) x.dispose();
    },
  };
}

/** The room as the picture on the Lab's door: the starting battery, a different cell type now and then. */
export function createLabRoom(T: Three): Diorama {
  const lab = createLab(T, { small: true });
  const show = [CELLS[0], CELLS[2], CELLS[1]].map((c) => ({ ...LAB_DEFAULTS, chemId: c.id, series: c.s, parallel: c.p, cellAh: c.ah[2] }));
  let now = -1;
  return {
    scene: lab.scene,
    camera: lab.camera,
    film: true,
    step(dt, time, yaw) {
      const n = Math.floor(time / 9);
      if (n !== now) {
        now = n;
        lab.set(show[n % show.length], (["ride", "push", "run"] as const)[n % 3]);
      }
      lab.step(dt, time, 1, Math.sin(time * 0.16) * 0.3 - yaw);
      return 1;
    },
    dispose: lab.dispose,
  };
}
