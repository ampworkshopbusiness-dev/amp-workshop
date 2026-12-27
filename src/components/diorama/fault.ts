import type * as THREE from "three";
import type { AnimationKey } from "../../data/types";
import { BUILD_DEFAULTS, allMotors } from "../../lib/buildModel";
import { buildBikeModel, type BikeMatFactory, type BuiltBike } from "../labs/emotoBuild";
import { BAD, GOOD, WARN, board, hub, pack, plug, sensor, type Bench } from "./bench";
import type { Diorama } from "./scenes";

/**
 * The picture beside a fault: the real 3D bike, see-through, with the bad part lit and doing what
 * the words describe, or that part on its own with the cover off (`bench.ts`).
 */
type Three = typeof import("three");
type V3 = [number, number, number];

/** Which bench part, and which thing wrong with it, a cause needs. The rest follow the picture named in the data. */
const CAUSE_BENCH: Record<string, [keyof typeof BENCH, string]> = {
  "weak-cell-group": ["pack", "weak"],
  "bms-cutoff": ["pack", "bms"],
  "bms-refusing": ["pack", "bms"],
  "capacity-fade": ["pack", "fade"],
  "cold-derate": ["pack", "cold"],
  "cold-gate": ["pack", "cold"],
  "deep-discharge": ["pack", "empty"],
  "phantom-draw": ["pack", "drain"],
  "genuinely-empty": ["pack", "charge"],
  "charger-weak": ["pack", "charge"],
  "planetary-gears": ["hub", "gears"],
  "freewheel-clutch": ["hub", "clutch"],
  "hub-freewheel": ["hub", "clutch"],
  "hall-sensors": ["hub", "hall"],
  "phase-chafe": ["hub", "phase"],
  "motor-failed": ["hub", "phase"],
  "wheel-bearing": ["hub", "bearing"],
  "loose-axle": ["hub", "axle"],
  "missing-magnet": ["sensor", "magnet"],
  "sensor-alignment": ["sensor", "gap"],
  "cadence-design-lag": ["sensor", "lag"],
  "sts-start": ["sensor", "lag"],
  "water-ingress": ["plug", "water"],
  "connector-pins": ["plug", "pin"],
  "battery-seat": ["plug", "pin"],
  "second-holder": ["board", "phones"],
  "controller-failed": ["board", "dead"],
  "board-dead": ["board", "dead"],
};
const BENCH = { pack, plug, hub, sensor, board };
const KEY_BENCH: Partial<Record<AnimationKey, [keyof typeof BENCH, string]>> = {
  "battery-pack": ["pack", "full"],
  "voltage-sag": ["pack", "sag"],
  "connector-corrosion": ["plug", "arc"],
  "hub-motor": ["hub", "gears"],
  "sensor-ring": ["sensor", "ok"],
  "controller-board": ["board", "dead"],
  "config-params": ["board", "sliders"],
  "bluetooth-link": ["board", "phone"],
};

/** A better bike picture than the one the data names, for causes that share a page but not a part. */
const CAUSE_KEY: Record<string, AnimationKey> = {
  "mechanical-drag": "rotor-rub",
  "linkage-bearing-play": "rear-shock",
  "preload-too-low": "rear-shock",
  "preload-too-high": "rear-shock",
  "damping-worn": "rear-shock",
  "tyre-pressure-low": "tire-air",
  "throttle-boot-break": "throttle-twist",
  "throttle-calibration": "throttle-twist",
};

interface Act {
  /** Pieces drawn solid. Everything else turns to glass. */
  show: RegExp;
  at: V3;
  yaw: number;
  pitch: number;
  dist: number;
  /** The bad spot, for the ring. */
  bad?: V3;
  /** Pieces that glow, and the color. */
  glow?: [RegExp, number];
  /** Dots running along a line. `stop` is how far along the break is, 0 to 1. */
  flow?: { path: V3[]; color: number; stop?: number }[];
  step?(o: { t: number; bike: BuiltBike; heat(v: number): void; flowAt(v: number): void; find(re: RegExp): THREE.Object3D[] }): void;
}

