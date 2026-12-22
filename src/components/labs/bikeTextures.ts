/**
 * Prints for the bike's looks-only parts, drawn on a canvas so no image is downloaded:
 * fork plate designs, seat covers and the battery case with its brand lettering.
 *
 * The model files carry no texture coordinates. `planarUv` lays them on from the shape, one
 * triangle at a time, so a print never smears across the middle of a part.
 */
import type * as THREE from "three";

type Three = typeof import("three");
type Pen = CanvasRenderingContext2D;

const SIZE = 512;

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

/** u runs along the seat (0.5 m per tile), v around it (0.5 is the middle of the top). */
export function seatTexture(T: Three, cover: string): THREE.Texture | null {
  if (cover === "black") return null;
  return texture(
    T,
    (g, n) => {
      const ribs = (dark: string, light: string, y = 0, h = n) => {
        for (let x = 0; x < n; x += 32) {
          fill(g, dark, x, y, 9, h);
          fill(g, light, x + 9, y, 4, h);
        }
      };
      const seam = (y: number, color: string) => {
        g.strokeStyle = color;
        g.lineWidth = 3;
        g.setLineDash([9, 6]);
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(n, y);
        g.stroke();
        g.setLineDash([]);
      };
      if (cover === "camo") camo(g);
      else if (cover === "checker") {
        const s = n / 16;
        for (let r = 0; r < 16; r++) for (let c = 0; c < 16; c++) fill(g, (r + c) % 2 ? "#d9dde1" : "#15181c", c * s, r * s, s, s);
      } else if (cover === "ribbed") {
        fill(g, "#17191d");
        ribs("#08090b", "#33383f");
      } else {
        const side = { red: "#a8201a", blue: "#1e56a8", tan: "#8a5a33" }[cover] ?? "#a8201a";
        fill(g, side);
        fill(g, cover === "tan" ? side : "#17191d", 0, n * 0.33, n, n * 0.34);
        ribs(cover === "tan" ? "#6f4626" : "#08090b", cover === "tan" ? "#a5713f" : "#30353b", n * 0.33, n * 0.34);
      }
      if (cover !== "checker") {
        seam(n * 0.33, "#c9ced4");
        seam(n * 0.67, "#c9ced4");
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
