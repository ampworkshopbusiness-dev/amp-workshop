import type * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Three = typeof import("three");

/** Planes coming in over downtown, and a helicopter that circles the rider or lights up a chase. */
export function createAircraft(T: Three, parent: THREE.Object3D, own: <G extends { dispose(): void }>(g: G) => G, tex: { soft: THREE.Texture }) {
  const paint = (parts: [THREE.BufferGeometry, number][]) =>
    own(
      mergeGeometries(
        parts.map(([g, hex]) => {
          const c = new T.Color(hex);
          const flat = g.index ? g.toNonIndexed() : g;
          flat.deleteAttribute("uv");
          flat.setAttribute("color", new T.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
          return flat;
        }),
      )!,
    );
  const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new T.BoxGeometry(w, h, d).translate(x, y, z);
  const tube = (r0: number, r1: number, len: number, x: number, y = 0, sides = 12) => new T.CylinderGeometry(r1, r0, len, sides).rotateZ(-Math.PI / 2).translate(x, y, 0);
  const body = own(new T.MeshLambertMaterial({ vertexColors: true, fog: false }));
  const lamp = own(new T.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  const lampFlash = own(lamp.clone());

  /* Nose is +x, as with the cars. */
  const wing = (span: number, root: number, tip: number, sweep: number, x: number, y: number, thick: number) => {
    const s = new T.Shape();
    s.moveTo(root / 2, 0);
    s.lineTo(-sweep + tip / 2, span);
    s.lineTo(-sweep - tip / 2, span);
    s.lineTo(-root / 2, 0);
    s.lineTo(-sweep - tip / 2, -span);
    s.lineTo(-sweep + tip / 2, -span);
    return new T.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(x, y, 0);
  };
  const planeGeo = paint([
    [tube(2, 2, 26, 0, 0, 14), 0xdfe5ec],
    [new T.SphereGeometry(2, 14, 10).scale(1.9, 1, 1).translate(13, 0, 0), 0xdfe5ec],
    [tube(0.5, 2, 8, -17, 0.6, 14), 0xdfe5ec],
    [wing(17, 7, 2.2, 7, 1, -0.9, 0.5), 0xaab4c0],
    [wing(6, 3.4, 1.4, 3, -18.5, 1, 0.3), 0xaab4c0],
    [box(4.6, 6.4, 0.4, -18.6, 4, 0), 0x3b6cf0],
    [tube(1.1, 1.1, 3.6, 2.4, -2.1).translate(0, 0, 6), 0x59636f],
    [tube(1.1, 1.1, 3.6, 2.4, -2.1).translate(0, 0, -6), 0x59636f],
  ]);
  const planeLamps = paint([
    [box(24, 0.42, 0.1, 0, 0.6, 2), 0xffe2a8],
    [box(24, 0.42, 0.1, 0, 0.6, -2), 0xffe2a8],
    [box(0.9, 0.5, 0.9, -6, -0.6, 17), 0x25ff6a],
    [box(0.9, 0.5, 0.9, -6, -0.6, -17), 0xff2020],
    [box(0.5, 1, 2.6, 6, -1.4, 0), 0xffffff],
  ]);
  const beaconGeo = paint([[box(0.9, 0.9, 0.9, -3, 2.4, 0), 0xff2a2a], [box(0.9, 0.9, 0.9, -21, 0.6, 0), 0xffffff]]);
  const plane = new T.Group();
  const planeBlink = new T.Mesh(beaconGeo, lampFlash);
  plane.add(new T.Mesh(planeGeo, body), new T.Mesh(planeLamps, lamp), planeBlink);
  plane.scale.setScalar(1.25);
  plane.visible = false;

  const heliGeo = paint([
    [new T.SphereGeometry(1.35, 14, 10).scale(1.6, 1, 0.95), 0x232a35],
    [new T.SphereGeometry(1.1, 12, 8).scale(1.1, 0.8, 0.86).translate(1.25, 0.1, 0), 0x0e1a26],
    [tube(0.22, 0.6, 5.2, -4, 0.35, 8), 0x232a35],
    [box(0.9, 1.7, 0.12, -6.5, 1, 0), 0x3b6cf0],
    [box(0.24, 0.9, 0.24, 0, 1.5, 0), 0x59636f],
    [box(3.6, 0.1, 0.12, 0.2, -1.8, 0.95), 0x59636f],
    [box(3.6, 0.1, 0.12, 0.2, -1.8, -0.95), 0x59636f],
    [box(0.1, 0.8, 1.9, 0.9, -1.4, 0), 0x59636f],
    [box(0.1, 0.8, 1.9, -0.7, -1.4, 0), 0x59636f],
  ]);
  const heliLamps = paint([[box(0.24, 0.24, 0.24, 0.4, -1.3, 0.9), 0x25ff6a], [box(0.24, 0.24, 0.24, 0.4, -1.3, -0.9), 0xff2020], [box(0.4, 0.3, 0.4, 1.4, -1.15, 0), 0xffffff]]);
  const heli = new T.Group();
  const rotor = new T.Mesh(paint([[box(9.6, 0.05, 0.3, 0, 0, 0), 0x0c1016], [box(0.3, 0.05, 9.6, 0, 0, 0), 0x0c1016]]), body);
  rotor.position.y = 1.98;
  const heliBlink = new T.Mesh(paint([[box(0.34, 0.34, 0.34, -6.5, 1.9, 0), 0xff2a2a]]), lampFlash);
  heli.add(new T.Mesh(heliGeo, body), new T.Mesh(heliLamps, lamp), rotor, heliBlink);
  heli.scale.setScalar(1.35);

  /* The searchlight: a soft cone, and the spot it makes on the ground. */
  const beamMat = own(new T.MeshBasicMaterial({ color: 0xbfe2ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
  const beam = new T.Mesh(own(new T.CylinderGeometry(0.4, 6, 1, 20, 1, true).translate(0, -0.5, 0)), beamMat);
  const spotMat = own(new T.MeshBasicMaterial({ map: tex.soft, color: 0xbfe2ff, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
  const spot = new T.Mesh(own(new T.PlaneGeometry(20, 20).rotateX(-Math.PI / 2)), spotMat);
  for (const o of [plane, heli, beam, spot]) {
    o.traverse((m) => (m.frustumCulled = false));
    parent.add(o);
  }
  beam.renderOrder = spot.renderOrder = 4;

  const down = new T.Vector3(0, -1, 0);
  const aim = new T.Vector3();
  const from = new T.Vector3();
  let wait = 9;
  let leg = 0;
  let trip = 0;
  let turn = 0;
  let hunt = 0;
  let placed = false;
  const LONG = 1500;
  return {
    /** Metres to the plane and to the helicopter. */
    step(dt: number, now: number, x: number, y: number, z: number, chase: boolean): { plane: number; heli: number } {
      lampFlash.color.setScalar(now % 1.1 < 0.12 ? 1 : 0.05);
      /* Planes come in from the south-east, down toward the airport north-west of town. */
      let planeGap = Infinity;
      if (wait > 0) {
        wait -= dt;
        plane.visible = false;
        if (wait <= 0) {
          leg = 0;
          trip++;
          /* The next one passes near wherever the rider is by then. */
          plane.userData.at = [x + Math.sin(trip * 2.4) * 130, z + Math.cos(trip * 1.7) * 130];
        }
      } else {
        leg += dt * 62;
        const [cx, cz] = plane.userData.at as [number, number];
        const k = leg / LONG;
        plane.position.set(cx + (0.5 - k) * LONG * 0.78, 175 - k * 60, cz + (0.5 - k) * LONG * 0.62);
        plane.rotation.set(0, Math.atan2(0.62, -0.78), -0.04, "YZX");
        plane.visible = true;
        planeGap = plane.position.distanceTo(aim.set(x, y, z));
        if (leg > LONG) wait = 24 + ((trip * 7.3) % 20);
      }
      hunt += ((chase ? 1 : 0) - hunt) * Math.min(1, dt * 0.5);
      turn += dt * (0.13 + hunt * 0.12);
      const r = 105 - hunt * 78;
      aim.set(x + Math.cos(turn) * r, y + 66 - hunt * 28, z + Math.sin(turn) * r);
      if (!placed || heli.position.distanceTo(aim) > 700) heli.position.copy(aim);
      placed = true;
      from.copy(heli.position);
      heli.position.lerp(aim, 1 - Math.exp(-dt * (0.45 + hunt * 0.8)));
      const [vx, vz] = [heli.position.x - from.x, heli.position.z - from.z];
      if (Math.hypot(vx, vz) > 1e-4) {
        const want = Math.atan2(-vz, vx);
        heli.rotation.y += Math.atan2(Math.sin(want - heli.rotation.y), Math.cos(want - heli.rotation.y)) * Math.min(1, dt * 1.6);
      }
      heli.rotation.z = -0.1 - hunt * 0.06;
      rotor.rotation.y = now * 31;
      const lit = Math.max(0, hunt - 0.15);
      beam.visible = spot.visible = lit > 0.02;
      if (beam.visible) {
        beamMat.opacity = 0.075 * lit;
        spotMat.opacity = 0.5 * lit;
        aim.set(x + Math.sin(now * 1.3) * 1.6, y, z + Math.cos(now * 1.1) * 1.6);
        beam.position.copy(heli.position).y -= 1.6;
        spot.position.copy(aim).y += 0.12;
        aim.sub(beam.position);
        const len = aim.length();
        beam.quaternion.setFromUnitVectors(down, aim.divideScalar(len));
        beam.scale.set(1, len, 1);
      }
      return { plane: planeGap, heli: heli.position.distanceTo(aim.set(x, y, z)) };
    },
  };
}
