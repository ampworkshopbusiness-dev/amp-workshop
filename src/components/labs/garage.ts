/**
 * The garage show: what happens on the 3D bike when a part is swapped.
 *
 * The camera goes to the part and the job is done in the order a mechanic does it: a tool goes
 * from bolt to bolt, the axle
 * slides out before the wheel, the wheel comes off before the tire, the chain before the
 * sprocket. The new part is drawn as a hologram and printed solid, then the same moves run
 * backwards. Two
 * complete bikes are used, the one before and the one after, and they trade places while the
 * part is off, so nothing here needs to know how a motor or a tire is built.
 */
import { MOD_LIST, modLevel, type ModId } from "../../data/mods";
import type * as THREE from "three";
import { bend, shapeOf } from "./chassis";
import { createTools, type ToolId } from "./tools";
import { onFrame } from "./ultraBee";
import type { BuildChoices } from "../../lib/buildModel";

type Three = typeof import("three");

export type SwapKind =
  | "motor" | "controller" | "battery" | "sprocket" | "tires" | "light" | "bars" | "plate" | "seat" | "brakes" | "suspension" | "shock" | "frame" | "paint";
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
  ["shock", ["rearShockId"]],
  ["frame", ["chassisId"]],
  ["paint", ["colorId", "skinId", "frameFinishId", "wheelFinishId", "rimColorId", "spokeColorId", "sprocketColorId", "chainColorId", "barColorId", "gripColorId", "frontFenderColorId", "rearFenderColorId", "panelColorId", "pegColorId"]],
];

/** Where each mod is fitted, so the bike can act it out. */
const MOD_AT: Record<ModId, SwapKind> = { fairing: "paint", discs: "tires", lighten: "paint", winding: "motor", second: "tires", cells: "battery", wiring: "controller", bearings: "tires" };

/** The one mod two builds differ by, with its name and level for the caption. */
export function modChange(a: BuildChoices, b: BuildChoices): { kind: SwapKind; title: string; detail: string } | null {
  const hit = MOD_LIST.filter((m) => (a.mods?.[m.id] ?? 0) !== (b.mods?.[m.id] ?? 0));
  if (!hit.length) return null;
  return { kind: hit.length > 1 ? "paint" : MOD_AT[hit[0].id], title: hit.length > 1 ? "" : hit[0].label, detail: hit.length > 1 ? "" : modLevel(hit[0].id, b.mods).label };
}

/** The part a new build differs by. More than two at once is a whole new bike: scan it all. */
export function swapKind(a: BuildChoices, b: BuildChoices): SwapKind | null {
  const hit = FIELDS.filter(([, keys]) => keys.some((k) => (a[k] ?? null) !== (b[k] ?? null))).map(([k]) => k);
  return hit.length > 2 ? "paint" : (hit[0] ?? modChange(a, b)?.kind ?? null);
}

export function shotOf(kind: SwapKind, hub: boolean): Shot {
  switch (kind) {
    case "motor":
      return hub ? { at: [-0.86, 0.34, 0.1], yaw: 0.5, pitch: 0.16, zoom: 0.68 } : { at: [-0.06, 0.4, 0.05], yaw: 0.42, pitch: 0.1, zoom: 0.5 };
    case "controller":
      return { at: [-0.09, 0.78, 0], yaw: 0.5, pitch: 0.42, zoom: 0.4 };
    case "battery":
      return { at: [0.06, 0.74, 0], yaw: 0.55, pitch: 0.26, zoom: 0.58 };
    case "sprocket":
      return { at: [-0.72, 0.36, 0.1], yaw: 0.4, pitch: 0.14, zoom: 0.68 };
    case "tires":
      return { at: [0, 0.38, 0], yaw: 0.7, pitch: 0.14, zoom: 1.06 };
    case "light":
    case "bars":
    case "plate":
      return { at: [0.43, 1.02, 0], yaw: 1.1, pitch: 0.14, zoom: 0.4 };
    case "seat":
      return { at: [-0.28, 0.86, 0], yaw: 0.6, pitch: 0.4, zoom: 0.5 };
    case "brakes":
      return { at: [0.76, 0.36, -0.05], yaw: 2.7, pitch: 0.13, zoom: 0.68 };
    case "suspension":
      return { at: [0.4, 0.52, 0], yaw: 0.62, pitch: 0.12, zoom: 0.92 };
    case "shock":
      return { at: [-0.14, 0.6, 0.05], yaw: 0.35, pitch: 0.16, zoom: 0.46 };
    default:
      return { ...HOME, yaw: 0.8, zoom: 0.94 };
  }
}

