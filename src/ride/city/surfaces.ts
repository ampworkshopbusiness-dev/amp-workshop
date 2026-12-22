import type * as THREE from "three";

type Three = typeof import("three");

/**
 * Surfaces for the city, drawn once on small canvases when the ride opens, so nothing is
 * downloaded. Wall sheets are four window bays by four floors; every other sheet tiles.
 */
export type FacadeStyle = "brick" | "concrete" | "glass" | "siding" | "metal" | "shop";
export const FACADE_STYLES: FacadeStyle[] = ["brick", "concrete", "glass", "siding", "metal", "shop"];
export const FACADE_CELLS = 4;

export interface CitySurfaces {
  /** Alpha marks the glass, for `realWindows`. */
  facade: Record<FacadeStyle, THREE.Texture>;
  asphalt: THREE.Texture;
  paving: THREE.Texture;
  grass: THREE.Texture;
  /** Wind-rippled sand with grit and darker damp patches. */
  sand: THREE.Texture;
  clouds: THREE.Texture;
  /** Road repairs: patch, cracks, manhole, oil stain in the four quarters. */
  scars: THREE.Texture;
  /** Soft round falloff: contact shadows, lamp pools and light halos. */
  soft: THREE.Texture;
  /** Sky and street for reflections in paint and glass. */
  reflection: THREE.Texture;
  dispose(): void;
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0;
    return ((s ^ (s >>> 13)) >>> 0) / 4294967296;
  };
}

type Ctx = CanvasRenderingContext2D;

