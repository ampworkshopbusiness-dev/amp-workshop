import { BUILD_DEFAULTS } from "../../src/lib/buildModel";
import { MOD_LIST } from "../../src/data/mods";
import { buildScore } from "../../src/lib/buildScore";
import { COIN_SKINS, itemValue } from "../../src/config/coins";
import { DEEDS, deedExp } from "../../src/config/deeds";
import { BADGES, BADGE_TIERS, BAND_COLORS, LEVEL_BANDS, MAX_LEVEL, badgeSteps, badgeTier, placeBand, topShare, expFor, expOf, extraRollChance, GEAR_BANDS, gearBand, playerLevel } from "../../src/config/progress";
import { LOW_IS_BEST, NO_STATS, STAT_MAX, mergeStats, type RideStats } from "../../src/config/rating";
import { chassisList, chassisItem } from "../../src/data/chassis";
import { copy } from "../../src/data/copy";
import { DEED_GLYPH } from "../../src/components/ui/DeedWall";
import { TWO_KINDS, holds, isMythic, motorPart, partPrice } from "../../src/config/parts";
import { allMotors } from "../../src/lib/buildModel";
import { PRIZES } from "../../src/lib/junk";
import { COSMETIC_KEYS, COSMETIC_LISTS, resolveCosmetics } from "../../src/data/cosmetics";
import { motorName } from "../../src/lib/partLabels";
import { gearScore, gearScoreOf } from "../../src/lib/gear";
import { withoutLight, type Wallet } from "../../src/lib/wallet";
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
  /* Reached one after the other, the way a rider would. */
  let have: RideStats = NO_STATS;
  const steps = badgeSteps(b);
  const tiers = steps.map(({ stat, v }) => badgeTier(b, (have = { ...have, [stat]: v })));
  ok(tiers.join() === "1,2,3,4,5,6,7" && steps.length === BADGE_TIERS && badgeTier(b, NO_STATS) === 0, `${b.id}: seven tiers in order`);
  ok(steps.every(({ stat, v }) => LOW_IS_BEST.has(stat) || v <= STAT_MAX[stat]), `${b.id}: every tier fits what is saved`);
  ok(!!copy.ranking.profile.badges[b.id], `${b.id}: has its words`);
}
ok(copy.ranking.profile.tiers.length === BADGE_TIERS && BAND_COLORS.length === BADGE_TIERS, "seven names for seven colors");
ok([GEAR_BANDS, LEVEL_BANDS].every((l) => l.length === BADGE_TIERS && l.every((v, i) => !i || v > l[i - 1])) && LEVEL_BANDS[6] <= MAX_LEVEL, "gear score and level climb through all seven");
ok(placeBand(1, 153) === "gold" && placeBand(2, 153) === "silver" && placeBand(3, 153) === "bronze" && placeBand(7, 153) === 5 && placeBand(15, 153) === 4 && placeBand(153, 153) === 0, "gold, silver, bronze, then red for the top 5% and gold-yellow for the top 10%");
ok(topShare(1, 153) === 1 && topShare(153, 153) === 100, "top 1% to top 100%");
ok(DEEDS.every((d) => copy.ranking.deeds.list[d.id] && DEED_GLYPH[d.id] && d.tier >= 1 && d.tier <= BADGE_TIERS && d.goal > 0) && new Set(DEEDS.map((d) => d.id)).size === DEEDS.length, `${DEEDS.length} site achievements, each with words and a medal`);
ok(deedExp(DEEDS.find((d) => d.on === "member")!) === 0, "membership gives no EXP");
/* Hardware points are what was collected, and can only go up. */
const all = gearScoreOf(() => true);
const free = gearScoreOf((id) => !isMythic(id));
const walletOf = (skins: string[]): Wallet => ({ coins: 0, earned: 0, unlimited: false, skins, account: null });
console.log(`     hardware points: ${gearScore(walletOf([]))} to start, ${free} with everything but mythic parts, ${all} with it all`);
const pile = BADGES.find((b) => b.id === "gear")!.steps;
ok(all >= pile[6] && all < pile[6] * 1.12, "all hardware points fill the Full build badge");
ok(free >= pile[3] && free < pile[5], "red hardware points take mythic parts");
ok(gearScore(walletOf(Object.keys(COIN_SKINS))) === gearScore(walletOf([])), "skins never change hardware points");
ok(gearScore(walletOf(["m-5000", "frame-long"])) > gearScore(walletOf(["m-5000"])) && gearScore(walletOf(["m-5000", "m-3000"])) > gearScore(walletOf(["m-5000"])), "every part collected raises it, a smaller one too");
/* Gear score is the bike as it stands. */
{
  const plain = { ...BUILD_DEFAULTS, batteryId: null };
  const mods = Object.fromEntries(MOD_LIST.map((m) => [m.id, m.levels.length - 1]));
  const top = { ...plain, motorId: "mythic-m80", controllerId: "mythic-c3000", series: 66, ampHours: 60, treadId: "slick" };
  /* One thing short of the best is still black. A few mythic parts on a plain bike are red. */
  for (const [what, b] of [["the second motor", { ...top, chassisId: "short", mods: { ...mods, second: 0 } }], ["the best frame", { ...top, chassisId: "heavy", mods }], ["the best controller", { ...top, chassisId: "short", controllerId: "mythic-c1000", mods }]] as const)
    ok(gearBand(buildScore(b as never)) === 6, `everything but ${what} is still black, ${buildScore(b as never)}`);
  ok(gearBand(buildScore(top)) === 5, `mythic parts with no mods are red, ${buildScore(top)}`);
  const [start, fast, best] = [
    buildScore({ ...plain, motorId: "qiwang-1000", controllerId: "votol-em100", series: 13, ampHours: 20 }),
    buildScore({ ...plain, motorId: "fardriver-10kw", controllerId: "komoto-rush", series: 28, ampHours: 40 }),
    buildScore({ ...plain, motorId: "mythic-m80", controllerId: "mythic-c3000", series: 66, ampHours: 60, mods: Object.fromEntries(MOD_LIST.map((m) => [m.id, m.levels.length - 1])) as never, treadId: "slick", chassisId: "short" }),
  ];
  console.log(`     gear score: ${start} to start, ${fast} at the top without mythic parts, ${best} with everything`);
  ok(gearBand(start) === 0 && gearBand(fast) < 5 && gearBand(best) === 6, "only a mythic build reaches red or black");
  ok(buildScore({ ...plain, colorId: "racing", rimColorId: "gold" }) === buildScore(plain), "colors never change gear score");
  ok(buildScore({ ...plain, treadId: "slick" }) > buildScore(plain) && buildScore({ ...plain, chassisId: "heavy" }) !== buildScore(plain), "tires and frame do");
}
/* A motor drop is a hub motor or a mid drive, never a guess, and the ones won before the split still cover both. */
const both = [...new Set(allMotors.map((m) => m.watts))].filter((w) => new Set(allMotors.filter((m) => m.watts === w).map((m) => m.kind === "mid")).size === 2);
ok(both.sort((x, y) => x - y).join() === TWO_KINDS.join(), "the sizes that come both ways are the ones that are split");
const best = Object.fromEntries(COSMETIC_KEYS.map((k) => [k, COSMETIC_LISTS[k].at(-1)!.id]));
const shut = resolveCosmetics(best, false);
const open = COSMETIC_KEYS.filter((k) => COSMETIC_LISTS[k].length > 1 && shut[k] !== COSMETIC_LISTS[k][0].id);
ok(open.join() === "brakeId,valvingId,rearShockId", "without a code every look is the stock one, and brakes and shocks stay free");
ok(Object.keys(COIN_SKINS).every((id) => PRIZES.some((p) => p.id === id)), "every skin can still be won in a spin");
const drops = PRIZES.filter((p) => p.kind === "motor");
ok(drops.every((p) => / W (hub motor|mid drive)$/.test(p.name) && allMotors.filter((m) => motorPart(m) === p.id).every((m) => motorName(m) === p.name)), `${drops.length} motor drops, each named by its kind`);
ok(Math.abs(PRIZES.reduce((n, p) => n + p.chance, 0) - 100) < 1e-6, "the chances still add up to 100%");
ok(holds(["m-5000"], "m-5000-hub") && holds(["m-5000"], "m-5000-mid") && !holds(["m-5000-hub"], "m-5000-mid") && partPrice("m-5000-hub") === partPrice("m-5000") && partPrice("m-1200-mid") === undefined, "an old 5,000 W unlock keeps both kinds, a new one is one kind");
/* Getting better at anything never takes EXP away. */
const some: RideStats = { ...NO_STATS, topMph: 40, lapS: 120, races: 3, gear: 500 };
ok((Object.keys(NO_STATS) as (keyof RideStats)[]).every((k) => {
  const better = LOW_IS_BEST.has(k) ? (some[k] || 200) * 0.6 : some[k] + STAT_MAX[k] * 0.5;
  return expOf(mergeStats(some, { [k]: better }), []) >= expOf(some, []);
}), "a better number never costs EXP");
ok(expOf(some, ["frame-heavy"]) - expOf(some, []) === itemValue("frame-heavy") / 2, "unlocking a frame gives EXP once");
ok(expOf(some, ["frame-heavy", "frame-heavy"]) === expOf(some, ["frame-heavy"]), "the same unlock twice counts once");
ok(mergeStats(some, { lapS: 90, circuitS: 80 }).lapS === 90 && mergeStats({ ...some, circuitS: 70 }, { circuitS: 80 }).circuitS === 70, "times keep the quicker one");
ok(chassisList.every((c) => c.id === "mid" || (itemValue(chassisItem(c.id)) > 0 && gearScore(walletOf([chassisItem(c.id)])) > gearScore(walletOf([])))), "every frame that costs coins raises hardware points");
const swapped = [withoutLight({ earned: 10, skins: ["frame-light"] }), withoutLight({ earned: 10, skins: ["frame-short", "frame-light"] })];
ok(JSON.stringify(swapped) === '[{"earned":410,"skins":["frame-short"]},{"earned":2010,"skins":["frame-short"]}]', "a Light frame turns into Short, and nobody loses coins");
ok(extraRollChance(1) === 0 && extraRollChance(12) === 11 && extraRollChance(MAX_LEVEL) === 50, "one percent a level for a second roll, half at most");
ok(PICS.every(picOk) && picOk("data:image/jpeg;base64,AAAA") && ![undefined, "https://example.com/a.jpg", "data:image/svg+xml,<svg/>", "x"].some(picOk), "only our pictures or a shrunk photo can be a profile picture");
ok(GEAR_BANDS.every((b, i) => gearBand(b) === i && (!i || gearBand(b - 1) === i - 1)), "gear score changes color right at each band");
const riders = madeUpRiders();
ok(riders.length >= 210 && new Set(riders.map((r) => r.name)).size === riders.length, `${riders.length} riders, all different`);
ok(riders.every((r) => Object.values(r.stats).every(Number.isFinite) && r.worn.length <= 3 && THEMES.find((t) => t.id === r.theme)!.member === r.member), "their cards are complete");
ok(riders.every((r) => (Object.keys(r.stats) as (keyof RideStats)[]).every((k) => r.stats[k] >= 0 && r.stats[k] <= STAT_MAX[k])), "their numbers are ones a real rider could have");
const maxed = riders.map((r) => BADGES.filter((b) => badgeTier(b, r.stats) === BADGE_TIERS).length);
ok(maxed.slice(0, 5).every((k) => k >= 5) && maxed.slice(5, 40).filter((k) => k > 0).length >= 20 && maxed.slice(40).every((k) => k === 0), `maxed badges by place: ${maxed.slice(0, 40).join(" ")}`);
/* The boards move with the date, and nobody ever goes backwards. */
{
  const by = (t: number) => new Map(madeUpRiders(t).map((r, i) => [r.name, { r, i }]));
  const days = [0, 28, 120, 720, 1460, 14600].map(by);
  const back = days.slice(1).flatMap((now, d) => [...now.values()].filter(({ r }) => {
    const was = days[d].get(r.name)!.r;
    return r.worth < was.worth || r.level < was.level || (Object.keys(r.stats) as (keyof RideStats)[]).some((k) => (was.stats[k] ? (LOW_IS_BEST.has(k) ? r.stats[k] > was.stats[k] : r.stats[k] < was.stats[k]) : false) || r.stats[k] > STAT_MAX[k]);
  }));
  ok(!back.length, `riders only ever improve ${back.slice(0, 3).map(({ r }) => r.name).join(" ")}`);
  const moved = days.map((d) => [...d].filter(([name, { i }]) => days[0].get(name)!.i !== i).length);
  ok(moved[1] > 5 && moved[2] > moved[1], `riders in a new place after a week, a month, 6 months, a year and 10 years: ${moved.slice(1).join(" ")}`);
  madeUpRiders(0);
}
const rung = (from: number) => riders.filter((r) => r.worth >= from).length;
ok(rung(1e7) >= 5 && rung(1e6) >= 25 && rung(1e5) >= 55, `upper ranks are busy: ${rung(1e7)} Icons, ${rung(1e6) - rung(1e7)} Legends, ${rung(1e5) - rung(1e6)} Pros`);
console.log(`     levels ${[90, 70, 50, 35, 20, 10, 1].map((l, i, a) => riders.filter((r) => r.level >= l && (!i || r.level < a[i - 1])).length).join(" ")} (black to gray), best laps ${riders.map((r) => r.stats.lapS).sort((x, y) => x - y).slice(0, 6).join(" ")}, circuit ${riders.map((r) => r.stats.circuitS).sort((x, y) => x - y).slice(0, 6).join(" ")}`);
console.log(bad ? `PROGRESS CHECK: ${bad} failed` : "PROGRESS CHECK OK");
if (bad) process.exit(1);
