import type * as THREE from "three";

type Three = typeof import("three");
/** Rubber on three kinds of ground, then the scratches hard parts leave on pavement: bare metal and the plastic fender. */
export type SkidGround = "road" | "dirt" | "grass" | "peg" | "fender";

/** Pieces kept before the oldest are laid over, and how many ahead of the newest fade away. */
const PIECES = 560;
const FADING = 60;
const LIFT = 0.035;
/** Metres of trail one length of the texture covers. */
const REPEAT = 1.1;
/** Color, how solid it is at full strength, and half the width of a mark laid in a straight line. */
const TONE: Record<SkidGround, { color: [number, number, number]; alpha: number; half: number }> = {
  road: { color: [0.014, 0.013, 0.014], alpha: 0.97, half: 0.05 },
  dirt: { color: [0.44, 0.235, 0.032], alpha: 0.95, half: 0.085 },
  grass: { color: [0.15, 0.078, 0.026], alpha: 0.95, half: 0.075 },
  /* A footpeg or pedal cuts a thin white line. The fender is softer and wider, and rubs off gray. */
  peg: { color: [0.86, 0.86, 0.84], alpha: 0.9, half: 0.014 },
  fender: { color: [0.075, 0.08, 0.09], alpha: 0.85, half: 0.026 },
};
/** Where each row of rubber touches, from one edge of the tire to the other. A locked wheel drags the same rows all the way. */
const ROWS: Record<string, [number, number][]> = {
  knobby: [[0, 0.17], [0.28, 0.46], [0.54, 0.72], [0.83, 1]],
  dual: [[0, 0.27], [0.34, 0.66], [0.73, 1]],
  supermoto: [[0, 0.46], [0.54, 1]],
  slick: [[0, 1]],
};
const rowsOf = (treadId: string) => ROWS[Object.keys(ROWS).find((k) => treadId.includes(k)) ?? "dual"];

