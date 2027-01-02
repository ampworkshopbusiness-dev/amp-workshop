/** On foot: running, walls, curbs, cliffs, water, cars and getting up. */
import { newWalker, stepWalker, GET_UP, WALK, SPRINT, rising, type FootGround } from "../../src/ride/walker";
import { along, looksAt } from "../../src/ride/benches";
const flat: FootGround = { floor: () => 0, solid: () => false, water: () => false, movers: () => [] };
const go = (g: FootGround, secs: number, inp = { run: 1, turn: 0, jump: false }, dt = 1 / 60, y = 0) => { const w = newWalker(0, y, 0, 0); let top = y; for (let t = 0; t < secs; t += dt) { stepWalker(w, inp, g, dt); top = Math.max(top, w.y); } return { ...w, top }; };
let bad = 0;
const say = (n: string, ok: boolean, v: unknown) => {
  if (!ok) bad++;
  console.log(ok ? "ok" : "FAIL", n, v);
};
let w = go(flat, 3); say("walks at 6 mph", Math.abs(-w.vz / 0.44704 - 6) < 0.1, w.vz);
say("same at 20fps", Math.abs(go(flat, 3, undefined, 0.05).z - w.z) < 0.6, go(flat, 3, undefined, 0.05).z);
w = go({ ...flat, solid: (_, z) => z < -5 }, 3); say("wall", w.z > -5 && w.z < -4.5, w.z);
w = go({ ...flat, floor: (_, z) => (z < -5 ? 8 : 0) }, 3); say("cliff blocks", w.z > -5.01 && w.y === 0, w.z);
w = go({ ...flat, floor: (_, z) => (z < -5 ? 0.2 : 0) }, 7); say("curb", w.z < -10 && w.y === 0.2, w.y);
w = go({ ...flat, floor: (_, z) => -z * 0.35 }, 7); say("hill up", w.z < -15 && w.grounded, [w.z, w.y]);
w = go({ ...flat, floor: (_, z) => z * 0.35 }, 3); say("hill down", w.grounded, [w.z, w.y]);
w = go({ ...flat, floor: (_, z) => (z < -5 ? -20 : 0) }, 4); say("falls off", w.y === -20, w.y);
w = go(flat, 1.5, { run: 0, turn: 0, jump: true }); say("jump", w.top > 0.9 && w.top < 1.3, w.top);
w = go({ ...flat, floor: (_, z) => (z < -3 ? -12 : 0), water: (_, z) => z < -3, top: () => -1 }, 6); say("swims", w.swimming && Math.abs(w.y + 2.15) < 0.2, [w.y, w.z]);
let hit = 0; { const me = newWalker(0, 0, 0, 0); let cz = -20; for (let t = 0; t < 3; t += 1 / 60) { cz += 15 / 60; hit = Math.max(hit, stepWalker(me, { run: 0, turn: 0, jump: false }, { ...flat, movers: () => [{ id: 1, x: 0.3, y: 0, z: cz, yaw: Math.PI, halfLen: 1.4, radius: 0.9, tall: 1.4, vx: 0, vz: 15, light: false }] }, 1 / 60).hit); } say("car", hit > 8 && Number.isFinite(me.x), [hit, me.x, me.z]); }
say("gets up", rising(GET_UP).high < 0.3 && rising(GET_UP).down > 1.2 && Math.abs(rising(0).high - 1.62) < 1e-6 && rising(0).down === 0, rising(GET_UP));
const sea: FootGround = { ...flat, floor: () => -9, water: () => true, top: () => 0 };
const swim = (inp: object, secs: number, y = -1.15) => { const m = newWalker(0, y, 0, 0); for (let t = 0; t < secs; t += 1 / 60) stepWalker(m, { run: 0, turn: 0, jump: false, ...inp }, sea, 1 / 60); return m; };
w = swim({ run: 1, gaze: -1 }, 3); say("dives", w.y < -4, w.y);
w = swim({ run: 1, gaze: -1 }, 12); say("stops at the bed", w.y === -9, w.y);
w = swim({ rise: true }, 5, -9); say("swims up", Math.abs(w.y + 1.15) < 0.2, w.y);
w = swim({}, 14, -9); say("floats up", Math.abs(w.y + 1.15) < 0.2, w.y);
w = swim({ run: 1, sprint: true }, 3); say("swims on top", Math.abs(w.y + 1.15) < 0.2 && w.z < -9, [w.y, w.z]);
w = go(flat, 3, { run: 1, turn: 0, jump: false, sprint: true } as never); say("runs at 17 mph", Math.abs(-w.vz / 0.44704 - 17) < 0.1 && -w.vz <= WALK * SPRINT + 1e-6, w.vz);
w = go(flat, 3, { run: 1, side: 1, turn: 0, jump: false, sprint: true } as never); say("no faster on a slant", Math.hypot(w.vx, w.vz) / 0.44704 < 17.1, w.vz);
w = go(flat, 2, { run: 0, turn: 0, jump: false, side: 1 } as never); say("sidesteps right", w.x > 3 && Math.abs(w.z) < 0.01, w.x);
{ const m = newWalker(0, 0, 0, 0, GET_UP + 1); m.vz = -25; let h = 0; for (let t = 0; t < 12; t += 1 / 60) h = Math.max(h, stepWalker(m, { run: 0, turn: 0, jump: false }, { ...flat, solid: (_, z) => z < -20 && z > -20.3 }, 1 / 60).hit); say("slides into a wall", m.z > -20 && h > 4 && m.down === 0, [m.z, h, m.down]); }
{ const m = newWalker(0, 0, 0, 0, GET_UP + 1); m.vz = -20; for (let t = 0; t < 12; t += 1 / 60) stepWalker(m, { run: 0, turn: 0, jump: false }, flat, 1 / 60); say("slides a long way, then gets up", m.z < -18 && m.z > -28 && m.down === 0, [m.z, m.down]); }
const hut: FootGround = { ...flat, solid: (_, z, y) => z < -5 && z > -15 && (y ?? 0) < 7.9, roof: (_, z) => (z < -5 && z > -15 ? 8 : null) };
w = go(hut, 9); say("climbs a wall", w.top > 7.9, w.top);
w = go(hut, 30); say("walks off the far side", w.z < -15 && w.y === 0, [w.y, w.z]);
w = go({ ...hut, roof: () => null }, 9); say("a tree is no ladder", w.top < 0.1 && w.z > -5.1, [w.top, w.z]);
{ const m = newWalker(0, 0, 0, 0); let t = 0; for (; t < 20 && !(m.climbing && m.y > 2); t += 1 / 60) stepWalker(m, { run: 1, turn: 0, jump: false }, hut, 1 / 60); stepWalker(m, { run: 0, turn: 0, jump: true }, hut, 1 / 60); for (t = 0; t < 2; t += 1 / 60) stepWalker(m, { run: 0, turn: 0, jump: false }, hut, 1 / 60); say("lets go of a wall", !m.climbing && m.y === 0, m.y); }
{ const e = { x: 0, y: 1.6, z: 0 } as never; const to = (x: number, y: number, z: number) => ((l) => ({ x: x / l, y: y / l, z: z / l }) as never)(Math.hypot(x, y, z)); const bench = along(0, 0.55, -2, 0, 0.65);
  say("the dot is on the bench", looksAt(e, to(0, -1, -2), bench, 0.5) !== null, ""); say("and off it", looksAt(e, to(0, 0.2, -2), bench, 0.5) === null && looksAt(e, to(0, -1, 2), bench, 0.5) === null, ""); }
