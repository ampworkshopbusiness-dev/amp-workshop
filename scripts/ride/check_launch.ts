import { newLaunch, stepLaunch } from "../../src/ride/launch";
let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
/* 12 mph a second: 30 in 2.5 s, 60 in 5 s and 100 in 8.33 s. */
for (const fps of [30, 60, 144]) {
  const l = newLaunch();
  for (let i = 0; i < 30; i++) stepLaunch(l, 0, 1 / fps);
  const got: number[] = [];
  for (let t = 0; t < 10; t += 1 / fps) if (stepLaunch(l, t * 12, 1 / fps)) got.push(1);
  ok(got.length === 3 && Math.abs(l.times[100] - 100 / 12) < 0.05 && Math.abs(l.times[30] - 2.5) < 0.05 && Math.abs(l.times[60] - 5) < 0.05, `${fps} pictures a second: 0-30 in ${l.times[30].toFixed(2)} s, 0-60 in ${l.times[60].toFixed(2)} s, 0-100 in ${l.times[100].toFixed(2)} s`);
}
const roll = newLaunch();
for (let t = 0; t < 8; t += 0.02) stepLaunch(roll, 20 + t * 12, 0.02);
ok(!roll.times[30] && !roll.times[60], "a rolling start is not timed");
const quit = newLaunch();
for (let t = 0; t < 12; t += 0.02) stepLaunch(quit, t < 3 ? t * 12 : t < 5 ? 36 - (t - 3) * 10 : 16 + (t - 5) * 12, 0.02);
ok(quit.times[30] > 0 && !quit.times[60], "backing off ends the run, and 0-60 stays empty");
console.log(bad ? `LAUNCH: ${bad} FAILED` : "LAUNCH: ALL OK");
process.exit(bad ? 1 : 0);
