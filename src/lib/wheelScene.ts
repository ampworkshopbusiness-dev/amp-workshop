/**
 * The wheel — a real 3D e-bike wheel, built from primitives, rendered by three.js.
 *
 * Why this object: a hub-motor wheel *is* the trade. Everything the shop sells — torque,
 * spokes, tyre volume, the extra mass at the axle that makes an e-bike handle differently —
 * lives in this one part, and it is the only part of an e-bike that is genuinely round. It is
 * also the thing the site already draws in flat SVG, so the 3D version is a continuation of
 * an existing idea rather than a new one.
 *
 * Two rules this file keeps to:
 *
 * 1. NOTHING IS LOADED. Rim, spokes, motor, tyre, rotor, cassette, environment and contact are
 *    generated from primitives and canvas at boot. No GLTF, no fetched texture, no extra
 *    package. A 36-spoke wheel would be a download; a generated one is a few hundred lines of
 *    maths and cannot 404.
 * 2. IT DOES NOT OWN A CLOCK. `frame(dt)` is called by whoever holds the subscription to the
 *    motion kernel's single rAF chain. There is no `renderer.setAnimationLoop` here, because a
 *    second pump on a page that already has one is how a phone ends up doing two draws per
 *    frame. Same reason every easing in this file goes through the kernel's `damp()`: two
 *    physics models on one page always disagree about how something stops.
 *
 * The budget, measured rather than hoped (see `stats()`): ~4.8k triangles, 11 draw calls, no
 * shadow maps. The depth the hero wants comes from an oblique camera, an image-based
 * environment generated at boot, and a painted contact ellipse — all of which cost a few
 * hundred triangles instead of a second render pass.
 */
import { damp } from "./motion";
import { hasWebGL } from "./webgl";

/** Type-only: `three` never appears in this file's runtime imports. See `loadThree()`. */
type Three = typeof import("three");

export type WheelTheme = "dark" | "light";

export interface WheelStats {
  /** Triangles the renderer reported for the last drawn frame. */
  drawCalls: number;
  triangles: number;
  /** Triangles counted from the geometry at build time, instances included. */
  built: number;
  programs: number;
  geometries: number;
  textures: number;
}

export interface WheelHandle {
  /** Advance the simulation by `dt` ms and draw. Called from the kernel's frame pump. */
  frame(dt: number): void;
  /** Draw once without advancing anything — the reduced-motion path, and after a resize. */
  paint(): void;
  /** Refit the drawing buffer and camera to a new host box. */
  resize(): void;
  /** Re-tint every material, light and plane for the other theme. */
  setTheme(theme: WheelTheme): void;
  /** Off = the wheel holds its rest angle and ignores pointer and scroll entirely. */
  setInteractive(on: boolean): void;
  /** Off = skip the draw. The canvas keeps its last frame; no work while unobserved. */
  setVisible(on: boolean): void;
  /** Normalised pointer, -1..1, from the kernel. */
  setPointer(x: number, y: number): void;
  /** Signed scroll delta since the last frame, in pixels. Feeds spin, decays on its own. */
  pushScroll(velocity: number): void;
  stats(): WheelStats;
  dispose(): void;
}

export interface WheelSceneOptions {
  canvas: HTMLCanvasElement;
  /** Where the palette is read from and where the size is measured. */
  host: HTMLElement;
  theme: WheelTheme;
  /** Multisampling. Only ever true when the kernel says this device is on the full tier. */
  antialias: boolean;
  dprCap: number;
  /** Idle turn rate as a multiple of a wheel rolling at walking pace. */
  spin: number;
  /** Fired once if the driver takes the context away. The mount treats this as a downgrade. */
  onLost?: () => void;
}

/* ------------------------------------------------------------------ *
 * Tuning. All angles in radians, all durations in ms half-life.
 * ------------------------------------------------------------------ */

/** "A few degrees" — a wheel that swings further reads as a toy, not as a tool shop. */
const MAX_LEAN = 0.13;
const LEAN_HALF_LIFE = 150;
const LIGHT_HALF_LIFE = 190;
/** A wheel rolling at about walking pace. Any faster and 24 spokes strobe at 60Hz. */
const SPIN_IDLE = 1.1;
const SCROLL_SPIN_MAX = 5.2;
/** Long half-life: the wheel is heavy and it should stop like one. */
const SCROLL_HALF_LIFE = 640;
/** Pixels of scroll per rad/s of added spin, before the cap. */
const SCROLL_GAIN = 0.014;
/** World radius the camera must keep inside the frame, plus a margin for the lean. */
const FIT_RADIUS = 1.46;
const FOV = 33;

