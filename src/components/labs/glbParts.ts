/**
 * Shared loader for the site's 3D models, plus the studio reflections metal needs.
 *
 * The GLB files store compact whole-number positions with a scale on each node. The labs
 * swap materials and move parts themselves, so this returns one plain geometry per named
 * part with that scale already baked in. Each file is fetched and converted once.
 */
import type * as THREE from "three";

type Three = typeof import("three");
export type GlbParts = Record<string, THREE.BufferGeometry>;

const cache = new Map<string, Promise<GlbParts | null>>();

function bake(T: Three, mesh: THREE.Mesh): THREE.BufferGeometry {
  const src = mesh.geometry;
  const out = new T.BufferGeometry();
  const normalMatrix = new T.Matrix3().getNormalMatrix(mesh.matrixWorld);
  const v = new T.Vector3();
  for (const name of ["position", "normal"] as const) {
    const from = src.getAttribute(name);
    const data = new Float32Array(from.count * 3);
    for (let i = 0; i < from.count; i++) {
      v.fromBufferAttribute(from, i);
      if (name === "position") v.applyMatrix4(mesh.matrixWorld);
      else v.applyMatrix3(normalMatrix).normalize();
      v.toArray(data, i * 3);
    }
    out.setAttribute(name, new T.BufferAttribute(data, 3));
  }
  out.setIndex(src.getIndex());
  return out;
}

/** The model from its gzipped copy, about half the download. Null when there is none, as in `npm run dev`, or the browser cannot unpack it. */
async function unpacked(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url.replace(/\.glb$/, ".bin"));
    if (!res.ok || !res.body) return null;
    return await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  } catch {
    return null;
  }
}

/** Load a model's named parts. Null on any failure, so callers keep their simple drawing. */
export function loadGlbParts(url: string): Promise<GlbParts | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  let p = cache.get(url);
  if (!p) {
    p = (async () => {
      try {
        const [T, { GLTFLoader }] = await Promise.all([
          import("three") as Promise<Three>,
          import("three/examples/jsm/loaders/GLTFLoader.js"),
        ]);
        const loader = new GLTFLoader();
        const small = await unpacked(url);
        const { scene } = small ? await loader.parseAsync(small, "") : await loader.loadAsync(url);
        scene.updateMatrixWorld(true);
        const parts: GlbParts = {};
        scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh && mesh.name) parts[mesh.name] = bake(T, mesh);
        });
        return parts;
      } catch {
        cache.delete(url); // a dropped connection should not stick for the whole visit
        return null;
      }
    })();
    cache.set(url, p);
  }
  return p;
}

/**
 * Give a scene soft studio reflections. Without something to reflect, chrome, alloy and
 * black plastic all render as the same flat grey. Returns a cleanup function.
 */
export function addStudio(
  T: Three,
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  intensity: number,
  onReady: () => void,
): () => void {
  let gone = false;
  let texture: THREE.WebGLRenderTarget | null = null;
  void import("three/examples/jsm/environments/RoomEnvironment.js")
    .then(({ RoomEnvironment }) => {
      if (gone) return;
      const room = new RoomEnvironment();
      const pmrem = new T.PMREMGenerator(renderer);
      texture = pmrem.fromScene(room, 0.04);
      pmrem.dispose();
      room.dispose();
      scene.environment = texture.texture;
      scene.environmentIntensity = intensity;
      onReady();
    })
    .catch(() => {
      /* the plain lights still draw the model */
    });
  return () => {
    gone = true;
    texture?.dispose();
  };
}
