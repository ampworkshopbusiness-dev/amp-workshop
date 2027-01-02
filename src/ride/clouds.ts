import type * as THREE from "three";
import type { TimeOfDay } from "../config/rooms";
import { lowSun, sunAt, type SunMap } from "./sunlight";

type Three = typeof import("three");

/* Clouds with real depth: a ray is walked through a layer of noise once for every point of the sky,
   while the map loads, and the result is kept as a picture. Riding under it costs one look-up. */
const BAKE = /* glsl */ `
varying vec2 vUv; uniform vec3 sun; uniform float cover; uniform int steps;
float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
/* Billows: flat underneath, heaped on top. h runs 0 to 1 through the layer. */
float cloud(vec3 p, float h, bool fine){
  float big = n3(p * 0.42 + 7.0) * 0.62 + n3(p * 1.05) * 0.38;
  float shape = big - cover - 0.34 * h * h - 0.12 * (1.0 - smoothstep(0.0, 0.12, h));
  if (shape < -0.12) return 0.0;
  float bump = n3(p * 2.6) * 0.5 + n3(p * 5.7) * 0.26;
  if (fine) bump += n3(p * 12.0) * 0.15 + n3(p * 25.0) * 0.09;
  return clamp((shape + (bump - 0.5) * 0.36) * 5.5, 0.0, 1.0);
}
void main(){
  float a = vUv.x * 6.2831853, el = pow(vUv.y, 1.7) * 1.5707963;
  vec3 d = vec3(cos(a) * cos(el), sin(el), sin(a) * cos(el));
  /* The layer bends down with the earth, so far clouds bunch up toward the horizon. */
  float R = 90.0, lo = 1.6, hi = 2.75;
  float b = R * d.y, t0 = -b + sqrt(b * b + 2.0 * R * lo + lo * lo), t1 = -b + sqrt(b * b + 2.0 * R * hi + hi * hi);
  t1 = min(t1, t0 + 5.0);
  float dt = (t1 - t0) / float(steps), t = t0 + dt * (0.35 + 0.3 * h3(vec3(gl_FragCoord.xy, 3.0)));
  float through = 1.0, lit = 0.0, soft = 0.0;
  float phase = 0.55 + 0.9 * pow(max(0.0, dot(d, sun)), 6.0);
  for (int i = 0; i < steps; i++) {
    vec3 p = d * t; float h = clamp((length(p + vec3(0.0, R, 0.0)) - R - lo) / (hi - lo), 0.0, 1.0);
    float k = cloud(p, h, true);
    if (k > 0.01) {
      float shade = 0.0;
      for (int j = 1; j < 4; j++) { float s = 0.17 * float(j); shade += cloud(p + sun * s, clamp(h + sun.y * s / (hi - lo), 0.0, 1.0), false); }
      float w = through * (1.0 - exp(-k * dt * 7.0));
      lit += w * (exp(-shade * 1.15) * phase + 0.12); soft += w * (0.45 + 0.55 * h);
      through *= exp(-k * dt * 7.0);
      if (through < 0.02) break;
    }
    t += dt;
  }
  float al = 1.0 - through;
  gl_FragColor = vec4(lit / max(al, 1e-3), soft / max(al, 1e-3), 0.0, al);
}`;

const SKY = /* glsl */ `
varying vec3 vDir; uniform sampler2D clouds; uniform vec3 sun, sunTint, ambTint, haze, halo, horizonTint; uniform vec3 top, toward, away; uniform float wash, amount, turn, horizonGlow;
void main(){
  vec3 d = normalize(vDir);
  if (d.y < -0.02) discard;
  float el = asin(clamp(d.y, 0.0, 1.0)) / 1.5707963;
  vec4 c = texture2D(clouds, vec2(atan(d.z, d.x) / 6.2831853 + turn, pow(el, 0.588235)));
  float near = max(0.0, dot(d, sun));
  /* 1 on the sun's side of the sky, 0 opposite: fire on one side, cool color on the other. */
  float side = 0.5 + 0.5 * dot(normalize(d.xz + 1e-4), normalize(sun.xz));
  float fire = side * side;
  vec3 col = sunTint * mix(away * 1.4, vec3(1.0), mix(1.0, fire, wash)) * c.r + ambTint * c.g;
  /* A low sun lights the clouds near the horizon from underneath. */
  col += horizonTint * c.r * horizonGlow * (1.0 - smoothstep(0.03, 0.6, d.y)) * (0.35 + 1.1 * fire);
  /* Thin edges in front of the sun light up like a lining. */
  col += sunTint * c.a * (1.0 - c.a) * 3.2 * pow(near, 10.0);
  float low = 1.0 - smoothstep(0.02, 0.3, d.y);
  col = mix(col, mix(haze, toward, wash * fire * 0.6), low * 0.72);
  float a = c.a * amount * smoothstep(0.0, 0.07, d.y);
  /* The color of the open sky: deep overhead, glowing toward the sun, and the haze of the map right at the horizon. */
  vec3 open = mix(mix(away, toward, fire), top, smoothstep(0.02, 0.62, d.y));
  float w = wash * mix(0.5 * fire, 0.85, smoothstep(0.0, 0.22, d.y)) * smoothstep(-0.02, 0.05, d.y) * (1.0 - a);
  vec3 glow = halo * (0.5 * pow(near, 400.0) + 0.13 * pow(near, 40.0) + 0.06 * pow(near, 6.0)) * (1.0 - 0.75 * a);
  gl_FragColor = vec4(LINES(col) * a + LINES(open) * w + glow, a + w);
}`;

