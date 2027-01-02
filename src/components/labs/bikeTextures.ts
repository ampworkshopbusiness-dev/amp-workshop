/**
 * Prints for the bike's looks-only parts, drawn on a canvas so no image is downloaded:
 * fork plate designs, seat covers and the battery case with its lettering.
 *
 * The model files carry no texture coordinates. `planarUv` lays them on from the shape, one
 * triangle at a time, so a print never smears across the middle of a part.
 */
import type * as THREE from "three";

type Three = typeof import("three");
type Pen = CanvasRenderingContext2D;

const SIZE = 512;

export { texture as printed };
function texture(T: Three, draw: (g: Pen, n: number) => void, repeat = false, wide = 1): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE * wide;
  canvas.height = SIZE;
  const g = canvas.getContext("2d");
  if (g) draw(g, SIZE);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

const fill = (g: Pen, color: string, x = 0, y = 0, w = SIZE, h = SIZE) => {
  g.fillStyle = color;
  g.fillRect(x, y, w, h);
};

/** 2x2 twill: each tow runs over two and under two, one step along per row. */
function weave(g: Pen, cell: number) {
  fill(g, "#0c0e11");
  for (let r = 0; r * cell < SIZE; r++) {
    for (let c = 0; c * cell < SIZE; c++) {
      const over = (c + r) % 4 < 2;
      const x = c * cell;
      const y = r * cell;
      const grad = over ? g.createLinearGradient(x, y, x + cell, y) : g.createLinearGradient(x, y, x, y + cell);
      const [lo, hi] = over ? ["#1d2126", "#444b54"] : ["#0d0f12", "#23282e"];
      grad.addColorStop(0, lo);
      grad.addColorStop(0.5, hi);
      grad.addColorStop(1, lo);
      g.fillStyle = grad;
      g.fillRect(x, y, cell, cell);
    }
  }
}

/** Repeatable blotches from a fixed list, so the print is the same on every load. */
function camo(g: Pen) {
  fill(g, "#23272b");
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const color of ["#4a5157", "#131619", "#6d757b"]) {
    g.fillStyle = color;
    for (let i = 0; i < 15; i++) {
      const cx = rnd() * SIZE;
      const cy = rnd() * SIZE;
      const pts = Array.from({ length: 9 }, (_, k) => {
        const a = (k / 9) * Math.PI * 2;
        const r = 20 + rnd() * 48;
        return [Math.cos(a) * r * 1.5, Math.sin(a) * r * 0.8];
      });
      for (const ox of [-SIZE, 0, SIZE]) {
        for (const oy of [-SIZE, 0, SIZE]) {
          g.beginPath();
          pts.forEach(([x, y], k) => {
            const n = pts[(k + 1) % pts.length];
            const mx = cx + ox + (x + n[0]) / 2;
            const my = cy + oy + (y + n[1]) / 2;
            if (k === 0) g.moveTo(mx, my);
            else g.quadraticCurveTo(cx + ox + x, cy + oy + y, mx, my);
          });
          g.closePath();
          g.fill();
        }
      }
    }
  }
}

/* ---------------------------------------------------------------- fork plate */

