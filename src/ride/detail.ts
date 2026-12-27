import type * as THREE from "three";

type Three = typeof import("three");

/** Low detail for phones and small machines, high for computers. Players can pick for themselves. */
export type DetailMode = "auto" | "low" | "high";
const KEY = "amp.ride.detail";
export function readDetail(): DetailMode {
  try {
    const v = localStorage.getItem(KEY);
    return v === "low" || v === "high" ? v : "auto";
  } catch {
    return "auto";
  }
}
export function keepDetail(mode: DetailMode): void {
  try {
    localStorage.setItem(KEY, mode);
  } catch {
    /* Private mode: it lasts for this ride. */
  }
}
/** The most pictures a second the ride draws. 0 is no limit: as many as the screen shows. */
export const FPS_LIMITS = [30, 45, 60, 90, 120, 0] as const;
const FPS_KEY = "amp.ride.fpsLimit";
export function readFpsLimit(): number {
  try {
    const v = Number(localStorage.getItem(FPS_KEY));
    return FPS_LIMITS.some((n) => n === v) ? v : 0;
  } catch {
    return 0;
  }
}
export function keepFpsLimit(limit: number): void {
  try {
    localStorage.setItem(FPS_KEY, String(limit));
  } catch {
    /* Private mode: it lasts for this ride. */
  }
}
/**
 * Says when the next picture is due. A screen's own beat wobbles a little, so one that comes 2 ms
 * early still counts, or a 60 limit on a 60 Hz screen would drop every other picture.
 */
export function createPacer(): (now: number, limit: number) => boolean {
  let due = 0;
  return (now, limit) => {
    if (!limit) return true;
    if (now < due - 2) return false;
    due = Math.max(due + 1000 / limit, now + 500 / limit);
    return true;
  };
}
export function autoDetail(): "low" | "high" {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8;
  return matchMedia("(pointer: coarse)").matches || memory < 4 || (navigator.hardwareConcurrency || 8) < 4 ? "low" : "high";
}
export const isLow = (): boolean => (readDetail() === "auto" ? autoDetail() : readDetail()) === "low";

/** Past this many meters the grain has faded out and costs next to nothing. */
const NEAR = 9;
const FAR = 46;

