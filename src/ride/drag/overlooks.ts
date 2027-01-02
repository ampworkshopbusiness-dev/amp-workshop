import type * as THREE from "three";
import { copy } from "../../data/copy";
import { CAR_SPEC, createCarKit, type CarVariant } from "../city/cars";
import type { Seat } from "../benches";
import type { Obstacle } from "../city/layout";
import { bend, climbAt, heading, rise } from "./layout";

type Three = typeof import("three");

/** The lots come round with the land, one every 1200 m, each on the brow of a hill. */
const EVERY = 1200;
const LOTS = Array.from({ length: 5 }, (_, i) => -600 - i * EVERY);
/** Across: the road's edge, where the lot starts behind its strip of scrub, and the curb on the sea side. */
const [IN, LOT, CURB] = [9.8, 13.6, 25.5];
/** Along: half the strip between the two mouths, and half of the whole thing. */
const [STRIP, HALF] = [28, 50];
/** How much farther out the cliff stands beside a lot. */
export const SHELF = 12.8;
const off = (z: number): number => Math.abs((((-z % EVERY) + EVERY) % EVERY) - 600);
/** 1 beside a lot, fading to 0 up and down the coast from it. */
export const shelfAt = (z: number): number => {
  const t = Math.min(1, Math.max(0, (off(z) - 54) / 34));
  return 1 - t * t * (3 - 2 * t);
};
/** The pavement, from and to, across the road, this far along from the middle of a lot. The mouths open at a slant. */
const span = (d: number): [number, number] => [d < STRIP ? LOT : Math.max(IN, LOT - (d - STRIP) / 1.2), Math.min(CURB, IN + (HALF - d) * 1.32)];
/** Is this on the paved part of a lot? `pad` widens it. */
export const onOverlook = (x: number, z: number, pad = 0): boolean => {
  if (x < IN - pad || x > CURB + pad) return false;
  const [from, to] = span(Math.max(0, off(z) - pad));
  return off(z) < HALF + pad && x > from - pad && x < to + pad;
};

