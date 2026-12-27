import type * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/** Cutaway parts for the fault pictures, each about one unit across and drawn to be read, not measured. */
type Three = typeof import("three");
export type Own = <O extends { dispose(): void }>(o: O) => O;

export interface Bench {
  root: THREE.Group;
  /** Where the bad spot is, or null when the whole part is the story. */
  bad: THREE.Vector3 | null;
  step(t: number): void;
}

export const GOOD = 0x3ddc97;
export const WARN = 0xffb020;
export const BAD = 0xff4d5e;
const smooth = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

export function shop(T: Three, own: Own) {
  const mat = (color: number, o: THREE.MeshStandardMaterialParameters = {}) => own(new T.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2, ...o }));
  const lit = (color: number, power = 1.5) => mat(0x0b1016, { emissive: color, emissiveIntensity: power, roughness: 0.7 });
  const box = (w: number, h: number, d: number, m: THREE.Material, r = 0.02) => new T.Mesh(own(new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.1, h / 2.1, d / 2.1))), m);
  const rod = (r: number, h: number, m: THREE.Material, n = 28) => new T.Mesh(own(new T.CylinderGeometry(r, r, h, n)), m);
  const put = <M extends THREE.Object3D>(o: M, x: number, y: number, z: number, to?: THREE.Object3D): M => {
    o.position.set(x, y, z);
    to?.add(o);
    return o;
  };
  const wire = (pts: number[][], r: number, m: THREE.Material) => new T.Mesh(own(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...(p as [number, number, number])))), 40, r, 10)), m);
  /** A toothed wheel lying in the xy plane. `inner` cuts a ring; `teeth` point outward, or inward with `flip`. */
  const gear = (r: number, teeth: number, deep: number, thick: number, m: THREE.Material, inner = 0, flip = false, worn = -1) => {
    const line = (at: number, bad: number): THREE.Vector2[] =>
      Array.from({ length: teeth * 4 }, (_, i) => {
        const tooth = Math.floor(i / 4);
        const high = i % 4 === 1 || i % 4 === 2;
        const cut = tooth === bad || tooth === bad + 1 ? 0.25 : 1;
        const a = ((i + (i % 4 === 1 ? 0.25 : i % 4 === 2 ? -0.25 : 0)) / (teeth * 4)) * Math.PI * 2;
        const d = at + (high ? (flip ? -deep : deep) * cut : 0);
        return new T.Vector2(Math.cos(a) * d, Math.sin(a) * d);
      });
    const shape = flip ? new T.Shape().absarc(0, 0, inner, 0, Math.PI * 2, false) : new T.Shape(line(r, worn));
    if (flip) shape.holes.push(new T.Path(line(r, worn).reverse()));
    else if (inner) shape.holes.push(new T.Path().absarc(0, 0, inner, 0, Math.PI * 2, true));
    const g = own(new T.ExtrudeGeometry(shape, { depth: thick, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 48 }));
    g.translate(0, 0, -thick / 2);
    return new T.Mesh(g, m);
  };
  return { mat, lit, box, rod, put, wire, gear };
}

