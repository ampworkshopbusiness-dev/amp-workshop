import type * as THREE from "three";

type Three = typeof import("three");

/** What the world hands over when a tree is hit: its instance is already gone from the forest. */
export interface FelledTree {
  matrix: THREE.Matrix4;
  bark: THREE.BufferGeometry;
  leaves: THREE.BufferGeometry;
  barkMat: THREE.Material;
  leafMat: THREE.Material;
}

type Tri = number[][];
/** Triangles as [x, y, z, ...every other attribute], so they can be cut and put back together. */
function triangles(geo: THREE.BufferGeometry): { tris: Tri[]; names: [string, number][] } {
  const names = Object.entries(geo.attributes).map(([n, a]): [string, number] => [n, a.itemSize]);
  names.sort((a, b) => Number(b[0] === "position") - Number(a[0] === "position"));
  const n = geo.index ? geo.index.count : geo.attributes.position.count;
  const tris: Tri[] = [];
  for (let i = 0; i < n; i += 3)
    tris.push(
      [0, 1, 2].map((k) => {
        const v = geo.index ? geo.index.getX(i + k) : i + k;
        return names.flatMap(([name, size]) => Array.from({ length: size }, (_, c) => geo.attributes[name].getComponent(v, c)));
      }),
    );
  return { tris, names };
}
function rebuild(T: Three, tris: Tri[], names: [string, number][]): THREE.BufferGeometry {
  const g = new T.BufferGeometry();
  let at = 0;
  for (const [name, size] of names) {
    const from = at;
    g.setAttribute(name, new T.Float32BufferAttribute(tris.flatMap((t) => t.flatMap((v) => v.slice(from, from + size))), size));
    at += size;
  }
  return g;
}
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

/** One side of a shape cut level at `y`. */
function cut(T: Three, geo: THREE.BufferGeometry, y: number, above: boolean): THREE.BufferGeometry {
  const { tris, names } = triangles(geo);
  const inside = (v: number[]) => (above ? v[1] >= y : v[1] <= y);
  const out: Tri[] = [];
  for (const t of tris) {
    const poly: number[][] = [];
    t.forEach((a, i) => {
      const b = t[(i + 1) % 3];
      if (inside(a)) poly.push(a);
      if (inside(a) !== inside(b)) poly.push(mix(a, b, (y - a[1]) / (b[1] - a[1])));
    });
    for (let i = 2; i < poly.length; i++) out.push([poly[0], poly[i - 1], poly[i]]);
  }
  return rebuild(T, out, names);
}

/** A panel pushed in around `at`, along `dir`. Big flat faces are split first so they can fold. */
export function dent(T: Three, geo: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3, depth: number): THREE.BufferGeometry {
  const { tris, names } = triangles(geo);
  const REACH = 1.3;
  const done: Tri[] = [];
  const todo = tris;
  while (todo.length) {
    const t = todo.pop()!;
    let longest = 0.24;
    let edge = -1;
    for (let i = 0; i < 3; i++) {
      const [a, b] = [t[i], t[(i + 1) % 3]];
      const len = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
      const near = Math.hypot((a[0] + b[0]) / 2 - at.x, (a[1] + b[1]) / 2 - at.y, (a[2] + b[2]) / 2 - at.z) < REACH + len / 2;
      if (near && len > longest) [longest, edge] = [len, i];
    }
    if (edge < 0) {
      done.push(t);
      continue;
    }
    const [a, b, c] = [t[edge], t[(edge + 1) % 3], t[(edge + 2) % 3]];
    const m = mix(a, b, 0.5);
    todo.push([a, m, c], [m, b, c]);
  }
  let normalAt = 0;
  for (const [name, size] of names) {
    if (name === "normal") break;
    normalAt += size;
  }
  for (const t of done) {
    let bent = false;
    for (const v of t) {
      const d = Math.hypot(v[0] - at.x, v[1] - at.y, v[2] - at.z);
      if (d > REACH) continue;
      bent = true;
      const k = (1 - d / REACH) ** 1.4;
      const crease = Math.sin(v[0] * 9.1 + v[1] * 7.7) * Math.sin(v[2] * 8.3 + v[1] * 10.9) * 0.035 * k;
      v[0] += dir.x * (depth * k + crease);
      v[1] += dir.y * depth * k + crease * 0.7 - depth * k * 0.12;
      v[2] += dir.z * (depth * k + crease);
    }
    if (!bent) continue;
    const [a, b, c] = t.map((v) => new T.Vector3(v[0], v[1], v[2]));
    const n = b.sub(a).cross(c.sub(a)).normalize();
    for (const v of t) [v[normalAt], v[normalAt + 1], v[normalAt + 2]] = [n.x, n.y, n.z];
  }
  return rebuild(T, done, names);
}

