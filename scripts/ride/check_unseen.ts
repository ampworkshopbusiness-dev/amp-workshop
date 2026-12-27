/**
 * Buildings hidden behind other buildings are skipped. This rides the city and, every so often,
 * tests every point of every block the slow way: nothing in plain sight may be missing for long.
 */
import * as L from "../../src/ride/city/layout";
import { CROSS_Y } from "../../src/ride/city/skyway";
import { createSight, hidden } from "../../src/ride/city/occlude";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const REACH = 395;
let [tested, shown, missing, big, lines, truly] = [0, 0, 0, 0, 0, 0];
let spent = 0;
for (const [x0, z0, dx, dz, y] of [[-300, 64, 1, 0, 0], [64, 330, 0, -1, 0], [-128, 420, 0, -1, CROSS_Y], [330, -192, -1, 0, 0], [-64, -400, 0, 1, 0]] as const) {
  const sight = createSight();
  for (let f = 0; f < 60 * 14; f++) {
    const m = (f / 60) * 26;
    const eye = { x: x0 + dx * m, y: y + 3, z: z0 + dz * m };
    const t = performance.now();
    sight.step(1 / 60, eye, REACH);
    spent += performance.now() - t;
    lines++;
    if (f < 240 || f % 120) continue;
    for (let i = 0; i < L.BLOCKS; i++)
      for (let j = 0; j < L.BLOCKS; j++) {
        const [cx, cz] = [L.GRID_MIN + (i + 0.5) * 64, L.GRID_MIN + (j + 0.5) * 64];
        if (Math.hypot(cx - eye.x, cz - eye.z) > REACH) continue;
        tested++;
        if (sight.spots(i * L.BLOCKS + j).every((p) => hidden(eye, p))) truly++;
        const is = sight.any(cx - 1, cx + 1, cz - 1, cz + 1);
        if (is) {
          shown++;
          continue;
        }
        const list = sight.spots(i * L.BLOCKS + j);
        const open = list.filter((p) => !hidden(eye, p)).length;
        if (open) missing++;
        /* More than a sliver of a block. */
        if (open <= list.length * 0.1) continue;
        /* It may have come out from behind a corner this very frame. A fifth of a second is all it gets. */
        for (let k = 0; k < 12; k++) sight.step(1 / 60, eye, REACH);
        if (!sight.any(cx - 1, cx + 1, cz - 1, cz + 1)) big++;
      }
  }
}
ok(shown / tested < 0.8, `${Math.round((1 - shown / tested) * 100)}% of the blocks near the rider are hidden and skipped (${Math.round((truly / tested) * 100)}% are hidden at that instant)`);
ok(big === 0, `no block in plain sight is missing (${big}); ${missing} of ${tested} show less than a sliver`);
ok(spent / lines < 1, `it takes ${(spent / lines).toFixed(2)} ms a frame`);
console.log(bad ? `UNSEEN: ${bad} FAILED` : "UNSEEN: ALL OK");
process.exit(bad ? 1 : 0);
