/* Boosts, dailies, style pot, slipstream-free rating: run with esbuild + node like check_missions. */
import { MAX_LEVEL, MEMBER_BUFF, POWERS, POWER_SPOTS, createPowerups } from "../../src/ride/city/powerups";
import { createDaily, dailyPlan, type DailyKind } from "../../src/ride/city/daily";
import { FLOW_LINGER_S, FLOW_MAX, createFlow } from "../../src/ride/flow";
import { NO_STATS, mergeStats, levelOf, worthOf } from "../../src/config/rating";
import { FRAME_SCALE, TAIL_REACH, TAIL_ROOT, TAIL_TIP, UB_REAR_X, UB_WHEEL_Y, tailBend, wheelieLook } from "../../src/components/labs/ultraBee";

import { easeSteer } from "../../src/ride/rideModel";
import { PEG_DOWN, drawnLean, newPeg, pegAngle, pegGap, pegSteer, stepPeg } from "../../src/ride/pegDrag";

let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};
/* Boosts. */
ok(POWERS.every((_, k) => POWER_SPOTS.filter((s) => s.kind === k).length > 10), `${POWER_SPOTS.length} boosts on the map, every kind more than ten times`);
{
  const p = createPowerups();
  const speeds = POWER_SPOTS.filter((s) => s.kind === 1);
  const seen: number[] = [];
  for (const s of speeds.slice(0, 5)) {
    p.step({ ...s, dt: 0.1, speed: 10 });
    seen.push(p.times("speed", false));
  }
  ok(seen.join() === `2,3,4,4,4` && MAX_LEVEL === 3, `the same boost stacks ${seen.join("x, ")}x`);
  ok(p.times("speed", true) === 4 * MEMBER_BUFF, `a member gets ${p.times("speed", true)}x instead`);
  p.step({ x: 1e5, y: 0, z: 1e5, dt: 13, speed: 0 });
  ok(p.times("speed", true) === 1, "and it runs out");
}
/* Dailies. */
{
  const seen = new Set<DailyKind>();
  for (let d = 1; d <= 60; d++) {
    const day = new Date(Date.UTC(2026, 11, d)).toISOString().slice(0, 10);
    const plan = dailyPlan(day);
    plan.rows.forEach((r) => seen.add(r.kind));
    if (new Set(plan.rows.map((r) => r.kind)).size !== 3 || !plan.near || !plan.camera || !plan.hidden) ok(false, `${day} has a broken plan`);
  }
  ok(seen.size === 14, `${seen.size} of 14 challenges turn up within 60 days`);
  const still = { x: 1e5, y: 0, z: 1e5, dt: 0.1, speed: 0, wheelie: false, stoppie: false, slide: false, air: false };
  const finish = (day: string, save?: ReturnType<ReturnType<typeof createDaily>["save"]>) => {
    const d = createDaily({ day, save });
    let all = 0;
    const run = (f: Partial<typeof still>, secs: number) => {
      for (let t = 0; t < secs; t += 0.1) for (const e of d.step({ ...still, ...f })) if (e.kind === "all") all = e.reward;
    };
    for (let i = 0; i < 25; i++) d.note("coin");
    for (let i = 0; i < 9; i++) d.note("miss"), d.note("gold"), d.note("delivered"), d.note("scrap");
    run({ wheelie: true, speed: 12 }, 21);
    run({ stoppie: true, speed: 27 }, 1);
    run({ slide: true }, 5);
    run({ stoppie: true, speed: 27, wheelie: true, slide: true }, 1);
    run({ air: true }, 2);
    run({ y: -6 }, 61);
    run({ ...d.plan.camera, speed: 12 }, 0.3);
    run({ ...d.plan.hidden }, 0.3);
    run({ speed: 30 }, 110);
    return { d, all };
  };
  const one = finish("2026-12-01");
  const two = finish("2026-12-02", one.d.save());
  const late = createDaily({ day: "2026-12-05", save: two.d.save() });
  ok(one.all === 100 && two.all === 125, `finishing all three pays ${one.all}, then ${two.all} the next day`);
  ok(two.d.streak() === 2 && late.streak() === 0, "the streak counts up, and a missed day resets it");
  ok(finish("2026-12-02", two.d.save()).all === 0, "a finished day can't be paid twice");
}
/* Style pot. */
{
  const f = createFlow();
  let ride = 0;
  for (let t = 0; t < 60; t += 0.05) ride += f.step({ dt: 0.05, speed: 13.4, held: [] }).ride;
  ok(ride === 5, `a minute at 30 mph pays ${ride} coins`);
  let bank = 0;
  for (let t = 0; t < 10; t += 0.05) f.step({ dt: 0.05, speed: 10, held: ["wheelie"] });
  f.hit("pass");
  const due = f.state();
  for (let t = 0; t < FLOW_LINGER_S + 0.2; t += 0.05) bank += f.step({ dt: 0.05, speed: 10, held: [] }).bank;
  ok(bank === due.pot && due.mult <= FLOW_MAX && bank > 0, `10 s of wheelie and a close pass banks ${bank} at ${due.mult.toFixed(1)}x`);
  f.hit("landing");
  ok(f.crash() > 0 && f.cashOut() === 0, "a crash takes the pot");
}
/* Rating. */
ok(worthOf(0, []) === 0 && worthOf(120, ["m-5000", "nope"]) === 820, "net worth is earned coins plus the price of what is unlocked");
ok(levelOf(0) === 0 && levelOf(99) === 0 && levelOf(100) === 1 && levelOf(1e6) === 5, "one net worth level per digit");
ok(mergeStats({ lapS: 120, topMph: 30 }, { lapS: 100, topMph: 20 }).lapS === 100 && mergeStats({ topMph: "x", airS: -4, jobs: 1e9 }, null).jobs === 9999, "the better number wins and nonsense is dropped");
/* The fender tip lands on the road all through the red zone. */
{
  const worst = Math.max(
    ...[1.05, 1.1, 1.15, 1.22].map((angle) => {
      const p = wheelieLook(angle);
      const a = p + tailBend(p, 0);
      const root = UB_WHEEL_Y + FRAME_SCALE * ((TAIL_ROOT[0] - UB_REAR_X) * Math.sin(p) + (TAIL_ROOT[1] - UB_WHEEL_Y) * Math.cos(p));
      return Math.abs(root + FRAME_SCALE * (TAIL_TIP[0] * TAIL_REACH * Math.sin(a) + TAIL_TIP[1] * Math.cos(a)));
    }),
  );
  ok(worst < 0.04, `fender tip stays within ${(worst * 100).toFixed(1)} cm of the road while it scrapes`);
}
/* Dragging a peg. */
{
  const on = { ask: 0, steer: 1, speed: 15, able: true, lean: 50 };
  let p = newPeg();
  for (let i = 0; i < 1200; i++) p = stepPeg(p, on, 1 / 60);
  ok(p.dig === 0, "holding a normal turn for 20 seconds never drags a peg or falls");
  const run = (lean: number) => {
    let q = stepPeg(newPeg(), { ...on, ask: 1, lean }, 1 / 60);
    let [t, down] = [0, 0];
    while (q.dig < 1 && t < 9) {
      q = stepPeg(q, { ...on, lean }, 1 / 60);
      t += 1 / 60;
      if (!down && q.dig >= PEG_DOWN) down = t;
    }
    return [down, t];
  };
  const [slick, knobby] = [run(50), run(28)];
  ok(slick[1] > knobby[1] && knobby[1] > 1.2, `held on, it falls after ${slick[1].toFixed(1)} s on dry slicks and ${knobby[1].toFixed(1)} s on wet knobbies`);
  let q = stepPeg(newPeg(), { ...on, ask: 1 }, 1 / 60);
  let steer = 1;
  let held = 0;
  let most = 0;
  for (let i = 0; i < 1200; i++) {
    if (q.dig > 0.7) steer = 0;
    if (q.dig < 0.55) steer = 1;
    q = stepPeg(q, { ...on, steer }, 1 / 60);
    if (q.dig >= PEG_DOWN) held += 1 / 60;
    most = Math.max(most, q.dig);
  }
  ok(held > 17 && most < 0.8, `tapping keeps the peg down ${held.toFixed(0)} of 20 seconds without a fall`);
  ok(pegSteer(q, 0) === 1, "and the bike keeps turning between taps");
  for (let i = 0; i < 120; i++) q = stepPeg(q, { ...on, steer: 0 }, 1 / 60);
  ok(q.dir === 0, "letting go stands the bike back up");
  /* Less grip, more squirm: the meter swings, and can still be ridden. */
  const wobble = (grip: number) => {
    let r = stepPeg(newPeg(), { ...on, ask: 1, grip }, 1 / 60);
    let [k, back, held] = [1, 0, 0];
    for (let i = 0; i < 1200; i++) {
      if (r.dig > 0.66) k = 0;
      if (r.dig < 0.55) k = 1;
      const was = r.dig;
      r = stepPeg(r, { ...on, steer: k, grip }, 1 / 60);
      back = Math.max(back, Math.abs(r.dig - was) * 60);
      if (r.dig >= PEG_DOWN) held++;
      if (r.dig >= 1) return { back, fell: true, held };
    }
    return { back, fell: false, held };
  };
  const [dry, wet] = [wobble(1.2), wobble(0.74)];
  ok(wet.back > dry.back * 1.4 && !wet.fell && wet.held > 700, `the lean meter moves up to ${(wet.back / dry.back).toFixed(1)} times as fast on wet slicks, and can still be held`);
  const touch = pegAngle(0.22, 0.33);
  ok(Math.abs(pegGap(touch, 0.22, 0.33)) < 0.002, `the peg meets the road at ${((touch * 180) / Math.PI).toFixed(0)} degrees`);
  /* Quick taps to one side, and from one side to the other: the bike never snaps over. */
  let worst = 0;
  for (const keys of [(t: number) => (t % 0.18 < 0.09 ? 1 : 0), (t: number) => (t % 0.18 < 0.09 ? (t % 0.36 < 0.18 ? 1 : -1) : 0), (t: number) => (t < 0.1 ? 1 : t < 0.18 ? 0 : t < 1.2 ? 1 : -1)]) {
    let [steer, lean, last, p] = [0, 0, 0, newPeg()];
    for (let i = 0, before = 0; i < 180; i++) {
      const k = keys(i / 60);
      steer = easeSteer(steer, p.dir ? pegSteer(p, k) : k, 13, 1 / 60);
      p = stepPeg(p, { ask: k && !before ? k : 0, steer: k, speed: 13, able: true, lean: 44 }, 1 / 60);
      before = k;
      lean += (-steer * 0.75 - lean) * (8 / 60);
      const now = drawnLean(lean, p, touch);
      worst = Math.max(worst, Math.abs(now - last) * 57.3);
      last = now;
    }
  }
  ok(worst < 5, `double taps move the bike ${worst.toFixed(1)} degrees a frame at most`);
  ok(drawnLean(-0.87, newPeg(), touch) > -touch && drawnLean(-0.87, { dir: 1, dig: PEG_DOWN }, touch) <= -touch + 1e-6, "a plain full lean stays just clear of it");
}
console.log(bad ? `\n${bad} FAILED` : "\nALL OK");
process.exit(bad ? 1 : 0);
