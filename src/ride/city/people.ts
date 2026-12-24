import type * as THREE from "three";
import { ROAD_HALF, UNDERPASSES, UNDER_JUNCTIONS, WALK_TOP, openCutAt, sidewalkSegments, terrainHeight, CITY_LINES } from "./layout";

type Three = typeof import("three");

/**
 * People on the sidewalks, on the streets and in the tunnels. Each one is a jointed figure
 * (thighs, shins, arms, hands as one mass) drawn as instances, so sixty of them cost ten draw
 * calls. They walk, turn corners, stand around on their phones, and jump clear of a bike.
 */
interface Path {
  axis: "x" | "z";
  /** Across: middle of the walkable strip. Along: from a to b. */
  at: number;
  a: number;
  b: number;
  y: number;
  /** Which way is away from the road. */
  out: 1 | -1;
}

const PATHS: Path[] = (() => {
  const out: Path[] = [];
  const add = (p: Path) => p.b - p.a > 9 && out.push(p);
  for (const s of sidewalkSegments()) {
    const at = CITY_LINES[s.line] + s.side * (ROAD_HALF + 0.75);
    const axis = s.axis === "h" ? "x" : "z";
    /* Split wherever a tunnel mouth opens through the sidewalk. */
    let from = s.p0;
    const cut = (v: number) => openCutAt(axis === "x" ? v : at, axis === "x" ? at : v, 3.4);
    for (let v = s.p0; v <= s.p1; v += 1) {
      if (!cut(v)) continue;
      add({ axis, at, a: from, b: v - 1, y: WALK_TOP, out: s.side });
      from = v + 1;
    }
    add({ axis, at, a: from, b: s.p1, y: WALK_TOP, out: s.side });
  }
  for (const u of UNDERPASSES)
    for (const side of [-1, 1] as const) {
      const c0 = (u.rampA ? u.a + u.ramp : u.a) + 1;
      const c1 = (u.rampB ? u.b - u.ramp : u.b) - 1;
      const gaps = UNDER_JUNCTIONS.filter((j) => (j.h === u && (side > 0 ? j.south : j.north)) || (j.v === u && (side > 0 ? j.east : j.west)))
        .map((j) => (u.axis === "x" ? j.x : j.z))
        .sort((p, q) => p - q);
      let from = c0;
      for (const g of [...gaps, Infinity]) {
        add({ axis: u.axis, at: u.at + side * (u.roadHalf + 0.95), a: from, b: Math.min(c1, g - u.roadHalf - 0.6), y: WALK_TOP - u.depth, out: side });
        from = Math.max(from, g + u.roadHalf + 0.6);
      }
    }
  return out;
})();

interface Person {
  path: Path;
  s: number;
  dir: 1 | -1;
  speed: number;
  lane: number;
  dodge: number;
  scare: number;
  phase: number;
  yaw: number;
  height: number;
  /** Seconds left standing still. */
  idle: number;
  skirt: boolean;
  hair: number;
  live: boolean;
}

const SKIN = [0xf0c8a4, 0xd9a57c, 0xb97e55, 0x8c5a38, 0x5f3b26, 0xe6b48c];
const TOPS = [0xe8432e, 0x23b7e6, 0xf2b61f, 0x7a4fe0, 0xf4f1ea, 0x20242c, 0x2fae6a, 0xe0569a, 0x3d5a9e, 0xc9ccd2];
const LEGS = [0x1c2333, 0x2f3a52, 0x4a4037, 0x14161a, 0x6b7280, 0x8a7a5e];
const HAIR = [0x17120f, 0x3a2416, 0x6b4423, 0xb58a4a, 0x8d8d92, 0xb0303c];
const REACH = 125;