/** A mid drive, so the motor sits in the frame where its wires can be seen. */
const MID = allMotors.find((m) => m.kind === "mid" && m.watts >= 3000)!.id;
const PACK_AT: V3 = [0.12, 0.62, 0];
const CTRL_AT: V3 = [-0.12, 0.82, 0];
const MOTOR_AT: V3 = [-0.06, 0.41, 0.02];
const beat = (t: number, every: number, from: number, to: number) => {
  const k = t % every;
  const e = (a: number, b: number) => Math.min(1, Math.max(0, (k - a) / (b - a)));
  return e(from, from + 0.35) - e(to, to + 0.35);
};

const ACTS: Partial<Record<AnimationKey, Act>> = {
  "circuit-flow": {
    show: /^ub_(battery|controller|motor|cable_(power|phase)|sprocket_drive)/, at: [0, 0.62, 0], yaw: 0.45, pitch: 0.16, dist: 1.75, bad: [-0.17, 0.64, 0.06],
    flow: [{ path: [PACK_AT, [0.02, 0.8, 0.03], CTRL_AT, [-0.2, 0.7, 0.06], [-0.16, 0.54, 0.06], MOTOR_AT], color: 0x5ec8ff, stop: 0.68 }],
    step: ({ t, flowAt }) => flowAt(t % 5 < 2 ? 1 : 0.68),
  },
  "signal-trace": {
    show: /^ub_(throttle|cable_|controller|display|bar$|grip)/, at: [0.14, 0.98, 0], yaw: 0.55, pitch: 0.28, dist: 1.35, bad: [0.16, 0.99, 0.05],
    flow: [{ path: [[0.32, 1.15, 0.2], [0.35, 1.1, 0.1], [0.27, 1.02, 0.05], [0.1, 0.96, 0.05], [-0.04, 0.88, 0.04], CTRL_AT], color: GOOD, stop: 0.5 }],
    step: ({ t, flowAt }) => flowAt(Math.sin(t * 5) + Math.sin(t * 2.3) > 0.4 ? 1 : 0.5),
  },
  "current-limits": {
    show: /^ub_(battery|controller|motor|cable_(power|phase))/, at: [0, 0.64, 0], yaw: 0.45, pitch: 0.16, dist: 1.7, bad: [-0.12, 0.83, 0.06], glow: [/^ub_controller$/, WARN],
    flow: [
      { path: [PACK_AT, [0.02, 0.8, 0.03], CTRL_AT], color: 0x5ec8ff },
      { path: [CTRL_AT, [-0.2, 0.7, 0.06], [-0.16, 0.54, 0.06], MOTOR_AT], color: WARN, stop: 0.5 },
    ],
    step: ({ t, heat, flowAt }) => {
      heat(0.35 + 0.3 * Math.sin(t * 2.5));
      flowAt(0.45);
    },
  },
  thermal: {
    show: /^ub_(controller|motor|cable_phase|sprocket_drive)/, at: [-0.1, 0.6, 0.02], yaw: 0.6, pitch: 0.18, dist: 1.35, bad: [-0.06, 0.41, 0.1], glow: [/^ub_(motor|motor_fin|motor_cover|controller)$/, 0xff5a1f],
    step: ({ t, heat }) => heat(Math.min(1, (t % 7) / 4.5) * (t % 7 > 6.2 ? (7 - (t % 7)) / 0.8 : 1)),
  },
  "brake-hydraulic": {
    show: /^ub_(caliper_f|disc_f|brake_line_f|hub_f|axle_f)/, at: [0.6, 0.36, -0.05], yaw: 2.55, pitch: 0.12, dist: 0.85, bad: [0.59, 0.37, -0.09],
    flow: [{ path: [[0.36, 1.12, -0.18], [0.44, 0.95, -0.12], [0.5, 0.7, -0.12], [0.53, 0.5, -0.1], [0.59, 0.41, -0.07]], color: 0xbfe3ff }],
    step: ({ t, bike }) => bike.setBrake(beat(t, 2.6, 0.5, 1.6), 0),
  },
  "rotor-rub": {
    show: /^ub_(caliper_f|disc_f|hub_f|axle_f|spokes_f)/, at: [0.63, 0.34, -0.05], yaw: 2.6, pitch: 0.08, dist: 0.95, bad: [0.59, 0.37, -0.1], glow: [/^ub_caliper_f_pads$/, BAD],
    step: ({ t, bike, heat, find }) => {
      const a = t * 2.4;
      bike.frontWheel.rotation.z = -a;
      for (const d of find(/^ub_disc_f$/)) d.rotation.y = 0.035;
      heat(Math.max(0, Math.cos(a)) ** 8);
      bike.setBrake(0.4 * Math.max(0, Math.cos(a)) ** 8, 0);
    },
  },
  "display-mock": {
    show: /^ub_(display|bar$|grip|throttle|lever|cable_display)/, at: [0.36, 1.16, 0], yaw: -1.1, pitch: 0.7, dist: 0.7, bad: [0.36, 1.22, 0],
    step: ({ t, bike, find }) => {
      bike.setDisplay(12 + 3 * Math.sin(t));
      const on = !(Math.sin(t * 11) + Math.sin(t * 3.1) > 0.75);
      for (const o of find(/^ub_display_(screen|speed)$/)) o.visible = on;
    },
  },
  "error-code": {
    show: /^ub_(display|bar$|grip|throttle|lever)/, at: [0.36, 1.16, 0], yaw: -1.1, pitch: 0.7, dist: 0.7, bad: [0.36, 1.22, 0], glow: [/^ub_display$/, BAD],
    step: ({ t, bike, heat, find }) => {
      bike.setDisplay(0);
      const on = t % 1.2 < 0.7;
      heat(on ? 0.7 : 0);
      for (const o of find(/^ub_display_speed$/)) o.visible = on;
    },
  },
  "throttle-twist": {
    show: /^ub_(throttle|grip|bar$|cable_bar_right|lever_front)/, at: [0.33, 1.15, 0.2], yaw: -0.75, pitch: 0.45, dist: 0.75, bad: [0.33, 1.17, 0.24], glow: [/^ub_throttle$/, WARN],
    step: ({ t, heat }) => heat(0.15 + 0.6 * beat(t, 3, 0.4, 1.8)),
  },
  "fork-damping": {
    show: /^ub_(fork|axle_f|tire|rim_f|spokes_f|hub_f|disc_f)/, at: [0.55, 0.6, 0], yaw: 0.35, pitch: 0.08, dist: 1.75, bad: [0.56, 0.6, 0.12],
    step: ({ t, bike }) => {
      const k = beat(t, 3.4, 0.5, 1.7);
      bike.setSuspension(0.12 * k + 0.018 * Math.sin(t * 9) * k, 0.01);
      bike.setBrake(k * 0.8, 0);
    },
  },
  "rear-shock": {
    show: /^ub_(shock|swingarm|axle_r|tire|rim_r|spokes_r|hub_r)/, at: [-0.4, 0.55, 0], yaw: 0.35, pitch: 0.1, dist: 1.7, bad: [-0.2, 0.62, 0.08],
    step: ({ t, bike }) => bike.setSuspension(0.01, 0.13 * Math.abs(Math.sin(t * 1.7)) ** 3),
  },
  "steering-load": {
    show: /^ub_(bar$|grip|fork|headlight|display|throttle)/, at: [0.42, 0.95, 0], yaw: 0.95, pitch: 0.24, dist: 1.6, bad: [0.36, 0.98, 0],
    step: ({ t, bike }) => bike.setSteer(0.16 * Math.sin(t * 13) * (0.35 + 0.65 * Math.abs(Math.sin(t * 0.8)))),
  },
  "bearing-play": {
    show: /^ub_(fork|axle_f|hub_f|rim_f|spokes_f|tire|disc_f)/, at: [0.64, 0.4, 0], yaw: 1.2, pitch: 0.1, dist: 1.35, bad: [0.7, 0.33, 0.07],
    step: ({ t, bike }) => {
      bike.frontWheel.rotation.x = 0.045 * Math.sign(Math.sin(t * 3)) * Math.min(1, Math.abs(Math.sin(t * 3)) * 3);
    },
  },
  "wheel-true": {
    show: /^ub_(rim_f|spokes_f|hub_f|axle_f|tire|fork)/, at: [0.66, 0.36, 0], yaw: 1.25, pitch: 0.08, dist: 1.3, bad: [0.7, 0.58, 0],
    step: ({ t, bike }) => {
      bike.frontWheel.rotation.set(0.05 * Math.cos(t * 3), 0.05 * Math.sin(t * 3), -t * 3, "XYZ");
    },
  },
  "tire-air": {
    show: /^ub_(rim_f|spokes_f|hub_f|tire|axle_f)/, at: [0.7, 0.28, 0], yaw: 0.45, pitch: 0.06, dist: 1.15, bad: [0.86, 0.06, 0.03],
    flow: [{ path: [[0.86, 0.06, 0.04], [1.0, 0.14, 0.12], [1.2, 0.34, 0.2]], color: 0xdff1ff }],
    step: ({ t, bike }) => {
      const flat = Math.min(1, (t % 6) / 4);
      bike.frontWheel.scale.set(1 + flat * 0.015, 1 - flat * 0.05, 1 + flat * 0.12);
      bike.frontWheel.rotation.z = 0;
    },
  },
  "chain-drive": {
    show: /^ub_(chain|sprocket|motor|axle_r|chain_guide)/, at: [-0.4, 0.38, 0.05], yaw: 0.2, pitch: 0.1, dist: 1.25, bad: [-0.7, 0.45, 0.1], glow: [/^ub_sprocket_r$/, BAD],
    step: ({ t, bike, heat }) => {
      const slip = t % 2.2 > 1.7 ? 1 : 0;
      bike.rearWheel.rotation.z = -(Math.floor(t / 2.2) * 2.6 + Math.min(1.7, t % 2.2) * 1.5);
      bike.setSlack(18 + slip * 30 * Math.abs(Math.sin(t * 25)));
      heat(slip * 0.8);
    },
  },
  headlight: {
    show: /^ub_(headlight|bar$|display|cable)/, at: [0.42, 1.04, 0], yaw: 0.95, pitch: 0.12, dist: 0.85, bad: [0.5, 1.02, 0.03], glow: [/^ub_headlight_(bulb|lens)$/, 0xfff0c4],
    step: ({ t, heat }) => heat(Math.sin(t * 13) + Math.sin(t * 4.3) > 0.1 ? 1 : 0),
  },
  "frame-bolt": {
    show: /^ub_(frame|swingarm|subframe|brackets|axle)/, at: [-0.08, 0.6, 0], yaw: 0.4, pitch: 0.12, dist: 1.9, bad: [-0.2, 0.41, 0.12],
    step: ({ t, bike }) => {
      bike.root.rotation.x = 0.03 * Math.sin(t * 2.4);
    },
  },
};

