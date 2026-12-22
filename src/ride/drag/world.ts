import type * as THREE from "three";
import type { FreeWorld } from "../city/layout";
import { DISTANCES, HALF_WIDTH, START, STRIP_LENGTH } from "./layout";

type Three = typeof import("three");
const BEHIND = 160;

/** The strip drawn with the same world contract as the city, so the ride loop is shared. */
export function createDragWorld(T: Three, scene: THREE.Scene): FreeWorld {
  const root = new T.Group();
  scene.add(root);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => {
    owned.push(o);
    return o;
  };
  const lambert = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => own(new T.MeshLambertMaterial({ color, ...extra }));
  let seed = 9173;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d");
    if (g) draw(g);
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    return tex;
  };
  const mid = -STRIP_LENGTH / 2 + BEHIND / 2;
  const long = STRIP_LENGTH + BEHIND;

  /* Ground, then the strip: dark lanes, rubbered-in grooves, edge lines and a dashed centre. */
  const sand = paint(256, 256, (g) => {
    g.fillStyle = "#a98f63";
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(92,74,44,.28)" : "rgba(214,190,142,.3)";
      g.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1 + rand() * 2);
    }
  });
  sand.repeat.set(90, long / 10);
  const ground = new T.Mesh(own(new T.PlaneGeometry(900, long + 800)), lambert(0xffffff, { map: sand }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.04, mid);
  /* From far off the depth buffer cannot tell 4 cm apart, and sand would show through the strip. */
  const sandMat = ground.material as THREE.Material;
  sandMat.polygonOffset = true;
  sandMat.polygonOffsetFactor = 4;
  sandMat.polygonOffsetUnits = 400;
  root.add(ground);
  const road = paint(512, 512, (g) => {
    g.fillStyle = "#35383d";
    g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.14)";
      g.fillRect(rand() * 512, rand() * 512, 1.5, 1.5);
    }
    for (const c of [256 - 109, 256 + 109]) {
      const grd = g.createLinearGradient(c - 34, 0, c + 34, 0);
      grd.addColorStop(0, "rgba(6,7,9,0)");
      grd.addColorStop(0.5, "rgba(6,7,9,.62)");
      grd.addColorStop(1, "rgba(6,7,9,0)");
      g.fillStyle = grd;
      g.fillRect(c - 34, 0, 68, 512);
    }
    g.fillStyle = "#eef1f4";
    g.fillRect(12, 0, 6, 512);
    g.fillRect(494, 0, 6, 512);
    g.fillStyle = "#f2c230";
    g.fillRect(252, 0, 8, 256);
  });
  road.repeat.set(1, long / 16);
  const strip = new T.Mesh(own(new T.PlaneGeometry(HALF_WIDTH * 2, long)), lambert(0xffffff, { map: road }));
  strip.rotation.x = -Math.PI / 2;
  strip.position.set(0, 0, mid);
  root.add(strip);
  (strip.material as THREE.Material).userData.wet = 1;
  sandMat.userData.wet = 0.25;

  /* Concrete walls with a painted band: the bands are what make the speed readable. */
  const wallTex = paint(256, 64, (g) => {
    g.fillStyle = "#c8ccd1";
    g.fillRect(0, 0, 256, 64);
    g.fillStyle = "#d13a2f";
    g.fillRect(0, 10, 128, 16);
    g.fillStyle = "#1a1e24";
    g.fillRect(254, 0, 2, 64);
  });
  wallTex.repeat.set(long / 8, 1);
  const wallGeo = own(new T.BoxGeometry(long, 1, 0.3));
  const wallMat = lambert(0xffffff, { map: wallTex });
  for (const x of [-1, 1]) {
    const w = new T.Mesh(wallGeo, wallMat);
    w.rotation.y = Math.PI / 2;
    w.position.set(x * (HALF_WIDTH + 0.15), 0.5, mid);
    root.add(w);
  }

  const m4 = new T.Matrix4();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const at = (x: number, y: number, z: number, yaw = 0, sx = 1, sy = sx, sz = sx) =>
    m4.compose(new T.Vector3(x, y, z), q.setFromEuler(e.set(0, yaw, 0)), new T.Vector3(sx, sy, sz)).clone();
  const scatter = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]) => {
    const mesh = own(new T.InstancedMesh(geo, mat, list.length));
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.frustumCulled = false;
    root.add(mesh);
  };
  const metal = lambert(0x3a414b);
  const lampMat = own(new T.MeshBasicMaterial({ color: 0xfff0cc }));
  const poles: THREE.Matrix4[] = [];
  const heads: THREE.Matrix4[] = [];
  for (let z = BEHIND - 20; z > -STRIP_LENGTH; z -= 40)
    for (const x of [-1, 1]) {
      poles.push(at(x * (HALF_WIDTH + 1.6), 4.5, z));
      heads.push(at(x * (HALF_WIDTH + 0.6), 9, z));
    }
  scatter(own(new T.CylinderGeometry(0.09, 0.14, 9, 6)), metal, poles);
  scatter(own(new T.BoxGeometry(2.2, 0.16, 0.5)), lampMat, heads);
  /* Scrub, rocks and far hills. */
  const scrub: THREE.Matrix4[] = [];
  const hills: THREE.Matrix4[] = [];
  for (let i = 0; i < 900; i++) scrub.push(at((rand() < 0.5 ? -1 : 1) * (14 + rand() * 120), 0.2, BEHIND - rand() * long, rand() * 6, 0.5 + rand() * 1.1, 0.4 + rand() * 0.5));
  for (let i = 0; i < 90; i++) hills.push(at((rand() < 0.5 ? -1 : 1) * (250 + rand() * 120), -4, BEHIND + 200 - rand() * (long + 400), rand() * 6, 60 + rand() * 60, 22 + rand() * 46));
  scatter(own(new T.IcosahedronGeometry(1, 0)), lambert(0x7d7a45, { flatShading: true }), scrub);
  scatter(own(new T.ConeGeometry(1, 1, 7)), lambert(0x8d7353, { flatShading: true }), hills);

  /* Arches at the start and at each finish line. */
  const sign = (text: string, bg: string, fg: string) =>
    paint(1024, 160, (g) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, 1024, 160);
      g.fillStyle = fg;
      g.font = "800 104px Arial, sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(text, 512, 86);
    });
  const checks = paint(256, 64, (g) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? "#f4f6f8" : "#14181f";
        g.fillRect(i * 16, j * 16, 16, 16);
      }
  });
  const legGeo = own(new T.BoxGeometry(0.45, 7.4, 0.45));
  const faceGeo = own(new T.BoxGeometry(HALF_WIDTH * 2 + 2, 2.2, 0.4));
  const lineGeo = own(new T.PlaneGeometry(HALF_WIDTH * 2, 1.8));
  const checkMat = lambert(0xffffff, { map: checks });
  const arch = (z: number, text: string, bg: string, fg = "#ffffff") => {
    const face = own(new T.MeshBasicMaterial({ map: sign(text, bg, fg) }));
    const b = new T.Mesh(faceGeo, [metal, metal, metal, metal, face, face]);
    b.position.set(0, 6.6, z);
    root.add(b);
    for (const x of [-1, 1]) {
      const l = new T.Mesh(legGeo, metal);
      l.position.set(x * (HALF_WIDTH + 0.8), 3.7, z);
      root.add(l);
    }
    checkMat.polygonOffset = true;
    checkMat.polygonOffsetFactor = -1;
    checkMat.polygonOffsetUnits = -4;
    const line = new T.Mesh(lineGeo, checkMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.012, z);
    root.add(line);
  };
  arch(-1.4, "AMP WORKSHOP", "#0b1017");
  const LABEL: Record<string, string> = { eighth: "1/8 MILE", quarter: "1/4 MILE", mile: "1 MILE" };
  for (const d of DISTANCES) arch(-d.meters, LABEL[d.id], "#c2342a");
  arch(-STRIP_LENGTH + 700, "BRAKE", "#f2c230", "#14181f");

  /* Empty stands beside the start. */
  const seat = own(new T.BoxGeometry(1, 0.5, 60));
  const seatMat = lambert(0x8d949e);
  for (const x of [-1, 1])
    for (let r = 0; r < 6; r++) {
      const m = new T.Mesh(seat, seatMat);
      m.position.set(x * (HALF_WIDTH + 5 + r), 0.4 + r * 0.5, -40);
      root.add(m);
    }

  /* A sky that travels with the bike. */
  const skyGeo = own(new T.SphereGeometry(900, 24, 12));
  const sky = new T.Mesh(skyGeo, own(new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide, fog: false, depthWrite: false })));
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  root.add(sky);
  const setDaylight = (day: boolean, rain = false) => {
    const grey = day && rain;
    const p = skyGeo.attributes.position;
    const low = new T.Color(grey ? 0xa3acb3 : day ? 0xf3dcb4 : 0x1b2236);
    const high = new T.Color(grey ? 0x5b6671 : day ? 0x4a86c4 : 0x04070e);
    const out = new Float32Array(p.count * 3);
    const c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      c.copy(low).lerp(high, Math.min(1, Math.max(0, p.getY(i) / 700)) ** 0.6);
      out.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.setAttribute("color", new T.BufferAttribute(out, 3));
    scene.fog = new T.Fog(low.getHex(), day ? 220 : 120, day ? 980 : 760);
  };
  setDaylight(false);

  const bounds = { minX: -HALF_WIDTH, maxX: HALF_WIDTH, minZ: -STRIP_LENGTH, maxZ: BEHIND };
  const box = { x1: bounds.minX, z1: bounds.minZ, x2: bounds.maxX, z2: bounds.maxZ };
  return {
    spawn: START,
    activeChunks: 1,
    totalChunks: 1,
    trafficCounts: { cyclists: 0, cars: 0 },
    roadHalf: HALF_WIDTH,
    bounds,
    ramps: [],
    obstacles: [],
    update: (x, z) => {
      sky.position.set(x, 0, z);
    },
    collides: () => false,
    inWater: () => false,
    outOfBounds: () => false,
    heightAt: () => 0,
    surfaceAt: () => "road",
    sampleMinimap: () => ({ roads: [], bridges: [], tunnels: [], intersections: [], lots: [], mounds: [], water: box, bounds: box }),
    obstaclesNear: () => [],
    trafficNear: () => [],
    setTrafficDensity: () => {},
    setDaylight,
    districtAt: () => "Drag strip",
    dispose() {
      scene.remove(root);
      for (const o of owned) o.dispose();
    },
  };
}
