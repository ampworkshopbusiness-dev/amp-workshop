import type * as THREE from "three";

type Three = typeof import("three");
/** How far ahead of the bike it floats, and how high. */
const AHEAD = 7;
const HIGH = 2.9;

/** The neon arrow over the street race. It leans toward the rider and is drawn over everything, so it can always be read. */
export function createWayArrow(T: Three, scene: THREE.Object3D) {
  const shape = new T.Shape();
  shape.moveTo(0, 1);
  for (const [x, y] of [[0.78, 0.12], [0.33, 0.12], [0.33, -0.8], [-0.33, -0.8], [-0.33, 0.12], [-0.78, 0.12]]) shape.lineTo(x, y);
  shape.closePath();
  const flat = new T.ShapeGeometry(shape).rotateX(-Math.PI / 2);
  const paint = (color: number, opacity: number, glow = false) =>
    new T.MeshBasicMaterial({ color, opacity, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false, side: T.DoubleSide, ...(glow ? { blending: T.AdditiveBlending } : null) });
  const mats = [paint(0x19e3ff, 0.16, true), paint(0x19e3ff, 0.3, true), paint(0x04121f, 0.9), paint(0x19e3ff, 1), paint(0xffffff, 0.85)];
  const root = new T.Group();
  const lean = new T.Group();
  const turn = new T.Group();
  lean.rotation.x = 0.95;
  root.add(lean);
  lean.add(turn);
  [1.42, 1.24, 1.12, 1, 0.52].forEach((size, i) => {
    const mesh = new T.Mesh(flat, mats[i]);
    mesh.scale.setScalar(size);
    mesh.renderOrder = 60 + i;
    mesh.frustumCulled = false;
    turn.add(mesh);
  });
  root.visible = false;
  scene.add(root);
  const straight = new T.Color(0x19e3ff);
  const corner = new T.Color(0xff2e93);
  const now = new T.Color();
  let shown = 0;
  return {
    root,
    /** `way` is the heading to ride. Null puts the arrow away. */
    set(way: number | null, at: { x: number; y: number; z: number; yaw: number }, dt: number) {
      if (way === null) {
        root.visible = false;
        return;
      }
      const off = Math.atan2(Math.sin(way - at.yaw), Math.cos(way - at.yaw));
      shown = root.visible ? shown + Math.atan2(Math.sin(off - shown), Math.cos(off - shown)) * (1 - Math.exp(-dt * 9)) : off;
      root.visible = true;
      root.position.set(at.x + Math.sin(at.yaw) * AHEAD, at.y + HIGH, at.z - Math.cos(at.yaw) * AHEAD);
      root.rotation.y = -at.yaw;
      turn.rotation.y = -shown;
      /* Blue for straight on, pink for turn. */
      now.copy(straight).lerp(corner, Math.min(1, Math.max(0, (Math.abs(shown) - 0.25) / 0.5)));
      for (const i of [0, 1, 3]) mats[i].color.copy(now);
    },
    dispose() {
      flat.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
