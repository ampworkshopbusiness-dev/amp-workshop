import type * as THREE from "three";
import type { TimeOfDay } from "../config/rooms";
import type { Detail } from "./detail";

type Three = typeof import("three");
export type SunMap = "city" | "circuit" | "course" | "drag" | "mountain";

/** Where the sun stands on each map: ahead of the start line and low enough to see, so shadows fall toward the rider. */
const SUN: Record<SunMap, [number, number, number]> = {
  city: [-10, 7.5, 4],
  course: [-5, 4.6, -7.5],
  circuit: [6, 6.4, -6.5],
  drag: [4.2, 4.6, -8],
  mountain: [4, 8.5, -5],
};
/** The moon stays high, so night shadows are short. */
const MOON: [number, number, number] = [-8, 16, 6];
/** Over the water on the coast road, where it can be seen, and high everywhere else. */
export const SUN_NIGHT: Record<SunMap, [number, number, number]> = { city: MOON, course: MOON, circuit: MOON, mountain: MOON, drag: [4.6, 3.6, -8] };
/** How far round the sun has gone by the two low hours, in radians. On the coast it comes up over the hills and goes down into the ocean. */
const SWING: Partial<Record<SunMap, { sunrise: number; sunset: number }>> = { drag: { sunrise: -0.65, sunset: 0.3 } };
export const lowSun = (time: TimeOfDay): time is "sunrise" | "sunset" => time === "sunrise" || time === "sunset";
/** Where the sun or moon stands at this hour: just over the horizon at sunrise and sunset. */
export function sunAt(map: SunMap, time: TimeOfDay): [number, number, number] {
  if (time === "night") return SUN_NIGHT[map];
  const [x, y, z] = SUN[map];
  if (!lowSun(time)) return [x, y, z];
  const a = SWING[map]?.[time] ?? (time === "sunrise" ? 0.3 : -0.3);
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return [x * c - z * s, Math.hypot(x, z) * (time === "sunrise" ? 0.16 : 0.12), x * s + z * c];
}
/** How much of its color anything that moves keeps after dark: bikes, cars, trains and people. Lamps stay bright. */
export const AFTER_DARK = 0.5;
/** Things shorter than this are too small to be worth a shadow, unless they are part of a bike. */
const SHORT = 0.9;

function glow(T: Three, stops: [number, string][]): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d");
  if (g) {
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [at, color] of stops) grd.addColorStop(at, color);
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
  }
  const tex = new T.CanvasTexture(c);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/**
 * The sun or moon: one light that casts real shadows in a window that follows the bike, the sun
 * itself in the sky, glare when looking into it, and beams through the trees on the mountain.
 */
