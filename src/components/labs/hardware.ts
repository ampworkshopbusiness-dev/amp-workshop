/**
 * Drawn hardware that the source model does not have: brake calipers by piston count, rear
 * shocks, the whole battery pack, and the raised ribs of a gripper seat. Everything is in the
 * model file's own coordinates (x forward, y up, z to the rider's right).
 */
import type * as THREE from "three";

type Three = typeof import("three");
type Put = (geo: THREE.BufferGeometry, m: THREE.Material, name: string, to: THREE.Object3D) => THREE.Mesh;

/** The slab between two radii over a slice of a circle, `deep` thick along the axle. */
function arcSlab(T: Three, r0: number, r1: number, from: number, to: number, deep: number, bevel: number): THREE.BufferGeometry {
  const s = new T.Shape();
  s.absarc(0, 0, r1 - bevel, from, to, false);
  s.absarc(0, 0, r0 + bevel, to, from, true);
  s.closePath();
  return new T.ExtrudeGeometry(s, { depth: deep - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -deep / 2 + bevel);
}

/**
 * A caliper wrapped round the edge of the rotor: two halves with the disc running between them,
 * a bridge over the top, and one round cap per piston on each side.
 */
export function drawCaliper(
  T: Three,
  o: { pistons: number; moto: boolean; rotorR: number; angle: number; at: [number, number, number]; name: string },
  m: { body: THREE.Material; cap: THREE.Material; pad: THREE.Material },
  put: Put,
  to: THREE.Object3D,
): void {
  const pairs = o.pistons / 2;
  const bore = (o.moto ? 0.0125 : 0.0095) * (pairs === 3 ? 0.9 : 1);
  const spread = (pairs * bore * 2.5 + (o.moto ? 0.016 : 0.012)) / o.rotorR;
  const deep = o.moto ? 0.019 : 0.0145;
  const band = o.moto ? 0.034 : 0.027;
  const [x, y, z] = o.at;
  const set = (geo: THREE.BufferGeometry, mat: THREE.Material, part: string, dz = 0) => {
    const mesh = put(geo, mat, `caliper_${o.name}${part}`, to);
    mesh.position.set(x, y, z + dz);
    return mesh;
  };
  const [a, b] = [o.angle - spread / 2, o.angle + spread / 2];
  const gap = 0.0078;
  for (const side of [-1, 1]) {
    set(arcSlab(T, o.rotorR - band, o.rotorR + 0.007, a, b, deep, 0.0022), m.body, "", side * (gap + deep / 2));
    set(arcSlab(T, o.rotorR - band + 0.006, o.rotorR - 0.003, a + 0.02, b - 0.02, 0.0035, 0.0006), m.pad, "_pads", side * 0.0066);
    for (let i = 0; i < pairs; i++) {
      const at = o.angle + ((i - (pairs - 1) / 2) * bore * 2.5) / o.rotorR;
      const r = o.rotorR - band / 2 + 0.003;
      const cap = new T.CylinderGeometry(bore, bore * 1.08, 0.006, 20).rotateX((side * Math.PI) / 2);
      cap.translate(Math.cos(at) * r, Math.sin(at) * r, side * (gap + deep + 0.002));
      set(cap, m.cap, "_bolts");
      const slot = new T.CylinderGeometry(bore * 0.45, bore * 0.45, 0.004, 6).rotateX(Math.PI / 2);
      slot.translate(Math.cos(at) * r, Math.sin(at) * r, side * (gap + deep + 0.0045));
      set(slot, m.body, "_bolts");
    }
  }
  /* The bridge clears the rotor's edge, open in the middle so the pads can be seen. */
  for (const end of [a, b - spread * 0.24]) set(arcSlab(T, o.rotorR + 0.003, o.rotorR + 0.013, end, end + spread * 0.24, (gap + deep) * 2 - 0.004, 0.0018), m.body, "");
}

/**
 * A rotor guard: a billet plate over the low side of the disc, where rocks hit it. It bolts up at
 * the axle and stays still while the disc turns behind it. Curved blades run from a drilled ring
 * at the middle out to the rim. `from` and `to` are the ends of its sweep, running clockwise.
 */
export function drawRotorGuard(
  T: Three,
  o: { rotorR: number; from: number; to: number; at: [number, number, number]; thick: number; name: string },
  fine: boolean,
  m: { plate: THREE.Material; bolt: THREE.Material },
  put: Put,
  to: THREE.Object3D,
): void {
  const [hub, rim] = [0.031, o.rotorR + 0.007];
  const spot = (r: number, a: number): [number, number] => [Math.cos(a) * r, Math.sin(a) * r];
  const arc = (r: number, a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => spot(r, a + ((b - a) * i) / n));
  const n = fine ? 28 : 12;
  const plate = rounded(new T.Shape(), [...arc(rim, o.from, o.to, n), ...arc(hub, o.to, o.from, 8)], 0.007);
  /* The openings lean back as they go out, so what is left between them is a set of blades. */
  const [r0, r1] = [hub + (rim - hub) * 0.27, rim - 0.011];
  const sweep = o.from - o.to;
  const count = 4;
  const [inPitch, outPitch] = [(sweep - 0.2) / count, (sweep - 0.1) / count];
  for (let i = 0; i < count; i++) {
    const inside = o.from - 0.17 - i * inPitch;
    const outside = o.from - 0.09 - i * outPitch;
    const side = (a: number, b: number) =>
      Array.from({ length: 6 }, (_, k) => {
        const t = k / 5;
        return spot(r0 + (r1 - r0) * t, a + (b - a) * t + 0.12 * Math.sin(Math.PI * t));
      });
    const [near, wide] = [inPitch - 0.19, outPitch - 0.085];
    plate.holes.push(rounded(new T.Path(), [...side(inside, outside), ...arc(r1, outside, outside - wide, 4).slice(1, -1), ...side(inside - near, outside - wide).reverse()], 0.004));
  }
  if (fine)
    for (let i = 0; i < 6; i++) {
      const [x, y] = spot(hub + (r0 - hub) * 0.5, o.from - 0.22 - (i * (sweep - 0.5)) / 5);
      const hole = new T.Path();
      hole.absarc(x, y, 0.0042 - i * 0.0004, 0, Math.PI * 2, true);
      plate.holes.push(hole);
    }
  const place = (g: THREE.BufferGeometry, mat: THREE.Material) => put(g, mat, `rotor_guard_${o.name}`, to).position.set(...o.at);
  place(slab(T, plate, o.thick, 0.0009, fine), m.plate);
  const out = Math.sign(o.at[2]);
  const bolts = [o.from - 0.1, (o.from + o.to) / 2, o.to + 0.1].map((a) => {
    const [x, y] = spot(hub + 0.005, a);
    return new T.CylinderGeometry(0.0046, 0.0046, 0.0035, fine ? 12 : 6).rotateX(Math.PI / 2).translate(x, y, (out * (o.thick + 0.003)) / 2);
  });
  place(fuse(T, bolts), m.bolt);
}

/** How a rear shock is drawn. A coil keeps the model's own spring in another color. */
export interface ShockLook {
  kind: "coil" | "air";
  spring?: number;
  /** Where its oil reservoir sits: on the shock itself, or on the frame at the end of a hose. */
  reservoir?: "piggyback" | "remote";
}

/** Drawn along the shock's own axis: x = 0 is the top mount and the lower eye is at about -0.23. */
export function drawShock(T: Three, look: ShockLook, m: { can: THREE.Material; trim: THREE.Material; hose: THREE.Material }, put: Put, axis: THREE.Object3D, unit: THREE.Object3D): void {
  const tube = (r: number, from: number, to: number, y = 0, z = 0) => new T.CylinderGeometry(r, r, Math.abs(to - from), 28).rotateZ(Math.PI / 2).translate((from + to) / 2, y, z);
  if (look.kind === "air") {
    /* A fat sealed can does the spring's job. */
    put(tube(0.0335, -0.062, -0.168), m.can, "shock_can", axis);
    for (const x of [-0.06, -0.166]) put(tube(0.036, x, x - 0.009), m.trim, "shock_can_ring", axis);
    put(tube(0.03, -0.105, -0.125).scale(1, 1.13, 1.13), m.trim, "shock_can_band", axis);
  }
  if (look.reservoir === "piggyback") {
    put(tube(0.0175, 0.012, -0.098, 0.004, 0.056), m.can, "shock_reservoir", axis);
    put(tube(0.019, 0.016, 0.004, 0.004, 0.056), m.trim, "shock_reservoir_cap", axis);
    put(tube(0.019, -0.09, -0.102, 0.004, 0.056), m.trim, "shock_reservoir_cap", axis);
    put(new T.BoxGeometry(0.03, 0.026, 0.05).translate(-0.022, 0.002, 0.03), m.can, "shock_bridge", axis);
  } else if (look.reservoir === "remote") {
    const at: [number, number, number] = [-0.29, 0.69, 0.088];
    for (const [r, x0, x1, mat, name] of [[0.0185, -0.055, 0.055, m.can, "shock_reservoir"], [0.02, 0.05, 0.062, m.trim, "shock_reservoir_cap"], [0.02, -0.062, -0.05, m.trim, "shock_reservoir_cap"]] as const) {
      const c = put(tube(r, x0, x1), mat, name, unit);
      c.position.set(...at);
      c.rotation.z = 0.5;
    }
    const line = new T.CatmullRomCurve3([[-0.085, 0.685, 0.025], [-0.12, 0.7, 0.07], [-0.19, 0.735, 0.09], [-0.236, 0.72, 0.088]].map((p) => new T.Vector3(...(p as [number, number, number]))));
    put(new T.TubeGeometry(line, 20, 0.0045, 8), m.hose, "shock_hose", unit);
  }
}

/** The outline of a mesh seen from the side, as its convex hull. */
function sideHull(geo: THREE.BufferGeometry): [number, number][] {
  const p = geo.getAttribute("position");
  const pts: [number, number][] = [];
  for (let i = 0; i < p.count; i++) pts.push([p.getX(i), p.getY(i)]);
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const turn = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: [number, number][]) => {
    const h: [number, number][] = [];
    for (const q of list) {
      while (h.length > 1 && turn(h[h.length - 2], h[h.length - 1], q) <= 0) h.pop();
      h.push(q);
    }
    h.pop();
    return h;
  };
  return [...half(pts), ...half(pts.reverse())];
}

