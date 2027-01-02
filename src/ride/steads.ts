import type { createShops, Frame, RGB } from "./shops";
import { STEEL, WHITE, WOOD } from "./shops";

/** What stands beside the road between the towns: farms with their fields, and houses on their own. */
export type Stead = "rows" | "vines" | "cows" | "hay" | "house" | "cabin" | "shed";
export const isFarm = (k: Stead): boolean => k !== "house" && k !== "cabin" && k !== "shed";
/** Half the length of a farm along the road, and of a house with its yard. */
export const STEAD_HALF = { farm: 30, home: 11 };
/** The buildings of each: middle along the road, how far back, width, depth. `r` is from the line the fronts stand on. */
const FARM = { barn: [17, 1, 13, 12], house: [-18, 0.5, 10, 8], silo: [7, 7, 3.6, 3.6] } as const;
export const footprints = (k: Stead): readonly (readonly [a: number, r: number, wide: number, deep: number])[] =>
  isFarm(k) ? [FARM.barn, FARM.house, FARM.silo] : k === "shed" ? [[0, 0.5, 12, 9]] : [[0, 0.5, k === "cabin" ? 8 : 10, 8]];
/** Is a point, `a` along and `r` back, inside one of its buildings? */
export const inStead = (k: Stead, a: number, r: number, pad: number): boolean => footprints(k).some(([m, from, wide, deep]) => Math.abs(a - m) < wide / 2 + pad && r > from - pad && r < from + deep + pad);

type Shops = ReturnType<typeof createShops>;

/** A barn under a bent roof, side on to the road, with crossed doors. */
export function buildBarn({ plain, walls, block, bar }: Shops, f: Frame, paint: RGB, wide = 13, deep = 12) {
  const [w, k] = [wide / 2, wide / 13];
  const roof: RGB = [0.27, 0.27, 0.26];
  block(walls, f, -w, w, 0, deep, -1.2, 4.6, paint);
  for (const r of [0, deep]) {
    walls.quad(f(-w, r, 4.6), f(w, r, 4.6), f(3.6 * k, r, 7.6), f(-3.6 * k, r, 7.6), [0, 2, 5, 3], paint);
    walls.quad(f(-3.6 * k, r, 7.6), f(3.6 * k, r, 7.6), f(0, r, 9), f(0, r, 9), [0, 3, 3, 4], paint);
  }
  for (const s of [-1, 1]) {
    plain.quad(f(s * (w + 0.4), -0.5, 4.3), f(s * (w + 0.4), deep + 0.5, 4.3), f(s * 3.6 * k, deep + 0.5, 7.75), f(s * 3.6 * k, -0.5, 7.75), undefined, roof);
    plain.quad(f(s * 3.6 * k, -0.5, 7.75), f(s * 3.6 * k, deep + 0.5, 7.75), f(0, deep + 0.5, 9.15), f(0, -0.5, 9.15), undefined, roof);
    block(plain, f, s * 1.1 - 1.05, s * 1.1 + 1.05, -0.08, 0, 0, 3.3, [paint[0] * 0.78, paint[1] * 0.78, paint[2] * 0.78]);
    bar(f(s * 0.1, -0.12, 0.1), f(s * 2.1, -0.12, 3.2), 0.14, WHITE);
    bar(f(s * 2.1, -0.12, 0.1), f(s * 0.1, -0.12, 3.2), 0.14, WHITE);
  }
}

/**
 * One farm or house. `f` is its level floor, `on` the same place on the real ground, which may slope: fields and fences follow it.
 * `n` picks the paint, so no two in a row look alike.
 */
