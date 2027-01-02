import { type Seat, seatsWithin } from "../benches";
import type { TimeOfDay } from "../../config/rooms";
import { lowSun } from "../sunlight";
import type * as THREE from "three";
import { further } from "../detail";
import type { FreeWorld, Obstacle } from "../city/layout";
import { createRanges } from "../ranges";
import { landscape, solid } from "../terrain";
import { copy } from "../../data/copy";
import { createCoastTrails } from "./trails";
import { cliffHeight, cliffTrail, createLand, TILE, TRAIL, WALL } from "./land";
import { createCoastTraffic } from "./traffic";
import { createCoastTowns } from "./coastTown";
import { createOverlooks, onOverlook } from "./overlooks";
import { createRivers, fallRocks, farCliffs, inRiver, RIVER_HALF, RIVERS } from "./river";
import { createFish } from "./fish";
import { createSunrays } from "./sunrays";
import { createOcean, SEA_REACH } from "./ocean";
import { createScenery } from "./scenery";
import { createShoreMat } from "./shore";
import { createRockFoam, SEA_ROCK } from "./rockFoam";
import { fileByRoad } from "./near";
import { createSplash } from "./splash";
import { createWaves } from "./waves";
import { LANE_X, bend, DISTANCES, HALF_WIDTH, heading, lifted, rise, ROAD_END, SAND, START, STRIP_LENGTH } from "./layout";