/**
 * The rest of the battery: a solid box behind the case the frame shows, with a lid, a carry
 * handle, the main plug and the balance connector on top. Out of the frame it is a whole pack.
 */
export function drawPack(T: Three, shell: THREE.BufferGeometry, m: { box: THREE.Material; lid: THREE.Material; metal: THREE.Material; plug: THREE.Material; wire: THREE.Material }, put: Put, to: THREE.Object3D): void {
  const hull = sideHull(shell);
  const cx = hull.reduce((n, p) => n + p[0], 0) / hull.length;
  const cy = hull.reduce((n, p) => n + p[1], 0) / hull.length;
  const shape = (k: number) => new T.Shape(hull.map(([x, y]) => new T.Vector2(cx + (x - cx) * k, cy + (y - cy) * k)));
  /* The case bows in to 0.075 at its thinnest, so the box stops short of that all over. */
  put(new T.ExtrudeGeometry(shape(0.955), { depth: 0.124, bevelEnabled: true, bevelThickness: 0.008, bevelSize: 0.005, bevelSegments: 2 }).translate(0, 0, -0.062), m.box, "battery_box", to);
  /* Two aluminum bands hold the two halves of the case together. */
  for (const z of [-0.056, 0.05]) put(new T.ExtrudeGeometry(shape(0.985), { depth: 0.006, bevelEnabled: false }).translate(0, 0, z), m.metal, "battery_band", to);

  /* The top edge of the pack is the longest run of its outline that faces up. */
  let best = { long: 0, x: cx, y: cy, turn: 0 };
  hull.forEach((p, i) => {
    const q = hull[(i + 1) % hull.length];
    const long = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (q[0] < p[0] && Math.abs(q[1] - p[1]) < long * 0.75 && (p[1] + q[1]) / 2 > cy && long > best.long) best = { long, x: (p[0] + q[0]) / 2, y: (p[1] + q[1]) / 2, turn: Math.atan2(p[1] - q[1], p[0] - q[0]) };
  });
  const top = new T.Group();
  top.position.set(best.x, best.y - 0.004, 0);
  top.rotation.z = best.turn;
  to.add(top);
  const wide = Math.max(0.12, Math.min(0.24, best.long));
  put(new T.BoxGeometry(wide * 0.94, 0.012, 0.132), m.lid, "battery_lid", top);
  for (const x of [-1, 1]) for (const z of [-1, 1]) put(new T.CylinderGeometry(0.005, 0.005, 0.005, 6).translate(x * wide * 0.42, 0.007, z * 0.058), m.metal, "battery_screw", top);
  const grip = new T.CatmullRomCurve3([[-0.045, 0.004, 0], [-0.04, 0.026, 0], [0, 0.032, 0], [0.04, 0.026, 0], [0.045, 0.004, 0]].map((p) => new T.Vector3(...(p as [number, number, number]))));
  put(new T.TubeGeometry(grip, 20, 0.0055, 8), m.lid, "battery_handle", top);
  put(new T.BoxGeometry(0.034, 0.02, 0.024).translate(-wide * 0.3, 0.014, 0.036), m.plug, "battery_plug", top);
  put(new T.BoxGeometry(0.026, 0.01, 0.014).translate(-wide * 0.3, 0.01, -0.04), m.lid, "battery_balance", top);
  for (let i = 0; i < 5; i++) put(new T.CylinderGeometry(0.0011, 0.0011, 0.022, 5).rotateZ(1.2).translate(-wide * 0.3 - 0.02, 0.013, -0.045 + i * 0.0026), m.wire, "battery_leads", top);
}

