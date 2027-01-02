import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Three = typeof import("three");

interface Places {
  /** Calm pictures only: the animals stand still. */
  still: boolean;
  /** Whether deer live here. */
  deer(x: number, z: number): boolean;
  height(x: number, z: number): number;
  /** Nothing solid or wet here. */
  open(x: number, z: number): boolean;
  ground(x: number, z: number): string;
  trees(x: number, z: number, far: number): { x: number; z: number; r: number }[];
}

const TAU = Math.PI * 2;
const mix = (a: number, b: number, c: number): number => {
  const x = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453;
  return x - Math.floor(x);
};
const near = (a: number, b: number) => ((((a - b) % TAU) + TAU * 1.5) % TAU) - Math.PI;

type Kind = "deer" | "squirrel" | "bird";
/**
 * How each one lives. The land is cut into squares `cell` wide, and the `wide` by `wide` squares round the rider each
 * hold `herd` of them. `stay` is how long they keep to one spot, `roam` how far apart the spots are, `shy` how close
 * you get before they bolt.
 */
const LIFE: Record<Kind, { cell: number; wide: number; herd: number; stay: number; roam: number; walk: number; run: number; shy: number; calm: number; chance: number }> = {
  deer: { cell: 62, wide: 3, herd: 3, stay: 21, roam: 9, walk: 1.3, run: 11, shy: 15, calm: 5, chance: 0.62 },
  squirrel: { cell: 26, wide: 5, herd: 1, stay: 3.4, roam: 4, walk: 3.2, run: 6.5, shy: 7, calm: 4, chance: 0.7 },
  bird: { cell: 40, wide: 3, herd: 6, stay: 4.6, roam: 3, walk: 0.9, run: 9, shy: 8, calm: 9, chance: 0.75 },
};
const BIRD_COLORS = [0x6b7480, 0x4a3b30, 0x3d6fa8, 0x8a8f96, 0x2a2b30, 0xa5543a];

interface Animal {
  kind: Kind;
  n: number;
  /** The square it lives in, and whether anything lives there. */
  cx: number;
  cz: number;
  here: boolean;
  homeX: number;
  homeZ: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Seconds left of running away, and the speed it is going. */
  scared: number;
  pace: number;
  stride: number;
  head: number;
  /** How high up a trunk or in the air, and the tree a squirrel is on. */
  up: number;
  tree: { x: number; z: number; r: number } | null;
  /** Grows in, so nothing pops up out of nowhere. */
  size: number;
  /** Called up from the console: it stays here until the rider has gone. */
  guest?: boolean;
}

/**
 * Deer, squirrels and birds. Where each one is going is worked out from the clock, so a room sees much the same animals.
 * They belong to squares of the land near the rider, and a handful of shapes is moved about, never built.
 */