export function createPeople(T: Three, parent: THREE.Object3D, own: <G extends { dispose(): void }>(g: G) => G, count: number) {
  const mat = own(new T.MeshLambertMaterial({ color: 0xffffff }));
  /* Limbs hang from the joint at their top end. */
  const limb = (r0: number, r1: number, len: number, seg = 7) => own(new T.CylinderGeometry(r0, r1, len, seg, 1).translate(0, -len / 2, 0));
  const lathe = (pts: [number, number][], flat: number) => {
    const g = new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), 10);
    g.scale(flat, 1, 1);
    g.computeVertexNormals();
    return own(g);
  };
  const parts = {
    torso: lathe([[0.001, 0], [0.155, 0.01], [0.165, 0.1], [0.14, 0.26], [0.175, 0.42], [0.185, 0.5], [0.12, 0.57], [0.055, 0.6], [0.05, 0.66]], 0.66),
    hips: lathe([[0.001, -0.12], [0.14, -0.1], [0.17, 0], [0.155, 0.1], [0.001, 0.11]], 0.72),
    head: own(new T.SphereGeometry(0.105, 10, 8).scale(0.95, 1.2, 0.86)),
    hair: own(new T.SphereGeometry(0.115, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 1.18, 0.96)),
    thigh: limb(0.085, 0.062, 0.44),
    shin: limb(0.058, 0.04, 0.43),
    shoe: own(new T.BoxGeometry(0.27, 0.085, 0.1).translate(0.06, -0.045, 0)),
    arm: limb(0.05, 0.04, 0.3),
    fore: limb(0.038, 0.03, 0.27),
    hand: own(new T.SphereGeometry(0.043, 6, 5).scale(0.8, 1.35, 0.6).translate(0, -0.045, 0)),
  };
  type Part = keyof typeof parts;
  const each: Record<Part, number> = { torso: 1, hips: 1, head: 1, hair: 1, thigh: 2, shin: 2, shoe: 2, arm: 2, fore: 2, hand: 2 };
  const mesh = {} as Record<Part, THREE.InstancedMesh>;
  const tint = new T.Color();
  for (const p of Object.keys(parts) as Part[]) {
    const m = own(new T.InstancedMesh(parts[p], mat, count * each[p]));
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.count = 0;
    parent.add(m);
    mesh[p] = m;
  }
  const people: Person[] = Array.from({ length: count }, (_, i) => ({
    path: PATHS[0], s: 0, dir: 1, speed: 1.1 + ((i * 7) % 10) * 0.07, lane: 0, dodge: 0, scare: 0, phase: i, yaw: 0,
    height: 0.9 + ((i * 13) % 10) * 0.018, idle: 0, skirt: i % 5 === 0, hair: HAIR[(i * 5) % HAIR.length], live: false,
  }));
  people.forEach((_, i) => {
    const set = (p: Part, hex: number) => {
      for (let k = 0; k < each[p]; k++) mesh[p].setColorAt(i * each[p] + k, tint.setHex(hex));
    };
    const top = TOPS[(i * 7 + 3) % TOPS.length];
    const skin = SKIN[(i * 11) % SKIN.length];
    const legs = i % 9 === 4 ? skin : LEGS[(i * 3) % LEGS.length];
    set("torso", top);
    set("hips", LEGS[(i * 3) % LEGS.length]);
    set("head", skin);
    set("hair", HAIR[(i * 5) % HAIR.length]);
    set("thigh", LEGS[(i * 3) % LEGS.length]);
    set("shin", legs);
    set("shoe", i % 3 ? 0xf0f0ee : 0x1a1c20);
    set("arm", top);
    set("fore", i % 2 ? skin : top);
    set("hand", skin);
  });

  const spot = (p: Person) => {
    const across = p.path.at + p.path.out * (p.lane + p.dodge);
    return p.path.axis === "x" ? { x: p.s, z: across } : { x: across, z: p.s };
  };
  let near: Path[] = [];
  let nearAt = { x: Infinity, z: Infinity };
  let walkIn = 0;
  const place = (p: Person, px: number, pz: number, min: number, under: boolean) => {
    if (!near.length) return;
    for (let tries = 0; tries < 12; tries++) {
      /* Most of the crowd belongs on the rider's own level. */
      const path = near[Math.floor(Math.random() * near.length)];
      if (path.y < -2 !== under && Math.random() < 0.85) continue;
      p.path = path;
      p.s = path.a + Math.random() * (path.b - path.a);
      p.lane = (Math.random() - 0.35) * 0.55;
      const at = spot(p);
      const d = Math.hypot(at.x - px, at.z - pz);
      if (d < min || d > REACH) continue;
      p.dir = Math.random() < 0.5 ? 1 : -1;
      p.idle = Math.random() < 0.18 ? 20 + Math.random() * 40 : 0;
      p.dodge = 0;
      p.scare = 0;
      p.live = true;
      return;
    }
    p.live = false;
  };

  /* Skeleton scratch space. */
  const M = () => new T.Matrix4();
  const root = M(), joint = M(), child = M(), tip = M(), rot = M();
  const ONE = new T.Vector3(1, 1, 1);
  const quat = new T.Quaternion();
  const eul = new T.Euler();
  const pos = new T.Vector3();
  const scl = new T.Vector3();

  return {
    dim(k: number) {
      mat.color.setScalar(k);
    },
    setGold(on: boolean) {
      mat.emissive.setHex(on ? 0xd98200 : 0x000000);
      mat.emissiveIntensity = on ? 0.8 : 1;
    },
    /** Breaks everyone within `r` of the point and says where they stood. */
    crush(px: number, py: number, pz: number, r: number) {
      return people.flatMap((p) => {
        if (!p.live || Math.abs(py - p.path.y) > 2.5) return [];
        const at = spot(p);
        if (Math.hypot(at.x - px, at.z - pz) > r) return [];
        p.live = false;
        return [{ x: at.x, y: py, z: at.z }];
      });
    },
    step(dt: number, px: number, py: number, pz: number) {
      if (Math.hypot(px - nearAt.x, pz - nearAt.z) > 24) {
        nearAt = { x: px, z: pz };
        near = PATHS.filter((p) => {
          const along = p.axis === "x" ? px : pz;
          const across = p.axis === "x" ? pz : px;
          return Math.hypot(Math.max(p.a - along, along - p.b, 0), p.at - across) < REACH - 10;
        });
      }
      const first = walkIn === 0;
      walkIn = 1;
      const n = {} as Record<Part, number>;
      for (const k of Object.keys(parts) as Part[]) n[k] = 0;
      people.forEach((p, i) => {
        let at = p.live ? spot(p) : null;
        if (!at || Math.hypot(at.x - px, at.z - pz) > REACH + 12) {
          place(p, px, pz, first ? 7 : 70, py < -1.6);
          at = p.live ? spot(p) : null;
        }
        const hide = !at;
        const { path } = p;
        if (at) {
          /* Get out of the way of the bike: a quick step toward the wall. */
          const close = Math.abs(py - path.y) < 2.5 ? Math.hypot(at.x - px, at.z - pz) : Infinity;
          if (close < 4.2) p.scare = 1.4;
          p.scare = Math.max(0, p.scare - dt);
          p.dodge += ((p.scare > 0 ? 0.85 - p.lane : 0) - p.dodge) * Math.min(1, dt * (p.scare > 0 ? 9 : 1.5));
          p.idle = Math.max(0, p.idle - dt);
          const v = p.idle > 0 && p.scare === 0 ? 0 : p.speed * (p.scare > 0 ? 1.9 : 1);
          p.s += p.dir * v * dt;
          p.phase += v * dt * 3.4;
          if (p.s < path.a + 0.4 || p.s > path.b - 0.4) {
            /* Round the corner if another sidewalk starts here, or turn back. */
            const end = p.s < path.a + 0.4 ? path.a : path.b;
            const ex = path.axis === "x" ? end : path.at;
            const ez = path.axis === "x" ? path.at : end;
            const turn = near.find((q) => {
              if (q === path || q.axis === path.axis || Math.abs(q.y - path.y) > 1) return false;
              const s = q.axis === "x" ? ex : ez;
              return Math.abs(q.at - (q.axis === "x" ? ez : ex)) < 2.6 && Math.min(Math.abs(q.a - s), Math.abs(q.b - s)) < 2.6;
            });
            if (turn) {
              const s = turn.axis === "x" ? ex : ez;
              p.path = turn;
              p.dir = Math.abs(turn.a - s) < Math.abs(turn.b - s) ? 1 : -1;
              p.s = p.dir > 0 ? turn.a + 0.5 : turn.b - 0.5;
            } else {
              p.dir = p.dir > 0 ? -1 : 1;
              p.s = Math.max(path.a + 0.5, Math.min(path.b - 0.5, p.s));
            }
          }
          at = spot(p);
          const want = p.path.axis === "x" ? (p.dir > 0 ? 0 : Math.PI) : p.dir > 0 ? -Math.PI / 2 : Math.PI / 2;
          let d = want - p.yaw;
          d = Math.atan2(Math.sin(d), Math.cos(d));
          p.yaw += d * Math.min(1, dt * 6);
          const still = v === 0;
          const stride = still ? 0 : p.scare > 0 ? 0.85 : 0.5;
          const bob = Math.abs(Math.cos(p.phase)) * 0.025 * (still ? 0 : 1);
          root.compose(
            pos.set(at.x, p.path.y + (p.path.y > -1 ? terrainHeight(at.x, at.z) : 0) + 0.9 * p.height + bob - (still ? 0 : 0.02), at.z),
            quat.setFromEuler(eul.set(0, p.yaw, 0)),
            scl.setScalar(p.height),
          );
          const put = (k: Part, m: THREE.Matrix4) => mesh[k].setMatrixAt(i * each[k] + n[k], m);
          /** A joint `x, y, z` from its parent, swung forward by `a` and out by `o`. */
          const at2 = (out: THREE.Matrix4, from: THREE.Matrix4, x: number, y: number, z: number, a: number, o = 0) =>
            out.multiplyMatrices(from, rot.compose(pos.set(x, y, z), quat.setFromEuler(eul.set(o, 0, a)), ONE));
          n.thigh = n.shin = n.shoe = n.arm = n.fore = n.hand = 0;
          put("hips", at2(tip, root, 0, 0, 0, 0));
          put("torso", at2(joint, root, 0, 0.06, 0, p.scare > 0 ? -0.18 : -0.04));
          put("head", at2(tip, joint, 0.015, 0.77, 0, still ? -0.32 : 0));
          put("hair", at2(tip, joint, -0.012, 0.79, 0, still ? -0.22 : 0.1));
          for (const side of [0, 1]) {
            const z = side ? 0.085 : -0.085;
            const w = p.phase + (side ? Math.PI : 0);
            const swing = Math.sin(w) * stride;
            const knee = still ? 0 : Math.max(0, Math.cos(w)) * stride * 1.5 + 0.06;
            n.thigh = n.shin = n.shoe = n.arm = n.fore = n.hand = side;
            put("thigh", at2(child, root, 0, -0.03, z, swing));
            put("shin", at2(tip, child, 0, -0.43, 0, -knee));
            put("shoe", at2(child, tip, 0, -0.42, 0, still ? 0 : knee * 0.5 - swing * 0.4));
            /* Arms swing against the legs; standing still, one hand holds a phone; startled, both go up. */
            const lift = p.scare > 0 ? 2.2 : still && side ? 0.75 : -swing * 0.8;
            const bend = p.scare > 0 ? 0.7 : still && side ? 1.45 : 0.3;
            put("arm", at2(child, joint, 0, 0.5, side ? 0.2 : -0.2, lift, side ? -0.09 : 0.09));
            put("fore", at2(tip, child, 0, -0.29, 0, bend));
            put("hand", at2(child, tip, 0, -0.26, 0, 0));
          }
        }
        if (hide) for (const k of Object.keys(parts) as Part[]) for (let c = 0; c < each[k]; c++) mesh[k].setMatrixAt(i * each[k] + c, root.makeScale(0, 0, 0));
      });
      for (const k of Object.keys(parts) as Part[]) {
        mesh[k].count = count * each[k];
        mesh[k].instanceMatrix.needsUpdate = true;
      }
    },
  };
}
