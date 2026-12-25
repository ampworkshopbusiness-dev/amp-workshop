import { itemValue } from "../../src/config/coins";
import { BADGES, MAX_LEVEL, badgeTier, expFor, expOf, extraRollChance, GEAR_BANDS, gearBand, playerLevel, racerPace } from "../../src/config/progress";
import { LOW_IS_BEST, NO_STATS, STAT_MAX, mergeStats, type RideStats } from "../../src/config/rating";
import { chassisList, chassisItem } from "../../src/data/chassis";
import { copy } from "../../src/data/copy";
import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import { gearScore } from "../../src/lib/gear";
import { withoutLight } from "../../src/lib/wallet";
import { madeUpRiders, PICS, picOk, THEMES } from "../../src/lib/riders";

/** Levels, badges, gear score and the made-up riders. Bundled with esbuild and run in Node. */
let bad = 0;
const ok = (pass: boolean, what: string) => {
  if (!pass) bad++;
  console.log(`${pass ? "ok  " : "FAIL"} ${what}`);
};

ok(playerLevel(expOf(NO_STATS, [])).level === 1, "a new rider starts at level 1");
ok(Array.from({ length: MAX_LEVEL - 1 }, (_, i) => expFor(i + 2) - expFor(i + 1)).every((n, i, all) => n > 0 && (!i || n >= all[i - 1])), "every level takes at least as much as the last");
ok(playerLevel(1e9).level === MAX_LEVEL && playerLevel(1e9).need === 0, "levels stop at the top");
for (const b of BADGES) {
  const low = LOW_IS_BEST.has(b.stat);
  const tiers = b.steps.map((v) => badgeTier(b, { ...NO_STATS, [b.stat]: v }));
  ok(tiers.join() === "1,2,3,4,5" && badgeTier(b, NO_STATS) === 0, `${b.id}: five tiers in order`);
  ok(low || b.steps[4] <= STAT_MAX[b.stat], `${b.id}: the last tier fits what is saved`);
  ok(!!copy.ranking.profile.badges[b.id], `${b.id}: has its words`);
}
/* Getting better at anything never takes EXP away. */
const some: RideStats = { ...NO_STATS, topMph: 40, lapS: 120, races: 3, gear: 500 };
ok((Object.keys(NO_STATS) as (keyof RideStats)[]).every((k) => {
  const better = LOW_IS_BEST.has(k) ? (some[k] || 200) * 0.6 : some[k] + STAT_MAX[k] * 0.5;
  return expOf(mergeStats(some, { [k]: better }), []) >= expOf(some, []);
}), "a better number never costs EXP");
ok(expOf(some, ["frame-heavy"]) - expOf(some, []) === itemValue("frame-heavy") / 2, "unlocking a frame gives EXP once");
ok(expOf(some, ["frame-heavy", "frame-heavy"]) === expOf(some, ["frame-heavy"]), "the same unlock twice counts once");
ok(mergeStats(some, { lapS: 90, circuitS: 80 }).lapS === 90 && mergeStats({ ...some, circuitS: 70 }, { circuitS: 80 }).circuitS === 70, "times keep the quicker one");
ok(chassisList.every((c) => c.id === "mid" || (itemValue(chassisItem(c.id)) > 0 && gearScore({ ...BUILD_DEFAULTS, chassisId: c.id }) > gearScore(BUILD_DEFAULTS))), "every frame that costs coins raises the gear score");
const swapped = [withoutLight({ earned: 10, skins: ["frame-light"] }), withoutLight({ earned: 10, skins: ["frame-short", "frame-light"] })];
ok(JSON.stringify(swapped) === '[{"earned":410,"skins":["frame-short"]},{"earned":2010,"skins":["frame-short"]}]', "a Light frame turns into Short, and nobody loses coins");
ok(extraRollChance(1) === 0 && extraRollChance(12) === 11 && extraRollChance(MAX_LEVEL) === 50, "one percent a level for a second roll, half at most");
ok(racerPace(gearScore(BUILD_DEFAULTS)) < 0.94 && racerPace(1300) > racerPace(700) && racerPace(9999) <= 1.06, "racers follow gear score: easy against a starter bike, and always beatable");
ok(PICS.every(picOk) && picOk("data:image/jpeg;base64,AAAA") && ![undefined, "https://example.com/a.jpg", "data:image/svg+xml,<svg/>", "x"].some(picOk), "only our pictures or a shrunk photo can be a profile picture");
ok(GEAR_BANDS.every((b, i) => gearBand(b.from) === i && (!i || gearBand(b.from - 1) === i - 1)), "gear score changes color right at each band");
const riders = madeUpRiders();
ok(riders.length >= 50 && new Set(riders.map((r) => r.name)).size === riders.length, `${riders.length} riders, all different`);
ok(riders.every((r) => Object.values(r.stats).every(Number.isFinite) && r.worn.length <= 3 && THEMES.find((t) => t.id === r.theme)!.member === r.member), "their cards are complete");
ok(riders.every((r) => (Object.keys(r.stats) as (keyof RideStats)[]).every((k) => r.stats[k] >= 0 && r.stats[k] <= STAT_MAX[k])), "their numbers are ones a real rider could have");
console.log(bad ? `PROGRESS CHECK: ${bad} failed` : "PROGRESS CHECK OK");
if (bad) process.exit(1);
