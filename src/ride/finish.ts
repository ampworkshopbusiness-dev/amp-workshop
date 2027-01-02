import type { TimeOfDay } from "../config/rooms";
import type * as THREE from "three";
import type { Detail } from "./detail";
import type { SunMap } from "./sunlight";
import { noiseSheet } from "./terrain";

type Three = typeof import("three");

/** Color for the film: shadows and highlights lean toward these, then contrast and saturation. */
interface Grade {
  low: [number, number, number];
  high: [number, number, number];
  contrast: number;
  color: number;
}
const DAY: Record<SunMap, Grade> = {
  city: { low: [0.98, 1, 1.05], high: [1.03, 1, 0.96], contrast: 0.16, color: 1.08 },
  course: { low: [0.98, 1, 1.03], high: [1.06, 1.01, 0.92], contrast: 0.2, color: 1.1 },
  circuit: { low: [0.97, 1, 1.05], high: [1.04, 1.01, 0.95], contrast: 0.2, color: 1.1 },
  drag: { low: [0.95, 1.01, 1.07], high: [1.05, 1.01, 0.94], contrast: 0.2, color: 1.12 },
  mountain: { low: [0.96, 1.01, 1.04], high: [1.05, 1.02, 0.92], contrast: 0.18, color: 1.08 },
};
const NIGHT: Record<SunMap, Grade> = {
  city: { low: [0.94, 0.96, 1.14], high: [1.04, 0.98, 1.04], contrast: 0, color: 1.14 },
  course: { low: [0.95, 0.99, 1.1], high: [1.03, 1, 0.97], contrast: 0.12, color: 1.05 },
  circuit: { low: [0.95, 0.99, 1.1], high: [1.03, 1, 0.97], contrast: 0.12, color: 1.05 },
  drag: { low: [0.94, 0.99, 1.12], high: [1.02, 1, 1], contrast: 0.12, color: 1.06 },
  mountain: { low: [0.96, 1, 1.06], high: [1.03, 1, 0.96], contrast: 0.08, color: 1.03 },
};
/** What the hour adds to the map's own grade, like a film stock: cool shadows against warm light. */
const MOOD: Record<TimeOfDay, Grade> = {
  sunrise: { low: [0.94, 0.99, 1.1], high: [1.07, 1, 0.91], contrast: 0.12, color: 1.1 },
  day: { low: [0.96, 1, 1.05], high: [1.03, 1, 0.97], contrast: 0.1, color: 1.06 },
  sunset: { low: [0.92, 0.95, 1.15], high: [1.09, 0.98, 0.88], contrast: 0.14, color: 1.12 },
  night: { low: [0.93, 0.98, 1.1], high: [1.04, 1, 0.98], contrast: 0.07, color: 1.08 },
};
/** Fog lying on the ground: how thick, how far up it reaches, and the level it lies at. */
const MIST: Record<SunMap, { day: number; night: number; tall: number }> = {
  city: { day: 0.0012, night: 0.0052, tall: 9 },
  course: { day: 0.0016, night: 0.003, tall: 6 },
  circuit: { day: 0.0014, night: 0.0024, tall: 6 },
  drag: { day: 0.0014, night: 0.002, tall: 12 },
  mountain: { day: 0.0046, night: 0.0016, tall: 16 },
};

