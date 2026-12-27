/**
 * Wheels at the size picked in the build lab.
 *
 * One place works out how big each rim and tire is drawn, how far the bike sits off the ground
 * on them, and how much the brake, hub and sprocket shrink to fit inside a small rim. The tires
 * are drawn from those same figures, so rubber and rim always meet.
 */
import type * as THREE from "three";
import type { WheelChoice } from "../../data/builds";

type Three = typeof import("three");
const INCH = 0.0254;

/** The rim in the model file: its outer edge, its inner edge and half its width. */
export const RIM = { outer: 0.262, inner: 0.234, half: 0.034 };
/** The wheel the frame was drawn around. */
const STOCK_R = 0.3175;

export interface WheelFit {
  /** Axle to road, in metres. */
  radius: number;
  /** Half the width of the tire. */
  half: number;
  rim: number;
  rimInner: number;
  rimHalf: number;
}

/**
 * Real sizes where the frame can take them. A pocket-bike wheel is drawn a little larger, so a
 * hub still fits inside it, and a 27.5 or 29 a little smaller, so it clears the swingarm.
 */
export function wheelFit(w: WheelChoice): WheelFit {
  const real = (w.tireDiameterIn * INCH) / 2;
  const radius = real < 0.2 ? 0.2 - (0.2 - real) * 0.4 : real > STOCK_R ? STOCK_R + (real - STOCK_R) * 0.6 : real;
  const half = (w.widthIn * INCH * 1.12) / 2 + 0.004;
  /* A motorcycle tire is tall for its width; a bicycle tire is about as tall as it is wide. */
  const tall = w.id === "w19-moto" ? 0.078 : w.widthIn * INCH * 0.92;
  const rim = radius - tall;
  return { radius, half, rim, rimInner: (rim * RIM.inner) / RIM.outer, rimHalf: half * 0.7 };
}

/** Shrinks something of this size until it fits inside the rim. Never enlarges it. */
export const fitInside = (f: WheelFit, size: number): number => Math.min(1, (f.rimInner - 0.01) / size);

/** Collects triangles, with a normal per face so every block of tread has crisp edges. */
class Mesher {
  p: number[] = [];
  n: number[] = [];
  quad(a: number[], b: number[], c: number[], d: number[]) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [d[0] - a[0], d[1] - a[1], d[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    for (const q of [a, b, c, a, c, d]) {
      this.p.push(q[0], q[1], q[2]);
      this.n.push(n[0] / l, n[1] / l, n[2] / l);
    }
  }
  build(T: Three): THREE.BufferGeometry {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.p, 3));
    g.setAttribute("normal", new T.Float32BufferAttribute(this.n, 3));
    return g;
  }
}

/** A row of blocks: where on the crown (-1 to 1), how wide, how much of the pitch, how tall. */
interface Row {
  at: number;
  wide: number;
  long: number;
  tall: number;
  shift?: number;
  slant?: number;
}
const TREADS: Record<string, { pitch: number; rows: Row[] }> = {
  knobby: {
    pitch: 0.034,
    rows: [
      { at: -0.17, wide: 0.24, long: 0.5, tall: 0.0125 },
      { at: 0.17, wide: 0.24, long: 0.5, tall: 0.0125 },
      { at: -0.55, wide: 0.24, long: 0.46, tall: 0.012, shift: 0.5, slant: 0.25 },
      { at: 0.55, wide: 0.24, long: 0.46, tall: 0.012, shift: 0.5, slant: -0.25 },
      { at: -0.92, wide: 0.2, long: 0.56, tall: 0.011 },
      { at: 0.92, wide: 0.2, long: 0.56, tall: 0.011 },
    ],
  },
  dual: {
    pitch: 0.03,
    rows: [
      { at: 0, wide: 0.22, long: 1, tall: 0.0075 },
      { at: -0.42, wide: 0.34, long: 0.68, tall: 0.0068, slant: 0.35 },
      { at: 0.42, wide: 0.34, long: 0.68, tall: 0.0068, shift: 0.5, slant: -0.35 },
      { at: -0.85, wide: 0.26, long: 0.6, tall: 0.006, shift: 0.5 },
      { at: 0.85, wide: 0.26, long: 0.6, tall: 0.006 },
    ],
  },
  supermoto: {
    pitch: 0.075,
    rows: [
      { at: 0, wide: 0.26, long: 1, tall: 0.0035 },
      { at: -0.42, wide: 0.42, long: 0.84, tall: 0.0035, slant: 0.5 },
      { at: 0.42, wide: 0.42, long: 0.84, tall: 0.0035, shift: 0.5, slant: -0.5 },
    ],
  },
  slick: { pitch: 1, rows: [] },
};

