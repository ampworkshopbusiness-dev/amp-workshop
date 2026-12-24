import type * as THREE from "three";
import type { FreeWorld, Obstacle, SurfaceKind } from "../city/layout";
import { createExtraMeshes } from "../course/extraMeshes";
import { dressTrack, fringe } from "../course/dressing";
import { asphaltTile, grassTile, gravelTile } from "../course/ground";
import { createTrackKit } from "../course/trackKit";
import type { CourseWorld } from "../course/world";
import { CIRCUIT, CORNERS, EXTRAS, GRAVEL, PIT, PIT_WALL, SOLIDS, STAND, clearOfTrack, hitsBuilding } from "./layout";

type Three = typeof import("three");
const { LAP, HALF_WIDTH: H, START, BOUNDS, pointAt, courseHeight, onTrack, locate } = CIRCUIT;

/** The race circuit: asphalt, kerbs, gravel traps, pits, a grandstand and a start gantry with lights. */
export function createCircuitWorld(T: Three, scene: THREE.Scene, opts: { accent: number }): CourseWorld {
  const kit = createTrackKit(T, scene, CIRCUIT, opts.accent);
  const { root, rand, own, lambert, paint, strip, scatter, place, metal, INNER } = kit;
  const basic = (color: number, extra: THREE.MeshBasicMaterialParameters = {}) => own(new T.MeshBasicMaterial({ color, ...extra }));
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, to: THREE.Object3D = root) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    to.add(m);
    return m;
  };
  const boxOf = (w: number, h: number, d: number) => own(new T.BoxGeometry(w, h, d));

  /* ------------------------------------------------------------- ground */
  const grassTex = grassTile(kit, false);
  const ground = mesh(own(new T.PlaneGeometry(1300, 1300, 70, 70)), lambert(0xffffff, { map: grassTex }));
  {
    const p = ground.geometry.attributes.position;
    const uv = ground.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) + INNER.x;
      const z = -p.getY(i) + INNER.z;
      /* Rolling hills outside the fence. */
      const far = Math.max(0, Math.hypot(Math.max(0, Math.abs(x - INNER.x) - (BOUNDS.maxX - BOUNDS.minX) / 2), Math.max(0, Math.abs(z - INNER.z) - (BOUNDS.maxZ - BOUNDS.minZ) / 2)) - 46);
      p.setXYZ(i, x, Math.min(38, far * 0.2 * (0.7 + 0.6 * Math.sin(x * 0.03) * Math.cos(z * 0.04))), z);
      uv.setXY(i, x / 6, z / 6);
    }
    ground.geometry.computeVertexNormals();
    (ground.material as THREE.Material).userData.wet = 0.25;
  }

  /* ------------------------------------------------------------- the track */
  const asphaltTex = asphaltTile(kit);
  const every = (from: number, to: number, step: number) => {
    const n = Math.max(1, Math.ceil((to - from) / step));
    return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n);
  };
  /* The dark line is where every bike has run: wide going in, tight through the middle, wide coming out. */
  const lineAt = (s: number): number => {
    let at = 0;
    for (const q of CORNERS) {
      const side = Math.sign(q.r);
      const mid = q.s0 + q.len / 2;
      const gap = Math.abs(((s - mid + LAP * 1.5) % LAP) - LAP / 2);
      const bite = Math.max(0, 1 - gap / (q.len / 2 + 6));
      const wide = Math.max(0, 1 - Math.abs(gap - (q.len / 2 + 20)) / 26);
      at += side * (4.6 * bite * bite * (3 - 2 * bite) - 2.6 * wide);
    }
    return Math.max(-5, Math.min(5, at));
  };
  const lapStations = every(0, LAP, 1);
  const lanes = [-H, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, H];
  const asphalt = lambert(0xffffff, { map: asphaltTex, vertexColors: true });
  asphalt.userData.wet = 1;
  mesh(strip(lapStations, lanes, 0.012, 5, (s, d) => 1.04 - 0.3 * Math.exp(-(((d - lineAt(s)) / 1.7) ** 2)) + Math.sin(s * 0.21 + d) * 0.02), asphalt);
  /* The rim under the kerbs, down to the grass. */
  const rim = lambert(0x6b7076);
  for (const d of [-1, 1]) mesh(strip(lapStations, d < 0 ? [-H - 2, -H - 1.2, -H] : [H, H + 1.2, H + 2], 0.006, 5), rim);
  const white = lambert(0xf2f4f6, { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const d of [-1, 1]) mesh(strip(lapStations, d < 0 ? [-H + 0.12, -H + 0.32] : [H - 0.32, H - 0.12], 0.024, 5), white);

  const kerbTex = paint(8, 128, (g) => {
    g.fillStyle = "#f4f5f6";
    g.fillRect(0, 0, 8, 128);
    g.fillStyle = "#d3202c";
    g.fillRect(0, 0, 8, 64);
  }, true);
  const kerbMat = lambert(0xffffff, { map: kerbTex });
  const gravelTex = gravelTile(kit);
  const gravelMat = lambert(0xffffff, { map: gravelTex });
  for (const q of CORNERS) {
    const inside = Math.sign(q.r);
    const ribbon = (from: number, to: number, a: number, b: number, lift: number, scale: number, mat: THREE.Material) => {
      const at = every(from, to, 1.2);
      mesh(strip(at, a < b ? [a, b] : [b, a], lift, scale), mat);
    };
    /* Kerbs on the inside all the way round, and on the outside where a bike runs wide. */
    ribbon(q.s0 - 3, q.s0 + q.len + 3, inside * (H - 0.05), inside * (H + 1.15), 0.03, 3, kerbMat);
    ribbon(q.s0 + q.len - 4, q.s0 + q.len + 22, -inside * (H - 0.05), -inside * (H + 1.15), 0.03, 3, kerbMat);
    ribbon(q.s0 - 24, q.s0 - 2, -inside * (H - 0.05), -inside * (H + 1.15), 0.03, 3, kerbMat);
    /* Run a corner too fast and there is gravel to stop in. */
    if (Math.abs(q.r) > 60) continue;
    const at = every(q.s0 - 8, q.s0 + q.len + 8, 1.5).filter((s) => {
      const p = pointAt(s, -inside * GRAVEL.to);
      return clearOfTrack(p.x, p.z, GRAVEL.to - 0.5);
    });
    if (at.length > 2) mesh(strip(at, inside > 0 ? [-GRAVEL.to, -GRAVEL.from] : [GRAVEL.from, GRAVEL.to], 0.02, 4), gravelMat);
  }

  /* Brake boards, counting down to every corner worth braking for. */
  CORNERS.forEach((q) => {
    const before = CIRCUIT.SEGMENTS[(CIRCUIT.SEGMENTS.indexOf(q) - 1 + CIRCUIT.SEGMENTS.length) % CIRCUIT.SEGMENTS.length];
    if (before.len < 55 || Math.abs(q.r) > 60) return;
    for (const m of [90, 60, 30]) {
      if (before.len < m + 8) continue;
      const side = -Math.sign(q.r);
      const p = pointAt(q.s0 - m, side * (H + 3.4));
      const tex = paint(128, 128, (g) => {
        g.fillStyle = "#f6f7f8";
        g.fillRect(0, 0, 128, 128);
        g.fillStyle = "#14181f";
        g.font = "800 70px Arial, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(String(m), 64, 70);
      });
      const g = new T.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = -p.yaw;
      const plain = lambert(0x20262e);
      mesh(boxOf(1.2, 1.2, 0.08), [plain, plain, plain, plain, lambert(0xffffff, { map: tex }), plain], 0, 1.5, 0, g);
      mesh(boxOf(0.1, 1, 0.1), metal, 0, 0.5, -0.02, g);
      root.add(g);
    }
  });

  /* ------------------------------------------------------------- tire walls */
  /* Each stack is one ribbed column: from the saddle it reads as four tires, for a fraction of the drawing. */
  const stackTex = paint(8, 128, (g) => {
    for (let k = 0; k < 4; k++) {
      const f = g.createLinearGradient(0, k * 32, 0, k * 32 + 32);
      f.addColorStop(0, "#5a5a5a");
      f.addColorStop(0.45, "#ffffff");
      f.addColorStop(1, "#3c3c3c");
      g.fillStyle = f;
      g.fillRect(0, k * 32, 8, 32);
    }
  });
  const holeTex = paint(64, 64, (g) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#101010";
    g.beginPath();
    g.arc(32, 32, 17, 0, 7);
    g.fill();
  });
  const top = lambert(0xffffff, { map: holeTex });
  const stack = own(new T.CylinderGeometry(0.46, 0.46, 1.1, 12, 1));
  const stackMats = [lambert(0xffffff, { map: stackTex }), top, top];
  scatter(
    stack,
    stackMats as unknown as THREE.Material,
    SOLIDS.flatMap((o) => [-0.32, 0.32].map((a) => place(o.x + Math.sin(o.yaw) * a, 0.55, o.z - Math.cos(o.yaw) * a))),
    [0x2a2d32, 0x2a2d32, 0x2a2d32, 0x2a2d32, 0xe7eaee, 0xe7eaee, 0xc9283a, 0xc9283a],
  );

  /* ------------------------------------------------------------- fence with our own boards */
  const board = (words: string, back: string, ink: string) =>
    paint(1024, 96, (g) => {
      g.fillStyle = back;
      g.fillRect(0, 0, 1024, 96);
      g.fillStyle = ink;
      g.font = "800 58px Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(words, 512, 50);
    });
  const boards = [board("AMP WORKSHOP", "#0f2f6e", "#ffffff"), board("WE COME TO YOU", "#c9283a", "#ffffff"), board("AMPWORKSHOP.PAGES.DEV", "#f4f6f8", "#0f2f6e")].map((map) => lambert(0xffffff, { map }));
  const edges: [number, number, number, number, number][] = [
    [BOUNDS.minX, BOUNDS.minZ, BOUNDS.maxX, BOUNDS.minZ, 0],
    [BOUNDS.minX, BOUNDS.maxZ, BOUNDS.maxX, BOUNDS.maxZ, Math.PI],
    [BOUNDS.minX, BOUNDS.minZ, BOUNDS.minX, BOUNDS.maxZ, Math.PI / 2],
    [BOUNDS.maxX, BOUNDS.minZ, BOUNDS.maxX, BOUNDS.maxZ, -Math.PI / 2],
  ];
  const lists: THREE.Matrix4[][] = [[], [], []];
  let turn = 0;
  for (const [x1, z1, x2, z2, yaw] of edges) {
    const long = Math.hypot(x2 - x1, z2 - z1);
    const n = Math.round(long / 12);
    for (let i = 0; i < n; i++) lists[turn++ % 3].push(place(x1 + ((x2 - x1) * (i + 0.5)) / n, 0.6, z1 + ((z2 - z1) * (i + 0.5)) / n, yaw));
  }
  const panel = own(new T.PlaneGeometry(12, 1.2));
  lists.forEach((list, i) => scatter(panel, boards[i], list));

  /* ------------------------------------------------------------- pits */
  {
    const lane = lambert(0x4a4e54);
    const long = PIT.z2 - PIT.z1;
    const mid = (PIT.z1 + PIT.z2) / 2;
    const floor = mesh(own(new T.PlaneGeometry(PIT.x1 - PIT_WALL.x2, PIT_WALL.z2 - PIT_WALL.z1)), lane, (PIT.x1 + PIT_WALL.x2) / 2, 0.03, (PIT_WALL.z1 + PIT_WALL.z2) / 2);
    floor.rotation.x = -Math.PI / 2;
    mesh(boxOf(PIT_WALL.x2 - PIT_WALL.x1, 1, PIT_WALL.z2 - PIT_WALL.z1), lambert(0xdfe3e8), (PIT_WALL.x1 + PIT_WALL.x2) / 2, 0.5, (PIT_WALL.z1 + PIT_WALL.z2) / 2);
    mesh(boxOf(0.5, 0.08, PIT_WALL.z2 - PIT_WALL.z1), lambert(0xc9283a), (PIT_WALL.x1 + PIT_WALL.x2) / 2, 1.04, (PIT_WALL.z1 + PIT_WALL.z2) / 2);
    const shell = lambert(0xe9ecf0);
    mesh(boxOf(PIT.x2 - PIT.x1, 7.4, long), shell, (PIT.x1 + PIT.x2) / 2, 3.7, mid);
    mesh(boxOf(PIT.x2 - PIT.x1 + 3.4, 0.34, long + 1), lambert(0x222831), (PIT.x1 + PIT.x2) / 2 - 1, 7.5, mid);
    /* Garages below with the lights on, a glass viewing deck above. */
    const doorTex = paint(256, 128, (g) => {
      const f = g.createLinearGradient(0, 0, 0, 128);
      f.addColorStop(0, "#fff3d2");
      f.addColorStop(0.35, "#c9b98f");
      f.addColorStop(1, "#5b5648");
      g.fillStyle = f;
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = "#c9283a";
      g.fillRect(20, 74, 44, 54);
      g.fillStyle = "#20262e";
      g.fillRect(74, 84, 60, 44);
      for (let i = 0; i < 9; i++) g.fillRect(150 + (i % 5) * 19, 40 + Math.floor(i / 5) * 24, 13, 15);
    });
    const doors: THREE.Matrix4[] = [];
    const n = Math.floor(long / 8);
    for (let i = 0; i < n; i++) doors.push(place(PIT.x1 - 0.04, 1.7, PIT.z1 + ((i + 0.5) * long) / n, -Math.PI / 2));
    scatter(own(new T.PlaneGeometry(6.2, 3.4)), basic(0xffffff, { map: doorTex }), doors);
    const glass = mesh(own(new T.PlaneGeometry(long - 2, 2.2)), lambert(0x36566e, { emissive: 0x14222e }), PIT.x1 - 0.05, 5.4, mid);
    glass.rotation.y = -Math.PI / 2;
    const name = mesh(own(new T.PlaneGeometry(30, 2.8)), boards[0], PIT.x1 - 0.7, 8.9, mid);
    name.rotation.y = -Math.PI / 2;
  }

  /* ------------------------------------------------------------- grandstand, a full house */
  {
    const long = STAND.z2 - STAND.z1;
    const x0 = STAND.x2 - 0.6;
    const z0 = (STAND.z1 + STAND.z2) / 2;
    const rows = 12;
    const steps: THREE.Matrix4[] = [];
    for (let i = 0; i < rows; i++) steps.push(place(x0 - i * 1.05, 0.8 + i * 0.55, z0));
    scatter(boxOf(1.05, 1.6, long), lambert(0x8d949e), steps);
    const crowdTex = paint(1024, 64, (g) => {
      const shirts = ["#c9283a", "#f4f6f8", "#1c4fb8", "#f0b429", "#2f9e62", "#20262e", "#e8792b", "#7d8794"];
      for (let i = 0; i < 128; i++) {
        if (rand() < 0.12) continue;
        const x = i * 8 + 4;
        const y = 22 + rand() * 8;
        g.fillStyle = shirts[Math.floor(rand() * shirts.length)];
        g.fillRect(x - 3.4, y, 6.8, 64 - y);
        g.fillStyle = ["#e3b591", "#8d5a3b", "#c98e67", "#5b3a26"][Math.floor(rand() * 4)];
        g.beginPath();
        g.arc(x, y - 5, 4, 0, 7);
        g.fill();
      }
    }, true);
    const crowd = own(new T.PlaneGeometry(long, 1.15));
    const uv = crowd.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 1.6);
    scatter(crowd, lambert(0xffffff, { map: crowdTex, alphaTest: 0.5 }), Array.from({ length: rows }, (_, i) => place(x0 - i * 1.05 - 0.1, 2.1 + i * 0.55, z0, Math.PI / 2)));
    const roof = mesh(boxOf(rows * 1.05 + 5, 0.3, long + 2), lambert(0xeef1f4), x0 - 4.6, 11.8, z0);
    roof.rotation.z = -0.07;
    scatter(boxOf(0.4, 12, 0.4), metal, Array.from({ length: 8 }, (_, i) => place(x0 - rows * 1.05, 6, z0 - long / 2 + (long * i) / 7)));
  }

  /* ------------------------------------------------------------- start line */
  const setGate = kit.buildGates();
  const lamps: THREE.Mesh[] = [];
  const [dark, red] = [basic(0x2a1012), basic(0xff2a2a)];
  {
    const p = pointAt(0);
    const g = new T.Group();
    g.position.set(p.x, 0, p.z - 34);
    for (const x of [-H - 2.2, H + 2.2]) mesh(boxOf(0.5, 6.6, 0.5), metal, x, 3.3, 0, g);
    mesh(boxOf(2 * H + 5, 0.9, 0.7), metal, 0, 6.6, 0, g);
    mesh(own(new T.PlaneGeometry(9, 0.84)), boards[0], 0, 7.55, 0.36, g);
    for (let i = 0; i < 5; i++) {
      mesh(boxOf(1.2, 1.8, 0.3), lambert(0x0d1014), (i - 2) * 1.5, 5.4, 0.1, g);
      const lamp = mesh(own(new T.CircleGeometry(0.46, 20)), dark, (i - 2) * 1.5, 5.4, 0.27, g);
      lamps.push(lamp);
    }
    root.add(g);
    const line = paint(256, 32, (c) => {
      for (let i = 0; i < 32; i++)
        for (let j = 0; j < 4; j++) {
          c.fillStyle = (i + j) % 2 ? "#f4f6f8" : "#14181f";
          c.fillRect(i * 8, j * 8, 8, 8);
        }
    });
    const check = mesh(own(new T.PlaneGeometry(2 * H, 1.75)), lambert(0xffffff, { map: line }), p.x, 0.085, p.z);
    check.rotation.x = -Math.PI / 2;
    /* One even row: a painted box for everybody. */
    const slots: THREE.Matrix4[] = [];
    for (const d of [-4.4, -2.2, 0, 2.2, 4.4]) {
      slots.push(place(d, 0.08, 1.75, 0));
      slots.push(place(d - 0.8, 0.08, 2.5, Math.PI / 2), place(d + 0.8, 0.08, 2.5, Math.PI / 2));
    }
    scatter(boxOf(1.6, 0.012, 0.12), white, slots);
  }

  /* ------------------------------------------------------------- floodlights and trees */
  const lampMat = basic(0xfff6dc);
  const floods: THREE.DirectionalLight[] = [];
  const masts: { x: number; z: number }[] = [];
  const pole = own(new T.CylinderGeometry(0.16, 0.28, 18, 8));
  const head = boxOf(3.4, 1.4, 0.4);
  for (let s = 40; s < LAP; s += 118) {
    const p = pointAt(s, -(H + 13));
    if (!clearOfTrack(p.x, p.z, H + 11) || p.x < BOUNDS.minX || p.x > BOUNDS.maxX || p.z < BOUNDS.minZ || p.z > BOUNDS.maxZ) continue;
    const g = new T.Group();
    g.position.set(p.x, 0, p.z);
    g.rotation.y = -p.yaw + Math.PI / 2;
    mesh(pole, metal, 0, 9, 0, g);
    mesh(head, [metal, metal, metal, metal, lampMat, metal], 0, 18, 0, g);
    root.add(g);
    masts.push({ x: p.x, z: p.z });
  }
  for (const [x, z] of [[-1, -1], [1, 1]]) {
    const l = new T.DirectionalLight(0xfff1d6, 0);
    l.position.set(x * 40, 34, z * 40);
    root.add(l);
    floods.push(l);
  }
  kit.plantTrees(300, () => false);
  const extras = createExtraMeshes(T, kit, CIRCUIT, EXTRAS);
  fringe(T, kit, CIRCUIT, H + 1.7, H + 2.5, [84, 108]);
  const dressed = dressTrack(T, kit, CIRCUIT, {
    bridge: CIRCUIT.at("flat") + 66,
    screen: { s: CIRCUIT.at("link") + 24, d: H + 14 },
    taken: (x, z, r) => hitsBuilding(x, z, r + 6) || SOLIDS.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.6) || masts.some((o) => Math.hypot(o.x - x, o.z - z) < r + 1),
    count: 46,
  });
  /* Tire marks into every braking zone, and painted run-off on the way out. */
  {
    const marks = lambert(0x14161a, { transparent: true, opacity: 0.34, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, depthWrite: false });
    const stripes = paint(64, 64, (g) => {
      g.fillStyle = "#eef1f4";
      g.fillRect(0, 0, 64, 64);
      g.fillStyle = "#1d57c9";
      g.beginPath();
      for (const x of [-64, 0]) [[x, 64], [x + 32, 64], [x + 96, 0], [x + 64, 0]].forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
      g.fill();
    }, true);
    const runOff = lambert(0xffffff, { map: stripes, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    CORNERS.forEach((q, i) => {
      for (let k = 0; k < 4; k++) {
        const long = 14 + rand() * 20;
        const from = q.s0 - long - 2 + rand() * 6;
        const d = lineAt(q.s0 - 10) + (rand() - 0.5) * 3.4;
        const drift = (rand() - 0.5) * 0.8;
        const geo = strip(every(from, from + long, 3), [d, d + 0.13], 0.02, 4);
        const p = geo.attributes.position;
        for (let j = 0; j < p.count; j++) p.setX(j, p.getX(j) + drift * Math.sin(j * 0.2));
        root.add(new T.Mesh(geo, marks));
      }
      const out = -Math.sign(q.r);
      if (i % 2) return;
      const at = every(q.s0 + q.len + 2, q.s0 + q.len + 18, 2);
      if (at.every((s) => ((p) => clearOfTrack(p.x, p.z, H + 4.4))(pointAt(s, out * (H + 5))))) mesh(strip(at, out < 0 ? [-H - 5, -H - 2] : [H + 2, H + 5], 0.028, 2.4), runOff);
    });
  }

  const setDaylight = (day: boolean, rain = false) => {
    const lit = kit.setSky(day, rain);
    for (const l of floods) l.intensity = lit;
  };
  setDaylight(true);
  kit.settle();

  const obstacles: Obstacle[] = [
    ...SOLIDS.map((o): Obstacle => ({ x: o.x, z: o.z, r: o.r, h: o.h, kind: "prop" })),
    ...masts.map((o): Obstacle => ({ ...o, r: 0.3, h: 18, kind: "prop" })),
    ...dressed,
  ];
  const box = { x1: BOUNDS.minX, z1: BOUNDS.minZ, x2: BOUNDS.maxX, z2: BOUNDS.maxZ };
  const none = { peds: 0, cyclists: 0, cars: 0 };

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
    collides: (x, z, r) => hitsBuilding(x, z, r),
    inWater: () => false,
    outOfBounds: (x, z) => x < BOUNDS.minX + 0.5 || x > BOUNDS.maxX - 0.5 || z < BOUNDS.minZ + 0.5 || z > BOUNDS.maxZ - 0.5,
    heightAt: courseHeight,
    surfaceAt: (x, z): SurfaceKind => {
      if (onTrack(x, z)) return "road";
      const p = locate(x, z);
      const q = CORNERS.find((c) => p.s > c.s0 - 8 && p.s < c.s0 + c.len + 8 && Math.sign(p.d) === -Math.sign(c.r) && Math.abs(c.r) < 60);
      return q && Math.abs(p.d) < GRAVEL.to ? "dirt" : "grass";
    },
    sampleMinimap: () => ({ roads: kit.roads(), bridges: [], tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: (x, z, r) => obstacles.filter((o) => Math.abs(o.x - x) < r + o.r && Math.abs(o.z - z) < r + o.r),
    trafficNear: () => [],
    setTrafficDensity: () => {},
    setDaylight,
    districtAt: () => "Circuit",
    setNextGate: setGate,
    drawExtras: extras.update,
    setLights(left) {
      /* Three, two, one: the reds fill up, and all go out for the start. */
      const on = left <= 0 ? 0 : left >= 3 ? 1 : left === 2 ? 3 : 5;
      lamps.forEach((lamp, i) => (lamp.material = i < on ? red : dark));
    },
    dispose: kit.dispose,
  };
}