type Vec = [number, number, number];
/** One thing a mechanic does: some pieces travel along a path, during a share of the job. */
interface Move {
  of: RegExp;
  path: Vec[];
  when: [number, number];
  /** For the chain: which sprocket it comes off. It goes slack as it moves. */
  off?: "front" | "rear";
}
/** A tool at work: which one, on which bolts, during what share of the job. */
interface Cue {
  tool: ToolId;
  /** Where each bolt head sits on the midsize bike, and which way it backs out. */
  bolts: [at: Vec, out: Vec][];
  when: [number, number];
  /** The piece the bolts are on, when it has already moved. */
  rides?: Move;
  /** The part they belong to, which says how another frame shifts them. */
  part?: string;
  /** Bolts the model has as pieces of their own. They give their exact place, and hide while they are out. */
  real?: RegExp;
  /** The nut or axle being worked on is already a piece of the bike, so no extra bolt is drawn. */
  bare?: boolean;
}
interface Recipe {
  /** The part that is new. It is what gets drawn and printed. */
  body: RegExp;
  /** Taking it apart, in order. Fitting is the same list run backwards. */
  moves: Move[];
  cues: Cue[];
  /** Seconds the teardown takes. */
  secs: number;
  /** Share of it that is only undoing bolts. */
  open: number;
  /** The bike goes up on a stand, because a wheel comes off. */
  stand?: boolean;
}
const OUT_R: Vec = [0, 0, 1];
const OUT_L: Vec = [0, 0, -1];
/** The same bolt on the right and the left of the bike. */
const pair = (x: number, y: number, z: number): Cue["bolts"] => [[[x, y, z], OUT_R], [[x, y, -z], OUT_L]];
const on = (out: Vec, ...at: Vec[]): Cue["bolts"] => at.map((v) => [v, out]);
/** Bolts first, then the rest of the job. */
const undo = (cue: Omit<Cue, "when">, each: number, job: Omit<Recipe, "cues" | "open"> & { cues?: Cue[]; count?: number }): Recipe => {
  const first = each * (job.count ?? cue.bolts.length);
  const secs = first + job.secs;
  const late = <X extends { when: [number, number] }>(m: X): X => ({ ...m, when: m.when.map((k) => (first + k * job.secs) / secs) as [number, number] });
  return {
    body: job.body, stand: job.stand, secs, open: first / secs,
    moves: job.moves.map(late),
    cues: [{ ...cue, when: [0, first / secs] }, ...(job.cues ?? []).map((c) => ({ ...late(c), rides: c.rides && late(c.rides) }))],
  };
};
const circle = (x: number, y: number, r: number, z: number, n: number): Vec[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [x + Math.cos(a) * r, y + Math.sin(a) * r, z];
  });
/** Along the edge of the tank cover, measured on its surface. */
const TANK = on(OUT_R, [-0.09, 0.848, 0.0725], [-0.03, 0.86, 0.0735], [0.088, 0.895, 0.09], [0.15, 0.882, 0.0985]);
const LAMP = /^ub_(headlight\w*|baja_\w+|bar_(body|bezel|optic|led|lens))$/;

/** The four bolts that hold the front plate, facing forward. */
const PLATE_BOLTS = on([1, 0, 0], [0.404, 0.945, 0.098], [0.404, 0.945, -0.098], [0.424, 0.89, -0.098], [0.424, 0.89, 0.098]);
/** The vented plate has its own, two at the sides and two low down. */
const VENTED_BOLTS = on([1, 0, 0], [0.381, 0.987, 0.106], [0.381, 0.987, -0.106], [0.439, 0.904, -0.07], [0.439, 0.904, 0.07]);
const plateBolts = (bike: THREE.Object3D) => (bike.getObjectByName("ub_plate_mesh") ? VENTED_BOLTS : PLATE_BOLTS);
const CHAIN = /^ub_chain$/;
const MID_MOTOR = /^ub_(motor$|motor_(cover|bolts|fin|terminal|gearcase|shaft|nut|casebolt)|sprocket_drive$|hub_motor$|hub_motor_cap$|cable_phase)/;
const COVER = /^ub_fair_medium$/;
/**
 * One wheel out: the axle is wrenched loose and its nut drops off the far side, it is tapped
 * through and drawn out, then the wheel rolls clear. At the back the chain is lifted off the sprocket on the way.
 */