type Three = typeof import("three");
const BEHIND = 160;
/** The road runs along a cliff, like Highway 1: how far the beach sits below it, and how far out. */
const DROP = 26;
const OUT = 22;
/** The water, against the road. */
const SEA = -DROP - 3.05;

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
  /* Solid things on the sand and in the shallows: logs, rocks and sea stacks. */
  const blockers: Obstacle[] = [];
  /* Bushes that drag at the bike. */
  const brushes: { x: number; z: number; r: number }[] = [];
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
  const ribbon = (rows: [number, number][], mat: THREE.Material, perM: number, wobble = 0, high = false) => {
    /* In short pieces: one piece miles long is drawn inches out of place, and sand shows through the wet sand on it. */
    const steps = high ? (long + 1700) / 5 : Math.round(long / 24);
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = 0; k <= steps; k++) {
      /* Long enough that neither end shows inside the fog, even from the end of the strip. */
      const z = BEHIND + 400 - ((long + 1700) * k) / steps;
      rows.forEach(([x, y], r) => {
        /* Only sand above the wash wobbles, so none pokes up through the waves. */
        const w = wobble && r > 0 && r < rows.length - 1 && y > -1.5 ? Math.sin(z * 0.013 + r * 1.9) * 0.55 + Math.sin(z * 0.041 + r) * 0.3 : 0;
        pos.push(x + w * wobble * 2.2 + bend(z), high ? lifted(y, z) : y * (1 + w * wobble * 0.32), z);
        uv.push(x * perM, z * perM);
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
  const E = HALF_WIDTH + SAND;
  /** Moves a shape that was made straight and level, point by point, onto the real road. */
  const along3 = (geo: THREE.BufferGeometry) => {
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + bend(p.getZ(i)), lifted(p.getY(i), p.getZ(i)), p.getZ(i));
    geo.computeVertexNormals();
    return own(geo);
  };
  const sand = paint(256, 256, grains("#cdb588", ["rgba(120,96,58,.25)", "rgba(244,228,188,.4)", "rgba(96,78,50,.2)"]));
  const sandMat = lambert(0xffffff, { map: sand, side: T.DoubleSide });
  const BEACH: [number, number][] = [[E, -0.06], [E + 6, -0.5], [E + 14, -1.7], [E + 24, -2.7], [E + 48, -3.7]];
  /** How high the sand is, this far out from the road. */
  const beach = (x: number) => {
    const i = Math.max(1, BEACH.findIndex((b) => b[0] >= x));
    const [[x0, y0], [x1, y1]] = [BEACH[i - 1], BEACH[i]];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  /** Sea level in the shore group's own height: water starts where the sand dips under it. */
  const LOCAL_SEA = -3.05;
  let SHORE_X = E + 48;
  for (let x = E + 24; x <= E + 48; x += 0.05)
    if (beach(x) <= LOCAL_SEA) {
      SHORE_X = x;
      break;
    }
  /* A touch higher where the slope changes, or the land under it shows as a dark line. */
  shore.add(ribbon(BEACH.map(([x, y]): [number, number] => [x, x === E + 14 ? y + 0.07 : y]), sandMat, 0.11, 1));
  /* The sea bed under the open water: a dark shelf falling away at the slope the ride uses, so
     the view from under the surface never shows the empty edge of the world. */
  const bedMat = lambert(0x76857f, { map: sand });
  shore.add(ribbon(Array.from([48, 58, 72, 90, 115, 150, 200, 270, 360, 500, 700, 1000, 1500, 2400, 3600], (o): [number, number] => [E + o, o > 48 ? -3.7 - (o - 48) * 0.11 : -3.7]), bedMat, 0.11));
  /* Sand on both sides, from under the pavement out to the first plants. */
  for (const side of [-1, 1]) ribbon((side < 0 ? [[-E - 0.4, -0.04], [-HALF_WIDTH + 0.2, -0.015]] : [[HALF_WIDTH - 0.2, -0.015], [E + 0.4, -0.04]]) as [number, number][], sandMat, 0.11, 0, true);
  const cliff = paint(256, 256, (g) => {
    grains("#978772", ["rgba(70,60,50,.34)", "rgba(206,194,170,.34)", "rgba(92,104,62,.3)"], 1500)(g);
    for (let y = 0; y < 256; y += 12 + rand() * 16) {
      g.fillStyle = `rgba(84,62,40,${0.16 + rand() * 0.26})`;
      g.fillRect(0, y, 256, 2 + rand() * 5);
    }
  });
  const land = createLand(T, root, { edge: E, small, rand });
  const ocean = createOcean(T, root, { shore: OUT + E + 20, level: SEA, small });
  /* Everything after this was placed with these numbers already drawn. Without them every rock on the coast moves. */
  for (let i = 0; i < 1560; i++) rand();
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
      blockers.push({ x: OUT + s.x + bend(s.z), z: s.z, r: s.r * 1.08, h: -DROP - 5 + s.h, kind: "prop", what: "rock" });
      const m = new T.Mesh(stackGeo[stacks.length % 3], stackMat);
      m.name = SEA_ROCK;
      m.scale.set(s.r, s.h, s.r * (0.8 + rand() * 0.6));
      m.rotation.y = rand() * 6;
      m.position.set(s.x + bend(s.z), -5, s.z);
      shore.add(m);
      const cap = new T.Mesh(stackGeo[(stacks.length + 1) % 3], capMat);
      cap.name = "rock cap";
      cap.scale.set(s.r * 0.62, 1.1, s.r * 0.56);
      cap.position.set(s.x + bend(s.z), s.h - 5.55, s.z);
      shore.add(cap);
      for (let i = small ? 1 : 3; i > 0; i--) {
        const [a, r] = [rand() * 6.28, 0.6 + rand() * 1.5];
        const lh = 2.4 + rand() * 1.6;
        const lx = s.x + Math.cos(a) * (s.r + 1 + rand() * 4);
        const lz = s.z + Math.sin(a) * (s.r + 1 + rand() * 4);
        const low = new T.Mesh(stackGeo[i % 3], stackMat);
        low.name = SEA_ROCK;
        low.scale.set(r, lh, r * 1.2);
        low.position.set(lx + bend(lz), -5, lz);
        shore.add(low);
        const ltop = -DROP - 5 + lh;
        if (ltop > SEA - 0.1) blockers.push({ x: OUT + lx + bend(lz), z: lz, r: r * 0.95, h: ltop, kind: "prop", what: "rock" });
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
    /* Slim headlands: they stay back from the waterline, so the whole beach can be ridden along. */
    const [reach, wide] = [10 + rand() * 8, 24 + rand() * 26];
    /* Keep clear of the beach trail at every tile. */
    let clash = false;
    for (let k = 0; k * TILE < STRIP_LENGTH + 900; k++) if (z - wide * 1.3 < -(k * TILE + 20) && z + wide * 1.3 > -(k * TILE + 240)) clash = true;
    if (clash || RIVERS.some((r) => Math.abs(z - r.z) < RIVER_HALF + wide * 1.3 + 12)) continue;
    const y = -1.4 - rand() * 1.6;
    root.add(new T.Mesh(along3(headGeo.clone().scale(reach, DROP + 5, wide).translate(E + 9, y, z)), headMat));
    heads.push({ x: E + 9, y, z, reach, wide });
  }
  const waves = createWaves(T, shore, { shore: E + 20, waterline: SHORE_X - E - 20, small, sea: ocean.uniforms });
  ocean.uniforms.seaWide.value = waves.wide;
  /* The wet sand at the water's edge: dry to damp to dark wet sand, with sky sheen and a moving foam line. */
  const shoreMat = own(createShoreMat(T, { sea: ocean.uniforms, waterline: SHORE_X, shore: E + 20 }));
  shore.add(ribbon(([E + 12, E + 17, E + 22, E + 26, E + 29, E + 31.5, E + 34, E + 38, E + 43, E + 48] as number[]).map((x): [number, number] => [x, beach(x) + 0.05]), shoreMat, 0.1));
  /* Kept apart from the rest: under water this is nearly all there is to see. */
  const living = new T.Group();
  living.name = "sea life";
  root.add(living);
  const splash = createSplash(T, living, SEA);
  const fish = createFish(T, living, { sea: SEA, shoreX: OUT + SHORE_X, fromZ: 120, toZ: -STRIP_LENGTH - 150, small, bed: (x, z) => groundAt(x, z) });
  const rays = createSunrays(T, living, { sea: SEA, small, water: ocean.uniforms });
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
  const strip = new T.Mesh(along3(new T.PlaneGeometry(HALF_WIDTH * 2, paved, 1, paved / 5).rotateX(-Math.PI / 2).translate(0, 0, middle)), own(solid(T, !small, { map: road, roughness: 0.8 })));
  strip.name = "strip";
  root.add(strip);
  (strip.material as THREE.Material).userData.wet = 1;
  (sandMat as THREE.Material).userData.wet = 0.2;

  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const at = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx) =>
    m4.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), new T.Vector3(sx, sy, sz)).clone();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], to: THREE.Object3D = root) => {
    const mesh = own(new T.InstancedMesh(geo, mat, list.length));
    /* On the beach things only follow the curve; up top they follow the hills too. */
    const spot = new T.Matrix4();
    list.forEach((m, i) => {
      spot.copy(m);
      const [y, z] = [m.elements[13], m.elements[14]];
      spot.elements[12] += bend(z);
      if (to === root) spot.elements[13] = lifted(y, z);
      mesh.setMatrixAt(i, spot);
    });
    geo.userData.stretched = true;
    mat.userData.noGrain = true;
    to.add(mesh);
  };
  const metal = lambert(0x3a414b);
  /* Reflectors along the edge lines and down the middle, like the real highway. */
  for (const [x, color] of [[-9.72, 0xf2f5f7], [9.72, 0xf2f5f7], [0.02, 0xf0c03a]] as const)
    scatter(own(new T.BoxGeometry(0.11, 0.035, 0.1)), lambert(color, { emissive: color, emissiveIntensity: 0.25 }), Array.from({ length: Math.floor(ROAD_END / 24) }, (_, i) => at(x, 0.018, -6 - i * 24)));
  /* Driftwood and rocks on the beach. */
  const put = (n: number, geo: THREE.BufferGeometry, mat: THREE.Material, place: () => THREE.Matrix4, to?: THREE.Object3D) => scatter(own(geo), mat, Array.from({ length: n }, place), to);
  const along = () => BEHIND - rand() * long;
  const onSand = (out: number, up: number, turn: number, ...size: number[]) => at(E + out, beach(E + out) + up, along(), turn, ...size);
  put(70, new T.CylinderGeometry(0.16, 0.24, 1, 6).rotateX(Math.PI / 2), lambert(0xa99a86), () => {
    const out = 13 + rand() * 9;
    const turn = rand() * 6;
    const len = 2 + rand() * 4;
    const z = along();
    /* Low enough to roll over, so it is a hump along its whole length. */
    blockers.push({ x: OUT + E + out + bend(z), z, r: len / 2, h: -DROP + beach(E + out) + 0.42, kind: "prop", what: "log", ax: Math.sin(turn), az: Math.cos(turn), long: len / 2 + 0.5, wide: 0.55 });
    return at(E + out, beach(E + out) + 0.12, z, turn, 1, 1, len);
  }, shore);
  put(260, new T.DodecahedronGeometry(1, 0), lambert(0x6d6155, { flatShading: true }), () => {
    const out = 20 + rand() * 16;
    const turn = rand() * 6;
    const sx = 0.5 + rand() * 1.6;
    const sy = 0.4 + rand() * 1.1;
    const z = along();
    const top = -DROP + beach(E + out) + 0.05 + sy;
    /* Only rocks that show above the water or sand can be hit. */
    if (top > SEA + 0.05) blockers.push({ x: OUT + E + out + bend(z), z, r: Math.max(0.5, sx * 0.85), h: top, kind: "prop", what: "rock" });
    return at(E + out, beach(E + out) + 0.05, z, turn, sx, sy);
  }, shore);
  /* Dune plants under the cliff and a line of kelp left by the last tide. */
  const some = small ? 0.4 : 1;
  /* Dune brush, kept off the lower end of the beach trail. */
  const duneSpots = Array.from({ length: Math.round(420 * some) }, () => {
    let out = 1 + rand() ** 1.6 * 11;
    let z = along();
    for (let t = 0; t < 6 && cliffTrail(22 + out, z).w > 0.12; t++) {
      out = 1 + rand() ** 1.6 * 11;
      z = along();
    }
    return { out, z, turn: rand() * 6, a: 0.4 + rand() * 0.8, b: 0.35 + rand() * 0.4 };
  });
  for (const d of duneSpots) brushes.push({ x: OUT + E + d.out + bend(d.z), z: d.z, r: 0.8 + d.a * 0.8 });
  scatter(land.brush[1], land.kit.leaves, duneSpots.map((d) => at(E + d.out, beach(E + d.out) - 0.1, d.z, d.turn, d.a, d.b)), shore);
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
    const gate = new T.Group();
    gate.position.set(bend(z), rise(z), z);
    gate.rotation.y = -heading(z);
    root.add(gate);
    const b = new T.Mesh(faceGeo, [metal, metal, metal, metal, face, face]);
    b.position.set(0, 6.6, 0);
    gate.add(b);
    for (const x of [-1, 1]) {
      const l = new T.Mesh(legGeo, metal);
      l.position.set(x * (HALF_WIDTH + 0.8), 3.7, 0);
      gate.add(l);
    }
    checkMat.polygonOffset = true;
    checkMat.polygonOffsetFactor = -1;
    checkMat.polygonOffsetUnits = -4;
    const line = new T.Mesh(along3(lineGeo.clone().rotateX(-Math.PI / 2).translate(0, 0.012, z)), checkMat);
    root.add(line);
  };
  arch(-1.4, "AMP WORKSHOP", "#0b1017");
  const LABEL: Record<string, string> = { eighth: "1/8 MILE", quarter: "1/4 MILE", half: "1/2 MILE" };
  for (const d of DISTANCES) arch(-d.meters, LABEL[d.id], "#c2342a");
  arch(-STRIP_LENGTH + 700, "BRAKE", "#f2c230", "#14181f");

  /* The end: the river has taken the road. Cones across it and slabs broken loose. */
  {
    const dirt = new T.Mesh(along3(new T.PlaneGeometry(HALF_WIDTH * 2 + 1, 700, 1, 140).rotateX(-Math.PI / 2).translate(0, -0.1, -ROAD_END - 349)), lambert(0x7a6246, { map: sand }));
    root.add(dirt);
    const slab = own(solid(T, !small, { color: 0x6d7074, roughness: 0.9 }));
    const slabs: THREE.Matrix4[] = [];
    for (let i = 0; i < 26; i++) {
      const [out, big] = [1.5 + (i / 26) * 12, 1.1 + rand() * 1.7];
      const tip = Math.min(0.55, 0.08 + out * 0.04);
      slabs.push(m4.compose(new T.Vector3((rand() - 0.5) * 18.5, -0.1 + tip * big * 0.25, -ROAD_END - out), q.setFromEuler(e.set((rand() - 0.5) * tip * 2, rand() * 6, (rand() - 0.5) * tip * 2)), new T.Vector3(big, 0.24, big * (0.6 + rand() * 0.5))).clone());
    }
    scatter(own(new T.BoxGeometry(1, 1, 1)), slab, slabs);
    scatter(own(new T.DodecahedronGeometry(1, 0)), stackMat, Array.from({ length: small ? 24 : 60 }, () => {
      const out = 9 + rand() * 14;
      return at((rand() - 0.5) * 20, 0.1, -ROAD_END - out, rand() * 6, 0.25 + rand() * out * 0.06, 0.25 + rand() * out * 0.05);
    }));
    const cones: THREE.Matrix4[] = [];
    for (let i = 0; i < 13; i++) cones.push(at(-10.8 + i * 1.8, 0, -ROAD_END));
    /* Two staggered lines at the start as well, and along the sand at both ends, short of the water. */
    const bank = RIVERS[0].z - RIVER_HALF;
    for (let i = 0; i < 27; i++) cones.push(at(-11.7 + i * 0.9, 0, bank - 6 - (i % 2) * 1.6));
    const sandCones: THREE.Matrix4[] = [];
    for (const z of [bank - 7, RIVERS[1].z + RIVER_HALF + 7]) for (let i = 0; i < 46; i++) sandCones.push(at(E + 1.5 + i, beach(E + 1.5 + i), z + (i % 2) * 1.7));
    /* Two lines of them close in from the edges, so the end is seen coming. */
    for (let i = 1; i < 9; i++) for (const side of [-1, 1]) cones.push(at(side * Math.min(9.3, 5.6 + i * 0.5), 0, -ROAD_END + i * 9));
    const profile = [[0.3, 0], [0.3, 0.05], [0.19, 0.06], [0.04, 0.86], [0, 0.86]].map(([r, y]) => new T.Vector2(r, y));
    const [body, band] = [own(new T.LatheGeometry(profile, 12)), own(new T.CylinderGeometry(0.105, 0.145, 0.2, 12, 1, true).translate(0, 0.44, 0))];
    const [orange, white] = [lambert(0xff5a14, { emissive: 0x3a1200 }), own(new T.MeshBasicMaterial({ color: 0xf4f6f8 }))];
    for (const [list, to] of [[cones, root], [sandCones, shore]] as const) scatter(body, orange, list, to), scatter(band, white, list, to);
  }

  /* Sea caves worn into the beach side of the headlands (the canyon rock along the sand): dark arches with
     a rock rim, an overhanging brow and loose stones, all facing the beach and the water. */
  {
    const w = 3;
    const side = 0.4;
    const bottom = -2.8;
    const mouth = new T.Shape();
    mouth.moveTo(-w, bottom);
    mouth.lineTo(-w, side);
    mouth.absarc(0, side, w, Math.PI, 0, true);
    mouth.lineTo(w, bottom);
    mouth.closePath();
    const mouthGeo = own(new T.ShapeGeometry(mouth, 14));
    const mouthMat = own(new T.MeshBasicMaterial({ color: 0x0b0806, side: T.DoubleSide }));
    const rimGeo = own(new T.TorusGeometry(w + 0.35, 0.6, 6, 16, Math.PI));
    const rimMat = lambert(0x6f5d4b, { flatShading: true });
    const browGeo = own(new T.BoxGeometry(1, 1, 1));
    const stoneGeo = own(new T.DodecahedronGeometry(1, 0));
    const stoneMat = lambert(0x8a7762, { flatShading: true });
    let cs = 4211;
    const crand = () => ((cs = (cs * 16807) % 2147483647) - 1) / 2147483646;
    const sandAt = (x: number) => {
      const out = x - OUT;
      return -DROP + (out >= E ? beach(Math.min(E + 48, out)) : -0.06);
    };
    for (const h of heads) {
      const many = crand() < 0.45 ? 2 : 1;
      for (let i = 0; i < many; i++) {
        /* Around the seaward half of the headland, so each mouth opens onto the sand. */
        const a = (many === 1 ? crand() * 1.1 - 0.55 : (i ? 1 : -1) * (0.3 + crand() * 0.35)) + (crand() - 0.5) * 0.15;
        const [ca, sa] = [Math.cos(a), Math.sin(a)];
        const x = h.x + ca * h.reach * 0.88;
        const z = h.z + sa * h.wide * 0.88;
        const k = 0.85 + crand() * 0.35;
        /* Facing out from the rock, leaning back a little into it. */
        const Z = new T.Vector3(ca, 0.16, sa).normalize();
        const X = new T.Vector3(-sa, 0, ca).normalize();
        const Y = new T.Vector3().crossVectors(Z, X).normalize();
        const g = new T.Group();
        g.position.set(x + bend(z), sandAt(x) + 2.75 * k, z).addScaledVector(new T.Vector3(ca, 0, sa), 0.4);
        g.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(X, Y, Z));
        g.scale.setScalar(k);
        g.add(new T.Mesh(mouthGeo, mouthMat));
        const rim = new T.Mesh(rimGeo, rimMat);
        rim.position.y = side;
        g.add(rim);
        const brow = new T.Mesh(browGeo, rimMat);
        brow.scale.set(6.9, 1.0, 1.7);
        brow.position.set(0, side + w + 0.95, 0.35);
        brow.rotation.x = -0.22;
        g.add(brow);
        for (let st = 0, n = 4 + Math.floor(crand() * 3); st < n; st++) {
          const stone = new T.Mesh(stoneGeo, stoneMat);
          stone.position.set(-w - 0.5 + crand() * (w * 2 + 1), bottom - 0.1 + crand() * 0.25, 0.3 + crand() * 0.7);
          const sk = 0.3 + crand() * 0.55;
          stone.scale.set(sk, sk * (0.6 + crand() * 0.4), sk);
          stone.rotation.set(crand() * 3, crand() * 3, crand() * 3);
          g.add(stone);
        }
        root.add(g);
      }
    }
  }

  /* The way down to the beach is easy to miss: bushes have grown over the top of it, and only an old sign says it is there. */
  {
    const words = copy.labs.ride.beachTrail;
    const [lean, tip] = [new T.Quaternion(), new T.Euler()];
    const posts: THREE.Matrix4[] = [];
    const cover: THREE.Matrix4[] = [];
    const boards: THREE.Matrix4[] = [];
    const faces: THREE.Matrix4[] = [];
    const len = Math.hypot(TRAIL.run, TRAIL.along);
    const [ux, uz] = [TRAIL.run / len, -TRAIL.along / len];
    /** A spot `s` of the way down and `side` meters off the middle of the trail. */
    const spot = (k: number, s: number, side: number) => {
      const [x, z] = [E + TRAIL.over + TRAIL.run * s - uz * side, -k * TILE - (TRAIL.t + TRAIL.along * s) + ux * side];
      return { x, z, y: cliffHeight(Math.max(0, x - E), z) };
    };
    const grow = (k: number, s: number, side: number, size: number, tall: number) => {
      const p = spot(k, s, side);
      if (p.x < E - 0.1) return;
      cover.push(at(p.x, p.y - 0.12, p.z, rand() * 6, size, size * tall));
      brushes.push({ x: p.x + bend(p.z), z: p.z, r: size * 0.9 });
    };
    for (let k = 0; k * TILE < ROAD_END + 480; k++) {
      /* A curtain across the mouth, thick enough to hide the dirt and soft enough to ride through. */
      for (let i = 0; i < 26; i++) grow(k, -0.02 + rand() * 0.085, (rand() - 0.5) * 6.4, 0.75 + rand() * 0.6, 0.7 + rand() * 0.35);
      /* Then growth leaning in from both sides, with a clear line between. */
      for (let s = 0.08; s < 0.9; s += 0.02) for (const side of [-1, 1]) if (rand() < 0.75) grow(k, s + rand() * 0.015, side * (2.1 + rand() * 1.1), 0.5 + rand() * 0.6, 0.65 + rand() * 0.4);
      /* The cut above it has greened over. */
      for (let s = 0.05; s < 0.97; s += small ? 0.02 : 0.009) grow(k, s, -(2.9 + rand() * 5.5), 0.6 + rand() * 0.9, 0.6 + rand() * 0.4);
      /* What is left of the fence: a few crooked posts. */
      for (let s = 0.03; s < 1; s += 0.05) for (const side of [-1, 1]) {
        if (rand() < 0.62) continue;
        const p = spot(k, s, side * 2.7);
        lean.setFromEuler(tip.set((rand() - 0.5) * 0.7, rand() * 3, (rand() - 0.5) * 0.7));
        posts.push(new T.Matrix4().compose(new T.Vector3(p.x, p.y + 0.3, p.z), lean, new T.Vector3(1, 0.7 + rand() * 0.4, 1)));
      }
      /* The sign, tilted and half in the leaves, just before the gap. */
      const [x, z] = [E + 0.5, -k * TILE - TRAIL.t + 5];
      const y = cliffHeight(0.5, z);
      lean.setFromEuler(tip.set(-0.05, -0.28, 0.1));
      posts.push(new T.Matrix4().compose(new T.Vector3(x, y + 0.7, z - 0.08), lean, new T.Vector3(1, 1.5, 1)));
      const center = new T.Vector3(x - 0.08, y + 1.3, z);
      boards.push(new T.Matrix4().compose(center, lean, new T.Vector3(1.5, 0.62, 0.05)));
      faces.push(new T.Matrix4().compose(center.clone().add(new T.Vector3(0, 0, 0.03).applyQuaternion(lean)), lean, new T.Vector3(1.5, 0.62, 1)));
      blockers.push({ x: x + bend(z), z: z - 0.08, r: 0.12, h: lifted(y, z) + 1.6, kind: "prop" });
      for (const [dx, dz, size] of [[0.7, 0.3, 0.6], [-0.35, 0.5, 0.34], [0.9, -0.7, 0.8]]) cover.push(at(x + dx, cliffHeight(Math.max(0, 0.5 + dx), z + dz) - 0.1, z + dz, rand() * 6, size, size * 0.85));
    }
    /* Three gray planks with the paint mostly gone. */
    const old = paint(512, 212, (g) => {
      for (let i = 0; i < 3; i++) {
        g.fillStyle = ["#8b7d69", "#7d705e", "#857662"][i];
        g.fillRect(0, i * 71, 512, 69);
        g.fillStyle = "#2b241c";
        g.fillRect(0, i * 71 + 68, 512, 4);
      }
      g.fillStyle = "#ece3cc";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = "700 62px Georgia, serif";
      g.fillText(words.name, 256, 62, 470);
      g.font = "italic 700 46px Georgia, serif";
      g.fillText(words.hint, 232, 146, 390);
      g.strokeStyle = "#ece3cc";
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(446, 118);
      g.lineTo(478, 172);
      g.moveTo(450, 164);
      g.lineTo(478, 172);
      g.lineTo(484, 144);
      g.stroke();
      /* Weather: long scratches along the grain, rust under the nails and moss in one corner. */
      for (let i = 0; i < 210; i++) {
        g.fillStyle = rand() < 0.7 ? "rgba(112,99,80,.55)" : "rgba(52,44,34,.4)";
        g.fillRect(rand() * 512, rand() * 212, 8 + rand() * 46, 1 + rand() * 1.8);
      }
      for (const nail of [22, 490]) for (let i = 0; i < 3; i++) {
        g.fillStyle = "rgba(108,52,22,.7)";
        g.fillRect(nail - 2, i * 71 + 32, 5, 26);
        g.fillStyle = "#33261d";
        g.fillRect(nail - 4, i * 71 + 28, 8, 8);
      }
      for (let i = 0; i < 160; i++) {
        g.fillStyle = "rgba(78,98,46,.55)";
        g.fillRect(rand() ** 2 * 150, 212 - rand() ** 2 * 80, 7, 6);
      }
    });
    const wood = lambert(0x6f6150);
    const block = own(new T.BoxGeometry(1, 1, 1));
    scatter(own(new T.BoxGeometry(0.12, 1.1, 0.12)), wood, posts);
    scatter(block, wood, boards);
    scatter(own(new T.PlaneGeometry(1, 1)), own(new T.MeshLambertMaterial({ map: old, emissive: 0xffffff, emissiveMap: old, emissiveIntensity: 0.22 })), faces);
    scatter(land.brush[1], land.kit.leaves, cover);
  }

  const lookouts = createOverlooks(T, root, own, land.brush[1], land.kit.leaves);
  blockers.push(...lookouts.solid);

  const towns = createCoastTowns(T, root, { high: !small, own, paint });
  blockers.push(...towns.solids);

  const scenery = createScenery(T, root, { small, rand, along, dropTo: -DROP, kit: land.kit });
  own(createRockFoam(T, root, { level: SEA, shore: OUT + E + 20, small, sea: ocean.uniforms }));

  /** The hundreds of rocks in the shallows become a few groups, so a picture takes far fewer trips to the graphics card. */
  const gatherRocks = () => {
    const groups = new Map<string, THREE.Mesh[]>();
    for (const m of shore.children) {
      if (!(m instanceof T.Mesh) || (m.material !== stackMat && m.material !== capMat) || m instanceof T.InstancedMesh) continue;
      const key = `${m.geometry.id},${(m.material as THREE.Material).id},${Math.floor(m.position.z / 700)}`;
      groups.set(key, [...(groups.get(key) ?? []), m]);
    }
    for (const list of groups.values()) {
      const all = own(new T.InstancedMesh(list[0].geometry, list[0].material, list.length));
      list.forEach((m, i) => {
        m.updateMatrix();
        all.setMatrixAt(i, m.matrix);
        shore.remove(m);
      });
      all.name = list[0].name;
      all.computeBoundingSphere();
      shore.add(all);
    }
  };

  /* A sky that travels with the bike. */
  const skyGeo = own(new T.SphereGeometry(900, 24, 12));
  const sky = new T.Mesh(skyGeo, own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  /* Mountains on the land side, coming down to the sea in capes far ahead. */
  const ranges = createRanges(T, sky, { map: "drag", small, tall: 300, mask: (dx) => Math.min(1, Math.max(0, (0.34 - dx) / 0.5)) });
  /* Fog above water, and the dark blue haze that closes in from below the surface. */
  let fogColor = 0xd4e6ee;
  let fogNear = 240;
  let fogFar = 900;
  let sunk = false;
  let wantWet = false;
  /** What is hidden while the view is under water, to put back after. */
  const dry: THREE.Object3D[] = [];
  const UNDER = new Set(["ocean", "sea life"]);
  let bgAbove = 0x0a1016;
  /** Dark water at night. By day the sun still gets down there. */
  const deep = new T.Color();
  let sight = 5;
  /* Under the surface everything ahead and below turns to dark water: a short fog, the same color behind,
     no sky and no far ranges, so no light blue shows through anywhere. */
  const setWet = (wet: boolean) => {
    wantWet = wet;
    if (wet === sunk) return;
    sunk = wet;
    rays.show(wet);
    if (wet) {
      const day = ocean.uniforms.seaDay.value > 0;
      sight = day ? 15 : 6;
      deep.setHex(day ? 0x0a4560 : 0x020c18).multiplyScalar(day ? ocean.uniforms.seaLight.value : 1);
      ocean.uniforms.seaHaze.value.set(deep.r, deep.g, deep.b, sight);
    }
    ocean.uniforms.seaUnder.value = wet ? 1 : 0;
    /* The ranges are children of the sky, so they hide with it. */
    sky.visible = !wet;
    /* You see a few meters down there. Everything up on land would still be drawn, all of it, behind solid dark water. */
    for (const o of root.children) {
      if (o === shore || o === sky || UNDER.has(o.name)) continue;
      if (wet && o.visible) dry.push(o);
    }
    for (const o of shore.children) if (wet && o.visible && o.name === "rock cap") dry.push(o);
    for (const o of dry) o.visible = !wet;
    if (!wet) dry.length = 0;
    if (scene.background instanceof T.Color) {
      if (wet) {
        bgAbove = scene.background.getHex();
        scene.background.copy(deep);
      } else scene.background.setHex(bgAbove);
    }
    const f = scene.fog;
    if (f instanceof T.Fog) {
      if (wet) {
        f.color.copy(deep);
        f.near = 0.2;
        f.far = sight;
      } else {
        f.color.setHex(fogColor);
        f.near = fogNear;
        f.far = fogFar;
      }
    }
  };
  const setDaylight = (time: TimeOfDay, rain = false) => {
    const below = wantWet;
    setWet(false);
    const [day, dusky, dawn] = [time !== "night", lowSun(time), time === "sunrise"];
    const grey = day && rain;
    const p = skyGeo.attributes.position;
    const low = new T.Color(grey ? 0xa3b0b8 : day ? 0xd4e6ee : 0x1b2236);
    const high = new T.Color(grey ? 0x5b6671 : day ? 0x3b82cb : 0x04070e);
    if (dusky) {
      low.setHex(dawn ? 0xe2c7b6 : 0xc08a90);
      high.setHex(dawn ? 0x8298b8 : 0x3c315f);
      if (rain) (low.lerp(new T.Color(0xa3b0b8), 0.35), high.lerp(new T.Color(0x5b6671), 0.35));
    }
    const out = new Float32Array(p.count * 3);
    const c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      c.copy(low).lerp(high, Math.min(1, Math.max(0, p.getY(i) / 700)) ** 0.6);
      out.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new T.BufferAttribute(out, 3));
    ocean.set(time, rain, low, high);
    scenery.set(day, rain);
    towns.setNight(!day);
    rivers.setNight(!day);
    ranges.set(time, rain, low.getHex());
    fogColor = low.getHex();
    fogNear = day ? (dawn ? 70 : rain ? 150 : dusky ? 190 : 280) : 130;
    fogFar = (day ? (dawn ? 640 : rain ? 800 : 1000) : 850) * further();
    scene.fog = new T.Fog(fogColor, fogNear, fogFar);
    if (below) setWet(true);
  };
  land.step(START.z);

  const bounds = { minX: -HALF_WIDTH, maxX: HALF_WIDTH, minZ: -STRIP_LENGTH, maxZ: BEHIND };
  /* Each stands on the seabed: `tall` is from its top down to its foot. */
  const falls = [...fallRocks(E).map((h) => ({ ...h, tall: DROP + 5 })), ...farCliffs().map((h) => ({ ...h, tall: h.y + DROP + 14 }))];
  /* The far cliffs are seen whole from the road, so they get buttresses, cracks and ledges the small headlands do without. */
  const cragGeo = own(new T.CylinderGeometry(0.8, 1, 1, small ? 72 : 132, small ? 12 : 26));
  {
    const around = (small ? 72 : 132) + 1;
    const [p, uv] = [cragGeo.attributes.position, cragGeo.attributes.uv];
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, x);
      const crack = Math.abs(Math.sin(a * 9 + Math.sin(a * 4 + y * 3) * 1.4)) ** 0.5;
      const ledge = 0.018 * Math.sin(y * 21 + Math.sin(a * 3) * 2.5) + 0.012 * Math.sin(y * 47 + a * 5);
      const k = 1 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7 + 2) + 0.05 * Math.sin(a * 13 + 4.5) - 0.075 * (1 - crack) + ledge + 0.015 * Math.sin(a * 29 + y * 8);
      const rim = y > 0.49 ? 0.025 * Math.sin(a * 6 + 1) + 0.014 * Math.sin(a * 17) : 0;
      p.setXYZ(i, x * k, y - 0.5 + rim, z * k);
      if (i < around * ((small ? 12 : 26) + 1)) uv.setXY(i, uv.getY(i) * 3, uv.getX(i) * 9);
      else uv.setXY(i, x * 2.4, z * 2.4);
    }
    cragGeo.computeVertexNormals();
  }
  for (const [i, h] of falls.entries()) root.add(new T.Mesh(along3((i < RIVERS.length * 2 ? headGeo : cragGeo).clone().scale(h.reach, h.tall, h.wide).translate(h.x, h.y, h.z)), headMat));
  /* Wind-bent cypress and firs along the top of the far cliffs. */
  const crowns = { cypress: [] as THREE.Matrix4[], fir: [] as THREE.Matrix4[] };
  for (const h of farCliffs())
    for (let i = 0; i < (small ? 7 : 16); i++) {
      const [a, r] = [rand() * Math.PI * 2, 0.15 + Math.sqrt(rand()) * 0.5];
      const s = 0.8 + rand() * 0.6;
      crowns[h.y > 30 && i % 3 === 0 ? "fir" : "cypress"].push(at(h.x + Math.cos(a) * r * h.reach, h.y - 0.8, h.z + Math.sin(a) * r * h.wide, rand() * 6.28, s, s * (0.85 + rand() * 0.3), s));
    }
  for (const kind of ["cypress", "fir"] as const) {
    scatter(land.kit.parts[kind].bark, land.kit.bark, crowns[kind]);
    scatter(land.kit.parts[kind].leaves, land.kit.leaves, crowns[kind]);
  }
  const solidRock = [...heads.map((h) => ({ ...h, tall: DROP + 5 })), ...falls];
  /** The ground anywhere, on the straight and level plan: the road, the hill, the cliff and its headlands, then the beach. The sea holds things up. */
  const planAt = (x: number, z: number): number => {
    if (onOverlook(x, z)) return 0;
    let y = land.heightAt(x, z);
    if (x >= OUT + E) {
      /* Beach, then a seabed that shelves down without end: shallow at the waterline, a bottomless pit further out. */
      const out = x - OUT - E;
      const shelf = out >= 48 ? -3.7 - (out - 48) * 0.11 : beach(x - OUT);
      y = Math.max(y, -DROP + shelf);
    }
    for (const h of solidRock) {
      const [dx, dz] = [(x - h.x) / h.reach, (z - h.z) / h.wide];
      const r = Math.hypot(dx, dz);
      if (r > 1.3) continue;
      const a = Math.atan2(dz, dx);
      const k = r / (1 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7 + 2) + 0.05 * Math.sin(a * 13 + 4.5));
      if (k < 1) y = Math.max(y, h.y - (Math.max(0, k - 0.8) / 0.2) * h.tall);
    }
    return y;
  };
  const groundAt = (x: number, z: number): number => lifted(planAt(x - bend(z), z), z);
  const traffic = createCoastTraffic(T, root, towns.kit, groundAt);
  const rivers = createRivers(T, root, { small, edge: E, beachAt: OUT + E, sea: SEA, rock: stackMat, rand, own, paint, planAt });
  blockers.push(...rivers.solids);
  const paths = createCoastTrails(T, root, { small, edge: E, ground: groundAt, own, paint });
  blockers.push(...paths.solids);
  const seats: Seat[] = [...lookouts.seats, ...towns.seats, ...paths.seats];
  setDaylight("day");
  const legs = [-1.4, ...DISTANCES.map((d) => -d.meters), -STRIP_LENGTH + 700].flatMap((z) => [-1, 1].map((side) => ({ x: side * (HALF_WIDTH + 0.8) + bend(z), z, r: 0.3, kind: "prop" as const })));
  const box = { x1: bounds.minX, z1: bounds.minZ, x2: bounds.maxX, z2: bounds.maxZ };
  const solidNear = fileByRoad<Obstacle>([...legs, ...blockers]);
  const brushNear = fileByRoad(brushes);
  gatherRocks();
  return {
    far: SEA_REACH + 400,
    spawn: START,
    activeChunks: 1,
    totalChunks: 1,
    trafficCounts: { cyclists: 0, cars: traffic.cars.length },
    roadHalf: HALF_WIDTH,
    bounds,
    ramps: [],
    obstacles: [],
    update: (x, z, now, _py?, eye?) => {
      sky.position.set(x, 0, z);
      /* The ranges ahead start twice as far off and creep closer all the way down the road. */
      ranges.root.scale.z = 1.9 - 0.9 * Math.min(1, Math.max(0, -z / ROAD_END)) ** 0.6;
      if (!sunk) land.step(z, (eye ? eye.x : x) - bend(z), fogFar);
      waves.step(z, now);
      splash.step(now);
      ocean.step(x, z, now, OUT + E + 20, waves.span(z));
      if (!sunk) scenery.step(x, z, now), towns.step(z), rivers.step(z, now);
      traffic.step(x, z, now, sunk);
      fish.step(now, eye ? eye.x : x, eye ? eye.y : SEA, eye ? eye.z : z, sunk);
    },
    splash: (x, z, power) => splash.splash(x, z, power),
    waterTop: SEA,
    waterAt: (x, z) => SEA + waves.up(x - bend(z) - OUT - E - 20, z, ocean.uniforms.seaClock.value),
    setUnderwater: (on: boolean) => setWet(on),
    breaker: (x, z) => ({ wave: waves.wave(), near: 1 / (1 + (Math.max(0, OUT + SHORE_X + bend(z) - x - 6) / 34) ** 1.7) }),
    roar: (z = 0) => Math.min(1, waves.roar() + 0.8 * rivers.roar(z)),
    collides: (x, z, r) => towns.hit(x, z, r),
    roofAt: (x, z) => towns.roofAt(x, z),
    seatsNear: (x, z, r) => seatsWithin(seats, x, z, r),
    roadNear: (_x, z) => ((at) => ({ x: bend(at) + LANE_X, z: at, yaw: 0 }))(Math.max(-ROAD_END + 20, Math.min(0, z))),
    inWater: (x, z) => x - bend(z) > E && groundAt(x, z) <= SEA,
    outOfBounds: (x, z) => inRiver(z, x - bend(z)) > 5 || bend(z) - x > E + WALL + 12,
    heightAt: groundAt,
    surfaceAt: (x, z) => (Math.abs(x - bend(z)) <= HALF_WIDTH || onOverlook(x - bend(z), z) || towns.paved(x - bend(z), z) ? "road" : "dirt"),
    sampleMinimap: () => ({ roads: [], bridges: [], tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: (x, z, r) => {
      const out: Obstacle[] = [];
      solidNear(x, z, r, (o) => out.push(o));
      return scenery.near(x, z, r, out);
    },
    brushAt: (x, z) => {
      let k = 0;
      brushNear(x, z, 0, (b) => (k = Math.max(k, 1.25 - Math.hypot(b.x - x, b.z - z) / b.r)));
      return Math.min(1, k);
    },
    trafficNear: traffic.near,
    setTrafficDensity: traffic.setDensity,
    bringTraffic: traffic.bring,
    ram: (id, _x, _z, _dx, _dz, _speed, roll = 0) => traffic.ram(id, roll),
    beam: traffic.beam,
    crowd: traffic.crowd,
    share: traffic.share,
    follow: traffic.follow,
    setDaylight,
    districtAt: () => "Drag strip",
    dispose() {
      fish.dispose();
      rays.dispose();
      splash.dispose();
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
