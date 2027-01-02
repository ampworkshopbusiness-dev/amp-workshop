import type { Stead } from "./steads";

/** Roof heights, above the floor of the building, for somebody who climbs up there. They follow the shapes `shops.ts` and `steads.ts` draw. */
export const shopRoof = (q: { kind?: string; wide: number; tall: number; look: number }, across: number): number => {
  const half = q.wide / 2;
  if (q.kind === "home" || q.kind === "church") return q.tall + 0.2 + q.wide * (q.kind === "church" ? 0.62 : 0.4) * Math.max(0, 1 - Math.abs(across) / half);
  return q.tall + (q.look === 6 || q.look === 7 ? 0.5 : 0.1);
};
/** One of the buildings in `footprints`: which one, and how far across it. */
export const steadRoof = (kind: Stead, n: number, wide: number, across: number): number => {
  const a = Math.abs(across);
  if (kind === "shed") return 4.5;
  if (kind === "house" || kind === "cabin") return shopRoof({ kind: "home", wide, tall: 3, look: 0 }, across);
  if (n === 0) return a < 3.6 ? 9.15 - (a / 3.6) * 1.4 : Math.max(4.4, 7.75 - ((a - 3.6) / 3.3) * 3.45);
  return n === 1 ? shopRoof({ kind: "home", wide, tall: 3.1, look: 0 }, across) : 9.6;
};
