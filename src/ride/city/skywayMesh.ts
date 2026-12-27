import { terrainHeight } from "./layout";
import { NEON, type DowntownKit } from "./downtown";
import { ARCH, BRIDGE, COLUMNS, CROSS_Y, DECKS, PARAPET, RAMP_FEET, edgeOpen, type Deck } from "./skyway";

/** The raised roads as they are drawn: decks, parapets, columns, the cable-stayed bridge and the arch. */
export function buildSkyway(k: DowntownKit): void {
  const { mats: m } = k;
  const tint = (d: Deck) => (d.id === "ring" ? 0x23e6ff : d.id.startsWith("corkscrew") ? 0xffb11f : d.id.includes("ramp") || d.id.startsWith("downtown") ? 0x3dffa2 : 0xff2f8e);
  DECKS.forEach((d, di) => {
    const lift = 0.035 + (di % 6) * 0.005;
    const main = d.halfW > 6;
    k.road(d.pts, d.halfW, m.road, lift);
    const n = d.pts.length - 1;
    const seg = Array.from({ length: n }, (_, i) => {
      const [a, b] = [d.pts[i], d.pts[i + 1]];
      const flat = Math.hypot(b.x - a.x, b.z - a.z);
      return { a, b, flat, yaw: Math.atan2(-(b.z - a.z), b.x - a.x), pitch: Math.atan2(b.y - a.y, flat) };
    });
    /** Joins straight stretches into one long piece. `side` is metres off the centre line. */
    const run = (from: (i: number) => boolean, put: (len: number, x: number, y: number, z: number, yaw: number, pitch: number) => void, side = 0) => {
      for (let i = 0; i < n; i++) {
        if (!from(i)) continue;
        let j = i;
        while (j + 1 < n && j - i < 11 && from(j + 1) && Math.abs(seg[j + 1].yaw - seg[i].yaw) < 1e-4 && Math.abs(seg[j + 1].pitch - seg[i].pitch) < 1e-4) j++;
        const [a, b, yaw] = [seg[i].a, seg[j].b, seg[i].yaw];
        put(Math.hypot(b.x - a.x, b.z - a.z) / Math.cos(seg[i].pitch) + (d.pts.length > 3 ? 0.16 : 0), (a.x + b.x) / 2 + Math.sin(yaw) * side, (a.y + b.y) / 2, (a.z + b.z) / 2 + Math.cos(yaw) * side, yaw, seg[i].pitch);
        i = j;
      }
    };
    run((i) => seg[i].a.y > 0.8, (len, x, y, z, yaw, pitch) => k.box(m.slab, len, 0.7, d.halfW * 2, x, y - 0.37 + lift, z, 0, yaw, pitch));
    /* The foot of a ramp is solid down to the street. */
    seg.forEach((s) => {
      const top = (s.a.y + s.b.y) / 2;
      const ground = terrainHeight(s.a.x, s.a.z);
      if (top - ground > 0.25 && top - ground < 3.4) k.box(m.wall, s.flat + 0.1, top - ground, d.halfW * 2 - 0.1, (s.a.x + s.b.x) / 2, ground + (top - ground) / 2 - 0.12, (s.a.z + s.b.z) / 2, 0, s.yaw);
    });
    for (const side of [-1, 1]) {
      const at = side * (d.halfW + 0.05);
      const walled = seg.map((s) => {
        const [x, y, z] = [(s.a.x + s.b.x) / 2 + Math.sin(s.yaw) * at, (s.a.y + s.b.y) / 2, (s.a.z + s.b.z) / 2 + Math.cos(s.yaw) * at];
        return y > 0.7 && !edgeOpen(d, x, z, y);
      });
      run((i) => walled[i], (len, x, y, z, yaw, pitch) => {
        k.box(m.rim, len, PARAPET + 0.75, 0.3, x, y + (PARAPET - 0.75) / 2, z, 0, yaw, pitch);
        k.glow(tint(d), len, 0.09, 0.34, x, y + PARAPET - 0.12, z, pitch, yaw);
        k.glow(NEON[(di + 3) % NEON.length], len, 0.1, 0.36, x, y - 0.55, z, pitch, yaw);
      }, at);
    }
    /* A broken line down the middle, and light on the deck. */
    if (main) for (let i = 1; i < n; i += 2) k.road([seg[i].a, { x: (seg[i].a.x + seg[i].b.x) / 2, y: (seg[i].a.y + seg[i].b.y) / 2, z: (seg[i].a.z + seg[i].b.z) / 2 }], 0.08, m.yellow, lift + 0.012);
    for (let i = 6; i < n; i += 13) {
      const p = d.pts[i];
      if (p.y > 3) k.pool(tint(d), p.x, p.y + lift + 0.02, p.z, main ? 13 : 9);
    }
  });

  for (const c of COLUMNS) {
    const ground = terrainHeight(c.x, c.z);
    const h = c.y - 1.2 - ground;
    k.box(m.wall, 1.3, h, 1.3, c.x, ground + h / 2, c.z, 0, c.yaw);
    k.box(m.wall, 1.4, 0.8, c.halfW * 2 - 1.2, c.x, c.y - 1.05, c.z, 0, c.yaw);
    k.glow(0x23e6ff, 1.36, 0.08, 1.36, c.x, ground + 1.6, c.z, 0, c.yaw);
  }

  /** A straight bar between two points. */
  const strut = (color: number | null, a: number[], b: number[], thick: number) => {
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const flat = Math.hypot(dx, dz);
    const [len, yaw, pitch] = [Math.hypot(flat, dy), Math.atan2(-dz, dx), Math.atan2(dy, flat)];
    const mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as const;
    if (color === null) k.box(m.rim, len, thick, thick, ...mid, 0, yaw, pitch);
    else k.glow(color, len, thick, thick, ...mid, pitch, yaw);
  };
  const deckY = CROSS_Y;
  for (const z of BRIDGE.towers) {
    for (const side of [-1, 1]) {
      const x = BRIDGE.x + side * 8.7;
      k.box(m.wall, 1.5, BRIDGE.top, 2.2, x, BRIDGE.top / 2, z);
      k.glow(side > 0 ? 0x23e6ff : 0xff2f8e, 0.12, BRIDGE.top - 16, 0.4, x - side * 0.78, BRIDGE.top / 2 + 7, z);
      for (let i = 1; i <= 6; i++)
        for (const way of [-1, 1]) strut(i % 2 ? 0x23e6ff : 0xff2f8e, [x, BRIDGE.top - 2 - (6 - i) * 3.4, z], [BRIDGE.x + side * 7.2, deckY + PARAPET, z + way * i * (BRIDGE.reach / 6)], 0.11);
    }
    for (const y of [deckY + 9, BRIDGE.top - 1.2]) k.box(m.wall, 18.6, 1.4, 1.7, BRIDGE.x, y, z);
    k.glow(0xffb11f, 18.7, 0.12, 1.8, BRIDGE.x, BRIDGE.top - 0.4, z);
    k.glow(0xff2020, 0.6, 0.6, 0.6, BRIDGE.x, BRIDGE.top + 0.6, z);
  }
  {
    const n = 18;
    const long = ARCH.to - ARCH.from;
    const at = (i: number, side: number) => {
      const t = i / n;
      return [ARCH.from + long * t, deckY + PARAPET + ARCH.rise * 4 * t * (1 - t), ARCH.z + side * 7.6];
    };
    for (const side of [-1, 1])
      for (let i = 0; i < n; i++) {
        const [a, b] = [at(i, side), at(i + 1, side)];
        strut(null, a, b, 0.9);
        strut(0x9a5bff, [a[0], a[1] + 0.5, a[2]], [b[0], b[1] + 0.5, b[2]], 0.14);
        if (i) strut(0x23e6ff, [a[0], deckY + PARAPET, a[2]], [a[0], a[1] - 0.3, a[2]], 0.08);
      }
    for (const i of [6, 9, 12]) strut(null, at(i, -1), at(i, 1), 0.5);
  }

  /* The way up: a lit gate and arrows on the ramp. */
  const plate = k.sign([{ text: "NEON SKYWAY", size: 76 }, { text: "RAISED ROAD · KEEP RIGHT", size: 34 }], { bg: "#0d0a18", fg: "#3dffa2", border: "#3dffa2" });
  for (const f of RAMP_FEET) {
    const [cx, cz] = [Math.cos(f.yaw), -Math.sin(f.yaw)];
    const ground = terrainHeight(f.x, f.z);
    for (const side of [-1, 1]) {
      const [x, z] = [f.x + Math.sin(f.yaw) * side * (f.halfW + 0.5), f.z + Math.cos(f.yaw) * side * (f.halfW + 0.5)];
      k.box(m.pole, 0.3, 6.6, 0.3, x, ground + 3.3, z);
      k.glow(0x3dffa2, 0.34, 6.2, 0.1, x, ground + 3.3, z, 0, f.yaw);
    }
    k.box(plate, f.halfW * 2 + 1.2, 1.7, 0.2, f.x, ground + 6, f.z, 0, f.yaw - Math.PI / 2);
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) k.glow(0x3dffa2, 1.7, 0.03, 0.28, f.x + cx * (2 + i * 2.2) + Math.sin(f.yaw) * side * 0.6, ground + 0.12 + i * i * 0.075, f.z + cz * (2 + i * 2.2) + Math.cos(f.yaw) * side * 0.6, 0.02, f.yaw + side * 0.75);
  }
}