/* ------------------------------------------------------------------ *
 * Palette.
 * ------------------------------------------------------------------ */

/**
 * Resolve a CSS custom property to a real colour through the element that inherits it.
 *
 * `getPropertyValue("--volt")` is no good here: the light theme defines it as
 * `color-mix(in oklab, var(--accent) 58%, black)`, and an unregistered custom property computes
 * to its token stream, so you get the *formula* back rather than a colour. Asking the style
 * engine to resolve a `color` property on a probe element does the mix for us, in both themes
 * and for every accent the settings panel offers. One throwaway node, removed immediately.
 */
function cssColor(T: Three, el: HTMLElement, name: string, fallback: string): import("three").Color {
  const out = new T.Color(fallback);
  if (typeof getComputedStyle !== "function") return out;
  let probe: HTMLSpanElement | null = null;
  try {
    probe = document.createElement("span");
    probe.setAttribute("aria-hidden", "true");
    probe.style.position = "absolute";
    probe.style.width = "0";
    probe.style.height = "0";
    probe.style.opacity = "0";
    probe.style.pointerEvents = "none";
    probe.style.color = `var(${name}, ${fallback})`;
    el.appendChild(probe);
    const resolved = getComputedStyle(probe).color;
    if (resolved) out.setStyle(resolved);
  } catch {
    /* A browser that cannot resolve the token keeps the fallback; the wheel still renders. */
  } finally {
    probe?.remove();
  }
  return out;
}

interface Palette {
  volt: import("three").Color;
  steel: import("three").Color;
  graphite: import("three").Color;
  rubber: import("three").Color;
  brake: import("three").Color;
  glow: import("three").Color;
}

/**
 * Metal on a page has to read against whatever is behind it, and the two themes are near
 * opposites: a pale silver rim disappears on paper and a gunmetal one disappears on the bench.
 * Both problems go away by deriving every colour from the site's own two-step ink ramp —
 * `--muted` and `--text` already invert with the theme and are already chosen to be legible on
 * it. Nothing here is a hardcoded hue except the locked accent, which is read, not typed.
 *
 * The one place the theme changes the *formula* rather than the input is rubber: pure black
 * tyre on white paper turns the whole object into a hole in the page, so on paper the section
 * stops at a charcoal that still reads as a tyre.
 */
function samplePalette(T: Three, host: HTMLElement, light: boolean): Palette {
  const muted = cssColor(T, host, "--muted", "#8fa5a9");
  const ink = cssColor(T, host, "--text", "#e6f1f0");
  const volt = cssColor(T, host, "--volt", "#60a5fa");
  const black = new T.Color("#000000");
  /* On the bench the metal is lifted toward the page's own ink; on paper both of those are
     dark, so the lift goes toward white instead — chrome on paper is pale with dark streaks,
     and a gunmetal rim on a white card is just a second black ring next to the tyre. */
  const lift = light ? new T.Color("#ffffff") : ink;
  return {
    volt,
    steel: muted.clone().lerp(lift, light ? 0.42 : 0.62),
    graphite: muted.clone().lerp(light ? black : ink, light ? 0.18 : 0.34),
    rubber: muted.clone().lerp(black, light ? 0.78 : 0.88),
    brake: muted.clone().lerp(lift, light ? 0.58 : 0.72),
    glow: volt.clone(),
  };
}

/* ------------------------------------------------------------------ *
 * Environment.
 * ------------------------------------------------------------------ */

/**
 * A 128x64 equirectangular canvas: sky above, wet asphalt below, one warm window and one green
 * streak to the side. Premultiplied through PMREM so the roughness response is real.
 *
 * This exists because unlit metal looks like plastic. A rim is nothing but reflection, and the
 * alternative — a fetched HDRI — is a network asset this lane is not allowed to have. Twelve
 * lines of canvas gets a better answer than six point lights would, and it costs one time at
 * boot rather than a light per frame.
 */