const wheelOff = (front: boolean, a: number, b: number): { moves: Move[]; cues: Cue[]; wheel: Move } => {
  const at = (k: number) => a + (b - a) * k;
  const [x, end] = front ? [0.635, 0.116] : [-0.635, 0.125];
  const axle: Move = { of: front ? /^ub_axle_f$/ : /^ub_axle_r_pin$/, path: [[0, 0, 0.36]], when: [at(0.32), at(0.66)] };
  const wheel: Move = front
    ? { of: /^ub_wheel_front$/, path: [[0.14, -0.004, 0], [0.46, -0.004, 0]], when: [at(0.62), at(1)] }
    : { of: /^ub_wheel_rear$/, path: [[-0.14, -0.004, 0], [-0.46, -0.004, 0]], when: [at(0.7), at(1)] };
  const part = front ? "ub_axle_f" : "ub_axle_r";
  return {
    wheel,
    moves: [
      { of: front ? /^ub_axle_f_nut$/ : /^ub_axle_r_nut$/, path: [[0, 0, -0.05], [0, -0.16, -0.12]], when: [at(0.2), at(0.34)] },
      axle,
      ...(front ? [] : [{ of: CHAIN, path: [[0, 0, 0.044]] as Vec[], when: [at(0.5), at(0.72)] as [number, number], off: "rear" as const }]),
      wheel,
    ],
    cues: [
      { tool: "ratchet", bolts: on(OUT_R, [x, 0.3175, end]), when: [at(0), at(0.24)], part, bare: true },
      { tool: "hammer", bolts: on(OUT_L, [x, 0.3175, -end]), when: [at(0.28), at(0.52)], rides: axle, part, bare: true },
    ],
  };
};