/** One small tile that wraps: fine grit, pebbles and a few hairline cracks. */
function grainTile(T: Three): THREE.CanvasTexture {
  const n = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = n;
  const g = cv.getContext("2d")!;
  let seed = 9187;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "#808080";
  g.fillRect(0, 0, n, n);
  /* Drawn nine times over so nothing is cut off at the edges. */
  const everywhere = (draw: () => void) => {
    for (const x of [-n, 0, n]) for (const y of [-n, 0, n]) (g.save(), g.translate(x, y), draw(), g.restore());
  };
  for (let i = 0; i < 1500; i++) {
    const [x, y, r, up] = [rand() * n, rand() * n, 0.6 + rand() ** 3 * 3.4, rand() < 0.5];
    const dab = () => {
      g.fillStyle = up ? "rgba(255,255,255,.2)" : "rgba(0,0,0,.24)";
      g.beginPath();
      g.ellipse(x, y, r, r * 0.75, i, 0, 7);
      g.fill();
    };
    if (x < 5 || y < 5 || x > n - 5 || y > n - 5) everywhere(dab);
    else dab();
  }
  g.strokeStyle = "rgba(0,0,0,.3)";
  g.lineWidth = 0.9;
  for (let i = 0; i < 5; i++) {
    const line: [number, number][] = [[rand() * n, rand() * n]];
    for (let k = 0; k < 9; k++) line.push([line[k][0] + (rand() - 0.4) * 26, line[k][1] + (rand() - 0.5) * 26]);
    everywhere(() => {
      g.beginPath();
      line.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.stroke();
    });
  }
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Meters to a side of the squares a map-sized mesh is sorted into. */
const CELL = 32;
/** Anything reaching this high still shows on the skyline through the fog. */
const TALL = 12;

/**
 * Streets and buildings are joined into a few map-sized meshes, which is quick to ask for but draws the
 * whole town every time. This sorts one mesh's triangles by square once, at load. After that only
 * the squares the fog lets through are listed for drawing. Nothing is loaded or thrown away on the way.
 */
function createReach(T: Three, geo: THREE.BufferGeometry, m: THREE.Matrix4) {
  const pos = geo.getAttribute("position");
  const count = geo.index ? geo.index.count : pos.count;
  const from = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : Uint32Array.from({ length: count }, (_, k) => k);
  const cells = new Map<string, { x: number; z: number; list: number[] }>();
  const always: number[] = [];
  const v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  for (let k = 0; k < count; k += 3) {
    for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(pos, from[k + c]).applyMatrix4(m);
    const x = (v[0].x + v[1].x + v[2].x) / 3;
    const z = (v[0].z + v[1].z + v[2].z) / 3;
    const wide = Math.max(...v.map((q) => Math.hypot(q.x - x, q.z - z)));
    if (wide > CELL || Math.max(v[0].y, v[1].y, v[2].y) > TALL) {
      always.push(from[k], from[k + 1], from[k + 2]);
      continue;
    }
    const [i, j] = [Math.floor(x / CELL), Math.floor(z / CELL)];
    const key = `${i},${j}`;
    let cell = cells.get(key);
    if (!cell) cells.set(key, (cell = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, list: [] }));
    cell.list.push(from[k], from[k + 1], from[k + 2]);
  }
  const squares = [...cells.values()].map((c) => ({ ...c, list: Uint32Array.from(c.list) }));
  const index = new T.BufferAttribute(new Uint32Array(count), 1);
  index.setUsage(T.DynamicDrawUsage);
  /* Starts with everything listed, so nothing is ever missing before the first trim. */
  let full = always.length;
  (index.array as Uint32Array).set(always);
  for (const c of squares) {
    (index.array as Uint32Array).set(c.list, full);
    full += c.list.length;
  }
  geo.setIndex(index);
  return (x: number, z: number, reach: number): void => {
    const out = index.array as Uint32Array;
    let n = always.length;
    for (const c of squares) {
      /* The nearest corner of the square decides, and a triangle can hang over its edge. */
      if (Math.hypot(c.x - x, c.z - z) - CELL * 1.7 > reach) continue;
      out.set(c.list, n);
      n += c.list.length;
    }
    geo.setDrawRange(0, n);
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
  };
}

/**
 * The same for a crowd: one shape drawn at thousands of places, like trees, road dashes and lamp light.
 * The ones near enough are moved to the front of the list and only those are drawn.
 */
export function createCrowdReach(mesh: THREE.InstancedMesh) {
  const places = mesh.instanceMatrix.array as Float32Array;
  const inks = mesh.instanceColor?.array as Float32Array | undefined;
  const all = mesh.count;
  const keptPlaces = places.slice();
  const keptInks = inks?.slice();
  const near = ((mesh.material as THREE.Material).userData.near as number | undefined) ?? Infinity;
  const ball = mesh.geometry.boundingSphere!;
  const size = ball.center.length() + ball.radius;
  const wide = Float32Array.from({ length: all }, (_, i) => size * Math.max(...[0, 4, 8].map((c) => Math.hypot(...places.subarray(i * 16 + c, i * 16 + c + 3)))));
  /** Which one is drawn at each place in the list. */
  const order = Uint32Array.from({ length: all }, (_, i) => i);
  let shown = all;
  return (x: number, z: number, reach: number): void => {
    /* A tree knocked down since last time was changed in the list, so that is kept first. */
    for (let n = 0; n < shown; n++) keptPlaces.set(places.subarray(n * 16, n * 16 + 16), order[n] * 16);
    const far = Math.min(reach, near + 45);
    shown = 0;
    for (let i = 0; i < all; i++) {
      if (Math.hypot(keptPlaces[i * 16 + 12] - x, keptPlaces[i * 16 + 14] - z) - wide[i] > far) continue;
      places.set(keptPlaces.subarray(i * 16, i * 16 + 16), shown * 16);
      if (inks && keptInks) inks.set(keptInks.subarray(i * 3, i * 3 + 3), shown * 3);
      order[shown++] = i;
    }
    mesh.count = shown;
    for (const [list, step] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) {
      if (!list) continue;
      list.clearUpdateRanges();
      list.addUpdateRange(0, Math.max(1, shown) * step);
      list.needsUpdate = true;
    }
  };
}

