/**
 * California in 3D: real shorelines, lakes, rivers and highways on a flat, glowing slab.
 *
 * The shapes come from `public/map/`, which scripts/geo/build_map.py makes from US Census data.
 * There are no hills, by the owner's choice: they fought with the roads and the prices. Roads and
 * shores are real lines, not a picture, so they stay sharp at any zoom. The map is for repair quotes only: no
 * games on it, by the owner's choice.
 */
import * as T from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { MAP, type LatLng } from "../../data/geo";

export interface MapData {
  q: number;
  /** Each shape is its outline, then any holes. */
  land: number[][][];
  water: number[][][];
  rivers: { n: string; p: number[][] }[];
  roads: { k: "I" | "U" | "S"; n: string; p: number[][] }[];
  towns: { n: string; r: number; lat: number; lon: number }[];
}

const COS = Math.cos((((MAP.north + MAP.south) / 2) * Math.PI) / 180);
/** Miles across, and the size of the model. One unit is ten miles. */
const UNIT_MI = 10;
const MI_LAT = 69.05;
export const WX = ((MAP.east - MAP.west) * COS * MI_LAT) / UNIT_MI;
export const WZ = ((MAP.north - MAP.south) * MI_LAT) / UNIT_MI;
/** The land stands this far out of the sea. Nothing on it is taller. */
const SLAB = 0.07;
/** Every highway is yellow, by the owner's choice. */
const ROAD_COLOR = "#ffc53d";
/** The drop-off circle. Orange, so it never reads as a road. */
const CURB_COLOR = "#ff8a3d";

export const toUv = (p: LatLng): [number, number] => [(p.lon - MAP.west) / (MAP.east - MAP.west), (MAP.north - p.lat) / (MAP.north - MAP.south)];
export const fromUv = (u: number, v: number): LatLng => ({ lon: MAP.west + u * (MAP.east - MAP.west), lat: MAP.north - v * (MAP.north - MAP.south) });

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

/** Without 3D the map is a flat picture of the Bay Area, which is where the prices are. */
const FLAT = { west: -123.1, east: -121.1, south: 36.6, north: 38.3 };
export const FLAT_SHAPE = ((FLAT.east - FLAT.west) * COS) / (FLAT.north - FLAT.south);
export const toFlat = (p: LatLng): [number, number] => [(p.lon - FLAT.west) / (FLAT.east - FLAT.west), (FLAT.north - p.lat) / (FLAT.north - FLAT.south)];
export const fromFlat = (u: number, v: number): LatLng => ({ lon: FLAT.west + u * (FLAT.east - FLAT.west), lat: FLAT.north - v * (FLAT.north - FLAT.south) });

export function paintFlat(g: CanvasRenderingContext2D, w: number, h: number, data: MapData, marks: MapMarks) {
  const trace = (paths: number[][]) => {
    g.beginPath();
    for (const p of paths)
      unpack(p, data.q).forEach((q, i) => {
        const [u, v] = toFlat(fromUv(q[0], q[1]));
        if (i) g.lineTo(u * w, v * h);
        else g.moveTo(u * w, v * h);
      });
  };
  const line = (color: string, width: number) => {
    g.strokeStyle = color;
    g.lineWidth = (w * width) / 1000;
    g.stroke();
  };
  g.fillStyle = "#061225";
  g.fillRect(0, 0, w, h);
  g.lineJoin = "round";
  trace(data.land.flat());
  g.fillStyle = "#131c3a";
  g.fill("evenodd");
  line("#2bb7e6", 1.6);
  trace(data.water.flat());
  g.fillStyle = "#0f6aa3";
  g.fill("evenodd");
  for (const r of data.roads) {
    trace(r.p);
    line(ROAD_COLOR, r.k === "S" ? 1.3 : 2.4);
  }
  for (const [c, miles, color] of [[marks.base, marks.radiusMiles, "#7cc4ff"], [marks.curb, marks.curbMiles, CURB_COLOR]] as const) {
    const [u, v] = toFlat(c);
    g.beginPath();
    g.ellipse(u * w, v * h, (miles / MI_LAT / COS / (FLAT.east - FLAT.west)) * w, (miles / MI_LAT / (FLAT.north - FLAT.south)) * h, 0, 0, Math.PI * 2);
    line(color, 2.6);
  }
}