/** Three strips side by side: rubber on the road, a groove pushed into sand, and torn-up grass. */
function paint(T: Three, treadId: string): THREE.DataTexture {
  const [strip, tall] = [64, 256];
  const px = new Uint8Array(strip * 3 * tall * 4);
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  /* Streaks run the whole length, so what changes across the tire stays put along it. */
  const streak = Array.from({ length: strip * 3 }, () => rand());
  const wander = (y: number, k: number) => Math.sin((y / tall) * Math.PI * 2 * k + k * 1.7);
  const rows = rowsOf(treadId);
  for (let y = 0; y < tall; y++) {
    for (let x = 0; x < strip * 3; x++) {
      const kind = Math.floor(x / strip);
      /* Across the tire, -1 to 1, with a clear margin so the strips never bleed into each other. */
      const u = (((x % strip) + 0.5) / strip) * 2.3 - 1.15;
      const at = (u + 1) / 2;
      let [lum, a] = [1, 0];
      if (kind === 0) {
        const hit = rows.some(([from, to]) => at >= from && at <= to);
        /* Braking loads the shoulders of the tire. The road's own grain shows through the rubber. */
        const edge = 0.72 + 0.28 * Math.min(1, Math.abs(u) * 1.25);
        a = Math.abs(u) > 1 ? 0 : (hit ? edge * (0.68 + streak[x] * 0.32) : 0.34) * (rand() < 0.14 ? 0.5 : 0.84 + rand() * 0.16);
      } else if (kind === 1) {
        /* Sand is pushed out of the middle and piles up in a soft bank on either side. */
        const rim = 0.86 + 0.09 * wander(y, 3) + 0.05 * wander(y, 7);
        const bank = Math.min(1, Math.max(0, (Math.abs(u) - 0.52) / 0.2));
        lum = 0.5 + streak[x] * 0.14 + bank * 0.42 - rand() * 0.06;
        a = Math.min(1, Math.max(0, (rim - Math.abs(u)) / 0.16)) * (1 - bank * 0.3);
      } else {
        const rim = 0.78 + 0.16 * wander(y, 4) + 0.12 * wander(y, 9);
        lum = 0.55 + rand() * 0.45;
        a = Math.min(1, Math.max(0, (rim - Math.abs(u)) / 0.22)) * (rand() < 0.14 ? 0.25 : 1);
      }
      px.set([lum * 255, lum * 255, lum * 255, a * 255], (y * strip * 3 + x) * 4);
    }
  }
  const tex = new T.DataTexture(px, strip * 3, tall);
  tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface SkidTrail {
  /** Lay the mark on to here. `slide` is how far sideways the bike points; `strength` 0 to 1 how hard the tire drags. */
  add(x: number, z: number, hint: number, slide: number, strength: number, ground: SkidGround, wet: boolean): void;
  /** The tire let go: the mark thins out and ends. */
  lift(): void;
  /** Forget where the last mark ended, after the bike is moved. */
  cut(): void;
  readonly count: number;
  dispose(): void;
}

/** One ribbon through every spot the rear tire dragged over, each piece starting on the edge the last one ended on. */
export function createSkidTrail(T: Three, scene: THREE.Scene, heightAt: (x: number, z: number, hint: number) => number, treadId: string, /** For a peg or the fender instead of a tire. */ thin = false): SkidTrail {
  const pos = new Float32Array(PIECES * 18);
  const up = new Float32Array(PIECES * 18).map((_, i) => (i % 3 === 1 ? 1 : 0));
  const col = new Float32Array(PIECES * 24);
  const uv = new Float32Array(PIECES * 12);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(pos, 3));
  geo.setAttribute("normal", new T.BufferAttribute(up, 3));
  geo.setAttribute("color", new T.BufferAttribute(col, 4));
  geo.setAttribute("uv", new T.BufferAttribute(uv, 2));
  geo.setDrawRange(0, 0);
  const map = paint(T, treadId);
  const mat = new T.MeshLambertMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new T.Mesh(geo, mat);
  mesh.name = "skid-trail";
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.visible = false;
  scene.add(mesh);

  let [cursor, used, open, run] = [0, 0, false, 0];
  const end = { x: 0, z: 0, L: [0, 0, 0], R: [0, 0, 0], a: 0, v: 0, dx: 0, dz: 0, hint: 0, half: 0.05, ground: "road" as SkidGround };

  const lay = (x: number, z: number, hint: number, half: number, alpha: number, ground: SkidGround, len: number): void => {
    const y = heightAt(x, z, hint) + LIFT;
    const [nx, nz] = [(-(z - end.z) / len) * half, ((x - end.x) / len) * half];
    /* A mark must not climb a wall: at a sheer edge keep the tire's own height. */
    const side = (k: number) => {
      const h = heightAt(x + nx * k, z + nz * k, hint) + LIFT;
      return [x + nx * k, Math.abs(h - y) > 0.3 ? y : h, z + nz * k];
    };
    const [L, R] = [side(-1), side(1)];
    /* The first piece opens as wide as it goes on, so a mark never starts as a spike. */
    if (!run) for (const [k, to] of [[-1, end.L], [1, end.R]] as const) to.splice(0, 3, end.x + nx * k, end.L[1], end.z + nz * k);
    pos.set([...end.L, ...end.R, ...R, ...end.L, ...R, ...L], cursor * 18);
    const c = TONE[ground].color;
    [end.a, end.a, alpha, end.a, alpha, alpha].forEach((a, k) => col.set([c[0], c[1], c[2], a], cursor * 24 + k * 4));
    const lane = Math.max(0, ["road", "dirt", "grass"].indexOf(ground));
    const [u0, u1] = [(lane + 0.02) / 3, (lane + 0.98) / 3];
    const v = end.v + len / REPEAT;
    uv.set([u0, end.v, u1, end.v, u1, v, u0, end.v, u1, v, u0, v], cursor * 12);
    Object.assign(end, { dx: (x - end.x) / len, dz: (z - end.z) / len, x, z, L, R, a: alpha, v, hint, ground });
    run += len;
    cursor = (cursor + 1) % PIECES;
    used = Math.min(PIECES, used + 1);
    /* The oldest marks wear away instead of vanishing. */
    if (used === PIECES) for (let i = 0; i < FADING * 6; i++) col[((cursor * 6 + i) % (PIECES * 6)) * 4 + 3] *= 0.94;
    mesh.visible = true;
    geo.setDrawRange(0, used * 6);
    for (const key of ["position", "color", "uv"]) (geo.getAttribute(key) as THREE.BufferAttribute).needsUpdate = true;
  };

  return {
    add(x, z, hint, slide, strength, ground, wet) {
      const len = Math.hypot(x - end.x, z - end.z);
      if (!open || len > 2.5) {
        const y = heightAt(x, z, hint) + LIFT;
        Object.assign(end, { x, z, L: [x, y, z], R: [x, y, z], a: 0, v: Math.random(), hint, ground });
        [open, run] = [true, 0];
        return;
      }
      if (len < 0.1) return;
      const tone = TONE[ground];
      /* Rubber darkens as the tire heats up over the first metres. A wet road hardly marks. */
      const heat = ground === "road" ? Math.min(1, 0.6 + run / 4) * (wet ? 0.4 : 1) : Math.min(1, 0.6 + run / 1.5);
      /* Sideways, the long side of the contact patch does the wiping. */
      const half = (tone.half + 0.1 * Math.abs(Math.sin(slide))) * (thin && tone.half > 0.04 ? 0.35 : 1);
      end.half = half;
      lay(x, z, hint, half, tone.alpha * heat * Math.min(1, 0.4 + strength * 0.6), ground, len);
    },
    lift() {
      if (open && run > 0.2) {
        const out = 0.45;
        lay(end.x + end.dx * out, end.z + end.dz * out, end.hint, end.half, 0, end.ground, out);
      }
      open = false;
    },
    cut() {
      open = false;
    },
    get count() {
      return used;
    },
    dispose() {
      scene.remove(mesh);
      geo.dispose();
      map.dispose();
      mat.dispose();
    },
  };
}
