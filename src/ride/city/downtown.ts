import type * as THREE from "three";
import { ROAD_TOP, TRAM, UNDERPASSES, UNDER_JUNCTIONS, WALK_TOP, plazaRuns, terrainHeight, underpassDrop, type Underpass } from "./layout";

type Three = typeof import("three");
type Mat = THREE.Material;

/** Sign colors for the night city. */
export const NEON = [0xff2f8e, 0x23e6ff, 0xffb11f, 0x9a5bff, 0x3dffa2, 0xff5a36];

/** Made-up shop words only, so no sign advertises a real company. */
const BLADES = ["RAMEN", "ARCADE", "HOTEL", "KARAOKE", "BOBA", "OPEN 24H", "NOODLES", "RECORDS"];
const BOARDS = ["NIGHT MARKET", "RIDE ELECTRIC", "LATE EATS", "CHARGE HERE", "ROOFTOP", "BATTERY BAR", "CITY LIGHTS", "MIDNIGHT TACOS"];

/** One sheet holds every neon sign: tall ones on the left half, wide ones on the right. */
export function createNeonSigns(T: Three): { texture: THREE.Texture; card(kind: "blade" | "board", pick: number): THREE.BufferGeometry } {
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d");
  const css = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
  const tube = (text: string, x: number, y: number, px: number, color: string, maxW: number) => {
    if (!g) return;
    let s = px;
    do g.font = `800 ${s}px "Arial Narrow", Arial, Helvetica, sans-serif`;
    while (g.measureText(text).width > maxW && (s -= 2) > 12);
    g.shadowColor = color;
    g.shadowBlur = 16;
    g.fillStyle = color;
    g.fillText(text, x, y);
    g.shadowBlur = 5;
    g.fillStyle = "#fff6fb";
    g.globalAlpha = 0.72;
    g.fillText(text, x, y);
    g.globalAlpha = 1;
    g.shadowBlur = 0;
  };
  if (g) {
    g.fillStyle = "#0b0814";
    g.fillRect(0, 0, size, size);
    g.textAlign = "center";
    g.textBaseline = "middle";
    BLADES.forEach((word, i) => {
      const x = (i % 4) * 128;
      const y = Math.floor(i / 4) * 512;
      const color = css(NEON[i % NEON.length]);
      g.strokeStyle = color;
      g.lineWidth = 6;
      g.strokeRect(x + 9, y + 9, 110, 494);
      const letters = [...word.replace(" ", "")];
      const step = 460 / letters.length;
      letters.forEach((c, k) => tube(c, x + 64, y + 26 + step * (k + 0.5), Math.min(84, step * 0.95), color, 84));
    });
    BOARDS.forEach((word, i) => {
      const y = i * 128;
      const color = css(NEON[(i + 1) % NEON.length]);
      g.strokeStyle = css(NEON[(i + 3) % NEON.length]);
      g.lineWidth = 6;
      g.strokeRect(521, y + 9, 494, 110);
      tube(word, 768, y + 66, 78, color, 450);
    });
  }
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.anisotropy = 8;
  const card = (kind: "blade" | "board", pick: number): THREE.BufferGeometry => {
    const i = Math.abs(pick) % 8;
    const [u0, v0, w, h] = kind === "blade" ? [(i % 4) / 8, i < 4 ? 0.5 : 0, 1 / 8, 0.5] : [0.5, 1 - (i + 1) / 8, 0.5, 1 / 8];
    const geo = new T.BoxGeometry(1, 1, 1);
    const uv = geo.attributes.uv;
    /* Words on the two big faces, plain dark casing on the edges. */
    for (let k = 0; k < uv.count; k++) {
      const face = k >= 16;
      uv.setXY(k, u0 + (face ? uv.getX(k) : 0.01) * w, v0 + (face ? uv.getY(k) : 0.004) * h);
    }
    return geo;
  };
  return { texture, card };
}

export interface DowntownKit {
  T: Three;
  root: THREE.Object3D;
  box(mat: Mat, w: number, h: number, d: number, x: number, y: number, z: number, rx?: number, ry?: number, rz?: number): void;
  /** A glowing bar in any color. */
  glow(color: number, w: number, h: number, d: number, x: number, y: number, z: number, rz?: number, ry?: number): void;
  /** Colored light on the ground, `r` metres wide. */
  pool(color: number, x: number, y: number, z: number, r: number): void;
  road(pts: { x: number; y: number; z: number }[], halfW: number, mat: Mat, yOff?: number, lateral?: number): void;
  sign(lines: { text: string; size?: number }[], opts: { bg: string; fg?: string; border?: string }): Mat;
  mats: { bike: Mat; road: Mat; paint: Mat; yellow: Mat; wall: Mat; slab: Mat; rim: Mat; walk: Mat; pole: Mat; hazard: Mat; dark: Mat; glass: Mat; window: Mat; accent: Mat };
}