const FLAT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const DEPTH = /* glsl */ `
varying vec2 vUv; uniform highp sampler2D deep; uniform vec2 lens; uniform vec2 clip;
float away(vec2 at){ float z = texture2D(deep, at).x; return clip.x * clip.y / (clip.y - z * (clip.y - clip.x)); }
vec3 seen(vec2 at, float z){ return vec3((at * 2.0 - 1.0) * lens * z, -z); }
`;
const SHADE = /* glsl */ `
${DEPTH}
uniform vec2 px; uniform float tallPx;
void main(){
  float z = away(vUv);
  if (z > 150.0) { gl_FragColor = vec4(1.0); return; }
  vec3 p = seen(vUv, z);
  /* The way the surface faces, from its nearest neighbors, so edges stay clean. */
  vec2 ex = vec2(px.x, 0.0), ey = vec2(0.0, px.y);
  float l = away(vUv - ex), r = away(vUv + ex), b = away(vUv - ey), t = away(vUv + ey);
  vec3 dx = abs(r - z) < abs(z - l) ? seen(vUv + ex, r) - p : p - seen(vUv - ex, l);
  vec3 dy = abs(t - z) < abs(z - b) ? seen(vUv + ey, t) - p : p - seen(vUv - ey, b);
  vec3 n = normalize(cross(dx, dy));
  float reach = 0.42 + z * 0.028;
  float wide = min(reach * tallPx / z, 90.0);
  float spin = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  float sum = 0.0;
  for (int i = 0; i < 10; i++) {
    float k = (float(i) + 0.5) / 10.0, a = spin + float(i) * 2.39996;
    vec2 at = vUv + vec2(cos(a), sin(a)) * k * wide * px;
    vec3 v = seen(at, away(at)) - p;
    float d2 = dot(v, v);
    sum += max(0.0, dot(v, n) - 0.012 * z - 0.01) / (d2 + 0.02) * step(d2, reach * reach * 2.2);
  }
  float open = max(0.0, 1.0 - sum * reach * 0.34);
  gl_FragColor = vec4(mix(open, 1.0, smoothstep(90.0, 150.0, z)), 0.0, 0.0, 1.0);
}`;
const FINISH = /* glsl */ `
${DEPTH}
uniform sampler2D shot, shade, noise; uniform vec2 spx; uniform float shadeOn;
uniform mat4 view; uniform vec3 eye, fogTint, sunTint, sunDir, low, high; uniform vec4 mist; uniform vec2 film; uniform vec3 sunAt; uniform float time;
float dens(vec3 p){
  float n = texture2D(noise, p.xz * 0.0068 + time * vec2(0.0016, 0.0007)).r * 0.6 + texture2D(noise, p.zx * 0.021 - time * 0.0021).g * 0.4;
  return mist.x * exp(-max(0.0, p.y - mist.z) / mist.y) * smoothstep(0.22, 0.78, n) * 2.2;
}
void main(){
  vec3 c = texture2D(shot, vUv).rgb;
  float z = away(vUv);
  float raw = texture2D(deep, vUv).x;
  if (shadeOn > 0.5 && z < 150.0) {
    /* Smoothed over the half-size picture without bleeding past an edge. */
    float sum = 0.0, all = 0.0;
    for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
      vec2 at = vUv + (vec2(float(x), float(y)) - 0.5) * spx;
      float w = max(0.0, 1.0 - abs(away(at) - z) / (0.06 * z + 0.05));
      sum += texture2D(shade, at).r * w; all += w;
    }
    float open = all > 0.0 ? sum / all : 1.0;
    /* Lamps and neon make their own light, so corners do not dim them. */
    c *= mix(open, 1.0, smoothstep(0.55, 0.95, max(c.r, max(c.g, c.b))));
  }
  /* Drifting fog between here and what is seen, brighter toward the sun. */
  vec3 to = (view * vec4(seen(vUv, 1.0), 0.0)).xyz;
  float far = min(z, 230.0), jig = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (mist.x > 0.0) {
    float d = 0.0;
    for (int i = 0; i < 5; i++) d += dens(eye + to * far * (float(i) + jig) / 5.0);
    float thick = 1.0 - exp(-d * far / 5.0 * length(to));
    float toward = pow(max(0.0, dot(normalize(to), sunDir)), 6.0);
    c = mix(c, fogTint + sunTint * toward * 0.4, min(0.75, thick) * (raw >= 1.0 ? 0.45 : 1.0));
  }
  /* Shafts: how much open sky lies between this point and the sun on the screen. */
  if (sunAt.z > 0.0) {
    vec2 go = (sunAt.xy - vUv) * 0.72;
    float open = 0.0;
    for (int i = 0; i < 12; i++) open += step(1.0, texture2D(deep, vUv + go * (float(i) + jig) / 12.0).x) * (1.0 - float(i) / 16.0);
    vec2 gap = (sunAt.xy - vUv) * vec2(lens.x / lens.y, 1.0);
    c += sunTint * (open / 7.9) * sunAt.z * exp(-dot(gap, gap) * 3.2);
  }
  /* Grading. */
  float g = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c *= mix(low, high, smoothstep(0.05, 0.75, g));
  c = mix(vec3(g), c, film.y);
  c = clamp(c, 0.0, 1.0);
  c = mix(c, c * c * (3.0 - 2.0 * c), film.x);
  vec2 q = vUv - 0.5;
  c *= 1.0 - dot(q, q) * 0.42;
  gl_FragColor = vec4(c + (jig - 0.5) / 255.0, 1.0);
}`;

const PLAIN = "vec3 c = texture2D(shot, vUv).rgb;";
/** Ultra: every edge brought up a little against the four dots around it, never past them, so nothing gets a halo. */
const SHARP = /* glsl */ `
  vec2 o = 1.0 / vec2(textureSize(shot, 0));
  vec3 c = texture2D(shot, vUv).rgb;
  vec3 n = texture2D(shot, vUv + vec2(0.0, o.y)).rgb, s = texture2D(shot, vUv - vec2(0.0, o.y)).rgb;
  vec3 e = texture2D(shot, vUv + vec2(o.x, 0.0)).rgb, w = texture2D(shot, vUv - vec2(o.x, 0.0)).rgb;
  vec3 least = min(c, min(min(n, s), min(e, w))), most = max(c, max(max(n, s), max(e, w)));
  c = clamp(c + (c - (n + s + e + w) * 0.25) * 0.9, least - 0.03, most + 0.03);`;

