/**
 * One graphics context for every preview on the page. Browsers allow only a handful, so each
 * scene is drawn on a shared hidden canvas and copied into its card. Only cards on screen are
 * drawn. A slow phone drops to 30 frames a second first, and only then to a softer picture.
 */
import * as T from "three";
import type { BuildChoices } from "../../lib/buildModel";
import { buildDiorama, fitFov, type Diorama, type DioramaKind } from "./scenes";

interface Card {
  canvas: HTMLCanvasElement;
  world: Diorama;
  fov: number;
  yaw: number;
  /** Shares of the picture covered by words or panels, from `--pad-*` in the CSS. */
  pad: { l: number; r: number; t: number; b: number };
  tick: number;
  seen: boolean;
  still: boolean;
  drawn: boolean;
  /** Something in the picture is still loading. */
  waiting: boolean;
  time: number;
  born: number;
  onReady: () => void;
}

let renderer: T.WebGLRenderer | null = null;
const cards = new Set<Card>();
let frame = 0;
let last = 0;
let cost = 12;
let scale = 1;
/** Gap between frames. Full speed until the drawing itself is what is slow. */
let pace = 14;

function draw(card: Card, dt: number) {
  if (card.waiting) return;
  if (!renderer) return;
  const box = card.canvas.getBoundingClientRect();
  const dpr = Math.min(2, Math.max(1.35, devicePixelRatio || 1)) * scale;
  const w = Math.max(2, Math.round(box.width * dpr));
  const h = Math.max(2, Math.round(box.height * dpr));
  if (card.canvas.width !== w || card.canvas.height !== h) {
    card.canvas.width = w;
    card.canvas.height = h;
  }
  const size = renderer.getSize(new T.Vector2());
  if (size.x < w || size.y < h) renderer.setSize(Math.max(size.x, w), Math.max(size.y, h), false);
  const full = renderer.domElement.height;
  card.time += dt;
  const fade = card.world.step(dt, card.time, card.yaw);
  if (card.tick++ % 40 === 0) {
    const css = getComputedStyle(card.canvas);
    const read = (side: string) => (parseFloat(css.getPropertyValue(`--pad-${side}`)) || 0) / 100;
    card.pad = { l: read("l"), r: read("r"), t: read("t"), b: read("b") };
  }
  const { l, r, t: top, b } = card.pad;
  const cam = card.world.camera;
  const [freeW, freeH] = [w * (1 - l - r), h * (1 - top - b)];
  cam.aspect = w / h;
  cam.fov = (2 * Math.atan(Math.tan((fitFov(card.fov, freeW / freeH) * Math.PI) / 360) / (1 - top - b)) * 180) / Math.PI;
  cam.setViewOffset(w, h, ((r - l) / 2) * w, ((b - top) / 2) * h, w, h);
  renderer.toneMapping = card.world.film ? T.ACESFilmicToneMapping : T.NoToneMapping;
  renderer.setViewport(0, 0, w, h);
  renderer.setScissor(0, 0, w, h);
  renderer.render(card.world.scene, card.world.camera);
  const g = card.canvas.getContext("2d");
  if (!g) return;
  g.globalAlpha = 1;
  g.fillStyle = "#05070d";
  g.fillRect(0, 0, w, h);
  g.globalAlpha = card.still ? 1 : fade;
  g.drawImage(renderer.domElement, 0, full - h, w, h, 0, 0, w, h);
  if (!card.drawn) {
    card.drawn = true;
    card.onReady();
  }
}

function loop(now: number) {
  frame = requestAnimationFrame(loop);
  /* A ride covers the whole page, so the cards behind it wait. */
  if (document.hidden || document.documentElement.classList.contains("in-ride") || now - last < pace) return;
  const dt = Math.min(0.05, (now - last) / 1000 || 0.03);
  last = now;
  const from = performance.now();
  for (const card of cards) {
    if (!card.seen) continue;
    /* Asked for less motion: drawn while the models arrive, then left alone. */
    if (card.still && card.drawn && now - card.born > 6000) continue;
    draw(card, card.still ? 0 : dt);
  }
  cost += (performance.now() - from - cost) * 0.08;
  if (cost > 13 && pace < 30) {
    pace = 30;
  } else if (cost > 26 && scale > 0.7) {
    scale -= 0.1;
    cost = 14;
  }
}

export function mountDiorama(o: { canvas: HTMLCanvasElement; kind: DioramaKind; choices: BuildChoices; item?: string; still: boolean; onReady: () => void }) {
  renderer ??= new T.WebGLRenderer({ antialias: true, powerPreference: "low-power" });
  renderer.setPixelRatio(1);
  renderer.setScissorTest(true);
  const world = buildDiorama(T, o.kind, o.choices, o.item);
  const card: Card = { canvas: o.canvas, world, fov: world.camera.fov, yaw: 0, pad: { l: 0, r: 0, t: 0, b: 0 }, tick: 0, seen: true, still: o.still, drawn: false, waiting: !!world.ready, time: o.still ? 5 : 0, born: performance.now(), onReady: o.onReady };
  if (o.still) world.step(3.2, 5, 0);
  void world.ready?.finally(() => {
    card.waiting = false;
  });
  cards.add(card);
  if (!frame) {
    last = performance.now();
    frame = requestAnimationFrame(loop);
  }
  return {
    see(on: boolean) {
      card.seen = on;
    },
    turn(by: number) {
      card.yaw += by;
      if (card.still) draw(card, 0);
    },
    dispose() {
      cards.delete(card);
      world.dispose();
      if (cards.size) return;
      cancelAnimationFrame(frame);
      frame = 0;
      renderer?.dispose();
      renderer?.forceContextLoss();
      renderer = null;
    },
  };
}
