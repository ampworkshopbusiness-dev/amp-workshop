/**
 * The Bay Area in 3D: real shorelines, lakes, rivers and highways over real hills.
 *
 * The shapes come from `public/map/`, which scripts/geo/build_bay_map.py makes from US Census and
 * USGS data. Hills are drawn taller than life so they read at this size. Roads and shores are
 * real lines, not a picture, so they stay sharp at any zoom.
 */
import * as T from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { BAY, type LatLng } from "../../data/geo";

export interface BayData {
  q: number;
  land: number[][];
  water: number[][];
  rivers: { n: string; p: number[][] }[];
  roads: { k: "I" | "U" | "S"; n: string; p: number[][] }[];
  towns: { n: string; r: number; lat: number; lon: number }[];
}

const COS = Math.cos((((BAY.north + BAY.south) / 2) * Math.PI) / 180);
/** Miles across, and the size of the model. One unit is ten miles. */
const UNIT_MI = 10;
const MI_LAT = 69.05;
export const WX = ((BAY.east - BAY.west) * COS * MI_LAT) / UNIT_MI;
export const WZ = ((BAY.north - BAY.south) * MI_LAT) / UNIT_MI;
const TALL = 0.85;
export const ROAD_COLOR = { I: "#ff4fa3", U: "#ffc53d", S: "#8f7bff" } as const;

export const toUv = (p: LatLng): [number, number] => [(p.lon - BAY.west) / (BAY.east - BAY.west), (BAY.north - p.lat) / (BAY.north - BAY.south)];
export const fromUv = (u: number, v: number): LatLng => ({ lon: BAY.west + u * (BAY.east - BAY.west), lat: BAY.north - v * (BAY.north - BAY.south) });

/** Undoes the step coding: a list of [u, v] from 0 to 1. */
export function unpack(path: number[], q: number): [number, number][] {
  const out: [number, number][] = [];
  let [x, y] = [0, 0];
  for (let i = 0; i < path.length; i += 2) {
    x += path[i];
    y += path[i + 1];
    out.push([x / q, y / q]);
  }
  return out;
}

export function trace(g: CanvasRenderingContext2D, paths: number[][], q: number, w: number, h: number) {
  g.beginPath();
  for (const p of paths) {
    unpack(p, q).forEach(([u, v], i) => (i ? g.lineTo(u * w, v * h) : g.moveTo(u * w, v * h)));
  }
}

/** Land, hills and water on a flat canvas. The 3D ground wears it, and without 3D it is the map. */
export function paintGround(g: CanvasRenderingContext2D, w: number, h: number, data: BayData, hills: HTMLImageElement, roads: boolean) {
  const [hw, hh] = [hills.naturalWidth, hills.naturalHeight];
  const c = document.createElement("canvas");
  c.width = hw;
  c.height = hh;
  const hg = c.getContext("2d", { willReadFrequently: true })!;
  hg.drawImage(hills, 0, 0);
  const px = hg.getImageData(0, 0, hw, hh);
  const at = (x: number, y: number) => px.data[(Math.min(hh - 1, Math.max(0, y)) * hw + Math.min(hw - 1, Math.max(0, x))) * 4];
  const shade = hg.createImageData(hw, hh);
  for (let y = 0; y < hh; y++) {
    for (let x = 0; x < hw; x++) {
      const high = at(x, y) / 255;
      const lit = (at(x + 1, y) - at(x - 1, y) + at(x, y + 1) - at(x, y - 1)) / 90;
      const k = Math.max(0.35, Math.min(1.9, 1 - lit));
      const i = (y * hw + x) * 4;
      /* Valley navy, rising to violet and then a cool pale ridge. */
      shade.data[i] = (24 + high * 96) * k;
      shade.data[i + 1] = (26 + high * 70) * k;
      shade.data[i + 2] = (50 + high * 104) * k;
      shade.data[i + 3] = 255;
    }
  }
  hg.putImageData(shade, 0, 0);
  g.fillStyle = "#0a4a78";
  g.fillRect(0, 0, w, h);
  g.save();
  trace(g, data.land, data.q, w, h);
  g.clip("evenodd");
  g.imageSmoothingQuality = "high";
  g.drawImage(c, 0, 0, w, h);
  g.restore();
  trace(g, data.water, data.q, w, h);
  g.fillStyle = "#0c5c8c";
  g.fill("evenodd");
  if (!roads) return;
  g.lineJoin = "round";
  g.strokeStyle = "#2bb7e6";
  g.lineWidth = w / 900;
  trace(g, data.land, data.q, w, h);
  g.stroke();
  for (const r of data.roads) {
    trace(g, r.p, data.q, w, h);
    g.strokeStyle = ROAD_COLOR[r.k];
    g.lineWidth = w / (r.k === "S" ? 900 : 480);
    g.stroke();
  }
}