function recipe(kind: SwapKind, hub: boolean, stockLamp: boolean, resized = false, front = PLATE_BOLTS): Recipe | null {
  switch (kind) {
    case "motor": {
      if (!hub)
        return undo({ tool: "impact", bolts: [], real: /^ub_motor_casebolt$/ }, 0.3, {
          count: 6,
          body: MID_MOTOR,
          moves: [
            { of: CHAIN, path: [[0, 0, 0.044]], when: [0, 0.34], off: "front" },
            /* The small sprocket is on the motor's own shaft, so the two come out as one piece. */
            { of: MID_MOTOR, path: [[0, -0.03, 0], [0, -0.03, 0.46]], when: [0.36, 1] },
          ],
          secs: 1.7,
        });
      /* A hub motor lives in the wheel, so the wheel comes out first. */
      const w = wheelOff(false, 0, 0.56);
      return {
        body: /^ub_(hub_motor$|motor$|motor_fin|motor_terminal|cable_phase)/,
        moves: [
          ...w.moves,
          { of: /^ub_(hub_motor_cap|motor_cover)$/, path: [[0, 0, 0.42]], when: [0.76, 0.88] },
          { of: /^ub_(hub_motor$|motor$|motor_fin|motor_terminal|cable_phase)/, path: [[0, 0, 0.26]], when: [0.84, 1] },
        ],
        cues: [...w.cues, { tool: "impact", bolts: on(OUT_R, ...circle(REAR[0], REAR[1], 0.07, 0.068, 4)), when: [0.57, 0.76], rides: w.wheel, part: "ub_axle_r" }],
        secs: 5, open: 0.13, stand: true,
      };
    }
    case "controller":
      return undo({ tool: "hex", bolts: TANK }, 0.36, {
        body: /^ub_(controller\w*|shunt_plate|cable_phase\w*|cable_power\w*)$/,
        moves: [
          { of: COVER, path: [[-0.04, 0.12, 0], [0.12, 0.4, 0]], when: [0, 0.55] },
          { of: /^ub_(controller\w*|shunt_plate|cable_phase\w*|cable_power\w*)$/, path: [[0, 0.16, 0], [0, 0.24, 0.24]], when: [0.45, 1] },
        ],
        secs: 1.4,
      });
    case "battery":
      return undo({ tool: "hex", bolts: TANK }, 0.36, {
        body: /^ub_battery$/,
        moves: [
          { of: COVER, path: [[-0.04, 0.12, 0], [-0.42, 0.5, -0.12]], when: [0, 0.34] },
          /* Unplugged first, then the whole pack comes straight up out of the frame. */
          { of: /^ub_cable_power/, path: [[-0.03, 0.05, 0.02]], when: [0.3, 0.44] },
          { of: /^ub_battery$/, path: [[0, 0.44, 0], [0.12, 0.5, 0.34]], when: [0.42, 1] },
        ],
        secs: 2.2,
      });
    case "sprocket": {
      const w = wheelOff(false, 0, 0.56);
      return {
        body: /^ub_sprocket_r$/,
        moves: [...w.moves, { of: /^ub_sprocket_r$/, path: [[0, 0, 0.3]], when: [0.86, 1] }],
        /* Six bolts round the carrier, reached once the wheel is out. */
        cues: [...w.cues, { tool: "impact", bolts: on(OUT_R, ...circle(REAR[0], REAR[1], 0.034, 0.086, 6)), when: [0.57, 0.86], rides: w.wheel, part: "ub_axle_r" }],
        secs: 5, open: 0.13, stand: true,
      };
    }
    case "tires": {
      const [f, w] = [wheelOff(true, 0, 0.44), wheelOff(false, 0.34, 0.8)];
      return {
        /* Another size means another rim: the whole wheel is new, not just the rubber. */
        body: resized ? /^ub_(tire|rim_|spokes_)/ : /^ub_tire/,
        moves: [...f.moves, ...w.moves, { of: resized ? /^ub_(tire|rim_|spokes_)/ : /^ub_tire/, path: [[0, 0, 0.4]], when: [0.82, 1] }],
        cues: [...f.cues, ...w.cues],
        secs: 4.6, open: 0.1, stand: true,
      };
    }
    case "light":
      return undo({ tool: "hex", bolts: stockLamp ? front : pair(0.4, 1.058, 0.067) }, 0.36, {
        body: LAMP,
        moves: [
          ...(stockLamp ? [{ of: /^ub_plate/, path: [[0.16, 0, 0], [0.2, 0.26, 0]], when: [0, 0.5] } as Move] : []),
          { of: LAMP, path: [[0.12, 0, 0], [0.36, 0.02, 0]], when: [stockLamp ? 0.45 : 0, 1] },
        ],
        secs: 1.1,
      });
    /* Only ever looked over: the height is a setting. */
    case "bars":
      return { body: /^ub_(bar$|grip|display$|throttle|lever)/, moves: [], cues: [], secs: 0, open: 0 };
    case "plate":
      return undo({ tool: "hex", bolts: front }, 0.34, { body: /^ub_plate/, moves: [{ of: /^ub_plate/, path: [[0.1, 0, 0], [0.36, 0.08, 0]], when: [0, 1] }], secs: 0.9 });
    case "seat":
      /* Two side bolts, then it slides back off its hook and lifts. */
      return undo({ tool: "hex", bolts: on(OUT_R, [-0.33, 0.838, 0.1085], [-0.25, 0.818, 0.1055]) }, 0.45, {
        body: /^ub_seat$/, moves: [{ of: /^ub_seat$/, path: [[-0.07, 0.015, 0], [-0.1, 0.36, 0]], when: [0, 1] }], secs: 1.2,
      });
    case "brakes": {
      const [f, w] = [wheelOff(true, 0.16, 0.56), wheelOff(false, 0.46, 0.88)];
      return undo({ tool: "hex", bolts: on(OUT_L, [0.513, 0.334, -0.083], [0.536, 0.39, -0.083], [-0.531, 0.361, -0.105], [-0.568, 0.408, -0.105]), part: "ub_caliper" }, 0.36, {
        body: /^ub_(disc_|caliper_|rotor_guard_)/,
        moves: [
          { of: /^ub_rotor_guard_/, path: [[0, 0, -0.08], [0, -0.1, -0.34]], when: [0, 0.14] },
          { of: /^ub_caliper_f/, path: [[-0.03, 0.03, -0.02], [-0.16, 0.14, -0.2]], when: [0, 0.18] },
          { of: /^ub_caliper_r/, path: [[0.02, 0.05, -0.02], [0.1, 0.14, -0.2]], when: [0.04, 0.22] },
          ...f.moves,
          ...w.moves,
          { of: /^ub_disc_/, path: [[0, 0, -0.32]], when: [0.88, 1] },
        ],
        cues: [...f.cues, ...w.cues],
        secs: 4.4, stand: true,
      });
    }
    case "shock":
      /* Top and bottom bolts out, then it slides out sideways past the frame. */
      return undo({ tool: "ratchet", bolts: on(OUT_R, [-0.1, 0.702, 0.042], [-0.184, 0.504, 0.042]), part: "ub_shock" }, 0.55, {
        body: /^ub_shock_unit$/,
        moves: [{ of: /^ub_shock_unit$/, path: [[0, 0, 0.16], [-0.02, 0.05, 0.4]], when: [0, 1] }],
        secs: 1.5, stand: true,
      });
    case "suspension": {
      const f = wheelOff(true, 0, 0.5);
      /* The pinch bolts of the two fork clamps. */
      return undo({ tool: "hex", bolts: [...pair(0.349, 1.016, 0.106), ...pair(0.425, 0.839, 0.106)] }, 0.36, {
        body: /^ub_(fork_(outer|cap|stanchion|guard|foot)|shock_unit$)/,
        moves: [
          ...f.moves,
          /* The legs drop out of the clamps along their own angle; the shock slides out sideways. */
          { of: /^ub_(fork_(outer|cap|stanchion|guard|foot)|caliper_f)/, path: [[0.11, -0.24, 0], [0.4, -0.2, 0]], when: [0.52, 1] },
          { of: /^ub_shock_unit$/, path: [[0, 0, 0.36]], when: [0.5, 0.9] },
        ],
        cues: f.cues,
        secs: 3.2, stand: true,
      });
    }
    default:
      return null;
  }
}

