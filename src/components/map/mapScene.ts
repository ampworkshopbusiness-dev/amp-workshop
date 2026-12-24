/**
 * California in 3D: real shorelines, lakes, rivers and highways on a flat, glowing slab.
 *
 * The shapes come from `public/map/`, which scripts/geo/build_map.py makes from US Census data.
 * There are no hills, by the owner's choice: they fought with the roads and the prices. Roads and
 * shores are real lines, not a picture, so they stay sharp at any zoom. The one thing standing up
 * is the ride game's city, grown into the valley beside San Jose. It carries no name, by the
 * owner's choice.
 */
import * as T from "three";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { MAP, PLAY_SPOTS, type LatLng, type PlaySpot } from "../../data/geo";
import { CIRCUIT } from "../../ride/circuit/layout";
import { DIRT } from "../../ride/course/layout";
import type { Track } from "../../ride/course/track";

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
/** Two road colors, by the owner's choice: every highway is yellow, and what can be ridden in the game is green. */
const ROAD_COLOR = "#ffc53d";
const PLAY_COLOR = "#45ff7d";
/** The drop-off circle. Orange, so it never reads as a road. */
const CURB_COLOR = "#ff8a3d";

/** A made-up track's own lap, centered and scaled: a few hundred meters in the game, a couple of miles here. */
const lapShape = (track: Track, across: number): [number, number][] => {
  const p = Array.from({ length: 181 }, (_, i) => track.pointAt((i / 180) * track.LAP));
  const mid = (k: "x" | "z") => (Math.min(...p.map((q) => q[k])) + Math.max(...p.map((q) => q[k]))) / 2;
  const size = across / (Math.max(...p.map((q) => q.x)) - Math.min(...p.map((q) => q.x)));
  return p.map((q) => [(q.x - mid("x")) * size, (q.z - mid("z")) * size]);
};
const LAPS: Partial<Record<PlaySpot["map"], [number, number][]>> = { course: lapShape(DIRT, 0.19), circuit: lapShape(CIRCUIT, 0.21) };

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
  for (const { line: path } of PLAY_SPOTS) {
    if (!path) continue;
    g.beginPath();
    for (const q of path) g.lineTo(toFlat(q)[0] * w, toFlat(q)[1] * h);
    line(PLAY_COLOR, 4);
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
  /* The rides, over the roads they follow. The made-up tracks are the game's own laps, drawn large enough to see. */
  const lit = new Map<PlaySpot["map"], LineMaterial[]>();
  for (const s of PLAY_SPOTS) {
    const [u, v] = toUv(s.at);
    const path = s.line ? s.line.map(toUv) : LAPS[s.map]?.map(([x, z]): [number, number] => [u + x / WX, v + z / WZ]);
    if (path) lit.set(s.map, (s.line ? [drape([path], PLAY_COLOR, 12, 0.2), drape([path], PLAY_COLOR, 3, 1)] : [drape([path], PLAY_COLOR, 4, 0.14), drape([path], PLAY_COLOR, opts.small ? 1 : 1.3, 1)]).map((o) => o!.material as LineMaterial));
  }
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
  /* Headlights running along the freeways. */
  const lanes = data.roads
    .filter((r) => r.k !== "S")
    .flatMap((r) =>
      open(r.p).map((p) => {
        const pts = p.map((q) => at(...q));
        const run = [0];
        for (let i = 1; i < pts.length; i++) run.push(run[i - 1] + pts[i].distanceTo(pts[i - 1]));
        return { pts, run, long: run[run.length - 1], color: new T.Color(ROAD_COLOR).lerp(new T.Color("#fff"), 0.7), near: Math.min(...pts.map((q) => q.distanceTo(home))) < 4 };
      }),
    )
    .filter((l) => l.long > 0.5);
  const close = lanes.filter((l) => l.near);
  const town = PLAY_SPOTS.find((s) => s.map === "city")!;
  const city = valleyCity(own, place(town.at), data.roads.flatMap((r) => open(r.p).map((p) => p.map((q) => at(...q)))));
  scene.add(city.group);
  const cars = lanes.length
    ? Array.from({ length: opts.small ? 80 : 190 }, (_, i) => {
        const from = i % 3 && close.length ? close : lanes;
        const lane = from[(i * 7) % from.length];
        return { lane, d: ((i * 0.618) % 1) * lane.long, k: 0, dir: i % 2 ? 1 : -1 };
      })
    : [];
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
  const traffic = new T.Points(carGeo, own(new T.PointsMaterial({ size: 5 * renderer.getPixelRatio(), sizeAttenuation: false, map: own(new T.CanvasTexture(dot)), vertexColors: true, transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending })));
  traffic.frustumCulled = false;
  traffic.renderOrder = layer++;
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
    gem.position.y = home.y + (0.5 + Math.sin(clock * 2) * 0.03) * look;
    cars.forEach((c, i) => {
      const { pts, run, long } = c.lane;
      c.d = (c.d + dt * 0.22 * c.dir * look + long) % long;
      if (run[c.k] > c.d) c.k = 0;
      while (c.k < run.length - 2 && run[c.k + 1] < c.d) c.k++;
      spot.lerpVectors(pts[c.k], pts[c.k + 1], (c.d - run[c.k]) / (run[c.k + 1] - run[c.k] || 1)).toArray(carPos, i * 3);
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
  const top = new T.Plane(new T.Vector3(0, 1, 0), -SLAB);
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
    /** Brightens the ride being offered. */
    offer(map: PlaySpot["map"] | null) {
      for (const [id, [glow, line]] of lit) {
        glow.opacity = id === map ? 0.55 : 0.2;
        line.color.set(id === map ? "#d6ffe2" : PLAY_COLOR);
      }
      city.lift(map === "city");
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
        const big = Math.max(1, (far / 4) ** 0.72);
        arc = new T.QuadraticBezierCurve3(home.clone(), home.clone().lerp(end, 0.5).setY(0.35 + far * 0.34), end);
        const keep = <O extends { dispose(): void }>(o: O): O => (tripParts.push(o), o);
        const m = keep(new T.MeshBasicMaterial({ color, fog: false }));
        tube = new T.Mesh(keep(new T.TubeGeometry(arc, 60, 0.014 * big, 6)), m);
        runner = new T.Mesh(keep(new T.SphereGeometry(0.034, 12, 10)), keep(new T.MeshBasicMaterial({ color: 0xffffff, fog: false })));
        const pin = new T.Mesh(keep(new T.ConeGeometry(0.06, 0.18, 20).rotateX(Math.PI).translate(0, 0.09, 0)), m);
        const ball = new T.Mesh(keep(new T.SphereGeometry(0.062, 20, 14).translate(0, 0.2, 0)), m);
        const eye = new T.Mesh(keep(new T.SphereGeometry(0.03, 14, 10).translate(0, 0.22, 0.045)), runner.material);
        pin.position.copy(end);
        ball.position.copy(end);
        eye.position.copy(end);
        for (const o of [runner, pin, ball, eye]) o.scale.setScalar(big);
        trip.add(tube, runner, pin, ball, eye);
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

/**
 * The ride game's city, grown into the valley beside San Jose. It is tall in the middle and thins out
 * to scattered lights, the highways run through it, and it keeps the map's own scale and colors, so
 * nothing marks where it starts.
 */
function valleyCity(own: <O extends { dispose(): void }>(o: O) => O, center: T.Vector3, roads: T.Vector3[][]) {
  const group = new T.Group();
  group.position.copy(center);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  /* Every bit of road close enough to matter, seen from the middle of the city. */
  const near: [number, number, number, number][] = [];
  for (const p of roads)
    for (let i = 1; i < p.length; i++) {
      const [ax, az, bx, bz] = [p[i - 1].x - center.x, p[i - 1].z - center.z, p[i].x - center.x, p[i].z - center.z];
      if (Math.min(Math.hypot(ax, az), Math.hypot(bx, bz)) < 1.4) near.push([ax, az, bx, bz]);
    }
  const toRoad = (x: number, z: number) =>
    near.reduce((least, [ax, az, bx, bz]) => {
      const [dx, dz] = [bx - ax, bz - az];
      const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
      return Math.min(least, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }, 9);

  /* Blocks follow the valley's own slant. */
  const [cos, sin] = [Math.cos(0.6), Math.sin(0.6)];
  const lots: { x: number; z: number; w: number; d: number; h: number; c: number }[] = [];
  for (let i = -13; i <= 13; i++)
    for (let j = -9; j <= 9; j++) {
      const [a, b] = [(i + (rnd() - 0.5) * 0.3) * 0.06, (j + (rnd() - 0.5) * 0.3) * 0.06];
      const mid = Math.exp(-((a / 0.4) ** 2) - (b / 0.27) ** 2);
      const [keep, tall, wide, deep, c] = [rnd(), rnd(), rnd(), rnd(), rnd()];
      if (keep > mid * 1.5) continue;
      const [x, z, w, d] = [a * cos - b * sin, a * sin + b * cos, 0.024 + wide * 0.018, 0.024 + deep * 0.018];
      if (toRoad(x, z) < 0.026 + Math.max(w, d) / 2) continue;
      lots.push({ x, z, w, d, h: 0.018 + 0.07 * mid + 0.72 * mid ** 2 * tall ** 1.5, c: Math.floor(c * 4) });
    }

  /* One picture of lit windows for every building. Its foot is the color of the land. */
  const pic = document.createElement("canvas");
  pic.width = 32;
  pic.height = 96;
  const g = pic.getContext("2d")!;
  const wall = g.createLinearGradient(0, 0, 0, 96);
  wall.addColorStop(0, "#2c3d86");
  wall.addColorStop(1, "#141d3d");
  g.fillStyle = wall;
  g.fillRect(0, 0, 32, 96);
  for (let y = 4; y < 88; y += 6)
    for (let x = 3; x < 30; x += 7) {
      const k = (x * 13 + y * 7) % 11;
      g.globalAlpha = 1 - (y / 96) * 0.4;
      g.fillStyle = k < 4 ? "#ffe0a0" : k < 7 ? "#8fe4ff" : "#33468f";
      g.fillRect(x, y, 4, 3);
    }
  const windows = own(new T.CanvasTexture(pic));
  windows.colorSpace = T.SRGBColorSpace;
  /* Two walls in shade, so a block reads as a block. */
  const shaded = (roof: number) => {
    const box = own(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
    const tone = [0.6, 0.6, roof, roof, 1, 1];
    box.setAttribute("color", new T.Float32BufferAttribute(tone.flatMap((v) => Array(12).fill(v) as number[]), 3));
    return box;
  };
  const m = new T.Matrix4();
  const turn = new T.Matrix4().makeRotationY(-0.6);
  const blocks = own(new T.InstancedMesh(shaded(0.5), own(new T.MeshBasicMaterial({ map: windows, vertexColors: true, transparent: true })), lots.length));
  lots.forEach((l, i) => blocks.setMatrixAt(i, m.makeScale(l.w, l.h, l.d).premultiply(turn).setPosition(l.x, 0, l.z)));
  /* Only the tallest carry neon. */
  const high = lots.filter((l) => l.h > 0.13);
  const trims = own(new T.InstancedMesh(shaded(1), own(new T.MeshBasicMaterial({ transparent: true, opacity: 0.85 })), high.length));
  const neon = ["#ff4fa3", "#8f7bff", "#4aa8ff", "#35f0ff"].map((c) => new T.Color(c));
  high.forEach((l, i) => {
    trims.setMatrixAt(i, m.makeScale(l.w * 1.14, 0.012, l.d * 1.14).premultiply(turn).setPosition(l.x, l.h, l.z));
    trims.setColorAt(i, neon[l.c]);
  });

  const round = (stops: [number, string][]) => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 128;
    const q = cv.getContext("2d")!;
    const f = q.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [k, c] of stops) f.addColorStop(k, c);
    q.fillStyle = f;
    q.fillRect(0, 0, 128, 128);
    return own(new T.CanvasTexture(cv));
  };
  /* Light spilling over the ground, under the roads. */
  const spill = new T.Mesh(
    own(new T.PlaneGeometry(2.5, 1.9).rotateX(-Math.PI / 2).rotateY(-0.6)),
    own(new T.MeshBasicMaterial({ map: round([[0, "rgba(214,112,255,.62)"], [0.3, "rgba(112,104,245,.34)"], [1, "rgba(60,80,220,0)"]]), transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.72 })),
  );
  spill.renderOrder = 1.5;

  /* Past the last buildings only the street lights go on, fewer and fewer. */
  const at: number[] = [];
  const ink: number[] = [];
  const tint = new T.Color();
  while (at.length < 330 * 3) {
    const [r, a] = [0.12 + Math.sqrt(-Math.log(1 - rnd() * 0.98)) * 0.36, rnd() * Math.PI * 2];
    const [p, q] = [Math.cos(a) * r * 1.25, Math.sin(a) * r * 0.85];
    at.push(p * cos - q * sin, 0.004, p * sin + q * cos);
    tint.set(["#ffd58a", "#ffd58a", "#8fdcff", "#b7a6ff"][Math.floor(rnd() * 4)]).multiplyScalar(Math.max(0.12, 0.8 - r * 0.62));
    ink.push(tint.r, tint.g, tint.b);
  }
  const dots = own(new T.BufferGeometry());
  dots.setAttribute("position", new T.Float32BufferAttribute(at, 3));
  dots.setAttribute("color", new T.Float32BufferAttribute(ink, 3));
  const lights = new T.Points(dots, own(new T.PointsMaterial({ size: 0.024, map: round([[0, "#fff"], [0.4, "rgba(255,255,255,.7)"], [1, "rgba(255,255,255,0)"]]), vertexColors: true, transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending })));
  lights.renderOrder = 58;
  blocks.renderOrder = 60;
  trims.renderOrder = 61;
  group.add(spill, lights, blocks, trims);
  return {
    group,
    lift(on: boolean) {
      spill.material.opacity = on ? 1 : 0.72;
    },
  };
}
