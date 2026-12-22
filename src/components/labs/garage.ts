/**
 * The garage show: what happens on the 3D bike when a part is swapped.
 *
 * The camera goes to the part, its screws spin out, the covers lift off, the old part leaves,
 * the new one is drawn as a hologram and printed solid, then it all goes back together. Two
 * complete bikes are used, the one before and the one after, and they trade places while the
 * part is off, so nothing here needs to know how a motor or a tire is built.
 */
import type * as THREE from "three";
import { framePoint, onFrame } from "./ultraBee";
import type { BuildChoices } from "../../lib/buildModel";

type Three = typeof import("three");

export type SwapKind =
  | "motor" | "controller" | "battery" | "sprocket" | "tires" | "light" | "plate" | "seat" | "brakes" | "suspension" | "paint";
export type SwapStep = "loosen" | "remove" | "scan" | "fit" | "lock";
export const SWAP_STEPS: SwapStep[] = ["loosen", "remove", "scan", "fit", "lock"];

/** Where the camera looks, and from where. `zoom` is a share of the full-bike distance. */
export interface Shot {
  at: [number, number, number];
  yaw: number;
  pitch: number;
  zoom: number;
}
export const HOME: Shot = { at: [0, 0.57, 0], yaw: 0.62, pitch: 0.22, zoom: 1 };
const REAR: [number, number, number] = [-0.635, 0.3175, 0.06];

const FIELDS: [SwapKind, (keyof BuildChoices)[]][] = [
  ["motor", ["motorId"]],
  ["controller", ["controllerId"]],
  ["battery", ["batteryId", "series", "ampHours", "caseId"]],
  ["sprocket", ["sprocketId"]],
  ["tires", ["treadId", "wheelId", "frontWheelId"]],
  ["light", ["lightId", "lensId"]],
  ["plate", ["plateId", "plateDesignId"]],
  ["seat", ["seatId"]],
  ["brakes", ["brakeId"]],
  ["suspension", ["suspId", "valvingId"]],
  ["paint", ["colorId", "skinId", "frameFinishId", "wheelFinishId", "rimColorId", "spokeColorId"]],
];

/** The part a new build differs by. More than two at once is a whole new bike: scan it all. */
export function swapKind(a: BuildChoices, b: BuildChoices): SwapKind | null {
  const hit = FIELDS.filter(([, keys]) => keys.some((k) => (a[k] ?? null) !== (b[k] ?? null))).map(([k]) => k);
  return hit.length > 2 ? "paint" : (hit[0] ?? null);
}

export function shotOf(kind: SwapKind, hub: boolean): Shot {
  switch (kind) {
    case "motor":
      return hub ? { at: REAR, yaw: 0.42, pitch: 0.14, zoom: 0.46 } : { at: [-0.06, 0.4, 0.05], yaw: 0.42, pitch: 0.1, zoom: 0.42 };
    case "controller":
      return { at: [-0.09, 0.78, 0], yaw: 0.5, pitch: 0.42, zoom: 0.4 };
    case "battery":
      return { at: [0.06, 0.74, 0], yaw: 0.55, pitch: 0.26, zoom: 0.58 };
    case "sprocket":
      return { at: REAR, yaw: 0.3, pitch: 0.1, zoom: 0.42 };
    case "tires":
      return { at: [0, 0.38, 0], yaw: 0.72, pitch: 0.1, zoom: 0.86 };
    case "light":
    case "plate":
      return { at: [0.43, 1.02, 0], yaw: 1.1, pitch: 0.14, zoom: 0.4 };
    case "seat":
      return { at: [-0.28, 0.86, 0], yaw: 0.6, pitch: 0.4, zoom: 0.5 };
    case "brakes":
      return { at: [0.61, 0.33, 0], yaw: 2.75, pitch: 0.1, zoom: 0.42 };
    case "suspension":
      return { at: [0.42, 0.66, 0], yaw: 0.85, pitch: 0.12, zoom: 0.62 };
    default:
      return { ...HOME, yaw: 0.8, zoom: 0.94 };
  }
}

type Vec = [number, number, number];
interface Recipe {
  body: RegExp;
  /** How far, and which way, the part leaves. */
  out: Vec;
  cover?: RegExp;
  coverOut?: Vec;
  /** Screw heads: position, and the side of the bike they back out of. */
  screws: Vec[];
  axis: Vec;
}
const circle = (x: number, y: number, r: number, z: number, n: number): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + 0.3;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
  });
