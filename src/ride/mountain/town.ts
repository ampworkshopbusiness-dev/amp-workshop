import type * as THREE from "three";
import { copy } from "../../data/copy";
import type { Obstacle } from "../freeRoam";
import type { Sheet } from "../sheet";
import { buildStead, isFarm } from "../steads";
import { createShops, DARK, EARTH, frontOf, ORANGE, STEEL, WHITE, WOOD, WORK, YELLOW, type Frame, type Painted, type RGB } from "../shops";
import { HALF_WIDTH, OPEN, SHOULDER, STREETS, TOWN, WORKS, type Mountain } from "./layout";
import type { Kit } from "./views";

type Three = typeof import("three");

/**
 * The town at the start of Big Basin Way, after the corner of Central Avenue in Boulder Creek: wooden shops
 * with porches on one side, the gas station and the long low market on the other. Past the last shop the road is being widened.
 * A handful of meshes, all built before the ride starts.
 */
export function createTown(T: Three, map: Mountain, high: boolean, k: Omit<Kit, "sign" | "leaf" | "boulder" | "loaded" | "sheet"> & { sheet(): Sheet } & { paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: boolean): THREE.Texture }) {
  const words = copy.labs.ride.mountain.town;
  const group = new T.Group();
  group.name = "town";
  k.root.add(group);
  const solids: Obstacle[] = [];
  const pave = k.sheet();
  const coats: [string, string][] = [["#3a1116", "#f0e2c0"], ["#20302a", "#e8dcb8"], ["#efe7d2", "#253840"], ["#2a1a14", "#e9cf94"], ["#26351f", "#f0d890"], ["#e9dfc4", "#20402f"], ["#123a80", "#ffffff"], ["#0f4d77", "#ffe08a"]];
  const rows: Painted[] = [words.gas, words.work, words.slow, words.ends].map((text, i) => (i ? [text, WORK, "#101010"] : [text, "#103a8c", "#ffffff"]));
  words.shops.forEach((text, i) => rows.push([text, ...coats[i % coats.length]]));
  const ROWS = rows.length;
  const shops = createShops(T, { high, sheet: k.sheet, own: k.own, plain: k.plain, paint: k.paint, rows });
  const { plain, boards, block, bar, drum } = shops;

  const at = (s: number, d: number, up = 0): RGB => {
    const p = map.pointAt(s, d);
    return [p.x, map.heightAt(p.x, p.z) + up, p.z];
  };
  const frame = (s: number, side: number, d = 0): Frame => {
    const p = map.pointAt(s, side * d);
    const y0 = map.heightAt(p.x, p.z);
    const [sn, cs] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    return (a, r, y) => [p.x + sn * a + cs * side * r, y0 + y, p.z - cs * a + sn * side * r];
  };
  for (const q of map.buildings) shops.build(frontOf(q.x, q.y, q.z, q.ix, q.iz), { ...q, sign: q.sign + 4 });

  /* The streets round the block: tar, a worn line down the middle and a sidewalk each side. */
  const slab = (to: Sheet, a0: number, a1: number, r0: number, r1: number, lift: number, c?: RGB) => {
    const [na, nr] = [Math.ceil((a1 - a0) / 5), Math.ceil((r1 - r0) / 5)];
    for (let i = 0; i < na; i++)
      for (let j = 0; j < nr; j++) {
        const [p, q, u, v] = [a0 + ((a1 - a0) * i) / na, a0 + ((a1 - a0) * (i + 1)) / na, r0 + ((r1 - r0) * j) / nr, r0 + ((r1 - r0) * (j + 1)) / nr];
        const on = (a: number, r: number): RGB => ((g) => [g.x, map.heightAt(g.x, g.z) + lift, g.z])(map.corner.at(a, r));
        to.quad(on(p, u), on(p, v), on(q, v), on(q, u), [p / 6, u / 6, q / 6, v / 6], c);
      }
  };
  const walk: RGB = [0.42, 0.41, 0.39];
  const line: RGB = [0.7, 0.46, 0.08];
  STREETS.forEach((t, i) => {
    const wide = t.a1 - t.a0 < t.r1 - t.r0;
    slab(pave, t.a0, t.a1, t.r0, t.r1, 0.05 + i * 0.008);
    for (const [a0, a1, r0, r1] of t.walks) slab(plain, a0, a1, r0, r1, 0.13, walk);
    const [m, n] = [(t.a0 + t.a1) / 2, (t.r0 + t.r1) / 2];
    if (wide) for (let r = t.r0 + 9; r < t.r1 - 9; r += 6) slab(plain, m - 0.06, m + 0.06, r, r + 3, 0.085, line);
    else for (let a = t.a0 + 9; a < t.a1 - 9; a += 6) slab(plain, a, a + 3, n - 0.06, n + 0.06, 0.085, line);
  });
  /* Lamps along them, and a striped barrier where the map stops. */
  for (const [a, r] of [[-1.9, 31], [-14, 29], [-14, 47], [-1.9, 58], [20, 63.2], [37, 72.8], [52, 63.2], [61, 44.5], [70.4, 30], [70.4, 62]]) {
    const g = map.corner.at(a, r);
    const y = map.heightAt(g.x, g.z);
    shops.lamp(frontOf(g.x, y, g.z, Math.cos(map.corner.yaw), Math.sin(map.corner.yaw)));
    solids.push({ x: g.x, z: g.z, r: 0.16, kind: "prop", h: y + 4.5 });
  }
  for (const r of [-35, 77.5])
    for (let i = 0; i < 14; i++) {
      const g = map.corner.at(-11.7 + i * 0.57, r);
      const y = map.heightAt(g.x, g.z);
      k.box(plain, [g.x, y + 0.6, g.z], map.corner.yaw, [0.07, 0.34, 0.57], i % 2 ? WHITE : [0.75, 0.12, 0.06]);
      if (i % 4 === 1) k.box(plain, [g.x, y, g.z], map.corner.yaw, [0.5, 0.94, 0.08], STEEL), solids.push({ x: g.x, z: g.z, r: 1.15, kind: "prop", h: y + 0.95 });
    }

  /* Pavement out to the curb, then the sidewalk. */
  const CURB = 9.3;
  for (const side of [1, -1])
    for (let s = 0; s < TOWN.to + 12; s += 3) {
      const e = s + 3;
      const open = OPEN.some(([a, b, on]) => on === side && s + 1.5 > a && s + 1.5 < b);
      const strip = (d0: number, d1: number, up: number, to: Sheet, c?: RGB) => (side < 0 ? to.quad(at(s, -d0, up), at(e, -d0, up), at(e, -d1, up), at(s, -d1, up), [s / 6, d0 / 6, e / 6, d1 / 6], c) : to.quad(at(e, d0, up), at(s, d0, up), at(s, d1, up), at(e, d1, up), [e / 6, d0 / 6, s / 6, d1 / 6], c));
      const far = open ? (side > 0 ? 13 : s < 62 ? 25 : 16.4) : Math.min(CURB, HALF_WIDTH + SHOULDER + map.extraAt(e, side));
      strip(HALF_WIDTH - 0.1, far, 0.03, pave);
      if (open || s >= TOWN.to) continue;
      const grey = 0.4 + ((s * 7) % 5) * 0.012;
      strip(CURB, TOWN.front + 0.05, 0.09, plain, [grey, grey * 0.98, grey * 0.93]);
      plain.quad(at(s, side * CURB, 0), at(e, side * CURB, 0), at(e, side * CURB, 0.09), at(s, side * CURB, 0.09), undefined, [0.5, 0.49, 0.46]);
      if (high) strip(CURB + 0.02, CURB + 0.06, 0.1, plain, [0.28, 0.27, 0.25]);
    }
  /* Crosswalks, a stop line and the edges of the parking lane. */
  const white: RGB = [0.72, 0.73, 0.73];
  for (const s of [9, 72.5]) for (let d = -3.8; d <= 3.9; d += 1.09) k.box(plain, at(s, d, 0.02), map.yawAt(s), [0.5, 0.012, 2.6], white);
  k.box(plain, at(12.2, -2.2, 0.02), map.yawAt(12.2), [4, 0.012, 0.45], white);
  for (let s = 30; s < TOWN.to; s += 7) k.box(plain, at(s, 8, 0.03), map.yawAt(s), [2.2, 0.012, 0.1], white);

  /* Street lamps with two round shades, and a bin now and then. */
  for (const side of [1, -1])
    for (let s = side > 0 ? 29 : 18; s < TOWN.to; s += 27) {
      if (OPEN.some(([a, b, on]) => on === side && s > a && s < b)) continue;
      const p = at(s, side * 9.75);
      shops.lamp(frame(s, side, 9.75));
      solids.push({ x: p[0], z: p[2], r: 0.16, kind: "prop", h: p[1] + 4.5 });
      const b = at(s + 5, side * 10.2);
      drum(b, 0.3, 0.08, 1, [0.05, 0.16, 0.34]);
      solids.push({ x: b[0], z: b[2], r: 0.3, kind: "prop", h: b[1] + 1 });
    }

  /* The gas station: two roofs on posts over the pumps, like the corner of Central Avenue. */
  {
    const f = frame(41, -1);
    for (const [a, r, w, d] of [[-7.6, 14.2, 6.4, 3.6], [7.6, 14.2, 6.4, 3.6]]) {
      block(plain, f, a - w, a + w, r - d, r + d, 4.5, 5.05, [0.62, 0.64, 0.66]);
      block(plain, f, a - w - 0.03, a + w + 0.03, r - d - 0.03, r + d + 0.03, 4.72, 4.86, [0.06, 0.16, 0.45]);
      for (const x of [-3.6, 3.6]) {
        block(plain, f, a + x - 0.14, a + x + 0.14, r - 0.14, r + 0.14, 0, 4.5, STEEL);
        block(plain, f, a + x - 1.5, a + x + 1.5, r - 0.55, r + 0.55, 0, 0.16, [0.5, 0.5, 0.48]);
        for (const o of [-0.85, 0.85]) {
          block(plain, f, a + x + o - 0.36, a + x + o + 0.36, r - 0.26, r + 0.26, 0.16, 1.75, [0.07, 0.12, 0.34]);
          block(plain, f, a + x + o - 0.3, a + x + o + 0.3, r - 0.28, r + 0.28, 1.08, 1.5, [0.6, 0.63, 0.66]);
          block(plain, f, a + x + o - 0.4, a + x + o + 0.4, r - 0.3, r + 0.3, 1.75, 1.95, [0.66, 0.66, 0.66]);
        }
        for (const o of [-1, 0, 1]) ((p) => solids.push({ x: p[0], z: p[2], r: 0.55, kind: "prop", h: p[1] + 1.9 }))(f(a + x + o, r, 0));
      }
    }
    /* Its tall sign by the road. */
    const g = frame(60.5, -1, 10.6);
    for (const r of [-1.45, 1.45]) block(plain, g, -0.1, 0.1, r - 0.1, r + 0.1, 0, 4.7, STEEL);
    block(plain, g, -0.12, 0.12, -1.6, 1.6, 4.6, 5.9, [0.06, 0.16, 0.45]);
    for (const [a, way] of [[-0.14, 1], [0.14, -1]]) {
      const h = 1.5 * way;
      boards.quad(g(a, h, 5), g(a, -h, 5), g(a, -h, 5.5), g(a, h, 5.5), [0, 1 - 1 / ROWS, 1, 1]);
    }
    solids.push({ x: g(0, 0, 0)[0], z: g(0, 0, 0)[2], r: 0.9, kind: "prop", h: g(0, 0, 0)[1] + 6 });
  }

  /* ---- the road works */
  const coneAt = (s: number, d: number) => {
    const p = at(s, d);
    k.box(plain, p, map.yawAt(s), [0.4, 0.04, 0.4], DARK);
    drum(p, 0.16, 0.04, 0.34, ORANGE, 0.1);
    drum(p, 0.1, 0.34, 0.5, white, 0.065);
    drum(p, 0.065, 0.5, 0.72, ORANGE, 0.03);
  };
  const barrel = (s: number, d: number) => {
    const p = at(s, d);
    drum(p, 0.34, 0, 0.1, DARK);
    for (let i = 0; i < 4; i++) drum(p, 0.29 - i * 0.012, 0.1 + i * 0.23, 0.33 + i * 0.23, i % 2 ? white : ORANGE);
    solids.push({ x: p[0], z: p[2], r: 0.3, kind: "prop", h: p[1] + 1 });
  };
  const edge = -(HALF_WIDTH + 1);
  for (let s = WORKS.from - 34, i = 0; s < WORKS.to + 30; s += 5.5, i++) i % 2 ? coneAt(s, edge) : barrel(s, edge - 0.25);
  const sign = (s: number, side: number, row: number, tall: number) => {
    const p = at(s, side * (HALF_WIDTH + 2.1));
    const yaw = map.yawAt(s) + (side < 0 ? Math.PI : 0);
    const [cx, cz] = [Math.cos(yaw), Math.sin(yaw)];
    const o = (r: number, y: number, out = 0): RGB => [p[0] + cx * r - cz * out, p[1] + y, p[2] + cz * r + cx * out];
    const [w, v0] = [0.85, 1 - (row + 1) / ROWS];
    /* An orange diamond with its words across the middle. */
    plain.quad(o(0, 1.1, 0.02), o(w, 1.1 + w, 0.02), o(0, 1.1 + w * 2, 0.02), o(-w, 1.1 + w, 0.02), undefined, ORANGE);
    boards.quad(o(-0.68, 1.1 + w - tall / 2, 0.05), o(0.68, 1.1 + w - tall / 2, 0.05), o(0.68, 1.1 + w + tall / 2, 0.05), o(-0.68, 1.1 + w + tall / 2, 0.05), [0, v0, 1, v0 + 1 / ROWS]);
    for (const x of [-0.5, 0.5]) bar(o(x * 1.1, 0, -0.05), o(0, 1.4, -0.05), 0.06, STEEL);
    solids.push({ x: p[0], z: p[2], r: 0.4, kind: "prop", h: p[1] + 2.6 });
  };
  sign(WORKS.from - 42, 1, 1, 0.24);
  sign(WORKS.to + 62, -1, 1, 0.24);
  sign(WORKS.from - 14, 1, 2, 0.3);
  sign(WORKS.to + 34, -1, 2, 0.3);
  sign(WORKS.to + 40, 1, 3, 0.24);
  sign(WORKS.from - 50, -1, 3, 0.24);

  /* An excavator beside its trench, with its arm down in the dirt. */
  {
    const f = frame(246, -1, 13);
    for (const r of [-1.25, 1.25]) {
      block(plain, f, -2.1, 2.1, r - 0.32, r + 0.32, 0.1, 0.85, DARK);
      block(plain, f, -2.35, 2.35, r - 0.3, r + 0.3, 0.3, 0.62, [0.09, 0.09, 0.09]);
    }
    block(plain, f, -2.3, 1.5, -1.35, 1.35, 1, 1.9, YELLOW);
    block(plain, f, -2.5, -1.2, -1.35, 1.35, 1.1, 2.3, [0.16, 0.16, 0.16]);
    block(plain, f, 0.1, 1.5, -1.3, -0.25, 1.9, 3.1, [0.1, 0.16, 0.19]);
    block(plain, f, 0, 1.6, -1.38, -0.17, 3.1, 3.2, YELLOW);
    bar(f(1.2, 0.35, 1.7), f(4, 0.35, 4.5), 0.42, YELLOW);
    bar(f(4, 0.35, 4.5), f(6.3, 0.35, 3.3), 0.36, YELLOW);
    bar(f(6.3, 0.35, 3.3), f(6.6, 0.35, 0.9), 0.3, YELLOW);
    bar(f(2, 0.35, 1.9), f(3.6, 0.35, 3.6), 0.14, white);
    block(plain, f, 6.1, 7.1, -0.2, 0.9, 0.05, 0.95, STEEL);
    for (const [a, r, q] of [[-1.3, 0, 1.6], [0.9, 0, 1.6], [6.6, 0.3, 0.8]]) ((p) => solids.push({ x: p[0], z: p[2], r: q, kind: "prop", h: p[1] + 2.6 }))(f(a, r, 0));
    /* The trench: a dark strip between two banks of earth. */
    plain.quad(f(4.5, 2.2, 0.03), f(19, 2.2, 0.03), f(19, 3.6, 0.03), f(4.5, 3.6, 0.03), undefined, [0.06, 0.04, 0.03]);
    for (let a = 8; a < 19; a += 2.1) {
      const p = f(a, 5.2, -0.1);
      drum(p, 1.5 + Math.sin(a) * 0.25, 0, 0.9 + Math.sin(a * 2.3) * 0.25, EARTH, 0.25, 9);
      solids.push({ x: p[0], z: p[2], r: 1.1, kind: "prop", h: p[1] + 0.8 });
    }
  }
  /* Concrete pipes, a stack of planks and a wooden house going up behind. */
  {
    const f = frame(266, -1, 9.6);
    for (const [r, y] of [[0, 0.45], [0.95, 0.45], [1.9, 0.45], [0.48, 1.27], [1.43, 1.27]]) {
      for (let i = 0; i < 10; i++) {
        const q = (n: number, w: number, a: number) => f(a, r + Math.cos((n / 10) * 6.2832) * w, y + Math.sin((n / 10) * 6.2832) * w);
        plain.quad(q(i, 0.45, -1.6), q(i + 1, 0.45, -1.6), q(i + 1, 0.45, 1.6), q(i, 0.45, 1.6), undefined, [0.45, 0.44, 0.41]);
        for (const a of [-1.6, 1.6]) plain.quad(q(i, 0.45, a), q(i + 1, 0.45, a), q(i + 1, 0.33, a), q(i, 0.33, a), undefined, [0.55, 0.54, 0.5]);
      }
    }
    for (const a of [-1, 0, 1]) ((p) => solids.push({ x: p[0], z: p[2], r: 1.1, kind: "prop", h: p[1] + 1.7 }))(f(a, 1, 0));
    const g = frame(280, -1, 10.4);
    const [w, d, h] = [5.5, 7.4, 2.7];
    block(plain, g, -w, w, 0, d, -0.6, 0.18, [0.47, 0.46, 0.43]);
    for (const y of [0, h]) {
      for (let a = -w; a <= w + 0.01; a += high ? 0.611 : 1.222) for (const r of [0, d]) if (!(y === 0 && r === 0 && Math.abs(a) < 0.8)) bar(g(a, r, 0.18 + y), g(a, r, 0.18 + y + h), 0.1, WOOD);
      for (let r = 0; r <= d; r += d / 10) for (const a of [-w, w]) bar(g(a, r, 0.18 + y), g(a, r, 0.18 + y + h), 0.1, WOOD);
      for (const r of [0, d]) for (const t of [0.06, h]) if (t > 1 || r) bar(g(-w, r, 0.18 + y + t), g(w, r, 0.18 + y + t), 0.13, WOOD);
      for (const a of [-w, w]) for (const t of [0.06, h]) bar(g(a, 0, 0.18 + y + t), g(a, d, 0.18 + y + t), 0.13, WOOD);
    }
    block(plain, g, -w, w, 0.1, d, h + 0.18, h + 0.26, [0.5, 0.36, 0.2]);
    /* Sheets on the back wall and half the roof's rafters. */
    block(plain, g, -w, w * 0.2, d, d + 0.05, 0.2, h * 2, [0.6, 0.45, 0.26]);
    for (let a = -w; a <= w; a += 1.1) for (const r of [-0.4, d + 0.4]) bar(g(a, r, h * 2 + 0.1), g(a, d / 2, h * 2 + 2.2), 0.11, WOOD);
    bar(g(-w, d / 2, h * 2 + 2.25), g(w, d / 2, h * 2 + 2.25), 0.14, WOOD);
    for (let a = -w; a <= w; a += 1.4) for (const r of [0, d]) ((p) => solids.push({ x: p[0], z: p[2], r: 0.75, kind: "prop", h: p[1] + 5 }))(g(a, r, 0));
    for (let r = 1.4; r < d; r += 1.5) for (const a of [-w, w]) ((p) => solids.push({ x: p[0], z: p[2], r: 0.75, kind: "prop", h: p[1] + 5 }))(g(a, r, 0));
    /* The blue box every site has. */
    const t = frame(291, -1, 11.5);
    block(plain, t, -0.6, 0.6, -0.6, 0.6, 0, 2.2, [0.05, 0.22, 0.45]);
    block(plain, t, -0.68, 0.68, -0.68, 0.68, 2.2, 2.35, white);
    ((p) => solids.push({ x: p[0], z: p[2], r: 0.75, kind: "prop", h: p[1] + 2.3 }))(t(0, 0, 0));
  }

  const stopWord = k.paint(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.fillStyle = "#d4d6d6";
    g.font = "700 104px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.scale(1, 2);
    g.fillText(words.stop, 128, 66, 236);
  }, false);

  const stopMat = k.own(new T.MeshLambertMaterial({ map: stopWord, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  shops.add(group, pave, k.pave);
  shops.finish(group);
  {
    /* Read by whoever is coming into town, in their own lane. */
    const s = k.sheet();
    s.quad(at(18.5, -0.7, 0.03), at(18.5, -3.9, 0.03), at(14.2, -3.9, 0.03), at(14.2, -0.7, 0.03), [1, 1, 0, 0]);
    shops.add(group, s, stopMat);
  }
  const middle = map.pointAt(130);
  /* The farms and houses further up, each in meshes of its own so the ones out of sight cost nothing. */
  map.steads.forEach((q, i) => {
    const f: Frame = (a, r, up) => ((p): RGB => [p.x, q.level + up, p.z])(q.at(a, r));
    buildStead(shops, q.kind, i, f, (a, r, up) => ((p): RGB => [p.x, map.heightAt(p.x, p.z) + up, p.z])(q.at(a, r)));
    if (isFarm(q.kind)) {
      const g = (a: number, r: number): RGB => ((p): RGB => [p.x, map.heightAt(p.x, p.z) + 0.07, p.z])(q.at(a, r));
      for (let a = -27; a < 27; a += 3) for (let r = 16; r < 41; r += 2.5) plain.quad(g(a, r), g(a, r + 2.5), g(a + 3, r + 2.5), g(a + 3, r), undefined, q.kind === "cows" ? [0.2, 0.29, 0.09] : q.kind === "hay" ? [0.5, 0.4, 0.17] : [0.24, 0.15, 0.08]);
    }
    const own = new T.Group();
    own.name = "stead";
    shops.finish(own);
    k.root.add(own);
  });
  return {
    solids,
    setNight: shops.setNight,
    step(x: number, z: number) {
      group.visible = Math.hypot(middle.x - x, middle.z - z) < 640;
    },
  };
}