export function createSunlight(T: Three, scene: THREE.Scene, renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight, o: { level: Detail; map: SunMap; shadows: number }) {
  const phone = o.level === "low";
  /* The same light on every map: only the player's detail level changes how far and how finely it falls. */
  const FULL = { low: 30, medium: 36, high: 46, ultra: 74 }[o.level];
  /** The player's shadow choice: 3 sharp, 2 soft, 1 simple, 0 none. How fine the shadow picture is, and how wide its edges blur. */
  let quality = o.shadows;
  let size = 1024;
  let soft = 1;
  const pickSize = () => {
    size = { low: [1024, 1024, 1024, 1536], medium: [1024, 1024, 1536, 2048], high: [1024, 1024, 2048, 3072], ultra: [1024, 2048, 4096, 4096] }[o.level][quality];
    soft = quality === 3 ? { low: 0.9, medium: 1, high: 1, ultra: 1.1 }[o.level] : quality === 2 ? { low: 1.6, medium: 2, high: 2.6, ultra: 3.6 }[o.level] : 1.4;
    sun.shadow.mapSize.set(size, size);
    sun.shadow.normalBias = 0.04 * Math.max(1.3, soft) * (quality === 3 ? 0.8 : 1);
  };
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  sun.castShadow = true;
  pickSize();
  sun.shadow.camera = new T.OrthographicCamera(-FULL, FULL, FULL, -FULL, 1, 260);
  sun.shadow.bias = -0.0006;
  scene.add(sun.target);

  const dir = new T.Vector3();
  const [right, over] = [new T.Vector3(), new T.Vector3()];
  const aim = (at: [number, number, number]) => {
    dir.set(...at).normalize();
    right.crossVectors(new T.Vector3(0, 1, 0), dir).normalize();
    over.crossVectors(dir, right);
  };

  /* ---- who casts. Looked over now and then, because bikes and racers arrive after the map does. */
  const seen = new WeakSet<THREE.Object3D>();
  const casters: THREE.Mesh[] = [];
  /** Buildings and other merged scenery. They only cast in real sunshine: under the moon nobody could tell. */
  const heavy: THREE.Mesh[] = [];
  const box = new T.Box3();
  const span = new T.Vector3();
  let tired = false;
  let resting = quality === 0;
  let shining = false;
  let time: TimeOfDay = "day";
  let wet = false;
  /** Whether the merged scenery casts too. */
  let sceneryCasts = false;
  let lookClock = 0;
  let reach = 0;
  const look = () => {
    const visit = (n: THREE.Object3D, bike: boolean) => {
      if (n.name.startsWith("sunlight")) return;
      const inBike = bike || n.name === "ub_steer_root" || n.name === "ride-bike";
      const m = n as THREE.Mesh & { isInstancedMesh?: boolean };
      if (m.isMesh && !seen.has(m)) {
        seen.add(m);
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        const flat = (mat as THREE.Material).type === "MeshBasicMaterial" || (mat as THREE.Material).type === "ShaderMaterial";
        if (!flat && mat.depthTest) {
          m.receiveShadow = true;
          if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
          box.copy(m.geometry.boundingBox!).getSize(span);
          const wide = Math.max(span.x, span.z);
          const many = m.isInstancedMesh || (n as THREE.BatchedMesh).isBatchedMesh;
          const part = !many && wide < 3;
          /* Ground sheets only catch shadows. On a phone the towers skip it too: they are most of the cost. */
          const casts = !mat.transparent && (part ? Math.max(span.y, wide) > (inBike ? 0.2 : 0.3) : span.y > SHORT && span.y > wide * 0.012 && !(phone && !many && span.y > 24));
          if (casts && !m.userData.noShade) {
            /* Every car and every tree in town is one shape repeated: drawn again for a moon shadow
               under the few that are close, they cost more than the road. Bikes keep theirs. */
            const big = !part && (!many || (o.map === "city" && !inBike));
            m.castShadow = !resting && (!big || sceneryCasts);
            (big ? heavy : casters).push(m);
          }
        }
      }
      for (const c of n.children) visit(c, inBike);
    };
    visit(scene, false);
  };

  /* ---- the sun in the sky */
  const owned: { dispose(): void }[] = [];
  const keep = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  const root = new T.Group();
  root.name = "sunlight";
  scene.add(root);
  const sprite = (tex: THREE.Texture, color: number, scale: number, opacity: number, through = false) => {
    const s = new T.Sprite(keep(new T.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, depthTest: !through, fog: false, blending: T.AdditiveBlending })));
    s.scale.setScalar(scale);
    s.renderOrder = through ? 20 : -8;
    s.frustumCulled = false;
    root.add(s);
    return s;
  };
  const disc = keep(glow(T, [[0, "rgba(255,255,255,1)"], [0.42, "rgba(255,252,240,1)"], [0.5, "rgba(255,236,190,.55)"], [1, "rgba(255,214,140,0)"]]));
  const halo = keep(glow(T, [[0, "rgba(255,240,206,.95)"], [0.16, "rgba(255,222,160,.5)"], [0.45, "rgba(255,196,120,.16)"], [1, "rgba(255,180,100,0)"]]));
  const FAR = 860;
  const [ring, face] = [sprite(halo, 0xffe2b4, 760, 0.85), sprite(disc, 0xffffff, 120, 1)];
  const glare = sprite(halo, 0xffdba6, 2.6, 0, true);

  /* ---- beams between the redwoods: soft sheets standing along the light, turned to face the camera */
  const beams: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; cell: string }[] = [];
  if (o.map === "mountain") {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 128;
    const g = c.getContext("2d");
    if (g) {
      const img = g.createImageData(64, 128);
      for (let y = 0; y < 128; y++)
        for (let x = 0; x < 64; x++) {
          const across = Math.sin(((x + 0.5) / 64) * Math.PI) ** 2 * (0.7 + 0.3 * Math.sin(x * 0.55) * Math.sin(x * 0.21 + 1));
          const along = Math.sin(((y + 0.5) / 128) * Math.PI) ** 0.8;
          img.data.set([255, 255, 255, 255 * across * along], (y * 64 + x) * 4);
        }
      g.putImageData(img, 0, 0);
    }
    const tex = keep(new T.CanvasTexture(c));
    const geo = keep(new T.PlaneGeometry(1, 1));
    for (let i = 0; i < (phone ? 7 : 12); i++) {
      const mat = keep(new T.MeshBasicMaterial({ map: tex, color: 0xffe9bd, transparent: true, opacity: 0, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, fog: false }));
      const mesh = new T.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 3;
      root.add(mesh);
      beams.push({ mesh, mat, cell: "" });
    }
  }
  const hash = (a: number, b: number) => {
    const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return v - Math.floor(v);
  };
  const [side, mid, eye, ahead] = [new T.Vector3(), new T.Vector3(), new T.Vector3(), new T.Vector3()];
  const CELL = 17;
  const placeBeams = (x: number, y: number, z: number, camera: THREE.Camera) => {
    /* One beam to a patch of forest, always in the same place, so they stand still as the bike goes by. */
    const spots: { x: number; z: number; far: number; n: number }[] = [];
    const [ci, cj] = [Math.round((x + ahead.x * 26) / CELL), Math.round((z + ahead.z * 26) / CELL)];
    for (let i = ci - 3; i <= ci + 3; i++)
      for (let j = cj - 3; j <= cj + 3; j++) {
        const n = hash(i, j);
        if (n < 0.45) continue;
        const [sx, sz] = [(i + hash(i, j + 9) - 0.5) * CELL, (j + hash(i + 9, j) - 0.5) * CELL];
        spots.push({ x: sx, z: sz, far: Math.hypot(sx - camera.position.x, sz - camera.position.z), n });
      }
    spots.sort((a, b) => a.far - b.far);
    beams.forEach((b, i) => {
      const s = spots[i];
      b.mesh.visible = !!s;
      if (!s) return;
      const [long, wide] = [30, 2.2 + s.n * 3.4];
      mid.set(s.x, y - 2, s.z).addScaledVector(dir, long * 0.5);
      side.crossVectors(dir, eye.copy(camera.position).sub(mid)).normalize();
      eye.crossVectors(side, dir);
      b.mesh.matrix.makeBasis(side.multiplyScalar(wide), mid.clone().copy(dir).multiplyScalar(long), eye).setPosition(mid);
      b.mesh.matrixWorldNeedsUpdate = true;
      /* Gone up close, so riding through one never flashes the screen, and gone into the haze far off. */
      b.mat.opacity = 0.17 * Math.min(1, Math.max(0, (s.far - 7) / 10)) * Math.min(1, Math.max(0, (78 - s.far) / 24));
    });
  };

  aim(sunAt(o.map, time));
  reach = FULL;
  look();
  const lastAt = new T.Vector3();
  /** Shadows off: nothing casts, and the last shadow picture is an empty one. Nothing has to be rebuilt. */
  const still = () => {
    for (const m of [...casters, ...heavy]) m.castShadow = false;
    sun.shadow.needsUpdate = true;
    requestAnimationFrame(() => requestAnimationFrame(() => resting && (sun.shadow.autoUpdate = false)));
  };
  const blur = () => {
    const day = time !== "night";
    sun.shadow.radius = day ? (wet ? soft * 2 : lowSun(time) ? soft * 1.4 : soft) : soft * 1.3;
  };
  if (resting) still();
  return {
    dir,
    /** Look over the scene again now, for things that have just been added. */
    look,
    get shining() {
      return shining;
    },
    /** Day brings the sun up, unless it rains. At night the same light is the moon. */
    set(hour: TimeOfDay, rain: boolean) {
      time = hour;
      wet = rain;
      const day = time !== "night";
      const low = lowSun(time);
      shining = day && !rain;
      aim(sunAt(o.map, time));
      ring.material.color.setHex(time === "sunrise" ? 0xffc48e : time === "sunset" ? 0xff9f6a : 0xffe2b4);
      face.material.color.setHex(time === "sunrise" ? 0xffeccd : time === "sunset" ? 0xffd488 : 0xffffff);
      /* Rain clouds spread the light, so shadows go soft and faint. */
      sun.shadow.intensity = day && rain ? 0.45 : low ? 0.75 : 1;
      blur();
      root.visible = shining;
      /* After dark trees and buildings cast too, under the moon or in the headlamp. In town that is dear, so only on ultra. */
      sceneryCasts = shining || (!day && !phone && (o.map !== "city" || o.level === "ultra") && (o.level !== "medium" || o.map === "mountain"));
      for (const m of heavy) m.castShadow = sceneryCasts && !resting;
      /* A smaller window when the light is weak and only small things cast: sharper, and far less to draw. */
      reach = shining || (sceneryCasts && o.map !== "mountain" && o.map !== "city") ? FULL : 18;
      const cam = sun.shadow.camera;
      [cam.left, cam.right, cam.top, cam.bottom] = [-reach, reach, reach, -reach];
      cam.updateProjectionMatrix();
    },
    /** Hide the sun, its halo and its glare from the sky (under water, where no sky must show). */
    show(on: boolean) {
      root.visible = on && shining;
    },
    step(x: number, y: number, z: number, camera: THREE.PerspectiveCamera, dt: number) {
      lookClock -= dt;
      /* A jump to another place: what is there has only just been built. */
      if (Math.hypot(x - lastAt.x, z - lastAt.z) > 25) lookClock = 0;
      lastAt.set(x, y, z);
      if (lookClock <= 0) {
        lookClock = 2;
        look();
      }
      /* The window moves in whole shadow pixels, so edges never crawl as the bike rides. */
      camera.getWorldDirection(ahead);
      const px = (reach * 2) / size;
      mid.set(x + ahead.x * reach * 0.55, y, z + ahead.z * reach * 0.55);
      const [a, b] = [Math.round(mid.dot(right) / px) * px, Math.round(mid.dot(over) / px) * px];
      sun.target.position.copy(right).multiplyScalar(a).addScaledVector(over, b).addScaledVector(dir, mid.dot(dir));
      sun.position.copy(sun.target.position).addScaledVector(dir, 130);
      if (!shining) return;
      for (const s of [ring, face]) s.position.copy(camera.position).addScaledVector(dir, FAR);
      /* Looking into it washes the view out a little. Trees and towers would block that, so only in the open. */
      const into = o.map === "drag" || o.map === "course" || o.map === "circuit" ? Math.max(0, (ahead.dot(dir) - 0.72) / 0.28) : 0;
      glare.material.opacity = into * into * (o.level === "ultra" ? 0.5 : 0.34);
      glare.visible = into > 0;
      glare.position.copy(camera.position).addScaledVector(dir, 1);
      if (beams.length) placeBeams(x, y, z, camera);
    },
    /** For a device that cannot keep up: the shadows go, and nothing has to be rebuilt. */
    rest() {
      tired = true;
      if (resting) return;
      resting = true;
      still();
    },
    /** The player picked another shadow quality. Call `set` again after it, and after the lamps have heard too. */
    quality(pick: number) {
      quality = pick;
      pickSize();
      /* Made again at the new size the next time it is drawn. */
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
      resting = tired || quality === 0;
      if (resting) return still();
      sun.shadow.autoUpdate = true;
      for (const m of casters) m.castShadow = true;
    },
    dispose() {
      scene.remove(root, sun.target);
      sun.shadow.dispose();
      for (const d of owned) d.dispose();
    },
  };
}