/** Boxes placed by distance along a tunnel and distance across it. */
const along = (u: Underpass, s: number, side: number) => (u.axis === "x" ? { x: s, z: u.at + side } : { x: u.at + side, z: s });

/** What is left of `from`..`to` after cutting `half` metres either side of every gap. */
function spans(from: number, to: number, gaps: number[], half: number): [number, number][] {
  const out: [number, number][] = [];
  let at = from;
  for (const g of [...gaps].sort((a, b) => a - b)) {
    if (g - half > at + 0.05) out.push([at, Math.min(to, g - half)]);
    at = Math.max(at, g + half);
  }
  if (to > at + 0.05) out.push([at, to]);
  return out;
}

/**
 * The tunnel network. Every line has its own color, a road with a sidewalk each side, and its
 * name over the way in. Mouths are open cuts with a lit arch, so they read from a block away;
 * junctions are open halls with a sign over each way out.
 */
export function buildUnderpasses(k: DowntownKit): void {
  const { mats: m } = k;
  const plates = UNDERPASSES.map((u, ui) => {
    const css = `#${NEON[ui % NEON.length].toString(16).padStart(6, "0")}`;
    return k.sign([{ text: u.name.toUpperCase(), size: 74 }], { bg: "#0d0a18", fg: css, border: css });
  });
  UNDERPASSES.forEach((u, ui) => {
    const color = NEON[ui % NEON.length];
    const second = NEON[(ui + 1) % NEON.length];
    const bar = (mat: Mat, len: number, h: number, wide: number, s: number, y: number, side: number) => {
      const p = along(u, s, side);
      k.box(mat, u.axis === "x" ? len : wide, h, u.axis === "x" ? wide : len, p.x, y, p.z);
    };
    const lit = (c: number, len: number, h: number, wide: number, s: number, y: number, side: number) => {
      const p = along(u, s, side);
      k.glow(c, u.axis === "x" ? len : wide, h, u.axis === "x" ? wide : len, p.x, y, p.z);
    };
    const c0 = u.rampA ? u.a + u.ramp : u.a;
    const c1 = u.rampB ? u.b - u.ramp : u.b;
    const mid = along(u, (u.a + u.b) / 2, 0);
    const top = terrainHeight(mid.x, mid.z);
    const floor = top + ROAD_TOP - u.depth;
    const ceiling = top - 0.42;
    const kerb = u.halfW - u.roadHalf;
    /* Lines along z sit a hair higher, so two roads never fight over a crossing. */
    const lift = u.axis === "x" ? 0.004 : 0.008;
    const joins = UNDER_JUNCTIONS.filter((j) => j.h === u || j.v === u).map((j) => ({
      s: u.axis === "x" ? j.x : j.z,
      open: { [-1]: u.axis === "x" ? j.north : j.west, 1: u.axis === "x" ? j.south : j.east } as Record<number, boolean>,
    }));
    const all = joins.map((j) => j.s);

    /* Road surface all the way through; lines stop at a junction. */
    const path = (from: number, to: number) => {
      const n = Math.max(1, Math.ceil((to - from) / 4));
      return Array.from({ length: n + 1 }, (_, i) => {
        const s = from + ((to - from) * i) / n;
        return { ...along(u, s, 0), y: top + ROAD_TOP + underpassDrop(u, s) };
      });
    };
    k.road(path(u.rampA ? u.a : u.a + kerb, u.rampB ? u.b : u.b - kerb), u.roadHalf, m.road, lift);
    for (const [from, to] of spans(u.a, u.b, all, u.halfW)) {
      const pts = path(from, to);
      for (const lat of [-5.3, 5.3]) k.road(pts, 0.06, m.paint, 0.02, lat);
      for (const lat of [-6.3, 6.3]) k.road(pts, 0.92, m.bike, 0.014, lat);
      for (const lat of [-0.14, 0.14]) k.road(pts, 0.05, m.yellow, 0.02, lat);
    }
    /* Raised sidewalks, with a lit kerb. */
    for (const side of [-1, 1]) {
      const gaps = joins.filter((j) => j.open[side]).map((j) => j.s);
      for (const [from, to] of spans(u.a, u.b, gaps, u.roadHalf)) {
        k.road(path(from, to), kerb / 2, m.walk, WALK_TOP - ROAD_TOP + lift, side * (u.halfW - kerb / 2));
        for (const [a, b] of spans(Math.max(from, c0), Math.min(to, c1), [], 0)) {
          bar(m.rim, b - a, 0.16, 0.12, (a + b) / 2, floor + 0.07, side * (u.roadHalf + 0.04));
          lit(color, b - a, 0.03, 0.05, (a + b) / 2, floor + 0.1, side * (u.roadHalf - 0.03));
        }
      }
    }

    /* Open ramps: concrete walls that deepen with the road, a parapet, and a light line down each. */
    for (const [on, from, to] of [[u.rampA, u.a, c0], [u.rampB, c1, u.b]] as const) {
      if (!on) continue;
      for (let s = from; s < to - 0.01; s += 4) {
        const c = s + 2;
        const drop = -underpassDrop(u, c);
        const deep = Math.max(-underpassDrop(u, s), -underpassDrop(u, s + 4));
        for (const side of [-1, 1]) {
          bar(m.wall, 4.02, deep + 0.3, 0.4, c, top - deep / 2 - 0.11, side * (u.halfW + 0.2));
          bar(m.rim, 4.02, 0.3, 0.12, c, top - drop + 0.0, side * (u.roadHalf + 0.05));
          if (drop > 0.7) {
            bar(m.rim, 4.02, 0.95, 0.34, c, top + 0.47, side * (u.halfW + 0.2));
            lit(color, 4.02, 0.07, 0.38, c, top + 0.98, side * (u.halfW + 0.2));
            if (drop > 1.6) lit(second, 3.2, 0.1, 0.05, c, top - drop + 0.95, side * (u.halfW - 0.03));
          }
        }
      }
    }

    /* Covered part: walls broken only where a line opens, ceiling, lamps, rings of light. */
    for (const side of [-1, 1]) {
      const gaps = joins.filter((j) => j.open[side]).map((j) => j.s);
      for (const [from, to] of spans(c0, c1, gaps, u.halfW)) {
        const len = to - from;
        const cm = (from + to) / 2;
        bar(m.wall, len, u.depth, 0.4, cm, floor + u.depth / 2 - 0.3, side * (u.halfW + 0.2));
        lit(color, len, 0.09, 0.05, cm, floor + 1.3, side * (u.halfW - 0.03));
        lit(second, len, 0.05, 0.05, cm, floor + 1.65, side * (u.halfW - 0.03));
      }
    }
    bar(m.slab, c1 - c0, 0.34, u.halfW * 2 + 0.8, (c0 + c1) / 2, ceiling + 0.17 + lift, 0);
    for (const [from, to] of spans(c0, c1, all, u.halfW)) {
      for (let s = from + 6; s < to - 3; s += 12) for (const side of [-3.2, 3.2]) lit(0xfff0d8, 5, 0.06, 0.28, s, ceiling - 0.05, side);
      for (let s = from + 14, i = 0; s < to - 8; s += 24, i++) {
        const c = i % 2 ? second : color;
        for (const side of [-1, 1]) lit(c, 0.22, ceiling - floor, 0.16, s, (ceiling + floor) / 2, side * (u.halfW - 0.1));
        lit(c, 0.22, 0.16, u.halfW * 2 - 0.2, s, ceiling - 0.1, 0);
        const p = along(u, s, 0);
        k.pool(c, p.x, floor + 0.05, p.z, 17);
      }
    }
    /* The line's name over each way into it, facing the junction. */
    const faceYaw = u.axis === "x" ? Math.PI / 2 : 0;
    for (const j of joins)
      for (const dir of [-1, 1]) {
        const s = j.s + dir * (u.halfW + 0.2);
        if (s < c0 + 1 || s > c1 - 1) continue;
        const p = along(u, s, 0);
        k.box(plates[ui], 8.4, 1.05, 0.12, p.x, ceiling - 0.62, p.z, 0, faceYaw);
        lit(color, 0.14, 0.1, u.halfW * 2 - 0.4, s, ceiling - 1.22, 0);
      }

    /* Mouths: headwall with hazard stripes, a lit arch at street level and the name over both. */
    for (const [on, cover, mouth, out] of [[u.rampA, c0, u.a, -1], [u.rampB, c1, u.b, 1]] as const) {
      if (!on) continue;
      bar(m.slab, 0.6, 1.5, u.halfW * 2 + 1.6, cover, top + 0.28, 0);
      lit(color, 0.1, 0.14, u.halfW * 2 - 0.4, cover + out * 0.34, top - 0.3, 0);
      const wide = (u.halfW * 2) / 14;
      for (let i = 0; i < 14; i++) bar(i % 2 ? m.dark : m.hazard, 0.08, 0.5, wide, cover + out * 0.33, top + 0.12, -u.halfW + wide * (i + 0.5));
      const h = along(u, cover + out * 0.36, 0);
      k.box(plates[ui], 9.6, 1.4, 0.1, h.x, top + 1.7, h.z, 0, faceYaw);
      for (const side of [-1, 1]) {
        bar(m.pole, 0.34, 6.4, 0.34, mouth, top + 3.2, side * (u.halfW + 0.9));
        lit(color, 0.12, 6, 0.12, mouth + out * 0.22, top + 3.1, side * (u.halfW + 0.9));
      }
      bar(m.pole, 0.34, 0.34, u.halfW * 2 + 2.1, mouth, top + 6.4, 0);
      lit(color, 0.12, 0.12, u.halfW * 2 + 1.8, mouth + out * 0.22, top + 6.4, 0);
      const a = along(u, mouth, 0);
      k.box(plates[ui], 10.4, 1.5, 0.12, a.x, top + 5.4, a.z, 0, faceYaw);
      k.pool(color, a.x, top + WALK_TOP + 0.02, a.z, 24);
      /* Apron over the sidewalk, so the way in reads as road. */
      bar(m.road, 2.1, 0.02, u.roadHalf * 2, mouth + out * 1.05, top + WALK_TOP, 0);
    }

    /* On the roof: a paved plaza with light-rail track down the middle. */
    const runs = plazaRuns(u);
    for (const [a, b] of runs) bar(m.walk, b - a, 0.06, u.halfW * 2, (a + b) / 2, top + WALK_TOP - 0.028, 0);
    if (runs.length) {
      const [a, b] = [runs[0][0], runs[runs.length - 1][1]];
      for (const side of [-2.1, -0.65, 0.65, 2.1]) bar(m.pole, b - a, 0.05, 0.09, (a + b) / 2, top + WALK_TOP + 0.012, side);
    }
  });
  /* A frame of light in the ceiling of every hall. */
  UNDER_JUNCTIONS.forEach((j, i) => {
    const y = terrainHeight(j.x, j.z) - 0.5;
    for (const side of [-1, 1]) {
      k.glow(NEON[i % NEON.length], 11, 0.1, 0.3, j.x, y, j.z + side * 5.5);
      k.glow(NEON[(i + 2) % NEON.length], 0.3, 0.1, 11, j.x + side * 5.5, y, j.z);
    }
    k.pool(NEON[(i + 1) % NEON.length], j.x, y - 4.6, j.z, 26);
  });
  buildTram(k);
}