/** The open sky at each hour: overhead, toward the sun, and away from it. `dark` is night away from the city. */
const SKIES: Record<TimeOfDay | "dark", [number, number, number]> = {
  sunrise: [0x3f74b4, 0xffb765, 0xe0a3b5],
  day: [0x0f4da6, 0x9fcbec, 0x6fb0e4],
  sunset: [0x2c2f78, 0xff7430, 0x9a4f96],
  night: [0x070a30, 0x2c1250, 0x101a52],
  dark: [0x040a22, 0x1b2b52, 0x0b1a38],
};

/** The sky's own light and everything in it: the cloud picture on a dome, the glow round the sun, and the light and reflections both throw on the world. */
export function createClouds(T: Three, scene: THREE.Scene, o: { still: boolean; map: SunMap; small: boolean; renderer: THREE.WebGLRenderer }) {
  const { renderer, map } = o;
  const [neon, dark] = [map === "city", map === "mountain"];
  const owned: { dispose(): void }[] = [];
  const own = <X extends { dispose(): void }>(x: X): X => (owned.push(x), x);

  const target = own(new T.WebGLRenderTarget(o.small ? 1024 : 2048, o.small ? 256 : 512, { type: T.HalfFloatType, depthBuffer: false, minFilter: T.LinearFilter, magFilter: T.LinearFilter, wrapS: T.RepeatWrapping }));
  const bakeMat = own(new T.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { sun: { value: new T.Vector3() }, cover: { value: { city: 0.5, course: 0.53, circuit: 0.52, drag: 0.57, mountain: 0.52 }[map] }, steps: { value: o.small ? 14 : 30 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
    fragmentShader: BAKE,
  }));
  const quad = own(new T.PlaneGeometry(2, 2));
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const bench = new T.Mesh(quad, bakeMat);
  bench.frustumCulled = false;
  target.scissorTest = true;
  /** Lights the cloud picture from where the sun is. Done again only when the sun has moved. */
  const bake = (time: TimeOfDay) => {
    const from = new T.Vector3(...sunAt(map, time === "night" ? "day" : time)).normalize();
    const lit = bakeMat.uniforms.sun.value as THREE.Vector3;
    if (lit.distanceTo(from) < 1e-4) return;
    lit.copy(from);
    const was = renderer.getRenderTarget();
    /* In strips, so no single one holds a slow graphics card up. */
    for (let i = 0; i < 8; i++) {
      target.scissor.set((i * target.width) / 8, 0, target.width / 8, target.height);
      renderer.setRenderTarget(target);
      renderer.render(bench, flat);
    }
    renderer.setRenderTarget(was);
  };

  const u = {
    clouds: { value: target.texture },
    sun: { value: new T.Vector3() },
    sunTint: { value: new T.Color() },
    ambTint: { value: new T.Color() },
    haze: { value: new T.Color() },
    halo: { value: new T.Color() },
    horizonTint: { value: new T.Color() },
    horizonGlow: { value: 0 },
    top: { value: new T.Color() },
    toward: { value: new T.Color() },
    away: { value: new T.Color() },
    wash: { value: 0 },
    amount: { value: 1 },
    turn: { value: 0 },
  };
  const domeGeo = own(new T.SphereGeometry(720, 32, 16));
  /** `light` makes the one the world is lit by, in plain light instead of screen colors. */
  const dome = (light: boolean) => {
    const mat = own(new T.ShaderMaterial({
      uniforms: u,
      side: T.BackSide,
      /* Not marked see-through, so it is painted with the sky and hills cover it. */
      depthWrite: false,
      fog: false,
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: SKY.replace("LINES(col)", light ? "col" : "linearToOutputTexel(vec4(col, 1.0)).rgb").replace("LINES(open)", light ? "open" : "linearToOutputTexel(vec4(open, 1.0)).rgb"),
    }));
    const m = new T.Mesh(domeGeo, mat);
    m.renderOrder = -9;
    m.frustumCulled = false;
    m.name = "sunlight-clouds";
    m.userData.cost = "sky";
    return m;
  };
  const sky = dome(false);
  scene.add(sky);

  /* ---- light and reflections from the sky. Phones keep the plain sky and ground light. */
  const maker = o.small ? null : own(new T.PMREMGenerator(renderer));
  const studio = new T.Scene();
  const back = { high: { value: new T.Color() }, low: { value: new T.Color() }, ground: { value: new T.Color() }, sun: u.sun, spark: { value: 0 }, signs: { value: 0 } };
  if (maker) {
    const shell = new T.Mesh(domeGeo, own(new T.ShaderMaterial({
      uniforms: back,
      side: T.BackSide,
      depthWrite: false,
      vertexShader: "varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      /* Sky above, the ground's own color thrown back up from below, and after dark the signs all round. */
      fragmentShader: `varying vec3 vDir; uniform vec3 high, low, ground, sun; uniform float spark, signs;
        void main(){ vec3 d = normalize(vDir); vec3 c = mix(low, high, pow(max(d.y, 0.0), 0.55)); c = mix(ground, c, smoothstep(-0.05, 0.03, d.y));
          c += spark * vec3(1.0, 0.9, 0.7) * pow(max(0.0, dot(d, sun)), 900.0);
          float a = atan(d.z, d.x); float band = smoothstep(0.55, 0.05, abs(d.y - 0.22));
          c += signs * band * (vec3(1.0, 0.18, 0.62) * pow(max(0.0, sin(a * 3.0 + 0.6)), 12.0) + vec3(0.1, 0.75, 1.0) * pow(max(0.0, sin(a * 4.0 + 2.1)), 12.0) + vec3(1.0, 0.62, 0.2) * pow(max(0.0, sin(a * 5.0 + 4.0)), 18.0));
          gl_FragColor = vec4(c, 1.0); }`,
    })));
    shell.renderOrder = -10;
    shell.frustumCulled = false;
    studio.add(shell, dome(true));
  }
  let light: THREE.WebGLRenderTarget | null = null;

  return {
    /** The hour, dry or raining. In the city the glow of the signs reaches the cloud base. */
    set(time: TimeOfDay, rain: boolean) {
      const [day, low, dawn] = [time !== "night", lowSun(time), time === "sunrise"];
      bake(time);
      u.sun.value.set(...sunAt(map, time)).normalize();
      u.haze.value.copy((scene.fog as THREE.Fog).color);
      u.halo.value.setHex(day ? (rain ? 0x20262b : 0xd9b87c) : neon ? 0x000000 : 0x0b1120);
      u.sunTint.value.setHex(day ? (rain ? 0x9aa3aa : 0xfff3df) : neon ? 0x3d2350 : dark ? 0x0b0e15 : 0x3c4866).multiplyScalar(day && !rain ? 1.25 : 1);
      u.ambTint.value.setHex(day ? (rain ? 0x4d565e : 0x8ba6c4) : neon ? 0x180d2c : dark ? 0x04060a : 0x0c1120);
      if (low) {
        if (!rain) u.halo.value.setHex(dawn ? 0xffb27c : 0xffa06a).multiplyScalar(dawn ? 0.6 : 1);
        u.sunTint.value.setHex(dawn ? 0xffc88f : 0xff8a52).multiplyScalar(dawn ? 1 : 1.3);
        u.ambTint.value.setHex(dawn ? 0x7f8cb4 : 0x54488a);
        if (rain) (u.sunTint.value.lerp(new T.Color(0x9aa3aa), 0.4), u.ambTint.value.lerp(new T.Color(0x4d565e), 0.4));
        u.horizonTint.value.setHex(dawn ? 0xffc184 : 0xff867b);
      }
      u.horizonGlow.value = low ? (rain ? 0.22 : 0.5) : 0;
      const [top, toward, away] = SKIES[time === "night" && !neon ? "dark" : time];
      u.top.value.setHex(top);
      u.toward.value.setHex(toward);
      u.away.value.setHex(away);
      u.wash.value = (low ? 1 : day ? 0.85 : 0.5) * (rain ? 0.3 : 1);
      u.amount.value = rain ? 1 : day ? 0.97 : 0.85;
      if (!maker) return;
      back.low.value.copy(u.haze.value);
      back.high.value.setHex(day ? (rain ? 0x59646f : dawn ? 0x788caf : low ? 0x514b80 : 0x2f6db8) : neon ? 0x05041a : 0x04070e);
      back.ground.value.setHex(day ? (map === "drag" ? 0x5d6450 : map === "city" ? 0x6d6c6a : map === "circuit" ? 0x55663c : 0x6a5a40) : neon ? 0x0d0a16 : 0x05070a);
      back.spark.value = day && !rain ? (low ? 10 : 24) : 0;
      back.signs.value = neon && !day ? 1.3 : 0;
      const next = maker.fromScene(studio, 0.015, 1, 900);
      light?.dispose();
      light = next;
      scene.environment = next.texture;
      scene.environmentIntensity = day ? (rain ? 0.5 : low ? 0.34 : 0.42) : neon ? 0.8 : 0.3;
    },
    step(x: number, y: number, z: number, time: number) {
      sky.position.set(x, y, z);
      u.turn.value = o.still ? 0 : time * 0.00022;
    },
    /** Hide the cloud dome (under water, where no sky must show). */
    show(on: boolean) {
      sky.visible = on;
    },
    dispose() {
      scene.remove(sky);
      scene.environment = null;
      light?.dispose();
      for (const x of owned) x.dispose();
    },
  };
}