export function createCitySurfaces(T: Three, fine = true): CitySurfaces {
  const made: THREE.Texture[] = [];
  const sheet = (w: number, h: number, draw: (g: Ctx, w: number, h: number) => void, opts: { repeat?: boolean; data?: boolean } = {}): THREE.Texture => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (g) draw(g, w, h);
    const tex = new T.CanvasTexture(canvas);
    if (!opts.data) tex.colorSpace = T.SRGBColorSpace;
    if (opts.repeat !== false) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 8;
    made.push(tex);
    return tex;
  };
  /** Speckle that tiles, because each dot is one pixel. */
  const grain = (g: Ctx, w: number, h: number, amount: number, seed: number) => {
    const r = rng(seed);
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * amount;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
  };
  /** Soft stains drawn at every wrapped position, so the tile has no seam. */
  const blotches = (g: Ctx, w: number, h: number, count: number, size: number, color: string, seed: number) => {
    const r = rng(seed);
    for (let i = 0; i < count; i++) {
      const x = r() * w;
      const y = r() * h;
      const s = size * (0.4 + r());
      for (const ox of [-w, 0, w])
        for (const oy of [-h, 0, h]) {
          const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, s);
          f.addColorStop(0, color);
          f.addColorStop(1, "rgba(0,0,0,0)");
          g.fillStyle = f;
          g.fillRect(x + ox - s, y + oy - s, s * 2, s * 2);
        }
    }
  };

  /* Wall sheets are drawn on a grid of 256 units a bay, whatever size they are stored at. */
  const C = 256;
  const N = C * FACADE_CELLS;
  const F = fine ? 1024 : 512;
  type Pane = [number, number, number, number];
  type Wall = { g: Ctx; panes: Pane[] };
  /** Glass is only marked here: `realWindows` puts the room and the reflection behind it. */
  const pane = (q: Wall, x: number, y: number, w: number, h: number) => q.panes.push([x, y, w, h]);
  const bar = (g: Ctx, c: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  /** A window set back into the wall: shadow on the reveal, frame, then panes `cols` by `rows`. */
  const win = (q: Wall, x: number, y: number, w: number, h: number, frame: string, cols: number, rows: number[], t = 7) => {
    const { g } = q;
    bar(g, "rgba(0,0,0,.62)", x - 9, y - 11, w + 18, h + 18);
    bar(g, "rgba(255,255,255,.2)", x + w + 5, y - 4, 4, h + 11);
    bar(g, frame, x - 5, y - 5, w + 10, h + 10);
    bar(g, "rgba(0,0,0,.28)", x - 5, y - 5, w + 10, 5);
    const cw = (w - t * (cols - 1)) / cols;
    let at = y;
    const tall = h - t * (rows.length - 1);
    for (const share of rows) {
      const rh = tall * share;
      for (let i = 0; i < cols; i++) pane(q, x + i * (cw + t), at, cw, rh);
      at += rh + t;
    }
  };
  const cells = (each: (x: number, y: number, r: () => number) => void, seed: number) => {
    const r = rng(seed);
    for (let i = 0; i < FACADE_CELLS; i++) for (let j = 0; j < FACADE_CELLS; j++) each(i * C, j * C, r);
  };
  const facadeMap: Record<FacadeStyle, (q: Wall) => void> = {
    /* Old brick: tall sash windows under stone lintels, a string course every other floor. */
    brick: (q) => {
      const { g } = q;
      bar(g, "#9c958d", 0, 0, N, N);
      const r = rng(3);
      for (let y = 0; y < N; y += 11)
        for (let x = (y / 11) % 2 ? -15 : 0; x < N; x += 30) {
          const k = 196 + r() * 56;
          bar(g, `rgb(${k},${k - 5 - r() * 10},${k - 10 - r() * 10})`, x + 1, y + 1, 28, 9);
        }
      blotches(g, N, N, 16, 170, "rgba(40,28,20,.2)", 4);
      cells((x, y, k) => {
        const [wx, wy, ww, wh] = [x + 74, y + 52, 108, 146];
        bar(g, "rgba(0,0,0,.3)", wx - 20, wy - 4, ww + 40, 8);
        bar(g, "#ece6da", wx - 20, wy - 34, ww + 40, 28);
        bar(g, "#d3ccbe", wx + ww / 2 - 13, wy - 40, 26, 34);
        win(q, wx, wy, ww, wh, "#e9e4da", 2, [0.5, 0.5], 6);
        bar(g, "#e6e0d3", wx - 18, wy + wh + 6, ww + 36, 13);
        bar(g, "rgba(0,0,0,.42)", wx - 18, wy + wh + 19, ww + 36, 7);
        if (k() < 0.22) {
          /* A window air conditioner. */
          bar(g, "#b9bdbf", wx + 14, wy + wh - 34, ww - 28, 36);
          for (let i = 0; i < 6; i++) bar(g, "rgba(0,0,0,.35)", wx + 20, wy + wh - 28 + i * 5, ww - 40, 2);
        }
        if (Math.round(y / C) % 2 === 0) {
          bar(g, "#ddd6c8", x, y + 1, C, 10);
          bar(g, "rgba(0,0,0,.35)", x, y + 11, C, 4);
        }
      }, 5);
    },
    /* Poured concrete: deep piers, wide windows with a vent light, and a joint at every slab. */
    concrete: (q) => {
      const { g } = q;
      bar(g, "#e2ded6", 0, 0, N, N);
      blotches(g, N, N, 20, 190, "rgba(70,62,52,.2)", 6);
      cells((x, y) => {
        bar(g, "rgba(0,0,0,.12)", x + 30, y, C - 60, C);
        const f = g.createLinearGradient(x, 0, x + 30, 0);
        f.addColorStop(0, "rgba(255,255,255,.3)");
        f.addColorStop(1, "rgba(0,0,0,.12)");
        g.fillStyle = f;
        g.fillRect(x, y, 30, C);
        bar(g, "rgba(0,0,0,.38)", x + 30, y, 7, C);
        win(q, x + 46, y + 46, C - 92, 138, "#2f353c", 3, [0.24, 0.76], 7);
        bar(g, "#c9c4ba", x + 34, y + 192, C - 68, 12);
        bar(g, "rgba(0,0,0,.4)", x + 34, y + 204, C - 68, 5);
        for (let i = 0; i < 3; i++) bar(g, "rgba(60,54,46,.16)", x + 46 + i * 57, y + 212, 50, 28);
        bar(g, "rgba(0,0,0,.5)", x, y + 250, C, 5);
        bar(g, "rgba(255,255,255,.35)", x, y, C, 3);
      }, 7);
    },
    /* Curtain wall: glass from slab to slab, fins every half bay, a dark panel over each floor edge. */
    glass: (q) => {
      const { g } = q;
      bar(g, "#1c242c", 0, 0, N, N);
      cells((x, y, k) => {
        const f = g.createLinearGradient(0, y + 196, 0, y + 250);
        f.addColorStop(0, "#4a5c6b");
        f.addColorStop(1, "#2a3640");
        g.fillStyle = f;
        g.fillRect(x, y + 196, C, 56);
        for (const u of [0, 128]) {
          pane(q, x + u + 7, y + 6, 115, 44);
          pane(q, x + u + 7, y + 55, 115, 136);
          bar(g, "#8d9ba6", x + u - 4, y, 9, C);
          bar(g, "#dde5ea", x + u - 4, y, 3, C);
          bar(g, "rgba(0,0,0,.5)", x + u + 5, y, 3, C);
        }
        bar(g, "#9aa7b1", x, y + 50, C, 4);
        bar(g, "#c3ced6", x, y + 192, C, 5);
        bar(g, "#9aa7b1", x, y + 251, C, 5);
        if (k() < 0.12) for (let i = 0; i < 7; i++) bar(g, "rgba(0,0,0,.45)", x + 12, y + 202 + i * 7, C - 24, 3);
      }, 8);
    },
    /* Houses: lap siding, white trim and shutters. */
    siding: (q) => {
      const { g } = q;
      bar(g, "#f2efe8", 0, 0, N, N);
      for (let y = 0; y < N; y += 16) {
        bar(g, "rgba(40,36,30,.34)", 0, y, N, 3);
        bar(g, "rgba(255,255,255,.55)", 0, y + 3, N, 2);
      }
      blotches(g, N, N, 9, 170, "rgba(70,60,44,.12)", 9);
      cells((x, y, k) => {
        const [wx, wy, ww, wh] = [x + 82, y + 58, 92, 128];
        const shutter = ["#33475a", "#3d5644", "#5a2f2c", "#3a3a3e"][Math.floor(k() * 4)];
        for (const sx of [wx - 42, wx + ww + 14]) {
          bar(g, shutter, sx, wy - 8, 28, wh + 16);
          for (let i = 0; i < 13; i++) bar(g, "rgba(0,0,0,.3)", sx + 4, wy + i * 10, 20, 3);
        }
        win(q, wx, wy, ww, wh, "#ffffff", 2, [0.25, 0.25, 0.5], 5);
        bar(g, "#ffffff", wx - 14, wy - 20, ww + 28, 12);
        bar(g, "#ffffff", wx - 14, wy + wh + 6, ww + 28, 9);
        bar(g, "rgba(0,0,0,.3)", wx - 14, wy + wh + 15, ww + 28, 5);
      }, 10);
    },
    /* Sheds: ribbed steel with one long band of glazing. */
    metal: (q) => {
      const { g } = q;
      for (let x = 0; x < N; x += 32) {
        const f = g.createLinearGradient(x, 0, x + 32, 0);
        f.addColorStop(0, "#94989b");
        f.addColorStop(0.35, "#f2f4f4");
        f.addColorStop(0.7, "#d9dcdd");
        f.addColorStop(1, "#8f9396");
        g.fillStyle = f;
        g.fillRect(x, 0, 32, N);
      }
      blotches(g, N, N, 18, 150, "rgba(96,52,22,.24)", 11);
      cells((x, y) => {
        win(q, x + 16, y + 56, C - 32, 62, "#4b5259", 4, [1], 6);
        bar(g, "rgba(0,0,0,.4)", x, y + 250, C, 4);
        for (let i = 0; i < 8; i++) bar(g, "rgba(0,0,0,.4)", x + 14 + i * 32, y + 240, 4, 4);
      }, 12);
    },
    /* Street level: stone piers, a sign board, big display windows over a tiled base. */
    shop: (q) => {
      const { g } = q;
      cells((x, y, k) => {
        const stone = 208 + k() * 20;
        bar(g, `rgb(${stone},${stone - 5},${stone - 12})`, x, y, C, C);
        for (let i = 1; i < 6; i++) bar(g, "rgba(0,0,0,.16)", x, y + i * 42, C, 2);
        bar(g, "rgba(0,0,0,.35)", x, y + 6, C, 5);
        bar(g, "rgba(0,0,0,.5)", x + 14, y + 22, C - 28, 42);
        bar(g, ["#2f3b46", "#5c2f28", "#2c4a3e", "#3d3a36"][Math.floor(k() * 4)], x + 17, y + 24, C - 34, 36);
        bar(g, "rgba(255,255,255,.22)", x + 17, y + 24, C - 34, 3);
        win(q, x + 26, y + 78, C - 52, 142, "#23272c", 2, [0.2, 0.8], 7);
        bar(g, "#4a443d", x + 18, y + 230, C - 36, 26);
        for (let i = 0; i < 8; i++) bar(g, "rgba(0,0,0,.3)", x + 18 + i * 27, y + 230, 2, 26);
      }, 13);
    },
  };
  const facade = {} as CitySurfaces["facade"];
  FACADE_STYLES.forEach((style, n) => {
    facade[style] = sheet(F, F, (g) => {
      const q: Wall = { g, panes: [] };
      g.save();
      g.scale(F / N, F / N);
      facadeMap[style](q);
      g.restore();
      grain(g, F, F, 12, 20 + n);
      /* Glass goes in the alpha channel. The wall itself is opaque. */
      const img = g.getImageData(0, 0, F, F);
      const k = F / N;
      for (const [x, y, w, h] of q.panes)
        for (let j = Math.round(y * k); j < Math.min(F, Math.round((y + h) * k)); j++)
          for (let i = Math.round(x * k); i < Math.min(F, Math.round((x + w) * k)); i++) img.data[(j * F + i) * 4 + 3] = 128;
      g.putImageData(img, 0, 0);
    });
  });

  const asphalt = sheet(512, 512, (g, w, h) => {
    g.fillStyle = "#c4c4c4";
    g.fillRect(0, 0, w, h);
    blotches(g, w, h, 22, 70, "rgba(40,40,44,.07)", 50);
    blotches(g, w, h, 12, 60, "rgba(255,255,250,.08)", 51);
    const r = rng(52);
    for (let i = 0; i < 5200; i++) {
      const k = r() > 0.5 ? 235 : 84;
      g.fillStyle = `rgba(${k},${k},${k},.4)`;
      g.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
    grain(g, w, h, 46, 53);
  });
  const paving = sheet(256, 256, (g, w, h) => {
    const r = rng(60);
    for (let i = 0; i < 2; i++)
      for (let j = 0; j < 2; j++) {
        const k = 200 + r() * 26;
        g.fillStyle = `rgb(${k},${k - 2},${k - 7})`;
        g.fillRect(i * 128, j * 128, 128, 128);
      }
    blotches(g, w, h, 10, 40, "rgba(50,44,36,.07)", 61);
    g.fillStyle = "rgba(40,38,34,.6)";
    for (const k of [0, 128]) {
      g.fillRect(k, 0, 3, h);
      g.fillRect(0, k, w, 3);
    }
    grain(g, w, h, 26, 62);
  });
  const grass = sheet(256, 256, (g, w, h) => {
    g.fillStyle = "#a9a9a0";
    g.fillRect(0, 0, w, h);
    blotches(g, w, h, 22, 50, "rgba(60,70,30,.22)", 70);
    blotches(g, w, h, 14, 40, "rgba(240,226,170,.18)", 71);
    const r = rng(72);
    for (let i = 0; i < 5200; i++) {
      const k = 120 + r() * 135;
      g.strokeStyle = `rgba(${k},${k},${k * 0.8},.5)`;
      const x = r() * w;
      const y = r() * h;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 5);
      g.stroke();
    }
  });
  const sand = sheet(256, 256, (g, w, h) => {
    g.fillStyle = "#e6e1d8";
    g.fillRect(0, 0, w, h);
    blotches(g, w, h, 16, 56, "rgba(120,84,40,.12)", 90);
    blotches(g, w, h, 12, 44, "rgba(255,246,220,.3)", 91);
    g.lineWidth = 3;
    for (let y = 0; y < 16; y++) {
      g.strokeStyle = y % 2 ? "rgba(110,78,40,.13)" : "rgba(255,250,232,.22)";
      g.beginPath();
      for (let x = 0; x <= w; x += 8) g.lineTo(x, y * 16 + 8 + Math.sin((x / w) * Math.PI * 4 + (y >> 1) * 2.1) * 4);
      g.stroke();
    }
    grain(g, w, h, 30, 92);
  });
  const clouds = sheet(256, 256, (g, w, h) => {
    /* Layered value noise that wraps, thresholded into cloud banks. */
    const r = rng(80);
    const M = 64;
    const lattice = Float32Array.from({ length: M * M }, r);
    const at = (x: number, y: number, cells: number) => {
      const fx = (x / w) * cells;
      const fy = (y / h) * cells;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const s = (t: number) => t * t * (3 - 2 * t);
      const u = s(fx - x0);
      const v = s(fy - y0);
      const p = (i: number, j: number) => lattice[((j + cells) % cells) * M + ((i + cells) % cells)];
      return (p(x0, y0) * (1 - u) + p(x0 + 1, y0) * u) * (1 - v) + (p(x0, y0 + 1) * (1 - u) + p(x0 + 1, y0 + 1) * u) * v;
    };
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const n = at(x, y, 4) * 0.46 + at(x, y, 8) * 0.26 + at(x, y, 16) * 0.15 + at(x, y, 32) * 0.08 + at(x, y, 64) * 0.05;
        const c = Math.min(1, Math.max(0, (n - 0.44) / 0.2)) * 255;
        const i = (y * w + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = c;
        img.data[i + 3] = 255;
      }
    g.putImageData(img, 0, 0);
  }, { data: true });
  const scars = sheet(512, 512, (g) => {
    const r = rng(90);
    /* Tar patch. */
    g.fillStyle = "rgba(14,14,16,.5)";
    g.fillRect(26, 40, 204, 170);
    g.strokeStyle = "rgba(6,6,8,.75)";
    g.lineWidth = 7;
    g.strokeRect(26, 40, 204, 170);
    /* Cracks. */
    g.strokeStyle = "rgba(8,8,10,.8)";
    for (let k = 0; k < 5; k++) {
      let x = 270 + r() * 60;
      let y = 20 + r() * 210;
      g.lineWidth = 1.5 + r() * 2.4;
      g.beginPath();
      g.moveTo(x, y);
      while (x < 492) {
        x += 8 + r() * 12;
        y = Math.min(240, Math.max(14, y + (r() - 0.5) * 30));
        g.lineTo(x, y);
      }
      g.stroke();
    }
    /* Manhole. */
    g.fillStyle = "rgba(20,20,22,.7)";
    g.beginPath();
    g.arc(128, 384, 96, 0, 7);
    g.fill();
    g.fillStyle = "#4d4a46";
    g.beginPath();
    g.arc(128, 384, 82, 0, 7);
    g.fill();
    g.fillStyle = "rgba(0,0,0,.4)";
    for (let i = -4; i <= 4; i++) for (let j = -4; j <= 4; j++) if (Math.hypot(i, j) < 4.4) g.fillRect(122 + i * 17, 378 + j * 17, 11, 11);
    /* Oil. */
    for (let k = 0; k < 16; k++) {
      const x = 384 + (r() - 0.5) * 110;
      const y = 384 + (r() - 0.5) * 130;
      const s = 14 + r() * 40;
      const f = g.createRadialGradient(x, y, 0, x, y, s);
      f.addColorStop(0, "rgba(6,6,8,.4)");
      f.addColorStop(1, "rgba(6,6,8,0)");
      g.fillStyle = f;
      g.fillRect(x - s, y - s, s * 2, s * 2);
    }
  }, { repeat: false });
  const soft = sheet(64, 64, (g) => {
    const f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    f.addColorStop(0, "rgba(255,255,255,1)");
    f.addColorStop(0.35, "rgba(255,255,255,.55)");
    f.addColorStop(0.7, "rgba(255,255,255,.14)");
    f.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 64, 64);
  }, { repeat: false });
  const reflection = sheet(256, 128, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#5d8cc0");
    sky.addColorStop(0.4, "#c4d8e8");
    sky.addColorStop(0.5, "#f1f2ee");
    sky.addColorStop(0.53, "#55565a");
    sky.addColorStop(1, "#2b2c2f");
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    const r = rng(95);
    g.fillStyle = "#59636e";
    for (let x = 0; x < w; x += 11) {
      const k = 6 + r() * 16;
      g.fillRect(x, h * 0.52 - k, 7 + r() * 5, k);
    }
  }, { repeat: false });
  reflection.mapping = T.EquirectangularReflectionMapping;

  return {
    facade,
    asphalt,
    paving,
    grass,
    sand,
    clouds,
    scars,
    soft,
    reflection,
    dispose() {
      for (const t of made) t.dispose();
    },
  };
}
