import type * as THREE from "three";
import { copy } from "../../data/copy";
import { CAR_SPEC, createCarKit, type CarVariant } from "../city/cars";
import type { Seat } from "../benches";
import type { Obstacle } from "../city/layout";
import { shopRoof, steadRoof } from "../roofs";
import { Sheet } from "../sheet";
import { createShops, frontOf, STEEL, WHITE, WOOD, type Front, type Painted, type RGB } from "../shops";
import { landHeight } from "./land";
import { buildBarn, buildStead, footprints, type Stead } from "../steads";
import { bend, HALF_WIDTH, heading, rise, ROAD_END, SAND } from "./layout";

type Three = typeof import("three");
type Plot = [at: number, wide: number, deep: number, tall: number, look: number, sign: number, kind?: Front["kind"], back?: number];

const EDGE = HALF_WIDTH + SAND;
/** How far inland the shop fronts stand, and the curb in front of them. */
const FRONT = EDGE + 2.7;
const CURB = HALF_WIDTH + 3.6;
/** Metres down the road from the middle of town. `back` puts a house up on the hill. */
const START: Plot[] = [
  [-72, 11, 8, 3.1, 6, 0, "home"], [-54, 15, 9, 5.4, 4, 4], [-34, 20, 10, 7.5, 1, 0], [-14, 15, 9, 5.4, 2, 1], [5, 17, 9, 5.8, 5, 2], [25, 18, 10, 7.5, 3, 3], [45, 15, 9, 5.2, 1, 5], [64, 13, 8, 5.2, 2, 6], [80, 11, 8, 3.1, 4, 0, "home"],
  [-62, 11, 8, 3.1, 3, 0, "home", 26], [-5, 9, 14, 4.8, 6, 0, "church", 24], [38, 11, 8, 3.1, 5, 0, "home", 27], [70, 10, 8, 3.1, 1, 0, "home", 30],
];
/** The far end is a working village instead: the rest of it is built by hand in `village`. Four company cottages all alike, and a diner. */
const END: Plot[] = [
  [-82, 8, 7, 3, 6, 0, "home"], [-70, 8, 7, 3, 6, 0, "home"], [-58, 8, 7, 3, 6, 0, "home"], [-46, 8, 7, 3, 6, 0, "home"], [-24, 14, 8, 4.2, 3, 11],
];
/** The middle of each town, along the road. */
const TOWNS = [{ z: 5, plots: START }, { z: -(ROAD_END - 120), plots: END }];
/** Farms and houses between the towns, each where `CLEAR` in `land.ts` keeps the trees off. */
const STEADS: [z: number, kind: Stead][] = [
  [-170, "cabin"], [-330, "rows"], [-520, "house"], [-690, "shed"], [-1010, "cows"], [-1370, "house"], [-1530, "vines"], [-1720, "cabin"], [-1890, "house"], [-2210, "hay"],
  [-2570, "shed"], [-2730, "cows"], [-2920, "house"], [-3090, "cabin"], [-3410, "rows"], [-3770, "house"], [-3930, "hay"], [-4120, "house"], [-4290, "shed"], [-4610, "vines"], [-4970, "house"], [-5130, "rows"], [-5320, "cabin"],
];
/** Half as long as each one is. */
const HALF = 92;
const CARS: CarVariant[] = ["pickup", "suv", "sedan", "van", "sports"];
const PAINT = [0xd8a713, 0xe9ebee, 0x24466f, 0x8c1f22, 0x4b5a48, 0xc9ced6, 0x20262e];