/** An open pack: glass cells with their charge glowing inside, the strips on top and the protection board on the end. */
export function pack(T: Three, own: Own, fault: string): Bench {
  const { mat, lit, box, put, wire } = shop(T, own);
  const root = new T.Group();
  const [cols, rows, r, h] = [10, 4, 0.052, 0.42];
  const n = cols * rows;
  const glass = own(new T.MeshStandardMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.16, roughness: 0.15, depthWrite: false }));
  const shell = new T.InstancedMesh(own(new T.CylinderGeometry(r, r, h, 20)), glass, n);
  const core = new T.InstancedMesh(own(new T.CylinderGeometry(r * 0.8, r * 0.8, h, 18).translate(0, h / 2, 0)), own(new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false })), n);
  const cap = new T.InstancedMesh(own(new T.CylinderGeometry(r * 0.55, r * 0.55, 0.02, 18)), mat(0xd5dbe2, { metalness: 0.6, roughness: 0.3 }), n);
  own(shell);
  own(core);
  own(cap);
  const spot = (i: number): [number, number] => [((i % cols) - (cols - 1) / 2) * r * 2.12, (Math.floor(i / cols) - (rows - 1) / 2) * r * 2.12];
  const m4 = new T.Matrix4();
  for (let i = 0; i < n; i++) {
    const [x, z] = spot(i);
    shell.setMatrixAt(i, m4.makeTranslation(x, 0, z));
    cap.setMatrixAt(i, m4.makeTranslation(x, h / 2 + 0.008, z));
    core.setColorAt(i, new T.Color(GOOD));
  }
  root.add(core, shell, cap);
  const holder = mat(0x18202c, { roughness: 0.8 });
  for (const y of [-h / 2 - 0.02, h / 2 - 0.02]) put(box(cols * r * 2.12 + 0.05, 0.03, rows * r * 2.12 + 0.05, own(new T.MeshStandardMaterial({ color: 0x1c2838, transparent: true, opacity: y > 0 ? 0.35 : 1 })), 0.012), 0, y, 0, root);
  const nickel = mat(0xc9d1d9, { metalness: 0.55, roughness: 0.35 });
  for (let c = 0; c < cols; c++) put(box(r * 1.1, 0.008, rows * r * 2.12, nickel, 0.003), spot(c)[0], h / 2 + 0.024, 0, root);
  const end = (cols * r * 2.12) / 2 + 0.09;
  const board = put(box(0.03, h * 0.86, rows * r * 1.9, mat(0x12633f, { roughness: 0.6 }), 0.008), end, 0, 0, root);
  const hot = lit(BAD, 0);
  for (let i = 0; i < 6; i++) put(box(0.022, 0.05, 0.05, i < 3 && fault === "bms" ? hot : mat(0x14171c)), 0.026, 0.12 - (i % 3) * 0.1, i < 3 ? -0.08 : 0.08, board);
  root.add(wire([[end, 0.16, 0.05], [end + 0.12, 0.26, 0.06], [end + 0.28, 0.2, 0.05]], 0.018, mat(0xd1323c)), wire([[end, 0.16, -0.05], [end + 0.12, 0.24, -0.04], [end + 0.28, 0.2, -0.03]], 0.018, mat(0x15181d)));
  put(box(0.09, 0.07, 0.13, mat(0xf2b632), 0.012), end + 0.32, 0.2, 0.01, root);
  holder.color.offsetHSL(0, 0, 0.02);
  const weak = 6;
  const c = new T.Color();
  const from = new T.Color();
  const bad = fault === "weak" ? new T.Vector3(spot(weak)[0], h / 2 + 0.05, 0) : fault === "bms" ? new T.Vector3(end + 0.04, 0.02, 0) : null;
  return {
    root,
    bad,
    step(t) {
      /* Four seconds: rest, open the throttle, let go. */
      const beat = t % 4;
      const pull = smooth(1, 1.5, beat) - smooth(3, 3.6, beat);
      for (let i = 0; i < n; i++) {
        const isWeak = i % cols === weak;
        let level = 0.92;
        if (fault === "sag") level = 0.9 - pull * 0.58;
        else if (fault === "weak") level = isWeak ? 0.34 - pull * 0.26 : 0.9 - pull * 0.12;
        else if (fault === "fade") level = 0.48 - pull * 0.1;
        else if (fault === "cold") level = 0.55 - pull * 0.3;
        else if (fault === "empty") level = 0.07 + 0.03 * Math.sin(t * 3);
        else if (fault === "drain") level = 0.9 - 0.8 * ((t % 8) / 8);
        else if (fault === "charge") level = 0.15 + 0.4 * ((t % 5) / 5);
        const [x, z] = spot(i);
        core.setMatrixAt(i, m4.makeScale(1, Math.max(0.03, level), 1).setPosition(x, -h / 2, z));
        from.setHex(fault === "cold" ? 0x6fb7ff : GOOD);
        if (level < 0.62 && fault !== "cold") from.lerp(c.setHex(WARN), smooth(0.62, 0.45, level));
        if (level < 0.4 && fault !== "charge") from.lerp(c.setHex(BAD), smooth(0.4, 0.22, level));
        core.setColorAt(i, from.multiplyScalar(0.82));
      }
      core.instanceMatrix.needsUpdate = true;
      if (core.instanceColor) core.instanceColor.needsUpdate = true;
      hot.emissiveIntensity = 0.4 + pull * 2.4;
    },
  };
}

