/** On foot: running, walls, curbs, cliffs, water, cars and getting up. */
import { newWalker, stepWalker, GET_UP, RUN, rising, type FootGround } from "../../src/ride/walker";
const flat: FootGround = { floor: () => 0, solid: () => false, water: () => false, movers: () => [] };
const go = (g: FootGround, secs: number, inp = { run: 1, turn: 0, jump: false }, dt = 1 / 60, y = 0) => { const w = newWalker(0, y, 0, 0); let top = y; for (let t = 0; t < secs; t += dt) { stepWalker(w, inp, g, dt); top = Math.max(top, w.y); } return { ...w, top }; };
let bad = 0;
const say = (n: string, ok: boolean, v: unknown) => {
  if (!ok) bad++;
  console.log(ok ? "ok" : "FAIL", n, v);
};
let w = go(flat, 3); say("runs", Math.abs(-w.vz - RUN) < 0.1, w.z);
say("same at 20fps", Math.abs(go(flat, 3, undefined, 0.05).z - w.z) < 0.6, go(flat, 3, undefined, 0.05).z);
w = go({ ...flat, solid: (_, z) => z < -5 }, 3); say("wall", w.z > -5 && w.z < -4.5, w.z);
w = go({ ...flat, floor: (_, z) => (z < -5 ? 8 : 0) }, 3); say("cliff blocks", w.z > -5.01 && w.y === 0, w.z);
w = go({ ...flat, floor: (_, z) => (z < -5 ? 0.2 : 0) }, 3); say("curb", w.z < -10 && w.y === 0.2, w.y);
w = go({ ...flat, floor: (_, z) => -z * 0.35 }, 3); say("hill up", w.z < -15 && w.grounded, [w.z, w.y]);
w = go({ ...flat, floor: (_, z) => z * 0.35 }, 3); say("hill down", w.grounded, [w.z, w.y]);
w = go({ ...flat, floor: (_, z) => (z < -5 ? -20 : 0) }, 4); say("falls off", w.y === -20, w.y);
w = go(flat, 1.5, { run: 0, turn: 0, jump: true }); say("jump", w.top > 0.9 && w.top < 1.3, w.top);
w = go({ ...flat, floor: (_, z) => (z < -3 ? -12 : 0), water: (_, z) => z < -3, waterTop: -1 }, 6); say("swims", w.swimming && Math.abs(w.y + 2.15) < 0.2, [w.y, w.z]);
let hit = 0; { const me = newWalker(0, 0, 0, 0); let cz = -20; for (let t = 0; t < 3; t += 1 / 60) { cz += 15 / 60; hit = Math.max(hit, stepWalker(me, { run: 0, turn: 0, jump: false }, { ...flat, movers: () => [{ id: 1, x: 0.3, y: 0, z: cz, yaw: Math.PI, halfLen: 1.4, radius: 0.9, tall: 1.4, vx: 0, vz: 15, light: false }] }, 1 / 60).hit); } say("car", hit > 8 && Number.isFinite(me.x), [hit, me.x, me.z]); }
say("gets up", rising(GET_UP).high < 0.3 && rising(GET_UP).down > 1.2 && Math.abs(rising(0).high - 1.62) < 1e-6 && rising(0).down === 0, rising(GET_UP));
if (bad) process.exit(1);
