// Every group ride: five riders everybody knows. Made to be sent to a friend. Pure function of time (lib/motion.js).
import * as M from './lib/motion.js';
import { createStage } from './lib/stage.js';
const { W, H, E, prog, springU, SPRING, font, text, rrect, shake } = M;

const C = { ink: '#0b0f16', white: '#ffffff', blue: '#60a5fa' };
const TEAM = [['Red', '#e03a2e'], ['Blue', '#2673e0'], ['Green', '#1f9d55'], ['Orange', '#f08a1c'], ['Purple', '#8b46d6']];
const CUTS = [0, 6, 12, 18, 24, 30];               // beats each shot starts on
const D = (s) => font(s, 700, 'Display'), I = (s, w = 700) => font(s, w, 'UI');
let stage;

const HITS = [
  [0, 'title', 'impact'], [6, 'orange', 'whoosh', { len: 0.4 }], [8, 'battery', 'blip', { pitch: 'A4' }], [9, 'battery', 'blip', { pitch: 'F4' }], [10, 'battery', 'blip', { pitch: 'D4' }],
  [12, 'green', 'boing', { pitch: 'A3' }], [18, 'blue', 'pop', { pitch: 'A5' }], [24, 'red', 'thud'], [30, 'purple', 'impact'], [30.5, 'charged', 'bell', { pitch: 'D6' }], [37, 'tag', 'pop', { pitch: 'D6' }],
];

/** Words on a solid tag: readable over any footage, tilted like a race plate. */
function tag(ctx, u, u0, u1, str, y, size, { bg = C.white, ink = C.ink, x = W / 2, rot = -0.025 } = {}) {
  if (u < u0 || u > u1) return;
  const k = springU(u, u0 - 0.15, SPRING.bouncy), out = E.inCubic(prog(u, u1 - 0.3, u1));
  ctx.save();
  ctx.translate(x + out * W, y); ctx.rotate(rot); ctx.scale(0.6 + 0.4 * k, 0.6 + 0.4 * k);
  ctx.font = D(size);
  const w = ctx.measureText(str).width + size * 0.6, h = size * 1.12;
  rrect(ctx, -w / 2, -h / 2, w, h, size * 0.16); ctx.fillStyle = bg; ctx.fill();
  text(ctx, str, 0, size * 0.34, D(size), ink, 'center');
  ctx.restore();
}

function battery(ctx, u, x, y, level, low) {
  const k = springU(u, 6.6, SPRING.bouncy);
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  rrect(ctx, -170, -70, 340, 140, 30); ctx.fillStyle = C.ink; ctx.fill();
  rrect(ctx, 174, -28, 22, 56, 10); ctx.fill();
  rrect(ctx, -152, -52, Math.max(26, 304 * level), 104, 18); ctx.fillStyle = low ? '#e03a2e' : '#1f9d55'; ctx.fill();
  text(ctx, Math.round(level * 100) + '%', 10, 28, D(84), C.white, 'center');
  ctx.restore();
}

function draw(ctx, u) {
  u = Math.max(0, u);
  let shot = 0; while (shot < 5 && u >= CUTS[shot + 1]) shot++;
  stage.draw(shot, (u - CUTS[shot]) * M.GRID.period);
  ctx.save();
  if (shot > 0) shake(ctx, u, CUTS[shot], 12);
  ctx.drawImage(stage.canvas, -16, -28, W + 32, H + 56);
  ctx.restore();
  const who = (a, b, i, l1, l2, s1 = 108) => {
    tag(ctx, u, a, b, l1, 360, s1, { bg: TEAM[i][1], ink: C.white });
    if (l2) tag(ctx, u, a + 1.2, b, l2, 500, 92, { bg: C.ink, ink: C.white, rot: 0.02 });
  };
  if (shot === 0) { tag(ctx, u, 0, 6, 'Every group ride', 400, 132); tag(ctx, u, 0.5, 6, 'has these five', 548, 112, { bg: C.ink, ink: C.white, rot: 0.02 }); }
  if (shot === 1) { who(6, 12, 3, '"One more mile"', 'at 2% battery', 124); battery(ctx, u, W / 2, 1400, u < 8 ? 0.02 : u < 10 ? 0.01 : 0, true); }
  if (shot === 2) who(12, 18, 2, 'Never once checked', 'tire pressure');
  if (shot === 3) who(18, 24, 1, 'Will tell you', 'about 52 volts', 130);
  if (shot === 4) who(24, 30, 0, 'All the upgrades', 'Still last', 124);
  if (shot === 5) {
    who(30, 45, 4, 'The one who', 'actually charged it', 130);
    const k = springU(u, 37, SPRING.gentle);
    if (u > 36.8) {
      ctx.save(); ctx.translate(0, (1 - k) * 800);
      rrect(ctx, 70, 1150, W - 140, 330, 40); ctx.fillStyle = C.ink; ctx.fill();
      text(ctx, 'Tag all five', W / 2, 1258, D(100), C.white, 'center');
      text(ctx, 'E-bike acting up? Free diagnosis:', W / 2, 1332, I(40, 600), '#c3cedb', 'center');
      text(ctx, 'ampworkshop.pages.dev', W / 2, 1412, D(76), C.blue, 'center');
      ctx.restore();
    }
  }
}

M.film({ draw, hits: HITS, samples: 1, fonts: ['700 40px Display', '600 40px UI'],
  init: async () => { stage = createStage(W, H, M.GRID.period); await stage.ready(); } });