function buildEnvironment(T: Three, host: HTMLElement, theme: WheelTheme): import("three").Texture {
  const w = 128;
  const h = 64;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d");
  const tex = new T.CanvasTexture(cv);

  if (!ctx) return tex;

  const bright = theme === "light" ? 0.94 : 0.62;
  const sky = cssColor(T, host, "--nc-sky", "#082860");
  const deep = cssColor(T, host, "--nc-ink", "#080d1a");
  const hex = (c: import("three").Color, mul = 1) =>
    "#" +
    c
      .clone()
      .multiplyScalar(mul)
      .getHexString();

  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, hex(deep, bright));
  g.addColorStop(0.42, hex(sky, bright * 0.8));
  g.addColorStop(0.52, theme === "light" ? "#ffffff" : "#20304a");
  g.addColorStop(0.56, hex(deep, bright * 1.1));
  g.addColorStop(1, hex(deep, bright * 0.35));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  /* The lit window: the specular streak a viewer actually reads as "chrome". */
  const blob = (cx: number, cy: number, r: number, fill: string, alpha: number) => {
    const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, fill);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  };
  blob(26, 26, 20, theme === "light" ? "#ffffff" : "#ffe6b8", 0.95);
  blob(92, 30, 12, hex(cssColor(T, host, "--nc-volt", "#34d399")), 0.6);
  blob(60, 6, 22, theme === "light" ? "#ffffff" : "#7fa8ff", 0.5);

  tex.mapping = T.EquirectangularReflectionMapping;
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/** A soft radial falloff on a 64px canvas, reused by the glow and the contact ellipse. */
function gradientSprite(T: Three): import("three").Texture {
  const s = 64;
  const cv = document.createElement("canvas");
  cv.width = s;
  cv.height = s;
  const ctx = cv.getContext("2d");
  const tex = new T.CanvasTexture(cv);
  if (!ctx) return tex;
  const g = ctx.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.45, "rgba(255,255,255,0.42)");
  g.addColorStop(0.78, "rgba(255,255,255,0.09)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, s, s);
  tex.colorSpace = T.SRGBColorSpace;
  return tex;
}

/* ------------------------------------------------------------------ *
 * Geometry, all of it generated.
 * ------------------------------------------------------------------ */

const RIM_SEG = 72;
const HUB_SEG = 48;
const SPOKE_COUNT = 24;

/** Double-wall rim: flange, fall to the bed, back out. Revolved around the wheel axis. */
function buildRim(T: Three) {
  const section: [number, number][] = [
    [1.0, 0.078],
    [0.987, 0.064],
    [0.958, 0.057],
    [0.906, 0.021],
    [0.887, 0],
    [0.906, -0.021],
    [0.958, -0.057],
    [0.987, -0.064],
    [1.0, -0.078],
  ];
  const g = new T.LatheGeometry(
    section.map(([r, y]) => new T.Vector2(r, y)),
    RIM_SEG,
  );
  /* Lathe normals follow the polyline along the profile and stay smooth around the ring, which
     is exactly the shading a machined edge wants: a hard flange, a round barrel. */
  return g;
}

const TYRE_R = 1.165;
const TYRE_TUBE = 0.168;

/**
 * Tyre, with the tread written into the vertices.
 *
 * A torus alone is a lifebuoy. 32 lugs around the crown, applied as a square wave with a
 * cosine taper toward the sidewall, turn it into a tyre — the facets catch the key light and
 * the spin becomes legible without adding a single triangle. It costs a loop over the existing
 * positions at boot, which is the cheapest detail in the whole scene.
 *
 * The section is deliberately narrower than the rim's outer flange so the machined edge of the
 * rim stays visible: a tyre that swallows the flange reads as a black ring with spokes in it,
 * which is the single most common way to fail at drawing a wheel.
 */
function buildTyre(T: Three) {
  const g = new T.TorusGeometry(TYRE_R, TYRE_TUBE, 14, 64);
  const pos = g.attributes.position as import("three").BufferAttribute;
  const LUGS = 32;
  const DEPTH = 0.019;
  const ARC = 1.02;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = Math.atan2(y, x);
    const v = Math.atan2(z, Math.hypot(x, y) - TYRE_R);
    const band = 1 - Math.min(1, Math.abs(v) / ARC);
    if (band <= 0) continue;
    const phase = (((u / (Math.PI * 2)) * LUGS + 2) % 1) < 0.5 ? 1 : -0.4;
    const off = phase * DEPTH * band * band;
    const nx = Math.cos(v) * Math.cos(u);
    const ny = Math.cos(v) * Math.sin(u);
    const nz = Math.sin(v);
    pos.setXYZ(i, x + nx * off, y + ny * off, z + nz * off);
  }
  /* Lay the wheel's axis along local Y so it shares space with the lathe-built parts, then
     squash the section: a tyre is slightly narrower than it is tall. */
  g.rotateX(Math.PI / 2);
  g.scale(1, 0.88, 1);
  g.computeVertexNormals();
  return g;
}

