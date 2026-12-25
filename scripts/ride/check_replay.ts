/* Highlights: run with esbuild + node like check_play. */
import { F, KEEP, createPlayer, createReel, poseAt, type Held } from "../../src/ride/replay";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
const none: Held = { wheelie: false, stoppie: false, scrape: false, peg: false, jump: false };
const dt = 1 / 60;
/** Rides a wide circle at 12 m/s, holding the listed tricks. */
function ride(reel: ReturnType<typeof createReel>, seconds: number, held: [keyof Held, number, number][], from = 0) {
  for (let i = 0; i < seconds / dt; i++) {
    const t = from + i * dt;
    const a = (t * 12) / 60;
    const up = { ...none };
    for (const [k, on, off] of held) if (i * dt >= on && i * dt < off) up[k] = true;
    reel.step(dt, 12 * dt, up, () => {
      const pose = new Array<number>(F.size).fill(0);
      pose[F.x] = Math.sin(a) * 60;
      pose[F.z] = -Math.cos(a) * 60;
      pose[F.yaw] = a + Math.PI / 2;
      pose[F.qx + 3] = 1;
      pose[F.speed] = 12;
      return { pose, field: [t, 0, 0, 0, 0, 0, 0] };
    });
  }
}
{
  const reel = createReel();
  ride(reel, 60, [["wheelie", 5, 9], ["jump", 15, 16.4], ["stoppie", 25, 26.5], ["scrape", 35, 38], ["wheelie", 45, 45.5]]);
  reel.finish();
  const got = reel.moments();
  ok(got.length === KEEP && got.map((m) => m.kind).join() === "scrape,jump,wheelie", `the best ${KEEP} are kept, best first: ${got.map((m) => `${m.kind} ${m.secs.toFixed(1)} s`).join(", ")}`);
  ok(got.every((m) => m.to - m.from > m.secs + 1.5), "each has a run-up and a follow-through");
  ok(got[0].frames.length > 100 && got[0].frames.length < 200, `${got[0].frames.length} poses for ${(got[0].to - got[0].from).toFixed(1)} s, 30 a second`);
}
{
  const reel = createReel();
  ride(reel, 60, [["wheelie", 5, 55]]);
  reel.finish();
  const [m] = reel.moments();
  ok(m.secs > 49 && m.to - m.from < 15, `a ${m.secs.toFixed(0)} second wheelie shows its last ${(m.to - m.from).toFixed(0)} seconds`);
}
{
  const reel = createReel();
  ride(reel, 20, [["wheelie", 5, 9], ["scrape", 6, 8]]);
  reel.finish();
  ok(reel.moments().length === 1, "two tricks at once are one highlight");
}
{
  const reel = createReel();
  ride(reel, 8, [["wheelie", 4, 8]]);
  reel.stop();
  ride(reel, 8, [], 500);
  reel.finish();
  const [m] = reel.moments();
  const jumps = m.frames.some((s, i) => i > 0 && Math.hypot(s.pose[F.x] - m.frames[i - 1].pose[F.x], s.pose[F.z] - m.frames[i - 1].pose[F.z]) > 1);
  ok(m.kind === "wheelie" && !jumps, "a trick that ends in a crash is kept, and never runs across the reset");
  reel.reset();
  ok(!reel.moments().length, "a new race starts empty");
}
{
  const reel = createReel();
  ride(reel, 12, []);
  reel.finish();
  ok(reel.moments().length === 1 && reel.moments()[0].kind === "finish", "with no tricks the run to the line is shown");
  const [m] = reel.moments();
  let near = 99;
  let far = 0;
  let step = 0;
  let behind = 0;
  let was: { x: number; z: number } | null = null;
  const p = createPlayer(m, () => 0);
  for (let i = 0; i < (m.to - m.from - 0.1) / dt; i++) {
    p.step(dt);
    const c = p.camera(dt);
    const { pose } = p.pose();
    const d = Math.hypot(c.eye.x - c.at.x, c.eye.z - c.at.z);
    near = Math.min(near, d);
    far = Math.max(far, d);
    if ((c.eye.x - c.at.x) * Math.sin(pose[F.yaw]) - (c.eye.z - c.at.z) * Math.cos(pose[F.yaw]) < 3) behind++;
    if (was) step = Math.max(step, Math.hypot(c.eye.x - was.x, c.eye.z - was.z));
    was = { x: c.eye.x, z: c.eye.z };
  }
  ok(!behind && near > 4 && far < 7, `facing you: always in front, ${near.toFixed(1)} to ${far.toFixed(1)} m away`);
  ok(step < 0.4, `and it moves smoothly, ${(step * 100).toFixed(0)} cm a frame at most`);
  p.rewind();
  p.look("trackside");
  let cuts = 0;
  let closest = 99;
  was = null;
  for (let i = 0; i < (m.to - m.from - 0.1) / dt; i++) {
    p.step(dt);
    const c = p.camera(dt);
    closest = Math.min(closest, Math.hypot(c.eye.x - c.at.x, c.eye.z - c.at.z));
    if (was && Math.hypot(c.eye.x - was.x, c.eye.z - was.z) > 0.01) cuts++;
    was = { x: c.eye.x, z: c.eye.z };
  }
  ok(cuts <= 3 && closest > 2, `trackside: stands still, ${cuts} cuts, never closer than ${closest.toFixed(1)} m`);
  /* Turned by hand: always the free view, always the bike in the middle, never under the ground. */
  p.turn(1.2, -9);
  p.zoom(0.01);
  const low = p.camera(dt);
  p.turn(-4, 9);
  p.zoom(99);
  const high = p.camera(dt);
  const gap = (c: typeof low) => Math.hypot(c.eye.x - c.at.x, c.eye.y - c.at.y, c.eye.z - c.at.z);
  ok(p.view === "free" && low.eye.y >= 0.4 && gap(low) > 2 && gap(high) < 13, `look around: ${gap(low).toFixed(1)} to ${gap(high).toFixed(1)} m away, never lower than ${low.eye.y.toFixed(1)} m`);
  ok(Math.abs(Math.hypot(...poseAt(m, 1.234).pose.slice(3, 7)) - 1) < 1e-9, "a pose between two notes is a clean one");
}
console.log(bad ? `\n${bad} FAILED` : "\nALL OK");
process.exit(bad ? 1 : 0);
