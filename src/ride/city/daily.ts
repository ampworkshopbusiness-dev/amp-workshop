import { LANDMARKS } from "./layout";
import { SCRAP, STOPS, type RiderFrame, type Spot } from "./missions";

/**
 * Three challenges a day, the same three for everyone, drawn from the date: one easy, one
 * medium, one hard. Finishing all three keeps a streak going and pays more each day.
 */
export type DailyKind =
  | "coinRush" | "deliver" | "scrap" | "camera" | "gold"
  | "misses" | "clean" | "deep" | "combo" | "hidden"
  | "wheelieFar" | "stoppie60" | "air" | "slide";
interface Row {
  kind: DailyKind;
  goal: number;
  reward: number;
}
const EASY: Row[] = [
  { kind: "coinRush", goal: 20, reward: 30 },
  { kind: "deliver", goal: 2, reward: 40 },
  { kind: "scrap", goal: 3, reward: 40 },
  { kind: "camera", goal: 25, reward: 30 },
  { kind: "gold", goal: 6, reward: 40 },
];
const MEDIUM: Row[] = [
  { kind: "misses", goal: 8, reward: 80 },
  { kind: "clean", goal: 3000, reward: 80 },
  { kind: "deep", goal: 60, reward: 70 },
  { kind: "combo", goal: 3, reward: 80 },
  { kind: "hidden", goal: 1, reward: 80 },
];
const HARD: Row[] = [
  { kind: "wheelieFar", goal: 800, reward: 150 },
  { kind: "stoppie60", goal: 60, reward: 150 },
  { kind: "air", goal: 1.5, reward: 150 },
  { kind: "slide", goal: 4, reward: 150 },
];
export const ALL_DONE = 100;
export const STREAK_STEP = 25;
export const STREAK_MAX = 7;
const RUSH_S = 60;
const COMBO_S = 20;
const MPH = 2.23694;

export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const dayNumber = (key: string) => Math.round(Date.parse(`${key}T00:00:00Z`) / 86_400_000);

export interface DailySave {
  day: string;
  done: DailyKind[];
  streak: number;
}
export interface DailyPlan {
  rows: Row[];
  camera: Spot;
  hidden: Spot;
  /** Landmark the hidden item is near. */
  near: string;
}
export function dailyPlan(day: string): DailyPlan {
  const n = dayNumber(day);
  const pick = <V>(list: V[], salt: number) => list[(((n * salt + (salt >> 2)) % list.length) + list.length) % list.length];
  const street = SCRAP.filter((s) => s.y > -1);
  const at = pick(street, 29);
  /* A step off the usual part spot, so the two never sit on top of each other. */
  const hidden = { x: at.x, y: at.y, z: at.z };
  const near = [...LANDMARKS].sort((a, b) => Math.hypot(a.x - at.x, a.z - at.z) - Math.hypot(b.x - at.x, b.z - at.z))[0].name;
  return { rows: [pick(EASY, 1), pick(MEDIUM, 3), pick(HARD, 1)], camera: pick(STOPS, 7), hidden, near };
}

export type DailyNote = "coin" | "delivered" | "scrap" | "miss" | "gold" | "crash";
export type DailyEvent = { kind: "done"; row: Row } | { kind: "all"; reward: number; streak: number };

export function createDaily(o: { day: string; save?: DailySave; topMph?: number }) {
  const plan = dailyPlan(o.day);
  /* 60 mph for a bike that can do it; a slower build gets four fifths of its own top speed. */
  const fair = Math.min(60, Math.max(15, Math.floor(((o.topMph ?? 75) * 0.8) / 5) * 5));
  plan.rows = plan.rows.map((r) => (r.kind === "stoppie60" ? { ...r, goal: fair } : r));
  const gap = o.save ? dayNumber(o.day) - dayNumber(o.save.day) : Infinity;
  const done = new Set<DailyKind>(gap === 0 ? o.save!.done : []);
  /* The streak survives until a whole day goes by without a clean sweep. */
  let streak = gap === 0 ? o.save!.streak : gap === 1 && o.save!.done.length >= 3 ? o.save!.streak : 0;
  const value = Object.fromEntries(plan.rows.map((r) => [r.kind, done.has(r.kind) ? r.goal : 0])) as Partial<Record<DailyKind, number>>;
  const best = (k: DailyKind, v: number) => {
    if (k in value) value[k] = Math.max(value[k]!, v);
  };
  const add = (k: DailyKind, v: number) => {
    if (k in value) value[k] = value[k]! + v;
  };
  let clock = 0;
  let coinTimes: number[] = [];
  let misses = 0;
  let clean = 0;
  let under = 0;
  let wheelie = 0;
  let air = 0;
  let slide = 0;
  let stoppieWas = false;
  const trick = { wheelie: -99, stoppie: -99, slide: -99 };
  return {
    plan,
    streak: () => streak,
    rows: () => plan.rows.map((r) => ({ ...r, value: Math.min(r.goal, value[r.kind] ?? 0), done: done.has(r.kind) })),
    needs: (k: DailyKind) => k in value && !done.has(k),
    save: (): DailySave => ({ day: o.day, done: [...done], streak }),
    note(n: DailyNote, count = 1) {
      if (n === "coin") coinTimes.push(clock);
      else if (n === "delivered") add("deliver", 1);
      else if (n === "scrap") add("scrap", count);
      else if (n === "gold") add("gold", 1);
      else if (n === "miss") {
        misses++;
        best("misses", misses);
      } else {
        misses = clean = 0;
      }
    },
    step(f: RiderFrame): DailyEvent[] {
      clock += f.dt;
      const mph = f.speed * MPH;
      coinTimes = coinTimes.filter((t) => clock - t < RUSH_S);
      best("coinRush", coinTimes.length);
      clean += f.speed * f.dt;
      best("clean", clean);
      under = f.y < -2 ? under + f.dt : 0;
      best("deep", under);
      wheelie = f.wheelie ? wheelie + f.speed * f.dt * 3.28084 : 0;
      best("wheelieFar", wheelie);
      air = f.air ? air + f.dt : 0;
      best("air", air);
      slide = f.slide ? slide + f.dt : 0;
      best("slide", slide);
      if (f.stoppie && !stoppieWas) best("stoppie60", mph);
      stoppieWas = f.stoppie;
      for (const k of ["wheelie", "stoppie", "slide"] as const) if (f[k]) trick[k] = clock;
      best("combo", Object.values(trick).filter((t) => clock - t < COMBO_S).length);
      const here = (s: Spot, r: number) => Math.hypot(s.x - f.x, s.z - f.z) < r && Math.abs(s.y - f.y) < 3;
      if (here(plan.camera, 9)) best("camera", mph);
      if (here(plan.hidden, 3)) best("hidden", 1);

      const out: DailyEvent[] = [];
      for (const r of plan.rows) {
        if (done.has(r.kind) || (value[r.kind] ?? 0) < r.goal) continue;
        done.add(r.kind);
        out.push({ kind: "done", row: r });
        if (done.size === plan.rows.length) {
          streak++;
          out.push({ kind: "all", reward: ALL_DONE + STREAK_STEP * (Math.min(streak, STREAK_MAX) - 1), streak });
        }
      }
      return out;
    },
  };
}
export type Daily = ReturnType<typeof createDaily>;