const TANK: Vec[] = [[-0.09, 0.85, 0.1], [0, 0.862, 0.1], [0.09, 0.87, 0.098], [0.16, 0.88, 0.09]];
const LAMP = /^ub_(headlight\w*|baja_\w+|bar_(body|bezel|optic|led|lens))$/;

function recipe(kind: SwapKind, hub: boolean, stockLamp: boolean): Recipe | null {
  const z: Vec = [0, 0, 1];
  switch (kind) {
    case "motor":
      return hub
        ? { body: /^ub_(hub_motor$|motor$|motor_fin|motor_terminal|cable_phase)/, cover: /^ub_(hub_motor_cap|motor_cover|motor_bolts)$/, coverOut: [0, 0, 0.3], out: [0, 0, 0.55], screws: circle(REAR[0], REAR[1], 0.07, 0.07, 6), axis: z }
        : { body: /^ub_(motor$|motor_fin|motor_terminal|hub_motor$|cable_phase)/, cover: /^ub_(motor_cover|motor_bolts|hub_motor_cap)$/, coverOut: [0, 0, 0.26], out: [0, 0, 0.5], screws: circle(-0.058, 0.393, 0.082, 0.147, 6), axis: z };
    case "controller":
      return { body: /^ub_(controller\w*|shunt_plate|cable_phase\w*|cable_power\w*)$/, cover: /^ub_fair_medium$/, coverOut: [0.1, 0.34, 0], out: [0, 0.24, 0.24], screws: TANK, axis: z };
    case "battery":
      return { body: /^ub_battery$/, cover: /^ub_fair_medium$/, coverOut: [-0.16, 0.52, -0.1], out: [0, 0.46, 0], screws: TANK, axis: z };
    case "sprocket":
      return { body: /^ub_(sprocket_r|sprocket_drive|chain)$/, out: [0, 0, 0.42], screws: circle(REAR[0], REAR[1], 0.047, 0.088, 5), axis: z };
    case "tires":
      return { body: /^ub_tire/, out: [0, 0, 0.62], screws: [[REAR[0], REAR[1], 0.13], [0.635, REAR[1], 0.1]], axis: z };
    case "light":
      return { body: LAMP, cover: stockLamp ? /^ub_plate/ : undefined, coverOut: [0.24, 0.22, 0], out: [0.36, 0.02, 0], screws: [[0.4, 1.03, 0.075], [0.4, 1.03, -0.075]], axis: [1, 0, 0] };
    case "plate":
      return { body: /^ub_plate/, out: [0.36, 0.08, 0], screws: [[0.52, 0.92, 0.07], [0.52, 0.92, -0.07], [0.48, 1.03, 0.07], [0.48, 1.03, -0.07]], axis: [1, 0, 0] };
    case "seat":
      return { body: /^ub_seat$/, out: [-0.08, 0.38, 0], screws: [[-0.34, 0.82, 0.105], [-0.22, 0.81, 0.105]], axis: z };
    case "brakes":
      return { body: /^ub_(disc_|caliper_)/, out: [0, 0, -0.4], screws: circle(0.635, REAR[1], 0.032, -0.07, 6), axis: [0, 0, -1] };
    case "suspension":
      return { body: /^ub_fork_(outer|cap|stanchion|guard)$/, out: [-0.21, 0.45, 0], screws: [[0.33, 0.98, 0.13], [0.33, 0.98, -0.13], [0.36, 0.9, 0.13], [0.36, 0.9, -0.13]], axis: [1, 0, 0] };
    default:
      return null;
  }
}

/** Seconds at which each beat starts and ends. */
const T_SCREW = [0.45, 1.05];
const T_COVER = [0.9, 1.45];
const T_OUT = [1.3, 1.95];
const T_SCAN = [1.95, 2.95];
const T_IN = [2.95, 3.5];
const T_COVER_ON = [3.4, 3.9];
const T_SCREW_ON = [3.75, 4.35];
const T_END = 5.4;
/** Seconds a scan-only pass lasts. */
const SCAN_END = 2.1;
const PAINT_SCAN = [0.6, 2.4];
const PAINT_END = 3.2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const span = (t: number, [a, b]: number[]) => clamp01((t - a) / (b - a));
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
/** Arrives a touch too far and settles back, like a part seating home. */
const seat = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;

interface Piece {
  o: THREE.Object3D;
  home: THREE.Vector3;
  /** Turns a direction in the bike's frame into the piece's own parent frame. */
  spin: THREE.Quaternion;
}