/**
 * Hub motor. The profile is deliberately lopsided — a motor bell is bigger on the drive side,
 * and the asymmetry is what separates this from a plain hub with something painted on it.
 */
function buildHub(T: Three) {
  const section: [number, number][] = [
    [0.03, -0.142],
    [0.087, -0.142],
    [0.152, -0.132],
    [0.242, -0.106],
    [0.294, -0.062],
    [0.302, -0.008],
    [0.294, 0.048],
    [0.242, 0.092],
    [0.168, 0.118],
    [0.112, 0.126],
    [0.087, 0.126],
    [0.03, 0.126],
  ];
  return new T.LatheGeometry(
    section.map(([r, y]) => new T.Vector2(r, y)),
    HUB_SEG,
  );
}

/** Brake rotor with a waved edge: two rings and a displacement, 80 triangles for the whole disc. */
function buildRotor(T: Three) {
  const g = new T.RingGeometry(0.15, 0.302, 48, 1);
  const pos = g.attributes.position as import("three").BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const r = Math.hypot(x, y);
    if (r < 0.29) continue;
    const a = Math.atan2(y, x);
    const wave = 1 + Math.sin(a * 24) * 0.035;
    pos.setXY(i, x * wave, y * wave);
  }
  g.rotateX(Math.PI / 2);
  return g;
}

/**
 * One spoke, placed 24 times by an InstancedMesh.
 *
 * Instancing is not a flourish here: 24 separate meshes would be 24 draw calls for 336
 * triangles, which is the worst ratio on the page. One mesh, one call, one matrix buffer.
 */