/** Raised strips across the seat, laid over its own top surface so they follow every curve. */
export function drawSeatRibs(T: Three, seat: THREE.BufferGeometry, m: THREE.Material, put: Put, to: THREE.Object3D): void {
  const src = seat.index ? seat.toNonIndexed() : seat;
  const p = src.getAttribute("position");
  /** Height of the seat under a point, or null past its edge. */
  const topAt = (x: number, z: number): number | null => {
    let y: number | null = null;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, az, bx, bz, cx, cz] = [p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1), p.getX(i + 2), p.getZ(i + 2)];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
      const at = u * p.getY(i) + v * p.getY(i + 1) + (1 - u - v) * p.getY(i + 2);
      if (y === null || at > y) y = at;
    }
    return y;
  };
  const N = 18;
  const pos: number[] = [];
  const index: number[] = [];
  for (let r = 0; r < 6; r++) {
    const x0 = -0.205 - r * 0.036;
    /* Out from the middle until the seat falls away down its side. */
    const crown = topAt(x0, 0);
    if (crown === null) continue;
    let reach = 0;
    for (let z = 0.004; z < 0.12; z += 0.004) {
      const sides = [topAt(x0, z), topAt(x0, -z), topAt(x0 - 0.0095, -z), topAt(x0 - 0.0095, z)];
      if (sides.some((y) => y === null || crown - y > 0.042)) break;
      reach = z;
    }
    if (reach < 0.03) continue;
    const start = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const z = -reach + (2 * reach * i) / N;
      const edge = Math.min(1, (reach - Math.abs(z)) / 0.01);
      for (const [dx, up] of [[-0.0095, -0.003], [-0.0062, 0.0052], [0.0062, 0.0052], [0.0095, -0.003]]) {
        const y = topAt(x0 + dx, z) ?? topAt(x0, z) ?? crown;
        pos.push(x0 + dx, y + (up > 0 ? up * Math.sqrt(edge) : up), z);
      }
    }
    for (let i = 0; i < N; i++) for (let k = 0; k < 3; k++) {
      const a = start + i * 4 + k;
      index.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
    }
  }
  if (src !== seat) src.dispose();
  if (!pos.length) return;
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  put(g, m, "seat_ribs", to);
}