/** Front view of the plate: canvas left is the rider's right. Null means plain black. */
/** `windowed`: the stock light looks through the middle, so lettering moves out of its way. */
export function plateTexture(T: Three, design: string, windowed: boolean): THREE.Texture | null {
  if (design === "black") return null;
  return texture(T, (g, n) => {
    if (design === "carbon") return weave(g, 16);
    if (design === "camo") return camo(g);
    fill(g, "#14171b");
    g.textAlign = "center";
    if (design === "number") {
      /* White line work on gloss black: the number, with the shop's name in plain letters. */
      g.strokeStyle = g.fillStyle = "#f1f4f7";
      g.lineJoin = "round";
      g.textBaseline = "middle";
      const word = (text: string, y: number, px: number) => {
        g.font = `italic 900 ${n * px}px Arial, sans-serif`;
        g.fillText(text, n * 0.5, n * y);
      };
      if (windowed) {
        /* Either side of the lamp's top bracket. */
        g.font = `italic 900 ${n * 0.11}px Arial, sans-serif`;
        g.fillText("AMP", n * 0.31, n * 0.23);
        g.fillText("7", n * 0.66, n * 0.23);
        word("WORKSHOP", 0.8, 0.072);
      } else {
        g.lineWidth = n * 0.013;
        g.beginPath();
        for (const [x, y] of [[0.3, 0.29], [0.72, 0.29], [0.72, 0.385], [0.485, 0.725], [0.33, 0.725], [0.555, 0.385], [0.3, 0.385]]) g.lineTo(n * x, n * y);
        g.closePath();
        g.stroke();
        word("AMP", 0.215, 0.1);
        word("WORKSHOP", 0.79, 0.062);
      }
    } else if (design === "slash") {
      g.lineWidth = n * 0.075;
      for (const [x, color] of [[0.06, "#e4d21f"], [0.2, "#5d666f"], [0.92, "#e4d21f"], [1.06, "#5d666f"]] as const) {
        g.strokeStyle = color;
        g.beginPath();
        g.moveTo(n * (x + 0.16), 0);
        g.lineTo(n * (x - 0.16), n);
        g.stroke();
      }
    } else {
      fill(g, "#e9ecef", n * 0.36, 0, n * 0.08, n);
      fill(g, "#e9ecef", n * 0.56, 0, n * 0.08, n);
      fill(g, "#2b6fd6", n * 0.455, 0, n * 0.09, n);
    }
  });
}

/* ---------------------------------------------------------------- seat cover */

/** The three colors of a gripper cover: the top, the side panels and the raised ribs. */
const COVERS: Record<string, { top: string; side: string; rib: number }> = {
  ribbed: { top: "#1a1c20", side: "#121417", rib: 0x9aa1aa },
  red: { top: "#a3101f", side: "#7d0c18", rib: 0xeceff2 },
  redrib: { top: "#1a1c20", side: "#121417", rib: 0xc4231c },
  white: { top: "#e6e8ea", side: "#cfd3d7", rib: 0xb3171f },
  blue: { top: "#1c4f9e", side: "#143a76", rib: 0xeceff2 },
  tan: { top: "#93613a", side: "#7a4e2d", rib: 0x4f311b },
  camo: { top: "#23272b", side: "#23272b", rib: 0x0d0f11 },
  checker: { top: "#15181c", side: "#15181c", rib: 0x0d0f11 },
};
export const seatCoverOf = (cover: string) => COVERS[cover] ?? COVERS.ribbed;

/**
 * u runs along the seat (0.5 m per tile), v around it (0.5 is the middle of the top). The top is
 * a grippy cloth with a small raised grain, the sides are smooth, and a stitched seam joins them.
 */
export function seatTexture(T: Three, cover: string): THREE.Texture | null {
  if (cover === "black") return null;
  const { top, side } = seatCoverOf(cover);
  return texture(
    T,
    (g, n) => {
      const [y0, h] = [n * 0.31, n * 0.38];
      if (cover === "camo") camo(g);
      else {
        fill(g, side);
        fill(g, top, 0, y0, n, h);
      }
      if (cover === "checker") {
        const s = n / 16;
        for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) fill(g, (r + c) % 2 ? "#d9dde1" : "#15181c", c * s, r * s, s, s);
      }
      /* The grain: rows of small dimples, each with a lit lower edge. */
      for (let r = 0; r * 8 < h; r++) {
        for (let c = 0; c * 8 < n; c++) {
          const x = c * 8 + (r % 2) * 4;
          fill(g, "rgba(0,0,0,.3)", x, y0 + r * 8, 4, 3);
          fill(g, "rgba(255,255,255,.13)", x, y0 + r * 8 + 3, 4, 1.5);
        }
      }
      for (const [y, dir] of [[y0, -1], [y0 + h, 1]] as const) {
        fill(g, "rgba(0,0,0,.45)", 0, y - 2, n, 5);
        g.strokeStyle = "rgba(235,238,242,.75)";
        g.lineWidth = 2;
        g.setLineDash([8, 6]);
        g.beginPath();
        g.moveTo(0, y + dir * 7);
        g.lineTo(n, y + dir * 7);
        g.stroke();
        g.setLineDash([]);
      }
    },
    true,
  );
}

