import type * as THREE from "three";
import { SUN_NIGHT } from "../sunlight";
import { cliffHeight, cliffTrail, landHeight } from "./land";
import { HALF_WIDTH, SAND, STRIP_LENGTH } from "./layout";

type Three = typeof import("three");
const E = HALF_WIDTH + SAND;

/** What makes the coast road worth looking at: wildflowers, cabins, a lighthouse, boats, and a moon over the water. */
export function createScenery(T: Three, root: THREE.Object3D, o: { small: boolean; rand: () => number; along: () => number; dropTo: number }) {
  const { rand, along } = o;
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const obj = new T.Object3D();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, place: (i: number) => void, tint?: (i: number) => THREE.Color) => {
    const m = own(new T.InstancedMesh(own(geo), own(mat), n));
    for (let i = 0; i < n; i++) {
      obj.rotation.set(0, 0, 0);
      obj.scale.set(1, 1, 1);
      place(i);
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      if (tint) m.setColorAt(i, tint(i));
    }
    m.frustumCulled = false;
    m.userData.noShade = true;
    root.add(m);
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
  const lights: THREE.Mesh[] = [];
  for (const z of [-480, -4200]) {
    const g = new T.Group();
    const rock = new T.Mesh(rockGeo, rockMat);
    rock.scale.y = 0.5;
    g.add(rock);
    for (const { g: geo, m } of parts) {
      const mesh = new T.Mesh(geo, m);
      mesh.position.y = 5.5;
      g.add(mesh);
    }
    const beam = new T.Mesh(beamGeo, beamMat);
    beam.position.y = 26.9;
    beam.frustumCulled = false;
    g.add(beam);
    lights.push(beam);
    g.scale.setScalar(3.4);
    g.position.set(E + 165, o.dropTo + 5, z);
    root.add(g);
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
        gulls.setMatrixAt(i, obj.matrix);
      }
      gulls.instanceMatrix.needsUpdate = true;
      if (!night) return;
      lights.forEach((l, i) => (l.rotation.y = now * 0.7 + i));
      glitter.forEach((m, i) => {
        /* Only where there is water to shine on. */
        const wet = x + m.position.x > E + 45 ? 1 : 0;
        (m.material as THREE.MeshBasicMaterial).opacity = wet * (0.1 + 0.42 * Math.max(0, Math.sin(now * (1.3 + (i % 7) * 0.23) + i * 2.1)));
      });
    },
    dispose() {
      for (const x of owned) x.dispose();
    },
  };
}