const MAX_MARKS = 14;
const MAX_TREES = 5;
const BITS = 70;

/**
 * What a crash leaves behind: cracked and holed walls, snapped trees and flying rubble.
 * `skip` is the bike, so it never marks itself.
 */
export function createDamage(T: Three, scene: THREE.Scene, skip: THREE.Object3D) {
  /* Four drawings: a web of cracks and the same with a hole punched through, twice each. */
  const sheets = [0, 1, 2, 3].map((i) => {
    const hole = i > 1;
    const cv = document.createElement("canvas");
    cv.width = cv.height = 512;
    const g = cv.getContext("2d");
    if (g) {
      g.translate(256, 256);
      const arms = 11 + i;
      const web: [number, number][][] = [];
      for (let a = 0; a < arms; a++) {
        const turn = ((a + Math.random() * 0.6) / arms) * Math.PI * 2;
        const reach = 130 + Math.random() * 115;
        const path: [number, number][] = [];
        for (let k = 0; k <= 9; k++) {
          const wob = turn + (Math.random() - 0.5) * 0.2;
          path.push([Math.cos(wob) * reach * (k / 9), Math.sin(wob) * reach * (k / 9)]);
        }
        web.push(path);
      }
      const trace = (path: [number, number][], width: number, ink: string, shift = 0) => {
        g.strokeStyle = ink;
        for (let k = 1; k < path.length; k++) {
          g.lineWidth = Math.max(0.8, width * (1 - k / path.length));
          g.beginPath();
          g.moveTo(path[k - 1][0] + shift, path[k - 1][1] + shift);
          g.lineTo(path[k][0] + shift, path[k][1] + shift);
          g.stroke();
        }
      };
      const soot = g.createRadialGradient(0, 0, 10, 0, 0, 190);
      soot.addColorStop(0, "rgba(20,18,16,.7)");
      soot.addColorStop(1, "rgba(20,18,16,0)");
      g.fillStyle = soot;
      g.fillRect(-256, -256, 512, 512);
      web.forEach((p, a) => {
        trace(p, 9, "rgba(225,220,210,.5)", 2);
        trace(p, 9, "#0b0a09");
        for (const k of [3, 5, 7]) {
          const q = web[(a + 1) % arms][k + (a % 2) - 1];
          trace([p[k], [(p[k][0] + q[0]) / 2 + 5, (p[k][1] + q[1]) / 2 - 4], q], 5, "#0d0c0b");
        }
      });
      const ragged = (r: number, ink: string) => {
        g.fillStyle = ink;
        g.beginPath();
        for (let k = 0; k < 22; k++) {
          const q = r * (0.72 + Math.random() * 0.45);
          g.lineTo(Math.cos((k / 22) * 6.283) * q, Math.sin((k / 22) * 6.283) * q);
        }
        g.fill();
      };
      ragged(hole ? 112 : 46, "#8d867b");
      ragged(hole ? 94 : 32, "#4a453f");
      if (hole) {
        ragged(82, "#050505");
        /* Bent bars showing in the hole. */
        g.strokeStyle = "#6d4a35";
        g.lineWidth = 6;
        for (const x of [-34, 4, 40]) {
          g.beginPath();
          g.moveTo(x, -78);
          g.quadraticCurveTo(x + 16, -40, x - 6 + Math.random() * 20, -12);
          g.stroke();
        }
      }
    }
    const t = new T.CanvasTexture(cv);
    t.colorSpace = T.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
  const markMats = sheets.map((map) => new T.MeshLambertMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  const card = new T.PlaneGeometry(1, 1);
  const marks: THREE.Mesh[] = [];

  const bitGeo = new T.TetrahedronGeometry(0.5);
  const bitMat = new T.MeshLambertMaterial();
  const bits = new T.InstancedMesh(bitGeo, bitMat, BITS);
  bits.frustumCulled = false;
  bits.visible = false;
  scene.add(bits);
  const live = Array.from({ length: BITS }, () => ({ p: new T.Vector3(), v: new T.Vector3(), turn: new T.Euler(), spin: 0, size: 0, life: 0, floor: 0 }));
  let nextBit = 0;
  const color = new T.Color();
  const m = new T.Matrix4();
  const q = new T.Quaternion();
  const size = new T.Vector3();

  const burst = (at: THREE.Vector3, dir: THREE.Vector3, floor: number, inks: number[], n: number, power: number) => {
    for (let i = 0; i < n; i++) {
      const id = nextBit++ % BITS;
      const b = live[id];
      b.p.copy(at).add(size.set(Math.random() - 0.5, Math.random() - 0.4, Math.random() - 0.5).multiplyScalar(0.7));
      b.v.copy(dir).multiplyScalar(power * (0.3 + Math.random() * 0.8)).add(size.set((Math.random() - 0.5) * power, 1.5 + Math.random() * power * 0.6, (Math.random() - 0.5) * power));
      b.spin = 4 + Math.random() * 12;
      b.size = 0.06 + Math.random() ** 2 * 0.24;
      b.life = 2.4 + Math.random() * 1.6;
      b.floor = floor + b.size * 0.3;
      bits.setColorAt(id, color.setHex(inks[i % inks.length]));
    }
    if (bits.instanceColor) bits.instanceColor.needsUpdate = true;
    bits.visible = true;
  };

  const ray = new T.Raycaster();
  const flat = new T.Matrix3();
  const face = new T.Vector3();
  /** Mark whatever the bike ran into: cracks at town speed, a hole when it was flying. */
  const crack = (from: THREE.Vector3, dir: THREE.Vector3, speed: number, floor: number): boolean => {
    ray.set(from.clone().addScaledVector(dir, -0.8), dir);
    ray.far = 5;
    /* Solid shapes only. A sprite in the list (the sun, a lens glare) makes three throw, because
       it wants a camera to be found with; the street furniture breaks in its own way. */
    const walls: THREE.Object3D[] = [];
    const gather = (o: THREE.Object3D) => {
      if (!o.visible || o === skip || o === bits) return;
      const mesh = o as THREE.Mesh;
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
      if (mesh.isMesh && mat && !mat.transparent && !(o as THREE.BatchedMesh).isBatchedMesh) walls.push(o);
      o.children.forEach(gather);
    };
    gather(scene);
    const solid = ray.intersectObjects(walls, false).filter((h) => h.face);
    /* A window bar or a trim strip is too thin to mark: look just behind it for the wall. */
    let done = false;
    for (const hit of solid.slice(0, 4)) {
      if (hit.distance > solid[0].distance + 0.6) break;
      const wide = markOn(hit, dir, speed, floor, done);
      if (wide === null) continue;
      done = true;
      if (wide > 0.4) break;
    }
    return done;
  };
  /** One mark on one face, no bigger than the face. Gives its width, or null when nothing fits there. */
  const markOn = (hit: THREE.Intersection, dir: THREE.Vector3, speed: number, floor: number, again: boolean): number | null => {
    if (!hit.face) return null;
    face.copy(hit.face.normal);
    const inst = hit.object as THREE.InstancedMesh;
    if (inst.isInstancedMesh && hit.instanceId !== undefined) {
      inst.getMatrixAt(hit.instanceId, m);
      face.applyNormalMatrix(flat.getNormalMatrix(m));
    }
    face.applyNormalMatrix(flat.getNormalMatrix(hit.object.matrixWorld)).normalize();
    if (face.dot(dir) > 0) face.negate();
    if (Math.abs(face.y) > 0.7) return null;
    /* Feel along the face for its edges, so the mark never hangs off a low wall or a thin post. */
    const want = Math.min(4.2, 1.5 + speed * 0.12);
    const side = new T.Vector3(face.z, 0, -face.x).normalize();
    const up = new T.Vector3().crossVectors(face, side).normalize();
    if (up.y < 0) up.negate();
    const probe = new T.Vector3();
    const inward = face.clone().negate();
    const run = (way: THREE.Vector3, sign: number, most: number): number => {
      let [lo, hi] = [0, most];
      for (let i = 0; i < 6; i++) {
        const mid = i ? (lo + hi) / 2 : hi;
        ray.set(probe.copy(hit.point).addScaledVector(way, sign * mid).addScaledVector(face, 0.2), inward);
        ray.far = 0.45;
        if (ray.intersectObject(hit.object, false).length) lo = mid;
        else hi = mid;
        if (lo === hi) break;
      }
      return lo;
    };
    const [r, l, u] = [run(side, 1, want), run(side, -1, want), run(up, 1, want)];
    const d = Math.min(run(up, -1, want), Math.max(0, hit.point.y - floor));
    const wide = Math.min(want, r + l, u + d) * 0.97;
    if (!again) burst(hit.point, face, floor, [0x8d867b, 0x6a655d, 0xb3aca0, 0x4a453f], speed > 11 ? 34 : 18, 1.6 + Math.min(5, speed * 0.2));
    if (wide < 0.4 && !again && wide < want * 0.25) return wide;
    if (wide < 0.12) return wide;
    /* Slide it off the edge and fully onto the face. */
    const shift = (more: number, less: number) => Math.max(wide / 2 - less, Math.min(more - wide / 2, 0));
    const mark = marks.length < MAX_MARKS ? new T.Mesh(card) : marks.shift()!;
    mark.material = markMats[(speed > 11 ? 2 : 0) + (Math.random() < 0.5 ? 0 : 1)];
    mark.position.copy(hit.point).addScaledVector(face, 0.03).addScaledVector(side, shift(r, l)).addScaledVector(up, shift(u, d));
    mark.lookAt(size.copy(mark.position).add(face));
    mark.rotateZ(wide < want * 0.95 ? Math.floor(Math.random() * 4) * (Math.PI / 2) : (Math.random() - 0.5) * 0.7);
    mark.scale.set(wide, wide, 1);
    mark.renderOrder = 2;
    marks.push(mark);
    scene.add(mark);
    return wide;
  };

  interface Felled {
    root: THREE.Group;
    top: THREE.Group;
    axis: THREE.Vector3;
    lean: number;
    fall: number;
    owned: { dispose(): void }[];
  }
  const felled: Felled[] = [];
  const clearTree = (f: Felled) => {
    scene.remove(f.root);
    for (const o of f.owned) o.dispose();
  };
  const woodMat = new T.MeshLambertMaterial({ color: 0xd9ab6c, side: T.DoubleSide });
  const fell = (tree: FelledTree, dir: THREE.Vector3, speed: number): void => {
    const at = new T.Vector3();
    const turn = new T.Quaternion();
    const scale = new T.Vector3();
    tree.matrix.decompose(at, turn, scale);
    const snap = 0.75 / scale.y;
    const stump = cut(T, tree.bark, snap, false);
    const trunk = cut(T, tree.bark, snap, true);
    trunk.translate(0, -snap, 0);
    const crown = tree.leaves.clone().translate(0, -snap, 0);
    /* How thick the trunk is where it broke, for the pale splintered ends. */
    let r = 0.05;
    const p = stump.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) > snap - 0.01) r = Math.max(r, Math.hypot(p.getX(i), p.getZ(i)));
    const jag = new T.ConeGeometry(r * 0.42, 0.34 / scale.y, 5);
    const end = new T.CircleGeometry(r * 0.94, 10).rotateX(-Math.PI / 2);
    const root = new T.Group();
    root.position.copy(at);
    const shape = (g: THREE.BufferGeometry, mat: THREE.Material) => {
      const mesh = new T.Mesh(g, mat);
      mesh.quaternion.copy(turn);
      mesh.scale.copy(scale);
      return mesh;
    };
    const top = new T.Group();
    top.position.y = snap * scale.y;
    top.add(shape(trunk, tree.barkMat), shape(crown, tree.leafMat));
    root.add(shape(stump, tree.barkMat), top);
    for (const [parent, y, flip] of [[root, snap * scale.y, 1], [top, 0, -1]] as const) {
      const cap = shape(end, woodMat);
      cap.position.y = y;
      parent.add(cap);
      for (let i = 0; i < 6; i++) {
        const s = shape(jag, woodMat);
        s.position.set(Math.cos(i * 1.047) * r * 0.6 * scale.x, y + flip * 0.1, Math.sin(i * 1.047) * r * 0.6 * scale.z);
        s.scale.y *= flip * (0.5 + Math.random() * 0.8);
        parent.add(s);
      }
    }
    scene.add(root);
    /* It goes over the way the bike was heading, a little to one side so the rider can see it. */
    const way = dir.clone().applyAxisAngle(size.set(0, 1, 0), 0.35);
    felled.push({ root, top, axis: new T.Vector3(way.z, 0, -way.x).normalize(), lean: 0.05, fall: 0.25 + Math.min(0.9, speed * 0.04), owned: [stump, trunk, crown, jag, end] });
    if (felled.length > MAX_TREES) clearTree(felled.shift()!);
    burst(size.copy(at).setY(at.y + 0.8).clone(), dir, at.y, [0xd9ab6c, 0x7a5433, 0x4c7a35, 0xe6c08a], 30, 3 + Math.min(4, speed * 0.15));
  };

  /* Bins, benches and lamps knocked off their spot: they fly, bounce, and lie where they stop. */
  interface Thrown {
    mesh: THREE.Mesh;
    v: THREE.Vector3;
    spin: THREE.Vector3;
    rest: number;
    left: number;
  }
  const thrown: Thrown[] = [];
  const clearThrown = (t: Thrown) => {
    scene.remove(t.mesh);
    (t.mesh.material as THREE.Material).dispose();
  };
  const fling = (geo: THREE.BufferGeometry, mat: THREE.Material, p: { x: number; y: number; z: number; yaw: number; color: number }, dir: THREE.Vector3, speed: number, heavy: number): void => {
    const own = mat.clone() as THREE.MeshLambertMaterial;
    own.color.multiply(new T.Color(p.color));
    const mesh = new T.Mesh(geo, own);
    mesh.position.set(p.x, p.y + 0.05, p.z);
    mesh.rotation.y = p.yaw;
    scene.add(mesh);
    const go = Math.min(16, speed * (0.95 - heavy));
    thrown.push({
      mesh,
      v: new T.Vector3(dir.x * go + (Math.random() - 0.5) * 2, 1.4 + go * 0.24, dir.z * go + (Math.random() - 0.5) * 2),
      spin: new T.Vector3(dir.z, (Math.random() - 0.5) * 0.7, -dir.x).multiplyScalar(2 + go * 0.4),
      rest: p.y + 0.16,
      left: 14,
    });
    if (thrown.length > 10) clearThrown(thrown.shift()!);
  };
  /** A broken hydrant: water goes up for a few seconds. */
  const spouts: { at: THREE.Vector3; left: number; next: number }[] = [];
  const spout = (x: number, y: number, z: number): void => {
    spouts.push({ at: new T.Vector3(x, y + 0.2, z), left: 6, next: 0 });
    if (spouts.length > 3) spouts.shift();
  };
  const skyward = new T.Vector3(0, 1, 0);
  const turnBy = new T.Quaternion();

  const step = (dt: number): void => {
    for (let i = thrown.length - 1; i >= 0; i--) {
      const t = thrown[i];
      t.left -= dt;
      if (t.left <= 0) {
        clearThrown(t);
        thrown.splice(i, 1);
        continue;
      }
      const pace = t.v.length() + t.spin.length();
      if (pace < 0.25 && t.mesh.position.y <= t.rest + 0.02) continue;
      t.v.y -= 13 * dt;
      t.mesh.position.addScaledVector(t.v, dt);
      if (t.mesh.position.y < t.rest) {
        t.mesh.position.y = t.rest;
        t.v.set(t.v.x * 0.62, t.v.y < -1.2 ? -t.v.y * 0.3 : 0, t.v.z * 0.62);
        t.spin.multiplyScalar(0.55);
      }
      const w = t.spin.length();
      if (w > 0.01) t.mesh.quaternion.premultiply(turnBy.setFromAxisAngle(size.copy(t.spin).divideScalar(w), w * dt));
    }
    for (let i = spouts.length - 1; i >= 0; i--) {
      const s = spouts[i];
      s.left -= dt;
      s.next -= dt;
      if (s.next <= 0) {
        s.next = 0.07;
        burst(s.at, skyward, s.at.y - 0.2, [0xe8f6ff, 0xbfe6ff, 0x9fd4f2], 3, 5 + Math.min(4, s.left));
      }
      if (s.left <= 0) spouts.splice(i, 1);
    }
    if (bits.visible) {
      let any = false;
      live.forEach((b, i) => {
        if (b.life > 0) {
          any = true;
          b.life -= dt;
          b.v.y -= 15 * dt;
          b.p.addScaledVector(b.v, dt);
          if (b.p.y < b.floor) {
            b.p.y = b.floor;
            b.v.set(b.v.x * 0.55, Math.abs(b.v.y) * 0.28, b.v.z * 0.55);
            b.spin *= 0.5;
          }
          b.turn.x += b.spin * dt;
          b.turn.z += b.spin * 0.7 * dt;
        }
        bits.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.turn), size.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 2) : 0)));
      });
      bits.instanceMatrix.needsUpdate = true;
      bits.visible = any;
    }
    for (const f of felled) {
      if (f.fall === 0) continue;
      f.fall += Math.sin(f.lean) * 3.4 * dt;
      f.lean += f.fall * dt;
      if (f.lean > 1.52) {
        f.lean = 1.52;
        f.fall = f.fall > 0.7 ? -f.fall * 0.16 : 0;
      }
      f.top.quaternion.setFromAxisAngle(f.axis, f.lean);
      /* The broken end slides off the stump and drops to the ground. */
      f.top.position.y += (0.3 - f.top.position.y) * Math.min(1, dt * Math.max(0, f.lean - 0.7) * 5);
    }
  };

  return {
    crack,
    fell,
    fling,
    spout,
    burst,
    step,
    counts: () => ({ marks: marks.length, trees: felled.length, thrown: thrown.length }),
    dispose(): void {
      for (const mark of marks) scene.remove(mark);
      for (const f of felled) clearTree(f);
      thrown.forEach(clearThrown);
      scene.remove(bits);
      bits.dispose();
      for (const o of [card, bitGeo, bitMat, woodMat, ...sheets, ...markMats]) o.dispose();
    },
  };
}