/** A tire's cross-section: `s` runs from -1 (one bead) over 0 (the crown) to 1 (the other bead). */
const sectionOf = (fit: WheelFit, crown: number) => {
  const bead = fit.rim - 0.008;
  const mid = bead + (crown - bead) * 0.5;
  return (s: number): [number, number] => {
    const a = Math.abs(s);
    const side = Math.sign(s);
    if (a > 0.62) {
      /* Sidewall: from its widest point in to the rim. */
      const k = (a - 0.62) / 0.38;
      return [mid - (mid - bead) * Math.sin((k * Math.PI) / 2), side * (fit.half - (fit.half - fit.rimHalf * 0.95) * (1 - Math.cos((k * Math.PI) / 2)))];
    }
    const t = ((a / 0.62) * Math.PI) / 2;
    return [mid + (crown - mid) * Math.cos(t) ** 0.8, side * fit.half * Math.sin(t) ** 0.95];
  };
};

/** The strip down the middle of the tread, between the blocks: where dirt packs in. */
export function crownBand(T: Three, fit: WheelFit, treadId: string): THREE.BufferGeometry {
  const tall = Math.max(0, ...(TREADS[treadId] ?? TREADS.knobby).rows.map((r) => r.tall));
  /* It fills most of the gaps, and lies just on top of a tire that has none. */
  const section = sectionOf(fit, fit.radius - tall + Math.max(0.0015, tall * 0.8));
  const profile = Array.from({ length: 9 }, (_, i) => new T.Vector2(...section(-0.4 + i * 0.1)));
  return new T.LatheGeometry(profile, 60).rotateX(Math.PI / 2);
}

/**
 * A tire on its own axle (along Z). The carcass starts tucked under one edge of the rim, bulges
 * out, rounds over the crown and tucks under the other edge, so there is never a gap.
 */
export function drawTire(
  T: Three,
  fit: WheelFit,
  treadId: string,
  rubber: THREE.Material,
  tread: THREE.Material,
  high: boolean,
  track: (g: THREE.BufferGeometry) => void,
): THREE.Group {
  const { pitch, rows } = TREADS[treadId] ?? TREADS.knobby;
  const tall = Math.max(0, ...rows.map((r) => r.tall));
  const crown = fit.radius - tall;
  const section = sectionOf(fit, crown);
  const group = new T.Group();
  group.name = "ub_tire";
  group.userData.fit = fit;
  group.userData.tread = treadId;
  group.userData.part = "wheels";
  const add = (geo: THREE.BufferGeometry, m: THREE.Material) => {
    track(geo);
    const mesh = new T.Mesh(geo, m);
    mesh.userData.part = "wheels";
    group.add(mesh);
  };

  const across = high ? 22 : 14;
  const profile = Array.from({ length: across + 1 }, (_, i) => {
    const [r, z] = section((i / across) * 2 - 1);
    return new T.Vector2(r, z);
  });
  add(new T.LatheGeometry(profile, high ? 72 : 40).rotateX(Math.PI / 2), rubber);

  if (rows.length) {
    const round = Math.round((2 * Math.PI * fit.radius) / pitch);
    const step = (2 * Math.PI) / round;
    const out = new Mesher();
    /** The spot `up` above the rubber at a place on the crown and an angle round the wheel. */
    const spot = (s: number, a: number, up: number): number[] => {
      const [r, z] = section(s);
      const [r2, z2] = section(s + 0.02);
      const [r1, z1] = section(s - 0.02);
      const l = Math.hypot(r2 - r1, z2 - z1) || 1;
      const R = r + ((z2 - z1) / l) * up;
      /* Rotating the lathe turned its axis over, so the blocks use the same handed frame. */
      return [Math.cos(a) * R, Math.sin(a) * R, z - ((r2 - r1) / l) * up];
    };
    for (let i = 0; i < round; i++) {
      for (const row of rows) {
        const c = row.at * 0.56;
        const w = (row.wide * 0.56) / 2;
        const a0 = (i + (row.shift ?? 0)) * step;
        const half = (row.long * step) / 2;
        const lean = (row.slant ?? 0) * step * 0.5;
        /* Solid ribs keep their full length; blocks taper a little towards the top. */
        const cut = row.long < 1 ? 0.84 : 1;
        const corner = (sx: number, sa: number, up: number, k: number) => spot(c + w * sx * k, a0 + half * sa * k + lean * sx, up);
        const low = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => corner(x, y, -0.002, 1));
        const top = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => corner(x, y, row.tall, cut));
        out.quad(top[3], top[2], top[1], top[0]);
        for (let e = 0; e < 4; e++) {
          if (row.long >= 1 && e % 2 === 0) continue;
          const f = (e + 1) % 4;
          out.quad(top[e], top[f], low[f], low[e]);
        }
      }
    }
    add(out.build(T), tread);
  }
  return group;
}
