import type * as THREE from "three";

type Three = typeof import("three");

/** Low detail for phones and small machines, high for computers. Players can pick for themselves; ultra is never automatic. */
export const DETAILS = ["low", "medium", "high", "ultra"] as const;
export type Detail = (typeof DETAILS)[number];
export type DetailMode = "auto" | Detail;
const KEY = "amp.ride.detail";
export function readDetail(): DetailMode {
  try {
    const v = localStorage.getItem(KEY);
    return DETAILS.find((d) => d === v) ?? "auto";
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
/** Pictures a second each level aims for. It gives up sharpness and shade to get there. */
export const FPS_GOALS: Record<Detail, number> = { low: 150, medium: 120, high: 90, ultra: 60 };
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
export const detailNow = (): Detail => {
  const mode = readDetail();
  return mode === "auto" ? autoDetail() : mode;
};
export const isLow = (): boolean => detailNow() === "low";
/** Trees and rocks against the usual number. */
export const plenty = (): number => ({ low: 1, medium: 0.6, high: 1, ultra: 1.7 })[detailNow()];

/** How much further everything is drawn and the fog lies back, against the usual. */
export const further = (): number => (detailNow() === "ultra" ? 1.5 : 1);

/** Send only the part of a moving crowd that is drawn: the whole list goes every frame otherwise. */
export function sendDrawn(mesh: THREE.InstancedMesh): void {
  for (const [list, step] of [[mesh.instanceMatrix, 16], [mesh.instanceColor, 3]] as const) {
    if (!list || !mesh.count) continue;
    list.clearUpdateRanges();
    list.addUpdateRange(0, mesh.count * step);
    list.needsUpdate = true;
  }
}

/** Past this many meters the grain has faded out and costs next to nothing. */
const NEAR = 9;
const FAR = 46;

/** One small tile that wraps: fine grit, pebbles and a few hairline cracks. `k` is how many times sharper it is drawn. */
function grainTile(T: Three, k = 1): THREE.CanvasTexture {
  const n = 256;
  const cv = document.createElement("canvas");
  cv.width = cv.height = n * k;
  const g = cv.getContext("2d")!;
  g.scale(k, k);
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
  /* The extra dots go into stones and grit too small for the plain tile to hold. */
  if (k > 1)
    for (let i = 0; i < 16000; i++) {
      const [x, y, r] = [rand() * n, rand() * n, 0.18 + rand() ** 2 * 0.75];
      const up = rand() < 0.5;
      g.fillStyle = up ? "rgba(255,255,255,.34)" : "rgba(0,0,0,.36)";
      g.beginPath();
      g.ellipse(x, y, r, r * 0.7, i, 0, 7);
      g.fill();
    }
  const t = new T.CanvasTexture(cv);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = k > 1 ? 16 : 4;
  return t;
}

/** How far ultra's grain reaches, in meters, and how far its bumps do. */
const FINE_FAR = 420;
const BUMP_FAR = 30;
/**
 * Ultra lays the grain on at three sizes, down to single grains of sand, and carries on out to the hills. The
 * slopes are worked out before the distance test, because the card can't work them out inside one.
 */
const FINE_COLOR = `#include <map_fragment>
  vec3 gdx = dFdx(vGrain); vec3 gdy = dFdy(vGrain);
  vec3 gn = abs(cross(gdx, gdy));
  int gAxis = gn.y >= max(gn.x, gn.z) ? 1 : gn.x > gn.z ? 0 : 2;
  vec2 gu = gAxis == 1 ? vGrain.xz : gAxis == 0 ? vGrain.zy : vGrain.xy;
  vec2 gux = gAxis == 1 ? gdx.xz : gAxis == 0 ? gdx.zy : gdx.xy;
  vec2 guy = gAxis == 1 ? gdy.xz : gAxis == 0 ? gdy.zy : gdy.xy;
  if (vGrainFar < ${FINE_FAR.toFixed(1)}) {
    float gk = 1.0 - smoothstep(${(NEAR * 2).toFixed(1)}, ${FINE_FAR.toFixed(1)}, vGrainFar);
    float gd = textureGrad(grainTile, gu * 0.62, gux * 0.62, guy * 0.62).r * 0.5 + textureGrad(grainTile, gu.yx * 0.17, gux.yx * 0.17, guy.yx * 0.17).r * 0.3 + textureGrad(grainTile, gu * 2.1 + 0.37, gux * 2.1, guy * 2.1).r * 0.2;
    diffuseColor.rgb *= 1.0 + (gd - 0.5) * grainStrength * 1.25 * gk;
    /* Stones blur to nothing far off, so patches meters across take over there. */
    float gw1 = textureGrad(grainTile, gu * 0.041, gux * 0.041, guy * 0.041).r + textureGrad(grainTile, gu.yx * 0.011, gux.yx * 0.011, guy.yx * 0.011).r - 1.0;
    diffuseColor.rgb *= 1.0 + gw1 * grainStrength * 0.8 * smoothstep(12.0, 60.0, vGrainFar) * gk;
  }`;
/** And it tips the surface at every stone, so sun, lamps and the headlight catch each one. */
const FINE_BUMPS = `#include <normal_fragment_maps>
  if (vGrainFar < ${BUMP_FAR.toFixed(1)}) {
    vec2 ge = vec2(0.0045, 0.0);
    #define GRAIN_H(o) (textureGrad(grainTile, (gu + (o)) * 0.62, gux * 0.62, guy * 0.62).r + 0.35 * textureGrad(grainTile, (gu + (o)) * 2.1 + 0.37, gux * 2.1, guy * 2.1).r)
    float gh = GRAIN_H(vec2(0.0));
    vec2 gs = vec2(GRAIN_H(ge.xy) - gh, GRAIN_H(ge.yx) - gh);
    vec3 gw = gAxis == 1 ? vec3(gs.x, 0.0, gs.y) : gAxis == 0 ? vec3(0.0, gs.y, gs.x) : vec3(gs, 0.0);
    normal = normalize(normal - (viewMatrix * vec4(gw, 0.0)).xyz * grainStrength * 0.8 * (1.0 - smoothstep(8.0, ${BUMP_FAR.toFixed(1)}, vGrainFar)));
  }`;

/** Meters to a side of the tiles a map-sized crowd or mesh is cut into. */
const TILE = 256;
/** And of the strips a mesh tile is sorted in, west to east. */
const STRIP = 32;
/** Meters from north to south in one piece of a cut mesh. */
const BAND = 512;
/** Corners in a mesh before it is worth cutting. Below this an extra draw costs more than the triangles it saves. */
const WORTH = 24000;
/** Anything reaching this high still shows on the skyline through the fog. */
const TALL = 12;

const sorted = (add: (put: (key: string, item: number) => void) => void): number[][] => {
  const tiles = new Map<string, number[]>();
  add((key, item) => {
    const list = tiles.get(key);
    if (list) list.push(item);
    else tiles.set(key, [item]);
  });
  return [...tiles.values()];
};
const tileOf = (x: number, z: number) => `${Math.floor(x / TILE)},${Math.floor(z / TILE)}`;
/** Leaves a mesh with nothing of its own out of the picture. What hangs from it still shows. */
const empty = (mesh: THREE.Mesh) => {
  mesh.userData.empty = true;
  mesh.layers.disableAll();
};
const dress = <M extends THREE.Mesh>(part: M, from: THREE.Mesh): M => {
  part.castShadow = from.castShadow;
  part.receiveShadow = from.receiveShadow;
  part.renderOrder = from.renderOrder;
  part.layers.mask = from.layers.mask;
  Object.assign(part.userData, from.userData);
  part.matrixAutoUpdate = false;
  from.add(part);
  return part;
};

/** Where each strip of a mesh starts in its list, and the first strip's number. */
interface Strips {
  first: number;
  starts: number[];
}

/**
 * Streets and buildings are joined into a few map-sized meshes, which draws the whole town every time.
 * This cuts one into bands from north to south at load, each sorted from west to east. Bands out of
 * view are skipped, and of the rest only the strips the fog lets through are drawn. Every list goes
 * to the graphics card once: sending them again during a ride makes the card wait, which is felt as a
 * stutter every few meters. The tall and the very wide pieces stay in the mesh itself.
 */
function cutMesh(T: Three, mesh: THREE.Mesh): { part: THREE.Mesh; strips: Strips }[] {
  const geo = mesh.geometry;
  const pos = geo.getAttribute("position");
  const count = geo.index ? geo.index.count : pos.count;
  const from = geo.index ? Uint32Array.from(geo.index.array as ArrayLike<number>) : Uint32Array.from({ length: count }, (_, k) => k);
  const always: number[] = [];
  const strip = new Int16Array(count / 3);
  const v = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const tiles = sorted((put) => {
    for (let k = 0; k < count; k += 3) {
      for (let c = 0; c < 3; c++) v[c].fromBufferAttribute(pos, from[k + c]).applyMatrix4(mesh.matrixWorld);
      const x = (v[0].x + v[1].x + v[2].x) / 3;
      const z = (v[0].z + v[1].z + v[2].z) / 3;
      const wide = Math.max(...v.map((q) => Math.hypot(q.x - x, q.z - z)));
      if (wide > STRIP || Math.max(v[0].y, v[1].y, v[2].y) > TALL) always.push(from[k], from[k + 1], from[k + 2]);
      else (put(String(Math.floor(z / BAND)), k), (strip[k / 3] = Math.floor(x / STRIP)));
    }
  });
  /* Mostly towers: the rest is too little to be worth more draws. */
  if (count - always.length < WORTH) return [];
  const parts = tiles.map((list) => {
    const part = new T.BufferGeometry();
    for (const [name, a] of Object.entries(geo.attributes)) part.setAttribute(name, a);
    list.sort((a, b) => strip[a / 3] - strip[b / 3]);
    const first = strip[list[0] / 3];
    const starts: number[] = [];
    list.forEach((k, n) => {
      while (starts.length <= strip[k / 3] - first) starts.push(n * 3);
    });
    starts.push(list.length * 3);
    const index = new Uint32Array(list.length * 3);
    list.forEach((k, n) => index.set(from.subarray(k, k + 3), n * 3));
    part.setIndex(new T.BufferAttribute(index, 1));
    const box = new T.Box3();
    for (const i of index) box.expandByPoint(v[0].fromBufferAttribute(pos, i));
    part.boundingBox = box;
    part.boundingSphere = box.getBoundingSphere(new T.Sphere());
    return { part: dress(new T.Mesh(part, mesh.material), mesh), strips: { first, starts } };
  });
  geo.setIndex(new T.BufferAttribute(Uint32Array.from(always), 1));
  if (!always.length) empty(mesh);
  return parts;
}

/** The same for a crowd: one shape drawn at thousands of places, like trees, road dashes and lamp light. */
export function cutCrowd(T: Three, mesh: THREE.InstancedMesh, key = tileOf): THREE.InstancedMesh[] {
  const m = new T.Matrix4();
  const c = new T.Color();
  const tiles = sorted((put) => {
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m);
      put(key(m.elements[12], m.elements[14]), i);
    }
  });
  const parts = tiles.map((list) => {
    const part = new T.InstancedMesh(mesh.geometry, mesh.material, list.length);
    list.forEach((i, n) => {
      mesh.getMatrixAt(i, m);
      part.setMatrixAt(n, m);
      if (!mesh.instanceColor) return;
      mesh.getColorAt(i, c);
      part.setColorAt(n, c);
    });
    part.computeBoundingSphere();
    return dress(part, mesh);
  });
  /* Nothing is left in it to draw, but its tiles hang from it. */
  mesh.count = 0;
  empty(mesh);
  mesh.addEventListener("dispose", () => parts.forEach((q) => q.dispose()));
  return parts;
}