/** The recharge: rings of light climb the bike while current runs up its frame. */
export function createChargeFx(T: Three, bike: THREE.Object3D) {
  const root = new T.Group();
  root.visible = false;
  bike.add(root);
  const ringGeo = new T.TorusGeometry(1, 0.016, 6, 56).rotateX(Math.PI / 2);
  const glow = (color: number) => new T.MeshBasicMaterial({ color, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ringMat = glow(0x3dffa2);
  const boltMat = glow(0x9ffcff);
  const rings = [0, 1, 2, 3].map(() => {
    const r = new T.Mesh(ringGeo, ringMat);
    root.add(r);
    return r;
  });
  const boltGeo = new T.BoxGeometry(0.02, 0.3, 0.02);
  const bolts = Array.from({ length: 22 }, (_, i) => {
    const b = new T.Mesh(boltGeo, boltMat);
    b.userData.turn = i * 2.4;
    b.userData.lag = (i * 0.37) % 1;
    root.add(b);
    return b;
  });
  let t = -1;
  return {
    start(): void {
      t = 0;
    },
    step(dt: number): void {
      root.visible = t >= 0;
      if (t < 0) return;
      t += dt / 1.9;
      const fade = Math.min(1, t * 6) * Math.min(1, (1 - t) * 4);
      ringMat.opacity = 0.9 * Math.max(0, fade);
      boltMat.opacity = Math.max(0, fade) * (0.6 + Math.random() * 0.4);
      rings.forEach((r, i) => {
        const k = (t * 1.8 + i * 0.25) % 1;
        r.position.y = 0.05 + k * 1.25;
        r.scale.set(1.15 - k * 0.45, 1, 0.55 - k * 0.2);
      });
      for (const b of bolts) {
        const k = (t * 2.6 + b.userData.lag) % 1;
        b.position.set(Math.cos(b.userData.turn) * 0.7 * (1 - k * 0.6), k * 1.15, Math.sin(b.userData.turn) * 0.4 * (1 - k * 0.6));
        b.scale.y = 0.5 + (1 - k);
      }
      if (t >= 1) {
        t = -1;
        root.visible = false;
      }
    },
    dispose(): void {
      bike.remove(root);
      for (const o of [ringGeo, boltGeo, ringMat, boltMat]) o.dispose();
    },
  };
}
