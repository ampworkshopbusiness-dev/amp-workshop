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
  facade: Record<FacadeStyle, { map: THREE.Texture; glow: THREE.Texture }>;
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

export function createCitySurfaces(T: Three): CitySurfaces {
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

  const N = 512;
  const C = N / FACADE_CELLS;
  /** One window: frame, two panes with a sky reflection, sometimes a blind. */
  const win = (g: Ctx, x: number, y: number, w: number, h: number, frame: string, r: () => number, split: boolean) => {
    g.fillStyle = "rgba(0,0,0,.42)";
    g.fillRect(x - 5, y - 5, w + 10, h + 9);
    g.fillStyle = frame;
    g.fillRect(x - 3, y - 3, w + 6, h + 6);
    const sky = g.createLinearGradient(x, y, x + w * 0.4, y + h);
    const k = r();
    sky.addColorStop(0, k > 0.5 ? "#5d7890" : "#435a6e");
    sky.addColorStop(0.45, "#2a3a4a");
    sky.addColorStop(1, "#18222d");
    g.fillStyle = sky;
    g.fillRect(x, y, w, h);
    if (r() < 0.45) {
      g.fillStyle = `rgba(214,206,188,${0.35 + r() * 0.3})`;
      g.fillRect(x, y, w, h * (0.2 + r() * 0.45));
    }
    g.fillStyle = "rgba(0,0,0,.4)";
    g.fillRect(x, y, w, 5);
    g.fillStyle = frame;
    if (split) g.fillRect(x + w / 2 - 2, y, 4, h);
    g.fillRect(x, y + h * 0.48, w, 3);
  };
  const cells = (each: (x: number, y: number, r: () => number) => void, seed: number) => {
    const r = rng(seed);
    for (let i = 0; i < FACADE_CELLS; i++) for (let j = 0; j < FACADE_CELLS; j++) each(i * C, j * C, r);
  };
  const facadeMap = {
    brick: (g) => {
      g.fillStyle = "#b9b2aa";
      g.fillRect(0, 0, N, N);
      const r = rng(3);
      for (let y = 0; y < N; y += 8)
        for (let x = (y / 8) % 2 ? -8 : 0; x < N; x += 16) {
          const k = 205 + r() * 46;
          g.fillStyle = `rgb(${k},${k - 4 - r() * 8},${k - 8 - r() * 8})`;
          g.fillRect(x + 1, y + 1, 14, 6);
        }
      blotches(g, N, N, 14, 90, "rgba(40,28,20,.16)", 4);
      cells((x, y, q) => {
        g.fillStyle = "#e9e4da";
        g.fillRect(x + 34, y + 21, 60, 10);
        g.fillRect(x + 32, y + 97, 64, 7);
        win(g, x + 40, y + 32, 48, 63, "#e6e2d9", q, false);
        g.fillStyle = "rgba(0,0,0,.25)";
        g.fillRect(x + 32, y + 104, 64, 4);
      }, 5);
    },
    concrete: (g) => {
      g.fillStyle = "#e9e6e0";
      g.fillRect(0, 0, N, N);
      blotches(g, N, N, 18, 100, "rgba(70,62,52,.14)", 6);
      cells((x, y, q) => {
        win(g, x + 14, y + 34, 100, 58, "#3c434b", q, true);
        g.fillStyle = "rgba(60,54,46,.12)";
        g.fillRect(x + 14, y + 99, 100, 29);
        g.fillStyle = "rgba(0,0,0,.3)";
        g.fillRect(x, y + 126, C, 2);
        g.fillRect(x, y, 2, C);
      }, 7);
    },
    glass: (g) => {
      cells((x, y, q) => {
        const lit = q();
        const f = g.createLinearGradient(x, y, x + C * 0.5, y + C);
        f.addColorStop(0, lit > 0.6 ? "#a9c6da" : "#8fb0c8");
        f.addColorStop(0.6, lit > 0.3 ? "#5f8199" : "#527189");
        f.addColorStop(1, "#46627a");
        g.fillStyle = f;
        g.fillRect(x, y, C, C);
        g.fillStyle = "#33424f";
        g.fillRect(x, y + 98, C, 30);
        g.fillStyle = "#cdd6dc";
        g.fillRect(x, y + 95, C, 4);
        for (const u of [0, 64]) g.fillRect(x + u, y, 4, C);
      }, 8);
    },
    siding: (g) => {
      g.fillStyle = "#f2efe8";
      g.fillRect(0, 0, N, N);
      for (let y = 0; y < N; y += 11) {
        g.fillStyle = "rgba(40,36,30,.26)";
        g.fillRect(0, y, N, 2);
        g.fillStyle = "rgba(255,255,255,.5)";
        g.fillRect(0, y + 2, N, 1);
      }
      blotches(g, N, N, 8, 90, "rgba(70,60,44,.1)", 9);
      cells((x, y, q) => win(g, x + 38, y + 30, 52, 64, "#ffffff", q, true), 10);
    },
    metal: (g) => {
      for (let x = 0; x < N; x += 16) {
        const f = g.createLinearGradient(x, 0, x + 16, 0);
        f.addColorStop(0, "#a9adb0");
        f.addColorStop(0.35, "#f2f4f4");
        f.addColorStop(0.7, "#d9dcdd");
        f.addColorStop(1, "#a4a8ab");
        g.fillStyle = f;
        g.fillRect(x, 0, 16, N);
      }
      blotches(g, N, N, 16, 80, "rgba(96,52,22,.2)", 11);
      cells((x, y, q) => win(g, x + 10, y + 30, 108, 30, "#5b636a", q, true), 12);
    },
  } as Record<FacadeStyle, (g: Ctx) => void>;
  /* Street level: glazed bays between stone piers, a sign board above, a low base below. */
  facadeMap.shop = (g) => {
    cells((x, y, q) => {
      const stone = 216 + q() * 14;
      g.fillStyle = `rgb(${stone},${stone - 4},${stone - 10})`;
      g.fillRect(x, y, C, C);
      g.fillStyle = "rgba(0,0,0,.28)";
      g.fillRect(x, y + 3, C, 2);
      g.fillStyle = ["#2f3b46", "#5c2f28", "#2c4a3e", "#3d3a36"][Math.floor(q() * 4)];
      g.fillRect(x + 9, y + 12, C - 18, 18);
      g.fillStyle = "#23272c";
      g.fillRect(x + 11, y + 35, C - 22, 80);
      const f = g.createLinearGradient(x, y + 35, x + 60, y + 115);
      f.addColorStop(0, "#7d98aa");
      f.addColorStop(0.5, "#41535f");
      f.addColorStop(1, "#26313a");
      g.fillStyle = f;
      g.fillRect(x + 14, y + 38, 48, 74);
      g.fillRect(x + 66, y + 38, 48, 74);
      /* Something in the window. */
      for (let i = 0; i < 7; i++) {
        g.fillStyle = `hsla(${q() * 360},28%,${38 + q() * 26}%,.75)`;
        const h = 8 + q() * 22;
        g.fillRect(x + 17 + i * 13.5, y + 111 - h, 9, h);
      }
      g.fillStyle = "rgba(30,28,26,.55)";
      g.fillRect(x, y + 121, C, 7);
    }, 13);
  };
  const lights: Record<FacadeStyle, [number, number, number, number, number]> = {
    /* x, y, w, h of the lit pane in a cell, and how many are lit. */
    brick: [40, 32, 48, 63, 0.42],
    concrete: [14, 34, 100, 58, 0.36],
    glass: [4, 0, 122, 94, 0.4],
    siding: [38, 30, 52, 64, 0.4],
    metal: [10, 30, 108, 30, 0.2],
    shop: [14, 38, 100, 74, 0.62],
  };
  const facade = {} as CitySurfaces["facade"];
  FACADE_STYLES.forEach((style, n) => {
    const map = sheet(N, N, (g) => {
      facadeMap[style](g);
      grain(g, N, N, 12, 20 + n);
    });
    /* The glow sheet covers twice as many bays and floors, so lit rooms do not line up. */
    const glow = sheet(256, 256, (g) => {
      const r = rng(40 + n * 7);
      const [x, y, w, h, share] = lights[style];
      const k = 32 / C;
      g.fillStyle = "#000";
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++) {
          if (r() > share) continue;
          const warm = r();
          const b = 0.4 + r() * 0.6;
          g.fillStyle = warm > 0.25 ? `rgb(${255 * b},${196 * b},${118 * b})` : `rgb(${190 * b},${216 * b},${240 * b})`;
          g.fillRect(i * 32 + x * k, j * 32 + y * k, w * k, h * k * (r() < 0.3 ? 0.6 : 1));
        }
    });
    glow.repeat.set(0.5, 0.5);
    facade[style] = { map, glow };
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
