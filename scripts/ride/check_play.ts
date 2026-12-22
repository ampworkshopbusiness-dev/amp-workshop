/* Boosts, dailies, style pot, slipstream-free rating: run with esbuild + node like check_missions. */
import { MAX_LEVEL, MEMBER_BUFF, POWERS, POWER_SPOTS, createPowerups } from "../../src/ride/city/powerups";
import { createDaily, dailyPlan, type DailyKind } from "../../src/ride/city/daily";
import { FLOW_LINGER_S, FLOW_MAX, createFlow } from "../../src/ride/flow";
import { NO_STATS, mergeStats, levelOf, worthOf } from "../../src/config/rating";
import { FRAME_SCALE, TAIL_REACH, TAIL_ROOT, TAIL_TIP, UB_REAR_X, UB_WHEEL_Y, tailBend, wheelieLook } from "../../src/components/labs/ultraBee";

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
    run({ wheelie: true }, 31);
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
console.log(bad ? `\n${bad} FAILED` : "\nALL OK");
process.exit(bad ? 1 : 0);
