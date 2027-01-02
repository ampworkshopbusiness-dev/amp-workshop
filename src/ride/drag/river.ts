import type * as THREE from "three";
import type { Obstacle } from "../city/layout";
import { choppy } from "../chop";
import { bend, lifted, ROAD_END } from "./layout";

type Three = typeof import("three");

/** A river closes the coast off at each end, from the hill to the sea: the middle of each one along the road, and which way the riding is from it. */
export const RIVERS = [{ z: 126, toward: -1 }, { z: -ROAD_END - 40, toward: 1 }] as const;
/** Half as wide as the water is. */
export const RIVER_HALF = 18;
/** How far in from the bank the current lets anything go, metres. */
const WADE = 4;
/** How far out the stream still runs, metres from the middle of the road. Past this it is open sea, and only the cliff is in the way. */
const MOUTH = 92;
/** How far past a river the land goes on before the map ends. */
const COVE = 190;
/** How deep into a river this is, metres from its nearer bank. 0 on dry ground and out at sea. `out` is measured from the middle of the road. */
export const inRiver = (z: number, out: number): number => (out > MOUTH ? 0 : Math.max(0, ...RIVERS.map((r) => RIVER_HALF - Math.abs(z - r.z))));
/** Where the current stops you, on the bank you came from. The map itself ends past the cliff. */
export const holdAtRiver = (z: number, out: number, was: number): number => {
  for (const r of RIVERS) {
    const side = Math.sign(was - r.z) || r.toward;
    if (out <= MOUTH && (z - r.z) * side < RIVER_HALF - WADE) return r.z + side * (RIVER_HALF - WADE);
  }
  return Math.min(RIVERS[0].z + COVE, Math.max(RIVERS[1].z - COVE, z));
};
/** Rock for the water to fall from: one face up on the hill, one pushed out past the sea cliff. On the straight plan, like the headlands. */
export const fallRocks = (edge: number) =>
  RIVERS.flatMap(({ z }) => [
    { x: -edge - 43, y: 40, z, reach: 21, wide: 40 },
    { x: edge + 8, y: -0.5, z, reach: 15, wide: 36 },
  ]);

/** The cliff on the far bank of each river. It runs from the hill out past the surf into water too deep to ride, so the only way round is to swim. */
export const farCliffs = () =>
  RIVERS.flatMap(({ z, toward }) =>
    [
      { x: 18, y: 50, reach: 54, wide: 46 },
      { x: 66, y: 41, reach: 36, wide: 34 },
      { x: 104, y: 27, reach: 36, wide: 30 },
      { x: 134, y: 9, reach: 20, wide: 19 },
    ].map((c) => ({ ...c, z: z - toward * (RIVER_HALF + 4 + c.wide * 1.16) })),
  );