/** A closed outline through these points with its corners rounded off. */
function rounded<P extends THREE.Path>(path: P, pts: [number, number][], r: number): P {
  pts.forEach((p, i) => {
    const [a, b] = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]];
    const toward = (q: [number, number]) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = Math.min(r, d * 0.45) / d;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k] as const;
    };
    const [from, to] = [toward(a), toward(b)];
    if (i) path.lineTo(...from);
    else path.moveTo(...from);
    path.quadraticCurveTo(p[0], p[1], ...to);
  });
  path.closePath();
  return path;
}
/** Several small shapes as one mesh. */
export function fuse(T: Three, list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = new T.BufferGeometry();
  for (const key of ["position", "normal"]) {
    out.setAttribute(key, new T.Float32BufferAttribute(flat.flatMap((g) => Array.from(g.attributes[key].array)), 3));
  }
  for (const g of [...list, ...flat]) g.dispose();
  return out;
}
/** Plates are drawn from above, x forward and y outward from the bike, then laid flat on their side of it. */
const lay = (g: THREE.BufferGeometry, side: number) => g.rotateX((side * Math.PI) / 2);
const slab = (T: Three, shape: THREE.Shape, thick: number, bevel: number, fine: boolean) =>
  new T.ExtrudeGeometry(shape, { depth: thick - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: fine ? 2 : 1, curveSegments: fine ? 5 : 2 }).translate(0, 0, bevel - thick / 2);

