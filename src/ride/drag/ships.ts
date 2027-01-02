import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Three = typeof import("three");

export interface Ship {
  g: THREE.Group;
  len: number;
  beam: number;
}

const BOXES = [0xa8402c, 0x2c5d8a, 0xc9812c, 0x5f7550, 0x8d9297, 0x8f3650, 0x2f7f86, 0xd9d6cc];
const [WHITE, STEEL, RED, DARK, ORANGE, DECK] = [0xe9edf0, 0x9aa3aa, 0x8c3527, 0x20272e, 0xe8631c, 0x6d4a3c];

/**
 * The big ships that cross far out past the surf: a loaded container ship and a ferry. Every solid
 * part of one is joined into a single mesh with its colors in the corners, so a ship with hundreds of
 * parts is still four draws: the ship, its windows, its lamps and its wake. The bow points along -z, and
 * the water is at y 0.
 */
export function createShips(T: Three, own: <X extends { dispose(): void }>(x: X) => X, rand: () => number) {
  const canvas = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    [cv.width, cv.height] = [w, h];
    const g = cv.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  /* Eight cabin windows by two decks, some of them dark. */
  const winTex = canvas(128, 64, (g) => {
    g.fillStyle = "#26323c";
    g.fillRect(0, 0, 128, 64);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 8; i++) {
        g.fillStyle = (i * 3 + j * 5) % 7 === 0 ? "#3a4853" : (i + j) % 2 ? "#ffe1a0" : "#ffd180";
        g.fillRect(3 + i * 16, 8 + j * 32, 10, 15);
      }
  });
  const wakeTex = canvas(64, 128, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 128);
    for (const [at, c] of [[0, "rgba(255,255,255,.85)"], [0.25, "rgba(235,246,252,.5)"], [1, "rgba(235,246,252,0)"]] as const) fade.addColorStop(at, c);
    g.fillStyle = fade;
    g.beginPath();
    for (const [x, y] of [[26, 0], [38, 0], [62, 128], [2, 128]]) g.lineTo(x, y);
    g.fill();
  });
  const bodyMat = own(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
  const winMat = own(new T.MeshBasicMaterial({ map: winTex }));
  const lampMat = own(new T.MeshBasicMaterial());
  const wakeMat = own(new T.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide }));
  const wakeGeo = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));

  const yard = () => {
    const body: THREE.BufferGeometry[] = [];
    const panes: THREE.BufferGeometry[] = [];
    const lamps: THREE.BufferGeometry[] = [];
    const tint = new T.Color();
    const add = (made: THREE.BufferGeometry, color: number) => {
      const geo = made.index ? made.toNonIndexed() : made;
      if (geo !== made) made.dispose();
      geo.deleteAttribute("uv");
      const n = geo.getAttribute("position").count;
      tint.setHex(color);
      geo.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [tint.r, tint.g, tint.b][i % 3]), 3));
      body.push(geo);
    };
    const box = (color: number, x: number, y: number, z: number, w: number, h: number, l: number) => add(new T.BoxGeometry(w, h, l).translate(x, y, z), color);
    const pole = (color: number, x: number, y: number, z: number, r: number, h: number) => add(new T.CylinderGeometry(r, r, h, 6).translate(x, y, z), color);
    /** A row of windows, `w` wide, facing out along x or z. */
    const windows = (side: "x" | "z", dir: 1 | -1, x: number, y: number, z: number, w: number, h: number) => {
      const geo = new T.PlaneGeometry(w, h);
      const uv = geo.getAttribute("uv");
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 14, uv.getY(i) * Math.max(0.5, Math.round(h / 2.8) / 2));
      geo.rotateY(side === "x" ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI);
      panes.push(geo.translate(x, y, z));
    };
    const lamp = (x: number, y: number, z: number, r = 0.55) => lamps.push(new T.SphereGeometry(r, 6, 4).translate(x, y, z));
    /** A railing round a deck: posts and two wires. */
    const rail = (y: number, w: number, from: number, to: number) => {
      for (const s of [-1, 1]) {
        for (const up of [0.55, 1.1]) box(WHITE, (s * w) / 2, y + up, (from + to) / 2, 0.09, 0.09, to - from);
        for (let z = from; z <= to; z += 3) box(WHITE, (s * w) / 2, y + 0.55, z, 0.09, 1.1, 0.09);
      }
    };
    const lifeboat = (x: number, y: number, z: number) => {
      add(new T.SphereGeometry(1, 10, 6).scale(1.1, 1.05, 3.4).translate(x, y, z), ORANGE);
      for (const s of [-2, 2]) box(WHITE, x - Math.sign(x) * 0.7, y + 1.2, z + s, 2, 0.25, 0.25);
    };
    /** A real hull: fine at the bow and flared above the water, full amidships, tucked in under the stern. */
    const hull = (len: number, beam: number, deck: number, color: number, band: number) => {
      const N = 30;
      const ease = (t: number) => Math.sin((Math.min(1, Math.max(0, t)) * Math.PI) / 2);
      const wide = (z: number, flare: number) => (beam / 2) * ease((z + len / 2) / (len * (0.3 - 0.12 * flare))) ** (1.15 - 0.45 * flare) * (1 - 0.16 * (1 - flare) * Math.max(0, (z / len - 0.3) / 0.2));
      const top = (z: number) => deck + 3.2 * Math.max(0, -z / len - 0.24) * 3.2;
      /* Red below the load line, a thin white line, then the hull's own color up to the deck. */
      const strips: [(z: number) => number, (z: number) => number, number][] = [
        [() => -3, () => 1.1, RED],
        [() => 1.1, () => 1.5, WHITE],
        [() => 1.5, (z) => top(z) - 1.3, color],
        [(z) => top(z) - 1.3, top, band],
      ];
      const at = (i: number) => -len / 2 + (i / N) ** 1.35 * len;
      const point = (z: number, y: number, s: number): number[] => {
        const up = Math.min(1, Math.max(0, y / deck));
        /* The stem rakes forward over the water. */
        const rake = 7 * up * Math.max(0, 1 - (z + len / 2) / 22);
        return [s * wide(z, up), y, z - rake];
      };
      for (const [lo, hi, c] of strips) {
        const p: number[] = [];
        for (let i = 0; i < N; i++)
          for (const s of [-1, 1]) {
            const [a, b] = [at(i), at(i + 1)];
            const q = [point(a, lo(a), s), point(b, lo(b), s), point(b, hi(b), s), point(a, hi(a), s)];
            if (s < 0) q.reverse();
            /* Wound so the outside faces out. */
            p.push(...q[0], ...q[2], ...q[1], ...q[0], ...q[3], ...q[2]);
          }
        const z = len / 2;
        const [a, b, d, e] = [point(z, lo(z), -1), point(z, lo(z), 1), point(z, hi(z), 1), point(z, hi(z), -1)];
        p.push(...a, ...b, ...d, ...a, ...d, ...e);
        const geo = new T.BufferGeometry();
        geo.setAttribute("position", new T.Float32BufferAttribute(p, 3));
        geo.computeVertexNormals();
        add(geo, c);
      }
      const lid: number[] = [];
      for (let i = 0; i < N; i++) {
        const [a, b] = [at(i), at(i + 1)];
        const [l, r, r2, l2] = [point(a, top(a) - 0.9, -1), point(a, top(a) - 0.9, 1), point(b, top(b) - 0.9, 1), point(b, top(b) - 0.9, -1)];
        lid.push(...l, ...l2, ...r2, ...l, ...r2, ...r);
      }
      const geo = new T.BufferGeometry();
      geo.setAttribute("position", new T.Float32BufferAttribute(lid, 3));
      geo.computeVertexNormals();
      add(geo, DECK);
      /* Anchors, and the mast light on the bow. */
      for (const s of [-1, 1]) box(DARK, s * beam * 0.27, deck - 1.6, -len / 2 + 6, 1, 2, 1.2);
      pole(WHITE, 0, top(-len / 2) + 3, -len / 2 + 2, 0.18, 7);
      lamp(0, top(-len / 2) + 6.8, -len / 2 + 2);
    };
    const finish = (len: number, beam: number): Ship => {
      const g = new T.Group();
      for (const [parts, mat] of [[body, bodyMat], [panes, winMat], [lamps, lampMat]] as const) {
        const geo = mergeGeometries(parts as THREE.BufferGeometry[], false);
        for (const p of parts) p.dispose();
        if (!geo) continue;
        const m = new T.Mesh(own(geo), mat);
        m.userData.noShade = true;
        g.add(m);
      }
      const wake = new T.Mesh(wakeGeo, wakeMat);
      wake.position.set(0, 0.08, len * 0.95);
      wake.scale.set(beam * 1.7, 1, len * 1.1);
      wake.userData.noShade = true;
      wake.renderOrder = 1;
      g.add(wake);
      return { g, len, beam };
    };
    return { box, pole, windows, lamp, rail, lifeboat, hull, finish };
  };

  /** Dark hull, containers stacked to the bridge windows, and the house and funnel near the stern. */
  const container = (): Ship => {
    const [len, beam, deck] = [150, 23, 10];
    const y = yard();
    y.hull(len, beam, deck, 0x22384c, 0x22384c);
    /* Bays of boxes, six meters apart end to end, uneven on top the way a real load is. */
    const [W, H, L] = [2.5, 2.6, 12.2];
    for (let bay = 0; bay < 8; bay++) {
      const z = -56 + bay * 13.4;
      const across = bay === 0 ? 5 : bay === 1 ? 7 : 8;
      const tall = bay === 0 ? 2 : bay === 1 ? 3 : 4;
      y.box(DARK, 0, deck + 0.1, z, across * W, 1, L);
      for (let i = 0; i < across; i++) {
        const high = Math.max(1, tall - Math.floor(rand() * 2.4));
        for (let k = 0; k < high; k++) {
          const x = (i - (across - 1) / 2) * (W + 0.1);
          const c = BOXES[Math.floor(rand() * BOXES.length)];
          const cy = deck + 0.6 + (k + 0.5) * H;
          y.box(c, x, cy, z, W, H - 0.12, L);
          /* Ribs down the sides that can be seen. */
          if (i === 0 || i === across - 1) for (let r = -2; r <= 2; r++) y.box(c, x + Math.sign(x) * (W / 2), cy, z + r * 2.4, 0.18, H - 0.3, 0.5);
        }
      }
      /* The steel frame between two bays. */
      for (const s of [-1, 1]) y.box(STEEL, s * (across * W * 0.5 + 0.2), deck + 4.5, z + 6.7, 0.5, 9, 0.5);
      y.box(STEEL, 0, deck + 9, z + 6.7, across * W, 0.5, 0.5);
    }
    /* The house: five decks, each with a walkway, and the bridge across the whole ship. */
    for (let k = 0; k < 5; k++) {
      const cy = deck + 1.5 + k * 3;
      y.box(WHITE, 0, cy, 56, beam * 0.78, 2.9, 11);
      y.box(STEEL, 0, cy + 1.45, 56, beam * 0.84, 0.2, 12.4);
      y.rail(cy + 1.5, beam * 0.84, 50, 62);
      for (const s of [-1, 1] as const) y.windows("x", s, s * beam * 0.392, cy, 56, 9.5, 1.5);
      y.windows("z", -1, 0, cy, 50.45, beam * 0.7, 1.5);
    }
    y.box(WHITE, 0, deck + 18, 54, beam * 1.02, 2.9, 6);
    y.windows("z", -1, 0, deck + 18.3, 50.95, beam * 0.98, 1.5);
    for (const s of [-1, 1] as const) y.windows("x", s, s * beam * 0.512, deck + 18.3, 54, 5, 1.5);
    y.box(WHITE, 0, deck + 19.7, 54, beam * 1.05, 0.4, 7);
    /* Radar mast. */
    y.pole(WHITE, 0, deck + 23.5, 54, 0.3, 8);
    y.box(WHITE, 0, deck + 24, 54, 5, 0.25, 0.25);
    y.box(WHITE, 0, deck + 26, 53.6, 4, 0.5, 0.4);
    y.lamp(0, deck + 27.9, 54, 0.8);
    /* Funnel with its stripe and pipes. */
    y.box(0x22384c, 0, deck + 9, 66, 6, 17, 6);
    y.box(ORANGE, 0, deck + 14, 66, 6.1, 2.4, 6.1);
    for (const x of [-1.5, 0, 1.5]) y.pole(DARK, x, deck + 18.5, 66.5, 0.5, 3);
    for (const s of [-1, 1]) y.lifeboat(s * beam * 0.46, deck + 5.5, 57);
    y.rail(deck - 0.9, beam * 0.9, 63, 74);
    return y.finish(len, beam);
  };

  /** White, with three decks of windows, boats hung along the sides and two funnels. */
  const ferry = (): Ship => {
    const [len, beam, deck] = [104, 18, 8];
    const y = yard();
    y.hull(len, beam, deck, WHITE, 0x1f5578);
    /* Each deck is shorter and narrower than the one under it, with its own railing. */
    const decks: [number, number, number][] = [[-30, 46, 0.92], [-25, 42, 0.86], [-19, 34, 0.78]];
    decks.forEach(([from, to, k], i) => {
      const cy = deck + 1.2 + i * 3.1;
      const [mid, long] = [(from + to) / 2, to - from];
      y.box(WHITE, 0, cy, mid, beam * k, 3, long);
      y.box(i === 1 ? 0x1f5578 : STEEL, 0, cy + 1.5, mid, beam * (k + 0.05), 0.22, long + 2.5);
      y.rail(cy + 1.6, beam * (k + 0.04), from - 1, to + 1);
      for (const s of [-1, 1] as const) y.windows("x", s, (s * beam * k) / 2 + s * 0.06, cy + 0.1, mid, long - 4, 1.5);
      y.windows("z", -1, 0, cy + 0.1, from - 0.06, beam * k - 2, 1.5);
      y.windows("z", 1, 0, cy + 0.1, to + 0.06, beam * k - 2, 1.5);
    });
    /* Portholes low down in the hull. */
    for (const s of [-1, 1]) for (let z = -18; z < 44; z += 3.2) y.box(DARK, s * beam * 0.497, 4.6, z, 0.25, 0.8, 0.8);
    /* The bridge, with wings out over the water. */
    y.box(WHITE, 0, deck + 10.6, -14, beam * 0.66, 2.9, 8);
    y.box(WHITE, 0, deck + 10, -15, beam * 1.04, 1.4, 2.6);
    y.windows("z", -1, 0, deck + 10.9, -18.06, beam * 0.62, 1.5);
    for (const s of [-1, 1] as const) y.windows("x", s, s * beam * 0.336, deck + 10.9, -14, 7, 1.5);
    y.box(STEEL, 0, deck + 12.2, -14, beam * 0.7, 0.3, 9);
    y.pole(WHITE, 0, deck + 16, -12, 0.28, 8);
    y.box(WHITE, 0, deck + 17, -12.3, 4, 0.45, 0.4);
    y.box(WHITE, 0, deck + 15.4, -12, 5, 0.2, 0.2);
    y.lamp(0, deck + 20.4, -12, 0.75);
    for (const x of [-3.2, 3.2]) {
      y.box(0x1f5578, x, deck + 12.5, 18, 2.8, 7, 5);
      y.box(ORANGE, x, deck + 14.4, 18, 2.9, 1.4, 5.1);
      y.pole(DARK, x, deck + 16.6, 18.5, 0.6, 1.6);
    }
    for (const s of [-1, 1]) for (const z of [-8, 2, 12, 22]) y.lifeboat(s * beam * 0.5, deck + 6, z);
    /* Benches on the open deck, and a string of deck lights. */
    for (let z = 24; z < 33; z += 2.6) y.box(0x9a6b3d, 0, deck + 9.6, z, 8, 0.7, 0.7);
    for (let z = -24; z <= 44; z += 8) for (const s of [-1, 1]) y.lamp(s * beam * 0.47, deck + 2.5, z, 0.22);
    y.rail(deck - 0.9, beam * 0.86, 46, 51);
    return y.finish(len, beam);
  };

  return {
    container,
    ferry,
    set(day: boolean) {
      /* Cabin windows glow at night and sit dark by day. */
      winMat.color.setHex(day ? 0x6f8794 : 0xffffff);
      lampMat.color.setHex(day ? 0xb9c4cb : 0xffe6a8);
    },
  };
}
