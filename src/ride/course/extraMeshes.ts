import type { Extras, ExtrasSpec } from "./extras";
import { mudTile } from "./ground";
import type { Track } from "./track";
import type { createTrackKit } from "./trackKit";

type Three = typeof import("three");

/** Draws the coins, boost pads, corner targets and mud of one track. */
export function createExtraMeshes(T: Three, kit: ReturnType<typeof createTrackKit>, track: Track, set: ExtrasSpec) {
  const { root, own, paint, strip, scatter, place } = kit;
  const spot = (s: number, d: number, up: number) => {
    const p = track.pointAt(s, d);
    return { x: p.x, y: track.heightOn(((s % track.LAP) + track.LAP) % track.LAP, d) + up, z: p.z, yaw: -p.yaw };
  };

  /* ---- boost pads: arrows that run the way they push */
  const arrows = paint(64, 64, (g) => {
    g.fillStyle = "#07212b";
    g.fillRect(0, 0, 64, 64);
    g.fillStyle = "#35f0ff";
    g.beginPath();
    [[4, 44], [32, 14], [60, 44], [60, 60], [32, 30], [4, 60]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  }, true);
  const padMat = own(new T.MeshBasicMaterial({ map: arrows, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  const pad = own(new T.PlaneGeometry(2.5, 3.8).rotateX(-Math.PI / 2));
  const uv = pad.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * 2);
  scatter(pad, padMat, set.pads.map((p) => ((q) => place(q.x, q.y, q.z, q.yaw))(spot(p.s, p.d, 0.04))));

  /* ---- mud, laid along the lap with a ragged edge */
  if (set.mud.length) {
    const mat = own(new T.MeshPhongMaterial({ map: mudTile(kit), vertexColors: true, shininess: 90, specular: 0x6f7f8c, transparent: true }));
    mat.userData.wet = 1;
    for (const m of set.mud) {
      const at = Array.from({ length: Math.ceil(m.len) + 1 }, (_, i) => m.s + (m.len * i) / Math.ceil(m.len));
      const across = [-1, -0.8, -0.4, 0, 0.4, 0.8, 1].map((k) => m.d + k * m.half);
      const geo = strip(at, across, 0.035, 3);
      const n = across.length;
      const col = new Float32Array(at.length * n * 4);
      for (let i = 0; i < at.length; i++)
        for (let k = 0; k < n; k++) {
          const end = Math.min(i, at.length - 1 - i);
          const side = Math.min(k, n - 1 - k);
          const edge = Math.min(1, end * 0.45, side * 0.75) * (0.8 + 0.2 * Math.sin(i * 2.1 + k * 1.7));
          col.set([1, 1, 1, edge], (i * n + k) * 4);
        }
      geo.setAttribute("color", new T.BufferAttribute(col, 4));
      root.add(new T.Mesh(geo, mat));
    }
  }

  /* ---- coins */
  const face = paint(128, 128, (g) => {
    const disc = (r: number, ink: string) => {
      g.fillStyle = ink;
      g.beginPath();
      g.arc(64, 64, r, 0, 7);
      g.fill();
    };
    disc(90, "#ffd95e");
    disc(52, "#b87a10");
    disc(48, "#f3b32c");
    g.fillStyle = "#fff0a6";
    g.beginPath();
    [[74, 26], [42, 70], [61, 70], [54, 102], [87, 56], [67, 56]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.fill();
  });
  const coinGeo = own(new T.CylinderGeometry(0.44, 0.44, 0.1, 22).rotateX(Math.PI / 2));
  const gold = own(new T.MeshLambertMaterial({ map: face, emissive: 0xffb84a, emissiveMap: face, emissiveIntensity: 0.5 }));
  const rim = own(new T.MeshLambertMaterial({ color: 0xe0a01c, emissive: 0x7a4c00 }));
  const coins = own(new T.InstancedMesh(coinGeo, [rim, gold, gold], set.coins.length));
  coins.frustumCulled = false;
  root.add(coins);
  const coinAt = set.coins.map((c) => spot(c.s, c.d, 0.95 + c.up));

  /* ---- corner targets: a bar of light on the inside kerb */
  const apexGeo = own(new T.BoxGeometry(0.5, 0.16, 5.4));
  const apexMat = own(new T.MeshBasicMaterial({ color: 0xffffff }));
  const targets = set.apexes.length ? scatter(apexGeo, apexMat, set.apexes.map((a) => ((q) => place(q.x, q.y, q.z, q.yaw))(spot(a.s, a.d + Math.sign(a.d) * 1.3, 0.1))), [0x23c76a]) : null;
  const [calm, hot, tint] = [new T.Color(0x1f9f58), new T.Color(0xd8ffe6), new T.Color()];

  const update = (state: Extras | null, time: number) => {
    arrows.offset.y = -((time * 1.6) % 1);
    let n = 0;
    coinAt.forEach((c, i) => {
      if (!state || state.coinUp(i)) coins.setMatrixAt(n++, place(c.x, c.y, c.z, time * 2.6 + i * 0.5));
    });
    coins.count = n;
    coins.instanceMatrix.needsUpdate = true;
    if (targets?.instanceColor && state) {
      set.apexes.forEach((_, i) => targets.setColorAt(i, tint.copy(calm).lerp(hot, state.lit(i))));
      targets.instanceColor.needsUpdate = true;
    }
  };
  update(null, 0);
  return { update };
}