/** A light-rail train waiting at its platform. */
function buildTram(k: DowntownKit): void {
  const { mats: m } = k;
  const y = terrainHeight(TRAM.x, TRAM.z) + WALK_TOP;
  const { x, z, hx, hz } = TRAM;
  for (const side of [-1, 1]) {
    const cx = x + side * (hx / 2 + 0.1);
    const half = hx / 2 - 0.15;
    k.box(m.dark, half * 2 - 1, 0.5, hz * 1.7, cx, y + 0.35, z);
    k.box(m.rim, half * 2, 1.0, hz * 2, cx, y + 1.05, z);
    k.box(m.glass, half * 2 - 0.1, 1.05, hz * 2 - 0.06, cx, y + 2.05, z);
    k.box(m.rim, half * 2, 0.45, hz * 2, cx, y + 2.8, z);
    for (let i = -2; i <= 2; i++) k.box(m.window, 1.7, 0.75, hz * 2 + 0.02, cx + i * 2.45, y + 2.1, z);
    k.glow(NEON[1], half * 2, 0.08, hz * 2 + 0.04, cx, y + 1.62, z);
    k.glow(0xfff3d6, 0.06, 0.22, 1.7, x + side * (hx + 0.02), y + 0.95, z);
    k.box(m.accent, 0.08, 0.3, 1.8, x + side * (hx - 0.02), y + 2.85, z);
  }
  k.box(m.dark, 0.5, 2.4, hz * 1.8, x, y + 1.7, z);
}
