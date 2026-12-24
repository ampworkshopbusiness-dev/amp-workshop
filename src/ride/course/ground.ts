import type { createTrackKit } from "./trackKit";

/** Smooth noise that wraps, `cells` lumps across. Values run 0 to 1. */
function noise(size: number, cells: number, rand: () => number): Float32Array {
  const grid = Float32Array.from({ length: cells * cells }, rand);
  const out = new Float32Array(size * size);
  const step = cells / size;
  /* The blend is the same for every row, so it is worked out once. */
  const at = Array.from({ length: size }, (_, i) => {
    const f = i * step;
    const a = Math.floor(f);
    const t = f - a;
    return [a % cells, (a + 1) % cells, t * t * (3 - 2 * t)] as const;
  });
  for (let y = 0; y < size; y++) {
    const [y0, y1, ty] = at[y];
    for (let x = 0; x < size; x++) {
      const [x0, x1, tx] = at[x];
      const a = grid[y0 * cells + x0];
      const b = grid[y0 * cells + x1];
      const c = grid[y1 * cells + x0];
      const d = grid[y1 * cells + x1];
      const top = a + (b - a) * tx;
      out[y * size + x] = top + (c + (d - c) * tx - top) * ty;
    }
  }
  return out;
}

type Rgb = [number, number, number];
export interface GroundLook {
  /** From the hollows to the high spots. */
  low: Rgb;
  high: Rgb;
  /** Lumps across the tile and how much each size counts, big to small. */
  layers: [number, number][];
  /** How strongly the bumps catch the light. */
  relief: number;
  /** Loose bits on top: color, how many, size in pixels from and to. Each throws a small shadow. */
  bits?: [string, number, number, number][];
  /** Anything else to draw on the finished tile. */
  over?: (g: CanvasRenderingContext2D, size: number) => void;
}

/**
 * A tile of ground with its own bumps lit from one side, so it reads as rough without costing the
 * graphics card anything extra while riding.
 */
export function paintGround(kit: Pick<ReturnType<typeof createTrackKit>, "paint" | "rand">, look: GroundLook, size = 512) {
  const { paint, rand } = kit;
  return paint(
    size,
    size,
    (g) => {
      const h = new Float32Array(size * size);
      let sum = 0;
      for (const [cells, share] of look.layers) {
        const n = noise(size, cells, rand);
        sum += share;
        for (let i = 0; i < h.length; i++) h[i] += n[i] * share;
      }
      const img = g.createImageData(size, size);
      const [low, high] = [look.low, look.high];
      for (let y = 0; y < size; y++) {
        const up = ((y - 1 + size) % size) * size;
        for (let x = 0; x < size; x++) {
          const i = y * size + x;
          const k = Math.min(1, Math.max(0, (h[i] / sum - 0.5) * 1.7 + 0.5));
          /* Lit from the top left. */
          const lit = 1 + ((h[i] - h[y * size + ((x - 1 + size) % size)] + (h[i] - h[up + x])) / sum) * look.relief;
          for (let c = 0; c < 3; c++) img.data[i * 4 + c] = (low[c] + (high[c] - low[c]) * k) * lit;
          img.data[i * 4 + 3] = 255;
        }
      }
      g.putImageData(img, 0, 0);
      for (const [color, count, from, to] of look.bits ?? []) {
        for (let i = 0; i < count; i++) {
          const x = rand() * size;
          const y = rand() * size;
          const r = from + rand() * (to - from);
          const flat = 0.6 + rand() * 0.4;
          const turn = rand() * 3;
          for (const ox of x < 8 ? [0, size] : x > size - 8 ? [0, -size] : [0])
            for (const oy of y < 8 ? [0, size] : y > size - 8 ? [0, -size] : [0]) {
              g.fillStyle = "rgba(0,0,0,.34)";
              g.beginPath();
              g.ellipse(x + ox + r * 0.5, y + oy + r * 0.5, r, r * flat, turn, 0, 7);
              g.fill();
              g.fillStyle = color;
              g.beginPath();
              g.ellipse(x + ox, y + oy, r, r * flat, turn, 0, 7);
              g.fill();
            }
        }
      }
      look.over?.(g, size);
    },
    true,
  );
}

const blades = (count: number, hues: [number, number], light: [number, number], rand: () => number) => (g: CanvasRenderingContext2D, size: number) => {
  g.lineWidth = 1.1;
  for (let i = 0; i < count; i++) {
    const [x, y] = [rand() * size, rand() * size];
    g.strokeStyle = `hsl(${hues[0] + rand() * (hues[1] - hues[0])} ${30 + rand() * 18}% ${light[0] + rand() * (light[1] - light[0])}%)`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 5, y - 3 - rand() * 6);
    g.stroke();
  }
};

type Kit = Pick<ReturnType<typeof createTrackKit>, "paint" | "rand">;
/** Packed race dirt: lumps, stones and dried ruts. */
export const dirtTile = (kit: Kit) =>
  paintGround(kit, {
    low: [128, 90, 54],
    high: [196, 152, 102],
    layers: [[4, 1], [11, 0.8], [34, 0.6], [96, 0.42], [230, 0.3]],
    relief: 3.4,
    bits: [["#8a6440", 260, 1, 2.6], ["#d8b98c", 190, 0.8, 2.2], ["#6e6258", 70, 1.4, 3.6]],
  });
/** Wet mud: dark, smooth and shiny on the high spots. */
export const mudTile = (kit: Kit) =>
  paintGround(kit, { low: [46, 30, 18], high: [112, 82, 54], layers: [[5, 1], [14, 0.9], [40, 0.35]], relief: 7, bits: [["#7d6146", 60, 1, 2.4]] }, 256);
export const grassTile = (kit: Kit, dry: boolean) =>
  paintGround(kit, {
    low: dry ? [62, 76, 38] : [44, 78, 34],
    high: dry ? [122, 128, 68] : [98, 138, 62],
    layers: [[3, 1], [9, 0.8], [28, 0.5], [90, 0.4]],
    relief: 2.2,
    over: blades(5200, dry ? [62, 92] : [84, 108], dry ? [20, 48] : [18, 44], kit.rand),
  });
/** Race asphalt: tight stone in dark binder, with a few tar seams. */
export const asphaltTile = (kit: Kit) =>
  paintGround(kit, {
    low: [70, 73, 78],
    high: [104, 107, 113],
    layers: [[3, 0.7], [8, 0.5], [120, 0.8], [250, 1]],
    relief: 1.5,
    bits: [["#9a9da3", 900, 0.5, 1.2], ["#3b3e44", 900, 0.5, 1.3]],
    over: (g, size) => {
      g.strokeStyle = "rgba(20,22,26,.55)";
      for (let i = 0; i < 3; i++) {
        let [x, y] = [kit.rand() * size, kit.rand() * size];
        g.lineWidth = 1.4 + kit.rand();
        g.beginPath();
        g.moveTo(x, y);
        for (let k = 0; k < 9; k++) g.lineTo((x += (kit.rand() - 0.5) * 26), (y += 10 + kit.rand() * 14));
        g.stroke();
      }
    },
  });
/** Deep gravel, raked in lines. */
export const gravelTile = (kit: Kit) =>
  paintGround(kit, {
    low: [146, 118, 78],
    high: [216, 190, 146],
    layers: [[5, 0.6], [60, 0.8], [140, 1]],
    relief: 3,
    bits: [["#d9c49d", 900, 1.2, 3.4], ["#a48a62", 800, 1.2, 3.2], ["#8c8880", 260, 1.2, 3]],
  });
