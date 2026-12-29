/** The other bikes' sound: who gets a voice, how loud, which ear, and the pitch as one goes by. */
import { EARSHOT, VOICES, doppler, nearness, seat, sideOf } from "../../src/ride/otherBikes";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
  if (!pass) bad++;
};
const gaps = [0, 3, 10, 30, 60, EARSHOT - 1];
ok(nearness(0) === 1 && nearness(EARSHOT) === 0 && gaps.every((g, i) => !i || nearness(g) < nearness(gaps[i - 1])), `quieter with distance: ${gaps.map((g) => nearness(g).toFixed(2)).join(" ")}`);
ok(doppler(30) > 1.05 && doppler(-30) < 0.95 && doppler(0) === 1 && Number.isFinite(doppler(9999)), "higher coming, lower leaving");
const ear = { x: 5, z: 5, yaw: 0 };
ok(sideOf(ear, 15, 5) > 0.5 && sideOf(ear, -5, 5) < -0.5 && Math.abs(sideOf(ear, 5, -20)) < 0.01, "right is right, left is left");
ok(sideOf({ ...ear, yaw: Math.PI / 2 }, 5, 15) > 0.5 && Math.abs(sideOf({ ...ear, yaw: Math.PI / 2 }, 25, 5)) < 0.01, "and it turns with the bike");
const none = Array.from({ length: VOICES }, () => null);
const first = seat(none, ["a", "b", "c", "d"]);
ok(first.join() === "a,b,c", "the nearest get the voices");
ok(seat(first, ["d", "c", "a"]).join() === "a,d,c", "a bike still close keeps its own voice");
ok(seat(first, []).every((v) => v === null), "nobody near, nobody heard");
console.log(bad ? `HEARD CHECK: ${bad} failed` : "HEARD CHECK OK");
if (bad) process.exit(1);