/** A power plug pulled half open: gold pins, sockets, and whatever is wrong between them. */
export function plug(T: Three, own: Own, fault: string): Bench {
  const { mat, box, rod, put, wire } = shop(T, own);
  const root = new T.Group();
  const [left, right] = [new T.Group(), new T.Group()];
  root.add(left, right);
  const yellow = mat(0xf0b429, { roughness: 0.45 });
  const gold = mat(0xe0b04a, { metalness: 0.6, roughness: 0.25 });
  put(box(0.34, 0.26, 0.4, yellow, 0.04), -0.32, 0, 0, left);
  put(box(0.3, 0.3, 0.44, yellow, 0.04), 0.32, 0, 0, right);
  put(box(0.02, 0.2, 0.34, mat(0x2a2008)), 0.172, 0, 0, right);
  const rib = mat(0xc98f16);
  for (let i = 0; i < 4; i++) {
    put(box(0.02, 0.275, 0.41, rib, 0.01), -0.42 + i * 0.05, 0, 0, left);
    put(box(0.02, 0.315, 0.45, rib, 0.01), 0.27 + i * 0.05, 0, 0, right);
  }
  const loose = fault === "pin";
  [-0.1, 0.1].forEach((z, i) => {
    const pin = put(rod(0.045, loose && i === 0 ? 0.12 : 0.24, gold), loose && i === 0 ? -0.13 : -0.07, 0, z, left);
    pin.rotation.z = Math.PI / 2;
    const ring = put(new T.Mesh(own(new T.TorusGeometry(0.055, 0.014, 10, 28)), gold), 0.18, 0, z, right);
    ring.rotation.y = Math.PI / 2;
    left.add(wire([[-0.48, 0, z], [-0.72, 0.02, z * 1.1], [-0.98, -0.06, z * 1.6]], 0.045, mat(i ? 0xd1323c : 0x15181d)));
    right.add(wire([[0.46, 0, z], [0.7, 0.03, z * 1.1], [0.98, -0.04, z * 1.6]], 0.045, mat(i ? 0xd1323c : 0x15181d)));
  });
  /* Green crust, or beads of water. */
  const wet = fault === "water";
  const bits = wet ? 46 : fault === "pin" ? 0 : 60;
  const crust = own(new T.InstancedMesh(own(wet ? new T.SphereGeometry(0.018, 10, 8) : new T.IcosahedronGeometry(0.014, 0)), wet ? mat(0x7cc4ff, { transparent: true, opacity: 0.75, roughness: 0.05 }) : mat(0x3fae8a, { roughness: 1 }), Math.max(1, bits)));
  const m4 = new T.Matrix4();
  const rnd = (i: number) => Math.abs(Math.sin(i * 127.1 + 3.7) * 43758.5) % 1;
  for (let i = 0; i < bits; i++) {
    const a = rnd(i) * Math.PI * 2;
    const s = 0.5 + rnd(i + 90) * 1.1;
    const onPin = !wet || i % 3 === 0;
    m4.makeScale(s, s, s).setPosition(onPin ? -0.13 + rnd(i + 40) * 0.16 : -0.45 + rnd(i + 40) * 0.3, onPin ? Math.sin(a) * 0.047 : 0.135, (onPin ? (i % 2 ? 0.1 : -0.1) + Math.cos(a) * 0.047 : (rnd(i + 7) - 0.5) * 0.36));
    crust.setMatrixAt(i, m4);
  }
  crust.count = bits;
  left.add(crust);
  const arc = own(new T.InstancedMesh(own(new T.SphereGeometry(0.012, 6, 5)), own(new T.MeshBasicMaterial({ color: 0xbfe3ff })), 14));
  root.add(arc);
  const bad = new T.Vector3(0.06, 0, -0.1);
  return {
    root,
    bad,
    step(t) {
      const gap = 0.05 + 0.05 * Math.sin(t * 1.5) + (fault === "arc" ? 0.012 * Math.sin(t * 31) : 0);
      left.position.x = -gap;
      right.position.x = gap;
      const on = fault === "arc" && Math.sin(t * 9) + Math.sin(t * 23) > 0.5;
      for (let i = 0; i < 14; i++) {
        const k = (i + 0.5) / 14;
        const s = on ? 0.5 + rnd(i + Math.floor(t * 30)) * 1.3 : 0;
        m4.makeScale(s, s, s).setPosition(0.02 + k * (0.13 + gap), (rnd(i + Math.floor(t * 40)) - 0.5) * 0.07, -0.1 + (rnd(i * 3 + Math.floor(t * 40)) - 0.5) * 0.07);
        arc.setMatrixAt(i, m4);
      }
      arc.instanceMatrix.needsUpdate = true;
    },
  };
}

