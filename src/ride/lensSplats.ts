/**
 * What lands on the view in first person: water beads, mud and sand. Each mark is out of focus, the way
 * dirt on a visor is when you look past it. The softness is painted into the mark itself at full size, so
 * it stays smooth on a sharp screen. Blurring the finished layer instead looks like a small picture blown up.
 */
type Kind = "water" | "mud" | "sand";
interface Splat {
  x: number;
  y: number;
  /** Half its width on a screen 900 across. */
  r: number;
  kind: Kind;
  pic: number;
  turn: number;
  thick: number;
  life: number;
  max: number;
  run: number;
}
const MOST = 150;
const SIDE = 192;
const SHAPES = 5;
const TONES: Record<Exclude<Kind, "water">, [number, number, number]> = { mud: [84, 64, 44], sand: [196, 166, 116] };
const ease = (a: number, b: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One mark: a few round drops run together, with a soft edge and light from above. */
function paint(kind: Kind): HTMLCanvasElement {
  const cv = document.createElement("canvas");
  cv.width = cv.height = SIDE;
  const g = cv.getContext("2d");
  if (!g) return cv;
  const wet = kind === "water";
  const drops: [number, number, number][] = [[0, 0, 0.36 + Math.random() * 0.06]];
  for (let i = 0, n = wet ? 2 : 4; i < n; i++) {
    const a = Math.random() * 6.283;
    const d = wet ? 0.1 + Math.random() * 0.12 : 0.18 + Math.random() * 0.4;
    drops.push([Math.cos(a) * d, Math.sin(a) * d, wet ? 0.2 + Math.random() * 0.1 : 0.3 - d * 0.28 + Math.random() * 0.06]);
  }
  const field = (x: number, y: number) => {
    let f = 0;
    for (const [dx, dy, r] of drops) {
      const d = ((x - dx) ** 2 + (y - dy) ** 2) / (r * r);
      f += wet ? 1 / (d + 0.01) : Math.exp(-d * 1.1);
    }
    return f;
  };
  const img = g.createImageData(SIDE, SIDE);
  const tone = wet ? null : TONES[kind];
  const shade = 0.88 + Math.random() * 0.24;
  for (let j = 0, k = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++, k += 4) {
      const x = (i / (SIDE - 1)) * 2 - 1;
      const y = (j / (SIDE - 1)) * 2 - 1;
      const f = field(x, y);
      /* Nothing may reach the edge of the picture, or it shows as a straight cut. */
      const inside = 1 - ease(0.55, 0.98, Math.hypot(x, y));
      const body = wet ? ease(0.5, 2.1, f) * inside : ease(0.02, 1, f) * inside;
      if (tone) {
        const lit = shade * (1 + (-y * 0.5 - x * 0.25) * 0.35);
        for (let c = 0; c < 3; c++) img.data[k + c] = Math.min(255, tone[c] * lit);
        img.data[k + 3] = 240 * body;
      } else {
        /* A bead bends the view: dark under its top edge, bright along the bottom, a glint up top. */
        const rim = body * (1 - ease(1.2, 5, f));
        const glint = Math.exp(-((x + 0.13) ** 2 + (y + 0.16) ** 2) / 0.009);
        const up = ease(-0.3, 0.3, y);
        const v = 120 + 125 * up + 80 * glint;
        img.data[k] = Math.min(255, v * 0.93);
        img.data[k + 1] = Math.min(255, v * 0.98);
        img.data[k + 2] = Math.min(255, v + 8);
        img.data[k + 3] = 255 * Math.min(0.92, body * 0.13 + rim * 0.42 + glint * 0.75 * body);
      }
    }
  g.putImageData(img, 0, 0);
  return cv;
}

export function createLensSplats() {
  const pics = {} as Record<Kind, HTMLCanvasElement[]>;
  for (const kind of ["water", "mud", "sand"] as const) pics[kind] = Array.from({ length: SHAPES }, () => paint(kind));
  const on: Splat[] = [];
  return {
    add(ground: string, n = 1) {
      const kind: Kind | null = ground === "water" ? "water" : ground === "dirt" ? (Math.random() < 0.3 ? "mud" : "sand") : ground === "grass" ? "mud" : null;
      if (!kind) return;
      for (let i = 0; i < n; i++) {
        if (on.length >= MOST) on.shift();
        /* Mostly fine specks, now and then a big faint one that is far out of focus. */
        const big = Math.random() < 0.12;
        const wet = kind === "water";
        on.push({
          /* Mostly on the lower half, where the wheels throw it from. */
          x: Math.random(),
          y: Math.random() ** 0.7 * 0.96,
          r: big ? 30 + Math.random() * 28 : wet ? 9 + Math.random() * 18 : 5 + Math.random() ** 2 * 18,
          kind,
          pic: Math.floor(Math.random() * SHAPES),
          turn: wet ? 0 : Math.random() * 6.283,
          thick: big ? 0.35 : 0.65 + Math.random() * 0.35,
          life: 0,
          max: wet ? 5 + Math.random() * 5 : 8 + Math.random() * 6,
          run: wet ? 0.006 + Math.random() * 0.012 : Math.random() * 0.002,
        });
      }
    },
    /** One dot for each dot of the screen. Left alone, a canvas is 300 by 150 and gets stretched over the lot. */
    fit(cv: HTMLCanvasElement | null) {
      if (!cv?.clientWidth) return;
      const fine = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(cv.clientWidth * fine);
      cv.height = Math.round(cv.clientHeight * fine);
    },
    /** Redraws the view once a frame while there is something on it. `wind` above 1 strips it faster. */
    draw(cv: HTMLCanvasElement | null, dt: number, show: boolean, wind: number) {
      const g = cv?.getContext("2d");
      if (!cv || !g) return;
      if (!show || !on.length) {
        if (cv.dataset.on !== "0") {
          on.length = 0;
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.clearRect(0, 0, cv.width, cv.height);
          cv.dataset.on = "0";
        }
        return;
      }
      if (cv.dataset.on !== "1") {
        cv.dataset.on = "1";
        this.fit(cv);
      }
      const { width: w, height: h } = cv;
      if (w < 2 || h < 2) return;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      g.imageSmoothingQuality = "high";
      const step = Number.isFinite(dt) ? Math.min(0.1, dt) : 0;
      const unit = Math.min(w, h) / 900;
      for (let i = on.length - 1; i >= 0; i--) {
        const s = on[i];
        s.life += step * wind;
        if (s.life >= s.max) {
          on.splice(i, 1);
          continue;
        }
        s.y += s.run * step;
        const age = s.life / s.max;
        /* It holds for most of its life, then dries. */
        g.globalAlpha = s.thick * Math.min(1, s.life * 12) * (1 - ease(0.72, 1, age));
        /* The mark fills about half of its picture. */
        const r = s.r * unit * 2 * (1 - (s.kind === "water" ? 0.2 : 0.08) * age);
        const c = Math.cos(s.turn);
        const d = Math.sin(s.turn);
        g.setTransform(c, d, -d, c, s.x * w, s.y * h);
        g.drawImage(pics[s.kind][s.pic], -r, -r, r * 2, r * 2);
      }
      g.globalAlpha = 1;
    },
  };
}