export function createWildlife(T: Three, scene: THREE.Scene, land: Places) {
  const mat = new T.MeshLambertMaterial({ vertexColors: true, flatShading: true, side: T.DoubleSide });
  const geos: THREE.BufferGeometry[] = [];
  const paint = (g: THREE.BufferGeometry, color: number): THREE.BufferGeometry => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute("uv");
    flat.deleteAttribute("normal");
    const c = new T.Color(color);
    flat.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
    return flat;
  };
  /** A rounded lump: long, wide and tall, at a place, tipped up by `tip`. Facing -z. */
  const lump = (color: number, w: number, h: number, l: number, x: number, y: number, z: number, tip = 0) =>
    paint(new T.IcosahedronGeometry(0.5, 1).scale(w, h, l).rotateX(tip).translate(x, y, z), color);
  const stick = (color: number, r0: number, r1: number, l: number, x: number, y: number, z: number, tip = 0, lean = 0) =>
    paint(new T.CylinderGeometry(r1, r0, l, 5).translate(0, l / 2, 0).rotateX(tip).rotateZ(lean).translate(x, y, z), color);
  const part = (pieces: THREE.BufferGeometry[], count: number): THREE.InstancedMesh => {
    const g = mergeGeometries(pieces)!;
    for (const p of pieces) p.dispose();
    g.computeVertexNormals();
    geos.push(g);
    const mesh = new T.InstancedMesh(g, mat, count);
    /* It goes where the rider goes, and must never be taken for scenery far away. */
    mesh.frustumCulled = false;
    mesh.userData.cost = "animals";
    scene.add(mesh);
    return mesh;
  };
  const many = (k: Kind) => LIFE[k].wide ** 2 * LIFE[k].herd;
  const [COAT, BELLY, DARK, HORN] = [0x96683f, 0xd9c3a0, 0x3a2a1e, 0xcdb78f];
  const deerBody = part([lump(COAT, 0.44, 0.52, 1.12, 0, 0.98, 0), lump(COAT, 0.4, 0.5, 0.5, 0, 1.03, -0.34), lump(BELLY, 0.34, 0.3, 0.8, 0, 0.86, 0.02), lump(0xf3ece0, 0.12, 0.24, 0.1, 0, 1.04, 0.56, 0.4)], many("deer"));
  /* Turns about the bottom of the neck. */
  const headPieces = () => [stick(COAT, 0.17, 0.095, 0.56, 0, -0.1, 0.1, -0.8), lump(COAT, 0.2, 0.22, 0.34, 0, 0.35, -0.38, 0.2), lump(0x7d5836, 0.12, 0.12, 0.24, 0, 0.29, -0.55, 0.2), lump(DARK, 0.07, 0.055, 0.06, 0, 0.3, -0.665), ...[-1, 1].flatMap((s) => [lump(COAT, 0.24, 0.1, 0.05, s * 0.19, 0.46, -0.27, 0.3), lump(DARK, 0.035, 0.05, 0.05, s * 0.09, 0.38, -0.47)])];
  const doeHead = part(headPieces(), many("deer"));
  const buckHead = part([...headPieces(), ...[-1, 1].flatMap((s) => [stick(HORN, 0.022, 0.014, 0.42, s * 0.05, 0.43, -0.32, 0.25, -s * 0.5), stick(HORN, 0.016, 0.006, 0.24, s * 0.16, 0.6, -0.28, -0.5, -s * 0.1), stick(HORN, 0.016, 0.006, 0.26, s * 0.24, 0.76, -0.23, -0.3, -s * 0.2)])], many("deer"));
  const deerLeg = part([stick(COAT, 0.035, 0.075, 0.82, 0, -0.82, 0), lump(DARK, 0.08, 0.08, 0.11, 0, -0.82, -0.01)], many("deer") * 4);
  const FUR = 0x8a6a4a;
  const squirrelBody = part([lump(FUR, 0.1, 0.11, 0.22, 0, 0.08, 0), lump(FUR, 0.08, 0.08, 0.11, 0, 0.14, -0.13), lump(BELLY, 0.07, 0.07, 0.15, 0, 0.055, -0.02), ...[-1, 1].flatMap((s) => [lump(FUR, 0.02, 0.045, 0.02, s * 0.028, 0.19, -0.11), lump(DARK, 0.014, 0.016, 0.016, s * 0.035, 0.15, -0.16), lump(FUR, 0.03, 0.06, 0.05, s * 0.045, 0.03, -0.07), lump(FUR, 0.04, 0.07, 0.08, s * 0.05, 0.035, 0.07)])], many("squirrel"));
  const squirrelTail = part([lump(0xa08260, 0.07, 0.15, 0.08, 0, 0.05, 0, 0.3), lump(0xa08260, 0.1, 0.2, 0.11, 0, 0.14, 0.025, 0.1), lump(0xa08260, 0.085, 0.11, 0.12, 0, 0.23, 0.05, 0.5)], many("squirrel"));
  const birdBody = part([lump(0xffffff, 0.1, 0.11, 0.2, 0, 0.11, 0, 0.3), lump(0xffffff, 0.08, 0.08, 0.09, 0, 0.18, -0.08), lump(0xe0a040, 0.02, 0.02, 0.05, 0, 0.175, -0.14), lump(0xcfcfcf, 0.06, 0.015, 0.13, 0, 0.09, 0.14, 0.2), ...[-1, 1].map((s) => stick(0xc98a3a, 0.005, 0.005, 0.07, s * 0.02, 0, 0))], many("bird"));
  const wingShape = new T.BufferGeometry();
  wingShape.setAttribute("position", new T.Float32BufferAttribute([0, 0, -0.06, 0, 0, 0.08, 0.17, 0.01, -0.05, 0.17, 0.01, -0.05, 0, 0, 0.08, 0.15, 0, 0.07, 0.17, 0.01, -0.05, 0.15, 0, 0.07, 0.32, 0, 0.05], 3));
  const birdWing = part([paint(wingShape, 0xe6e6e6)], many("bird") * 2);

  const all: Animal[] = [];
  for (const kind of ["deer", "squirrel", "bird"] as const)
    for (let n = 0; n < many(kind); n++) all.push({ kind, n, cx: NaN, cz: NaN, here: false, homeX: 0, homeZ: 0, x: 0, y: -50, z: 0, yaw: 0, scared: 0, pace: 0, stride: 0, head: 0, up: 0, tree: null, size: 0 });
  const tone = new T.Color();
  for (const a of all) if (a.kind === "bird") for (const [mesh, i] of [[birdBody, a.n], [birdWing, a.n * 2], [birdWing, a.n * 2 + 1]] as const) mesh.setColorAt(i, tone.setHex(BIRD_COLORS[Math.floor(a.n / LIFE.bird.herd) % BIRD_COLORS.length]));

  const fit = (a: Animal, x: number, z: number) => {
    const g = land.ground(x, z);
    return (g === "grass" || (g !== "road" && a.kind === "bird") || (g === "dirt" && a.kind === "deer")) && land.open(x, z);
  };
  /** Settles one animal in a square of the land, or leaves it empty. */
  const settle = (a: Animal, cx: number, cz: number, time: number) => {
    const l = LIFE[a.kind];
    const salt = a.kind.length * 10;
    const one = a.n % l.herd;
    Object.assign(a, { cx, cz, here: false, size: 0, scared: 0, up: 0, tree: null, pace: 0 });
    if (mix(cx, cz, salt) > l.chance) return;
    /* A few tries at open ground in the square, then the herd stands round it. */
    for (let t = 0; t < 4; t++) {
      const [hx, hz] = [(cx + 0.15 + mix(cx, cz, salt + 1 + t) * 0.7) * l.cell, (cz + 0.15 + mix(cz, cx, salt + 5 + t) * 0.7) * l.cell];
      if (a.kind === "deer" && !land.deer(hx, hz)) continue;
      if (!fit(a, hx, hz)) continue;
      const turn = one * 2.4 + mix(cx, cz, salt + 9) * 6;
      const out = one ? l.roam * (0.35 + 0.16 * one) : 0;
      const [x, z] = [hx + Math.cos(turn) * out, hz + Math.sin(turn) * out];
      if (!fit(a, x, z)) return;
      Object.assign(a, { homeX: x, homeZ: z, here: true, yaw: mix(cx, cz, a.n) * TAU });
      [a.x, a.z] = spot(a, time);
      if (!fit(a, a.x, a.z)) [a.x, a.z] = [x, z];
      a.y = land.height(a.x, a.z);
      return;
    }
  };
  /** Where it means to be at this moment. */
  const spot = (a: Animal, time: number): [number, number] => {
    const l = LIFE[a.kind];
    const k = Math.floor(time / l.stay + mix(a.cx, a.cz, a.n + 31));
    return [a.homeX + (mix(k, a.cx, a.n) - 0.5) * l.roam, a.homeZ + (mix(k, a.cz, a.n + 7) - 0.5) * l.roam];
  };

  const [pos, size, turn, base, tilt, m, joint] = [new T.Vector3(), new T.Vector3(), new T.Quaternion(), new T.Matrix4(), new T.Euler(0, 0, 0, "YXZ"), new T.Matrix4(), new T.Vector3()];
  const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, k = 1) => {
    mesh.setMatrixAt(i, m.compose(joint.set(x, y, z), turn.setFromEuler(tilt.set(rx, ry, rz)), size.setScalar(k)).premultiply(base));
  };
  const draw = (a: Animal, time: number) => {
    const grown = a.here ? a.size : 0;
    const { n } = a;
    /* On a trunk a squirrel points straight up it. */
    const climbing = a.kind === "squirrel" && a.up > 0.05;
    base.compose(pos.set(a.x, a.y + a.up, a.z), turn.setFromEuler(tilt.set(climbing ? Math.PI / 2 : 0, -a.yaw, 0)), size.setScalar(Math.max(1e-4, grown)));
    if (a.kind === "deer") {
      const fast = Math.min(1, a.pace / 7);
      const hop = Math.abs(Math.sin(a.stride)) * 0.34 * fast;
      put(deerBody, n, 0, hop, 0, Math.cos(a.stride) * 0.16 * fast);
      const buck = n % LIFE.deer.herd === 0;
      const nod = a.head * 1.75 + Math.sin(time * 5 + n) * 0.03 * a.head;
      put(buck ? buckHead : doeHead, n, 0, 1.14 + hop, -0.48, -nod, a.head < 0.2 && a.pace < 0.2 ? Math.sin(time * 0.6 + n * 2) * 0.5 : 0);
      put(buck ? doeHead : buckHead, n, 0, 0, 0, 0, 0, 0, 1e-4);
      for (let i = 0; i < 4; i++) {
        const front = i < 2;
        /* A walk swings opposite corners together. A run brings both front legs forward at once. */
        const beat = a.stride + (fast > 0.4 ? (front ? 0 : Math.PI * 0.8) + (i % 2) * 0.3 : (i === 0 || i === 3 ? 0 : Math.PI));
        put(deerLeg, n * 4 + i, (i % 2 ? 1 : -1) * 0.13, 0.84 + hop, front ? -0.36 : 0.36, Math.sin(beat) * Math.min(0.85, a.pace * 0.22));
      }
    } else if (a.kind === "squirrel") {
      const go = Math.min(1, a.pace / 3);
      const hop = Math.abs(Math.sin(a.stride)) * 0.09 * go;
      /* Sits up now and then to look round. */
      const sit = a.pace < 0.2 && !climbing ? a.head : 0;
      put(squirrelBody, n, 0, hop + sit * 0.05, 0, sit * 0.9 + Math.cos(a.stride) * 0.3 * go);
      put(squirrelTail, n, 0, 0.06 + hop, 0.09, go * 0.7 + Math.sin(time * 9 + n * 3) * 0.12, 0, 0);
    } else {
      const air = Math.min(1, a.up * 2);
      const peck = air < 0.1 && a.pace < 0.1 ? Math.max(0, Math.sin(time * 7 + n * 1.7)) * a.head : 0;
      put(birdBody, n, 0, 0, 0, -peck * 0.9 - air * 0.25);
      const flap = Math.sin(time * 19 + n) * 0.9;
      for (const s of [0, 1]) put(birdWing, n * 2 + s, (s ? -1 : 1) * 0.04, 0.14, 0, air ? 0 : 0.5, s ? Math.PI : 0, air > 0.1 ? flap : -1.25, air > 0.1 ? 1 : 0.55);
    }
  };

  let last: [number, number] | null = null;
  let quick = 0;
  /** Steers toward a place, turning away from whatever is in the way. Returns how far is left. */
  const head = (a: Animal, tx: number, tz: number, want: number, dt: number, free: boolean): number => {
    const [dx, dz] = [tx - a.x, tz - a.z];
    const gap = Math.hypot(dx, dz);
    const goal = gap < 0.12 ? 0 : Math.min(want, gap * 3);
    a.pace += (goal - a.pace) * Math.min(1, dt * 6);
    if (goal < 0.05) return gap;
    const way = Math.atan2(dx, -dz);
    for (const off of free ? [0] : [0, 0.6, -0.6, 1.3, -1.3, 2.2, -2.2]) {
      const yaw = way + off;
      const [sx, sz] = [Math.sin(yaw), -Math.cos(yaw)];
      if (!free && !land.open(a.x + sx * 0.9, a.z + sz * 0.9)) continue;
      a.yaw += near(yaw, a.yaw) * Math.min(1, dt * (want > 4 ? 9 : 5));
      a.x += sx * a.pace * dt;
      a.z += sz * a.pace * dt;
      return gap;
    }
    a.pace = 0;
    return gap;
  };
  let turnOf = 0;
  return {
    /** Where the nearest of one kind is, for tests. */
    find: (kind: Kind, x: number, z: number) => all.filter((a) => a.kind === kind && a.here).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0],
    /** Brings some of them to open ground just ahead. Returns how many found a place. */
    bring(x: number, z: number, yaw: number, n: number): number {
      let came = 0;
      for (let i = 0; i < n; i++) {
        const kind = (["deer", "bird", "squirrel"] as const)[i % 3];
        const a = all.filter((q) => q.kind === kind && !q.guest).sort((p, q) => Number(p.here) - Number(q.here))[0];
        if (!a) continue;
        for (let t = 0; t < 24; t++) {
          const way = yaw + (Math.random() - 0.5) * (0.7 + t * 0.12);
          const far = LIFE[kind].shy + 2 + Math.random() * 10;
          const [hx, hz] = [x + Math.sin(way) * far, z - Math.cos(way) * far];
          if (!land.open(hx, hz) || (t < 16 && !fit(a, hx, hz))) continue;
          Object.assign(a, { guest: true, here: true, homeX: hx, homeZ: hz, x: hx, z: hz, y: land.height(hx, hz), yaw: Math.random() * TAU, size: 0, scared: 0, up: 0, tree: null, pace: 0 });
          came++;
          break;
        }
      }
      return came;
    },
    step(dt: number, time: number, x: number, y: number, z: number) {
      const speed = last && dt > 0 ? Math.hypot(x - last[0], z - last[1]) / dt : 0;
      /* A jump to another part of the map is no reason to bolt. */
      quick = speed > 90 ? 0 : quick + (speed - quick) * Math.min(1, dt * 4);
      last = [x, z];
      let moved = 0;
      for (let k = 0; k < all.length; k++) {
        const a = all[(k + turnOf) % all.length];
        const l = LIFE[a.kind];
        /* Each place in the list always stands for the same square, over and over, so those still close by stay put. */
        const cellAt = Math.floor(a.n / l.herd);
        const wrap = (v: number, i: number) => ((c) => c + ((((i - c) % l.wide) + l.wide) % l.wide))(Math.floor(v / l.cell) - (l.wide - 1) / 2);
        const [cx, cz] = [wrap(x, cellAt % l.wide), wrap(z, Math.floor(cellAt / l.wide))];
        if (a.guest) a.guest = Math.hypot(a.x - x, a.z - z) < 110;
        if (!a.guest && (cx !== a.cx || cz !== a.cz)) {
          /* Only a few new ones a frame, since each has to look for open ground. */
          if (moved < 3) {
            settle(a, cx, cz, time);
            moved++;
          } else if (a.size > 0) a.size = 0;
        }
        if (a.here) {
          a.size = Math.min(1, a.size + dt * 1.5);
          const off = Math.hypot(a.x - x, a.z - z);
          if (!land.still) {
            if (off < l.shy + quick * 0.7 && Math.abs(a.y - y) < 12) a.scared = l.calm;
            else a.scared = Math.max(0, a.scared - dt);
            const [tx, tz] = spot(a, time);
            if (a.kind === "bird") {
              if (a.scared > 0 || a.up > 0.4) {
                /* Up and round the spot they came from, then down again once it is quiet. */
                const round = time * 0.55 + (a.n % l.herd) * 0.35;
                const home = a.scared <= 0;
                const left = head(a, home ? tx : a.homeX + Math.cos(round) * 15, home ? tz : a.homeZ + Math.sin(round) * 15, l.run, dt, true);
                const ceiling = home ? Math.min(11, left * 0.6) : 8 + (a.n % l.herd) * 0.8;
                a.up += Math.max(-4 * dt, Math.min(5 * dt, ceiling - a.up));
              } else {
                a.up = Math.max(0, a.up - dt * 3);
                head(a, tx, tz, l.walk, dt, false);
              }
            } else if (a.scared > 0) {
              if (a.kind === "squirrel") {
                a.tree ??= land.trees(a.x, a.z, 14).reduce<Animal["tree"]>((best, t) => (!best || Math.hypot(t.x - a.x, t.z - a.z) < Math.hypot(best.x - a.x, best.z - a.z) ? t : best), null);
                const t = a.tree;
                const gap = t ? Math.hypot(t.x - a.x, t.z - a.z) : 99;
                if (t && gap < t.r + 0.75) {
                  /* Up the far side of the trunk. */
                  const away = Math.atan2(t.x - x, -(t.z - z));
                  a.x += (t.x + Math.sin(away) * (t.r + 0.04) - a.x) * Math.min(1, dt * 8);
                  a.z += (t.z - Math.cos(away) * (t.r + 0.04) - a.z) * Math.min(1, dt * 8);
                  a.yaw = away + Math.PI;
                  a.up = Math.min(4.2, a.up + dt * 4);
                  a.pace = a.up < 4.2 ? 4 : 0;
                } else if (t) head(a, t.x, t.z, l.run, dt, true);
                else head(a, a.x * 2 - x, a.z * 2 - z, l.run, dt, false);
              } else head(a, a.x + ((a.x - x) / (off || 1)) * 20 + Math.sin(a.n) * 6, a.z + ((a.z - z) / (off || 1)) * 20 + Math.cos(a.n) * 6, l.run, dt, false);
            } else if (a.up > 0) {
              a.up = Math.max(0, a.up - dt * 2.4);
              a.pace = 2;
            } else {
              a.tree = null;
              head(a, tx, tz, l.walk * (Math.hypot(tx - a.x, tz - a.z) > l.roam * 1.6 ? 2 : 1), dt, false);
            }
            a.stride += dt * (a.kind === "deer" ? (a.pace > 3 ? 9 : a.pace * 5.2) : a.kind === "squirrel" ? a.pace * 4.5 : 0);
          }
          /* Head down to graze, up to look about, and up at once when something comes. */
          const wary = a.scared > 0 || a.pace > 1.8 || off < l.shy * 1.7;
          const down = !wary && Math.sin(time * 0.35 + a.n * 1.9 + a.cx) > -0.35 ? 1 : 0;
          a.head += (down - a.head) * Math.min(1, dt * 3);
          const floor = land.height(a.x, a.z);
          a.y += (floor - a.y) * (Math.abs(floor - a.y) > 3 ? 1 : Math.min(1, dt * 14));
        }
        draw(a, time);
      }
      turnOf = (turnOf + 7) % all.length;
      for (const mesh of [deerBody, doeHead, buckHead, deerLeg, squirrelBody, squirrelTail, birdBody, birdWing]) mesh.instanceMatrix.needsUpdate = true;
    },
    dispose() {
      for (const mesh of [deerBody, doeHead, buckHead, deerLeg, squirrelBody, squirrelTail, birdBody, birdWing]) scene.remove(mesh), mesh.dispose();
      for (const g of geos) g.dispose();
      mat.dispose();
    },
  };
}