type Drawn = THREE.Mesh & { isInstancedMesh?: boolean; instanceMatrix?: THREE.InstancedBufferAttribute; boundingSphere?: THREE.Sphere | null; computeBoundingSphere?: () => void };

/**
 * Two things for every map, worked out from the finished scene so no map has to know about them.
 *
 * Fine grain lies over roads, ground and walls, as strong as the player asks, only near the camera: one small shared
 * texture, fading to nothing by 46 meters. And on both settings, whatever has become too small on the
 * screen to matter is left out until the bike comes nearer.
 */
export function createDetail(T: Three, scene: THREE.Scene, low: boolean) {
  let tile: THREE.CanvasTexture | null = null;
  const strength = { value: 0 };
  /** Everything that can take the grain, for when it is switched on in the middle of a ride. */
  const rough = new Set<THREE.Material>();
  const grained = new WeakSet<THREE.Material>();
  const sorted = new WeakSet<THREE.BufferGeometry>();
  const looked = new WeakSet<object>();
  let still: { mesh: Drawn; x: number; y: number; z: number; r: number; on: boolean }[] = [];
  const wide: ((x: number, z: number, reach: number) => void)[] = [];
  let due: typeof wide = [];
  const doneAt = { x: Infinity, z: Infinity, reach: 0 };
  /** How far the fog lets anyone see. */
  const sight = () => (scene.fog && "far" in scene.fog ? (scene.fog as THREE.Fog).far + 12 : Infinity);
  /** Smaller than this share of its distance and nobody misses it. */
  const least = low ? 0.011 : 0.0055;

  const grain = (m: THREE.Material) => {
    rough.add(m);
    if (!tile || grained.has(m)) return;
    grained.add(m);
    const before = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, renderer) => {
      before.call(m, shader, renderer);
      if (!shader.fragmentShader.includes("#include <map_fragment>")) return;
      shader.uniforms.grainTile = { value: tile };
      shader.uniforms.grainStrength = strength;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vGrain; varying float vGrainFar;")
        .replace("#include <project_vertex>", "#include <project_vertex>\n{ vec4 gp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\ngp = instanceMatrix * gp;\n#endif\nvGrain = (modelMatrix * gp).xyz; vGrainFar = -mvPosition.z; }");
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform sampler2D grainTile; uniform float grainStrength; varying vec3 vGrain; varying float vGrainFar;")
        .replace(
          "#include <map_fragment>",
          `#include <map_fragment>
          if (vGrainFar < ${FAR.toFixed(1)}) {
            vec3 gn = abs(cross(dFdx(vGrain), dFdy(vGrain)));
            vec2 gu = gn.y >= max(gn.x, gn.z) ? vGrain.xz : gn.x > gn.z ? vGrain.zy : vGrain.xy;
            float gk = 1.0 - smoothstep(${NEAR.toFixed(1)}, ${FAR.toFixed(1)}, vGrainFar);
            float gd = textureLod(grainTile, gu * 0.62, vGrainFar * 0.11).r * 0.6 + textureLod(grainTile, gu.yx * 0.17, vGrainFar * 0.05).r * 0.4;
            diffuseColor.rgb *= 1.0 + (gd - 0.5) * grainStrength * gk;
            /* Close up, each pebble gets a lit side and a shaded side. */
            if (vGrainFar < 14.0) diffuseColor.rgb *= 1.0 + (textureLod(grainTile, gu * 0.62, vGrainFar * 0.11).r - textureLod(grainTile, gu * 0.62 + vec2(0.006, 0.008), vGrainFar * 0.11).r) * grainStrength * (1.0 - vGrainFar / 14.0);
          }`,
        );
    };
    m.customProgramCacheKey = () => `${key}|grain`;
    m.needsUpdate = true;
  };

  /** Look over whatever has been added since last time. Anything that moves is left alone. */
  const scan = (skip: (o: THREE.Object3D) => boolean): void => {
    still = still.filter((s) => {
      let top: THREE.Object3D = s.mesh;
      while (top.parent) top = top.parent;
      return top === scene;
    });
    const walk = (o: THREE.Object3D) => {
      if (skip(o)) return;
      const mesh = o as Drawn;
      if (mesh.isMesh && !looked.has(mesh)) {
        looked.add(mesh);
        const moving = mesh.isInstancedMesh && mesh.instanceMatrix!.usage === T.DynamicDrawUsage;
        const mat = mesh.material as THREE.Material | THREE.Material[];
        const plain = !Array.isArray(mat) && (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial === true;
        const lambert = !Array.isArray(mat) && (mat as THREE.MeshLambertMaterial).isMeshLambertMaterial === true;
        if (!moving && mesh.frustumCulled && mesh.geometry.attributes.position) {
          if (mesh.isInstancedMesh) mesh.computeBoundingSphere?.();
          else if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
          const ball = (mesh.isInstancedMesh ? mesh.boundingSphere : mesh.geometry.boundingSphere)!;
          mesh.updateWorldMatrix(true, false);
          const at = ball.center.clone().applyMatrix4(mesh.matrixWorld);
          const r = ball.radius * mesh.matrixWorld.getMaxScaleOnAxis();
          /* Big things that stand still get the grain. Small ones may be signs, cars or a bike. */
          if ((plain || lambert) && r > 14 && !(mat as THREE.Material).transparent && !(mat as THREE.Material).userData.noGrain) grain(mat as THREE.Material);
          if (!mesh.isInstancedMesh && r > 200 && (plain || lambert || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) && (mat as THREE.MeshLambertMaterial).fog && !mesh.geometry.groups.length && Number.isFinite(sight()) && mesh.geometry.drawRange.count === Infinity && !sorted.has(mesh.geometry)) {
            sorted.add(mesh.geometry);
            wide.push(createReach(T, mesh.geometry, mesh.matrixWorld));
            doneAt.x = Infinity;
          }
          /* What one object of a crowd measures decides, not how far the crowd spreads. */
          if (mesh.isInstancedMesh && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
          const crowd = mesh as unknown as THREE.InstancedMesh;
          if (mesh.isInstancedMesh && r > 200 && crowd.count > 40 && !Array.isArray(mat) && (mat as THREE.MeshBasicMaterial).fog && Number.isFinite(sight()) && !(mat as THREE.ShaderMaterial).isShaderMaterial) {
            wide.push(createCrowdReach(crowd));
            doneAt.x = Infinity;
          }
          if (Number.isFinite(r)) still.push({ mesh, x: at.x, y: at.y, z: at.z, r, on: true });
        }
      }
      for (const c of o.children) walk(c);
    };
    walk(scene);
  };

  return {
    scan,
    /** How strong the grain is. -1 follows the detail setting. */
    texture(k: number): void {
      const want = k < 0 ? (low ? 0 : 1.5) : k;
      if (want === strength.value) return;
      strength.value = want;
      if (tile || !want) return;
      tile = grainTile(T);
      for (const m of rough) grain(m);
    },
    /** Call every frame: relists a few meshes at a time once the bike has moved on. `all` does the lot. */
    reach(x: number, z: number, all = false): void {
      const far = sight();
      if (Math.hypot(x - doneAt.x, z - doneAt.z) > 20 || far !== doneAt.reach) {
        Object.assign(doneAt, { x, z, reach: far });
        due = [...wide];
      }
      /* 20 meters of moving and a second or so of waiting are inside this margin. */
      for (const list of due.splice(0, all ? due.length : 6)) list(x, z, far + 45);
    },
    /** Leave out what is too small to see from here. Layers are used so nobody else's `visible` is touched. */
    trim(eye: THREE.Vector3): void {
      for (const s of still) {
        const far = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) - s.r;
        const size = s.mesh.isInstancedMesh ? Math.min(s.r, s.mesh.geometry.boundingSphere!.radius) : s.r;
        /* Comes back a little earlier than it goes, so nothing flickers at the edge. */
        const on = far <= 0 || size / far > least * (s.on ? 0.88 : 1);
        if (on === s.on) continue;
        s.on = on;
        if (on) s.mesh.layers.enable(0);
        else s.mesh.layers.disable(0);
      }
    },
    left: () => still.filter((s) => !s.on).length,
    dispose: () => tile?.dispose(),
  };
}