if (bad) process.exit(1);
{
  /* Strafing and hopping, by the rules of the shooters they come from. */
  const mph = (v: { vx: number; vz: number }) => Math.hypot(v.vx, v.vz) / 0.44704;
  const s = newWalker(0, 0, 0, 0);
  for (let i = 0; i < 60; i++) stepWalker(s, { run: 0, side: 1, turn: 0, jump: false }, flat, 1 / 60);
  say("steps sideways", s.x > 1.5 && Math.abs(s.z) < 0.01 && Math.abs(mph(s) - 6) < 0.1, [s.x, s.z]);
  const stop = (side: number) => { const q = { ...s }; let n = 0; while (q.vx > 0.1 && n < 99) stepWalker(q, { run: 0, side, turn: 0, jump: false }, flat, 1 / 60), n++; return n; };
  say("the other key stops you sooner", stop(-1) < stop(0) * 0.6, [stop(-1), stop(0)]);
  const hopping = (strafe: boolean, dt: number) => {
    const h = newWalker(0, 0, 0, 0);
    for (let t = 0; t < 1.5; t += dt) stepWalker(h, { run: 1, turn: 0, jump: false, sprint: true }, flat, dt);
    for (let t = 0; t < 8; t += dt) {
      const side = Math.sin(t * 4) > 0 ? 1 : -1;
      if (strafe) h.yaw += side * 1.6 * dt;
      stepWalker(h, { run: strafe ? 0 : 1, side: strafe ? side : 0, turn: 0, jump: h.grounded, sprint: true }, flat, dt);
    }
    return mph(h);
  };
  say("hopping straight keeps 17 mph", Math.abs(hopping(false, 1 / 60) - 17) < 0.3, hopping(false, 1 / 60));
  say("strafing hops go faster", hopping(true, 1 / 60) > 20 && hopping(true, 1 / 60) <= 30.1, hopping(true, 1 / 60));
  say("at any frame rate", hopping(true, 1 / 30) > 20 && hopping(true, 1 / 144) > 20, [hopping(true, 1 / 30), hopping(true, 1 / 144)]);
}
{
  /* Jumping at walls: thin ones in one leap, tall ones only by climbing. */
  const wall = (tall: number, thick: number): FootGround => ({ ...flat, solid: (_, z, y) => z < -5 && z > -5 - thick && (y ?? 0) < tall, roof: (_, z) => (z < -4.7 && z > -5.3 - thick ? tall : null) });
  const leap = (tall: number, thick: number, secs: number, dt = 1 / 60) => {
    const m = newWalker(0, 0, -4.4, 0);
    let high = 0;
    let climbed = false;
    for (let t = 0; t < secs; t += dt) stepWalker(m, { run: 1, turn: 0, jump: t < dt }, wall(tall, thick), dt), (high = Math.max(high, m.y)), (climbed ||= m.climbing);
    return { ...m, high, climbed };
  };
  for (const dt of [1 / 144, 1 / 60, 1 / 30]) {
    const a = leap(1.8, 0.15, 2, dt);
    say("jumps a fence in one go", a.z < -6 && a.y === 0 && !a.climbed, [a.z, a.high]);
    const b = leap(2.5, 0.4, 2, dt);
    say("and a wall taller than a person", b.z < -6.5 && !b.climbed, [b.z, b.high]);
  }
  const c = leap(6, 0.4, 1);
  say("but not a house", c.z > -5 && c.high < 4, [c.z, c.high]);
}
if (bad) process.exit(1);
