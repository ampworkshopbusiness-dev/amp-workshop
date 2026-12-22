/**
 * The city behind the front page: a wet neon street between skyscrapers, at night.
 *
 * Windows, signs and rain are drawn by small shaders rather than pictures, so they stay sharp on
 * any screen. The street is mirrored under a dark sheet of glass to look rained on. Scrolling the
 * page walks down the street.
 */
import * as T from "three";

const PINK = 0xff2f9e;
const CYAN = 0x1fe0ff;
const VIOLET = 0x8b4dff;
const AMBER = 0xffa52e;
const GREEN = 0x2effa4;
const NEON = [PINK, CYAN, VIOLET, CYAN, PINK, AMBER, GREEN];
const HAZE = 0x150a2e;

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FOG = `
  uniform float uTime;
  vec3 haze(vec3 c, float d, float y) {
    vec3 air = mix(vec3(0.20, 0.05, 0.30), vec3(0.02, 0.03, 0.10), smoothstep(-4.0, 70.0, y));
    return mix(c, air, 1.0 - exp(-d * d * 0.000085));
  }
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
`;

export function createNeonCity(host: HTMLElement, high: boolean, isStill: () => boolean) {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: high ? "high-performance" : "low-power" });
  let sharp = Math.min(devicePixelRatio || 1, high ? 2 : 1.25);
  renderer.setPixelRatio(sharp);
  const canvas = renderer.domElement;
  canvas.className = "city3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  host.appendChild(canvas);
  const scene = new T.Scene();
  scene.background = new T.Color(HAZE);
  const camera = new T.PerspectiveCamera(58, 1, 0.1, 400);
  const time = { value: 0 };
  const rand = seeded(20771);
  const dummy = new T.Object3D();
  const owned: { dispose(): void }[] = [];
  const own = <O extends { dispose(): void }>(o: O): O => (owned.push(o), o);

  /* Sky: dark above, a magenta glow where the street ends. */
  const sky = new T.Mesh(
    own(new T.PlaneGeometry(2, 2)),
    own(
      new T.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: { uTime: time },
        vertexShader: `varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
        fragmentShader: `varying vec2 v; void main() {
          float d = length((v - vec2(0.5, 0.42)) * vec2(1.1, 1.7));
          vec3 c = mix(vec3(0.62, 0.10, 0.55), vec3(0.10, 0.05, 0.26), smoothstep(0.0, 0.42, d));
          c = mix(c, vec3(0.015, 0.02, 0.06), smoothstep(0.3, 0.95, d));
          gl_FragColor = vec4(c, 1.0);
        }`,
      }),
    ),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  scene.add(sky);

  const city = new T.Group();
  scene.add(city);

  /* ---- towers ---- */
  interface Tower { x: number; z: number; w: number; d: number; y: number; h: number; seed: number; hue: number }
  const towers: Tower[] = [];
  const add = (x: number, z: number, w: number, d: number, h: number) => {
    const seed = rand();
    const hue = NEON[Math.floor(rand() * NEON.length)];
    const steps = h > 30 ? 3 : h > 18 ? 2 : 1;
    let y = 0;
    for (let i = 0; i < steps; i++) {
      const k = 1 - i * 0.22;
      const part = i === steps - 1 ? h - y : h * (0.5 - i * 0.12);
      towers.push({ x, z, w: w * k, d: d * k, y, h: part, seed: seed + i * 0.13, hue });
      y += part;
    }
    return { hue, h };
  };
  const signs: { x: number; y: number; z: number; w: number; h: number; hue: number; kind: number; seed: number }[] = [];
  const LONG = 230;
  for (const side of [-1, 1]) {
    for (let z = 12; z > -LONG; ) {
      const d = 9 + rand() * 8;
      const w = 10 + rand() * 6;
      const h = 14 + rand() * 34;
      const t = add(side * (9.5 + w / 2), z - d / 2, w, d - 1.2, h);
      /* Blade signs hang over the pavement, facing whoever walks up the street. */
      const n = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < n; i++) {
        const tall = rand() < 0.65;
        const sh = tall ? 3.5 + rand() * 5 : 1.4 + rand() * 1.2;
        const sw = tall ? 1.3 + rand() * 0.8 : 2.4 + rand() * 1.2;
        const y = 4.2 + i * 6 + rand() * 2 + sh / 2;
        if (y + sh / 2 > t.h) break;
        signs.push({ x: side * (9.4 - sw / 2), y, z: z - 0.6 - rand() * (d - 3), w: sw, h: sh, hue: NEON[Math.floor(rand() * NEON.length)], kind: Math.floor(rand() * 5), seed: rand() });
      }
      z -= d;
    }
    for (let z = 0; z > -LONG - 20; z -= 19 + rand() * 6) add(side * (30 + rand() * 7), z, 13 + rand() * 5, 13 + rand() * 4, 38 + rand() * 48);
    if (high) for (let z = -20; z > -LONG - 20; z -= 27 + rand() * 8) add(side * (56 + rand() * 12), z, 18 + rand() * 6, 18, 60 + rand() * 60);
  }
  const boxGeo = own(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const inst = boxGeo.clone() as T.BufferGeometry;
  owned.push(inst);
  const color = new T.Color();
  inst.setAttribute("aSize", new T.InstancedBufferAttribute(new Float32Array(towers.flatMap((t) => [t.w, t.h, t.d])), 3));
  inst.setAttribute("aHue", new T.InstancedBufferAttribute(new Float32Array(towers.flatMap((t) => color.set(t.hue).toArray())), 3));
  inst.setAttribute("aSeed", new T.InstancedBufferAttribute(new Float32Array(towers.map((t) => t.seed)), 1));
  const towerMat = own(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { uTime: time },
      vertexShader: `
        attribute vec3 aSize; attribute vec3 aHue; attribute float aSeed;
        varying vec3 vP; flat varying vec3 vN; flat varying vec3 vSize; flat varying vec3 vHue; flat varying float vSeed; varying float vD; varying float vY;
        void main() {
          vP = position * aSize; vN = normal; vSize = aSize; vHue = aHue; vSeed = aSeed;
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec4 e = viewMatrix * w;
          vD = -e.z; vY = abs(w.y);
          gl_Position = projectionMatrix * e;
        }`,
      fragmentShader: `
        varying vec3 vP; flat varying vec3 vN; flat varying vec3 vSize; flat varying vec3 vHue; flat varying float vSeed; varying float vD; varying float vY;
        ${FOG}
        void main() {
          vec3 base = vec3(0.022, 0.026, 0.055) * (0.7 + vSeed * 0.6);
          vec3 c = base;
          if (abs(vN.y) < 0.5) {
            bool side = abs(vN.x) > 0.5;
            float u = side ? vP.z : vP.x;
            float wide = side ? vSize.z : vSize.x;
            vec2 pitch = vec2(1.05 + floor(vSeed * 3.0) * 0.28, 1.55);
            vec2 g = vec2(u + wide * 0.5, vP.y) / pitch;
            vec2 id = floor(g);
            vec2 f = fract(g);
            vec2 aa = fwidth(g) + 0.001;
            vec2 m = smoothstep(vec2(0.18, 0.22), vec2(0.18, 0.22) + aa, f) * (1.0 - smoothstep(vec2(0.82, 0.76) - aa, vec2(0.82, 0.76), f));
            float far = clamp(max(aa.x, aa.y) * 1.4 - 0.2, 0.0, 1.0);
            float pane = mix(m.x * m.y, 0.36, far);
            float r = hash(id + floor(vSeed * 91.0) + (side ? 17.0 : 0.0));
            float slot = floor(uTime * 0.12 + r * 9.0);
            float on = step(0.52, hash(id + vec2(slot * 3.0 + floor(vSeed * 50.0), 7.0)));
            on = mix(on, 0.42, far);
            vec3 tint = mix(vec3(1.0, 0.72, 0.42), vHue, step(0.55, fract(r * 7.3)));
            tint = mix(tint, vec3(0.55, 0.85, 1.0), step(0.86, fract(r * 3.1)));
            c += tint * pane * on * (0.35 + 0.65 * fract(r * 5.7)) * 0.95;
            /* Tubes up the corners and a band of light that climbs the tower. */
            float edge = min(u + wide * 0.5, wide * 0.5 - u);
            float tube = smoothstep(0.24, 0.10, edge) + 0.35 * smoothstep(1.3, 0.0, edge);
            float lit = step(0.35, fract(vSeed * 5.3));
            c += vHue * tube * lit * (0.75 + 0.25 * sin(uTime * 1.3 + vSeed * 40.0));
            float climb = fract(vP.y / 46.0 - uTime * 0.05 - vSeed);
            c += vHue * smoothstep(0.03, 0.0, abs(climb - 0.5)) * 0.55 * step(0.5, fract(vSeed * 9.1));
            float crown = smoothstep(0.5, 0.2, vSize.y - vP.y);
            c += vHue * crown * 1.1;
            /* The street lights the lower floors. */
            c += mix(vec3(0.32, 0.05, 0.28), vHue * 0.4, 0.4) * exp(-vY * 0.16) * 0.7;
          }
          gl_FragColor = vec4(haze(c, vD, vY), 1.0);
        }`,
    }),
  );
  const block = new T.InstancedMesh(inst, towerMat, towers.length);
  block.frustumCulled = false;
  towers.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.scale.set(t.w, t.h, t.d);
    dummy.updateMatrix();
    block.setMatrixAt(i, dummy.matrix);
  });
  city.add(block);

  /* ---- signs: moving light, no words ---- */
  const signGeo = own(new T.PlaneGeometry(1, 1)) as T.BufferGeometry;
  signGeo.setAttribute("aHue", new T.InstancedBufferAttribute(new Float32Array(signs.flatMap((s) => color.set(s.hue).toArray())), 3));
  signGeo.setAttribute("aKind", new T.InstancedBufferAttribute(new Float32Array(signs.flatMap((s) => [s.kind, s.seed, s.w, s.h])), 4));
  const signMat = own(
    new T.ShaderMaterial({
      side: T.DoubleSide,
      uniforms: { uTime: time },
      vertexShader: `
        attribute vec3 aHue; attribute vec4 aKind; flat varying vec3 vHue; flat varying vec4 vK; varying vec2 v; varying float vD; varying float vY;
        void main() { v = uv; vHue = aHue; vK = aKind; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vec4 e = viewMatrix * w; vD = -e.z; vY = abs(w.y); gl_Position = projectionMatrix * e; }`,
      fragmentShader: `
        flat varying vec3 vHue; flat varying vec4 vK; varying vec2 v; varying float vD; varying float vY;
        ${FOG}
        float line(float d, float w) { float a = fwidth(d) + 0.002; return 1.0 - smoothstep(w - a, w + a, abs(d)); }
        void main() {
          vec2 p = (v - 0.5) * vK.zw;
          vec2 h = vK.zw * 0.5;
          float t = uTime * (0.5 + vK.y) + vK.y * 20.0;
          float e = min(h.x - abs(p.x), h.y - abs(p.y));
          float k = line(e - 0.12, 0.06);
          vec3 other = vHue.gbr;
          float s = 0.0;
          if (vK.x < 0.5) { s = line(fract(p.y * 0.9 + abs(p.x) * 0.8 - t) - 0.5, 0.13); }
          else if (vK.x < 1.5) { s = line(fract(length(p) * 1.1 - t * 0.7) - 0.5, 0.12); }
          else if (vK.x < 2.5) { float c = floor((v.x) * 6.0); s = step(v.y, 0.2 + 0.6 * abs(sin(t * 1.6 + c * 1.9))) * step(0.18, fract(v.x * 6.0)) * step(0.3, fract(v.y * vK.w * 3.0)); }
          else if (vK.x < 3.5) { vec2 q = p / min(h.x, h.y); s = step(abs(q.x + q.y * 0.35 - 0.12), 0.24) * step(0.0, q.y) * step(q.y, 0.85) + step(abs(q.x + q.y * 0.35 + 0.12), 0.24) * step(q.y, 0.06) * step(-0.85, q.y); s *= 0.65 + 0.35 * sin(t * 4.0); }
          else { s = step(0.45, hash(floor(vec2(v.x * 3.0, v.y * vK.w * 1.8 - floor(t * 1.4))))) * step(0.16, fract(v.x * 3.0)) * step(0.22, fract(v.y * vK.w * 1.8)); }
          s *= step(0.25, e);
          float flick = 0.86 + 0.14 * step(0.08, hash(vec2(floor(uTime * 9.0), vK.y * 77.0)));
          vec3 c = vHue * 0.10 + (vHue * k * 1.5 + mix(vHue, other, 0.45) * s * 1.25) * flick;
          gl_FragColor = vec4(haze(c, vD, vY), 1.0);
        }`,
    }),
  );
  const board = new T.InstancedMesh(signGeo, signMat, signs.length);
  board.frustumCulled = false;
  signs.forEach((s, i) => {
    dummy.position.set(s.x, s.y, s.z);
    dummy.scale.set(s.w, s.h, 1);
    dummy.updateMatrix();
    board.setMatrixAt(i, dummy.matrix);
  });
  city.add(board);

  /* ---- light: traffic on the road and in the air, all one instanced mesh ---- */
  const cars = Array.from({ length: high ? 88 : 36 }, (_, i) => {
    const air = i % 5 > 1;
    const dir = i % 2 ? 1 : -1;
    return { x: dir * (air ? 2 + rand() * 5 : 1.6 + (i % 3) * 1.6), y: air ? 13 + Math.floor(rand() * 4) * 5.5 : 0.55, z: -rand() * LONG, v: dir * (air ? 20 + rand() * 16 : 11 + rand() * 7), long: air ? 3.6 : 1.5 };
  });
  const glow = own(new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  const lights = new T.InstancedMesh(own(new T.BoxGeometry(1, 1, 1)), glow, cars.length * 2);
  lights.frustumCulled = false;
  cars.forEach((c, i) => {
    /* Coming at you: white and blue. Going away: red and pink. */
    color.set(c.v > 0 ? (c.long > 2 ? 0x9fe8ff : 0xfff1d0) : c.long > 2 ? 0xff4fa3 : 0xff2338);
    lights.setColorAt(i * 2, color);
    lights.setColorAt(i * 2 + 1, color);
  });
  city.add(lights);

  /* A train on a track over the street. */
  const track = new T.Group();
  const dark = own(new T.MeshBasicMaterial({ color: 0x0b0a1c }));
  const rail = new T.Mesh(own(new T.BoxGeometry(160, 0.7, 2.4)), dark);
  const strip = new T.Mesh(own(new T.BoxGeometry(160, 0.14, 0.1)), own(new T.MeshBasicMaterial({ color: CYAN })));
  strip.position.set(0, -0.1, 1.26);
  track.add(rail, strip);
  track.position.set(0, 11.5, -58);
  const train = new T.Group();
  const lit = own(new T.MeshBasicMaterial({ color: 0xffdf9e }));
  for (let i = 0; i < 5; i++) {
    const car = new T.Mesh(own(new T.BoxGeometry(9.4, 2.4, 2.2)), dark);
    car.position.set(i * 9.8, 1.6, 0);
    const pane = new T.Mesh(own(new T.PlaneGeometry(8.6, 0.8)), lit);
    pane.position.set(i * 9.8, 1.95, 1.12);
    const trim = new T.Mesh(own(new T.PlaneGeometry(9.4, 0.12)), own(new T.MeshBasicMaterial({ color: PINK })));
    trim.position.set(i * 9.8, 1.0, 1.13);
    train.add(car, pane, trim);
  }
  track.add(train);
  city.add(track);

  /* Lane lines and lit curbs. */
  const paint = (hex: number, x: number, w: number, gap: number) => {
    const n = gap ? Math.floor(LONG / gap) : 1;
    const m = new T.InstancedMesh(own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), own(new T.MeshBasicMaterial({ color: hex })), n);
    for (let i = 0; i < n; i++) {
      dummy.position.set(x, 0.03, gap ? 10 - i * gap : 10 - LONG / 2);
      dummy.scale.set(w, 1, gap ? gap * 0.45 : LONG);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.frustumCulled = false;
    scene.add(m);
  };
  paint(0x6b7bb8, 0, 0.14, 6);
  for (const s of [-1, 1]) paint(s < 0 ? PINK : CYAN, s * 7.1, 0.12, 0);

  /* The wet road: everything above, upside down, under dark glass. */
  const wet = city.clone();
  wet.scale.y = -1;
  scene.add(wet);
  const wetLights = wet.children[2] as T.InstancedMesh;
  const wetTrain = wet.children[3].children[2];
  wetLights.instanceMatrix = lights.instanceMatrix;
  const ground = new T.Mesh(
    own(new T.PlaneGeometry(400, 400).rotateX(-Math.PI / 2)),
    own(
      new T.ShaderMaterial({
        transparent: true,
        uniforms: { uTime: time },
        vertexShader: `varying vec3 w; varying float vD; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; vec4 e = viewMatrix * p; vD = -e.z; gl_Position = projectionMatrix * e; }`,
        fragmentShader: `varying vec3 w; varying float vD;
          ${FOG}
          float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
          void main() {
            float puddle = smoothstep(0.5, 0.56, n2(w.xz * vec2(0.42, 0.17)) * 0.75 + n2(w.xz * vec2(1.7, 0.8)) * 0.25);
            float road = 1.0 - step(7.1, abs(w.x));
            float solid = mix(0.93, mix(0.86, 0.22, puddle), road);
            vec3 c = haze(vec3(0.02, 0.018, 0.045), vD, 0.0);
            /* Rings where the rain lands, only in the puddles. */
            vec2 q = w.xz * 1.6; vec2 id = floor(q); float t = fract(uTime * 0.9 + hash(id));
            float r = length(fract(q) - 0.5);
            float ring = smoothstep(0.05, 0.0, abs(r - t * 0.45)) * (1.0 - t) * puddle * road * exp(-vD * 0.05);
            gl_FragColor = vec4(c + vec3(0.3, 0.42, 0.6) * ring, max(solid, ring * 0.6));
          }`,
      }),
    ),
  );
  scene.add(ground);

  /* Rain. */
  const drops = high ? 900 : 260;
  const rainPos = new Float32Array(drops * 6);
  for (let i = 0; i < drops; i++) {
    const [x, y, z] = [(rand() - 0.5) * 46, rand() * 34, -rand() * 60];
    rainPos.set([x, y, z, x + 0.03, y + 0.75, z], i * 6);
  }
  const rainGeo = own(new T.BufferGeometry());
  rainGeo.setAttribute("position", new T.BufferAttribute(rainPos, 3));
  const rain = new T.LineSegments(
    rainGeo,
    own(
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        uniforms: { uTime: time },
        vertexShader: `uniform float uTime; void main() { vec3 p = position; float fall = uTime * 24.0; float top = floor(float(gl_VertexID) / 2.0); p.y = mod(position.y - fall - mod(top, 7.0), 34.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
        fragmentShader: `void main() { gl_FragColor = vec4(0.45, 0.65, 1.0, 0.13); }`,
      }),
    ),
  );
  rain.frustumCulled = false;
  scene.add(rain);

  /* ---- movement ---- */
  const aim = { x: 0, y: 0 };
  const eye = { x: 0, y: 0, z: 0 };
  const step = (dt: number) => {
    time.value += dt;
    const t = time.value;
    const page = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const walk = Math.min(1, Math.max(0, scrollY / page));
    const k = dt ? 1 - Math.exp(-dt * 2.6) : 1;
    eye.x += (aim.x * 1.6 - eye.x) * k;
    eye.y += (aim.y * 0.9 - eye.y) * k;
    eye.z += (walk * 72 - eye.z) * k;
    camera.position.set(eye.x + Math.sin(t * 0.13) * 0.5, 5.6 + eye.y + walk * 5, 17 - eye.z);
    camera.lookAt(eye.x * 0.4, 10.5 + walk * 3, -46 - eye.z);
    rain.position.z = camera.position.z - 2;
    cars.forEach((c, i) => {
      c.z += c.v * dt;
      if (c.z > 24) c.z = -LONG;
      if (c.z < -LONG) c.z = 24;
      for (const s of [0, 1]) {
        dummy.position.set(c.x + (s ? 0.55 : -0.55), c.y, c.z);
        dummy.scale.set(0.2, 0.13, c.long);
        dummy.updateMatrix();
        lights.setMatrixAt(i * 2 + s, dummy.matrix);
      }
    });
    lights.instanceMatrix.needsUpdate = true;
    train.position.x = ((t * 22) % 260) - 150;
    if (wetTrain) wetTrain.position.x = train.position.x;
  };

  let raf = 0;
  let last = 0;
  let slow = 0;
  let seen = true;
  let still = isStill();
  const paintOnce = () => renderer.render(scene, camera);
  /* A ride, the garage and the lab fill the screen with their own 3D, so this one stops. */
  const covered = () => document.documentElement.classList.contains("in-ride") || document.documentElement.classList.contains("in-garage");
  const frame = (now: number) => {
    raf = 0;
    if (still || !seen || document.hidden || covered()) return;
    /* The light version runs at half speed, so the page in front of it always wins. */
    if (!high && now - last < 30) {
      raf = requestAnimationFrame(frame);
      return;
    }
    const gap = (now - last) / 1000;
    last = now;
    /* A phone that cannot keep up gets a softer picture, never a choppy page. */
    slow = gap > (high ? 0.03 : 0.055) && gap < 0.4 ? slow + gap : Math.max(0, slow - gap * 2);
    if (slow > 1.5 && sharp > 0.8) {
      slow = 0;
      sharp = Math.max(0.8, sharp * 0.78);
      renderer.setPixelRatio(sharp);
      size();
    }
    step(Math.min(0.05, gap));
    paintOnce();
    raf = requestAnimationFrame(frame);
  };
  const kick = () => {
    if (raf || still || !seen || document.hidden || covered()) return;
    last = performance.now();
    raf = requestAnimationFrame(frame);
  };
  function size() {
    const [w, h] = [host.clientWidth || innerWidth, host.clientHeight || innerHeight];
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 72 : 56;
    camera.updateProjectionMatrix();
    if (still) paintOnce();
  }
  const onMove = (e: PointerEvent) => {
    aim.x = (e.clientX / Math.max(1, innerWidth)) * 2 - 1;
    aim.y = 1 - (e.clientY / Math.max(1, innerHeight)) * 2;
  };
  const onMotion = () => {
    still = isStill();
    if (still) {
      cancelAnimationFrame(raf);
      raf = 0;
      paintOnce();
    } else kick();
  };
  addEventListener("pointermove", onMove, { passive: true });
  document.addEventListener("visibilitychange", kick);
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  calm.addEventListener("change", onMotion);
  const watchMotion = new MutationObserver(onMotion);
  watchMotion.observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion", "class"] });
  const io = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting;
    kick();
  });
  io.observe(host);
  const ro = new ResizeObserver(size);
  ro.observe(host);
  time.value = 4;
  size();
  step(0);
  paintOnce();
  kick();

  return () => {
    cancelAnimationFrame(raf);
    seen = false;
    removeEventListener("pointermove", onMove);
    document.removeEventListener("visibilitychange", kick);
    calm.removeEventListener("change", onMotion);
    watchMotion.disconnect();
    io.disconnect();
    ro.disconnect();
    for (const o of owned) o.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}