/** Seconds at which each beat starts and ends. The teardown and refit last what the recipe says. */
const T_OFF = 0.6;
const SCAN = 1;
/** Going back on is a little quicker than coming off. */
const REFIT = 0.8;
/** Seconds a scan-only pass lasts. */
const SCAN_END = 2.1;
const PAINT_SCAN = [0.6, 2.4];
const PAINT_END = 3.2;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const span = (t: number, [a, b]: number[]) => clamp01((t - a) / (b - a));
const inOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
/** A place along a path that starts at home, by share of its length. */
function along(path: Vec[], k: number): Vec {
  let from: Vec = [0, 0, 0];
  const legs = path.map((to) => {
    const leg = { from, to, long: Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) };
    from = to;
    return leg;
  });
  let left = k * legs.reduce((n, l) => n + l.long, 0);
  for (const l of legs) {
    const f = l.long ? Math.min(1, left / l.long) : 1;
    if (left <= l.long || l === legs[legs.length - 1]) return [0, 1, 2].map((i) => l.from[i] + (l.to[i] - l.from[i]) * f) as Vec;
    left -= l.long;
  }
  return from;
}

/** A cue with its bolts found on one of the two bikes. */
interface Placed {
  cue: Cue;
  bolts: { at: THREE.Vector3; out: THREE.Vector3; piece?: THREE.Object3D }[];
}
interface Piece {
  o: THREE.Object3D;
  home: THREE.Vector3;
  /** Turns a direction in the bike's frame into the piece's own parent frame. */
  spin: THREE.Quaternion;
}