/**
 * A wide billet foot peg: a cut-out plate with chamfered corners and scalloped edges, two-tone
 * pins standing up all round it, and a forked mount with its pivot bolt. `at` is the pivot.
 */
export function drawPeg(T: Three, side: number, fine: boolean, m: { plate: THREE.Material; pin: THREE.Material; tip: THREE.Material; bolt: THREE.Material }, put: Put, to: THREE.Object3D): void {
  const [half, near, far] = [0.03, 0.014, 0.098];
  const rows = [0.024, 0.044, 0.064, 0.084];
  /* The long edges dip between one pin and the next. */
  const edge: [number, number][] = rows.flatMap((v, i): [number, number][] => (i ? [[half - 0.0035, v - 0.01], [half, v - 0.004], [half, v + 0.004]] : [[half, v + 0.004]]));
  const right: [number, number][] = [[half - 0.011, near], [half, near + 0.009], ...edge, [half - 0.012, far]];
  const plate = rounded(new T.Shape(), [...right, ...right.map(([u, v]): [number, number] => [-u, v]).reverse()], 0.003);
  for (const s of [-1, 1]) plate.holes.push(rounded(new T.Path(), [[s * 0.006, 0.022], [s * 0.017, 0.022], [s * 0.022, 0.028], [s * 0.022, 0.05], [s * 0.006, 0.05]], 0.004));
  plate.holes.push(rounded(new T.Path(), [[-0.022, 0.06], [0.022, 0.06], [0.022, 0.082], [0.014, 0.09], [-0.014, 0.09], [-0.022, 0.082]], 0.005));
  put(lay(slab(T, plate, 0.013, 0.0012, fine), side), m.plate, "peg", to);
  const box = (w: number, h: number, long: number, x: number, v: number) => new T.BoxGeometry(w, h, long).translate(x, 0, side * v);
  put(fuse(T, [box(0.036, 0.018, 0.012, 0, 0.01), box(0.009, 0.024, 0.024, 0.0125, -0.002), box(0.009, 0.024, 0.024, -0.0125, -0.002)]), m.plate, "peg_mount", to);
  put(new T.CylinderGeometry(0.0045, 0.0045, 0.044, fine ? 10 : 6).rotateZ(Math.PI / 2).translate(0, 0, side * -0.004), m.bolt, "peg_bolt", to);
  const pins: [number, number][] = [...rows.flatMap((v): [number, number][] => [[half - 0.004, v], [0.004 - half, v]]), [0, 0.018], [0, 0.094], [0.009, 0.055], [-0.009, 0.055]];
  const stud = (r: number, h: number, y: number) => fuse(T, pins.map(([u, v]) => new T.CylinderGeometry(r, r, h, fine ? 8 : 5).translate(u, y, side * v)));
  put(stud(0.0022, 0.005, 0.0085), m.pin, "peg_pin", to);
  put(stud(0.0025, 0.0035, 0.0125), m.tip, "peg_tip", to);
}

/** Where a foot peg hinges: just under the frame's lug, behind the motor and outside the chain. */
export const PEG_AT = [-0.166, 0.322, 0.133] as const;

/**
 * The forged hanger a foot peg folds on. It bolts flat to the frame's own lug under the swingarm
 * pivot with two bolts, narrows on the way down, and ends in the knuckle the peg's fork closes over.
 */
