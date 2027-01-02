import type * as THREE from "three";
import { bend } from "./layout";

type Three = typeof import("three");

/** A small fish: a lofted body with a paler belly, forked tail, dorsal fin, side fins and eyes. Nose along +z. */
function fishGeometry(T: Three, pal: [number, number, number]) {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const [top, mid, belly] = [new T.Color(pal[0]), new T.Color(pal[1]), new T.Color(pal[2])];
  const tint = new T.Color();
  /* Ring of the body: [z, half width, half height], from the nose back to the tail stock. */
  const rings: [number, number, number][] = [
    [0.5, 0.012, 0.018],
    [0.36, 0.04, 0.07],
    [0.14, 0.06, 0.1],
    [-0.08, 0.05, 0.092],
    [-0.28, 0.03, 0.055],
    [-0.42, 0.012, 0.026],
  ];
  const SEG = 8;
  rings.forEach(([z, w, h]) => {
    for (let s = 0; s < SEG; s++) {
      const a = (s / SEG) * Math.PI * 2;
      pos.push(Math.cos(a) * w, Math.sin(a) * h, z);
      const t = (Math.sin(a) + 1) / 2;
      if (t > 0.55) tint.copy(mid).lerp(top, (t - 0.55) / 0.45);
      else tint.copy(belly).lerp(mid, t / 0.55);
      col.push(tint.r, tint.g, tint.b);
    }
  });
  for (let r = 0; r < rings.length - 1; r++)
    for (let s = 0; s < SEG; s++) {
      const a = r * SEG + s;
      const b = r * SEG + ((s + 1) % SEG);
      const c = a + SEG;
      const d = b + SEG;
      idx.push(a, c, b, b, c, d);
    }
  const tri = (p1: number[], p2: number[], p3: number[], c: THREE.Color) => {
    const b = pos.length / 3;
    pos.push(...p1, ...p2, ...p3);
    for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    idx.push(b, b + 1, b + 2);
  };
  const fin = new T.Color(pal[0]).lerp(new T.Color(pal[1]), 0.45);
  /* Forked tail fin, dorsal fin and the two side fins. */
  tri([0, 0.026, -0.42], [0, 0.13, -0.64], [0, 0, -0.5], fin);
  tri([0, -0.026, -0.42], [0, 0, -0.5], [0, -0.12, -0.6], fin);
  tri([0, 0.1, 0.16], [0, 0.19, -0.04], [0, 0.095, -0.06], fin);
  tri([0.055, -0.02, 0.18], [0.16, -0.06, 0.02], [0.055, -0.02, 0.04], fin);
  tri([-0.055, -0.02, 0.18], [-0.055, -0.02, 0.04], [-0.16, -0.06, 0.02], fin);
  /** An eye on each side, near the nose. */
  const eye = new T.Color(0x0c1418);
  for (const sx of [-1, 1]) {
    tri([sx * 0.036, 0.028, 0.35], [sx * 0.04, 0.046, 0.33], [sx * 0.046, 0.026, 0.33], eye);
    tri([sx * 0.036, 0.028, 0.35], [sx * 0.042, 0.01, 0.33], [sx * 0.046, 0.026, 0.33], eye);
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat fin: a triangle in the plane of the given points. */
function finGeometry(T: Three, a: [number, number, number], b: [number, number, number], c: [number, number, number]) {
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute([...a, ...b, ...c], 3));
  g.computeVertexNormals();
  return g;
}

/**
 * Life in the sea off the coast: small schools of fish in the shallows, a pod of dolphins that
 * leap, and whales out in deeper water that surface to breathe, blow a spout and dive tail first.
 * A small school also circles under the camera while the view is under water.
 */
export function createFish(T: Three, root: THREE.Object3D, o: { sea: number; shoreX: number; fromZ: number; toZ: number; small: boolean; bed(x: number, z: number): number }) {
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);
  let seed = 7331;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  /* ---- small fish */
  const fishGeo = own(fishGeometry(T, [0x86a3b4, 0xd9e6ec, 0xffffff]));
  const fishMat = own(new T.MeshLambertMaterial({ vertexColors: true, emissive: 0x162c3c, side: T.DoubleSide }));
  const schools = o.small ? 60 : 120;
  const PER = 6;
  const CAMERA_FISH = o.small ? 45 : 90;
  const fishMesh = own(new T.InstancedMesh(fishGeo, fishMat, schools * PER + CAMERA_FISH));
  fishMesh.frustumCulled = false;
  fishMesh.userData.noShade = true;
  root.add(fishMesh);
  /* Silver ones mostly, with gold, coral and blue among them. */
  const coats = [0xbfe3f2, 0xffb02e, 0xbfe3f2, 0xff6f4a, 0x4fa8ff, 0xd8f0f7, 0xffe14d].map((c) => new T.Color(c));
  for (let i = 0; i < fishMesh.count; i++) fishMesh.setColorAt(i, coats[i % coats.length]);
  /** Where the school by the swimmer is: it trails after them, so you can swim up to it. */
  const school = { x: 0, y: 0, z: 0, on: false };

  const list: { sx: number; sz: number; r: number; sp: number; ph: number; depth: number; n: number; jump: number; h: number }[] = [];
  for (let i = 0; i < schools; i++) {
    const k = rand();
    list.push({
      sx: o.shoreX + 2 + rand() ** 1.3 * 55,
      sz: o.fromZ + (o.toZ - o.fromZ) * ((i + rand() * 0.8) / schools),
      r: 2.2 + rand() * 4.2,
      sp: (0.22 + rand() * 0.3) * (k < 0.5 ? -1 : 1),
      ph: rand() * 6.283,
      depth: 0.35 + rand() * 1.5,
      n: PER,
      jump: rand() * 7,
      h: 0.7 + rand() * 0.8,
    });
  }

  /* ---- dolphins: a pod that swims along the beach and leaps in turn */
  const dolfGeo = own(fishGeometry(T, [0x2b3f52, 0x59758a, 0xcfdbe1]));
  const dolfCount = o.small ? 4 : 7;
  const dolfMesh = own(new T.InstancedMesh(dolfGeo, fishMat, dolfCount));
  dolfMesh.frustumCulled = false;
  dolfMesh.userData.noShade = true;
  root.add(dolfMesh);
  const dolfs = Array.from({ length: dolfCount }, (_, i) => ({
    lane: o.shoreX + 9 + (i % 4) * 10 + rand() * 4,
    off: i * 137 + rand() * 60,
    cycle: 3.1 + (i % 3) * 0.75,
    speed: 9.5 + rand() * 2.5,
    size: 1.7 + rand() * 0.35,
  }));

  /* ---- whales: big, slow, far out. They rise, breathe, and roll back down with the fluke in the air. */
  const whaleMat = own(new T.MeshLambertMaterial({ color: 0x354b5c }));
  const bellyMat = own(new T.MeshLambertMaterial({ color: 0x8199a6 }));
  const finMat = own(new T.MeshLambertMaterial({ color: 0x2a3d4c, side: T.DoubleSide }));
  const ball = own(new T.SphereGeometry(1, 16, 12));
  const dorsalGeo = own(finGeometry(T, [0, 0, 1.2], [0, 0.95, -0.7], [0, 0, -1.3]));
  const flipperGeo = own(finGeometry(T, [0, 0, 1.2], [1.7, -0.25, -1.1], [0.2, 0, 0.2]));
  const flukeGeo = own(
    (() => {
      const g = new T.BufferGeometry();
      const v = [0, 0, 0.4, 0.45, 0, -0.2, 2.4, 0.12, -1.5, 0.35, 0, -0.95, -0.35, 0, -0.95, -2.4, 0.12, -1.5, -0.45, 0, -0.2];
      g.setAttribute("position", new T.Float32BufferAttribute(v, 3));
      g.setIndex([0, 1, 2, 0, 2, 3, 0, 4, 5, 0, 5, 6]);
      g.computeVertexNormals();
      return g;
    })(),
  );
  const mist = (() => {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 64;
    const g = cv.getContext("2d");
    if (g) {
      const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grd.addColorStop(0, "rgba(255,255,255,.95)");
      grd.addColorStop(0.45, "rgba(235,245,250,.5)");
      grd.addColorStop(1, "rgba(220,235,245,0)");
      g.fillStyle = grd;
      g.fillRect(0, 0, 64, 64);
    }
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  })();
  const whales = Array.from({ length: o.small ? 2 : 3 }, (_, i) => {
    const g = new T.Group();
    const body = new T.Mesh(ball, whaleMat);
    body.scale.set(2.05, 2.15, 7.9);
    g.add(body);
    const belly = new T.Mesh(ball, bellyMat);
    belly.scale.set(1.75, 1.75, 7.1);
    belly.position.y = -0.5;
    g.add(belly);
    const dorsal = new T.Mesh(dorsalGeo, finMat);
    dorsal.position.set(0, 2.0, -2.4);
    g.add(dorsal);
    for (const side of [-1, 1]) {
      const flip = new T.Mesh(flipperGeo, finMat);
      flip.position.set(side * 1.8, -1.15, 2.9);
      flip.rotation.y = side * 0.5;
      g.add(flip);
    }
    const fluke = new T.Mesh(flukeGeo, finMat);
    fluke.position.set(0, 0.05, -7.5);
    g.add(fluke);
    g.frustumCulled = false;
    root.add(g);
    const mat = own(new T.SpriteMaterial({ map: mist, transparent: true, opacity: 0, depthWrite: false, fog: false, color: 0xf2fbff }));
    const spout = new T.Sprite(mat);
    spout.visible = false;
    root.add(spout);
    return {
      g,
      spout,
      mat,
      lane: o.shoreX + 105 + i * 95 + rand() * 30,
      dir: i % 2 ? -1 : 1,
      speed: 6.5 + rand() * 2.5,
      phase: rand() * 22,
      period: 23 + i * 4.5,
      size: 0.85 + rand() * 0.3,
    };
  });

  /* ---- bubbles: streams rising from the sea bed in the shallows and out in the deeper water */
  const bubbleGeo = own(new T.IcosahedronGeometry(1, o.small ? 1 : 2));
  const bubbleMat = own(
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      /* Clear in the middle, bright round the rim, with one glint on top. */
      vertexShader: `varying vec3 vN; varying vec3 vTo;
        void main() {
          vec4 at = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
          vTo = -at.xyz;
          gl_Position = projectionMatrix * at;
        }`,
      fragmentShader: `varying vec3 vN; varying vec3 vTo;
        void main() {
          float far = length(vTo);
          float rim = pow(1.0 - clamp(dot(normalize(vN), vTo / far), 0.0, 1.0), 2.0);
          float glint = smoothstep(0.9, 0.97, dot(normalize(vN), normalize(vec3(-0.35, 0.75, 0.55))));
          gl_FragColor = vec4(mix(vec3(0.55, 0.85, 0.95), vec3(1.0), glint), (0.1 + 0.65 * rim + 0.8 * glint) * (1.0 - smoothstep(5.0, 14.0, far)));
          #include <colorspace_fragment>
        }`,
    }),
  );
  const BUBBLES = o.small ? 130 : 280;
  const bubbleMesh = own(new T.InstancedMesh(bubbleGeo, bubbleMat, BUBBLES));
  bubbleMesh.frustumCulled = false;
  bubbleMesh.userData.noShade = true;
  bubbleMesh.renderOrder = 2;
  root.add(bubbleMesh);
  const VENTS = o.small ? 26 : 54;
  const vents = Array.from({ length: VENTS }, (_, i) => ({
    x: o.shoreX + 3 + rand() ** 1.4 * 115 + (i % 5 === 0 ? 85 : 0),
    z: o.fromZ + (o.toZ - o.fromZ) * ((i + rand()) / VENTS),
    d: 1.2 + rand() * 2.2,
    sp: 0.35 + rand() * 0.45,
    ph: rand(),
  }));

  const m = new T.Matrix4();
  const p = new T.Vector3();
  const q = new T.Quaternion();
  const e = new T.Euler();
  const s = new T.Vector3();
  const wing = new T.Euler();
  const bankQ = new T.Quaternion();

  const put = (mesh: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, pitch: number, bank: number, size: number) => {
    e.set(pitch, yaw, 0);
    wing.set(0, 0, bank);
    q.setFromEuler(e);
    bankQ.setFromEuler(wing);
    q.multiply(bankQ);
    p.set(x, y, z);
    s.setScalar(size);
    mesh.setMatrixAt(i, m.compose(p, q, s));
  };

  /** Where a whale is relative to the camera along the coast, so one is always out there somewhere. */
  const near = (now: number, w: (typeof whales)[number], camZ: number) => {
    const rel = ((((now * w.speed + w.phase * 40) % 1300) + 1300) % 1300) - 650;
    return camZ + rel * w.dir;
  };

  let last = NaN;
  return {
    /** `under` is true while the camera is below the surface: a school circles under it. */
    step(now: number, camX: number, camY: number, camZ: number, under: boolean) {
      if (now === last) return;
      const follow = 1 - Math.exp(-0.9 * Math.min(0.2, Math.max(0, now - last || 0)));
      last = now;

      /* ---- fish */
      let i = 0;
      for (const f of list) {
        const a0 = f.ph + now * f.sp;
        const cz = f.sz + Math.sin(a0) * f.r * 0.72;
        const cx = f.sx + Math.cos(a0) * f.r + bend(f.sz);
        const vx = -Math.sin(a0) * f.r * f.sp;
        const vz = Math.cos(a0) * f.r * 0.72 * f.sp;
        const speed = Math.hypot(vx, vz) || 1;
        const yaw = Math.atan2(vx, vz);
        const cycle = 4.5 + f.jump;
        const jt = (((now + f.jump * 1.7) % cycle) + cycle) % cycle;
        const jumping = jt < 1.05;
        /* From above only the one in the air can be seen, and from below only what is close. */
        if (under ? Math.hypot(cx - camX, cz - camZ) > 26 : !jumping) continue;
        for (let k = 0; k < (under ? f.n : 1); k++) {
          const size = 0.42 * (0.7 + ((k * 37 + i * 13) % 10) * 0.06);
          if (k === 0 && jumping) {
            /* The lead fish leaps clear of the water in a short arc. */
            const t = jt / 1.05;
            const ahead = (t - 0.5) * 2.2;
            put(fishMesh, i++, cx + (vx / speed) * ahead, o.sea + 4 * f.h * t * (1 - t) + 0.05, cz + (vz / speed) * ahead, yaw, -(1 - 2 * t) * 0.55, 0.15 * Math.sin(t * 6), size * 1.1);
          } else {
            const wob = now * (1.7 + (k % 3) * 0.4) + k * 1.9 + f.ph;
            const ox = Math.cos(wob) * 0.35 * size * 2;
            const oz = Math.sin(wob * 0.8) * 0.45 * size * 2;
            const wy = o.sea - f.depth - (k % 3) * 0.35 + Math.sin(wob * 1.3) * 0.12;
            put(fishMesh, i++, cx + ox, wy, cz + oz, yaw + Math.sin(wob) * 0.35, Math.sin(wob * 0.8) * 0.08, Math.sin(wob * 1.9) * 0.22, size);
          }
        }
      }
      /* Under water, a school keeps the swimmer company, circling out where it can be seen. */
      if (!under) school.on = false;
      else {
        if (!school.on) Object.assign(school, { x: camX, y: camY, z: camZ, on: true });
        school.x += (camX - school.x) * follow;
        school.y += (camY - school.y) * follow;
        school.z += (camZ - school.z) * follow;
      }
      for (let k = 0; under && k < CAMERA_FISH; k++) {
        const ring = k % 5;
        const turn = ring % 2 ? -1 : 1;
        const a = turn * now * (0.3 - ring * 0.045) + Math.floor(k / 5) * 0.16 + ring * 1.7 + Math.sin(k * 7.3) * 0.2;
        const r = 2.4 + ring * 1.1 + Math.sin(now * 0.4 + k) * 0.35;
        const x = school.x + Math.cos(a) * r;
        const z = school.z + Math.sin(a) * r;
        const top = o.sea - 0.6;
        const y = Math.min(top, Math.max(o.bed(x, z) + 0.3, school.y + Math.sin(ring * 2.7 + 0.6) * 1.1 + Math.sin(k * 2.7) * 0.45 + Math.sin(now * 0.7 + k) * 0.2));
        if (y < o.bed(x, z) + 0.1) continue;
        put(fishMesh, i++, x, y, z, turn > 0 ? -a : Math.PI - a, 0.1 * Math.sin(a * 2), 0.18 * Math.cos(now * 2 + k), 0.26 + ((k * 7) % 5) * 0.06 + ring * 0.03);
      }
      fishMesh.count = i;
      fishMesh.instanceMatrix.clearUpdateRanges();
      fishMesh.instanceMatrix.addUpdateRange(0, Math.max(1, i) * 16);
      fishMesh.instanceMatrix.needsUpdate = true;

      /* ---- dolphins leaping along the shore */
      dolfs.forEach((d, k) => {
        const rel = ((((now * d.speed + d.off) % 1000) + 1000) % 1000) - 500;
        const z = camZ + rel;
        const x = d.lane + bend(z) + Math.sin(now * 0.4 + k) * 1.5;
        const jp = (((now + d.off * 0.13) % d.cycle) + d.cycle) % d.cycle / d.cycle;
        if (jp < 0.34) {
          const t = jp / 0.34;
          put(dolfMesh, k, x, o.sea + 4 * 1.35 * t * (1 - t) + 0.04, z, Math.sin(now * 0.3 + k) * 0.12, -(1 - 2 * t) * 0.7, 0, d.size);
        } else put(dolfMesh, k, x, o.sea - 0.7, z, 0, 0, 0, 0.0001);
      });
      dolfMesh.instanceMatrix.needsUpdate = true;

      /* ---- bubbles: rising streams, and a swirl around the camera while the view is under water */
      const nearB = under ? 60 : 0;
      bubbleMesh.count = under ? BUBBLES : 0;
      for (let b = 0; b < bubbleMesh.count; b++) {
        if (b < nearB) {
          const a = b * 2.39996 + now * 0.22;
          const r = 0.9 + (b % 5) * 0.7;
          const t = ((((now * (0.35 + (b % 4) * 0.08) + b * 0.37) % 1) + 1) % 1);
          const y = Math.min(o.sea - 0.08, camY - 1.8 + t * 3.6);
          put(bubbleMesh, b, camX + Math.cos(a) * r, y, camZ + Math.sin(a) * r, 0, 0, 0, (0.012 + (b % 4) * 0.009) * (0.7 + 0.5 * t));
          continue;
        }
        const v = vents[b % VENTS];
        const k = Math.floor(b / VENTS);
        const t = ((((now * v.sp + v.ph + k * 0.29) % 1) + 1) % 1);
        const x = v.x + bend(v.z) + Math.sin(now * 0.8 + b * 1.7) * 0.14;
        const z = v.z + Math.cos(now * 0.6 + b * 0.9) * 0.14;
        put(bubbleMesh, b, x, o.sea - v.d + t * (v.d - 0.12), z, 0, 0, 0, (0.022 + (b % 5) * 0.014) * (0.75 + 0.45 * t));
      }
      if (under) bubbleMesh.instanceMatrix.needsUpdate = true;

      /* ---- whales */
      for (const w of whales) {
        const t = ((((now + w.phase) % w.period) + w.period) % w.period) / w.period;
        const z = near(now, w, camZ);
        let y = o.sea - 3.4;
        let pitch = 0;
        let spout = 0;
        if (t < 0.34) {
          /* Deep and level, a slow roll. */
          y = o.sea - 3.6 - 1.2 * Math.sin((t / 0.34) * Math.PI);
          pitch = 0.06 * Math.sin(now * 0.5 + w.phase);
        } else if (t < 0.5) {
          /* Rising: the back breaks the surface. */
          const u = (t - 0.34) / 0.16;
          const up = Math.sin(u * Math.PI * 0.5);
          y = o.sea - 3.6 + 2.3 * up;
          pitch = -0.1 * Math.sin(u * Math.PI);
          spout = u > 0.45 ? Math.sin(((u - 0.45) / 0.55) * Math.PI) : 0;
        } else if (t < 0.64) {
          /* Blowing, then rolling down: the fluke lifts clear of the water. */
          const u = (t - 0.5) / 0.14;
          y = o.sea - 1.3 - 3.9 * u * u;
          pitch = 0.46 * Math.sin(u * Math.PI) + 0.05;
          spout = u < 0.35 ? Math.sin((u / 0.35) * Math.PI) : 0;
        } else {
          const u = (t - 0.64) / 0.36;
          y = o.sea - 5.3 - 1.1 * Math.sin(u * Math.PI);
        }
        w.g.position.set(w.lane + bend(z) + Math.sin(now * 0.07 + w.phase) * 6, y, z);
        w.g.rotation.set(pitch, w.dir > 0 ? 0 : Math.PI, 0);
        w.g.scale.setScalar(w.size);
        w.spout.visible = spout > 0.02;
        if (w.spout.visible) {
          w.mat.opacity = 0.85 * spout;
          const sc = 0.8 + 4.2 * spout;
          w.spout.scale.set(sc, sc * 1.15, 1);
          w.spout.position.set(w.g.position.x, o.sea + 1.1 + 1.5 * spout, z + (w.dir > 0 ? 3.4 : -3.4));
        }
      }
    },
    dispose() {
      for (const w of whales) {
        root.remove(w.g, w.spout);
        w.mat.dispose();
      }
      root.remove(fishMesh, dolfMesh, bubbleMesh);
      for (const x of owned) x.dispose();
    },
  };
}