export interface Garage {
  /** Begin. Both bikes must be in the scene; `next` stays hidden until the part is off. */
  start(prev: THREE.Object3D, next: THREE.Object3D, kind: SwapKind, wasHub: boolean, isHub: boolean, stockLamp: boolean, resized: boolean): void;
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

export function createGarage(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, glow: () => THREE.Color, onStep: (s: SwapStep) => void, onMove: (fitting: boolean) => void, onTool: (tool: ToolId) => void): Garage {
  const fxRoot = new T.Group();
  fxRoot.visible = false;
  scene.add(fxRoot);

  /* Hex screw heads with a shank, reused by every swap. */
  const boltMat = new T.MeshStandardMaterial({ color: 0xd8dde4, metalness: 0.95, roughness: 0.25 });
  const headGeo = new T.CylinderGeometry(0.0085, 0.0085, 0.007, 6).rotateX(Math.PI / 2);
  const shankGeo = new T.CylinderGeometry(0.004, 0.004, 0.026, 8).rotateX(Math.PI / 2).translate(0, 0, -0.015);
  const bolts = Array.from({ length: 8 }, () => {
    const g = new T.Group();
    g.add(new T.Mesh(headGeo, boltMat), new T.Mesh(shankGeo, boltMat));
    fxRoot.add(g);
    return g;
  });

  const boltRoot = new T.Group();
  onFrame(boltRoot);
  const tools = createTools(T);
  boltRoot.add(...bolts, tools.root);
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

  /* The stand that takes the weight while a wheel is off: a base, two posts and a cradle. */
  const standMat = new T.MeshStandardMaterial({ color: 0x20262f, metalness: 0.7, roughness: 0.4 });
  const padMat = new T.MeshStandardMaterial({ color: 0xffa21a, roughness: 0.6 });
  const standGeo = new T.BoxGeometry(1, 1, 1);
  const stand = new T.Group();
  const slab = (m: THREE.Material, w: number, h: number, d: number, x: number, y: number) => {
    const b = new T.Mesh(standGeo, m);
    b.scale.set(w, h, d);
    b.position.set(x, y, 0);
    b.castShadow = true;
    stand.add(b);
    return b;
  };
  const STAND_TOP = 0.285;
  slab(standMat, 0.42, 0.024, 0.34, -0.06, 0.012);
  const posts = [slab(standMat, 0.04, 1, 0.05, -0.17, 0), slab(standMat, 0.04, 1, 0.05, 0.05, 0)];
  const cradle = [slab(standMat, 0.32, 0.022, 0.2, -0.06, 0), slab(padMat, 0.3, 0.014, 0.18, -0.06, 0)];
  const raise = (k: number) => {
    stand.visible = k > 0;
    const top = 0.03 + (STAND_TOP - 0.03) * k;
    for (const post of posts) {
      post.scale.y = top;
      post.position.y = top / 2;
    }
    cradle[0].position.y = top - 0.025;
    cradle[1].position.y = top - 0.007;
  };
  fxRoot.add(stand);
  let prev: THREE.Object3D | null = null;
  let next: THREE.Object3D | null = null;
  /**
   * Bikes on other wheel sizes sit lower or higher, and the stand holds them all at one height.
   * The screws follow whichever bike is on show.
   */
  const lift = (k: number) => {
    for (const root of [prev, next]) {
      const s = root?.userData.stance as { y: number; turn: number; flat: number } | undefined;
      if (!root || !s) continue;
      root.position.y = s.y + (s.flat - s.y) * k;
      root.rotation.z = s.turn * (1 - k);
      if (!root.visible) continue;
      boltRoot.position.y = root.position.y;
      boltRoot.rotation.z = root.rotation.z;
    }
    boltRoot.updateMatrixWorld(true);
  };

  const holoMat = new T.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
  let holos: { line: THREE.LineSegments; of: THREE.Object3D }[] = [];
  const plane = new T.Plane(new T.Vector3(0, -1, 0), 0);
  const planeBack = new T.Plane(new T.Vector3(0, 1, 0), 0);
  let clipped: THREE.Material[] = [];
  /** Pieces printing with their own copy of a finish, so nothing else that wears it is cut. */
  let copied: { mesh: THREE.Mesh; was: THREE.Material }[] = [];

  let t = -1;
  let last: SwapStep | null = null;
  let plan: Recipe | null = null;
  let planOut: Recipe | null = null;
  let scanOnly = false;
  let didTrade = false;
  let tradeSeen = true;
  let sparked = false;
  let started = 0;
  let bodyOld: Piece[] = [];
  let bodyNew: Piece[] = [];
  let cuesOld: Placed[] = [];
  let cuesNew: Placed[] = [];
  let workOld: Piece[][] = [];
  let workNew: Piece[][] = [];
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
  /** Sets every piece to where it is `u` of the way through being taken apart. */
  const pose = (r: Recipe, work: Piece[][], u: number, back: boolean) => {
    let moving = 0;
    work.forEach((list, i) => {
      const { path, when, off: end } = r.moves[i];
      const k = span(u, when);
      if (back ? k < 1 : k > 0) moving++;
      const [x, y, z] = along(path, inOut(k));
      for (const p of list) {
        p.o.position.copy(p.home).add(off.set(x, y, z).applyQuaternion(p.spin));
        if (end) (p.o.userData.off = end), (p.o.userData.hang = inOut(k));
      }
    });
    /* A sound as each piece starts to move. */
    if (moving > started) onMove(back);
    started = moving;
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
  const printClip = (list: Piece[]) => {
    for (const p of list)
      p.o.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        copied.push({ mesh, was: mesh.material });
        mesh.material = mesh.material.clone();
        mesh.material.clippingPlanes = [plane];
      });
  };
  const unclip = () => {
    for (const m of clipped) m.clippingPlanes = null;
    clipped = [];
    for (const c of copied) {
      (c.mesh.material as THREE.Material).dispose();
      c.mesh.material = c.was;
    }
    copied = [];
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
    const work = cuesNew.find((c) => c.cue.when[0] === 0)?.bolts ?? [];
    for (let i = 0; i < SPARKS; i++) {
      const pick = work.length ? work[i % work.length] : null;
      const src = pick ? boltRoot.localToWorld(face.copy(pick.at)) : at;
      sparkPos.set([src.x, src.y, src.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const v = 0.25 + Math.random() * 0.9;
      const out = pick?.out ?? FACING;
      sparkVel.set([Math.cos(a) * v + out.x * 0.5, Math.abs(Math.sin(a)) * v + 0.2, Math.cos(a * 2) * v * 0.6 + out.z * 0.6], i * 3);
    }
  };

  const end = () => {
    if (!didTrade) trade();
    for (const list of workNew) for (const p of list) {
      p.o.position.copy(p.home);
      p.o.userData.hang = 0;
    }
    for (const c of cuesNew) for (const b of c.bolts) if (b.piece) b.piece.visible = true;
    tools.rest();
    raise(0);
    lift(0);
    unclip();
    dropHolos();
    fxRoot.visible = false;
    flash.intensity = 0;
    t = -1;
    last = null;
  };

  const FACING = new T.Vector3(0, 0, 1);
  const placeCues = (root: THREE.Object3D, r: Recipe | null): Placed[] => {
    /* The bolts are listed for the midsize frame. */
    const shape = shapeOf(root.userData.chassis);
    root.updateMatrixWorld(true);
    return (r?.cues ?? []).map((cue) => {
      const placed = cue.bolts.map(([p, out]) => {
        const part = cue.part === "ub_caliper" ? (p[0] > 0 ? "ub_caliper_f" : "ub_caliper_r") : (cue.part ?? "");
        return { at: new T.Vector3(...bend(shape, p, part, p[0] > 0.3)), out: new T.Vector3(...out) };
      });
      if (!cue.real) return { cue, bolts: placed };
      const found: Placed["bolts"] = [];
      root.traverse((o) => {
        if (cue.real!.test(o.name)) found.push({ at: root.worldToLocal(box.setFromObject(o).getCenter(new T.Vector3())), out: FACING, piece: o });
      });
      return { cue, bolts: found };
    });
  };
  const [head, hand, ride] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  let heard = "";
  /** How far out a bolt is: a slow screw's length while the tool is on it, then away. */
  const ON = 0.72;
  const travel = (k: number) => (k < ON ? (k / ON) * 0.026 : 0.026 + ((k - ON) / (1 - ON)) * 0.16);
  /** The bolts and the tool `u` of the way through the teardown. */
  const showCues = (list: Placed[], u: number, back: boolean) => {
    let used = 0;
    let busy = "";
    tools.rest();
    list.forEach(({ cue, bolts: at }, c) => {
      const n = at.length;
      const x = span(u, cue.when) * n;
      ride.set(0, 0, 0);
      if (cue.rides) ride.set(...along(cue.rides.path, inOut(span(u, cue.rides.when))));
      if (!cue.bare)
        at.forEach((b, i) => {
          const k = clamp01(x - i);
          if (b.piece) b.piece.visible = x <= 0;
          /* Later bolts are only drawn while they are being worked on: the model has its own. */
          if (k >= 1 || (x <= 0 && (cue.when[0] > 0 || b.piece)) || used >= bolts.length) return;
          const mesh = bolts[used++];
          mesh.visible = true;
          mesh.position.copy(b.at).add(ride).addScaledVector(b.out, travel(k));
          face.copy(mesh.position).add(b.out);
          mesh.lookAt(boltRoot.localToWorld(face));
          mesh.rotateZ(k * 26);
          mesh.scale.setScalar(k > 0.9 ? (1 - k) / 0.1 : 1);
        });
      if (x <= 0 || x >= n) return;
      const i = Math.min(n - 1, Math.floor(x));
      const k = x - i;
      const now = at[i];
      const size = Math.min(1, x * 7, (n - x) * 7);
      if (cue.tool === "hammer") {
        /* Out, it is hit on the nut's side. Going back in, on the other. */
        head.copy(now.at).add(ride);
        hand.copy(now.out);
        if (back) (head.z = ride.z - now.at.z), hand.negate();
        const beat = k * 3;
        tools.hold("hammer", head, hand, size, 0, back ? 3 - beat : beat);
        busy = `${c}:${Math.round(beat)}`;
      } else {
        head.copy(now.at).add(ride).addScaledVector(now.out, 0.004 + travel(Math.min(k, ON)));
        const after = at[i + 1];
        if (k > ON && after) {
          const go = inOut((k - ON) / (1 - ON));
          head.lerp(hand.copy(after.at).add(ride).addScaledVector(after.out, 0.004), go).addScaledVector(now.out, Math.sin(go * Math.PI) * 0.05);
          hand.copy(now.out).lerp(after.out, go);
          if (hand.lengthSq() < 0.01) hand.set(1, 0, 0);
          hand.normalize();
        } else hand.copy(now.out);
        tools.hold(cue.tool, head, hand, size, cue.tool === "ratchet" ? t * 14 : k * 26, 0);
        busy = `${c}:${i}`;
      }
      if (busy !== heard) onTool(cue.tool);
    });
    heard = busy;
    for (; used < bolts.length; used++) bolts[used].visible = false;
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
      bodyOld = [];
      workOld = workNew = [];
      raise(0);
      bodyNew = plan ? gather(root, plan.body) : [{ o: root, home: root.position.clone(), spin: new T.Quaternion() }];
      measure(bodyNew);
      const c = glow();
      for (const m of [lineMat, sheetMat, holoMat]) m.color.copy(c);
      flash.color.copy(c);
      flash.intensity = 0;
      sparkMat.opacity = 0;
      showCues([], 0, false);
      if (plan) makeHolos(bodyNew);
    },
    traded: () => {
      if (tradeSeen) return false;
      tradeSeen = true;
      return true;
    },
    start(a, b, what, wasHub, isHub, stockLamp, resized) {
      prev = a;
      next = b;
      planOut = recipe(what, wasHub, stockLamp, resized, plateBolts(a));
      plan = recipe(what, isHub, stockLamp, resized, plateBolts(b));
      scanOnly = didTrade = false;
      sparked = false;
      last = null;
      t = 0;
      next.visible = false;
      fxRoot.visible = true;
      bodyOld = planOut ? gather(a, planOut.body) : [];
      bodyNew = plan ? gather(b, plan.body) : [];
      workOld = planOut ? planOut.moves.map((m) => gather(a, m.of)) : [];
      workNew = plan ? plan.moves.map((m) => gather(b, m.of)) : [];
      started = 0;
      cuesOld = placeCues(a, planOut);
      cuesNew = placeCues(b, plan);
      raise(0);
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
        showCues([], 0, false);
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

      const outEnd = T_OFF + planOut.secs;
      const scanEnd = outEnd + SCAN;
      const inEnd = scanEnd + plan.secs * REFIT;
      /** When the part is home and only the bolts are left. */
      const home = inEnd - plan.secs * plan.open * REFIT;
      const stop = inEnd + 1.05;

      /* Rings close in on the part, hold while it is being worked on, then open and fade. */
      const ringIn = inOut(span(t, [0.1, 0.7]));
      const ringOut = span(t, [inEnd, inEnd + 0.5]);
      const reach = Math.max(size.x, size.y, 0.12) / 0.4;
      rings.scale.setScalar(Math.min(1.7, reach + 0.12) * (1.7 - 0.7 * ringIn + ringOut * 0.5));
      lineMat.opacity = 0.62 * ringIn * (1 - ringOut);
      const up = (didTrade ? plan : planOut).stand ? inOut(Math.min(span(t, [0.2, T_OFF]), 1 - span(t, [inEnd, inEnd + 0.5]))) : 0;
      raise(up);
      lift(up);

      if (!didTrade) {
        const u = span(t, [T_OFF, outEnd]);
        pose(planOut, workOld, u, false);
        showCues(cuesOld, u, false);
        sheet.visible = false;
        if (t >= outEnd) {
          trade();
          started = 0;
          pose(plan, workNew, 1, true);
          next?.updateMatrixWorld(true);
          measure(bodyNew);
          if (bodyNew.length) {
            makeHolos(bodyNew);
            renderer.localClippingEnabled = true;
            plane.normal.set(0, -1, 0);
            printClip(bodyNew);
          }
        }
        if (t < outEnd) return say(u < planOut.open ? "loosen" : "remove");
      }

      /* The hologram draws itself, then the solid part is printed up through it. */
      const scan = span(t, [outEnd, scanEnd]);
      const print = inOut(clamp01((scan - 0.3) / 0.7));
      const seated = span(t, [scanEnd, inEnd]);
      const top = box.min.y + (size.y + 0.02) * print;
      plane.constant = seated > 0 ? 99 : top;
      sheet.visible = scan > 0.3 && scan < 1;
      sheet.rotation.set(-Math.PI / 2, 0, 0);
      sheet.position.set(mid.x, top, mid.z);
      sheet.scale.set(size.x + 0.06, size.z + 0.06, 1);
      sheetMat.opacity = 0.35;
      pose(plan, workNew, 1 - seated, true);
      holoMat.opacity = Math.min(1, scan * 4) * 0.75 * (1 - span(t, [scanEnd, scanEnd + 0.5]));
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
      showCues(cuesNew, 1 - seated, true);
      if (seated >= 1 && !sparked) burst(mid);
      const since = t - inEnd;
      flash.position.copy(mid);
      flash.position.z += 0.25;
      flash.intensity = Math.max(0, 5 * (1 - Math.abs(t - home) / 0.18), since > 0 ? 6 * (1 - since / 0.4) : 0);
      sparkMat.opacity = since > 0 ? clamp01(1 - since / 0.75) : 0;
      if (since > 0 && since < 0.8) {
        for (let i = 0; i < SPARKS; i++) {
          sparkVel[i * 3 + 1] -= 3.2 * dt;
          for (let j = 0; j < 3; j++) sparkPos[i * 3 + j] += sparkVel[i * 3 + j] * dt * 0.6;
        }
        sparkGeo.attributes.position.needsUpdate = true;
      }
      if (t >= stop) {
        end();
        return null;
      }
      return say(t < scanEnd ? "scan" : t < home ? "fit" : "lock");
    },
    finish: () => {
      if (t >= 0) end();
    },
    dispose() {
      dropHolos();
      unclip();
      fxRoot.removeFromParent();
      tools.dispose();
      for (const g of [headGeo, shankGeo, tickGeo, sheetGeo, standGeo, sparkGeo, ...ringGeos]) g.dispose();
      for (const m of [boltMat, standMat, padMat, lineMat, sheetMat, sparkMat, holoMat]) m.dispose();
      ticks.dispose();
    },
  };
}