export function drawPegHanger(T: Three, side: number, fine: boolean, m: { plate: THREE.Material; bolt: THREE.Material }, put: Put, to: THREE.Object3D): void {
  const [x, y, z] = PEG_AT;
  const [face, thick] = [0.107, 0.012];
  const shape = rounded(new T.Shape(), [[-0.207, 0.428], [-0.131, 0.428], [-0.133, 0.402], [-0.149, 0.372], [x + 0.019, y + 0.012], [x + 0.016, y - 0.013], [x - 0.016, y - 0.013], [x - 0.019, y + 0.012], [-0.186, 0.37], [-0.206, 0.4]], 0.009);
  shape.holes.push(rounded(new T.Path(), [[-0.183, 0.396], [-0.153, 0.396], [-0.161, 0.358], [-0.173, 0.358]], 0.005));
  const z0 = side > 0 ? face + thick / 2 : -face - thick / 2;
  put(slab(T, shape, thick, 0.0022, fine).translate(0, 0, z0), m.plate, "peg_hanger", to);
  const out = face + thick;
  const deep = z - out + 0.006;
  put(
    fuse(T, [
      new T.BoxGeometry(0.0155, 0.02, deep).translate(x, y, side * (out + deep / 2 - 0.002)),
      /* A rib down the middle, so it reads as a forging and not a flat plate. */
      new T.CylinderGeometry(0.0045, 0.0065, 0.036, fine ? 10 : 6).translate(x - 0.001, y + 0.022, side * (out - 0.001)),
    ]),
    m.plate,
    "peg_knuckle",
    to,
  );
  const bolt = (bx: number, by: number) => new T.CylinderGeometry(0.0078, 0.0086, 0.007, 6).rotateX(Math.PI / 2).translate(bx, by, side * (out + 0.003));
  const washer = (bx: number, by: number) => new T.CylinderGeometry(0.0112, 0.0112, 0.002, fine ? 20 : 10).rotateX(Math.PI / 2).translate(bx, by, side * (out + 0.0008));
  put(fuse(T, [bolt(-0.191, 0.412), washer(-0.191, 0.412), bolt(-0.147, 0.412), washer(-0.147, 0.412)]), m.bolt, "peg_hanger_bolts", to);
}

/**
 * A thin metal platform pedal: a rounded square frame, four ribs crossing in the middle, a bearing
 * boss on the crank side, and black pins on both faces. `at` is the inner edge of the platform.
 */
export function drawPedal(T: Three, side: number, fine: boolean, m: { body: THREE.Material; axle: THREE.Material; pin: THREE.Material }, put: Put, to: THREE.Object3D): void {
  const wide = 0.049;
  const right: [number, number][] = [[0.02, 0], [wide - 0.007, 0.007], [wide, 0.024], [wide - 0.0035, 0.052], [wide, 0.082], [wide - 0.008, 0.096], [0.024, 0.0965]];
  const frame = rounded(new T.Shape(), [...right, [0, 0.094], ...right.map(([u, v]): [number, number] => [-u, v]).reverse()], 0.009);
  const cut = (pts: [number, number][], r = 0.004) => frame.holes.push(rounded(new T.Path(), pts, r));
  cut([[-0.031, 0.0885], [0.031, 0.0885], [0.0015, 0.0575], [-0.0015, 0.0575]]);
  for (const s of [-1, 1]) cut([[s * 0.0405, 0.081], [s * 0.0385, 0.052], [s * 0.0405, 0.0245], [s * 0.0085, 0.0505], [s * 0.0085, 0.053]]);
  cut([[-0.0015, 0.0465], [0.0015, 0.0465], [0.029, 0.0235], [0.014, 0.0175], [0.01, 0.0265], [-0.01, 0.0265], [-0.014, 0.0175], [-0.029, 0.0235]], 0.005);
  const seg = fine ? 18 : 8;
  const rod = (r: number, from: number, till: number) => new T.CylinderGeometry(r, r, till - from, seg).rotateX(Math.PI / 2).translate(0, 0, (side * (from + till)) / 2);
  put(lay(slab(T, frame, 0.0095, 0.0012, fine), side), m.body, "pedal", to);
  put(fuse(T, [rod(0.0105, -0.006, 0.022), rod(0.0085, 0.021, 0.026)]), m.body, "pedal_boss", to);
  put(rod(0.0068, -0.024, -0.005), m.axle, "pedal_axle", to);
  const studs: [number, number, number][] = [
    ...[-1, 1].flatMap((s): [number, number, number][] => [[s * 0.044, 0.018, 1], [s * 0.0425, 0.036, 0], [s * 0.042, 0.052, 1], [s * 0.0425, 0.068, 0], [s * 0.044, 0.084, 1], [s * 0.033, 0.0925, 0], [s * 0.017, 0.0925, 1], [s * 0.032, 0.0075, 1]]),
    [0, 0.052, 1],
  ];
  /* Every other one is a bolt head sitting nearly flush; the rest stand up and grip. */
  put(fuse(T, studs.map(([u, v, head]) => new T.CylinderGeometry(head ? 0.0036 : 0.002, head ? 0.0036 : 0.002, head ? 0.0115 : 0.0185, fine ? 8 : 5).translate(u, 0, side * v))), m.pin, "pedal_pin", to);
}
