import type { TimeOfDay } from "../../config/rooms";
import { lowSun } from "../sunlight";
import { createRanges } from "../ranges";
import { DIRT } from "./layout";
import type * as THREE from "three";
import { further, isLow } from "../detail";
import { landscape, solid, type LandLook } from "../terrain";
import { bush, createTreeKit, evenLight, type TreeKind } from "../trees";
import type { Track } from "./track";

type Three = typeof import("three");

function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** The drawing tools both race tracks share: materials, ribbons along the lap, gates, trees and sky. */
export function createTrackKit(T: Three, scene: THREE.Scene, track: Track, accent: number) {
  const { LAP, HALF_WIDTH: H, GATES, BOUNDS, pointAt, heightOn } = track;
  const INNER = { x: (BOUNDS.minX + BOUNDS.maxX) / 2, z: (BOUNDS.minZ + BOUNDS.maxZ) / 2 };
  const root = new T.Group();
  scene.add(root);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => {
    owned.push(o);
    return o;
  };
  const rand = rng(4711);
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) =>
    own(new T.MeshLambertMaterial({ color, ...extra }));

  /** Real ground: a painted tile with drifts, bare patches and lumps laid over it by noise. */
  const land = (p: THREE.MeshStandardMaterialParameters, look: LandLook) => own(landscape(T, solid(T, !isLow(), p), look));
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat = false) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(canvas));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    if (repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  /** A strip that follows the lap from s0 to s1 across the given offsets. */
  const strip = (stations: number[], offsets: number[], lift: number, scale: number, shade?: (s: number, d: number) => number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    stations.forEach((s, i) => {
      for (const d of offsets) {
        const p = pointAt(s, d);
        pos.push(p.x, heightOn(((s % LAP) + LAP) % LAP, d) + lift, p.z);
        uv.push(d / scale, s / scale);
        const c = shade ? shade(s, d) : 1;
        col.push(c, c, c);
      }
      if (!i) return;
      const n = offsets.length;
      for (let k = 0; k < n - 1; k++) {
        const a = (i - 1) * n + k;
        const b = i * n + k;
        idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    });
    const geo = own(new T.BufferGeometry());
    geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    geo.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return geo;
  };
  const m4 = new T.Matrix4();
  const q4 = new T.Quaternion();
  const e4 = new T.Euler();
  const one = new T.Vector3(1, 1, 1);
  const v4 = new T.Vector3();
  const tint = new T.Color();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[], colors?: number[]) => {
    if (!list.length) return null;
    const mesh = own(new T.InstancedMesh(geo, mat, list.length));
    list.forEach((m, i) => {
      mesh.setMatrixAt(i, m);
      if (colors) mesh.setColorAt(i, tint.setHex(colors[i % colors.length]));
    });
    root.add(mesh);
    return mesh;
  };
  const place = (x: number, y: number, z: number, yaw = 0, scale = 1, pitch = 0, roll = 0) =>
    m4.compose(v4.set(x, y, z), q4.setFromEuler(e4.set(pitch, yaw, roll, "YXZ")), one.clone().multiplyScalar(scale)).clone();

  const metal = lambert(0x2c323b);
  /** An arch at every timing gate. The next one to take is green. */
  const buildGates = () => {
    const nextMat = own(new T.MeshBasicMaterial({ color: 0x46e08a }));
    const waitMat = own(new T.MeshBasicMaterial({ color: accent }));
    const doneMat = own(new T.MeshBasicMaterial({ color: 0x4b5563 }));
    const post = own(new T.CylinderGeometry(0.09, 0.11, 4.2, 10));
    const beam = own(new T.BoxGeometry(2 * H + 2.6, 0.34, 0.2));
    const tubes = GATES.map((s) => {
      const p = pointAt(s);
      const g = new T.Group();
      g.position.set(p.x, 0, p.z);
      g.rotation.y = -p.yaw;
      for (const x of [-H - 1.2, H + 1.2]) {
        const leg = new T.Mesh(post, metal);
        leg.position.set(x, 2.1, 0);
        g.add(leg);
      }
      const bar = new T.Mesh(beam, waitMat);
      bar.position.y = 4.2;
      g.add(bar);
      root.add(g);
      return bar;
    });
    return (index: number) =>
      tubes.forEach((bar, i) => {
        bar.material = i === index ? nextMat : i < index ? doneMat : waitMat;
      });
  };

  /** Trees planted inside the fence, so the bike can hit them. */
  const planted: { x: number; z: number }[] = [];
  /** A wood round the track, thinner with distance. `inside` says where trees may stand within the fence, `open` where brush may. */
  const plantTrees = (count: number, small: number, tall: number, inside?: (x: number, z: number) => boolean, open?: (x: number, z: number) => boolean) => {
    const trees = own(createTreeKit(T));
    const kinds: TreeKind[] = ["oak", "fir", "pine", "liveoak", "redwood", "elm", "fir", "madrone", "poplar", "cypress"];
    /* The big ones are drawn full size already. */
    const cut: Partial<Record<TreeKind, number>> = { fir: 0.86, redwood: 0.82, poplar: 0.85 };
    const byKind = new Map<TreeKind, THREE.Matrix4[]>();
    const farther = new Map<TreeKind, THREE.Matrix4[]>();
    const plant = (kind: TreeKind, x: number, z: number, size: number, to = byKind) => {
      const list = to.get(kind) ?? [];
      list.push(place(x, -0.05, z, rand() * 6.28, size * (cut[kind] ?? 1)));
      to.set(kind, list);
    };
    const total = isLow() ? count * 0.55 : count;
    const hw = (BOUNDS.maxX - BOUNDS.minX) / 2 + 6;
    const hd = (BOUNDS.maxZ - BOUNDS.minZ) / 2 + 6;
    for (let i = 0; i < total; i++) {
      const a = (i / total) * Math.PI * 2;
      const deep = rand();
      const k = (1.03 + deep * 0.5) / Math.max(Math.abs(Math.cos(a)) / hw, Math.abs(Math.sin(a)) / hd);
      /* Taller toward the back, so the wood rises behind itself. */
      plant(kinds[Math.floor(rand() * kinds.length)], INNER.x + Math.cos(a) * k, INNER.z + Math.sin(a) * k, small + (tall - small) * (deep * 0.7 + rand() * 0.3), deep > (isLow() ? 0.2 : 0.4) ? farther : byKind);
    }
    if (inside)
      for (let i = 0; i < total * 0.5; i++) {
        const [x, z] = [BOUNDS.minX + 4 + rand() * (BOUNDS.maxX - BOUNDS.minX - 8), BOUNDS.minZ + 4 + rand() * (BOUNDS.maxZ - BOUNDS.minZ - 8)];
        if (!inside(x, z) || planted.some((o) => Math.hypot(o.x - x, o.z - z) < 4)) continue;
        planted.push({ x, z });
        plant(kinds[Math.floor(rand() * kinds.length)], x, z, small + rand() * 0.6);
      }
    for (const [kind, list] of byKind) {
      scatter(trees.parts[kind].bark, trees.bark, list);
      scatter(trees.parts[kind].leaves, trees.leaves, list, [0xffffff, 0xe6f0d0, 0xf6e6b8, 0xd2e4c4]);
    }
    /* No one gets near the back of the wood, so pictures of the same trees stand there. */
    const back = trees.pictures(Object.fromEntries([...farther.keys()].map((k) => [k, { bark: trees.parts[k].bark, leaves: [trees.parts[k].leaves] }])) as Record<TreeKind, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry[] }>);
    for (const [kind, list] of farther) scatter(back.cards[kind], back.mat, list, [0xffffff, 0xe6f0d0, 0xf6e6b8, 0xd2e4c4]);
    /* Brush in clumps: under the trees outside, and wherever `inside` leaves room. */
    const clumps = Array.from({ length: isLow() ? 60 : 170 }, () => {
      const a = rand() * Math.PI * 2;
      const k = (1.02 + rand() * 0.34) / Math.max(Math.abs(Math.cos(a)) / hw, Math.abs(Math.sin(a)) / hd);
      return { x: INNER.x + Math.cos(a) * k, z: INNER.z + Math.sin(a) * k, r: 2 + rand() * 7 };
    });
    for (let i = 0; open && i < (isLow() ? 40 : 130); i++) clumps.push({ x: BOUNDS.minX + rand() * (BOUNDS.maxX - BOUNDS.minX), z: BOUNDS.minZ + rand() * (BOUNDS.maxZ - BOUNDS.minZ), r: 1 + rand() * 5 });
    [0, 1].forEach((n) => {
      const list: THREE.Matrix4[] = [];
      clumps.forEach((c, i) => {
        if (i % 2 !== n) return;
        for (let j = 0; j < 9; j++) {
          const [x, z] = [c.x + (rand() - 0.5) * c.r * 2, c.z + (rand() - 0.5) * c.r * 2];
          const within = x > BOUNDS.minX && x < BOUNDS.maxX && z > BOUNDS.minZ && z < BOUNDS.maxZ;
          if (within && !open?.(x, z)) continue;
          list.push(place(x, -0.12, z, rand() * 6.28, (within ? 0.6 : 0.9) + rand() * (within ? 1.1 : 1.7)));
        }
      });
      scatter(own(bush(T, 5 + n * 9, 15, n ? 1 : 0)), trees.leaves, list, n ? [0xc9d3b4, 0xf2e39a, 0xb7c4a0] : [0xe9f2c8, 0xcfe0a8, 0xf6ecb2]);
    });
  };
  /** Tufts of grass wherever `free` says there is nothing else. */
  const plantGrass = (count: number, free: (x: number, z: number) => boolean) => {
    const tuftTex = paint(128, 128, (g) => {
      for (let i = 0; i < 46; i++) {
        const x = 24 + rand() * 80;
        g.strokeStyle = `hsl(${78 + rand() * 22} 38% ${24 + rand() * 22}%)`;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x, 128);
        g.quadraticCurveTo(x, 80, x + (rand() - 0.5) * 60, 24 + rand() * 60);
        g.stroke();
      }
    });
    const blade = own(new T.PlaneGeometry(0.7, 0.45));
    blade.translate(0, 0.2, 0);
    const n = blade.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
    const list: THREE.Matrix4[] = [];
    for (let i = 0; i < (isLow() ? count * 0.4 : count); i++) {
      const x = BOUNDS.minX + rand() * (BOUNDS.maxX - BOUNDS.minX);
      const z = BOUNDS.minZ + rand() * (BOUNDS.maxZ - BOUNDS.minZ);
      if (!free(x, z)) continue;
      list.push(place(x, 0, z, rand() * 3.14, 0.7 + rand() * 0.8));
    }
    scatter(blade, evenLight(lambert(0xffffff, { map: tuftTex, alphaTest: 0.4, side: T.DoubleSide })), list);
  }

  const skyGeo = own(new T.SphereGeometry(600, 24, 12));
  const skyMat = own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false }));
  const sky = new T.Mesh(skyGeo, skyMat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  const ranges = createRanges(T, root, { map: track === DIRT ? "course" : "circuit", small: isLow(), tall: 260, mist: 0.92 });
  ranges.root.position.set(INNER.x, 0, INNER.z);
  const paintSky = (low: number, high: number) => {
    const p = skyGeo.attributes.position;
    const a = new T.Color(low);
    const b = new T.Color(high);
    const c = new T.Color();
    const out = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      c.copy(a).lerp(b, Math.pow(Math.min(1, Math.max(0, p.getY(i) / 600)), 0.6));
      out.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new T.BufferAttribute(out, 3));
  };
  /** Paints the sky and fog for the hour, and says how bright the floodlights should be. */
  const setSky = (time: TimeOfDay, rain = false): number => {
    const day = time !== "night";
    if (lowSun(time)) {
      const dawn = time === "sunrise";
      const [low, high] = [new T.Color(dawn ? 0xe5c6b3 : 0xb4829d), new T.Color(dawn ? 0x8195b5 : 0x3e313f).lerp(new T.Color(0x5a4a86), dawn ? 0 : 0.6)];
      if (rain) (low.lerp(new T.Color(0xa3acb3), 0.35), high.lerp(new T.Color(0x5b6671), 0.35));
      ranges.set(time, rain, low.getHex());
      paintSky(low.getHex(), high.getHex());
      scene.fog = new T.Fog(low.getHex(), dawn ? 45 : 90, (rain ? Math.min(460, dawn ? 350 : 550) : dawn ? 350 : 550) * further());
      /* The floodlights are coming on as the sun goes down. */
      return dawn ? 0 : 0.35;
    }
    const grey = day && rain;
    ranges.set(time, rain, grey ? 0xa3acb3 : day ? 0xcfdfe9 : 0x1a2436);
    paintSky(grey ? 0xa3acb3 : day ? 0xdce9f2 : 0x1a2436, grey ? 0x5b6671 : day ? 0x3f7fc0 : 0x05080f);
    scene.fog = new T.Fog(grey ? 0x98a2aa : day ? 0xcfdfe9 : 0x121a28, day ? 120 : 70, (day ? (rain ? 460 : 680) : 300) * further());
    return day ? 0 : 1.05;
  };

  return {
    root, rand, own, lambert, land, paint, strip, scatter, place, metal, buildGates, plantTrees, plantGrass, planted, setSky, INNER,
    /** Nothing here moves once it is built. */
    settle() {
      root.updateMatrixWorld(true);
      root.traverse((o) => {
        o.matrixAutoUpdate = false;
      });
    },
    /** The lap as the minimap draws it. */
    roads: () =>
      Array.from({ length: Math.ceil(LAP / 5) }, (_, i) => {
        const [a, b] = [pointAt(i * 5), pointAt(Math.min(LAP, (i + 1) * 5))];
        return { x1: a.x, z1: a.z, x2: b.x, z2: b.z };
      }),
    dispose() {
      scene.remove(root);
      ranges.dispose();
      for (const o of owned) o.dispose();
    },
  };
}