/** Two places after Davenport: at the start a main street of wooden shops with a white church on the hill, and at the far end a working village under the old cement works. */
export function createCoastTowns(T: Three, root: THREE.Object3D, o: { high: boolean; own: <X extends { dispose(): void }>(x: X) => X; paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture }) {
  const solids: Obstacle[] = [];
  const seats: Seat[] = [];
  const coats: [string, string][] = [["#efe7d2", "#7a1d1a"], ["#20302a", "#e8dcb8"], ["#8a3a1c", "#fbe9c8"], ["#123a55", "#f2f2ea"], ["#d9a62a", "#2a1a14"], ["#2c6f73", "#f4efe0"], ["#b8322a", "#ffffff"], ["#26292d", "#f0c440"]];
  const rows: Painted[] = [...copy.labs.ride.coastTown.shops, ...copy.labs.ride.coastTown.village].map((t, i) => [t, ...coats[i % coats.length]]);
  const plainMat = o.own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  const shops = createShops(T, { high: o.high, sheet: () => new Sheet(), own: o.own, plain: plainMat, paint: o.paint, rows });
  const { plain, drum, block, bar, pane, board } = shops;
  const soft = o.paint(64, 64, (g) => {
    const s = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    s.addColorStop(0, "rgba(0,0,0,.6)");
    s.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = s;
    g.fillRect(0, 0, 64, 64);
  });
  const kit = createCarKit(T, o.own, { soft, reflection: soft });
  const walls: { x: number; y: number; z: number; ix: number; iz: number; wide: number; deep: number; roof?: (across: number) => number }[] = [];
  const spot = (x: number, z: number, up = 0): RGB => [x + bend(z), rise(z) + up, z];
  /** Facing the sea, `x` inland from the centre line. */
  const inland = (x: number, z: number, up = 0) => {
    const [cs, sn] = [Math.cos(heading(z)), Math.sin(heading(z))];
    return { f: frontOf(-x + bend(z), rise(z) + up, z, -cs, -sn), ix: -cs, iz: -sn };
  };
  const wall = (f: (a: number, r: number, y: number) => RGB, ix: number, iz: number, wide: number, deep: number, roof?: (across: number) => number) => {
    const p = f(0, 0, 0);
    walls.push({ x: p[0], y: p[1], z: p[2], ix, iz, wide, deep, roof });
  };
  const post = (p: RGB, r: number, h: number) => solids.push({ x: p[0], z: p[2], r, h: p[1] + h, kind: "prop" });
  /** A motel, a boat yard, a farm stand, a barn and a water tower, strung along a gravel shoulder. */
  const village = (middle: number) => {
    const gravel: RGB = [0.45, 0.4, 0.32];
    for (let d = -HALF; d < HALF; d += 4) {
      const [a, b] = [middle - d, middle - d - 4];
      const wide = FRONT + 0.2 - (d & 4 ? 0.25 : 0);
      plain.quad(spot(-HALF_WIDTH, a, 0.03), spot(-HALF_WIDTH, b, 0.03), spot(-wide, b, 0.05), spot(-wide, a, 0.05), undefined, d & 4 ? gravel : [0.43, 0.38, 0.3]);
    }
    /* Picket fence along the cottages. */
    for (let d = -87; d < -41; d += 0.5) {
      if ((d + 88) % 12 > 5 && (d + 88) % 12 < 7) continue;
      const { f } = inland(FRONT - 2.3, middle - d);
      block(plain, f, -0.06, 0.06, -0.02, 0.02, 0, 0.85, WHITE);
      if (d % 2 === 0) post(f(0, 0, 0), 0.25, 0.85);
      for (const y of [0.25, 0.62]) bar(f(-0.25, 0.04, y), f(0.25, 0.04, y), 0.06, WHITE);
    }
    /* The motel: one long floor, a door and a window to each room, a roof over the walk. */
    {
      const { f, ix, iz } = inland(FRONT, middle - 3);
      const [pink, teal]: RGB[] = [[0.62, 0.36, 0.3], [0.1, 0.36, 0.36]];
      block(shops.walls, f, -16, 16, 0, 7, -1.2, 3, pink);
      block(plain, f, -16.6, 16.6, -2, 7.4, 3, 3.3, WHITE);
      for (let i = 0; i < 7; i++) {
        const a = -13.8 + i * 4.6;
        block(plain, f, a - 1.5, a - 0.6, -0.06, 0, 0.05, 2.15, teal);
        pane(f, a, a + 1.5, 0, 0.9, 2.1, WHITE);
        bar(f(a + 2, -1.8, 0), f(a + 2, -1.8, 3), 0.12, WHITE);
      }
      wall(f, ix, iz, 32, 7);
      const g = inland(CURB - 0.2, middle - 22).f;
      for (const a of [-1.9, 1.9]) bar(g(a, 0, 0), g(a, 0, 6.2), 0.2, teal), post(g(a, 0, 0), 0.2, 6);
      block(plain, g, -3.3, 3.3, -0.1, 0.1, 4.6, 5.6, teal);
      board(g, 8, 0, -0.13, 4.7, 6.3);
      for (const d of [-9, 15]) {
        const l = inland(CURB + 0.6, middle - d).f;
        shops.lamp(l);
        post(l(0, 0, 0), 0.16, 4.5);
      }
    }
    /* The farm stand: open at the front, crates of green and orange under a striped roof. */
    {
      const { f, ix, iz } = inland(FRONT - 0.4, middle - 32);
      for (const a of [-4.5, 4.5]) for (const r of [0, 3.6]) bar(f(a, r, 0), f(a, r, r ? 3.3 : 2.7), 0.16, WOOD);
      for (let i = 0; i < 10; i++) plain.quad(f(-5 + i, -0.8, 2.6), f(-4 + i, -0.8, 2.6), f(-4 + i, 4, 3.4), f(-5 + i, 4, 3.4), undefined, i % 2 ? WHITE : [0.16, 0.36, 0.14]);
      block(plain, f, -4.5, 4.5, 3.5, 3.6, 0, 3.2, WOOD);
      for (let i = 0; i < 6; i++) {
        block(plain, f, -4.2 + i * 1.4, -3 + i * 1.4, 0.5, 1.6, 0, 0.75, [0.46, 0.33, 0.18]);
        block(plain, f, -4.1 + i * 1.4, -3.1 + i * 1.4, 0.6, 1.5, 0.75, 0.9, ([[0.2, 0.36, 0.1], [0.72, 0.3, 0.05], [0.6, 0.08, 0.06]] as RGB[])[i % 3]);
      }
      board(f, 10, 0, -0.84, 1.85, 5.6);
      wall(f, ix, iz, 9.4, 3.8);
    }
    /* The boat yard: a tin shed with an open bay, and hulls up on stands. */
    {
      const { f, ix, iz } = inland(FRONT, middle - 49);
      const tin: RGB = [0.34, 0.42, 0.45];
      block(shops.walls, f, -7, 7, 0, 9, -1.2, 5.6, tin);
      block(plain, f, -7.4, 7.4, -0.4, 9.4, 5.6, 5.9, [0.3, 0.17, 0.11]);
      block(plain, f, -4.6, 1.6, -0.05, 0, 0, 4.1, [0.05, 0.05, 0.06]);
      board(f, 9, 0, -0.12, 4.4, 8);
      wall(f, ix, iz, 14, 9);
      ([[59.5, [0.66, 0.66, 0.62], [0.1, 0.24, 0.42]], [43.6 + 22, [0.5, 0.1, 0.07], WHITE]] as [number, RGB, RGB][]).forEach(([d, hull, band]) => {
        const g = inland(FRONT - 0.2, middle - d).f;
        /* Bow to the road: ribs from stern to stem, keel up on blocks. */
        const rib = (r: number): [number, number, number] => [1.35 * Math.sqrt(Math.max(0, (r + 1.9) / 7.5)) + 0.03, 1 + Math.max(0, 1.2 - r) * 0.16, 2.5 + Math.max(0, 2 - r) * 0.14];
        for (let r = -1.9; r < 5.5; r += 0.75) {
          const [p, q] = [rib(r), rib(r + 0.75)];
          for (const s of [-1, 1]) {
            plain.quad(g(0, r, p[1]), g(0, r + 0.75, q[1]), g(s * q[0], r + 0.75, q[2] - 0.5), g(s * p[0], r, p[2] - 0.5), undefined, hull);
            plain.quad(g(s * p[0], r, p[2] - 0.5), g(s * q[0], r + 0.75, q[2] - 0.5), g(s * q[0], r + 0.75, q[2]), g(s * p[0], r, p[2]), undefined, band);
          }
          plain.quad(g(-p[0], r, p[2] - 0.15), g(p[0], r, p[2] - 0.15), g(q[0], r + 0.75, q[2] - 0.15), g(-q[0], r + 0.75, q[2] - 0.15), undefined, [0.45, 0.36, 0.24]);
        }
        block(plain, g, -0.8, 0.8, 1.8, 3.9, 2.3, 4.1, WHITE);
        block(plain, g, -0.95, 0.95, 1.6, 4.1, 4.1, 4.22, band);
        block(plain, g, -0.65, 0.65, 1.77, 1.8, 3.1, 3.8, [0.05, 0.08, 0.1]);
        bar(g(0, 4.4, 2.4), g(0, 4.4, 6.4), 0.09, WOOD);
        for (const r of [0.6, 4]) for (const s of [-1, 1]) bar(g(s * 1.5, r, 0), g(s * 0.9, r, 1.9), 0.12, STEEL);
        for (const r of [-0.6, 1.4, 3.4]) post(g(0, r, 0), 1.2, 3);
      });
    }
    /* A red barn set side on, and the water tower next to it. */
    {
      const { f, ix, iz } = inland(FRONT, middle - 78);
      buildBarn(shops, f, [0.36, 0.09, 0.06]);
      board(f, 12, 0, -0.12, 3.8, 8);
      wall(f, ix, iz, 13, 12);
      const t = inland(EDGE + 16, middle - 62, landHeight(16, middle - 62)).f;
      for (const a of [-1.8, 1.8]) for (const r of [-1.8, 1.8]) bar(t(a, r, -1), t(a * 0.75, r * 0.75, 9), 0.24, WOOD);
      for (const y of [3, 6]) for (const s of [-1, 1]) bar(t(-1.6, s * 1.6, y), t(1.6, s * 1.6, y), 0.14, WOOD), bar(t(s * 1.6, -1.6, y), t(s * 1.6, 1.6, y), 0.14, WOOD);
      drum(t(0, 0, 0), 2.5, 9, 13, [0.42, 0.3, 0.2], 2.4, 14);
      drum(t(0, 0, 0), 2.9, 13, 15, [0.24, 0.24, 0.24], 0.05, 14);
      post(t(0, 0, 0), 2, 15);
    }
    /* Crab pots and floats stacked across the road, and painted stones in place of a rail. */
    for (let d = -84; d < 84; d += 7) {
      const g = inland(-(EDGE - 0.7), middle - d).f;
      drum(g(0, 0, 0), 0.34, -0.1, 0.42, [0.72, 0.71, 0.67], 0.2, 6);
      post(g(0, 0, 0), 0.3, 0.4);
    }
    for (const d of [44, 47, 50]) {
      const g = inland(-(EDGE - 1.9), middle - d).f;
      for (let i = 0; i < 5; i++) block(plain, g, (i % 3) * 0.95 - 1.35, (i % 3) * 0.95 - 0.5, -0.4, 0.4, i > 2 ? 0.45 : 0, i > 2 ? 0.88 : 0.43, i % 2 ? [0.3, 0.3, 0.12] : [0.18, 0.22, 0.2]);
      drum(g(0.3, 0, 0), 0.2, 0.88, 1.2, [0.8, 0.28, 0.04], 0.1, 8);
      post(g(0, 0, 0), 1.1, 0.9);
    }
  };
  /** Curb, boardwalk, lamps, wires, a rail and benches along the bluff. */
  const mainStreet = (middle: number) => {
    /* Worn tar to park on, a curb and a sidewalk of old boards. */
    for (let d = -HALF; d < HALF; d += 4) {
      const [a, b] = [middle - d, middle - d - 4];
      const g = 0.2 + ((d * 7) & 3) * 0.006;
      const strip = (x0: number, x1: number, y0: number, y1: number, c: RGB) => plain.quad(spot(-x0, a, y0), spot(-x0, b, y0), spot(-x1, b, y1), spot(-x1, a, y1), undefined, c);
      strip(HALF_WIDTH - 0.05, CURB, 0.03, 0.03, [g, g, g * 1.03]);
      strip(CURB, CURB + 0.02, 0, 0.13, [0.5, 0.49, 0.46]);
      strip(CURB, FRONT + 0.1, 0.13, 0.13, [0.43, 0.41, 0.38]);
      /* A rail along the top of the bluff. */
      if (d % 8 === 0 && Math.abs(d) < HALF - 8) {
        block(plain, frontOf(EDGE - 0.7 + bend(a), rise(a), a, 1, 0), -0.07, 0.07, -0.07, 0.07, 0, 1, WOOD);
        solids.push({ x: EDGE - 0.7 + bend(a), z: a, r: 0.12, h: rise(a) + 1, kind: "prop" });
      }
      if (Math.abs(d) < HALF - 8 && d < HALF - 12) for (const y of [0.5, 0.9]) bar(spot(EDGE - 0.7, a, y), spot(EDGE - 0.7, b, y), 0.08, WOOD);
    }
    for (let d = -HALF + 14; d < HALF; d += 31) {
      const { f } = inland(CURB + 0.45, middle - d);
      shops.lamp(f);
      const p = f(0, 0, 0);
      solids.push({ x: p[0], z: p[2], r: 0.16, h: p[1] + 4.5, kind: "prop" });
    }
    /* Power poles with their wires, up the hill side. */
    const poles = Array.from({ length: 5 }, (_, i) => spot(-CURB - 0.5, middle + HALF - 6 - i * 43));
    poles.forEach((p, i) => {
      bar(p, [p[0], p[1] + 9, p[2]], 0.26, [0.24, 0.17, 0.11]);
      bar([p[0] - 1.1, p[1] + 8.4, p[2]], [p[0] + 1.1, p[1] + 8.4, p[2]], 0.13, [0.24, 0.17, 0.11]);
      solids.push({ x: p[0], z: p[2], r: 0.2, h: p[1] + 9, kind: "prop" });
      const q = poles[i + 1];
      if (q) for (const s of [-1, 1]) for (let k = 0; k < 5; k++) {
        const hang = (t: number): RGB => [p[0] + s + (q[0] - p[0]) * t, p[1] + 8.5 + (q[1] - p[1]) * t - 4 * t * (1 - t) * 0.9, p[2] + (q[2] - p[2]) * t];
        bar(hang(k / 5), hang((k + 1) / 5), 0.03, [0.03, 0.03, 0.03]);
      }
    });
    /* A bench or two on the bluff. */
    for (const d of [-20, 6]) {
      const { f } = inland(-(EDGE - 2), middle - d);
      for (const r of [-0.2, 0, 0.2]) block(plain, f, -0.95, 0.95, r - 0.08, r + 0.08, 0.42, 0.48, WOOD);
      for (const y of [0.62, 0.82]) block(plain, f, -0.95, 0.95, 0.3, 0.35, y, y + 0.14, WOOD);
      for (const a of [-0.75, 0.75]) block(plain, f, a - 0.05, a + 0.05, -0.22, 0.34, 0, 0.42, WHITE);
      const p = f(0, 0, 0);
      solids.push({ x: p[0], z: p[2], r: 0.7, h: p[1] + 0.9, kind: "prop" });
      const q = f(0, -1, 0);
      seats.push({ x: p[0], y: p[1], z: p[2], yaw: Math.atan2(q[0] - p[0], -(q[2] - p[2])) });
    }
  };
  const groups = TOWNS.map(({ z: middle, plots }, n) => {
    const group = new T.Group();
    group.name = "coast town";
    root.add(group);
    for (const [at, wide, deep, tall, look, sign, kind, back] of plots) {
      const z = middle - at;
      const x = back ? EDGE + back : FRONT;
      const { f, ix, iz } = inland(x, z, back ? landHeight(x - EDGE, z) : 0);
      shops.build(f, { wide, deep, tall, look, sign, kind });
      wall(f, ix, iz, wide, deep, (across) => shopRoof({ wide, tall, look, kind }, across));
    }
    if (n) village(middle);
    else mainStreet(middle);
    if (n) {
      /* The old cement works on the hill past the end: silos in a row, a tall stack, sheds and a conveyor. */
      const z = -(ROAD_END + 112);
      const base = (x: number, dz: number): RGB => [-x + bend(z), rise(z) + landHeight(x - EDGE, z + dz) - 3, z + dz];
      const grey: RGB = [0.5, 0.49, 0.46];
      for (let i = 0; i < 4; i++) {
        const p = base(58, 14 - i * 11.5);
        drum(p, 5.6, -8, 30, [grey[0] - i * 0.015, grey[1] - i * 0.015, grey[2] - i * 0.015], 5.6, 14);
        drum(p, 5.6, 30, 32.5, [0.36, 0.35, 0.33], 1.2, 14);
      }
      const stack = base(76, -42);
      drum(stack, 2.6, -8, 46, [0.56, 0.54, 0.5], 1.7, 12);
      for (const y of [38, 42]) drum(stack, 2, y, y + 2, [0.5, 0.12, 0.09], 1.95, 12);
      const shed = base(52, -40);
      block(plain, frontOf(shed[0], shed[1], shed[2], -1, 0), -13, 13, 0, 18, -8, 15, [0.42, 0.42, 0.4]);
      block(plain, frontOf(shed[0], shed[1], shed[2], -1, 0), -13.3, 13.3, -0.3, 18.3, 15, 15.6, [0.3, 0.2, 0.15]);
      bar([shed[0] - 4, shed[1] + 13, shed[2] + 8], [base(58, 2)[0], base(58, 2)[1] + 33, base(58, 2)[2]], 1.8, STEEL);
    }
    /* Cars at the curb, and a few across the road looking at the sea. */
    const spots: [number, number][] = n ? [-52, -28, -5, 8, 38, 88].map((d): [number, number] => [-(CURB - 1.15), d]) : [...[-62, -47, -38, -22, -8, 12, 19, 36, 52, 71].map((d): [number, number] => [-(CURB - 1.15), d]), [HALF_WIDTH + 1.5, -40], [HALF_WIDTH + 1.5, 28], [HALF_WIDTH + 1.5, 50]];
    const fleet = kit.fleet(group, spots.length, false, true);
    fleet.begin();
    spots.forEach(([x, d], i) => {
      const z = middle - d;
      const variant = CARS[(i + n * 2) % CARS.length];
      const side = x < 0 ? 1 : 0;
      const p = spot(x, z);
      const h = heading(z);
      const pitch = Math.atan2(rise(z - 2) - rise(z + 2), 4) * (side ? -1 : 1);
      fleet.add({ variant, x: p[0], y: p[1], z: p[2], yaw: Math.PI / 2 - h - side * Math.PI, pitch, paint: new T.Color(PAINT[(i * 3 + n) % PAINT.length]), spin: i }, null, true);
      const spec = CAR_SPEC[variant];
      for (const k of [-1, 0, 1]) solids.push({ x: p[0] + Math.sin(h) * k * spec.len * 0.33, z: p[2] - Math.cos(h) * k * spec.len * 0.33, r: spec.wid * 0.48, h: p[1] + 1.4, kind: "prop", what: "car" });
    });
    fleet.end();
    shops.finish(group);
    return group;
  });
  STEADS.forEach(([z, kind], i) => {
    const { f, ix, iz } = inland(FRONT, z);
    const ground = (x: number, at: number) => landHeight(Math.max(0, -x - EDGE), at);
    buildStead(shops, kind, i, f, (a, r, up) => {
      const p = f(a, r, 0);
      const x = p[0] - bend(p[2]);
      return [p[0], rise(p[2]) + ground(x, p[2]) + up, p[2]];
    });
    footprints(kind).forEach(([a, r, wide, deep], n) => wall((x, y, up) => f(a + x, r + y, up), ix, iz, wide, deep, (across) => steadRoof(kind, n, wide, across)));
    const group = new T.Group();
    group.name = "stead";
    shops.finish(group);
    root.add(group);
  });
  return {
    solids,
    seats,
    roofAt: (x: number, z: number): number | null => {
      for (const q of walls) {
        if (!q.roof || Math.abs(z - q.z) > 30) continue;
        const [dx, dz] = [x - q.x, z - q.z];
        const [deep, across] = [dx * q.ix + dz * q.iz, dx * q.iz - dz * q.ix];
        if (deep > -0.5 && deep < q.deep + 0.5 && Math.abs(across) < q.wide / 2 + 0.5) return q.y + q.roof(across);
      }
      return null;
    },
    /** Inside a building. */
    hit: (x: number, z: number, r: number): boolean =>
      x < bend(z) - HALF_WIDTH &&
      walls.some((q) => {
        if (Math.abs(z - q.z) > 30) return false;
        const [dx, dz] = [x - q.x, z - q.z];
        const deep = dx * q.ix + dz * q.iz;
        return deep > -r && deep < q.deep + r && Math.abs(dx * q.iz - dz * q.ix) < q.wide / 2 + r;
      }),
    /** The parking strip and the sidewalk, on the straight plan. */
    paved: (x: number, z: number): boolean => x < 0 && x > -FRONT && Math.abs(z - TOWNS[0].z) < HALF,
    kit,
    setNight(on: boolean) {
      shops.setNight(on);
      kit.setNight(on);
    },
    step(z: number) {
      groups.forEach((g, i) => (g.visible = Math.abs(z - TOWNS[i].z) < 900));
    },
  };
}