export interface MapMarks {
  base: LatLng;
  curb: LatLng;
  radiusMiles: number;
  curbMiles: number;
}

export function createMapScene(canvas: HTMLCanvasElement, data: MapData, marks: MapMarks, opts: { small: boolean; still: boolean; onView: () => void }) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, Math.max(1.5, devicePixelRatio || 1)));
  const scene = new T.Scene();
  scene.background = new T.Color(0x050914);
  scene.fog = new T.Fog(0x050914, 11, 24);
  const camera = new T.PerspectiveCamera(38, 1, 0.05, 60);
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);

  const at = (u: number, v: number, lift = 0) => new T.Vector3((u - 0.5) * WX, SLAB + lift, (v - 0.5) * WZ);
  const place = (p: LatLng, lift = 0) => at(...toUv(p), lift);

  /*
   * Everything flat lies on one level and is stacked by draw order, not by height, so it cannot
   * flicker however far out the camera goes.
   */
  const shapes = (list: number[][][]) =>
    list.map((rings) => {
      const [out, ...holes] = rings.map((ring) => unpack(ring, data.q).map(([u, v]) => new T.Vector2((u - 0.5) * WX, (0.5 - v) * WZ)));
      const shape = new T.Shape(out);
      shape.holes = holes.map((h) => new T.Path(h));
      return shape;
    });
  const slabGeo = own(new T.ExtrudeGeometry(shapes(data.land), { depth: SLAB, bevelEnabled: false, curveSegments: 1 }).rotateX(-Math.PI / 2));
  scene.add(new T.Mesh(slabGeo, [own(new T.MeshBasicMaterial({ color: 0x141d3d })), own(new T.MeshBasicMaterial({ color: 0x0d5f93 }))]));
  const lakes = new T.Mesh(own(new T.ShapeGeometry(shapes(data.water), 1).rotateX(-Math.PI / 2)), own(new T.MeshBasicMaterial({ color: 0x1173b0, transparent: true, depthTest: false })));
  lakes.position.y = SLAB;
  lakes.renderOrder = 1;
  scene.add(lakes);

  const mats: LineMaterial[] = [];
  /** Draws paths as lines of a fixed width in pixels. */
  let layer = 2;
  const drape = (paths: [number, number][][], color: string, width: number, opacity: number) => {
    const seg: number[] = [];
    for (const p of paths) {
      for (let i = 1; i < p.length; i++) seg.push(...at(...p[i - 1]).toArray(), ...at(...p[i]).toArray());
    }
    if (!seg.length) return null;
    const g = own(new LineSegmentsGeometry().setPositions(seg));
    const m = own(new LineMaterial({ color, linewidth: width, transparent: true, opacity, depthTest: false, depthWrite: false, fog: true }));
    mats.push(m);
    const mesh = new LineSegments2(g, m);
    mesh.renderOrder = layer++;
    scene.add(mesh);
    return mesh;
  };
  const open = (paths: number[][]) => paths.map((p) => unpack(p, data.q));
  drape(open(data.land.flat()), "#2bb7e6", 1.5, 0.85);
  drape(data.rivers.flatMap((r) => open(r.p)), "#2f9fff", 1.4, 0.75);
  for (const k of ["S", "U", "I"] as const) {
    const paths = data.roads.filter((r) => r.k === k).flatMap((r) => open(r.p));
    if (k !== "S") drape(paths, ROAD_COLOR, 7, 0.14);
    drape(paths, ROAD_COLOR, k === "S" ? 1.3 : 2.4, k === "S" ? 0.55 : 1);
  }

  /* Rings, true to scale. */
  const ring = (c: LatLng, miles: number) => {
    const [u, v] = toUv(c);
    return Array.from({ length: 181 }, (_, i): [number, number] => {
      const a = (i / 180) * Math.PI * 2;
      return [u + (Math.cos(a) * miles) / UNIT_MI / WX, v + (Math.sin(a) * miles) / UNIT_MI / WZ];
    });
  };
  drape([ring(marks.base, marks.radiusMiles)], "#4aa8ff", 9, 0.2);
  drape([ring(marks.base, marks.radiusMiles)], "#7cc4ff", 2.4, 1);
  drape([ring(marks.curb, marks.curbMiles)], CURB_COLOR, 2.4, 1);
  /* The drop-off circle is filled, since inside it there is a cheaper way to do this. */
  const drop = own(new T.MeshBasicMaterial({ color: CURB_COLOR, transparent: true, opacity: 0.17, blending: T.AdditiveBlending, depthTest: false }));
  const patch = new T.Mesh(own(new T.CircleGeometry(marks.curbMiles / UNIT_MI, 72).rotateX(-Math.PI / 2)), drop);
  patch.position.copy(place(marks.curb));
  patch.renderOrder = layer++;
  scene.add(patch);
  const home = place(marks.base);
  const glow = own(new T.MeshBasicMaterial({ color: 0x4aa8ff, transparent: true, opacity: 0.13, depthWrite: false, depthTest: false }));
  const wave = new T.Mesh(own(new T.RingGeometry(0.965, 1, 96).rotateX(-Math.PI / 2)), glow);
  wave.position.copy(home);
  wave.renderOrder = layer++;
  scene.add(wave);

  const beam = (color: number, tall: number, wide: number) => {
    const m = own(new T.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide, fog: false }));
    const g = own(new T.CylinderGeometry(wide * 0.25, wide, tall, 20, 1, true).translate(0, tall / 2, 0));
    const o = new T.Mesh(g, m);
    scene.add(o);
    return { o, m };
  };
  const mast = beam(0x4aa8ff, 0.9, 0.045).o;
  mast.position.copy(home);
  const gem = new T.Mesh(own(new T.OctahedronGeometry(0.075)), own(new T.MeshBasicMaterial({ color: 0xbfe2ff, fog: false })));
  gem.position.copy(home);
  scene.add(gem);
  /* The point somebody asked about, and the trip to it. */
  const trip = new T.Group();
  scene.add(trip);
  let tripParts: { dispose(): void }[] = [];
  let tripBorn = 0;
  let tube: T.Mesh<T.TubeGeometry> | null = null;
  const inside = (p: LatLng) => {
    const [u, v] = toUv(p);
    return { u: Math.min(0.995, Math.max(0.005, u)), v: Math.min(0.995, Math.max(0.005, v)) };
  };

  /* Camera: what it looks at, how far away, turned and tilted. */
  const FAR = 92;
  const aim = { x: home.x, z: home.z, r: 7.4, yaw: 0, tilt: 0.86 };
  const now = { ...aim, r: 11, tilt: 0.5 };
  let shape = 1;
  /** Grows what stands on the map as the camera backs off, so it never shrinks to nothing. */
  let look = 1;
  const spot = new T.Vector3();
  let changed = true;
  const clampAim = () => {
    aim.r = Math.min(FAR, Math.max(2.4, aim.r));
    aim.x = Math.min(WX * 0.5, Math.max(-WX * 0.5, aim.x));
    aim.z = Math.min(WZ * 0.5, Math.max(-WZ * 0.5, aim.z));
    aim.tilt = Math.min(1.5, Math.max(0.5, aim.tilt));
  };
  /* The graphics card gets ready in the background, so the page does not stop for the first picture. */
  let warm = false;
  const setCamera = () => {
    const r = now.r * shape;
    look = Math.max(1, (now.r / 7.4) ** 0.72);
    mast.scale.setScalar(look);
    gem.scale.setScalar(look);
    camera.near = r * 0.02;
    camera.far = r * 4;
    camera.updateProjectionMatrix();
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
  /** The camera is on its way somewhere. */
  let gliding = false;
  const draw = (t: number) => {
    raf = 0;
    if (!warm || !seen || document.hidden) return;
    /* Left alone, only a slow ring moves: half speed looks the same and costs half. */
    if (!changed && !gliding && t - last < 30) {
      raf = requestAnimationFrame(draw);
      return;
    }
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
    /* Closer than half a pixel is there. */
    gliding = moving > now.r * 0.0004;
    if (!gliding) Object.assign(now, aim);
    if (moving > 0 || changed) {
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
    gem.position.y = home.y + (0.5 + Math.sin(clock * 2) * 0.03) * look;
    if (tube) {
      const grown = opts.still ? 1 : Math.min(1, (clock - tripBorn) / 0.8);
      const count = tube.geometry.index!.count;
      tube.geometry.setDrawRange(0, Math.floor((count * (1 - (1 - grown) ** 3)) / 36) * 36);
    }
    renderer.render(scene, camera);
    if (!opts.still || gliding) raf = requestAnimationFrame(draw);
  };
  const wake = () => {
    if (raf || !warm || !seen) return;
    last = performance.now();
    gliding = true;
    raf = requestAnimationFrame(draw);
  };
  const onShow = () => wake();
  document.addEventListener("visibilitychange", onShow);

  const ray = new T.Raycaster();
  const top = new T.Plane(new T.Vector3(0, 1, 0), -SLAB);
  const ready = renderer
    .compileAsync(scene, camera)
    .catch(() => undefined)
    .then(() => {
      warm = true;
      wake();
    });
  return {
    /** Settles once the first picture can be drawn without holding up the page. */
    ready,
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
      const v = place(p, lift * look).project(camera);
      return v.z > 1 || v.z < -1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
    },
    pick(x: number, y: number): LatLng | null {
      ray.setFromCamera(new T.Vector2(x * 2 - 1, 1 - y * 2), camera);
      const hit = ray.ray.intersectPlane(top, spot);
      if (!hit) return null;
      const [u, v] = [hit.x / WX + 0.5, hit.z / WZ + 0.5];
      return u < 0 || u > 1 || v < 0 || v > 1 ? null : fromUv(u, v);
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
      Object.assign(aim, wide ? { x: 0, z: 1, r: FAR, yaw: 0, tilt: 1.12 } : { x: home.x, z: home.z, r: 7.4, yaw: 0, tilt: 0.86 });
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
      tube = null;
      if (to) {
        const { u, v } = inside(to);
        const end = at(u, v);
        const far = home.distanceTo(end);
        const big = Math.max(1, (far / 4) ** 0.72);
        const arc = new T.QuadraticBezierCurve3(home.clone(), home.clone().lerp(end, 0.5).setY(0.35 + far * 0.34), end);
        const keep = <O extends { dispose(): void }>(o: O): O => (tripParts.push(o), o);
        const m = keep(new T.MeshBasicMaterial({ color, fog: false }));
        tube = new T.Mesh(keep(new T.TubeGeometry(arc, 60, 0.014 * big, 6)), m);
        const pin = new T.Mesh(keep(new T.ConeGeometry(0.06, 0.18, 20).rotateX(Math.PI).translate(0, 0.09, 0)), m);
        const ball = new T.Mesh(keep(new T.SphereGeometry(0.062, 20, 14).translate(0, 0.2, 0)), m);
        const eye = new T.Mesh(keep(new T.SphereGeometry(0.03, 14, 10).translate(0, 0.22, 0.045)), keep(new T.MeshBasicMaterial({ color: 0xffffff, fog: false })));
        pin.position.copy(end);
        ball.position.copy(end);
        eye.position.copy(end);
        for (const o of [pin, ball, eye]) o.scale.setScalar(big);
        trip.add(tube, pin, ball, eye);
        tripBorn = clock;
        /* Both ends in frame. */
        Object.assign(aim, { x: (home.x + end.x) / 2, z: (home.z + end.z) / 2, r: Math.max(5, Math.min(FAR, far * 1.9 + 2.6)) });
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
