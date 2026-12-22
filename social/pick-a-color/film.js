// Pick a color: five racers, one lap, one choice. Pure function of time (lib/motion.js).
import * as M from './lib/motion.js';
import { createStage } from './lib/stage.js';
const { W, H, E, prog, springU, SPRING, font, text, rrect, shake } = M;

const C = { ink: '#0b0f16', white: '#ffffff', blue: '#60a5fa' };
const TEAM = [['Red', '#e03a2e'], ['Blue', '#2673e0'], ['Green', '#1f9d55'], ['Orange', '#f08a1c'], ['Purple', '#8b46d6']];
const CUTS = [0, 6, 12, 18, 24, 30, 36];           // beats each shot starts on
const D = (s) => font(s, 700, 'Display'), I = (s, w = 700) => font(s, w, 'UI');
let stage;

const HITS = [
  [0, 'pick a color', 'impact'], [1, 'red', 'tok', { pitch: 'D5' }], [1.5, 'blue', 'tok', { pitch: 'F5' }], [2, 'green', 'tok', { pitch: 'A5' }],
  [2.5, 'orange', 'tok', { pitch: 'C6' }], [3, 'purple', 'tok', { pitch: 'D6' }], [6, 'gate drops', 'impact'],
  [12, 'jump', 'whoosh', { len: 0.5 }], [18, 'last place', 'boing', { pitch: 'A3' }], [24, 'the move', 'whoosh', { len: 0.4 }],
  [30, 'photo finish', 'riser', { len: 1.2 }], [35, 'line', 'click'], [36, 'winner', 'impact'], [36.5, 'name', 'bell', { pitch: 'D6' }],
  [40, 'plug', 'pop', { pitch: 'A5' }],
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

/** Live running order across the top. Dots swap places as racers pass. */
function order(ctx, u, shot, t) {
  if (shot === 0 || shot >= 5) return;
  const now = stage.order(shot, t), past = Array.from({ length: 8 }, (_, k) => stage.order(shot, Math.max(0, t - k * 0.04)));
  const y = 268, gap = 150, x0 = W / 2 - gap * 2, r = 50;
  rrect(ctx, x0 - 92, y - 72, gap * 4 + 184, 144, 72); ctx.fillStyle = 'rgba(11,15,22,.82)'; ctx.fill();
  now.forEach((id, i) => {
    const x = x0 + gap * past.reduce((n, o) => n + o.indexOf(id), 0) / past.length;
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = TEAM[id][1]; ctx.fill();
    text(ctx, String(i + 1), x, y + 21, D(60), C.white, 'center');
  });
}

function draw(ctx, u) {
  u = Math.max(0, u);
  let shot = 0; while (shot < 6 && u >= CUTS[shot + 1]) shot++;
  const t = (u - CUTS[shot]) * M.GRID.period;
  stage.draw(shot, shot === 5 ? Math.min(t, 5 * M.GRID.period) : t);
  ctx.save();
  if ([6, 12, 24, 36].includes(CUTS[shot])) shake(ctx, u, CUTS[shot], 14);
  ctx.drawImage(stage.canvas, -16, -28, W + 32, H + 56);
  ctx.restore();
  order(ctx, u, shot, t);

  if (shot === 0) {
    tag(ctx, u, 0, 6, 'Pick a color', 470, 176);
    TEAM.forEach(([n, c], i) => tag(ctx, u, 1 + i * 0.5, 6, n, 1290 + (i % 2) * 104, 84, { bg: c, ink: C.white, x: 160 + i * 190, rot: 0.02 * (i % 2 ? 1 : -1) }));
    tag(ctx, u, 3.6, 6, 'No switching.', 640, 92, { bg: C.ink, ink: C.white, rot: 0.02 });
  }
  if (shot === 1) tag(ctx, u, 6.4, 11.8, 'Blue gets the jump', 1420, 104);
  if (shot === 2) tag(ctx, u, 12.4, 17.8, 'Still blue...', 1420, 116);
  if (shot === 3) { tag(ctx, u, 18.4, 23.8, 'Purple is dead last', 1400, 108, { bg: TEAM[4][1], ink: C.white }); tag(ctx, u, 20.4, 23.8, 'Sorry, purple.', 1530, 76, { bg: C.ink, ink: C.white, rot: 0.02 }); }
  if (shot === 4) { tag(ctx, u, 24.4, 27, 'Hold on', 1420, 130); tag(ctx, u, 27, 29.9, 'PURPLE?!', 1420, 180, { bg: TEAM[4][1], ink: C.white, rot: 0.03 }); }
  if (shot === 5) tag(ctx, u, 30.4, 36, 'Red or purple?', 1420, 120);
  if (shot === 6) {
    tag(ctx, u, 36, 45, 'Purple wins', 430, 176, { bg: TEAM[4][1], ink: C.white });
    tag(ctx, u, 37, 45, 'From dead last', 595, 88, { bg: C.ink, ink: C.white, rot: 0.02 });
    const k = springU(u, 39.8, SPRING.gentle);
    if (u > 39.6) {
      ctx.save(); ctx.translate(0, (1 - k) * 700);
      rrect(ctx, 70, 1150, W - 140, 330, 40); ctx.fillStyle = C.ink; ctx.fill();
      text(ctx, 'Did you call it?', W / 2, 1252, D(84), C.white, 'center');
      text(ctx, 'Race them yourself, free:', W / 2, 1328, I(40, 600), '#c3cedb', 'center');
      text(ctx, 'ampworkshop.pages.dev', W / 2, 1410, D(76), C.blue, 'center');
      ctx.restore();
    }
  }
}

M.film({ draw, hits: HITS, samples: 1, fonts: ['700 40px Display', '600 40px UI'],
  init: async () => { stage = createStage(W, H, M.GRID.period); await stage.ready(); } });