export function buildStead(shops: Shops, kind: Stead, n: number, f: Frame, on: Frame) {
  const { plain, block, bar, drum, build } = shops;
  const shift = (a: number, r: number, to = f): Frame => (x, y, up) => to(a + x, r + y, up);
  /** A small frame standing on the ground at one spot, level. */
  const stand = (a: number, r: number): Frame => {
    const drop = on(a, r, 0)[1] - f(a, r, 0)[1];
    return (x, y, up) => f(a + x, r + y, up + drop);
  };
  const fence = (a0: number, r0: number, a1: number, r1: number, c: RGB) => {
    const many = Math.max(1, Math.round(Math.hypot(a1 - a0, r1 - r0) / 3));
    for (let i = 0; i <= many; i++) {
      const at = (j: number, up: number): RGB => on(a0 + ((a1 - a0) * j) / many, r0 + ((r1 - r0) * j) / many, up);
      bar(at(i, -0.3), at(i, 1.15), 0.13, c);
      if (i < many) for (const up of [0.5, 0.95]) bar(at(i, up), at(i + 1, up), 0.08, c);
    }
  };
  if (!isFarm(kind)) {
    if (kind === "shed") {
      const [w, tin]: [number, RGB] = [6, n % 2 ? [0.33, 0.4, 0.42] : [0.42, 0.27, 0.19]];
      block(shops.walls, shift(0, 0.5), -w, w, 0, 9, -1.2, 4.2, tin);
      block(plain, shift(0, 0.5), -w - 0.3, w + 0.3, -0.4, 9.3, 4.2, 4.5, [0.28, 0.24, 0.22]);
      for (const a of [-3, 1.6]) block(plain, shift(0, 0.5), a - 1.7, a + 1.7, -0.06, 0, 0, 3, [0.5, 0.5, 0.47]);
      for (let i = 0; i < 4; i++) bar(on(-9 + i * 0.5, 2, 0.25 + (i % 2) * 0.4), on(-9 + i * 0.5, 7, 0.25 + (i % 2) * 0.4), 0.42, WOOD);
      return;
    }
    build(shift(0, 0.5), { wide: kind === "cabin" ? 8 : 10, deep: 8, tall: 3, look: kind === "cabin" ? 4 : [6, 2, 3, 5, 1][n % 5], sign: 0, kind: "home" });
    fence(-10.5, -1.6, -2, -1.6, n % 2 ? WHITE : WOOD);
    fence(2, -1.6, 10.5, -1.6, n % 2 ? WHITE : WOOD);
    /* Split wood against the wall. */
    for (let i = 0; i < 9; i++) ((g) => bar(g(-0.5, 0, 0.16 + Math.floor(i / 3) * 0.3), g(0.5, 0, 0.16 + Math.floor(i / 3) * 0.3), 0.28, [0.42, 0.3, 0.18]))(stand(kind === "cabin" ? 5 : 6, 2 + (i % 3) * 0.34));
    return;
  }
  const paint: RGB = ([[0.36, 0.09, 0.06], [0.6, 0.59, 0.54], [0.3, 0.22, 0.15], [0.2, 0.28, 0.22]] as RGB[])[n % 4];
  buildBarn(shops, shift(FARM.barn[0], FARM.barn[1]), paint);
  build(shift(FARM.house[0], FARM.house[1]), { wide: 10, deep: 8, tall: 3.1, look: [6, 1, 4, 2][n % 4], sign: 0, kind: "home" });
  const silo = f(FARM.silo[0], FARM.silo[1] + 1.8, 0);
  drum(silo, 1.8, -2, 9.5, [0.55, 0.56, 0.56], 1.8, 12);
  for (const y of [2, 4.5, 7]) drum(silo, 1.84, y, y + 0.14, STEEL, 1.84, 12);
  drum(silo, 1.95, 9.5, 11, [0.36, 0.38, 0.4], 0.1, 12);
  /* An old tractor by the road. */
  {
    const g = stand(-4, -0.6);
    const body: RGB = n % 2 ? [0.12, 0.32, 0.1] : [0.5, 0.1, 0.05];
    block(plain, g, -0.2, 1.7, -0.32, 0.32, 0.65, 1.25, body);
    block(plain, g, -1.1, -0.2, -0.45, 0.45, 0.6, 0.95, body);
    bar(g(-0.9, 0, 1), g(-1.1, 0, 1.55), 0.3, [0.06, 0.06, 0.06]);
    bar(g(1.1, 0, 1.2), g(1.1, 0, 2), 0.09, STEEL);
    for (const [a, size] of [[-0.9, 0.72], [1.35, 0.42]])
      for (const s of [-1, 1])
        for (let i = 0; i < 10; i++) {
          const p = (j: number, r: number): RGB => g(a + Math.cos(j * 0.6283) * size, r, size + Math.sin(j * 0.6283) * size);
          const [u, v] = [s * 0.45, s * 0.75];
          plain.quad(p(i, u), p(i + 1, u), p(i + 1, v), p(i, v), undefined, [0.05, 0.05, 0.05]);
          plain.quad(p(i, v), p(i + 1, v), g(a, v, size), g(a, v, size), undefined, i % 2 ? [0.09, 0.09, 0.09] : [0.11, 0.1, 0.08]);
        }
  }
  /* The field behind, fenced, following the hill. */
  const [a0, a1, r0, r1] = [-27, 27, 16, 41];
  for (const [p, q, u, v] of [[a0, r0, a1, r0], [a1, r0, a1, r1], [a1, r1, a0, r1], [a0, r1, a0, r0]]) fence(p, q, u, v, kind === "cows" ? WHITE : WOOD);
  if (kind === "rows" || kind === "vines") {
    const gap = kind === "rows" ? 1.7 : 3.4;
    const greens: RGB[] = [[0.16, 0.34, 0.08], [0.26, 0.42, 0.1], [0.3, 0.14, 0.2]];
    let i = 0;
    for (let a = a0 + 1.6; a < a1 - 1; a += gap, i++) {
      const c = kind === "vines" ? greens[0] : greens[Math.floor(i / 5) % 3];
      const [tall, half, low] = kind === "vines" ? [1.55, 0.28, 0.65] : [0.5, 0.42, -0.2];
      /* Each row is a rounded ridge running up the hill, a little ragged along the top. */
      for (let r = r0 + 1.2; r < r1 - 1.5; r += 2.4) {
        const top = (q: number) => tall + Math.sin(q * 2.3 + a) * 0.09;
        for (const s of [-1, 1]) plain.quad(on(a + s * half, r, low), on(a + s * half, r + 2.4, low), on(a + s * half * 0.35, r + 2.4, top(r + 2.4)), on(a + s * half * 0.35, r, top(r)), undefined, [c[0] * (s > 0 ? 1 : 0.85), c[1] * (s > 0 ? 1 : 0.85), c[2]]);
        plain.quad(on(a - half * 0.35, r, top(r)), on(a - half * 0.35, r + 2.4, top(r + 2.4)), on(a + half * 0.35, r + 2.4, top(r + 2.4)), on(a + half * 0.35, r, top(r)), undefined, [c[0] * 1.2, c[1] * 1.2, c[2]]);
        if (kind === "vines") bar(on(a, r, -0.2), on(a, r, 1.7), 0.09, WOOD);
      }
      if (kind === "vines") plain.quad(on(a - half, r0 + 1.2, low), on(a + half, r0 + 1.2, low), on(a + half * 0.35, r0 + 1.2, tall), on(a - half * 0.35, r0 + 1.2, tall), undefined, c);
    }
  } else if (kind === "hay") {
    for (let i = 0; i < 13; i++) {
      const g = stand(a0 + 5 + ((i * 17.3) % 44), r0 + 3 + ((i * 7.7) % 19));
      const p = (j: number, r: number): RGB => g(Math.cos(j * 0.6283) * 0.8, r, 0.75 + Math.sin(j * 0.6283) * 0.8);
      for (let j = 0; j < 10; j++) {
        plain.quad(p(j, -0.7), p(j + 1, -0.7), p(j + 1, 0.7), p(j, 0.7), undefined, [0.58, 0.45, 0.17]);
        for (const r of [-0.7, 0.7]) plain.quad(p(j, r), p(j + 1, r), g(0, r, 0.75), g(0, r, 0.75), undefined, [0.68, 0.55, 0.25]);
      }
    }
  } else {
    for (let i = 0; i < 9; i++) {
      const turn = i * 2.1;
      const g = stand(a0 + 4 + ((i * 19.1) % 46), r0 + 3 + ((i * 8.3) % 19));
      const cow: Frame = (a, r, up) => g(a * Math.cos(turn) - r * Math.sin(turn), a * Math.sin(turn) + r * Math.cos(turn), up);
      const coat: RGB = ([[0.06, 0.05, 0.05], [0.3, 0.15, 0.07], [0.72, 0.69, 0.63]] as RGB[])[i % 3];
      block(plain, cow, -0.95, 0.8, -0.33, 0.33, 0.68, 1.38, coat);
      block(plain, cow, -0.4, 0.25, -0.34, 0.34, 0.75, 1.39, i % 3 === 0 ? WHITE : coat);
      const low = i % 2 ? 0.25 : 1.15;
      bar(cow(0.7, 0, 1.15), cow(1.15, 0, low + 0.2), 0.34, coat);
      block(plain, cow, 1, 1.5, -0.15, 0.15, low, low + 0.32, coat);
      for (const a of [-0.8, 0.62]) for (const r of [-0.22, 0.22]) block(plain, cow, a - 0.08, a + 0.08, r - 0.08, r + 0.08, 0, 0.7, coat);
      bar(cow(-0.95, 0, 1.3), cow(-1.05, 0, 0.6), 0.05, coat);
    }
  }
}