export interface BayMarks {
  base: LatLng;
  curb: LatLng;
  radiusMiles: number;
  curbMiles: number;
}

export function createBayScene(canvas: HTMLCanvasElement, data: BayData, hills: HTMLImageElement, marks: BayMarks, opts: { small: boolean; still: boolean; onView: () => void }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, Math.max(1.5, devicePixelRatio || 1)));
  const scene = new T.Scene();
  scene.background = new T.Color(0x050914);
  scene.fog = new T.Fog(0x050914, 11, 24);
  const camera = new T.PerspectiveCamera(38, 1, 0.05, 60);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);

  /* Heights, read once from the picture. */
  const [hw, hh] = [hills.naturalWidth, hills.naturalHeight];
  const hc = document.createElement("canvas");
  hc.width = hw;
  hc.height = hh;
  const hg = hc.getContext("2d", { willReadFrequently: true })!;
  hg.drawImage(hills, 0, 0);
  const hp = hg.getImageData(0, 0, hw, hh).data;
  const cell = (x: number, y: number) => (hp[(Math.min(hh - 1, Math.max(0, y)) * hw + Math.min(hw - 1, Math.max(0, x))) * 4] / 255) ** 2;
  const height = (u: number, v: number) => {
    const [fx, fy] = [u * hw - 0.5, v * hh - 0.5];
    const [x, y] = [Math.floor(fx), Math.floor(fy)];
    const [a, b] = [fx - x, fy - y];
    return TALL * ((cell(x, y) * (1 - a) + cell(x + 1, y) * a) * (1 - b) + (cell(x, y + 1) * (1 - a) + cell(x + 1, y + 1) * a) * b);
  };
  const at = (u: number, v: number, lift = 0) => new T.Vector3((u - 0.5) * WX, height(u, v) + lift, (v - 0.5) * WZ);
  const place = (p: LatLng, lift = 0) => at(...toUv(p), lift);

  const sheet = document.createElement("canvas");
  sheet.width = opts.small ? 1536 : 3072;
  sheet.height = Math.round((sheet.width * WZ) / WX);
  paintGround(sheet.getContext("2d")!, sheet.width, sheet.height, data, hills, false);
  const map = own(new T.CanvasTexture(sheet));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  const [sx, sz] = opts.small ? [200, 232] : [340, 396];
  const geo = own(new T.PlaneGeometry(WX, WZ, sx, sz).rotateX(-Math.PI / 2));
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i) / WX + 0.5, pos.getZ(i) / WZ + 0.5));
  geo.computeVertexNormals();
  const ground = new T.Mesh(geo, own(new T.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 })));
  scene.add(ground);
  scene.add(new T.HemisphereLight(0xffffff, 0x30304a, 2.3));
  const sun = new T.DirectionalLight(0xffd9f2, 2.6);
  sun.position.set(-6, 5, -4);
  scene.add(sun);

  const mats: LineMaterial[] = [];
  /** Draws paths as lines of a fixed width in pixels, laid over the hills. */
  const drape = (paths: [number, number][][], color: string, width: number, opacity: number, lift: number) => {
    const seg: number[] = [];
    for (const p of paths) {
      for (let i = 1; i < p.length; i++) {
        /* Long straight stretches are cut up so they follow the ground. */
        const [a, b] = [p[i - 1], p[i]];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.006));
        for (let k = 0; k < n; k++) {
          for (const f of [k / n, (k + 1) / n]) seg.push(...at(a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, lift).toArray());
        }
      }
    }
    if (!seg.length) return null;
    const g = own(new LineSegmentsGeometry().setPositions(seg));
    const m = own(new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthWrite: false, fog: true }));
    mats.push(m);
    const mesh = new LineSegments2(g, m);
    scene.add(mesh);
    return mesh;
  };
  const open = (paths: number[][]) => paths.map((p) => unpack(p, data.q));
  /* A shape cut at the edge of the map has a straight side there. That side is not a shore. */
  const edge = (p: [number, number]) => p[0] < 0.002 || p[0] > 0.998 || p[1] < 0.002 || p[1] > 0.998;
  const shores = open([...data.land, ...data.water]).flatMap((p) => {
    const runs: [number, number][][] = [[]];
    for (const q of p) {
      if (edge(q)) runs.push([]);
      else runs[runs.length - 1].push(q);
    }
    return runs.filter((r) => r.length > 1);
  });
  drape(shores, "#2bb7e6", 1.3, 0.75, 0.004);
  drape(data.rivers.flatMap((r) => open(r.p)), "#2f9fff", 1.5, 0.85, 0.006);
  for (const k of ["S", "U", "I"] as const) {
    const paths = data.roads.filter((r) => r.k === k).flatMap((r) => open(r.p));
    if (k !== "S") drape(paths, ROAD_COLOR[k], 7, 0.16, 0.011);
    drape(paths, ROAD_COLOR[k], k === "S" ? 1.5 : 2.6, k === "S" ? 0.8 : 1, 0.012);
  }

  /* Rings, true to scale. */
  const ring = (c: LatLng, miles: number) => {
    const [u, v] = toUv(c);
    return Array.from({ length: 181 }, (_, i): [number, number] => {
      const a = (i / 180) * Math.PI * 2;
      return [u + (Math.cos(a) * miles) / UNIT_MI / WX, v + (Math.sin(a) * miles) / UNIT_MI / WZ];
    });
  };
  drape([ring(marks.base, marks.radiusMiles)], "#4aa8ff", 9, 0.2, 0.03);
  drape([ring(marks.base, marks.radiusMiles)], "#7cc4ff", 2.4, 1, 0.03);
  drape([ring(marks.curb, marks.curbMiles)], "#ffc53d", 1.8, 0.9, 0.03);
  const home = place(marks.base);
  const glow = own(new T.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.13, depthWrite: false, depthTest: false }));
  const wave = new T.Mesh(own(new T.RingGeometry(0.965, 1, 96).rotateX(-Math.PI / 2)), glow);
  wave.position.set(home.x, 0.35, home.z);
  scene.add(wave);

  const beam = (color: number, tall: number, wide: number) => {
    const m = own(new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    const g = own(new T.CylinderGeometry(wide * 0.25, wide, tall, 20, 1, true).translate(0, tall / 2, 0));
    const o = new T.Mesh(g, m);
    scene.add(o);
    return { o, m };
  };
  beam(0x4aa8ff, 0.9, 0.045).o.position.copy(home);
  const gem = new T.Mesh(own(new T.OctahedronGeometry(0.075)), own(new T.MeshBasicMaterial({ color: 0xbfe2ff, fog: false })));
  gem.position.copy(home);
  scene.add(gem);

  /* Headlights running along the freeways. */
  const lanes = data.roads.filter((r) => r.k !== "S").flatMap((r) => open(r.p).filter((p) => p.length > 6).map((p) => ({ p, color: new T.Color(ROAD_COLOR[r.k]).lerp(new T.Color("#fff"), 0.7) })));
  const cars = lanes.length ? Array.from({ length: opts.small ? 60 : 130 }, (_, i) => ({ lane: lanes[(i * 7) % lanes.length], t: (i * 0.618) % 1, dir: i % 2 ? 1 : -1 })) : [];
  const carGeo = own(new T.BufferGeometry());
  const carPos = new Float32Array(cars.length * 3);
  carGeo.setAttribute("position", new T.BufferAttribute(carPos, 3));
  carGeo.setAttribute("color", new T.Float32BufferAttribute(cars.flatMap((c) => c.lane.color.toArray()), 3));
  const dot = document.createElement("canvas");
  dot.width = dot.height = 32;
  const dg = dot.getContext("2d")!;
  const soft = dg.createRadialGradient(16, 16, 1, 16, 16, 15);
  soft.addColorStop(0, "#fff");
  soft.addColorStop(0.35, "rgba(255,255,255,.75)");
  soft.addColorStop(1, "rgba(255,255,255,0)");
  dg.fillStyle = soft;
  dg.fillRect(0, 0, 32, 32);
  const traffic = new T.Points(carGeo, own(new T.PointsMaterial({ size: 0.055, map: own(new T.CanvasTexture(dot)), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
  traffic.frustumCulled = false;
  scene.add(traffic);

  /* The point somebody asked about, and the trip to it. */
  const trip = new T.Group();
  scene.add(trip);
  let tripParts: { dispose(): void }[] = [];
  let tripBorn = 0;
  let tube: T.Mesh<T.TubeGeometry> | null = null;
  let runner: T.Mesh | null = null;
  let arc: T.QuadraticBezierCurve3 | null = null;
  const inside = (p: LatLng) => {
    const [u, v] = toUv(p);
    return { u: Math.min(0.995, Math.max(0.005, u)), v: Math.min(0.995, Math.max(0.005, v)) };
  };

  /* Camera: what it looks at, how far away, turned and tilted. */
  const aim = { x: home.x, z: home.z, r: 7.4, yaw: 0, tilt: 0.86 };
  const now = { ...aim, r: 11, tilt: 0.5 };
  let shape = 1;
  let changed = true;
  const clampAim = () => {
    aim.r = Math.min(17, Math.max(2.2, aim.r));
    aim.x = Math.min(WX * 0.5, Math.max(-WX * 0.5, aim.x));
    aim.z = Math.min(WZ * 0.5, Math.max(-WZ * 0.5, aim.z));
    aim.tilt = Math.min(1.5, Math.max(0.5, aim.tilt));
  };
  const setCamera = () => {
    const r = now.r * shape;
    camera.position.set(now.x + Math.sin(now.yaw) * Math.cos(now.tilt) * r, Math.sin(now.tilt) * r, now.z + Math.cos(now.yaw) * Math.cos(now.tilt) * r);
    camera.lookAt(now.x, 0, now.z);
    camera.updateMatrixWorld();
    (scene.fog as T.Fog).near = r * 1.25;
    (scene.fog as T.Fog).far = r * 2.6;
  };

  let raf = 0;
  let last = 0;
  let clock = 0;
  let seen = true;
  const draw = (t: number) => {
    raf = 0;
    if (!seen || document.hidden) return;
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    clock += dt;
    const ease = opts.still ? 1 : 1 - Math.exp(-dt * 5);
    let moving = 0;
    for (const k of ["x", "z", "r", "yaw", "tilt"] as const) {
      const d = aim[k] - now[k];
      moving += Math.abs(d);
      now[k] += d * ease;
    }
    if (moving > 0.0005 || changed) {
      changed = false;
      setCamera();
      opts.onView();
    }
    if (!opts.still) {
      const w = (clock * 0.22) % 1;
      wave.scale.setScalar((marks.radiusMiles / UNIT_MI) * (0.1 + w * 0.9));
      glow.opacity = 0.3 * (1 - w);
      gem.rotation.y = clock * 1.4;
    }
    gem.position.y = home.y + 0.5 + Math.sin(clock * 2) * 0.03;
    cars.forEach((c, i) => {
      const n = c.lane.p.length - 1;
      c.t = (c.t + (dt * 1.1 * c.dir) / n + 1) % 1;
      const f = c.t * n;
      const k = Math.min(n - 1, Math.floor(f));
      const [a, b] = [c.lane.p[k], c.lane.p[k + 1]];
      const u = a[0] + (b[0] - a[0]) * (f - k);
      const v = a[1] + (b[1] - a[1]) * (f - k);
      carPos[i * 3] = (u - 0.5) * WX;
      carPos[i * 3 + 1] = height(u, v) + 0.02;
      carPos[i * 3 + 2] = (v - 0.5) * WZ;
    });
    carGeo.getAttribute("position").needsUpdate = true;
    if (tube && arc && runner) {
      const grown = opts.still ? 1 : Math.min(1, (clock - tripBorn) / 0.8);
      const count = tube.geometry.index!.count;
      tube.geometry.setDrawRange(0, Math.floor((count * (1 - (1 - grown) ** 3)) / 36) * 36);
      runner.position.copy(arc.getPoint(((clock - tripBorn) * 0.55) % 1));
      runner.visible = grown >= 1 && !opts.still;
    }
    renderer.render(scene, camera);
    if (!opts.still || moving > 0.0005) raf = requestAnimationFrame(draw);
  };
  const wake = () => {
    if (raf || !seen) return;
    last = performance.now();
    raf = requestAnimationFrame(draw);
  };
  const onShow = () => wake();
  document.addEventListener("visibilitychange", onShow);

  const ray = new T.Raycaster();
  return {
    resize(w: number, h: number) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      /* A tall phone frame steps back so the whole circle still fits across it. */
      shape = Math.max(1, 1.28 / camera.aspect);
      camera.updateProjectionMatrix();
      for (const m of mats) m.resolution.set(w, h);
      changed = true;
      wake();
    },
    /** Screen position from 0 to 1, or null behind the camera. */
    screen(p: LatLng, lift = 0): [number, number] | null {
      const v = place(p, lift).project(camera);
      return v.z > 1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
    },
    pick(x: number, y: number): LatLng | null {
      ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = ray.intersectObject(ground)[0];
      return hit ? fromUv(hit.point.x / WX + 0.5, hit.point.z / WZ + 0.5) : null;
    },
    pan(dx: number, dy: number) {
      const k = (aim.r * shape * 0.7) / Math.max(1, canvas.clientHeight);
      const [c, s] = [Math.cos(aim.yaw), Math.sin(aim.yaw)];
      const fz = dy / Math.sin(aim.tilt);
      aim.x -= (dx * c + fz * s) * k;
      aim.z -= (fz * c - dx * s) * k;
      clampAim();
      wake();
    },
    turn(by: number) {
      aim.yaw += by;
      wake();
    },
    zoom(k: number) {
      aim.r *= k;
      clampAim();
      wake();
    },
    /** Back to the service area, or out to the whole map. */
    home(wide: boolean) {
      Object.assign(aim, wide ? { x: 0, z: 0.6, r: 16.5, yaw: 0, tilt: 1.05 } : { x: home.x, z: home.z, r: 7.4, yaw: 0, tilt: 0.86 });
      wake();
    },
    flat(on: boolean) {
      aim.tilt = on ? 1.5 : 0.86;
      if (on) aim.yaw = 0;
      wake();
    },
    trip(to: LatLng | null, color: string) {
      for (const p of tripParts) p.dispose();
      tripParts = [];
      trip.clear();
      tube = runner = arc = null;
      if (to) {
        const { u, v } = inside(to);
        const end = at(u, v);
        const far = home.distanceTo(end);
        arc = new T.QuadraticBezierCurve3(home.clone(), home.clone().lerp(end, 0.5).setY(0.35 + far * 0.38), end);
        const keep = <O extends { dispose(): void }>(o: O): O => (tripParts.push(o), o);
        const m = keep(new T.MeshBasicMaterial({ color, fog: false }));
        tube = new T.Mesh(keep(new T.TubeGeometry(arc, 60, 0.014, 6)), m);
        runner = new T.Mesh(keep(new T.SphereGeometry(0.034, 12, 10)), keep(new T.MeshBasicMaterial({ color: 0xffffff, fog: false })));
        const pin = new T.Mesh(keep(new T.ConeGeometry(0.06, 0.18, 20).rotateX(Math.PI).translate(0, 0.09, 0)), m);
        const ball = new T.Mesh(keep(new T.SphereGeometry(0.062, 20, 14).translate(0, 0.2, 0)), m);
        const eye = new T.Mesh(keep(new T.SphereGeometry(0.03, 14, 10).translate(0, 0.22, 0.045)), runner.material);
        pin.position.copy(end);
        ball.position.copy(end);
        eye.position.copy(end);
        trip.add(tube, runner, pin, ball, eye);
        tripBorn = clock;
        /* Both ends in frame. */
        Object.assign(aim, { x: (home.x + end.x) / 2, z: (home.z + end.z) / 2, r: Math.max(5, Math.min(16, far * 1.9 + 2.6)) });
        clampAim();
      }
      wake();
    },
    see(on: boolean) {
      seen = on;
      if (on) wake();
    },
    dispose() {
      cancelAnimationFrame(raf);
      seen = false;
      document.removeEventListener("visibilitychange", onShow);
      for (const p of [...tripParts, ...owned]) p.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