/** Gravelly old parking lots above the beach: a long strip of worn tar beside the highway, wooden posts along it, and cars nosed up to the curb. */
export function createOverlooks(T: Three, root: THREE.Object3D, own: <X extends { dispose(): void }>(x: X) => X, bush: THREE.BufferGeometry, leaves: THREE.Material) {
  const seats: Seat[] = [];
  let seed = 6151;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const words = copy.labs.ride.overlook;
  const solid: Obstacle[] = [];
  const paint = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    const cv = document.createElement("canvas");
    [cv.width, cv.height] = [w, h];
    const g = cv.getContext("2d");
    if (g) {
      g.textAlign = "center";
      g.textBaseline = "middle";
      draw(g);
    }
    const tex = own(new T.CanvasTexture(cv));
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  };

  /* Every box is one draw, and so is every post. */
  const o = new T.Object3D();
  const batch = (geo: THREE.BufferGeometry) => {
    const list: [THREE.Matrix4, THREE.Color][] = [];
    return {
      add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: THREE.ColorRepresentation) {
        /* Laid out on the straight plan, then turned and tipped with the road. */
        o.position.set(x + bend(z), y + rise(z), z);
        o.rotation.set(Math.atan(climbAt(z)), -heading(z), 0, "YXZ");
        o.scale.set(sx, sy, sz);
        o.updateMatrix();
        list.push([o.matrix.clone(), new T.Color(color)]);
      },
      done() {
        const mesh = own(new T.InstancedMesh(own(geo), own(new T.MeshLambertMaterial({ color: 0xffffff })), list.length));
        list.forEach(([m, c], i) => {
          mesh.setMatrixAt(i, m);
          mesh.setColorAt(i, c);
        });
        mesh.geometry.userData.stretched = true;
    mesh.material.userData.noGrain = true;
        root.add(mesh);
      },
    };
  };
  const box = batch(new T.BoxGeometry(1, 1, 1));
  const post = batch(new T.CylinderGeometry(0.5, 0.5, 1, 10));
  const pos: number[] = [];
  const uv: number[] = [];
  const signs: [THREE.Texture, number, number, number, number, number, number][] = [];
  const blue = (g: CanvasRenderingContext2D, w: number, h: number) => {
    g.fillStyle = "#1c5fb8";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = "#f3f6fa";
    g.lineWidth = 7;
    g.strokeRect(8, 8, w - 16, h - 16);
  };
  const plaque = paint(1024, 232, (g) => {
    g.fillStyle = "#e3b32c";
    g.fillRect(0, 0, 1024, 232);
    g.strokeStyle = g.fillStyle = "#3b2a14";
    g.lineWidth = 8;
    g.strokeRect(16, 16, 992, 200);
    g.font = "700 84px Georgia, serif";
    g.fillText(words.plaque, 512, 122, 930);
  });
  const here = paint(256, 256, (g) => {
    blue(g, 256, 256);
    g.font = "800 140px Arial, sans-serif";
    g.fillText(words.park, 128, 102);
    g.font = "700 38px Arial, sans-serif";
    g.fillText(words.sign, 128, 208, 220);
  });
  const ahead = paint(512, 160, (g) => {
    blue(g, 512, 160);
    g.font = "800 112px Arial, sans-serif";
    g.fillText(words.park, 130, 86);
    g.lineWidth = 20;
    g.lineCap = g.lineJoin = "round";
    g.beginPath();
    g.moveTo(240, 80);
    g.lineTo(430, 80);
    g.moveTo(385, 40);
    g.lineTo(430, 80);
    g.lineTo(385, 120);
    g.stroke();
  });
  const arrow = paint(64, 128, (g) => {
    g.fillStyle = "rgba(232,234,232,.82)";
    g.beginPath();
    g.moveTo(32, 4);
    g.lineTo(60, 58);
    g.lineTo(40, 58);
    g.lineTo(40, 124);
    g.lineTo(24, 124);
    g.lineTo(24, 58);
    g.lineTo(4, 58);
    g.fill();
    /* Years of tires have worn it through. */
    g.globalCompositeOperation = "destination-out";
    for (let i = 0; i < 240; i++) g.fillRect(rand() * 64, rand() * 128, 1 + rand() * 3, 1 + rand() * 2);
  });
  const notice = paint(256, 176, (g) => {
    g.fillStyle = "#d8cfb6";
    g.fillRect(0, 0, 256, 176);
    /* A map of the cove, a tide table and a few old notices. */
    g.fillStyle = "#7fa9b8";
    g.fillRect(12, 12, 112, 100);
    g.fillStyle = "#a9a06c";
    g.beginPath();
    g.moveTo(12, 12);
    g.lineTo(58, 12);
    g.quadraticCurveTo(38, 60, 66, 112);
    g.lineTo(12, 112);
    g.fill();
    g.fillStyle = "#f4f1e6";
    for (const [x, y, w, h] of [[136, 12, 50, 66], [194, 16, 50, 58], [136, 90, 108, 70], [14, 122, 108, 42]]) g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(50,48,44,.55)";
    for (const [x, y, w, n] of [[141, 20, 40, 7], [199, 24, 38, 6], [142, 98, 94, 8], [20, 128, 94, 4]]) for (let i = 0; i < n; i++) g.fillRect(x, y + i * 8, w * (0.6 + rand() * 0.4), 3);
  });
  const [WOOD, DARK, STEEL, YELLOW, NAVY] = [0x6d4a30, 0x46301f, 0x6d747a, 0xd9a520, 0x2b2a52];
  const shade = (hex: number, by = 0.16) => new T.Color(hex).multiplyScalar(1 - by / 2 + rand() * by);
  const scrub: THREE.Matrix4[] = [];
  const grow = (x: number, z: number, size: number) => {
    o.position.set(x + bend(z), rise(z) - 0.1, z);
    o.rotation.set(0, rand() * 6, 0);
    o.scale.set(size, size * (0.5 + rand() * 0.3), size);
    o.updateMatrix();
    scrub.push(o.matrix.clone());
  };
  /* What the cars mirror: pale sky over a dark line of hills. */
  const sheen = paint(64, 32, (g) => {
    const grd = g.createLinearGradient(0, 0, 0, 32);
    for (const [at, c] of [[0, "#cfe0ee"], [0.48, "#9fb4bd"], [0.52, "#33372f"], [1, "#4a4a48"]] as const) grd.addColorStop(at, c);
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 32);
  });
  sheen.mapping = T.EquirectangularReflectionMapping;
  const soft = paint(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grd.addColorStop(0, "#fff");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  });
  const cars = createCarKit(T, own, { soft, reflection: sheen });
  const KINDS: CarVariant[] = ["suv", "sedan", "van", "pickup", "suv", "sedan", "sports"];
  const PAINTS = [0xe9ebee, 0xf2f3f1, 0xc9ced6, 0xe9ebee, 0x20262e, 0x24466f, 0x8c1f22, 0x6d7178, 0xefeee8];

  for (const z of LOTS) {
    /* Pavement in short rows, so it follows the curve and the hill. */
    for (let d = -HALF; d < HALF; d += 2) {
      const [a, b] = [span(Math.abs(d)), span(Math.abs(d + 2))];
      const corner = (x: number, at: number) => {
        pos.push(x + bend(z + at), rise(z + at) + 0.014, z + at);
        uv.push(x / 13, at / 13);
      };
      corner(a[0], d), corner(b[0], d + 2), corner(a[1], d);
      corner(a[1], d), corner(b[0], d + 2), corner(b[1], d + 2);
    }
    /* Faded bays against the curb. Some lines are all but gone. */
    for (let d = -28; d <= 28.1; d += 2.8) for (let i = 0; i < 4; i++) if (rand() > 0.14) box.add(21.2 + i * 1.15, 0.019, z + d, 1.05, 0.006, 0.1, shade(0xa9aaa6, 0.3));
    /* A low curb of old asphalt on the sea side, cracked into lengths. */
    for (let d = -40; d < 40; d += 2) {
      const at = Math.min(CURB, span(Math.abs(d + 1))[1]);
      box.add(at + 0.12, 0.05, z + d + 1, 0.3, 0.2, 1.94 - rand() * 0.1, shade(0x5d5f60));
    }
    /* Wooden posts between the highway and the lot, tops painted white over a yellow band. */
    for (let d = -STRIP + 1; d < STRIP; d += 2.25) {
      const x = 12.9 + (rand() - 0.5) * 0.14;
      const tall = 0.72 + rand() * 0.1;
      post.add(x, tall / 2, z + d, 0.2, tall, 0.2, shade(WOOD, 0.3));
      post.add(x, tall - 0.14, z + d, 0.212, 0.07, 0.212, YELLOW);
      post.add(x, tall + 0.015, z + d, 0.208, 0.05, 0.208, 0xe6e6e0);
      solid.push({ x, z: z + d, r: 0.13, h: tall + 0.05, kind: "prop" });
    }
    /* Yellow pipe gates, swung open beside each mouth. */
    for (const s of [-1, 1]) {
      const at = z + s * (STRIP + 1.5);
      for (const d of [0, 3.4]) {
        post.add(13.1, 0.55, at - s * d, 0.11, 1.1, 0.11, YELLOW);
        solid.push({ x: 13.1, z: at - s * d, r: 0.12, h: 1.1, kind: "prop" });
      }
      for (const y of [0.55, 1]) box.add(13.1, y, at - s * 1.7, 0.07, 0.07, 3.4, YELLOW);
      box.add(13.14, 0.78, at - s * 1.7, 0.02, 0.24, 0.5, 0xc23a2c);
      /* In at one end, out at the other. */
      signs.push([arrow, 14.2, 0.024, z + s * 39, 1, 2.6, NaN]);
    }
    /* Cars nosed up to the view, never in every bay. */
    const parked = cars.fleet(root, 11, false, true);
    parked.begin();
    let bay = 0;
    for (let d = -26.6, n = 0; d < 27 && n < 11; d += 2.8, bay++) {
      if (rand() < 0.5) continue;
      n++;
      const variant = KINDS[Math.floor(rand() * KINDS.length)];
      const [x, at] = [25.1 - CAR_SPEC[variant].len / 2 - rand() * 0.35, z + d + (rand() - 0.5) * 0.3];
      const yaw = -heading(at) + (rand() - 0.5) * 0.09 + (rand() < 0.25 ? Math.PI : 0);
      parked.add({ variant, x: x + bend(at), y: rise(at), z: at, yaw, pitch: 0, paint: new T.Color(PAINTS[Math.floor(rand() * PAINTS.length)]), spin: bay }, null, true);
      for (const k of [-1, 0, 1]) solid.push({ x: x + k * CAR_SPEC[variant].len * 0.33, z: at, r: CAR_SPEC[variant].wid * 0.48, h: 1.4, kind: "prop", what: "car" });
    }
    parked.end();
    /* The notice board under its little roof. */
    for (const s of [-1, 1]) {
      box.add(24, 1, z + 33 + s * 0.95, 0.14, 2, 0.14, DARK);
      box.add(24 + s * 0.3, 2.1, z + 33, 0.7, 0.07, 2.5, shade(DARK));
      solid.push({ x: 24, z: z + 33 + s * 0.8, r: 0.35, h: 2.1, kind: "prop" });
    }
    box.add(24, 1.25, z + 33, 0.1, 1.15, 1.8, WOOD);
    signs.push([notice, 23.93, 1.25, z + 33, 1.6, 1, -Math.PI / 2]);
    /* The restroom hut, past the end of the pavement. */
    const hut = z - 51;
    box.add(21, 1.25, hut, 3.2, 2.7, 4.2, 0x5b3f2b);
    for (let i = 0; i < 9; i++) box.add(19.38, 1.25, hut - 1.95 + i * 0.49, 0.05, 2.7, 0.42, shade(0x6b4b33, 0.2));
    for (const s of [-1, 1]) box.add(19.34, 1.05, hut + s, 0.06, 2.05, 0.9, 0x37434a);
    box.add(21, 2.68, hut, 3.9, 0.14, 4.9, 0x3b3f40);
    box.add(21, 2.86, hut, 2.3, 0.24, 4.7, 0x45494a);
    post.add(21.9, 3.3, hut + 1.2, 0.2, 1.3, 0.2, 0x2c2f30);
    for (const k of [-1.3, 0, 1.3]) for (const j of [-0.5, 0.5]) solid.push({ x: 21 + j, z: hut + k, r: 1.1, h: 2.7, kind: "prop" });
    /* Trash and recycling, a bench facing the water and a coin viewer. */
    for (const [d, c] of [[30.3, 0x3a3f3c], [29.4, 0x2d5579]] as const) {
      post.add(24.4, 0.5, z + d, 0.62, 1, 0.62, c);
      post.add(24.4, 1.02, z + d, 0.68, 0.08, 0.68, 0x1f2422);
      solid.push({ x: 24.4, z: z + d, r: 0.34, h: 1.05, kind: "prop" });
    }
    for (const dx of [-0.16, 0, 0.16]) box.add(23.6 + dx, 0.46, z - 32, 0.13, 0.05, 1.9, WOOD);
    for (const [x, y] of [[23.36, 0.68], [23.32, 0.86]]) box.add(x, y, z - 32, 0.04, 0.13, 1.9, WOOD);
    for (const s of [-1, 1]) {
      box.add(23.55, 0.22, z - 32 + s * 0.75, 0.46, 0.44, 0.08, STEEL);
      solid.push({ x: 23.55, z: z - 32 + s * 0.5, r: 0.32, h: 0.9, kind: "prop" });
    }
    seats.push({ x: 23.6 + bend(z - 32), y: rise(z - 32), z: z - 32, yaw: Math.PI / 2 + heading(z - 32) });
    post.add(24.5, 0.55, z - 34.5, 0.12, 1.1, 0.12, STEEL);
    box.add(24.52, 1.2, z - 34.5, 0.42, 0.26, 0.34, 0x5f7f8c);
    solid.push({ x: 24.5, z: z - 34.5, r: 0.18, h: 1.3, kind: "prop" });
    /* Signs: the big yellow one where you turn in, and a small one well before it. */
    signs.push([plaque, 13.2, 1.75, z + 54, 2.9, 0.72, 0]);
    box.add(13.2, 1.75, z + 53.96, 2.98, 0.8, 0.05, 0x7a5a1a);
    for (const s of [-1, 1]) {
      box.add(13.2 + s * 1.15, 1.1, z + 53.86, 0.14, 2.3, 0.14, NAVY);
      solid.push({ x: 13.2 + s * 1.15, z: z + 53.86, r: 0.12, h: 2.2, kind: "prop" });
    }
    for (const [tex, x, y, at, w, h] of [[here, 14.6, 2.1, z + 27.6, 0.8, 0.8], [ahead, 11.4, 2.05, z + 130, 1.72, 0.54]] as const) {
      signs.push([tex, x, y, at, w, h, 0]);
      box.add(x, y, at - 0.03, w, h, 0.04, 0x8b939b);
      post.add(x, y / 2, at - 0.08, 0.08, y + h * 0.8, 0.08, 0x7c848c);
      solid.push({ x, z: at - 0.08, r: 0.1, h: y + h / 2, kind: "prop" });
    }
    /* Coastal scrub: in the strip by the road, and crowding the edges of the tar. */
    for (let i = 0; i < 46; i++) grow(10.9 + rand() * 1.9, z + (rand() * 2 - 1) * (STRIP - 1.5), 0.22 + rand() * 0.34);
    for (let i = 0; i < 60; i++) grow(26.2 + rand() * 0.9, z + (rand() * 2 - 1) * 46, 0.25 + rand() * 0.45);
    for (let i = 0; i < 22; i++) grow(15 + rand() * 10, z - 54 - rand() * 7, 0.4 + rand() * 0.6);
    for (let i = 0; i < 26; i++) grow(16 + rand() * 9, z + 50 + rand() * 10, 0.35 + rand() * 0.6);
  }
  box.done();
  post.done();
  /* Everything solid was set down on the plan too. */
  for (const s of solid) {
    s.x += bend(s.z);
    s.h = (s.h ?? 0) + rise(s.z);
  }
  {
    const mesh = own(new T.InstancedMesh(bush, leaves, scrub.length));
    const tints = [0x9aa86a, 0xb7ad6c, 0x7f9356, 0xc08a5a].map((c) => new T.Color(c));
    scrub.forEach((m, i) => (mesh.setMatrixAt(i, m), mesh.setColorAt(i, tints[i % 4])));
    mesh.geometry.userData.stretched = true;
    mesh.material.userData.noGrain = true;
    mesh.userData.noShade = true;
    root.add(mesh);
  }

  /* Old tar: bleached gray, patched, cracked and sealed, with oil where cars have stood. */
  const tar = paint(1024, 1024, (g) => {
    g.fillStyle = "#85878a";
    g.fillRect(0, 0, 1024, 1024);
    const blot = (x: number, y: number, r: number, color: string, clear: string) => {
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, color);
      grd.addColorStop(1, clear);
      g.fillStyle = grd;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (let i = 0; i < 46; i++) rand() < 0.5 ? blot(rand() * 1024, rand() * 1024, 60 + rand() * 130, "rgba(168,164,152,.28)", "rgba(168,164,152,0)") : blot(rand() * 1024, rand() * 1024, 50 + rand() * 120, "rgba(58,60,64,.26)", "rgba(58,60,64,0)");
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = rand() < 0.5 ? "rgba(226,222,210,.16)" : "rgba(30,32,36,.2)";
      g.fillRect(rand() * 1024, rand() * 1024, 1 + rand() * 2, 1 + rand() * 2);
    }
    g.fillStyle = "rgba(72,74,78,.75)";
    g.fillRect(610, 180, 210, 130);
    g.fillRect(120, 660, 120, 240);
    const crack = (x: number, y: number, turn: number, n: number, wide: number, ink: string) => {
      g.strokeStyle = ink;
      g.lineWidth = wide;
      g.beginPath();
      g.moveTo(x, y);
      for (let i = 0; i < n; i++) g.lineTo((x += Math.cos(turn) * 16), (y += Math.sin((turn += (rand() - 0.5) * 0.9)) * 16));
      g.stroke();
    };
    for (let i = 0; i < 34; i++) crack(rand() * 1024, rand() * 1024, rand() * 6.3, 8 + rand() * 24, 1.2, "rgba(34,34,36,.6)");
    for (let i = 0; i < 9; i++) crack(rand() * 1024, rand() * 1024, rand() * 6.3, 20 + rand() * 30, 6, "rgba(38,40,43,.6)");
    for (let i = 0; i < 16; i++) blot(rand() * 1024, rand() * 1024, 14 + rand() * 24, "rgba(24,24,28,.5)", "rgba(24,24,28,0)");
    for (let i = 0; i < 14; i++) blot(rand() * 1024, rand() * 1024, 50 + rand() * 90, "rgba(190,160,112,.3)", "rgba(190,160,112,0)");
  });
  tar.wrapS = tar.wrapT = T.RepeatWrapping;
  const lot = own(new T.BufferGeometry());
  lot.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  lot.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  lot.computeVertexNormals();
  const tarMat = own(new T.MeshLambertMaterial({ map: tar, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  tarMat.userData.wet = 1;
  const floor = new T.Mesh(lot, tarMat);
  floor.frustumCulled = false;
  root.add(floor);

  /* One draw for each kind of sign. */
  for (const tex of [plaque, here, ahead, arrow, notice]) {
    const list = signs.filter((s) => s[0] === tex);
    const mesh = own(new T.InstancedMesh(own(new T.PlaneGeometry(1, 1)), own(new T.MeshLambertMaterial({ map: tex, ...(tex === arrow ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 } : {}) })), list.length));
    list.forEach(([, x, y, z, w, h, yaw], i) => mesh.setMatrixAt(i, new T.Matrix4().compose(new T.Vector3(x + bend(z), y + rise(z), z), new T.Quaternion().setFromEuler(Number.isNaN(yaw) ? new T.Euler(-Math.PI / 2 + Math.atan(climbAt(z)), 0, heading(z), "XYZ") : new T.Euler(0, yaw - heading(z), 0)), new T.Vector3(w, h, 1))));
    mesh.geometry.userData.stretched = true;
    mesh.material.userData.noGrain = true;
    root.add(mesh);
  }
  return { solid, seats };
}