type Drawn = THREE.Mesh & { isInstancedMesh?: boolean; instanceMatrix?: THREE.InstancedBufferAttribute; boundingSphere?: THREE.Sphere | null; computeBoundingSphere?: () => void };

/**
 * Two things for every map, worked out from the finished scene so no map has to know about them.
 *
 * Fine grain lies over roads, ground and walls, as strong as the player asks, only near the camera: one small shared
 * texture, fading to nothing by 46 meters. And on both settings, whatever has become too small on the
 * screen to matter is left out until the bike comes nearer.
 */
export function createDetail(T: Three, scene: THREE.Scene, level: Detail) {
  let tile: THREE.CanvasTexture | null = null;
  const strength = { value: 0 };
  /** Everything that can take the grain, for when it is switched on in the middle of a ride. */
  const rough = new Set<THREE.Material>();
  const grained = new WeakSet<THREE.Material>();
  const cut = new WeakSet<THREE.BufferGeometry>();
  const looked = new WeakSet<object>();
  let still: { mesh: Drawn; x: number; y: number; z: number; r: number; on: boolean; most: number; one?: number; strips?: Strips }[] = [];
  /** How far the fog lets anyone see. */
  const sight = () => (scene.fog && "far" in scene.fog ? (scene.fog as THREE.Fog).far + 12 : Infinity);
  /** Smaller than this share of its distance and nobody misses it. */
  const least = { low: 0.011, medium: 0.0085, high: 0.0055, ultra: 0.0016 }[level];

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
          level === "ultra" ? FINE_COLOR : `#include <map_fragment>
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
      if (level === "ultra") shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", FINE_BUMPS);
    };
    m.customProgramCacheKey = () => `${key}|grain`;
    m.needsUpdate = true;
  };

  /** Tiles go when the fog has closed over them, or past the distance their material asks for. */
  /** How big one of a crowd is. Where a shape is stretched to fit, like a plain box used as a wall, the biggest one decides. */
  const one = (mesh: THREE.InstancedMesh) => {
    const r = mesh.geometry.boundingSphere!.radius;
    if (!mesh.geometry.userData.stretched) return r;
    const m = new T.Matrix4();
    let most = 0;
    for (let i = 0; i < mesh.count; i++) mesh.getMatrixAt(i, m), (most = Math.max(most, m.getMaxScaleOnAxis()));
    return r * most;
  };
  const watch = (mesh: THREE.Mesh, strips?: Strips) => {
    const ball = ((mesh as THREE.InstancedMesh).isInstancedMesh ? (mesh as THREE.InstancedMesh).boundingSphere : mesh.geometry.boundingSphere)!;
    mesh.updateWorldMatrix(true, false);
    const at = ball.center.clone().applyMatrix4(mesh.matrixWorld);
    const most = (((mesh.material as THREE.Material).userData.near as number | undefined) ?? 1e5) * further();
    still.push({ mesh: mesh as Drawn, x: at.x, y: at.y, z: at.z, r: ball.radius * mesh.matrixWorld.getMaxScaleOnAxis(), on: true, most, strips, one: (mesh as THREE.InstancedMesh).isInstancedMesh ? one(mesh as THREE.InstancedMesh) : undefined });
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
          if (!mesh.isInstancedMesh && r > 200 && (plain || lambert || (mat as THREE.MeshBasicMaterial).isMeshBasicMaterial) && (mat as THREE.MeshLambertMaterial).fog && !mesh.geometry.groups.length && Number.isFinite(sight()) && mesh.geometry.drawRange.count === Infinity && !cut.has(mesh.geometry) && (mesh.geometry.index ?? mesh.geometry.attributes.position).count > WORTH) {
            cut.add(mesh.geometry);
            for (const { part, strips } of cutMesh(T, mesh)) looked.add(part), watch(part, strips);
          }
          /* What one object of a crowd measures decides, not how far the crowd spreads. */
          if (mesh.isInstancedMesh && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
          const crowd = mesh as unknown as THREE.InstancedMesh;
          if (mesh.isInstancedMesh && r > 200 && (crowd.count > 40 || crowd.count * (mesh.geometry.index ?? mesh.geometry.attributes.position).count > 9000) && !Array.isArray(mat) && (mat as THREE.MeshBasicMaterial).fog && Number.isFinite(sight()) && !(mat as THREE.ShaderMaterial).isShaderMaterial) {
            for (const part of cutCrowd(T, crowd)) looked.add(part), watch(part);
          } else if (Number.isFinite(r) && !mesh.userData.empty) still.push({ mesh, x: at.x, y: at.y, z: at.z, r, on: true, most: Infinity, one: mesh.isInstancedMesh ? one(mesh as unknown as THREE.InstancedMesh) : undefined });
        } else if (!moving && mesh.isInstancedMesh && mesh.parent?.name === "ranges") {
          /* The far mountains stand in a ring around the rider, so most of their trees are out of view. */
          for (const part of cutCrowd(T, mesh as unknown as THREE.InstancedMesh, (x, z) => String(Math.floor((Math.atan2(z, x) / Math.PI) * 4)))) looked.add(part);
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
      const want = k < 0 ? { low: 0, medium: 1, high: 1.5, ultra: 2 }[level] : k;
      if (want === strength.value) return;
      strength.value = want;
      if (tile || !want) return;
      tile = grainTile(T, level === "ultra" ? 4 : 1);
      for (const m of rough) grain(m);
    },
    /** Leave out what is too small to see from here. Layers are used so nobody else's `visible` is touched. */
    trim(eye: THREE.Vector3): void {
      const fog = sight();
      for (const s of still) {
        const far = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z) - s.r;
        const size = Math.min(s.r, s.one ?? s.r);
        /* Comes back a little earlier than it goes, so nothing flickers at the edge. */
        const on = far <= 0 || (size / far > least * (s.on ? 0.88 : 1) && (s.most === Infinity || far < Math.min(s.most, fog) + 25));
        if (on && s.strips) {
          const { first, starts } = s.strips;
          const last = starts.length - 1;
          const strip = (x: number) => Math.min(last, Math.max(0, Math.floor(x / STRIP) - first));
          const [a, b] = Number.isFinite(fog) ? [strip(eye.x - fog - 60), strip(eye.x + fog + 60 + STRIP)] : [0, last];
          s.mesh.geometry.setDrawRange(starts[a], starts[b] - starts[a]);
        }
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