/** Inside a hub motor: planet gears, the coils with their position sensors, or the bearing. */
export function hub(T: Three, own: Own, fault: string): Bench {
  const { mat, lit, box, rod, put, gear, wire } = shop(T, own);
  const root = new T.Group();
  const steel = mat(0xaeb8c4, { metalness: 0.55, roughness: 0.32 });
  const shell = own(new T.MeshStandardMaterial({ color: 0x6fb2ff, transparent: true, opacity: 0.13, side: T.DoubleSide, depthWrite: false }));
  const can = new T.Mesh(own(new T.CylinderGeometry(0.62, 0.62, 0.3, 64, 1, true)), shell);
  can.rotation.x = Math.PI / 2;
  root.add(can);
  for (const z of [-0.15, 0.15]) put(new T.Mesh(own(new T.TorusGeometry(0.62, 0.018, 10, 72)), mat(0x2c3948, { metalness: 0.5 })), 0, 0, z, root);
  const axle = rod(0.06, 0.8, steel);
  axle.rotation.x = Math.PI / 2;
  if (fault === "hall" || fault === "phase") {
    /* The stator: 18 wound teeth, magnets round the outside, three sensors between the teeth. */
    const copper = mat(0xd0783a, { metalness: 0.5, roughness: 0.35 });
    const burnt = lit(BAD, 0.6);
    const iron = mat(0x5a6470, { metalness: 0.5 });
    const core = put(rod(0.2, 0.2, iron, 48), 0, 0, 0, root);
    core.rotation.x = Math.PI / 2;
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const arm = put(new T.Group(), Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0, root);
      arm.rotation.z = a;
      arm.add(box(0.28, 0.045, 0.2, iron, 0.01));
      put(box(0.19, 0.082, 0.24, fault === "phase" && i % 3 === 0 && i < 7 ? burnt : copper, 0.03), 0, 0, 0, arm);
      put(box(0.03, 0.1, 0.2, iron, 0.01), 0.14, 0, 0, arm);
    }
    const ring = put(new T.Group(), 0, 0, 0, root);
    const poles = [mat(0x39424e, { metalness: 0.5 }), mat(0x8d98a6, { metalness: 0.5 })];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      const m = put(box(0.03, 0.12, 0.2, poles[i % 2], 0.008), Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0, ring);
      m.rotation.z = a;
    }
    const lamps = [0, 1, 2].map((i) => {
      const a = ((i + 4) / 18) * Math.PI * 2 + 0.17;
      const l = lit(GOOD, 2);
      put(box(0.05, 0.05, 0.05, l, 0.01), Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0.13, root);
      return { l, a };
    });
    for (let i = 0; i < 3; i++) root.add(wire([[0.05 * (i - 1), 0.02, 0.12], [0.05 * (i - 1), -0.03, 0.3], [0.09 * (i - 1), -0.3, 0.42]], 0.018, mat([0x3b82f6, 0x22c55e, 0xf2c230][i])));
    root.add(axle);
    const at = lamps[1].a;
    return {
      root,
      bad: fault === "hall" ? new T.Vector3(Math.cos(at) * 0.46, Math.sin(at) * 0.46, 0.16) : new T.Vector3(0.34, 0, 0.16),
      step(t) {
        ring.rotation.z = -(t * 1.4 + (fault === "hall" ? 0.16 * Math.sin(t * 7) : 0));
        lamps.forEach(({ l }, i) => {
          const dead = fault === "hall" && i === 1;
          l.emissive.setHex(dead ? BAD : GOOD);
          l.emissiveIntensity = dead ? (Math.sin(t * 17) > 0.7 ? 1.2 : 0.1) : Math.sin(t * 8 - i * 2.1) > 0 ? 2.4 : 0.2;
        });
        burnt.emissiveIntensity = 0.7 + 0.5 * Math.sin(t * 3);
      },
    };
  }
  if (fault === "bearing") {
    const race = (r: number) => new T.Mesh(own(new T.TorusGeometry(r, 0.05, 16, 64)), steel);
    root.add(race(0.5), race(0.24), axle);
    const balls = new T.Group();
    root.add(balls);
    const pit = lit(BAD, 1.2);
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      put(new T.Mesh(own(new T.SphereGeometry(0.085, 24, 18)), i === 2 ? pit : mat(0xe4eaf0, { metalness: 0.6, roughness: 0.15 })), Math.cos(a) * 0.37, Math.sin(a) * 0.37, 0, balls);
    }
    const bad = new T.Vector3();
    return {
      root,
      bad,
      step(t) {
        balls.rotation.z = t * 0.9;
        const a = balls.rotation.z + (2 / 9) * Math.PI * 2;
        bad.set(Math.cos(a) * 0.37, Math.sin(a) * 0.37, 0.1);
        root.position.y = Math.sin(a * 9) > 0.8 ? 0.012 : 0;
      },
    };
  }
  /* Planetary drive. 18 + 2 x 21 = 60 teeth, so the planets really mesh. */
  const nylon = mat(0xf1efe6, { roughness: 0.6 });
  const worn = mat(0xf1efe6, { roughness: 0.6, emissive: BAD, emissiveIntensity: 0.25 });
  const unit = 0.0082;
  const ring = gear(60 * unit, 60, 0.018, 0.16, steel, 0.56, true);
  const sun = gear(18 * unit - 0.012, 18, 0.018, 0.2, steel, 0.06);
  const planets = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
    const p = gear(21 * unit - 0.012, 21, 0.018, 0.15, i === 0 && fault === "gears" ? worn : nylon, 0.05, false, i === 0 && fault === "gears" ? 9 : -1);
    const pin = rod(0.045, 0.24, steel);
    pin.rotation.x = Math.PI / 2;
    p.add(pin);
    root.add(put(p, Math.cos(a) * 39 * unit, Math.sin(a) * 39 * unit, 0));
    return p;
  });
  root.add(ring, sun, axle);
  const chips = own(new T.InstancedMesh(own(new T.TetrahedronGeometry(0.022)), nylon, 10));
  chips.visible = fault === "gears";
  root.add(chips);
  const nut = put(gear(0.1, 6, 0.012, 0.06, mat(0xd8dfe7, { metalness: 0.6, roughness: 0.25 }), 0.055), 0, 0, 0.32, root);
  nut.visible = fault === "axle";
  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const v = new T.Vector3();
  const one = new T.Vector3(1, 1, 1);
  const top = 39 * unit;
  return {
    root,
    bad: fault === "gears" ? new T.Vector3(0, top, 0.12) : fault === "axle" ? new T.Vector3(0, 0, 0.36) : fault === "clutch" ? new T.Vector3(0.5, 0, 0.12) : null,
    step(t) {
      /* A slipping clutch: the gears turn, the ring only follows now and then. */
      const a = t * 2.2;
      sun.rotation.z = a;
      planets.forEach((p, i) => (p.rotation.z = (-a * 18) / 21 + i * 0.4));
      ring.rotation.z = (-a * 18) / 60;
      if (fault === "clutch") ring.rotation.z = -Math.floor(t / 1.4) * 0.5 - 0.5 * smooth(0.9, 1.1, t % 1.4);
      if (fault === "axle") {
        axle.rotation.y = 0.16 * Math.sin(t * 5);
        nut.rotation.z = 0.5 * Math.sin(t * 1.1);
        nut.position.z = 0.32 + 0.03 * Math.sin(t * 1.1);
      }
      for (let i = 0; i < 10; i++) {
        const k = (t * 0.6 + i / 10) % 1;
        v.set(Math.sin(i * 2.4) * k * 0.4, top - 0.1 + k * 0.1 - k * k * 0.6, 0.12 + 0.25 * k * Math.abs(Math.cos(i)));
        chips.setMatrixAt(i, m4.compose(v, q.setFromEuler(e.set(k * 9 + i, i, k * 5)), one));
      }
      chips.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The pedal-assist disc: a ring of magnets passing a sensor that blinks for each one it sees. */
export function sensor(T: Three, own: Own, fault: string): Bench {
  const { mat, lit, box, rod, put, wire } = shop(T, own);
  const root = new T.Group();
  const disc = new T.Group();
  root.add(disc);
  const plate = rod(0.5, 0.05, mat(0x1d2632, { roughness: 0.6 }), 64);
  plate.rotation.x = Math.PI / 2;
  disc.add(plate, new T.Mesh(own(new T.TorusGeometry(0.5, 0.025, 12, 72)), mat(0x3b4a5c)));
  const count = 12;
  const lost = fault === "magnet" ? 3 : -1;
  const hole = new T.Group();
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const m = i === lost ? new T.Mesh(own(new T.TorusGeometry(0.05, 0.01, 8, 28)), lit(BAD, 2.4)) : rod(0.05, 0.05, mat(0xdfe5ec, { metalness: 0.6, roughness: 0.2 }));
    if (i !== lost) m.rotation.x = Math.PI / 2;
    put(m, Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.03, i === lost ? hole : disc);
  }
  disc.add(hole);
  const shaft = rod(0.09, 0.6, mat(0xaeb8c4, { metalness: 0.55, roughness: 0.3 }));
  shaft.rotation.x = Math.PI / 2;
  root.add(shaft);
  const arm = put(new T.Group(), 0, 0.4, 0.11, root);
  arm.add(box(0.16, 0.2, 0.08, mat(0x0f141b), 0.02));
  const lamp = lit(GOOD, 2);
  put(new T.Mesh(own(new T.SphereGeometry(0.022, 14, 10)), lamp), 0, 0.05, 0.045, arm);
  arm.add(wire([[0, 0.1, 0], [0.06, 0.24, 0.02], [0.3, 0.3, 0.02]], 0.016, mat(0x15181d)));
  if (fault === "gap") arm.position.set(0.1, 0.5, 0.26);
  const bad = new T.Vector3();
  return {
    root,
    bad: fault === "magnet" || fault === "gap" ? bad : null,
    step(t) {
      const spin = t * 0.8;
      disc.rotation.z = -spin;
      const step = (Math.PI * 2) / count;
      const near = ((Math.PI / 2 + spin) / step) % count;
      const i = Math.round(near) % count;
      const sees = Math.abs(near - Math.round(near)) < 0.24 && i !== lost && fault !== "gap";
      const late = fault === "lag" && t % 4 < 1.2;
      lamp.emissive.setHex((i === lost && Math.abs(near - Math.round(near)) < 0.4) || fault === "gap" || late ? BAD : GOOD);
      lamp.emissiveIntensity = sees || (i === lost && lost >= 0) || fault === "gap" ? 2.8 : 0.15;
      if (fault === "gap") bad.copy(arm.position);
      else if (lost >= 0) {
        const a = lost * step - spin;
        bad.set(Math.cos(a) * 0.4, Math.sin(a) * 0.4, 0.06);
      }
    },
  };
}

/** A controller with the lid off. `sliders` floats its settings above it, `phone` puts a phone beside it. */
export function board(T: Three, own: Own, fault: string): Bench {
  const { mat, lit, box, rod, put, wire } = shop(T, own);
  const root = new T.Group();
  const alloy = mat(0x8794a3, { metalness: 0.5, roughness: 0.4 });
  const phone = fault === "phone" || fault === "phones";
  const box3 = put(new T.Group(), phone ? 0.42 : 0, fault === "sliders" ? -0.2 : 0, 0, root);
  if (phone) box3.scale.setScalar(0.72);
  put(box(1.1, 0.06, 0.7, alloy, 0.03), 0, -0.1, 0, box3);
  for (let i = 0; i < 11; i++) put(box(0.03, 0.07, 0.7, alloy, 0.008), -0.5 + i * 0.1, -0.16, 0, box3);
  put(box(1.02, 0.02, 0.62, mat(0x0f5c40, { roughness: 0.55 }), 0.01), 0, -0.05, 0, box3);
  const hot = lit(BAD, 0);
  const chip = mat(0x13171d, { roughness: 0.45 });
  const tab = mat(0xc4ccd6, { metalness: 0.6, roughness: 0.3 });
  for (let i = 0; i < 12; i++) {
    const [x, z] = [-0.42 + (i % 6) * 0.115, i < 6 ? -0.24 : -0.1];
    put(box(0.08, 0.05, 0.08, fault === "dead" && (i === 3 || i === 4) ? hot : chip, 0.008), x, -0.015, z, box3);
    put(box(0.08, 0.012, 0.03, tab, 0.004), x, -0.033, z - 0.052, box3);
  }
  for (let i = 0; i < 4; i++) {
    put(rod(0.055, 0.17, mat(0x1c2f57)), -0.4 + i * 0.135, 0.045, 0.14, box3);
    put(rod(0.045, 0.004, tab), -0.4 + i * 0.135, 0.132, 0.14, box3);
  }
  put(box(0.15, 0.025, 0.15, chip, 0.006), 0.32, -0.028, 0.02, box3);
  for (let i = 0; i < 3; i++) box3.add(wire([[0.4, -0.02, -0.18 + i * 0.07], [0.6, 0.03, -0.18 + i * 0.08], [0.86, -0.08, -0.2 + i * 0.1]], 0.022, mat([0x3b82f6, 0x22c55e, 0xf2c230][i])));
  const led = lit(GOOD, 2);
  put(new T.Mesh(own(new T.SphereGeometry(0.018, 12, 8)), led), 0.42, -0.02, 0.22, box3);

  const knobs: { knob: THREE.Object3D; mat: THREE.MeshStandardMaterial }[] = [];
  if (fault === "sliders") {
    for (let i = 0; i < 3; i++) {
      const y = 0.16 + i * 0.17;
      put(box(0.86, 0.03, 0.03, mat(0x243244), 0.012), 0, y, 0, root);
      put(box(0.3, 0.034, 0.034, lit(GOOD, 0.8), 0.012), 0, y, 0, root);
      const m = lit(GOOD, 1.8);
      knobs.push({ knob: put(box(0.06, 0.1, 0.07, m, 0.015), 0, y, 0, root), mat: m });
    }
  }
  const waves: THREE.Mesh[] = [];
  const wave = own(new T.MeshBasicMaterial({ color: 0x60a5fa, transparent: true, opacity: 0.8, side: T.DoubleSide, depthWrite: false }));
  if (phone) {
    const handset = (x: number, y: number, z: number, screen: number, s = 1) => {
      const g = put(new T.Group(), x, y, z, root);
      g.scale.setScalar(s);
      g.rotation.y = 0.35;
      g.add(box(0.36, 0.7, 0.04, mat(0x0d1117, { metalness: 0.4, roughness: 0.3 }), 0.04));
      put(box(0.32, 0.64, 0.006, lit(screen, 0.55), 0.03), 0, 0, 0.021, g);
      return g;
    };
    handset(-0.55, 0.12, 0.1, 0x2b62c9);
    if (fault === "phones") handset(0.42, 0.52, -0.25, 0x1f9c68, 0.7);
    for (let i = 0; i < 4; i++) {
      const w = new T.Mesh(own(new T.TorusGeometry(0.16, 0.009, 8, 24, 1.5)), wave.clone());
      own(w.material as THREE.Material);
      w.rotation.z = -0.75;
      root.add(w);
      waves.push(w);
    }
  }
  const off = new T.Vector3(0.02, 0.33, 0);
  return {
    root,
    bad: fault === "dead" ? new T.Vector3(-0.02, 0.03, -0.24) : phone ? new T.Vector3(0.0, 0.12, 0.1) : fault === "sliders" ? off : null,
    step(t) {
      hot.emissiveIntensity = 1.3 + Math.sin(t * 4) * 0.9;
      led.emissive.setHex(fault === "dead" ? BAD : GOOD);
      led.emissiveIntensity = fault === "dead" ? (t % 1.6 < 0.12 ? 2.5 : 0) : t % 1 < 0.5 ? 2 : 0.2;
      knobs.forEach(({ knob, mat: m }, i) => {
        const out = i === 1 ? smooth(0.6, 1.8, t % 5) - smooth(3.4, 4.4, t % 5) : 0;
        knob.position.x = i === 1 ? 0.02 + out * 0.34 : 0.06 * Math.sin(t * 0.7 + i * 2);
        if (i === 1) off.x = knob.position.x;
        m.emissive.setHex(out > 0.45 ? BAD : GOOD);
      });
      waves.forEach((w, i) => {
        const k = (t * 0.45 + i / 4) % 1;
        /* They fade out half way: nothing comes back. */
        w.position.set(-0.36 + k * 0.42, 0.12, 0.12);
        w.scale.setScalar(0.6 + k * 0.9);
        const m = w.material as THREE.MeshBasicMaterial;
        m.opacity = 0.95 * (1 - smooth(0.55, 0.95, k));
        m.color.setHex(k > 0.55 ? BAD : 0x60a5fa);
      });
    },
  };
}