export function createFault(T: Three, item: string): Diorama {
  const [key0, fault = ""] = item.split("|") as [AnimationKey, string?];
  const key = CAUSE_KEY[fault] ?? key0;
  const bench = CAUSE_BENCH[fault] ?? KEY_BENCH[key];
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);
  const scene = new T.Scene();
  scene.background = new T.Color(0x070d18);
  const camera = new T.PerspectiveCamera(32, 1.6, 0.02, 30);
  scene.add(new T.HemisphereLight(0xdfeaff, 0x26344a, 2.6));
  const sun = new T.DirectionalLight(0xffffff, 3.2);
  sun.position.set(1.6, 2.6, 2.4);
  const rim = new T.DirectionalLight(0x4aa3ff, 4);
  rim.position.set(-2, 1.4, -2.4);
  /* One lamp rides with the camera, so black parts and the far side of the bike still read. */
  const lamp = new T.DirectionalLight(0xffffff, 2.4);
  camera.add(lamp, lamp.target);
  lamp.position.set(0.3, 0.5, 0);
  lamp.target.position.set(0, 0, -1);
  scene.add(sun, rim, camera);

  /* The ring that says "here", always facing the reader. */
  const ringMat = own(new T.MeshBasicMaterial({ color: BAD, transparent: true, depthTest: false, side: T.DoubleSide }));
  const ring = new T.Group();
  const outer = new T.Mesh(own(new T.RingGeometry(0.9, 1, 48)), ringMat);
  const ticks = new T.Group();
  for (let i = 0; i < 4; i++) {
    const m = new T.Mesh(own(new T.PlaneGeometry(0.34, 0.07)), ringMat);
    m.position.set(Math.cos((i * Math.PI) / 2) * 1.2, Math.sin((i * Math.PI) / 2) * 1.2, 0);
    m.rotation.z = (i * Math.PI) / 2;
    ticks.add(m);
  }
  ring.add(outer, ticks);
  ring.traverse((o) => (o.renderOrder = 9));
  ring.visible = false;
  scene.add(ring);
  const markAt = (at: THREE.Vector3 | null, size: number, t: number) => {
    ring.visible = !!at;
    if (!at) return;
    ring.position.copy(at);
    ring.quaternion.copy(camera.quaternion);
    ring.scale.setScalar(size * (1 + 0.08 * Math.sin(t * 4)));
    ticks.rotation.z = t * 0.7;
    ringMat.opacity = 0.75 + 0.25 * Math.sin(t * 4);
  };
  const look = (at: THREE.Vector3, yaw: number, pitch: number, dist: number) => {
    camera.position.set(at.x + Math.sin(yaw) * Math.cos(pitch) * dist, at.y + Math.sin(pitch) * dist, at.z + Math.cos(yaw) * Math.cos(pitch) * dist);
    camera.lookAt(at);
  };

  if (bench) {
    const part: Bench = BENCH[bench[0]](T, own, bench[1]);
    scene.add(part.root);
    const [yaw, pitch, dist] = ({ pack: [0.5, 0.42, 2], plug: [0.35, 0.5, 2.2], hub: [0.5, 0.2, 2.6], sensor: [0.55, 0.15, 2.3], board: bench[1].startsWith("phone") ? [0.1, 0.3, 2.6] : bench[1] === "sliders" ? [0.45, 0.45, 2.7] : [0.45, 0.62, 2.3] } as Record<string, V3>)[bench[0]];
    const mid = new T.Vector3(bench[0] === "pack" ? 0.12 : 0, bench[1] === "sliders" ? 0.08 : 0, 0);
    const spot = new T.Vector3();
    return {
      scene, camera, film: true,
      step(_dt, t, turn) {
        part.step(t);
        look(mid, yaw + 0.22 * Math.sin(t * 0.3) - turn, pitch, dist);
        part.root.updateMatrixWorld();
        markAt(part.bad ? part.root.localToWorld(spot.copy(part.bad)) : null, 0.13, t);
        return Math.min(1, t * 3);
      },
      dispose: () => owned.forEach((o) => o.dispose()),
    };
  }

  const act = ACTS[key] ?? ACTS["circuit-flow"]!;
  const mats: BikeMatFactory = {
    solid: (_part, hex, o) => own(new T.MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.25, ...(o as THREE.MeshStandardMaterialParameters) })),
    accent: (_kind, _part, o) => own(new T.MeshStandardMaterial({ color: 0x60a5fa, ...(o as THREE.MeshStandardMaterialParameters) })),
  };
  const bike = buildBikeModel(T, mats, { ...BUILD_DEFAULTS, motorId: MID }, { quality: "low" });
  scene.add(bike.root);
  /* Glass: clear in the middle, bright on the edges, so the shape reads without hiding what is inside. */
  const glass = own(new T.MeshBasicMaterial({ color: 0x3f8fe0, transparent: true, depthWrite: false }));
  glass.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vN;\nvarying vec3 vV;").replace("#include <project_vertex>", "#include <project_vertex>\nvN = normalMatrix * normal;\nvV = -mvPosition.xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vN;\nvarying vec3 vV;").replace("#include <opaque_fragment>", "float edge = 1.0 - abs(dot(normalize(vN), normalize(vV)));\ndiffuseColor.a = 0.03 + 0.34 * edge * edge * edge;\n#include <opaque_fragment>");
  };
  const lit: THREE.MeshStandardMaterial[] = [];
  const named = (re: RegExp) => {
    const out: THREE.Object3D[] = [];
    bike.root.traverse((o) => re.test(o.name) && out.push(o));
    return out;
  };
  const cache = new Map<string, THREE.Object3D[]>();
  const find = (re: RegExp) => cache.get(re.source) ?? (cache.set(re.source, named(re)), cache.get(re.source)!);

  const DOTS = 16;
  const lines = (act.flow ?? []).map((f) => {
    const curve = new T.CatmullRomCurve3(f.path.map((p) => new T.Vector3(...p)));
    const mesh = own(new T.InstancedMesh(own(new T.SphereGeometry(act.dist * 0.0075, 10, 8)), own(new T.MeshBasicMaterial({ color: f.color, depthTest: false, transparent: true })), DOTS));
    mesh.renderOrder = 8;
    mesh.frustumCulled = false;
    scene.add(mesh);
    return { curve, mesh, stop: f.stop };
  });
  let reach = 1;
  const m4 = new T.Matrix4();
  const p3 = new T.Vector3();
  const at = new T.Vector3(...act.at);
  const bad = act.bad ? new T.Vector3(...act.bad) : null;
  const io = {
    t: 0, bike, find,
    heat: (v: number) => lit.forEach((m) => (m.emissiveIntensity = v * 1.6)),
    flowAt: (v: number) => (reach = v),
  };
  return {
    scene, camera, film: true,
    ready: bike.ready.then(() => {
      bike.root.visible = bike.isReal();
      bike.root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        let solid = false;
        for (let up: THREE.Object3D | null = o; up && up !== bike.root; up = up.parent) solid ||= act.show.test(up.name);
        /* A front-wheel picture leaves the rear tire glass, and the other way round. */
        if (solid && /tire/.test(act.show.source)) {
          for (let up: THREE.Object3D | null = o; up; up = up.parent) if (up === (/_f/.test(act.show.source) ? bike.rearWheel : bike.frontWheel)) solid = false;
        }
        if (!solid) {
          if (mesh.material) mesh.material = glass;
          mesh.castShadow = false;
          return;
        }
        if (act.glow?.[0].test(o.name) && !Array.isArray(mesh.material)) {
          const m = own((mesh.material as THREE.MeshStandardMaterial).clone());
          if (!m.emissive) return;
          m.emissive.setHex(act.glow[1]);
          m.emissiveMap = null;
          m.emissiveIntensity = 0;
          mesh.material = m;
          lit.push(m);
        }
      });
    }),
    step(_dt, t, turn) {
      io.t = t;
      act.step?.(io);
      for (const l of lines) {
        const end = l.stop === undefined ? 1 : Math.max(reach, 0);
        for (let i = 0; i < DOTS; i++) {
          const k = (t * 0.32 + i / DOTS) % 1;
          l.curve.getPointAt(k, p3);
          const s = k > end ? 0 : Math.min(1, k * 12, (1.02 - k) * 12);
          l.mesh.setMatrixAt(i, m4.makeScale(s, s, s).setPosition(p3));
        }
        l.mesh.instanceMatrix.needsUpdate = true;
      }
      look(at, act.yaw + 0.16 * Math.sin(t * 0.3) - turn, act.pitch, act.dist);
      markAt(bad, act.dist * 0.055, t);
      return Math.min(1, t * 3);
    },
    dispose() {
      bike.dispose();
      for (const o of owned) o.dispose();
    },
  };
}
