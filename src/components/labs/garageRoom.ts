/**
 * The room the bike stands in: a dark workshop with a wall of hex lights, a turntable,
 * spare parts on the shelves, and two robot arms that reach in whenever a part is changed.
 * Everything is plain geometry, so it costs no download.
 */
import type * as THREE from "three";
import { addGarageProps } from "./garageProps";

type Three = typeof import("three");

export interface GarageRoom {
  /** `work` is the spot being worked on, or null while nothing is. */
  step(dt: number, work: THREE.Vector3 | null, welding: boolean): void;
  /** Clears whatever stands between the camera and the bike. */
  look(from: THREE.Vector3): void;
  setAccent(hex: THREE.Color): void;
  dispose(): void;
}

const ARM_A = 0.78;
const ARM_B = 0.72;

export function createGarageRoom(T: Three, scene: THREE.Scene, accent: THREE.Color): GarageRoom {
  const root = new T.Group();
  scene.add(root);
  scene.fog = new T.Fog(0x070b13, 4.6, 11);
  const bin: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X) => (bin.push(x), x);
  const solid = (color: number, roughness = 0.6, metalness = 0.4) => own(new T.MeshStandardMaterial({ color, roughness, metalness }));
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = root) => {
    const m = new T.Mesh(own(geo), mat);
    m.position.set(x, y, z);
    to.add(m);
    return m;
  };

  const lit = own(new T.MeshBasicMaterial({ color: accent.clone() }));
  const white = own(new T.MeshBasicMaterial({ color: 0xdfeaff }));
  const wall = solid(0x141b27, 0.85, 0.15);
  const steel = solid(0x2a3342, 0.42, 0.75);
  const dark = solid(0x10151e, 0.5, 0.5);
  const orange = solid(0xe8792b, 0.42, 0.35);
  const rubber = solid(0x0c0d10, 0.95, 0);

  /* ---- floor: poured concrete tiles with a faint seam */
  const tile = document.createElement("canvas");
  tile.width = tile.height = 256;
  const g = tile.getContext("2d");
  if (g) {
    g.fillStyle = "#1a212d";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(${i % 2 ? "255,255,255" : "0,0,0"},${0.02 + Math.random() * 0.03})`;
      g.fillRect(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 14, 1 + Math.random() * 4);
    }
    g.strokeStyle = "rgba(120,160,220,.22)";
    g.lineWidth = 2;
    g.strokeRect(0, 0, 256, 256);
  }
  const floorMap = own(new T.CanvasTexture(tile));
  floorMap.wrapS = floorMap.wrapT = T.RepeatWrapping;
  floorMap.repeat.set(10, 9);
  floorMap.colorSpace = T.SRGBColorSpace;
  floorMap.anisotropy = 8;
  const floor = add(new T.PlaneGeometry(10, 9), own(new T.MeshStandardMaterial({ map: floorMap, roughness: 0.34, metalness: 0.45 })), 0, -0.022, 0);
  floor.rotation.x = -Math.PI / 2;

  /* ---- walls, seen only from the inside */
  for (const [w, x, z, turn] of [[10, 0, -4, 0], [8, -5, 0, Math.PI / 2], [8, 5, 0, -Math.PI / 2], [10, 0, 4, Math.PI]]) {
    add(new T.PlaneGeometry(w, 3.6), wall, x, 1.75, z).rotation.y = turn;
    const strip = add(new T.BoxGeometry(w - 0.4, 0.025, 0.02), lit, x, 0.12, z);
    strip.rotation.y = turn;
    strip.translateZ(0.03);
  }

  /* ---- hex lights across the back wall */
  const R = 0.46;
  const edges: [number, number, number][] = [];
  const seen = new Set<string>();
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 9; col++) {
      if ((row * 5 + col * 3) % 7 === 0) continue;
      const cx = (col - 4) * R * Math.sqrt(3) + (row % 2 ? (R * Math.sqrt(3)) / 2 : 0);
      const cy = 1.25 + row * R * 1.5;
      for (let k = 0; k < 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3 + Math.PI / 6;
        const ap = R * Math.cos(Math.PI / 6);
        const [x, y] = [cx + Math.cos(a - Math.PI / 6) * ap, cy + Math.sin(a - Math.PI / 6) * ap];
        const key = `${x.toFixed(2)},${y.toFixed(2)}`;
        /* Left clear for the pegboards. */
        if (seen.has(key) || y > 3.3 || (y < 2.35 && Math.abs(x) > 1.85)) continue;
        seen.add(key);
        edges.push([x, y, a - Math.PI / 6 + Math.PI / 2]);
      }
    }
  }
  const tube = new T.InstancedMesh(own(new T.BoxGeometry(R * 0.86, 0.02, 0.02)), white, edges.length);
  const m4 = new T.Matrix4();
  edges.forEach(([x, y, a], i) => tube.setMatrixAt(i, m4.makeRotationZ(a).setPosition(x, y, -3.96)));
  tube.userData.back = true;
  root.add(tube);
  bin.push(tube);

  addGarageProps(T, root, own, lit);

  /* ---- turntable */
  const plate = add(new T.CylinderGeometry(1.18, 1.22, 0.02, 72), solid(0x161c26, 0.3, 0.8), 0, -0.011, 0);
  plate.receiveShadow = false;
  const flat = (geo: THREE.BufferGeometry, y: number) => {
    const r = add(geo, lit, 0, y, 0);
    r.rotation.x = -Math.PI / 2;
    return r;
  };
  flat(new T.RingGeometry(1.185, 1.2, 96), 0.0005);
  const dial = flat(new T.RingGeometry(1.08, 1.088, 96, 1, 0, 4.9), 0.0006);
  const dial2 = flat(new T.RingGeometry(1.02, 1.05, 48, 1, 0.4, 0.7), 0.0006);

  /* ---- workbench, drawers and shelves along the walls */
  const chest = (x: number, w: number) => {
    add(new T.BoxGeometry(w, 0.86, 0.5), dark, x, 0.43, -3.6);
    add(new T.BoxGeometry(w + 0.06, 0.05, 0.56), steel, x, 0.88, -3.6);
    for (let i = 0; i < 4; i++) add(new T.BoxGeometry(w - 0.08, 0.012, 0.02), steel, x, 0.2 + i * 0.18, -3.345);
  };
  chest(-2.9, 1.7);
  chest(3, 1.5);
  const wheel = (x: number, y: number, z: number, r: number, turn = 0) => {
    const t = add(new T.TorusGeometry(r, r * 0.21, 10, 36), rubber, x, y, z);
    t.rotation.y = turn;
    add(new T.TorusGeometry(r * 0.78, 0.012, 6, 36), steel, x, y, z).rotation.y = turn;
  };
  wheel(-4.75, 0.42, -1.6, 0.3, Math.PI / 2);
  wheel(-4.75, 0.42, -0.8, 0.3, Math.PI / 2);
  wheel(-4.75, 1.25, -1.2, 0.3, Math.PI / 2);
  wheel(4.75, 0.42, -1.2, 0.3, Math.PI / 2);
  wheel(4.75, 1.2, -1.2, 0.3, Math.PI / 2);
  for (const [x, r] of [[-3.4, 0.13], [-2.95, 0.11], [2.7, 0.14]]) {
    const can = add(new T.CylinderGeometry(r, r, 0.12, 28), steel, x, 0.905 + r, -3.55);
    can.rotation.x = Math.PI / 2;
    add(new T.CylinderGeometry(r * 0.3, r * 0.3, 0.15, 16), dark, x, 0.905 + r, -3.55).rotation.x = Math.PI / 2;
  }
  add(new T.BoxGeometry(0.42, 0.2, 0.22), dark, 3.35, 1.0, -3.55);
  add(new T.BoxGeometry(0.42, 0.02, 0.225), orange, 3.35, 1.06, -3.55);

  /* ---- light from the strips, so metal picks up the accent */
  const back = new T.PointLight(accent.clone(), 5, 6, 2);
  back.position.set(0, 1.6, -2.4);
  root.add(back);
  const top = new T.SpotLight(0xffffff, 16, 7, 0.62, 0.8, 1.6);
  top.position.set(0.4, 3.6, 1);
  root.add(top, top.target);

  /* ---- two robot arms */
  const makeArm = (x: number, z: number, side: number) => {
    const base = new T.Group();
    base.position.set(x, 0, z);
    root.add(base);
    add(new T.CylinderGeometry(0.13, 0.16, 0.3, 24), dark, 0, 0.13, 0, base);
    add(new T.CylinderGeometry(0.105, 0.105, 0.14, 24), orange, 0, 0.35, 0, base);
    const upper = new T.Group();
    upper.position.y = 0.45;
    base.add(upper);
    const joint = (r: number, w: number, to: THREE.Object3D, y = 0) => {
      const j = add(new T.CylinderGeometry(r, r, w, 22), dark, 0, y, 0, to);
      j.rotation.z = Math.PI / 2;
    };
    joint(0.085, 0.19, upper);
    add(new T.BoxGeometry(0.1, ARM_A - 0.1, 0.085), orange, 0, ARM_A / 2, 0, upper);
    const fore = new T.Group();
    fore.position.y = ARM_A;
    upper.add(fore);
    joint(0.068, 0.16, fore);
    add(new T.CylinderGeometry(0.032, 0.046, ARM_B - 0.14, 18), orange, 0, ARM_B / 2 - 0.03, 0, fore);
    joint(0.04, 0.1, fore, ARM_B - 0.1);
    add(new T.CylinderGeometry(0.012, 0.03, 0.12, 14), steel, 0, ARM_B - 0.03, 0, fore);
    const tip = new T.Object3D();
    tip.position.y = ARM_B + 0.03;
    fore.add(tip);
    const beamMat = own(new T.MeshBasicMaterial({ color: accent.clone(), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false }));
    const beam = add(new T.CylinderGeometry(0.0025, 0.0045, 1, 6).translate(0, 0.5, 0), beamMat, 0, 0, 0);
    const rest = new T.Vector3(x + side * 0.12, 1.12, z + 0.32);
    return { base, upper, fore, tip, beam, beamMat, rest, at: rest.clone(), side };
  };
  const arms = [makeArm(-1.02, -0.86, -1), makeArm(0.98, -0.86, 1)];
  const want = new T.Vector3();
  const from = new T.Vector3();
  const up = new T.Vector3(0, 1, 0);
  const dir = new T.Vector3();
  let clock = 0;
  let behind = false;

  return {
    step(dt, work, welding) {
      clock += dt;
      dial.rotation.z += dt * 0.12;
      dial2.rotation.z -= dt * 0.3;
      for (const a of arms) {
        const sway = Math.sin(clock * 1.7 + a.side) * 0.02;
        if (work) want.set(work.x + a.side * 0.13 + sway, Math.max(0.42, work.y + 0.2 + sway), Math.min(-0.24, work.z - 0.3));
        else want.copy(a.rest).setY(a.rest.y + sway);
        a.at.lerp(want, 1 - Math.exp(-dt * 3.4));
        const dx = a.at.x - a.base.position.x;
        const dz = a.at.z - a.base.position.z;
        a.base.rotation.y = Math.atan2(dx, dz);
        const flatD = Math.hypot(dx, dz);
        const h = a.at.y - 0.45;
        const d = Math.min(ARM_A + ARM_B - 0.02, Math.max(0.35, Math.hypot(flatD, h)));
        const lift = Math.atan2(flatD, h);
        const inner = Math.acos(Math.min(1, (ARM_A ** 2 + d * d - ARM_B ** 2) / (2 * ARM_A * d)));
        const elbow = Math.acos(Math.max(-1, Math.min(1, (ARM_A ** 2 + ARM_B ** 2 - d * d) / (2 * ARM_A * ARM_B))));
        a.upper.rotation.x = lift - inner;
        a.fore.rotation.x = Math.PI - elbow;
        const on = !!work && a.at.distanceTo(want) < 0.25;
        a.beamMat.opacity += ((on ? (welding ? 0.95 : 0.4) : 0) - a.beamMat.opacity) * Math.min(1, dt * 9);
        a.beam.visible = !behind && a.beamMat.opacity > 0.02;
        if (a.beam.visible && work) {
          a.base.updateMatrixWorld(true);
          a.tip.getWorldPosition(from);
          dir.copy(work).sub(from);
          a.beam.position.copy(from);
          a.beam.scale.set(1, dir.length(), 1);
          a.beam.quaternion.setFromUnitVectors(up, dir.normalize());
        }
      }
    },
    look({ x, z }) {
      for (const o of root.children) {
        if ((o as THREE.Light).isLight) continue;
        const p = o.position;
        o.visible = !((z < -2.6 && (p.z < -3.2 || o.userData.back)) || (z > 2.9 && p.z > 2.6) || (x < -3.9 && p.x < -4.2) || (x > 3.9 && p.x > 4.2));
      }
      /* From behind the bike the arms would stand in the way. */
      behind = z < -0.3;
      for (const a of arms) a.base.visible = !behind;
    },
    setAccent(c) {
      lit.color.copy(c);
      back.color.copy(c);
      for (const a of arms) a.beamMat.color.copy(c);
    },
    dispose() {
      root.removeFromParent();
      scene.fog = null;
      for (const b of bin) b.dispose();
    },
  };
}
