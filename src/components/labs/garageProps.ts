/**
 * What fills the garage: hand tools on pegboards, spare parts leaning on the walls, and a roll-up
 * warehouse door behind the camera. Tools and door are plain geometry; the spare parts are the
 * bike's own frame, swingarm, forks and wheels, which are already loaded for the bike.
 */
import type * as THREE from "three";
import { loadGlbParts } from "./glbParts";
import { URL_LOW } from "./ultraBee";

type Three = typeof import("three");
type Own = <X extends { dispose(): void }>(x: X) => X;

export function addGarageProps(T: Three, root: THREE.Object3D, own: Own, lit: THREE.Material): void {
  const mat = (color: number, roughness: number, metalness: number) => own(new T.MeshStandardMaterial({ color, roughness, metalness }));
  /** Kept out of the haze, so the far door still reads across the room. */
  const clear = (m: THREE.MeshStandardMaterial) => ((m.fog = false), m);
  const chrome = mat(0xc3cad3, 0.28, 0.9);
  const red = mat(0xb4231c, 0.45, 0.2);
  const yellow = mat(0xe0a81c, 0.5, 0.2);
  const black = mat(0x14171c, 0.7, 0.2);
  const steel = mat(0x3c4654, 0.5, 0.7);
  const put = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = root, turn = 0) => {
    const o = new T.Mesh(own(geo), m);
    o.position.set(x, y, z);
    o.rotation.z = turn;
    to.add(o);
    return o;
  };
  const bar = (w: number, h: number, d = 0.014) => new T.BoxGeometry(w, h, d);

  /* ---- pegboards */
  const holes = document.createElement("canvas");
  holes.width = holes.height = 64;
  const g = holes.getContext("2d");
  if (g) {
    g.fillStyle = "#2b3442";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#0d1118";
    for (const x of [16, 48]) for (const y of [16, 48]) g.fillRect(x - 3, y - 3, 6, 6);
  }
  const pegs = (x: number, w: number, h: number) => {
    const map = own(new T.CanvasTexture(holes));
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.repeat.set(w * 9, h * 9);
    map.colorSpace = T.SRGBColorSpace;
    const board = new T.Group();
    board.position.set(x, 1.62, -3.9);
    root.add(board);
    put(new T.BoxGeometry(w, h, 0.03), own(new T.MeshStandardMaterial({ map, roughness: 0.8, metalness: 0.2 })), 0, 0, 0, board);
    put(bar(w, 0.02, 0.06), lit, 0, h / 2 + 0.02, 0.02, board);
    return board;
  };
  const Z = 0.03;
  const wrench = (to: THREE.Object3D, x: number, y: number, long: number) => {
    put(bar(0.018, long), chrome, x, y, Z, to);
    put(new T.TorusGeometry(0.022, 0.008, 6, 16), chrome, x, y + long / 2 + 0.015, Z, to);
    put(new T.TorusGeometry(0.022, 0.009, 6, 14, 4.2), chrome, x, y - long / 2 - 0.015, Z, to, -0.55 - Math.PI / 2 + Math.PI);
  };
  const driver = (to: THREE.Object3D, x: number, y: number, grip: THREE.Material) => {
    put(new T.CylinderGeometry(0.016, 0.02, 0.1, 10), grip, x, y + 0.08, Z + 0.01, to);
    put(new T.CylinderGeometry(0.005, 0.005, 0.16, 8), chrome, x, y - 0.05, Z + 0.01, to);
  };
  const pliers = (to: THREE.Object3D, x: number, y: number) => {
    for (const s of [-1, 1]) {
      put(bar(0.018, 0.15), red, x + s * 0.024, y - 0.07, Z, to, s * 0.18);
      put(bar(0.016, 0.07), chrome, x + s * 0.008, y + 0.04, Z, to, -s * 0.1);
    }
  };
  const hammer = (to: THREE.Object3D, x: number, y: number) => {
    put(bar(0.024, 0.28, 0.02), yellow, x, y, Z, to);
    put(bar(0.13, 0.042, 0.04), steel, x, y + 0.15, Z + 0.01, to);
  };
  const left = pegs(-2.85, 1.9, 0.95);
  for (let i = 0; i < 7; i++) wrench(left, -0.82 + i * 0.085, 0.12 - i * 0.008, 0.34 - i * 0.03);
  for (let i = 0; i < 5; i++) driver(left, -0.1 + i * 0.09, 0.2, i % 2 ? yellow : red);
  pliers(left, 0.46, 0.25);
  pliers(left, 0.62, 0.25);
  hammer(left, 0.8, 0.14);
  /* A hacksaw, and a torque wrench along the bottom. */
  put(bar(0.42, 0.014), chrome, 0.1, -0.26, Z, left);
  put(bar(0.42, 0.018), red, 0.1, -0.12, Z, left);
  for (const s of [-1, 1]) put(bar(0.016, 0.15), red, 0.1 + s * 0.205, -0.19, Z, left);
  put(new T.CylinderGeometry(0.013, 0.013, 0.62, 10), chrome, -0.55, -0.36, Z, left, Math.PI / 2);
  put(new T.CylinderGeometry(0.02, 0.02, 0.16, 10), black, -0.8, -0.36, Z, left, Math.PI / 2);

  const right = pegs(3, 1.7, 0.95);
  for (let i = 0; i < 6; i++) wrench(right, 0.3 + i * 0.09, 0.16, 0.2 + i * 0.03);
  hammer(right, 0.2, 0.12);
  /* A chain and two coils of cable on hooks, and a drill. */
  for (const [x, r, m] of [[-0.62, 0.13, steel], [-0.3, 0.12, yellow], [-0.02, 0.1, black]] as const) {
    for (let k = 0; k < 3; k++) put(new T.TorusGeometry(r - k * 0.008, 0.009, 6, 26), m, x, 0.18, Z + k * 0.012, right).scale.y = 1.35;
  }
  put(new T.CylinderGeometry(0.035, 0.04, 0.2, 14), yellow, -0.45, -0.25, 0.07, right, Math.PI / 2);
  put(bar(0.05, 0.14, 0.05), black, -0.38, -0.33, 0.07, right, 0.15);
  put(new T.CylinderGeometry(0.006, 0.006, 0.09, 8), chrome, -0.6, -0.25, 0.07, right, Math.PI / 2);

  /* ---- roll-up door on the wall behind the camera */
  const door = new T.Group();
  door.position.set(0, 0, 3.96);
  door.rotation.y = Math.PI;
  root.add(door);
  const W = 6.2;
  const H = 3;
  const rows = 26;
  const slats = new T.InstancedMesh(own(new T.CylinderGeometry(H / rows / 2, H / rows / 2, W, 10, 1).rotateZ(Math.PI / 2).scale(1, 1.06, 0.5)), clear(mat(0x8e9aa8, 0.5, 0.45)), rows);
  own(slats);
  const at = new T.Matrix4();
  for (let i = 0; i < rows; i++) slats.setMatrixAt(i, at.makeTranslation(0, 0.1 + (i + 0.5) * (H / rows), 0));
  door.add(slats);
  const stripe = document.createElement("canvas");
  stripe.width = 256;
  stripe.height = 32;
  const s = stripe.getContext("2d");
  if (s) {
    s.fillStyle = "#e6b01e";
    s.fillRect(0, 0, 256, 32);
    s.fillStyle = "#15171b";
    for (let x = -32; x < 256; x += 32) {
      s.beginPath();
      s.moveTo(x, 32);
      s.lineTo(x + 16, 32);
      s.lineTo(x + 48, 0);
      s.lineTo(x + 32, 0);
      s.fill();
    }
  }
  const stripes = own(new T.CanvasTexture(stripe));
  stripes.wrapS = T.RepeatWrapping;
  stripes.repeat.set(4, 1);
  stripes.colorSpace = T.SRGBColorSpace;
  put(new T.BoxGeometry(W, 0.13, 0.08), own(new T.MeshStandardMaterial({ map: stripes, roughness: 0.6, fog: false })), 0, 0.065, 0.01, door);
  for (const x of [-1, 1]) {
    put(new T.BoxGeometry(0.16, H + 0.25, 0.14), steel, x * (W / 2 + 0.06), (H + 0.25) / 2, 0.03, door);
    put(new T.BoxGeometry(0.02, H, 0.02), lit, x * (W / 2 + 0.16), H / 2, 0.06, door);
    put(new T.BoxGeometry(0.4, 0.05, 0.05), black, x * 0.9, 0.26, 0.07, door);
  }
  put(new T.CylinderGeometry(0.19, 0.19, W + 0.3, 20).rotateZ(Math.PI / 2), steel, 0, H + 0.24, 0.12, door);
  for (let i = 0; i < 22; i++) put(new T.TorusGeometry(0.02, 0.005, 5, 10).scale(0.7, 1.3, 1), chrome, W / 2 - 0.12, 0.8 + i * 0.045, 0.1, door).rotation.y = i % 2 ? 1.4 : 0;
  const sign = document.createElement("canvas");
  sign.width = 512;
  sign.height = 256;
  const p = sign.getContext("2d");
  if (p) {
    p.fillStyle = "rgba(236,242,250,.8)";
    p.font = "800 250px system-ui, sans-serif";
    p.textAlign = "center";
    p.textBaseline = "middle";
    p.fillText("01", 256, 140);
  }
  const signMap = own(new T.CanvasTexture(sign));
  signMap.colorSpace = T.SRGBColorSpace;
  put(new T.PlaneGeometry(2.2, 1.1), own(new T.MeshBasicMaterial({ map: signMap, transparent: true, opacity: 0.75, depthWrite: false, fog: false })), 0, 1.75, 0.075, door);
  const glow = new T.SpotLight(0xffd9a0, 24, 7, 1.15, 0.8, 1.5);
  glow.position.set(0, 3.3, 1.2);
  glow.target.position.set(0, 1.2, 3.96);
  root.add(glow, glow.target);
  /* Work lights over the pegboards and the parts between them. */
  for (const x of [-2.8, 0, 2.9]) {
    const lamp = new T.SpotLight(0xdce9ff, x ? 15 : 9, 5, 0.85, 0.9, 1.5);
    lamp.position.set(x, 3, -2);
    lamp.target.position.set(x, 1, -3.9);
    root.add(lamp, lamp.target);
  }
  /* Cones and a stack of crates beside it. */
  for (const [x, z] of [[-3.7, 3.3], [3.8, 3.1]]) {
    put(new T.ConeGeometry(0.13, 0.42, 20), own(new T.MeshStandardMaterial({ color: 0xf0631a, roughness: 0.6 })), x, 0.21, z);
    put(new T.BoxGeometry(0.34, 0.02, 0.34), black, x, 0.01, z);
  }
  const crate = mat(0x4a3b2a, 0.9, 0);
  for (const [x, y, z, a] of [[4.3, 0.25, 2.2, 0.1], [4.35, 0.75, 2.25, -0.12], [4.25, 0.25, 1.6, -0.05]]) put(new T.BoxGeometry(0.5, 0.48, 0.5), crate, x, y, z).rotation.y = a;

  /* ---- spare parts against the walls: the bike's own shapes */
  void loadGlbParts(URL_LOW).then((parts) => {
    if (!parts || !root.parent) return;
    const spare = (keys: string[], m: THREE.Material, x: number, z: number, face: number, lean: number, roll = 0, drop = 0) => {
      const g = new T.Group();
      for (const k of keys) if (parts[k]) g.add(new T.Mesh(parts[k], m));
      if (!g.children.length) return;
      /* Rolled first, then stood on the floor, then tipped back against the wall. */
      const inner = new T.Group();
      inner.add(g);
      g.rotation.z = roll;
      const box = new T.Box3().setFromObject(g);
      const mid = box.getCenter(new T.Vector3());
      g.position.set(-mid.x, -box.min.y, -mid.z);
      inner.rotation.x = -lean;
      const spot = new T.Group();
      spot.add(inner);
      spot.position.set(x, drop, z);
      spot.rotation.y = face;
      root.add(spot);
    };
    const [L, R] = [Math.PI / 2, -Math.PI / 2];
    const bare = mat(0x8d97a3, 0.45, 0.8);
    spare(["frame"], bare, -1.55, -3.72, 0, 0.2, 0.5);
    spare(["frame", "subframe"], mat(0x9c2a22, 0.4, 0.2), 1.6, -3.72, 0, 0.2, -0.35);
    spare(["swingarm"], bare, -0.75, -3.8, 0, 0.16, 1.35);
    spare(["swingarm"], steel, 0.7, -3.8, 0, 0.16, 1.7);
    spare(["fork_outer", "fork_stanchion", "fork_clamp", "fork_foot"], chrome, -4.72, 0.5, L, 0.2);
    spare(["frame"], steel, -4.65, 1.5, L, 0.22, 0.2);
    spare(["tire_r", "rim_r", "spokes_r"], black, -4.78, 2.6, L, 0.16);
    spare(["swingarm"], bare, 4.75, 0.1, R, 0.18, 1.5);
    spare(["tire_f", "rim_f", "spokes_f"], black, 4.78, 0.75, R, 0.16);
    spare(["seat"], black, 3.3, -3.6, 0, 0, 0, 0.91);
  });
}