/* ---------------------------------------------------------------- battery */

/**
 * Where the lettering goes: the pack is only seen through the two slanted windows between
 * the frame tubes, so the brand runs along the upper one and the model along the lower one.
 * Positions are fractions of the pack's length, seen from the rider's right.
 */
const WINDOWS = {
  brand: { x: 0.6, y: 0.285, turn: -0.8, width: 0.52, px: 58 },
  model: { x: 0.425, y: 0.755, turn: -0.68, width: 0.42, px: 34 },
};

/** Black or carbon case with the pack's brand in plain letters. Left half: rider's right side. */
export function batteryTexture(T: Three, carbon: boolean, brand: string, model: string): THREE.Texture {
  return texture(
    T,
    (g, n) => {
      const write = (text: string, at: (typeof WINDOWS)["brand"], color: string) => {
        g.save();
        g.translate(n * at.x, n * at.y);
        g.rotate(at.turn);
        g.font = `800 ${at.px}px Arial, sans-serif`;
        const px = at.px * Math.min(1, (n * at.width) / g.measureText(text).width);
        g.font = `800 ${px}px Arial, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillStyle = color;
        g.fillText(text, 0, 0);
        g.restore();
      };
      for (const left of [false, true]) {
        g.save();
        if (left) g.translate(n, 0);
        g.beginPath();
        g.rect(0, 0, n, n);
        g.clip();
        if (carbon) weave(g, 12);
        else fill(g, "#15181c");
        /* The far side of the pack is seen mirrored, so its windows slant the other way. */
        const flip = (at: (typeof WINDOWS)["brand"]) => (left ? { ...at, x: 1 - at.x, turn: -at.turn } : at);
        write(brand.toUpperCase(), flip(WINDOWS.brand), "#f1f4f7");
        write(model, flip(WINDOWS.model), "#b9c2cb");
        g.restore();
      }
    },
    false,
    2,
  );
}

/* ---------------------------------------------------------------- texture coordinates */

type Uv = (x: number, y: number, z: number, side: 1 | -1) => [number, number];

/** A copy of a part with its own triangles and flat-projected texture coordinates. */
export function planarUv(T: Three, src: THREE.BufferGeometry, uv: Uv): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const p = geo.getAttribute("position");
  const out = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 3) {
    const side = p.getZ(i) + p.getZ(i + 1) + p.getZ(i + 2) >= 0 ? 1 : -1;
    for (let k = i; k < i + 3; k++) out.set(uv(p.getX(k), p.getY(k), p.getZ(k), side), k * 2);
  }
  geo.setAttribute("uv", new T.BufferAttribute(out, 2));
  return geo;
}

const box = (g: THREE.BufferGeometry) => {
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox as THREE.Box3;
};

/** Seen from the front: canvas left is the rider's right. */
export const plateUv = (T: Three, g: THREE.BufferGeometry) =>
  planarUv(T, g, (_x, y, z) => [(0.13 - z) / 0.26, (y - 0.829) / 0.26]);

/** Seen from either side, never mirrored. */
export function batteryUv(T: Three, g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { min, max } = box(g);
  const w = max.x - min.x;
  return planarUv(T, g, (x, y, _z, side) => [side > 0 ? (x - min.x) / w / 2 : 0.5 + (max.x - x) / w / 2, (y - min.y) / w]);
}

/** Wrapped over the seat: along it, then across the top and down each side. */
export function seatUv(T: Three, g: THREE.BufferGeometry): THREE.BufferGeometry {
  const { min, max } = box(g);
  const BINS = 24;
  const tops = new Array<number>(BINS + 1).fill(-Infinity);
  const p = g.getAttribute("position");
  const at = (x: number) => ((x - min.x) / (max.x - min.x)) * BINS;
  for (let i = 0; i < p.count; i++) {
    const b = Math.round(at(p.getX(i)));
    tops[b] = Math.max(tops[b], p.getY(i));
  }
  for (let b = 1; b <= BINS; b++) if (tops[b] === -Infinity) tops[b] = tops[b - 1];
  return planarUv(T, g, (x, y, z, side) => {
    const f = at(x);
    const b = Math.min(BINS - 1, Math.floor(f));
    const top = tops[b] + (tops[b + 1] - tops[b]) * (f - b);
    return [x / 0.5, 0.5 + (Math.abs(z) + Math.max(0, top - y)) * side * 1.9];
  });
}

/* ---------------------------------------------------------------- frame skins */

/** One tile is 2 m of bike long and 1 m high, laid on from the side. */
export const skinUv = (T: Three, g: THREE.BufferGeometry) => planarUv(T, g, (x, y) => [(x + 1) / 2, y]);

/** Same tile, laid on each face from the direction it looks, so a fender's top keeps a square weave. */
export function wrapUv(T: Three, src: THREE.BufferGeometry): THREE.BufferGeometry {
  const geo = src.index ? src.toNonIndexed() : src.clone();
  const p = geo.getAttribute("position");
  const out = new Float32Array(p.count * 2);
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    b.cross(c);
    const [nx, ny, nz] = [Math.abs(b.x), Math.abs(b.y), Math.abs(b.z)];
    for (let k = i; k < i + 3; k++) {
      const [x, y, z] = [p.getX(k), p.getY(k), p.getZ(k)];
      out.set(nz >= nx && nz >= ny ? [x / 2, y] : ny >= nx ? [x / 2, z] : [z / 2, y], k * 2);
    }
  }
  geo.setAttribute("uv", new T.BufferAttribute(out, 2));
  return geo;
}

/** Woven cloth for the whole frame. The tile matches `skinUv`, so the weave stays square. */
export const carbonTexture = (T: Three): THREE.Texture => {
  const t = texture(T, (g) => weave(g, 16), true);
  t.repeat.set(10, 5);
  t.anisotropy = 8;
  return t;
};

/** Prints for the frame and body, unlocked with coins. Null means plain paint. */
export function skinTexture(T: Three, skin: string): THREE.Texture | null {
  const stops = FADES[skin];
  const draw = stops
    ? (g: Pen, w: number, h: number) => {
        blend(g, stops, w * 0.35, h);
        g.fillRect(0, 0, w, h);
        if (skin !== "galaxy") return;
        const r = seeded(17);
        g.fillStyle = "#ffffff";
        for (let i = 0; i < 260; i++) g.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
      }
    : SKINS[skin];
  return draw ? texture(T, (g, n) => draw(g, n * 2, n), true, 2) : null;
}

const seeded = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const blend = (g: Pen, stops: string[], x: number, y: number) => {
  const grad = g.createLinearGradient(0, 0, x, y);
  stops.forEach((c, i) => grad.addColorStop(i / (stops.length - 1), c));
  g.fillStyle = grad;
};

/** Two-way fades: down the frame, with a slight slant so both sides differ along their length. */
const FADES: Record<string, string[]> = {
  mist: ["#dfe9f3", "#8fb4d9", "#4c6f9e"],
  ocean: ["#02203f", "#0077b6", "#00d4d8", "#c8fff4"],
  candy: ["#ff5fa2", "#ffb3d1", "#7fd8ff"],
  toxic: ["#0b1a07", "#3bd12f", "#e4ff3b"],
  lava: ["#160303", "#b3130b", "#ff6a00", "#ffd84a"],
  aurora: ["#04152b", "#0fae8c", "#7dffb0", "#7a4dff"],
  rosegold: ["#5b2a2a", "#d98f7a", "#ffe0cf", "#c46f5f"],
  galaxy: ["#07031c", "#3a0f80", "#c02bd1", "#1b6bff", "#07031c"],
  prism: ["#ff2d55", "#ff9f0a", "#ffe600", "#32d74b", "#0a84ff", "#bf5af2"],
};
const SKINS: Record<string, (g: Pen, w: number, h: number) => void> = {
  pinstripe: (g, w, h) => {
    fill(g, "#101317", 0, 0, w, h);
    for (let x = -h; x < w; x += 64) {
      g.lineWidth = x % 128 === 0 ? 7 : 3;
      g.strokeStyle = x % 128 === 0 ? "#d9b45b" : "#8e7434";
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h, 0);
      g.stroke();
    }
  },
  tiger: (g, w, h) => {
    blend(g, ["#ffb02e", "#f0671c"], 0, h);
    g.fillRect(0, 0, w, h);
    const r = seeded(11);
    g.fillStyle = "#15110f";
    for (let x = 0; x < w; x += 46) {
      for (const up of [true, false]) {
        const at = x + r() * 26;
        const y = up ? 0 : h;
        const reach = h * (0.32 + r() * 0.26) * (up ? 1 : -1);
        const wide = 9 + r() * 11;
        g.beginPath();
        g.moveTo(at - wide, y);
        g.quadraticCurveTo(at + 34, y + reach * 0.5, at + 8, y + reach);
        g.quadraticCurveTo(at + 48, y + reach * 0.45, at + wide, y);
        g.fill();
      }
    }
  },
  splatter: (g, w, h) => {
    fill(g, "#eef1f4", 0, 0, w, h);
    const r = seeded(29);
    const inks = ["#ff2e6e", "#18b7ff", "#ffd21f", "#7a35ff", "#19c37d"];
    for (let i = 0; i < 70; i++) {
      g.fillStyle = inks[i % inks.length];
      const [x, y, big] = [r() * w, r() * h, 8 + r() * 26];
      g.beginPath();
      g.arc(x, y, big, 0, 7);
      g.fill();
      for (let k = 0; k < 7; k++) {
        const a = r() * 6.28;
        const d = big * (1.1 + r());
        g.beginPath();
        g.arc(x + Math.cos(a) * d, y + Math.sin(a) * d, 2 + r() * big * 0.22, 0, 7);
        g.fill();
      }
    }
  },
  circuit: (g, w, h) => {
    fill(g, "#06201f", 0, 0, w, h);
    const r = seeded(43);
    for (let i = 0; i < 74; i++) {
      let x = Math.floor((r() * w) / 32) * 32;
      let y = Math.floor((r() * h) / 32) * 32;
      g.strokeStyle = g.fillStyle = i % 4 ? "#19e3b1" : "#f5e663";
      g.lineWidth = 4;
      g.beginPath();
      g.arc(x, y, 7, 0, 7);
      g.fill();
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 3; k++) {
        if (k % 2) y += (r() > 0.5 ? 1 : -1) * 64;
        else x += 32 + Math.floor(r() * 3) * 32;
        g.lineTo(x, y);
      }
      g.stroke();
    }
  },
  sunset: (g, w, h) => {
    blend(g, ["#2b0b5a", "#a21a8c", "#ff4d6d", "#ffb347"], 0, h);
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(43,11,90,.75)";
    for (let i = 0; i < 9; i++) g.fillRect(0, h * (0.5 + i * 0.055), w, 3 + i * 1.7);
  },
  holo: (g, w, h) => {
    blend(g, ["#19d3ff", "#8a5cff", "#ff4fc3", "#ffc83d", "#2fe6a0", "#19d3ff", "#8a5cff", "#ff4fc3", "#ffc83d"], w, h * 0.5);
    g.fillRect(0, 0, w, h);
    g.fillStyle = "rgba(255,255,255,.28)";
    for (let x = -h; x < w; x += 96) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + h, 0);
      g.lineTo(x + h + 26, 0);
      g.lineTo(x + 26, h);
      g.fill();
    }
  },
};