/**
 * The last pass over the finished picture: soft shade where things meet, drifting ground fog, sun
 * shafts, and a color grade for the map and the hour. One extra picture's worth of work however
 * much is in the scene, so it stays on while the machine keeps up.
 */
export function createFinish(T: Three, renderer: THREE.WebGLRenderer, map: SunMap, level: Detail = "high") {
  const ultra = level === "ultra";
  const size = new T.Vector2();
  let shot: THREE.WebGLRenderTarget | null = null;
  let shade: THREE.WebGLRenderTarget | null = null;
  let small: THREE.WebGLRenderTarget | null = null;
  const lens = { value: new T.Vector2() };
  const clip = { value: new T.Vector2() };
  const deep = { value: null as THREE.Texture | null };
  const a = { deep, lens, clip, px: { value: new T.Vector2() }, tallPx: { value: 1 } };
  const f = {
    deep, lens, clip,
    shot: { value: null as THREE.Texture | null },
    shade: { value: null as THREE.Texture | null },
    noise: { value: noiseSheet(T) },
    spx: { value: new T.Vector2() },
    shadeOn: { value: 1 },
    view: { value: new T.Matrix4() },
    eye: { value: new T.Vector3() },
    fogTint: { value: new T.Vector3() },
    sunTint: { value: new T.Vector3() },
    sunDir: { value: new T.Vector3(0, 1, 0) },
    low: { value: new T.Vector3(1, 1, 1) },
    high: { value: new T.Vector3(1, 1, 1) },
    mist: { value: new T.Vector4() },
    film: { value: new T.Vector2(0, 1) },
    sunAt: { value: new T.Vector3() },
    time: { value: 0 },
  };
  const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string) => new T.ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false });
  const shadeMat = pass(a, ultra ? SHADE.replace("i < 10", "i < 20").replace("/ 10.0", "/ 20.0").replace("reach * 0.34", "reach * 0.17") : SHADE);
  const endMat = pass(f, ultra ? FINISH.replace(PLAIN, SHARP).replace("i < 12", "i < 28").replace("/ 12.0", "/ 28.0").replace("/ 16.0", "/ 37.0").replace("/ 7.9", "/ 18.4").replaceAll("i < 5", "i < 9").replaceAll("/ 5.0", "/ 9.0") : FINISH);
  /** The picture as it is. */
  const bareMat = pass({ shot: f.shot }, "varying vec2 vUv; uniform sampler2D shot; void main(){ gl_FragColor = vec4(texture2D(shot, vUv).rgb, 1.0); }");
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), endMat);
  quad.frustumCulled = false;
  const stage = new T.Scene();
  stage.add(quad);
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const c = new T.Color();
  const ahead = new T.Vector3();
  /** 0 everything, 1 without the corner shade, 2 off. */
  let tired = level === "medium" ? 1 : 0;
  /** On a wet night the corners are dark already, so shading them only costs time. */
  let dim = false;
  let thick = 0;

  const fit = () => {
    renderer.getDrawingBufferSize(size);
    /* Half the edge smoothing once the machine has fallen behind. */
    const samples = tired ? 2 : 4;
    if (shot?.width === size.x && shot.height === size.y && shot.samples === samples) return;
    shot?.depthTexture?.dispose();
    shot?.dispose();
    shade?.dispose();
    const depth = new T.DepthTexture(size.x, size.y, T.UnsignedIntType);
    shot = new T.WebGLRenderTarget(size.x, size.y, { samples, depthTexture: depth, minFilter: T.LinearFilter, magFilter: T.LinearFilter });
    /* Holds finished screen colors, exactly as they would have gone to the page. */
    shot.texture.colorSpace = T.SRGBColorSpace;
    shot.texture.internalFormat = "RGBA8";
    (shot as unknown as { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    const part = ultra ? 1 : 2;
    const [w, h] = [Math.ceil(size.x / part), Math.ceil(size.y / part)];
    shade = new T.WebGLRenderTarget(w, h, { depthBuffer: false, minFilter: T.NearestFilter, magFilter: T.NearestFilter });
    deep.value = depth;
    f.shot.value = shot.texture;
    f.shade.value = shade.texture;
    a.px.value.set(1 / w, 1 / h);
    f.spx.value.set(1 / w, 1 / h);
  };

  return {
    /** The machine is falling behind: give up the dearest part first. */
    rest: () => void tired++,
    set(time: TimeOfDay, rain: boolean, fog: THREE.Color, sun: THREE.Vector3) {
      const [day, dawn, dusk] = [time !== "night", time === "sunrise", time === "sunset"];
      const g = (day ? DAY : NIGHT)[map];
      dim = rain && !day && !ultra;
      const mood = MOOD[time];
      f.low.value.set(...g.low).multiply(ahead.set(...mood.low));
      f.high.value.set(...g.high).multiply(ahead.set(...mood.high));
      f.film.value.set((g.contrast + mood.contrast * (map === "mountain" ? 0.3 : 1)) * (rain ? 0.6 : 1), rain && day ? 0.95 : g.color * mood.color);
      const m = MIST[map];
      thick = (day ? m.day : m.night) * (rain ? 1.7 : dawn ? 1.8 : dusk ? 1.3 : 1);
      f.mist.value.set(thick, m.tall, 0, 0);
      c.copy(fog).convertLinearToSRGB();
      f.fogTint.value.set(c.r, c.g, c.b);
      /* The signs color the fog they stand in. */
      if (map === "city" && !day) f.fogTint.value.set(0.2, 0.09, 0.29);
      c.setHex(day ? (rain ? 0x1c2022 : dawn ? 0xffcf98 : dusk ? 0xff9c66 : 0xffd9a0) : 0x1a2438);
      f.sunTint.value.set(c.r, c.g, c.b).multiplyScalar(day ? (dawn || dusk ? 0.46 : 0.34) : 0.4);
      f.sunDir.value.copy(sun).normalize();
      f.sunAt.value.z = day && !rain ? 1 : 0;
    },
    /** The last picture at half size, for puddles to mirror. They can't read the full one: it is being drawn into. */
    mirror(): THREE.Texture | null {
      if (!shot) return null;
      const [w, h] = [Math.ceil(size.x / 2), Math.ceil(size.y / 2)];
      small ??= new T.WebGLRenderTarget(w, h, { depthBuffer: false });
      small.setSize(w, h);
      quad.material = bareMat;
      renderer.setRenderTarget(small);
      renderer.render(stage, flat);
      renderer.setRenderTarget(null);
      return small.texture;
    },
    /** Draws the scene, always with smooth edges: the page itself has none on a computer. `on` adds the effects. `floor` is the height the fog lies at. */
    draw(scene: THREE.Scene, camera: THREE.PerspectiveCamera, on: boolean, floor: number, time: number) {
      fit();
      /* Counted as one picture. */
      renderer.info.reset();
      renderer.info.autoReset = false;
      renderer.setRenderTarget(shot);
      renderer.render(scene, camera);
      if (!on || tired > 1) {
        quad.material = bareMat;
        renderer.setRenderTarget(null);
        renderer.render(stage, flat);
        renderer.info.autoReset = true;
        return;
      }
      const tall = Math.tan((camera.fov * Math.PI) / 360) / camera.zoom;
      lens.value.set(tall * camera.aspect, tall);
      clip.value.set(camera.near, camera.far);
      a.tallPx.value = shade!.height / (2 * tall);
      const shaded = !tired && !dim;
      f.shadeOn.value = shaded ? 1 : 0;
      if (shaded) {
        quad.material = shadeMat;
        renderer.setRenderTarget(shade);
        renderer.render(stage, flat);
      }
      renderer.setRenderTarget(null);
      f.view.value.copy(camera.matrixWorld);
      camera.getWorldPosition(f.eye.value);
      f.mist.value.z = floor;
      f.time.value = time;
      const bright = f.sunAt.value.z;
      ahead.copy(f.eye.value).addScaledVector(f.sunDir.value, 500).project(camera);
      const seen = bright > 0 && ahead.z < 1 && Math.abs(ahead.x) < 1.7 && Math.abs(ahead.y) < 1.7;
      f.sunAt.value.set(ahead.x / 2 + 0.5, ahead.y / 2 + 0.5, seen ? 0.42 * (1 - Math.max(0, Math.max(Math.abs(ahead.x), Math.abs(ahead.y)) - 1) / 0.7) : 0);
      quad.material = endMat;
      renderer.render(stage, flat);
      f.sunAt.value.z = bright;
      renderer.info.autoReset = true;
    },
    dispose() {
      shot?.depthTexture?.dispose();
      shot?.dispose();
      shade?.dispose();
      small?.dispose();
      shadeMat.dispose();
      endMat.dispose();
      bareMat.dispose();
      quad.geometry.dispose();
    },
  };
}
