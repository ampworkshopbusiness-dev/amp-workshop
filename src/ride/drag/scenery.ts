import type * as THREE from "three";
import type { Obstacle } from "../city/layout";
import { SUN_NIGHT } from "../sunlight";
import { cliffHeight, cliffTrail, landHeight } from "./land";
import { HALF_WIDTH, SAND, STRIP_LENGTH, bend, lifted, rise } from "./layout";
import { SEA_ROCK } from "./rockFoam";

type Three = typeof import("three");
const E = HALF_WIDTH + SAND;

/** What makes the coast road worth looking at: wildflowers, cabins, a lighthouse, boats, and a moon over the water. */
export function createScenery(
  T: Three,
  root: THREE.Object3D,
  o: {
    small: boolean;
    rand: () => number;
    along: () => number;
    dropTo: number;
    /** Trees to plant on the lighthouse islands. */
    kit?: { parts: Record<string, { bark: THREE.BufferGeometry; leaves: THREE.BufferGeometry }>; bark: THREE.Material; leaves: THREE.Material };
  },
) {
  const { rand, along } = o;
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const obj = new T.Object3D();
  /* Moored boats and the lighthouse islands: solid at sea level. */
  const solids: Obstacle[] = [];
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, place: (i: number) => void, tint?: (i: number) => THREE.Color, to: THREE.Object3D = root) => {
    const m = own(new T.InstancedMesh(own(geo), own(mat), n));
    for (let i = 0; i < n; i++) {
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
      place(i);
      /* Made for a straight, level road: moved onto the real one. */
      if (to === root) {
        obj.position.x += bend(obj.position.z);
        obj.position.y = lifted(obj.position.y, obj.position.z);
      }
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      if (tint) m.setColorAt(i, tint(i));
    }
    m.frustumCulled = false;
    m.userData.noShade = true;
    to.add(m);
    return m;
  };

  /* Poppies and lupine in drifts beside the road. */
  const petal = new T.CircleGeometry(0.16, 5).rotateX(-1.1);
  const flowers = [0xff9a1f, 0xffb52e, 0x8f6bff, 0xb48cff, 0xffe27a].map((c) => new T.Color(c));
  const drift = Array.from({ length: o.small ? 60 : 150 }, () => ({ x: -E - 1.6 - rand() * 9, z: along(), c: Math.floor(rand() * 2) * 2 }));
  scatter(petal, new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, emissive: 0x1a1410 }), drift.length * 26, (i) => {
    const d = drift[i % drift.length];
    const [x, z] = [d.x + (rand() - 0.5) * 2.6, d.z + (rand() - 0.5) * 7];
    obj.position.set(x, landHeight(-E - x, z) + 0.2 + rand() * 0.3, z);
    obj.rotation.set(0, rand() * 6, 0);
    obj.scale.setScalar(0.7 + rand() * 0.8);
  }, (i) => flowers[(drift[i % drift.length].c + (i % 2) + (i % 11 === 0 ? 4 : 0)) % 5]);

  /* Pink and yellow ice plant in bloom along the ocean edge. */
  const blooms = [0xe85a9b, 0xf27db2, 0xf6d24a, 0xffffff].map((c) => new T.Color(c));
  const mats = Array.from({ length: o.small ? 90 : 240 }, () => ({ over: 1.4 + rand() * 6, z: along() }));
  scatter(new T.CircleGeometry(0.2, 6).rotateX(-1.2), new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, emissive: 0x1a1014 }), mats.length * 22, (i) => {
    const m = mats[i % mats.length];
    const [over, z] = [Math.max(0.9, m.over + (rand() - 0.5) * 2.4), m.z + (rand() - 0.5) * 6];
    obj.position.set(E + over, cliffHeight(over, z) + 0.12 + rand() * 0.16, z);
    obj.rotation.set(0, rand() * 6, 0);
    /* No ice plant on the dirt trail down to the beach. */
    obj.scale.setScalar(cliffTrail(over, z).w > 0.12 ? 0.0001 : 0.7 + rand() * 0.7);
  }, (i) => blooms[((i % mats.length) % 3) + (i % 13 === 0 ? 1 : 0)]);

  /* Gulls riding the air above the cliff, circling slowly and keeping up with the bike. */
  const wing = new T.BufferGeometry();
  wing.setAttribute("position", new T.Float32BufferAttribute([0, 0, -0.22, 0, 0, 0.2, 0.85, 0.16, 0.02, 0.85, 0.16, 0.02, 0, 0, 0.2, 1.5, 0.04, 0.22, 0, 0, -0.22, -0.85, 0.16, 0.02, 0, 0, 0.2, -0.85, 0.16, 0.02, -1.5, 0.04, 0.22, 0, 0, 0.2, -0.09, 0, 0, 0, 0.02, -0.5, 0.09, 0, 0, -0.09, 0, 0, 0.09, 0, 0, 0, 0, 0.55], 3));
  wing.computeVertexNormals();
  const GULLS = o.small ? 6 : 12;
  const gulls = scatter(wing, new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, emissive: 0x55595c }), GULLS, () => {});

  /* A cabin on the hill now and then, lights on after dark. */
  const cabins = Array.from({ length: 9 }, (_, i) => ({ x: -E - 34 - rand() * 26, z: -160 - i * (STRIP_LENGTH / 9) - rand() * 120, w: 7 + rand() * 7, turn: 1.57 + (rand() - 0.5) * 0.5 }));
  const wall = new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const seat = (c: (typeof cabins)[number]) => (obj.position.set(c.x, landHeight(-c.x - E, c.z) - 0.6, c.z), obj.rotation.set(0, c.turn, 0));
  scatter(wall, new T.MeshLambertMaterial({ color: 0xffffff }), cabins.length, (i) => (seat(cabins[i]), obj.scale.set(cabins[i].w, 4.2, 7)), (i) => new T.Color([0xb9a58c, 0x7d6a58, 0xd9d2c4, 0x5e6e74][i % 4]));
  const roof = new T.ConeGeometry(0.78, 1, 4, 1).rotateY(Math.PI / 4).translate(0, 0.5, 0);
  scatter(roof, new T.MeshLambertMaterial({ color: 0x3d3a3c, flatShading: true }), cabins.length, (i) => (seat(cabins[i]), (obj.position.y += 4.1), obj.scale.set(cabins[i].w, 2.6, 8)));
  const paneMat = own(new T.MeshBasicMaterial({ color: 0xffcf7a }));
  scatter(new T.BoxGeometry(1, 1, 1), paneMat, cabins.length * 3, (i) => {
    const c = cabins[Math.floor(i / 3)];
    seat(c);
    /* The side that looks out to sea. */
    const side = (i % 3) - 1;
    obj.position.x += Math.sin(c.turn) * 3.55 + Math.cos(c.turn) * side * c.w * 0.3;
    obj.position.z += Math.cos(c.turn) * 3.55 - Math.sin(c.turn) * side * c.w * 0.3;
    obj.position.y += 2.4;
    obj.scale.set(c.w * 0.2, 1.5, 0.12);
  });

  /* Two tall lighthouses on rocks, over two miles apart, their lamps going round. */
  const white = own(new T.MeshLambertMaterial({ color: 0xf3f1ea }));
  const red = own(new T.MeshLambertMaterial({ color: 0xc2342a }));
  const lampMat = own(new T.MeshBasicMaterial({ color: 0xfff2c4 }));
  const beamMat = own(new T.MeshBasicMaterial({ color: 0xfff0c0, transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, vertexColors: true, fog: false }));
  const beamGeo = own(new T.BufferGeometry());
  beamGeo.setAttribute("position", new T.Float32BufferAttribute([0, 0, 0, 170, 9, 12, 170, -9, 12, 0, 0, 0, 170, 9, -12, 170, -9, -12, 0, 0, 0, 170, 9, 12, 170, 9, -12], 3));
  beamGeo.setAttribute("color", new T.Float32BufferAttribute([1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0], 3));
  const parts = [
    { g: own(new T.CylinderGeometry(1.7, 2.7, 20, 18).translate(0, 10, 0)), m: white },
    { g: own(new T.CylinderGeometry(2.17, 2.34, 3.6, 18).translate(0, 9, 0)), m: red },
    { g: own(new T.CylinderGeometry(2.6, 2.6, 0.5, 18).translate(0, 20.2, 0)), m: red },
    { g: own(new T.CylinderGeometry(1.15, 1.15, 2.2, 12).translate(0, 21.5, 0)), m: lampMat },
    { g: own(new T.ConeGeometry(1.7, 1.7, 14).translate(0, 23.4, 0)), m: red },
    { g: own(new T.BoxGeometry(9, 4, 6).translate(6, 2, 2)), m: white },
    { g: own(new T.ConeGeometry(6.2, 2.4, 4).rotateY(Math.PI / 4).translate(6, 5.2, 2)), m: red },
  ];
  const rockGeo = own(new T.CylinderGeometry(15, 24, 22, 11, 3));
  {
    const p = rockGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.12 * Math.sin(a * 3) + 0.08 * Math.sin(a * 5 + p.getY(i));
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    rockGeo.computeVertexNormals();
  }
  const rockMat = own(new T.MeshLambertMaterial({ color: 0x7b6a58, flatShading: true }));
  /* Greenery for the island tops: a grassy crown, tufts of grass, low shrubs and small flowers. */
  const grassMat = own(new T.MeshLambertMaterial({ vertexColors: true }));
  const capGeo = own((() => {
    const SEG = 28;
    const pos: number[] = [0, 0, 0];
    const col: number[] = [0.48, 0.6, 0.3];
    const idx: number[] = [];
    const greens = [new T.Color(0x5f7f3d), new T.Color(0x76944c), new T.Color(0x8c9c58)];
    const tc = new T.Color();
    for (let ring = 1; ring <= 2; ring++)
      for (let s = 0; s < SEG; s++) {
        const a = (s / SEG) * Math.PI * 2;
        const k = 1 + 0.12 * Math.sin(a * 3) + 0.08 * Math.sin(a * 5 + 11);
        const rad = (ring === 1 ? 0.55 : 0.985) * 14.8 * k;
        pos.push(Math.cos(a) * rad, 0, Math.sin(a) * rad);
        tc.copy(greens[0]).lerp(greens[2], 0.3 + 0.5 * Math.sin(a * 4 + ring));
        col.push(tc.r, tc.g, tc.b);
      }
    for (let s = 0; s < SEG; s++) {
      const a = 1 + s;
      const b = 1 + ((s + 1) % SEG);
      idx.push(0, b, a, a, b, a + SEG, b, b + SEG, a + SEG);
    }
    const g2 = new T.BufferGeometry();
    g2.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g2.setAttribute("color", new T.Float32BufferAttribute(col, 3));
    g2.setIndex(idx);
    g2.computeVertexNormals();
    return g2;
  })());
  const tuftGeo = own((() => {
    const pos: number[] = [];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * 6.283;
      const [cx, cz] = [Math.cos(a) * 0.13, Math.sin(a) * 0.13];
      const [px, pz] = [-Math.sin(a) * 0.07, Math.cos(a) * 0.07];
      pos.push(cx - px, 0, cz - pz, cx + px, 0, cz + pz, cx * 2.1 + Math.cos(a) * 0.1, 0.34 + (i % 3) * 0.11, cz * 2.1 + Math.sin(a) * 0.1);
    }
    const g2 = new T.BufferGeometry();
    g2.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
    g2.computeVertexNormals();
    return g2;
  })());
  const tuftMat = own(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide }));
  const bushGeo = own(new T.IcosahedronGeometry(0.75, 1).scale(1, 0.72, 1));
  const bushMat = own(new T.MeshLambertMaterial({ color: 0xffffff, flatShading: true }));
  const petalGeo = own(new T.CircleGeometry(0.16, 5).rotateX(-1.1));
  const petalMat = own(new T.MeshLambertMaterial({ color: 0xffffff, side: T.DoubleSide, emissive: 0x1a1410 }));
  const grassTints = [0xb5a55c, 0x8f9650, 0xc9b56a, 0x74833f].map((c) => new T.Color(c));
  const bushTints = [0x45592f, 0x5f7335, 0x6d7a3f, 0x3c4f2b, 0x7a8446].map((c) => new T.Color(c));
  const lights: THREE.Mesh[] = [];
  for (const z of [-480, -4200]) {
    const g = new T.Group();
    const rock = new T.Mesh(rockGeo, rockMat);
    rock.name = SEA_ROCK;
    rock.scale.y = 0.5;
    g.add(rock);
    for (const { g: geo, m } of parts) {
      const mesh = new T.Mesh(geo, m);
      mesh.position.y = 5.5;
      g.add(mesh);
    }
    /* ---- a green top on the island: grass over the rock, then tufts, flowers, shrubs and trees.
       Coordinates below are in the lighthouse group's own scale (1 unit = 3.4 m), the top at y 5.5. */
    const cap = new T.Mesh(capGeo, grassMat);
    cap.position.y = 5.535;
    cap.userData.noShade = true;
    g.add(cap);
    const topR = (a: number) => 14.6 * (1 + 0.12 * Math.sin(a * 3) + 0.08 * Math.sin(a * 5 + 11));
    /* Clear of the lighthouse tower and the keeper's house. */
    const free = (x: number, z: number) => Math.hypot(x, z) > 3.4 && Math.hypot(x - 5.6, z - 1.6) > 7.4;
    const spot = (near: number, far: number) => {
      for (let t = 0; t < 14; t++) {
        const a = rand() * 6.283;
        const r = (near + Math.sqrt(rand()) * (far - near)) * topR(a);
        const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
        if (free(x, z)) return { x, z };
      }
      return { x: -9, z: 6 };
    };
    scatter(tuftGeo, tuftMat, o.small ? 80 : 150, () => {
      const p = spot(0.12, 0.97);
      obj.position.set(p.x, 5.535, p.z);
      obj.rotation.set(0, rand() * 6.283, 0);
      obj.scale.setScalar(0.7 + rand() * 0.8);
    }, (i) => grassTints[i % grassTints.length], g);
    scatter(bushGeo, bushMat, o.small ? 8 : 16, () => {
      const p = spot(0.2, 0.92);
      const k = 0.55 + rand() * 0.55;
      obj.position.set(p.x, 5.5, p.z);
      obj.rotation.set(0, rand() * 6.283, 0);
      obj.scale.set(k, k * (0.7 + rand() * 0.4), k);
    }, (i) => bushTints[i % bushTints.length], g);
    scatter(petalGeo, petalMat, o.small ? 20 : 42, () => {
      const p = spot(0.15, 0.92);
      obj.position.set(p.x, 5.57 + rand() * 0.08, p.z);
      obj.rotation.set(0, rand() * 6, 0);
      obj.scale.setScalar(0.8 + rand() * 0.9);
    }, (i) => flowers[i % flowers.length], g);
    if (o.kit) {
      const kinds = ["cypress", "liveoak", "fir", "madrone"];
      for (let i = 0, n = o.small ? 3 : 5; i < n; i++) {
        const part = o.kit.parts[kinds[i % kinds.length]];
        if (!part) continue;
        const p = spot(0.28, 0.72);
        const tg = new T.Group();
        tg.position.set(p.x, 5.5, p.z);
        tg.rotation.y = rand() * 6.283;
        /* The island group is scaled 3.4 times, so a tree of world scale 1 takes a local scale of 1/3.4. */
        tg.scale.setScalar((0.8 + rand() * 0.35) / 3.4);
        tg.add(new T.Mesh(part.bark, o.kit.bark));
        tg.add(new T.Mesh(part.leaves, o.kit.leaves));
        g.add(tg);
      }
    }
    const beam = new T.Mesh(beamGeo, beamMat);
    beam.position.y = 26.9;
    beam.frustumCulled = false;
    g.add(beam);
    lights.push(beam);
    g.scale.setScalar(3.4);
    g.position.set(E + 165 + bend(z), o.dropTo + 5, z);
    root.add(g);
    /* The rock is about 72 m across at the waterline. */
    solids.push({ x: E + 165 + bend(z), z, r: 72, h: o.dropTo + 24, kind: "prop", what: "island" });
  }

  /* Boats out past the surf. */
  const hull = new T.CylinderGeometry(1.5, 0.7, 1.4, 8).scale(1, 1, 3.4);
  const boats = Array.from({ length: 22 }, () => ({ x: E + 210 + rand() * 900, z: along(), turn: rand() * 6, k: 0.9 + rand() * 0.8 }));
  const moor = (i: number) => (obj.position.set(boats[i].x, o.dropTo - 2.5, boats[i].z), obj.rotation.set(0, boats[i].turn, 0), obj.scale.setScalar(boats[i].k));
  scatter(hull, new T.MeshLambertMaterial({ color: 0xe9eef2 }), boats.length, moor);
  const sail = new T.BufferGeometry();
  sail.setAttribute("position", new T.Float32BufferAttribute([0, 1, 0.4, 0, 1, -4, 0, 11, 0.2, 0, 1, 0.8, 0, 1, 4.2, 0, 9, 0.6], 3));
  sail.computeVertexNormals();
  scatter(sail, new T.MeshBasicMaterial({ color: 0xffffff, side: T.DoubleSide }), boats.length, moor, (i) => new T.Color([0xf6f3ea, 0xe2574c, 0x5fd4ff][i % 3]).multiplyScalar(0.8));
  const boatLamp = own(new T.MeshBasicMaterial({ color: 0xffdf9e }));
  const masts = scatter(new T.SphereGeometry(0.4, 6, 4).translate(0, 11.4, 0), boatLamp, boats.length, moor);
  /* Three circles along each hull make every moored boat solid. */
  for (const b of boats) {
    const dx = Math.sin(b.turn);
    const dz = Math.cos(b.turn);
    for (const f of [-3.1, 0, 3.1])
      solids.push({ x: b.x + bend(b.z) + dx * f * b.k, z: b.z + dz * f * b.k, r: 1.9 * b.k, h: o.dropTo - 2.5 + 0.7 * b.k, kind: "prop", what: "boat" });
  }

  /* ---- big ships far out on the water: container ships, tankers and a ferry, crossing slowly past the coast */
  const SEA_Y = o.dropTo - 3.05;
  const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const c2 = cv.getContext("2d");
    if (c2) draw(c2);
    const tx = own(new T.CanvasTexture(cv));
    tx.colorSpace = T.SRGBColorSpace;
    return tx;
  };
  /* Rows of lit cabin windows and coloured shipping containers. */
  const winTex = canvasTex(128, 32, (c2) => {
    c2.fillStyle = "#26323c";
    c2.fillRect(0, 0, 128, 32);
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 16; i++) {
        c2.fillStyle = (i + j * 3) % 6 === 0 ? "#2b3742" : (i + j) % 2 ? "#ffe1a0" : "#ffd180";
        c2.fillRect(4 + i * 8, 5 + j * 14, 5, 7);
      }
  });
  const contTex = canvasTex(128, 64, (c2) => {
    const cols = ["#b3452f", "#2c5d8a", "#d08a2f", "#6b7c4a", "#8d8f94", "#9c3b55", "#c9b04b"];
    c2.fillStyle = "#3e4850";
    c2.fillRect(0, 0, 128, 64);
    for (let x = 0; x < 16; x++)
      for (let y = 0; y < 4; y++) {
        c2.fillStyle = cols[Math.floor(rand() * cols.length)];
        c2.fillRect(x * 8 + 1, y * 16 + 1, 6, 14);
        c2.fillStyle = "rgba(0,0,0,.22)";
        c2.fillRect(x * 8 + 1, y * 16 + 12, 6, 3);
      }
  });
  const wakeTex = canvasTex(64, 128, (c2) => {
    const gr = c2.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, "rgba(255,255,255,.85)");
    gr.addColorStop(0.25, "rgba(235,246,252,.5)");
    gr.addColorStop(1, "rgba(235,246,252,0)");
    c2.fillStyle = gr;
    c2.beginPath();
    c2.moveTo(26, 0);
    c2.lineTo(38, 0);
    c2.lineTo(62, 128);
    c2.lineTo(2, 128);
    c2.closePath();
    c2.fill();
  });
  const sBox = own(new T.BoxGeometry(1, 1, 1));
  const sCyl = own(new T.CylinderGeometry(1, 1, 1, 8));
  const sBow = own(new T.ConeGeometry(0.5, 1, 4).rotateY(Math.PI / 4).rotateX(-Math.PI / 2));
  const sDot = own(new T.SphereGeometry(1, 6, 4));
  const sHull = own(new T.MeshLambertMaterial({ color: 0x39414b }));
  const sRed = own(new T.MeshLambertMaterial({ color: 0x7c3a2d }));
  const sWhite = own(new T.MeshLambertMaterial({ color: 0xe6eaee }));
  const sDeck = own(new T.MeshLambertMaterial({ color: 0x9a8a72 }));
  const sBlue = own(new T.MeshLambertMaterial({ color: 0x2c4d6e }));
  const sFunnel = own(new T.MeshLambertMaterial({ color: 0xb33a30 }));
  const sCont = own(new T.MeshLambertMaterial({ map: contTex }));
  const sWin = own(new T.MeshBasicMaterial({ map: winTex, color: 0x6f8794 }));
  const sLamp = own(new T.MeshBasicMaterial({ color: 0x8b9aa4 }));
  const sWake = own(new T.MeshBasicMaterial({ map: wakeTex, transparent: true, opacity: 0.5, depthWrite: false, side: T.DoubleSide }));
  const sWakeGeo = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  const addPart = (g: THREE.Group, geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0) => {
    const m = new T.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.x = rx;
    m.userData.noShade = true;
    g.add(m);
    return m;
  };
  const makeShip = (kind: number) => {
    const g = new T.Group();
    let len = 110;
    let beam = 18;
    if (kind === 0) {
      /* Container ship: dark hull with a red boot top, stacked boxes, bridge and funnel aft. */
      len = 128;
      beam = 20;
      addPart(g, sBox, sHull, 0, 3.6, 0, beam, 9, len);
      addPart(g, sBox, sRed, 0, -1.6, 0, beam * 0.96, 2.6, len * 0.92);
      addPart(g, sBow, sHull, 0, 3.6, -len / 2 - 5, beam * 0.95, 9, 13);
      addPart(g, sBox, sCont, 0, 9.0, -12, beam * 0.88, 5.4, len * 0.62);
      addPart(g, sBox, sCont, 0, 13.4, -20, beam * 0.8, 4.2, len * 0.36);
      addPart(g, sBox, sWhite, 0, 13.6, 47, beam * 0.84, 11, 16);
      addPart(g, sBox, sWin, 0, 15.4, 38.7, beam * 0.82, 3.2, 0.7);
      addPart(g, sBox, sWhite, 0, 20.5, 44, beam * 0.55, 3, 8);
      addPart(g, sBox, sWin, 0, 20.5, 39.7, beam * 0.5, 2, 0.6);
      addPart(g, sBox, sFunnel, 0, 24, 50, 5, 6.5, 6);
      addPart(g, sCyl, sHull, 0, 29, 53, 0.4, 8, 0.4);
      addPart(g, sDot, sLamp, 0, 33.2, 53, 0.9, 0.9, 0.9);
    } else if (kind === 1) {
      /* Tanker: long dark hull, pipe run along the deck, house and funnel at the stern. */
      len = 138;
      beam = 19;
      addPart(g, sBox, sHull, 0, 3.2, 0, beam, 8, len);
      addPart(g, sBox, sRed, 0, -1.5, 0, beam * 0.96, 2.4, len * 0.92);
      addPart(g, sBow, sHull, 0, 3.2, -len / 2 - 5, beam * 0.95, 8, 13);
      addPart(g, sCyl, sDeck, 0, 8.0, -4, 0.7, len * 0.7, 0.7, Math.PI / 2);
      addPart(g, sBox, sDeck, 0, 7.5, -4, beam * 0.5, 0.6, len * 0.7);
      addPart(g, sBox, sWhite, 0, 12.5, 55, beam * 0.8, 11, 13);
      addPart(g, sBox, sWin, 0, 14, 48, beam * 0.78, 3.2, 0.7);
      addPart(g, sBox, sFunnel, 0, 20.5, 59, 4.6, 6, 5.5);
      addPart(g, sCyl, sHull, 0, 25, 62, 0.35, 8, 0.35);
      addPart(g, sDot, sLamp, 0, 29.2, 62, 0.9, 0.9, 0.9);
      /* Deck crane amidships. */
      addPart(g, sCyl, sWhite, 0, 11, 18, 1.4, 8, 1.4);
      addPart(g, sBox, sWhite, 0, 14.5, 12, 1.2, 1.2, 14);
    } else {
      /* Ferry: white hull, two decks of lit windows, red funnel. */
      len = 76;
      beam = 16;
      addPart(g, sBox, sWhite, 0, 2.8, 0, beam, 7, len);
      addPart(g, sBox, sBlue, 0, 6.6, 0, beam * 1.01, 1.2, len * 0.98);
      addPart(g, sBow, sWhite, 0, 2.8, -len / 2 - 4, beam * 0.95, 7, 10);
      addPart(g, sBox, sWhite, 0, 8.6, 0, beam * 0.86, 4.4, len * 0.8);
      addPart(g, sBox, sWin, 0, 9.2, -len * 0.405, beam * 0.84, 2.2, 0.7);
      addPart(g, sBox, sWin, -beam * 0.435, 9.2, 0, 0.7, 2.2, len * 0.78);
      addPart(g, sBox, sWin, beam * 0.435, 9.2, 0, 0.7, 2.2, len * 0.78);
      addPart(g, sBox, sWhite, 0, 12.6, 4, beam * 0.72, 3.8, len * 0.6);
      addPart(g, sBox, sWin, 0, 13, -len * 0.305, beam * 0.7, 1.9, 0.7);
      addPart(g, sBox, sWin, -beam * 0.365, 13, 4, 0.6, 1.9, len * 0.58);
      addPart(g, sBox, sWin, beam * 0.365, 13, 4, 0.6, 1.9, len * 0.58);
      addPart(g, sBox, sFunnel, 0, 16.8, 12, 4.2, 5, 5.5);
      addPart(g, sCyl, sHull, 0, 21, 16, 0.35, 7, 0.35);
      addPart(g, sDot, sLamp, 0, 24.8, 16, 0.85, 0.85, 0.85);
    }
    /* The white wake trailing behind the stern. */
    const wake = addPart(g, sWakeGeo, sWake, 0, 0.08, len / 2 + len * 0.45, beam * 1.7, 1, len * 1.1);
    wake.renderOrder = 1;
    return { g, len, beam };
  };
  const shipSpecs: [number, number][] = o.small ? [[0, 540], [2, 660]] : [[0, 455], [1, 545], [0, 665], [2, 420], [1, 780]];
  const ships = shipSpecs.map(([kind, away]) => {
    const { g, len, beam } = makeShip(kind);
    root.add(g);
    return { g, len, beam, x: E + away + rand() * 70, off: rand() * 2900, speed: (2.2 + rand() * 2.6) * (rand() < 0.5 ? -1 : 1), phase: rand() * 6.283, wz: 0 };
  });

  /* ---- the night sky over the water, travelling with the bike */
  const sky = new T.Group();
  root.add(sky);
  const starAt: number[] = [];
  const starTint: number[] = [];
  for (let i = 0; i < (o.small ? 500 : 1300); i++) {
    const [a, u] = [rand() * 6.283, rand() ** 1.4 * 0.95 + 0.04];
    const r = Math.sqrt(1 - u * u) * 850;
    starAt.push(Math.cos(a) * r, u * 850, Math.sin(a) * r);
    const k = 0.35 + rand() ** 3 * 0.65;
    starTint.push(k * (0.85 + rand() * 0.15), k * 0.92, k);
  }
  const starGeo = own(new T.BufferGeometry());
  starGeo.setAttribute("position", new T.Float32BufferAttribute(starAt, 3));
  starGeo.setAttribute("color", new T.Float32BufferAttribute(starTint, 3));
  const stars = new T.Points(starGeo, own(new T.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false })));
  const cv = document.createElement("canvas");
  cv.width = cv.height = 128;
  const g = cv.getContext("2d");
  if (g) {
    const f = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, c] of [[0, "rgba(255,255,255,1)"], [0.17, "rgba(250,248,236,1)"], [0.2, "rgba(200,214,255,.42)"], [0.5, "rgba(150,176,240,.12)"], [1, "rgba(120,150,230,0)"]] as const) f.addColorStop(at, c);
    g.fillStyle = f;
    g.fillRect(0, 0, 128, 128);
  }
  const glow = own(new T.CanvasTexture(cv));
  const moon = new T.Sprite(own(new T.SpriteMaterial({ map: glow, transparent: true, depthWrite: false, fog: false, blending: T.AdditiveBlending })));
  const to = new T.Vector3(...SUN_NIGHT.drag).normalize();
  moon.position.copy(to).multiplyScalar(840);
  moon.scale.setScalar(230);
  const glint = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
  /* Its light on the sea, in broken strips that widen toward the rider. */
  const glitter = Array.from({ length: o.small ? 26 : 54 }, (_, i) => {
    const m = new T.Mesh(glint, own(new T.MeshBasicMaterial({ map: glow, color: 0xb9ccff, transparent: true, opacity: 0, depthWrite: false, fog: false, blending: T.AdditiveBlending })));
    const far = 70 + (i / 54) ** 1.4 * 640 * (o.small ? 2 : 1);
    const flat = Math.hypot(to.x, to.z);
    m.position.set((to.x / flat) * far + (rand() - 0.5) * (12 + far * 0.09), o.dropTo - 1.2, (to.z / flat) * far + (rand() - 0.5) * 20);
    m.scale.set(10 + rand() * 26 + far * 0.05, 1, 3 + far * 0.018);
    m.rotation.y = -Math.atan2(to.z, to.x) + Math.PI / 2;
    return m;
  });
  for (const m of [stars, moon, ...glitter]) {
    m.frustumCulled = false;
    m.renderOrder = m === stars || m === moon ? -9 : 1;
    sky.add(m);
  }
  let night = true;
  return {
    set(day: boolean, rain: boolean) {
      night = !day;
      sky.visible = night && !rain;
      paneMat.color.setHex(day ? 0x46545e : 0xffcf7a);
      lampMat.color.setHex(day ? 0xcfd8dc : 0xfff2c4);
      beamMat.opacity = day ? 0 : rain ? 0.5 : 0.34;
      masts.visible = night;
      gulls.visible = day && !rain;
      /* Ship cabin windows glow at night and sit dark by day. */
      sWin.color.setHex(day ? 0x6f8794 : 0xffffff);
      sLamp.color.setHex(day ? 0x8b9aa4 : 0xffe6a8);
    },
    step(x: number, z: number, now: number) {
      sky.position.set(x, 0, z);
      for (let i = 0; i < GULLS; i++) {
        const a = now * (0.22 + (i % 4) * 0.05) * (i % 2 ? 1 : -1) + i * 2.4;
        const r = 9 + (i % 5) * 5;
        obj.position.set(E + 26 + (i % 3) * 16 + Math.cos(a) * r, 4 + (i % 4) * 2.6 + Math.sin(now * 0.5 + i) * 1.2, z - 40 - i * 15 + Math.sin(a) * r);
        obj.rotation.set(0, -a + (i % 2 ? Math.PI : 0), (i % 2 ? 1 : -1) * 0.3);
        obj.scale.set(1, 1 + 1.6 * Math.max(0, Math.sin(now * 5 + i * 1.7)) * (Math.sin(now * 0.4 + i) > 0.4 ? 1 : 0), 1);
        obj.updateMatrix();
        obj.matrix.elements[12] += bend(obj.position.z);
        obj.matrix.elements[13] += rise(obj.position.z);
        gulls.setMatrixAt(i, obj.matrix);
      }
      gulls.instanceMatrix.needsUpdate = true;
      /* Big ships cross the far water, their nearest copy staying along the coast with the rider. */
      for (const s of ships) {
        const rel = ((((s.off + now * s.speed) % 2900) + 2900) % 2900) - 1450;
        s.wz = z + rel;
        s.g.position.set(s.x, SEA_Y + Math.sin(now * 0.5 + s.phase) * 0.22, s.wz);
        s.g.rotation.set(Math.sin(now * 0.38 + s.phase) * 0.008, s.speed < 0 ? 0 : Math.PI, Math.sin(now * 0.31 + s.phase * 2) * 0.012);
      }
      if (!night) return;
      lights.forEach((l, i) => (l.rotation.y = now * 0.7 + i));
      glitter.forEach((m, i) => {
        /* Only where there is water to shine on. */
        const wet = x + m.position.x - bend(z + m.position.z) > E + 45 ? 1 : 0;
        (m.material as THREE.MeshBasicMaterial).opacity = wet * (0.1 + 0.42 * Math.max(0, Math.sin(now * (1.3 + (i % 7) * 0.23) + i * 2.1)));
      });
    },
    /* Solid things at sea near (x, z): moored boats, the lighthouse islands and the moving ships. */
    near(x: number, z: number, r: number, out: Obstacle[] = []): Obstacle[] {
      for (const s of solids) if (Math.hypot(s.x - x, s.z - z) < r + s.r) out.push(s);
      for (const s of ships) {
        const rad = s.beam * 0.5 + 1.2;
        const half = s.len * 0.5 + 11;
        if (Math.abs(s.wz - z) > r + half + rad || Math.abs(s.x - x) > r + rad) continue;
        for (let off = -half; off <= half + 0.01; off += s.beam * 0.72) {
          const cz = s.wz + off;
          if (Math.abs(cz - z) < r + rad) out.push({ x: s.x, z: cz, r: rad, h: SEA_Y + 9, kind: "prop", what: "ship" });
        }
      }
      return out;
    },
    dispose() {
      for (const s of ships) root.remove(s.g);
      for (const x of owned) x.dispose();
    },
  };
}