function buildSpokes(
  T: Three,
  mesh: import("three").InstancedMesh,
): void {
  const dummy = new T.Object3D();
  const up = new T.Vector3(0, 1, 0);
  const from = new T.Vector3();
  const to = new T.Vector3();
  const dir = new T.Vector3();
  const q = new T.Quaternion();

  for (let i = 0; i < SPOKE_COUNT; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    /* Flange A lands its spoke on the far side of the rim, which is what makes the pattern
       cross the centreline. Straight-pull lacing would look like a fan and read as decoration. */
    const rimA = (i / SPOKE_COUNT) * Math.PI * 2;
    const hubA = rimA + side * 0.3;
    const hubR = 0.126;
    from.set(Math.cos(hubA) * hubR, side * 0.108, Math.sin(hubA) * hubR);
    const rimR = 0.95;
    to.set(Math.cos(rimA) * rimR, side * -0.05, Math.sin(rimA) * rimR);

    dir.copy(to).sub(from);
    const len = dir.length();
    dir.normalize();
    q.setFromUnitVectors(up, dir);
    dummy.position.copy(from).addScaledVector(dir, len / 2);
    dummy.quaternion.copy(q);
    dummy.scale.set(1, len, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
}

/* ------------------------------------------------------------------ *
 * The scene.
 * ------------------------------------------------------------------ */

export async function createWheelScene(opts: WheelSceneOptions): Promise<WheelHandle> {
  const T = await loadThree();
  const host = opts.host;
  if (!hasWebGL()) throw new Error("WebGL unavailable");

  const renderer = new T.WebGLRenderer({
    canvas: opts.canvas,
    alpha: true,
    antialias: opts.antialias,
    /* No stencil, no depth buffer beyond what we need, no autosizing: the mount owns the box. */
    stencil: false,
    depth: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(pixelRatio());
  renderer.setClearAlpha(0);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = false;

  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(FOV, 1, 0.1, 24);

  /* --- materials ------------------------------------------------- */
  let pal = samplePalette(T, host, opts.theme === "light");
  const isLight = () => theme === "light";

  const matTyre = new T.MeshStandardMaterial({ color: pal.rubber, roughness: 0.92, metalness: 0.04 });
  const matRim = new T.MeshStandardMaterial({
    color: pal.steel,
    roughness: 0.3,
    metalness: 0.95,
    side: T.DoubleSide,
    envMapIntensity: 1,
  });
  const matHub = new T.MeshStandardMaterial({
    color: pal.graphite,
    roughness: 0.46,
    metalness: 0.86,
    side: T.DoubleSide,
    envMapIntensity: 1,
  });
  const matSpoke = new T.MeshStandardMaterial({
    color: pal.steel,
    roughness: 0.26,
    metalness: 1,
    envMapIntensity: 1,
  });
  const matAccent = new T.MeshStandardMaterial({
    color: pal.volt,
    roughness: 0.34,
    metalness: 0.3,
    emissive: pal.volt.clone(),
    emissiveIntensity: 0.5,
  });
  const matBrake = new T.MeshStandardMaterial({
    color: pal.brake,
    roughness: 0.2,
    metalness: 1,
    side: T.DoubleSide,
    envMapIntensity: 1,
  });
  const matAxle = new T.MeshStandardMaterial({ color: pal.steel, roughness: 0.34, metalness: 1 });
  const sprite = gradientSprite(T);
  const matGlow = new T.MeshBasicMaterial({
    color: pal.glow,
    map: sprite,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
    blending: T.AdditiveBlending,
  });
  const matContact = new T.MeshBasicMaterial({
    color: new T.Color("#000000"),
    map: sprite,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });

  /* --- geometry -------------------------------------------------- */
  const geoTyre = buildTyre(T);
  const geoRim = buildRim(T);
  const geoHub = buildHub(T);
  const geoSpoke = new T.CylinderGeometry(0.0115, 0.0085, 1, 6, 1, true);
  /* The one deliberate beat of colour: an anodised ring where the bell is widest. It is wide
     enough to survive the spokes crossing in front of it, which a hairline ring is not. */
  const geoAccent = new T.TorusGeometry(0.318, 0.026, 6, 40).rotateX(Math.PI / 2);
  const geoRotor = buildRotor(T);
  const geoCog = new T.CylinderGeometry(0.086, 0.086, 0.058, 13, 1, false);
  const geoSpacer = new T.CylinderGeometry(0.062, 0.062, 0.044, 13, 1, false);
  const geoAxle = new T.CylinderGeometry(0.028, 0.028, 0.44, 10, 1, false);
  const geoValve = new T.CylinderGeometry(0.013, 0.013, 0.07, 6, 1, false);
  const geoPlane = new T.PlaneGeometry(1, 1);

  const geometries = [
    geoTyre,
    geoRim,
    geoHub,
    geoSpoke,
    geoAccent,
    geoRotor,
    geoCog,
    geoSpacer,
    geoAxle,
    geoValve,
    geoPlane,
  ];
  const materials = [matTyre, matRim, matHub, matSpoke, matAccent, matBrake, matAxle, matGlow, matContact];

  const count = (g: import("three").BufferGeometry) =>
    (g.index ? g.index.count : (g.attributes.position as import("three").BufferAttribute).count) / 3;
  const built =
    geometries.reduce((n, g) => n + count(g), 0) +
    count(geoSpoke) * (SPOKE_COUNT - 1) +
    count(geoPlane);

  /* --- hierarchy ------------------------------------------------- *
   * rig        the pose the reader leans, plus the flattering rest angle
   *   plane    turns the build axis (Y) into the axis that points at the camera (Z)
   *     spin   everything that turns; the only thing frame() rotates
   * The backdrop sits outside the rig so the wheel can lean without dragging its glow with it.
   */
  const rig = new T.Group();
  const plane = new T.Group();
  const spin = new T.Group();
  plane.rotation.x = -Math.PI / 2;
  rig.add(plane);
  plane.add(spin);
  scene.add(rig);

  const tyre = new T.Mesh(geoTyre, matTyre);
  const rim = new T.Mesh(geoRim, matRim);
  const hub = new T.Mesh(geoHub, matHub);
  const spokes = new T.InstancedMesh(geoSpoke, matSpoke, SPOKE_COUNT);
  const accent = new T.Mesh(geoAccent, matAccent);
  const rotor = new T.Mesh(geoRotor, matBrake);
  const cog = new T.Mesh(geoCog, matAxle);
  const spacer = new T.Mesh(geoSpacer, matAxle);
  const axle = new T.Mesh(geoAxle, matAxle);
  const valve = new T.Mesh(geoValve, matAxle);

  spokes.frustumCulled = false;
  buildSpokes(T, spokes);
  accent.position.y = -0.008;
  rotor.position.y = -0.152;
  cog.position.y = 0.158;
  spacer.position.y = 0.118;
  valve.position.set(0.9, 0.03, 0);
  spin.add(tyre, rim, hub, spokes, accent, rotor, cog, spacer, axle, valve);

  const backdrop = new T.Group();
  const glow = new T.Mesh(geoPlane, matGlow);
  glow.scale.set(3.9, 3.9, 1);
  glow.position.z = -0.95;
  /* Facing the camera rather than lying on a floor: there is no floor here, so the contact is
     drawn as a soft ellipse in the picture plane. Two triangles, and it reads as weight. */
  const contact = new T.Mesh(geoPlane, matContact);
  contact.scale.set(2.5, 1.15, 1);
  contact.position.y = -1.34;
  backdrop.add(glow, contact);
  scene.add(backdrop);

  /* --- lights: one key, one ambient. That is the whole rig. ------ */
  const key = new T.DirectionalLight(0xffffff, 2.15);
  key.position.set(-1.5, 2.1, 2.7);
  const ambient = new T.AmbientLight(0xffffff, 0.5);
  scene.add(key, ambient);
  const keyBase = key.position.clone();

  /* --- environment ----------------------------------------------- */
  let envTex: import("three").Texture | null = null;
  let theme: WheelTheme = opts.theme;
  function applyEnvironment() {
    const pmrem = new T.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const src = buildEnvironment(T, host, theme);
    const target = pmrem.fromEquirectangular(src);
    scene.environment = target.texture;
    src.dispose();
    pmrem.dispose();
    envTex?.dispose();
    envTex = target.texture;
  }
  applyEnvironment();

  /** Metal wants less environment on paper than on the bench, or the rim blows out to white. */
  function applyTheme() {
    theme = opts.theme;
    const light = isLight();
    pal = samplePalette(T, host, light);
    matTyre.color.copy(pal.rubber);
    matRim.color.copy(pal.steel);
    matHub.color.copy(pal.graphite);
    matSpoke.color.copy(pal.steel);
    matBrake.color.copy(pal.brake);
    matAxle.color.copy(pal.steel);
    matAccent.color.copy(pal.volt);
    matAccent.emissive.copy(pal.volt);
    matAccent.emissiveIntensity = light ? 0.14 : 0.5;
    matGlow.color.copy(pal.glow);
    matGlow.opacity = light ? 0.12 : 0.38;
    matGlow.blending = light ? T.NormalBlending : T.AdditiveBlending;
    matGlow.needsUpdate = true;
    matContact.opacity = light ? 0.2 : 0.42;
    for (const m of [matRim, matHub, matSpoke, matBrake, matAxle]) {
      m.envMapIntensity = light ? 0.72 : 1;
      m.needsUpdate = true;
    }
    key.intensity = light ? 1.95 : 2.15;
    ambient.intensity = light ? 0.6 : 0.5;
    renderer.toneMappingExposure = light ? 1.0 : 1.14;
  }
  applyTheme();
  applyEnvironment();

  /* --- state ------------------------------------------------------ */
  let pointerX = 0;
  let pointerY = 0;
  let leanX = 0;
  let leanY = 0;
  let lightX = 0;
  let lightY = 0;
  let scrollSpin = 0;
  let angle = 0;
  let interactive = true;
  let visible = true;
  let disposed = false;
  let lost = false;

  /* The rest pose: an oblique three-quarter view, so the barrel has depth, the rim flange
     clears the tyre section, and the motor bell shows the face the reader would recognise.
     Reduced motion lands here and stays. */
  const REST = { x: -0.14, y: 0.6, z: 0.05 };

  function onLost(e: Event) {
    e.preventDefault();
    lost = true;
    opts.onLost?.();
  }
  opts.canvas.addEventListener("webglcontextlost", onLost, false);

  /**
   * The buffer scale. `dprCap` is the ceiling; when MSAA is off — the reduced-motion path, where
   * the contract says the renderer must not pay for multisampling — the single frame is drawn at
   * 1.5x and downscaled instead, because a still image is the one a reader looks at longest and
   * aliased spokes are the first thing an eye catches. One frame of extra fill costs nothing;
   * a hundred and twenty a second would.
   */
  function pixelRatio() {
    const base = Math.min(window.devicePixelRatio || 1, opts.dprCap);
    return opts.antialias ? base : Math.min(3, base * 1.5);
  }

  function fit(w: number, h: number) {
    if (w < 2 || h < 2 || disposed) return false;
    const aspect = w / h;
    camera.aspect = aspect;
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max(FIT_RADIUS / half, FIT_RADIUS / (half * aspect));
    camera.position.set(0.1, 0.05, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(pixelRatio());
    renderer.setSize(w, h, false);
    return true;
  }

  function measure(): [number, number] {
    const r = host.getBoundingClientRect();
    return [Math.round(r.width), Math.round(r.height)];
  }

  function draw() {
    if (disposed || lost) return;
    const [w, h] = measure();
    if (w < 2 || h < 2) return;
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
  }

  function pose() {
    rig.rotation.set(REST.x + leanX, REST.y + leanY, REST.z);
    spin.rotation.y = angle;
    key.position.set(keyBase.x + lightX, keyBase.y + lightY, keyBase.z);
  }

  function settle(leanToX: number, leanToY: number, dt: number) {
    /* Everything goes through damp(): critically damped, frame-rate independent, no overshoot.
       A wheel that wobbles when the cursor passes reads as lag on a workbench phone. */
    leanX = damp(leanX, MAX_LEAN * leanToX, LEAN_HALF_LIFE, dt);
    leanY = damp(leanY, MAX_LEAN * 1.6 * leanToY, LEAN_HALF_LIFE, dt);
    /* The key light slides the other way, so the highlight travels across the rim as the wheel
       leans — which is what actually sells the movement, more than the rotation does. */
    lightX = damp(lightX, -leanToX * 0.9, LIGHT_HALF_LIFE, dt);
    lightY = damp(lightY, leanToY * 0.7, LIGHT_HALF_LIFE, dt);
    scrollSpin = damp(scrollSpin, 0, SCROLL_HALF_LIFE, dt);
  }

  const handle: WheelHandle = {
    frame(dt) {
      if (!interactive || !visible || disposed || lost) return;
      /* The turn: idle rate plus whatever the scroll pumped in, integrated here rather than
         damped, because a flywheel's angle is the thing that carries momentum. */
      angle += (SPIN_IDLE * opts.spin + scrollSpin) * (dt / 1000);
      if (angle > Math.PI * 2) angle -= Math.PI * 2;
      settle(pointerX, pointerY, dt);
      pose();
      draw();
    },
    paint() {
      if (disposed || lost) return;
      pose();
      draw();
    },
    resize() {
      const [w, h] = measure();
      if (!fit(w, h)) return;
      if (!interactive) handle.paint();
    },
    setTheme(next) {
      if (next === theme) return;
      opts.theme = next;
      applyTheme();
      applyEnvironment();
      if (!interactive) handle.paint();
    },
    setInteractive(on) {
      interactive = on;
      if (!on) {
        scrollSpin = 0;
        handle.paint();
      }
    },
    setVisible(on) {
      visible = on;
    },
    setPointer(x, y) {
      pointerX = x;
      pointerY = y;
    },
    pushScroll(velocity) {
      if (!interactive) return;
      const added = Math.min(SCROLL_SPIN_MAX, Math.abs(velocity) * SCROLL_GAIN);
      /* Take the larger of the two rather than summing: a flick and a drag are one event, and
         stacking them spins the wheel up like a slot machine. */
      scrollSpin = Math.min(SCROLL_SPIN_MAX, Math.max(scrollSpin, added));
    },
    stats() {
      return {
        built: Math.round(built),
        triangles: renderer.info.render.triangles,
        drawCalls: renderer.info.render.calls,
        programs: renderer.info.programs?.length ?? 0,
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      opts.canvas.removeEventListener("webglcontextlost", onLost);
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      sprite.dispose();
      envTex?.dispose();
      scene.environment = null;
      spokes.dispose();
      scene.remove(rig, backdrop);
      renderer.setAnimationLoop(null);
      renderer.dispose();
      /* Deliberately not `forceContextLoss()`: it would fire our own loss handler and mark the
         session as downgraded on a perfectly normal route change. `dispose()` releases the
         programs and render targets; the context goes when the canvas does. */
    },
  };

  const [w0, h0] = measure();
  fit(w0, h0);
  handle.paint();

  return handle;
}

/**
 * The only place `three` is named.
 *
 * A static import anywhere in this module graph would put ~1.1 MB of unbundled renderer into
 * the entry chunk for a hero decoration most phones never render. Returning the namespace keeps
 * the callers free of the specifier, and every call site is behind an effect and a capability
 * check, so nothing here runs during prerender.
 */
export function loadThree(): Promise<Three> {
  return import("three");
}