export interface Garage {
  /** Begin. Both bikes must be in the scene; `next` stays hidden until the part is off. */
  start(prev: THREE.Object3D, next: THREE.Object3D, kind: SwapKind, wasHub: boolean, isHub: boolean, stockLamp: boolean): void;
  /** A setting change: the part is lit and scanned where it sits, nothing comes off. */
  scan(root: THREE.Object3D, kind: SwapKind, hub: boolean): void;
  busy(): boolean;
  /** The middle of the part being worked on, or null while nothing is. */
  focus(): THREE.Vector3 | null;
  /** Advance. Returns the step on show, or null once the swap is over. */
  step(dt: number, camera: THREE.Camera): SwapStep | null;
  /** True once, on the frame the two bikes trade places. */
  traded(): boolean;
  /** Jump to the end, with the new bike fully assembled. */
  finish(): void;
  dispose(): void;
}

export function createGarage(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, glow: () => THREE.Color, onStep: (s: SwapStep) => void): Garage {
  const fxRoot = new T.Group();
  fxRoot.visible = false;
  scene.add(fxRoot);

  /* Hex screw heads with a shank, reused by every swap. */
  const boltMat = new T.MeshStandardMaterial({ color: 0xd8dde4, metalness: 0.95, roughness: 0.25 });
  const headGeo = new T.CylinderGeometry(0.0085, 0.0085, 0.007, 6).rotateX(Math.PI / 2);
  const shankGeo = new T.CylinderGeometry(0.004, 0.004, 0.026, 8).rotateX(Math.PI / 2).translate(0, 0, -0.015);
  const bolts = Array.from({ length: 6 }, () => {
    const g = new T.Group();
    g.add(new T.Mesh(headGeo, boltMat), new T.Mesh(shankGeo, boltMat));
    fxRoot.add(g);
    return g;
  });

  const boltRoot = new T.Group();
  onFrame(boltRoot);
  boltRoot.add(...bolts);
  fxRoot.add(boltRoot);

  /* Projector rings around the part, always facing the camera. */
  const lineMat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, depthTest: false });
  const ringGeos = [
    new T.RingGeometry(0.2, 0.203, 72, 1, 0, 4.4),
    new T.RingGeometry(0.225, 0.234, 72, 1, 0.4, 1.1),
    new T.RingGeometry(0.225, 0.234, 72, 1, 3.5, 1.1),
    new T.RingGeometry(0.252, 0.254, 72, 1, 0, 5.6),
  ];
  const rings = new T.Group();
  ringGeos.forEach((g) => rings.add(new T.Mesh(g, lineMat)));
  const tickGeo = new T.PlaneGeometry(0.012, 0.0022);
  const ticks = new T.InstancedMesh(tickGeo, lineMat, 48);
  const m4 = new T.Matrix4();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    ticks.setMatrixAt(i, m4.makeRotationZ(a).setPosition(Math.cos(a) * 0.268, Math.sin(a) * 0.268, 0));
  }
  rings.add(ticks);
  fxRoot.add(rings);

  /* The print line, and the sparks as the last screws bite. */
  const sheetMat = new T.MeshBasicMaterial({ transparent: true, opacity: 0, side: T.DoubleSide, depthWrite: false, blending: T.AdditiveBlending });
  const sheetGeo = new T.PlaneGeometry(1, 1);
  const sheet = new T.Mesh(sheetGeo, sheetMat);
  fxRoot.add(sheet);
  const SPARKS = 90;
  const sparkPos = new Float32Array(SPARKS * 3);
  const sparkVel = new Float32Array(SPARKS * 3);
  const sparkGeo = new T.BufferGeometry();
  sparkGeo.setAttribute("position", new T.BufferAttribute(sparkPos, 3));
  const sparkMat = new T.PointsMaterial({ color: 0xffc46b, size: 0.009, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending });
  const sparks = new T.Points(sparkGeo, sparkMat);
  sparks.frustumCulled = false;
  fxRoot.add(sparks);
  const flash = new T.PointLight(0xffffff, 0, 1.6, 2);
  fxRoot.add(flash);

  const holoMat = new T.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  let holos: { line: THREE.LineSegments; of: THREE.Object3D }[] = [];
  const plane = new T.Plane(new T.Vector3(0, -1, 0), 0);
  const planeBack = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let clipped: THREE.Material[] = [];

  let t = -1;
  let last: SwapStep | null = null;
  let plan: Recipe | null = null;
  let planOut: Recipe | null = null;
  let prev: THREE.Object3D | null = null;
  let next: THREE.Object3D | null = null;
  let scanOnly = false;
  let didTrade = false;
  let tradeSeen = true;
  let sparked = false;
  let bodyOld: Piece[] = [];
  let coverOld: Piece[] = [];
  let bodyNew: Piece[] = [];
  let coverNew: Piece[] = [];
  const box = new T.Box3();
  const mid = new T.Vector3();
  const size = new T.Vector3();
  const off = new T.Vector3();
  const face = new T.Vector3();

  const gather = (root: THREE.Object3D, match?: RegExp): Piece[] => {
    const out: Piece[] = [];
    if (!match) return out;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      if (!match.test(o.name)) return;
      const spin = new T.Quaternion();
      o.parent?.getWorldQuaternion(spin);
      out.push({ o, home: o.position.clone(), spin: spin.invert() });
    });
    return out;
  };
  const shift = (list: Piece[], [x, y, z]: Vec, k: number) => {
    for (const p of list) p.o.position.copy(p.home).add(off.set(x * k, y * k, z * k).applyQuaternion(p.spin));
  };
  const show = (list: Piece[], on: boolean) => {
    for (const p of list) p.o.visible = on;
  };
  const measure = (list: Piece[]) => {
    box.makeEmpty();
    for (const p of list) box.expandByObject(p.o);
    if (box.isEmpty()) box.set(new T.Vector3(-0.9, 0, -0.2), new T.Vector3(0.9, 1.15, 0.2));
    box.getCenter(mid);
    box.getSize(size);
  };
  const clip = (root: THREE.Object3D[], planes: THREE.Plane[]) => {
    for (const r of root)
      r.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (!m || Array.isArray(m)) return;
        m.clippingPlanes = planes;
        clipped.push(m);
      });
  };
  const unclip = () => {
    for (const m of clipped) m.clippingPlanes = null;
    clipped = [];
    renderer.localClippingEnabled = false;
  };
  const dropHolos = () => {
    for (const h of holos) {
      h.line.removeFromParent();
      h.line.geometry.dispose();
    }
    holos = [];
  };
  const makeHolos = (list: Piece[]) => {
    for (const p of list)
      p.o.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || holos.length > 24) return;
        const line = new T.LineSegments(new T.EdgesGeometry(mesh.geometry, 32), holoMat);
        line.matrixAutoUpdate = false;
        fxRoot.add(line);
        holos.push({ line, of: mesh });
      });
  };
  const trade = () => {
    didTrade = true;
    tradeSeen = false;
    if (prev) prev.visible = false;
    if (next) next.visible = true;
  };
  const burst = (at: THREE.Vector3) => {
    sparked = true;
    for (let i = 0; i < SPARKS; i++) {
      const src = plan && plan.screws.length ? framePoint(plan.screws[i % plan.screws.length]) : [at.x, at.y, at.z];
      sparkPos.set(src, i * 3);
      const a = Math.random() * Math.PI * 2;
      const v = 0.25 + Math.random() * 0.9;
      const ax = plan?.axis ?? [0, 0, 1];
      sparkVel.set([Math.cos(a) * v + ax[0] * 0.5, Math.abs(Math.sin(a)) * v + 0.2, Math.cos(a * 2) * v * 0.6 + ax[2] * 0.6], i * 3);
    }
  };

  const end = () => {
    if (!didTrade) trade();
    shift(bodyNew, [0, 0, 0], 0);
    shift(coverNew, [0, 0, 0], 0);
    show(bodyNew, true);
    show(coverNew, true);
    unclip();
    dropHolos();
    fxRoot.visible = false;
    flash.intensity = 0;
    t = -1;
    last = null;
  };

  const placeBolts = (r: Recipe, outK: number, visible: boolean) => {
    bolts.forEach((b, i) => {
      const s = r.screws[i];
      b.visible = visible && !!s;
      if (!s) return;
      const k = clamp01(outK * 1.5 - (i / r.screws.length) * 0.5);
      b.position.set(s[0] + r.axis[0] * k * 0.2, s[1] + r.axis[1] * k * 0.2 + Math.sin(k * Math.PI) * 0.015, s[2] + r.axis[2] * k * 0.2);
      face.set(...framePoint([b.position.x, b.position.y, b.position.z])).add(off.set(...r.axis));
      b.lookAt(face);
      b.rotateZ(k * 26);
      b.scale.setScalar(k > 0.92 ? (1 - k) / 0.08 : 1);
    });
  };

  return {
    busy: () => t >= 0,
    focus: () => (t >= 0 ? mid : null),
    scan(root, what, hub) {
      prev = next = null;
      planOut = plan = recipe(what, hub, false);
      scanOnly = didTrade = tradeSeen = true;
      last = null;
      t = 0;
      fxRoot.visible = true;
      bodyOld = coverOld = coverNew = [];
      bodyNew = plan ? gather(root, plan.body) : [{ o: root, home: root.position.clone(), spin: new T.Quaternion() }];
      measure(bodyNew);
      const c = glow();
      for (const m of [lineMat, sheetMat, holoMat]) m.color.copy(c);
      flash.color.copy(c);
      flash.intensity = 0;
      sparkMat.opacity = 0;
      placeBolts({ screws: [], axis: [0, 0, 1], body: /^$/, out: [0, 0, 0] }, 0, false);
      if (plan) makeHolos(bodyNew);
    },
    traded: () => {
      if (tradeSeen) return false;
      tradeSeen = true;
      return true;
    },
    start(a, b, what, wasHub, isHub, stockLamp) {
      prev = a;
      next = b;
      planOut = recipe(what, wasHub, stockLamp);
      plan = recipe(what, isHub, stockLamp);
      scanOnly = didTrade = false;
      sparked = false;
      last = null;
      t = 0;
      next.visible = false;
      fxRoot.visible = true;
      bodyOld = planOut ? gather(a, planOut.body) : [];
      coverOld = planOut ? gather(a, planOut.cover) : [];
      bodyNew = plan ? gather(b, plan.body) : [];
      coverNew = plan ? gather(b, plan.cover) : [];
      const c = glow();
      for (const m of [lineMat, sheetMat, holoMat]) m.color.copy(c);
      flash.color.copy(c);
      measure(bodyOld);
      if (!plan) {
        /* Paint, or a whole different bike: one bright sheet sweeps along it, old on one side. */
        renderer.localClippingEnabled = true;
        next.visible = true;
        plane.normal.set(-1, 0, 0);
        planeBack.normal.set(1, 0, 0);
        clip([b], [plane]);
        clip([a], [planeBack]);
      }
    },
    step(dt, camera) {
      if (t < 0) return null;
      t += dt;
      const say = (s: SwapStep) => {
        if (s === last) return s;
        last = s;
        onStep(s);
        return s;
      };
      rings.position.copy(mid);
      rings.quaternion.copy(camera.quaternion);
      rings.children.forEach((r, i) => (r.rotation.z += dt * [0.5, -1.1, -1.1, 0.25, -0.35][i]));

      if (scanOnly) {
        const k = inOut(span(t, [0.35, 1.5]));
        const fade = clamp01(t / 0.3) * clamp01((SCAN_END - t) / 0.4);
        rings.scale.setScalar(Math.min(1.9, Math.max(size.x, size.y, 0.12) / 0.4 + 0.14));
        lineMat.opacity = 0.6 * fade;
        holoMat.opacity = 0.9 * fade;
        sheet.visible = k > 0 && k < 1;
        sheet.rotation.set(-Math.PI / 2, 0, 0);
        sheet.position.set(mid.x, box.min.y + size.y * k, mid.z);
        sheet.scale.set(size.x + 0.08, size.z + 0.08, 1);
        sheetMat.opacity = 0.4;
        for (const h of holos) {
          h.of.updateWorldMatrix(true, false);
          h.line.matrix.copy(h.of.matrixWorld);
        }
        flash.position.copy(mid).setZ(mid.z + 0.3);
        flash.intensity = Math.max(0, 3 * (1 - Math.abs(t - 1.55) / 0.2));
        if (t >= SCAN_END) {
          end();
          return null;
        }
        return say(k < 1 ? "scan" : "lock");
      }

      if (!plan || !planOut) {
        const k = inOut(span(t, PAINT_SCAN));
        const x = -1.35 + k * 2.5;
        plane.constant = x;
        planeBack.constant = -x;
        sheet.visible = true;
        sheet.rotation.set(0, Math.PI / 2, 0);
        sheet.position.set(x, 0.58, 0);
        sheet.scale.set(0.9, 1.3, 1);
        sheetMat.opacity = k > 0 && k < 1 ? 0.22 : 0;
        lineMat.opacity = 0;
        placeBolts({ screws: [], axis: [0, 0, 1], body: /^$/, out: [0, 0, 0] }, 0, false);
        if (k >= 1 && !didTrade) {
          trade();
          unclip();
        }
        if (t >= PAINT_END) {
          end();
          return null;
        }
        return say(k <= 0 ? "loosen" : k < 1 ? "scan" : "lock");
      }

      /* Rings close in on the part, hold while it is being worked on, then open and fade. */
      const ringIn = inOut(span(t, [0.1, 0.7]));
      const ringOut = span(t, [T_SCREW_ON[1], T_SCREW_ON[1] + 0.5]);
      const reach = Math.max(size.x, size.y, 0.12) / 0.4;
      rings.scale.setScalar(Math.min(1.7, reach + 0.12) * (1.7 - 0.7 * ringIn + ringOut * 0.5));
      lineMat.opacity = 0.62 * ringIn * (1 - ringOut);

      if (!didTrade) {
        placeBolts(planOut, inOut(span(t, T_SCREW)), t > 0.3);
        shift(coverOld, planOut.coverOut ?? [0, 0, 0], inOut(span(t, T_COVER)));
        shift(bodyOld, planOut.out, inOut(span(t, T_OUT)));
        sheet.visible = false;
        if (t >= T_OUT[1]) {
          trade();
          shift(coverNew, plan.coverOut ?? [0, 0, 0], 1);
          shift(bodyNew, plan.out, 1);
          next?.updateMatrixWorld(true);
          measure(bodyNew);
          if (bodyNew.length) {
            makeHolos(bodyNew);
            renderer.localClippingEnabled = true;
            plane.normal.set(0, -1, 0);
            clip(bodyNew.map((p) => p.o), [plane]);
          }
        }
        if (t < T_OUT[1]) return say(t < T_COVER[0] ? "loosen" : "remove");
      }

      /* The hologram draws itself, then the solid part is printed up through it. */
      const scan = span(t, T_SCAN);
      const print = inOut(clamp01((scan - 0.3) / 0.7));
      const seated = span(t, T_IN);
      const top = box.min.y + (size.y + 0.02) * print;
      plane.constant = seated > 0 ? 99 : top;
      sheet.visible = scan > 0.3 && scan < 1;
      sheet.rotation.set(-Math.PI / 2, 0, 0);
      sheet.position.set(mid.x, top, mid.z);
      sheet.scale.set(size.x + 0.06, size.z + 0.06, 1);
      sheetMat.opacity = 0.35;
      shift(bodyNew, plan.out, 1 - seat(seated));
      shift(coverNew, plan.coverOut ?? [0, 0, 0], 1 - seat(span(t, T_COVER_ON)));
      holoMat.opacity = Math.min(1, scan * 4) * 0.75 * (1 - span(t, [T_IN[0], T_IN[1]]));
      for (const h of holos) {
        h.of.updateWorldMatrix(true, false);
        h.line.matrix.copy(h.of.matrixWorld);
        h.line.visible = holoMat.opacity > 0.01;
      }
      if (seated > 0) {
        box.makeEmpty();
        for (const p of bodyNew) box.expandByObject(p.o);
        if (!box.isEmpty()) box.getCenter(mid);
      }
      const drive = inOut(span(t, T_SCREW_ON));
      placeBolts(plan, 1 - drive, t >= T_SCREW_ON[0]);
      if (drive >= 1 && !sparked) burst(mid);
      const since = t - T_SCREW_ON[1];
      flash.position.copy(mid);
      flash.position.z += 0.25;
      flash.intensity = Math.max(0, 5 * (1 - Math.abs(t - T_IN[1]) / 0.18), since > 0 ? 6 * (1 - since / 0.4) : 0);
      sparkMat.opacity = since > 0 ? clamp01(1 - since / 0.75) : 0;
      if (since > 0 && since < 0.8) {
        for (let i = 0; i < SPARKS; i++) {
          sparkVel[i * 3 + 1] -= 3.2 * dt;
          for (let j = 0; j < 3; j++) sparkPos[i * 3 + j] += sparkVel[i * 3 + j] * dt * 0.6;
        }
        sparkGeo.attributes.position.needsUpdate = true;
      }
      if (t >= T_END) {
        end();
        return null;
      }
      return say(t < T_SCAN[1] ? "scan" : t < T_SCREW_ON[1] ? "fit" : "lock");
    },
    finish: () => {
      if (t >= 0) end();
    },
    dispose() {
      dropHolos();
      unclip();
      fxRoot.removeFromParent();
      for (const g of [headGeo, shankGeo, tickGeo, sheetGeo, sparkGeo, ...ringGeos]) g.dispose();
      for (const m of [boltMat, lineMat, sheetMat, sparkMat, holoMat]) m.dispose();
      ticks.dispose();
    },
  };
}