/** Water down the hill in a high fall, over what is left of the road, off the cliff in another and across the sand, like McWay Falls in Big Sur. */
export function createRivers(T: Three, root: THREE.Object3D, o: {
  small: boolean; edge: number; beachAt: number; sea: number; rock: THREE.Material; rand: () => number;
  own: <X extends { dispose(): void }>(x: X) => X;
  paint(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.Texture;
  planAt(x: number, z: number): number;
}) {
  const { rand, own, planAt } = o;
  const solids: Obstacle[] = [];
  /* White threads over blue-green, drawn so the edges meet. */
  const flow = o.paint(256, 256, (g) => {
    g.fillStyle = "#9fc4c6";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 260; i++) {
      const [x, y, len] = [rand() * 256, rand() * 256, 20 + rand() * 90];
      g.strokeStyle = i % 3 ? `rgba(255,255,255,${0.2 + rand() * 0.55})` : `rgba(58,112,120,${0.15 + rand() * 0.3})`;
      g.lineWidth = 1 + rand() * 4;
      for (const dx of [-256, 0, 256])
        for (const dy of [-256, 0]) {
          g.beginPath();
          g.moveTo(x + dx, y + dy);
          g.bezierCurveTo(x + dx + 7, y + dy + len * 0.3, x + dx - 7, y + dy + len * 0.7, x + dx + 2, y + dy + len);
          g.stroke();
        }
    }
  });
  flow.wrapS = flow.wrapT = T.RepeatWrapping;
  const clock = { value: 0 };
  const water = choppy(own(new T.MeshPhongMaterial({ map: flow, bumpMap: flow, bumpScale: 3, specular: 0x6f8f96, shininess: 60, vertexColors: true, side: T.DoubleSide })), clock, 3);
  const puff = o.paint(64, 64, (g) => {
    const s = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    s.addColorStop(0, "rgba(255,255,255,.5)");
    s.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = s;
    g.fillRect(0, 0, 64, 64);
  });
  const mistMat = own(new T.PointsMaterial({ map: puff, size: 11, transparent: true, opacity: 0.5, depthWrite: false, color: 0xeaf4f6 }));
  const rocks: THREE.Matrix4[] = [];
  const obj = new T.Object3D();
  const groups = RIVERS.map(({ z: middle }, n) => {
    const group = new T.Group();
    group.name = "river";
    root.add(group);
    /* How high the water stands, from the sea up to the spring: level across, and never uphill. */
    const [from, to, step] = [o.beachAt + 52, -o.edge - 104, 1];
    const line: { x: number; y: number }[] = [];
    let y = o.sea;
    for (let x = from; x >= to; x -= step) {
      let ground = -1e9;
      for (let d = -RIVER_HALF + 2; d <= RIVER_HALF - 2; d += 3) for (const back of [0, 1, 2.2]) ground = Math.max(ground, planAt(x - back, middle + d));
      y = Math.max(y, ground + 0.4);
      line.push({ x, y });
    }
    line.reverse();
    const across = 10;
    const [pos, uv, col, idx]: number[][] = [[], [], [], []];
    const c = new T.Color();
    let v = 0;
    line.forEach((p, i) => {
      const q = line[Math.max(0, i - 1)];
      const drop = q.y - p.y;
      v += Math.hypot(step, drop) / 13;
      const near = Math.max(0, ...[-3, -2, -1, 0, 1].map((k) => (line[i + k] && line[i + k - 1] ? line[i + k - 1].y - line[i + k].y : 0)));
      const steep = Math.min(1, near / 1.6);
      /* It narrows where it pours over an edge and spreads out on the sand. */
      const wide = RIVER_HALF * (1 - 0.3 * steep + 0.25 * Math.min(1, Math.max(0, (p.x - o.beachAt) / 40)));
      for (let j = 0; j <= across; j++) {
        const u = (j / across) * 2 - 1;
        const edge = Math.abs(u) === 1;
        const z = middle + u * wide * (1 + 0.07 * Math.sin(p.x * 0.5 + n) + 0.05 * Math.sin(p.x * 1.3 + u));
        const top = p.y + (edge ? -0.5 : 0.14 * Math.sin(p.x * 0.9 + u * 5) + steep * 0.5 * Math.sin(u * 9 + n));
        pos.push(p.x + bend(z) + steep * 0.4 * Math.sin(u * 13), lifted(top, z), z);
        uv.push((u * wide) / 9, v);
        c.setRGB(0.3, 0.62, 0.64).lerp(new T.Color(1.25, 1.3, 1.3), Math.min(1, steep + 0.18 + (edge ? 0.4 : 0)));
        col.push(c.r, c.g, c.b);
        if (i && j) {
          const a = i * (across + 1) + j;
          idx.push(a - 1, a, a - across - 2, a, a - across - 1, a - across - 2);
        }
      }
    });
    const geo = own(new T.BufferGeometry());
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const sheet = new T.Mesh(geo, water);
    sheet.userData.noShade = true;
    group.add(sheet);
    /* Boulders along both banks, and a few standing in the stream. */
    const many = o.small ? 50 : 110;
    for (let i = 0; i < many; i++) {
      const x = from - 8 - rand() * (from - 8 - to);
      const mid = i % 7 === 0;
      const z = middle + (mid ? (rand() - 0.5) * 16 : (i % 2 ? 1 : -1) * (RIVER_HALF - 0.5 + rand() * 3.5));
      const r = 0.6 + rand() * 1.5 + (Math.abs(x) > o.edge + 6 ? rand() * 1.2 : 0);
      const at = planAt(x, z);
      if (Math.abs(planAt(x - 1.5, z) - planAt(x + 1.5, z)) > 5) continue;
      const g = lifted(at, z);
      obj.position.set(x + bend(z), g + r * 0.15, z);
      obj.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      obj.scale.set(r, r * 0.75, r * 1.15);
      obj.updateMatrix();
      rocks.push(obj.matrix.clone());
      if (x > -o.edge - 3) solids.push({ x: x + bend(z), z, r: r * 0.85, h: g + r * 0.8, kind: "prop", what: "rock" });
    }
    /* Spray hanging where each fall lands. */
    const spray: number[] = [];
    for (const foot of [-o.edge - 20, o.beachAt + 4])
      for (let i = 0; i < 26; i++) {
        const z = middle + (rand() - 0.5) * 30;
        spray.push(foot + (rand() - 0.3) * 9 + bend(z), lifted(planAt(foot, middle), z) + 1 + rand() ** 2 * 9, z);
      }
    const cloud = own(new T.BufferGeometry());
    cloud.setAttribute("position", new T.Float32BufferAttribute(spray, 3));
    const mist = new T.Points(cloud, mistMat);
    group.add(mist);
    return { group, mist };
  });
  const stones = own(new T.InstancedMesh(own(new T.DodecahedronGeometry(1, 0)), o.rock, rocks.length));
  rocks.forEach((m, i) => stones.setMatrixAt(i, m));
  stones.computeBoundingSphere();
  root.add(stones);
  return {
    solids,
    step(z: number, now: number) {
      clock.value = now;
      /* The picture is laid from the spring to the sea, so it has to slide back along itself to run down. */
      flow.offset.y = 1 - ((now * 0.62) % 1);
      groups.forEach(({ group, mist }, i) => {
        group.visible = Math.abs(z - RIVERS[i].z) < 1500;
        mist.position.y = Math.sin(now * 0.7 + i) * 0.5;
        mist.position.x = Math.sin(now * 0.43 + i) * 0.7;
      });
    },
    setNight: (on: boolean) => void (mistMat.opacity = on ? 0.12 : 0.5),
    /** How loud the falls are here, 0 to 1. */
    roar: (z: number) => Math.max(...RIVERS.map((r) => Math.max(0, 1 - Math.abs(z - r.z) / 190) ** 2)),
  };
}
