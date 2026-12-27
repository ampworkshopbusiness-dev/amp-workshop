import type * as THREE from "three";

type Three = typeof import("three");
type Vec = [number, number, number];

export type ToolId = "impact" | "ratchet" | "hex" | "hammer";

/**
 * The hand tools of the garage show, at real size next to the bike.
 *
 * Each is drawn with the bolt head at its origin and its body standing out along +Z, so placing
 * one is only a matter of a point and a direction.
 */
export interface Tools {
  root: THREE.Group;
  /** Puts one tool at a point, facing back along `axis`. `turn` is how far the bolt has turned, `beat` counts hammer blows. */
  hold(id: ToolId, at: THREE.Vector3, axis: THREE.Vector3, size: number, turn: number, beat: number): void;
  rest(): void;
  dispose(): void;
}

export function createTools(T: Three): Tools {
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const mat = (color: number, metalness: number, roughness: number) => keep(new T.MeshStandardMaterial({ color, metalness, roughness }));
  const steel = mat(0xd3d9e0, 0.95, 0.22);
  const dark = mat(0x15181d, 0.35, 0.55);
  const shell = mat(0xff8a1f, 0.1, 0.5);
  const wood = mat(0x9a6234, 0, 0.7);
  const add = (to: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, [x, y, z]: Vec = [0, 0, 0]) => {
    const mesh = new T.Mesh(keep(geo), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    to.add(mesh);
    return mesh;
  };
  /** A round piece standing along Z from `from` to `to`. */
  const rod = (to: THREE.Object3D, m: THREE.Material, r0: number, r1: number, from: number, end: number, sides = 20) =>
    add(to, new T.CylinderGeometry(r1, r0, end - from, sides).rotateX(Math.PI / 2), m, [0, 0, (from + end) / 2]);
  const box = (to: THREE.Object3D, m: THREE.Material, w: number, h: number, d: number, at: Vec, tilt = 0) => {
    const b = add(to, new T.BoxGeometry(w, h, d), m, at);
    b.rotation.x = tilt;
    return b;
  };

  const root = new T.Group();
  const make = () => {
    const [tool, spin] = [new T.Group(), new T.Group()];
    tool.add(spin);
    tool.visible = false;
    root.add(tool);
    return { tool, spin };
  };

  /* Cordless impact driver: socket, nose, motor, grip and a battery at the bottom. */
  const impact = make();
  rod(impact.spin, steel, 0.0115, 0.0115, 0, 0.03, 6);
  rod(impact.spin, steel, 0.007, 0.007, 0.03, 0.052);
  rod(impact.tool, dark, 0.017, 0.028, 0.048, 0.088);
  rod(impact.tool, shell, 0.03, 0.03, 0.088, 0.16);
  rod(impact.tool, dark, 0.03, 0.024, 0.16, 0.178);
  for (const z of [0.104, 0.124, 0.144]) rod(impact.tool, dark, 0.0306, 0.0306, z, z + 0.004);
  box(impact.tool, dark, 0.03, 0.1, 0.036, [0, -0.068, 0.138], -0.16);
  box(impact.tool, shell, 0.012, 0.026, 0.012, [0, -0.042, 0.112]);
  box(impact.tool, shell, 0.05, 0.012, 0.076, [0, -0.121, 0.146]);
  box(impact.tool, dark, 0.056, 0.034, 0.086, [0, -0.143, 0.146]);

  /* Ratchet with a socket: the handle swings and the head clicks over. */
  const ratchet = make();
  rod(ratchet.tool, steel, 0.0145, 0.0145, 0, 0.034, 6);
  rod(ratchet.spin, steel, 0.02, 0.02, 0.034, 0.052);
  rod(ratchet.spin, dark, 0.009, 0.009, 0.052, 0.056);
  const arm = add(ratchet.spin, new T.CylinderGeometry(0.0065, 0.0075, 0.11, 14), steel, [0, 0.07, 0.043]);
  arm.scale.z = 0.8;
  add(ratchet.spin, new T.CylinderGeometry(0.0115, 0.0105, 0.1, 14), dark, [0, 0.17, 0.043]);
  add(ratchet.spin, new T.SphereGeometry(0.0115, 14, 8), dark, [0, 0.22, 0.043]);

  /* T-handle hex key, for plastics, clamps and calipers. */
  const hex = make();
  rod(hex.spin, steel, 0.0032, 0.0032, 0, 0.1, 6);
  add(hex.spin, new T.CapsuleGeometry(0.0085, 0.072, 4, 12).rotateZ(Math.PI / 2), shell, [0, 0, 0.106]);

  /* Hammer, swung from the end of its handle. */
  const hammer = make();
  const SWING = 0.24;
  hammer.spin.position.set(0, -SWING, 0.034);
  add(hammer.spin, new T.CylinderGeometry(0.017, 0.017, 0.034, 18).rotateX(Math.PI / 2), dark, [0, SWING, -0.017]);
  add(hammer.spin, new T.CylinderGeometry(0.0125, 0.0145, 0.03, 18).rotateX(Math.PI / 2), steel, [0, SWING, 0.013]);
  add(hammer.spin, new T.SphereGeometry(0.0145, 16, 10), steel, [0, SWING, 0.034]);
  add(hammer.spin, new T.CylinderGeometry(0.0085, 0.011, SWING, 14), wood, [0, SWING / 2, 0.008]);

  const all = { impact, ratchet, hex, hammer };
  const aim = new T.Vector3();
  return {
    root,
    hold(id, at, axis, size, turn, beat) {
      for (const [k, v] of Object.entries(all)) v.tool.visible = k === id && size > 0.02;
      const { tool, spin } = all[id];
      tool.position.copy(at);
      tool.scale.setScalar(size);
      /* `lookAt` works in the scene, and the tools sit in the bike's own scaled frame. */
      tool.updateWorldMatrix(true, false);
      aim.copy(at).add(axis);
      tool.parent!.localToWorld(aim);
      tool.lookAt(aim);
      if (id === "impact") {
        spin.rotation.z = turn * 3;
        /* It hammers in the hand while it drives. */
        tool.rotateZ(Math.sin(turn * 9) * 0.05);
      } else if (id === "ratchet") spin.rotation.z = 0.5 + Math.sin(turn * 0.9) * 0.55;
      else if (id === "hex") spin.rotation.z = turn;
      else {
        /* Slow back, fast down. */
        const k = beat % 1;
        spin.rotation.x = 0.7 * (k < 0.65 ? Math.sin((k / 0.65) * (Math.PI / 2)) : 1 - ((k - 0.65) / 0.35) ** 2);
      }
    },
    rest() {
      for (const v of Object.values(all)) v.tool.visible = false;
    },
    dispose() {
      for (const o of owned) o.dispose();
    },
  };
}
