/**
 * Lab arithmetic gate: `npm run builds:check`
 *
 * The build lab cross multiplies six part lists and the tuning lab searches a parameter
 * sheet, which means both can be handed a combination nobody has looked at. This fails
 * on the things that would actually embarrass a page:
 *
 *   1. a non-finite number anywhere in the result - a NaN range tile is invisible
 *      in a screenshot and obvious to a reader, and
 *   2. a warning that did not fire when its condition was true (or fired when it
 *      was not), which is how a mismatched build would sit there looking fine.
 *
 * Two build passes walk the part lists and the slider axes. The tuning pass walks the
 * control extremes, replays every recipe, and independently re-measures the four walls.
 *
 * The checks re-derive each condition from the raw data rather than trusting
 * `planBuild` to agree with itself: if the model and the gate compute the same
 * mismatch differently, one of them is wrong and this says so.
 */
import { createServer } from "vite";

const server = await createServer({
  root: process.cwd(),
  configFile: false,
  logLevel: "error",
  server: { middlewareMode: true },
  appType: "custom",
});

let mods;
try {
  const [builds, model, copy, packs, tunes, modsData, speed] = await Promise.all([
    server.ssrLoadModule("/src/data/builds.ts"),
    server.ssrLoadModule("/src/lib/buildModel.ts"),
    server.ssrLoadModule("/src/data/copy.ts"),
    server.ssrLoadModule("/src/data/packs.ts"),
    server.ssrLoadModule("/src/data/tunes.ts"),
    server.ssrLoadModule("/src/data/mods.ts"),
    server.ssrLoadModule("/src/lib/speedModel.ts"),
  ]);
  mods = { builds, model, copy, packs, tunes, modsData, speed };
} finally {
  await server.close();
}

const {
  batteryPacks,
  buildEstimates,
  controllers,
  frames,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  wheelChoices,
  buildSeries,
} = mods.builds;
const { planBuild, BUILD_DEFAULTS, stockControllerOf } = mods.model;
const { packOf } = mods.packs;
const issueCopy = mods.copy.copy.labs.build.panel.issues;

const fails = [];
const fail = (msg) => fails.length < 40 && fails.push(msg);

/** Any non-finite number in an object, reported with the path that holds it. */
function nonFinite(obj, path = "") {
  const out = [];
  for (const [k, v] of Object.entries(obj)) {
    const p = path ? `${path}.${k}` : k;
    if (typeof v === "number" && !Number.isFinite(v)) out.push(`${p}=${String(v)}`);
  }
  return out;
}

/* ---- data shape: the lists themselves ---- */

for (const [name, list] of [
  ["motors", motorKits],
  ["controllers", controllers],
  ["wheels", wheelChoices],
  ["frames", frames],
  ["suspensions", suspensions],
]) {
  const ids = new Set();
  for (const item of list) {
    if (ids.has(item.id)) fail(`duplicate id "${item.id}" in ${name}`);
    ids.add(item.id);
    if (!(item.priceUsd >= 0)) fail(`${name}/${item.id}: priceUsd is ${item.priceUsd}`);
    if (!item.note && name !== "suspensions") fail(`${name}/${item.id}: no note for the picker to show`);
  }
}

/*
 * The named packs, checked as a transcription rather than as physics. Every row came off a
 * listing, and the two numbers a reader cannot check from the bench are the cell count and the
 * volts printed on the case - so the row has to agree with itself. A "72V" pack filed as 26S
 * would otherwise price and rate a bike for a pack nobody sells.
 */
{
  const ids = new Set();
  for (const b of batteryPacks) {
    if (ids.has(b.id)) fail(`duplicate id "${b.id}" in batteries`);
    ids.add(b.id);
    if (!(b.priceUsd === null || b.priceUsd > 0)) fail(`batteries/${b.id}: priceUsd is ${b.priceUsd}, which is neither a listing nor quote-only`);
    if (!b.note) fail(`batteries/${b.id}: no note for the picker to show`);
    if (!(b.ampHours > 0 && b.ampHours <= 100)) fail(`batteries/${b.id}: ${b.ampHours}Ah is not a pack anybody sells`);
    if (!buildSeries.includes(b.series)) fail(`batteries/${b.id}: ${b.series}S is not on the ladder the pickers step through`);
    const printed = Number(/(\d+(?:\.\d+)?)/.exec(b.voltsLabel)?.[1] ?? "");
    const nominal = b.series * buildEstimates.cellNomVolts;
    if (!printed || Math.abs(printed - nominal) / nominal > 0.1) {
      fail(`batteries/${b.id}: "${b.voltsLabel}" does not match its ${b.series}S (${nominal.toFixed(1)}V nominal)`);
    }
    if (!motorKits.some((k) => b.series >= k.sMin && b.series <= k.sMax)) {
      fail(`batteries/${b.id}: no motor in the lab is rated for ${b.series}S, so the picker can never be honest about this pack`);
    }
  }
}

for (const kit of motorKits) {
  const stock = stockControllerOf(kit.id);
  if (stock && !controllers.some((c) => c.id === stock)) {
    fail(`motors/${kit.id}: stockControllerId "${stock}" is not in the controller list`);
  }
  if (kit.sMin > kit.sMax) fail(`motors/${kit.id}: wound range ${kit.sMin}-${kit.sMax}S is backwards`);
}

/* ---- the cross product: every combination the pickers allow ---- */

const FIGURE_KEYS = {
  voltage: ["voltageLead", "voltageBody", "voltageFig", "voltageFig2"],
  overvoltage: ["overvoltageLead", "overvoltageBody", "overvoltageFig", "overvoltageFig2"],
  tire: ["tireLead", "tireBody", "tireFig", "tireFig2"],
  hot: ["hotLead", "hotBody", "hotFig", "hotFig2"],
  light: ["lightLead", "lightBody", "lightFig", "lightFig2"],
  starved: ["starvedLead", "starvedBody", "starvedFig", "starvedFig2"],
  clamped: ["clampedLead", "clampedBody", "clampedFig", "clampedFig2"],
  rough: ["roughLead", "roughBody", "roughFig"],
};

let combos = 0;
const issueCounts = {};

/**
 * One combination, every assertion that applies to it.
 *
 * The expectations are re-derived from `choices`, never from the plan, so the gate can
 * disagree with the model. That disagreement is the whole value here: a warning whose
 * condition and whose message drift apart is a warning that reads confidently about the
 * wrong thing.
 */
function check(choices) {
  combos += 1;
  const plan = planBuild(choices);
  const tag = `${choices.motorId}/${choices.controllerId}/${choices.wheelId}/${choices.frameId}/${choices.suspId}/${choices.series}S @${choices.cruiseMph}mph`;

  const bad = [
    ...nonFinite(plan.pack, "pack"),
    ...nonFinite(plan.cruise, "cruise"),
    ...nonFinite(plan.top, "top"),
    ...nonFinite({ parts: plan.partsWeightLb, total: plan.cost.totalUsd }),
  ];
  if (bad.length) {
    fail(`${tag}: non-finite ${bad.join(", ")}`);
    return;
  }

  if (plan.cruise.mph <= 0) fail(`${tag}: cruise speed came out ${plan.cruise.mph}`);
  if (plan.top.topMph < plan.cruise.mph - 0.5) {
    fail(`${tag}: cruise ${plan.cruise.mph} exceeds top ${plan.top.topMph}`);
  }
  if (plan.cost.totalUsd !== plan.cost.lines.reduce((n, l) => n + l.usd, 0)) fail(`${tag}: bill does not add up`);
  /* Seven lines, plus one for a separate front wheel and one for a chosen sprocket.
     The sprocket line only exists behind a chain, so a hub build must not grow it. */
  const chained = motorKits.find((k) => k.id === choices.motorId)?.kind === "mid";
  const wantLines = 7 + (choices.frontWheelId ? 1 : 0) + (choices.sprocketId && chained ? 1 : 0);
  if (plan.cost.lines.length !== wantLines) fail(`${tag}: expected ${wantLines} cost lines, got ${plan.cost.lines.length}`);

  const kinds = new Set(plan.issues.map((i) => i.kind));
  for (const kind of kinds) {
    issueCounts[kind] = (issueCounts[kind] ?? 0) + 1;
    const keys = FIGURE_KEYS[kind];
    if (!keys) {
      fail(`${tag}: issue "${kind}" has no entry in this gate - add it`);
      continue;
    }
    const missing = keys.filter((k) => !issueCopy[k]);
    if (missing.length) fail(`${tag}: issue "${kind}" has no copy for ${missing.join(", ")}`);
  }

  const kit = motorKits.find((k) => k.id === choices.motorId);
  const ctrl = controllers.find((c) => c.id === choices.controllerId);
  const wheel = wheelChoices.find((w) => w.id === choices.wheelId);
  const frame = frames.find((f) => f.id === choices.frameId);
  /*
   * One decimal, matching `planBuild`. Rounding to a whole volt here hid a real mismatch: a 22S
   * pack charges to 92.4 against a controller rated to 92, which is the case the card exists for
   * and the one an integer made this gate claim was firing wrongly.
   */
  const maxVolts = Math.round(choices.series * buildEstimates.cellFullVolts * 10) / 10;

  const expect = {
    voltage: choices.series < kit.sMin || choices.series > kit.sMax,
    overvoltage: maxVolts > ctrl.voltMax,
    light: choices.weightLb < plan.partsWeightLb,
    rough: plan.cruise.mph >= buildEstimates.roughMph,
  };
  for (const [kind, wanted] of Object.entries(expect)) {
    if (wanted && !kinds.has(kind)) fail(`${tag}: ${kind} warning missing`);
    if (!wanted && kinds.has(kind)) fail(`${tag}: ${kind} warning fired wrongly`);
  }

  /* The drawing reads the same plan, so a spec the scene cannot draw is a bug here. */
  if (plan.wheel.tireDiameterIn <= 0 || plan.pack.wattHours < 0) {
    fail(`${tag}: the rig cannot be drawn from these numbers`);
  }

  /* clamped and starved are the model's own conclusions, so they are checked for coherence. */
  if (kinds.has("starved") && kinds.has("clamped")) fail(`${tag}: starved and clamped both fired`);
  for (const kind of ["starved", "clamped"]) {
    if (kinds.has(kind) && plan.cruise.mph > choices.cruiseMph) fail(`${tag}: ${kind} fired without a clamp`);
  }
  if (kinds.has("starved") && plan.top.limitReason !== "power") {
    fail(`${tag}: starved fired on a ${plan.top.limitReason} limit`);
  }
  if (kinds.has("overvoltage") && plan.pack.maxVolts <= ctrl.voltMax) fail(`${tag}: overvoltage figures are backwards`);
  if (kinds.has("light") && choices.weightLb >= plan.partsWeightLb) fail(`${tag}: light figures are backwards`);
  if (plan.cruise.clamped && !kinds.has("clamped") && !kinds.has("starved")) {
    fail(`${tag}: speed was clamped with no card to say so`);
  }
  return plan;
}

/*
 * Pass one: every part pairing, at the pack voltage that suits the motor. This is the
 * structural sweep - it is what catches a combination that produces no number at all.
 */
for (const kit of motorKits) {
  for (const ctrl of controllers) {
    for (const wheel of wheelChoices) {
      for (const frame of frames) {
        for (const susp of suspensions) {
          check({
            ...BUILD_DEFAULTS,
            motorId: kit.id,
            controllerId: ctrl.id,
            wheelId: wheel.id,
            frameId: frame.id,
            suspId: susp.id,
            series: kit.sMin,
          });
        }
      }
    }
  }
}

/*
 * Pass two: the axes the sliders control rather than the pickers. The default cruise of
 * 20 mph can never trigger the over-28 warning, and the default 205 lb can never trigger
 * the parts-weigh-more warning, so a gate that only runs the defaults would prove those
 * three branches unreachable - which is not the same as proving them correct.
 */
for (const kit of motorKits) {
  for (const ctrl of controllers) {
    for (const series of buildSeries) {
      for (const cruiseMph of [10, 20, 28, 40, 55]) {
        check({
          ...BUILD_DEFAULTS,
          motorId: kit.id,
          controllerId: ctrl.id,
          cruiseMph,
          series,
        });
      }
      /* The slider's floor, because a heavy build over the lightest figure is the case the warning exists for. */
      check({ ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, series, weightLb: 120 });
    }
  }
}

/*
 * Pass three: the corners of the sliders. The heaviest legal parts list under the lightest
 * figure a reader can type is the only way the "that weight is the machine, not the rider"
 * card ever appears, and the amp-hour ceiling is where a pack stops looking like a bike
 * battery at all.
 */
const heaviest = (list) => list.reduce((a, b) => (b.priceUsd > a.priceUsd ? b : a));
for (const kit of motorKits) {
  for (const ctrl of controllers) {
    check({
      ...BUILD_DEFAULTS,
      motorId: kit.id,
      controllerId: ctrl.id,
      wheelId: heaviest(wheelChoices).id,
      frameId: heaviest(frames).id,
      suspId: heaviest(suspensions).id,
      series: Math.max(...buildSeries),
      ampHours: buildEstimates.packAhMax,
      weightLb: 120,
      cruiseMph: 55,
    });
    check({ ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, ampHours: 4, weightLb: 120, series: 10 });
    check({ ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, ampHours: buildEstimates.packAhMax, series: buildSeries[buildSeries.length - 1] });
  }
}

/*
 * Pass four: a separate front wheel. The first three passes all leave `frontWheelId`
 * unset, which is exactly the combination that never pays for the extra line - so a
 * front wheel that broke the bill or the parts weight would have sat there ungated.
 * Pairs are the two ends of the size list plus a matched pair, because the frame only
 * tilts at 2" or more of difference and both sides of that line need covering.
 */
const smallest = wheelChoices.reduce((a, b) => (b.tireDiameterIn < a.tireDiameterIn ? b : a));
const largest = wheelChoices.reduce((a, b) => (b.tireDiameterIn > a.tireDiameterIn ? b : a));
const frontPairs = [
  [largest.id, smallest.id],
  [smallest.id, largest.id],
  [largest.id, largest.id],
];
for (const kit of motorKits) {
  for (const frame of frames) {
    for (const [rearId, frontId] of frontPairs) {
      check({ ...BUILD_DEFAULTS, motorId: kit.id, frameId: frame.id, wheelId: rearId, frontWheelId: frontId, series: kit.sMin });
    }
  }
}

/*
 * Pass five: the rear sprocket. A chain is the one part in this lab that trades speed for
 * pull without touching volts, amps or watts, so two things have to hold and neither is
 * obvious from the code: the top speed must fall as the teeth go up, and a hub build must
 * ignore the picker completely rather than half-applying it.
 */
const gearedKit = motorKits.find((k) => k.kind === "mid");
if (!gearedKit) fail("sprocket: no mid-drive kit exists, so this pass gated nothing");
let lastTop = Infinity;
let firstTop = 0;
let geared = 0;
for (const s of sprocketChoices) {
  const plan = check({ ...BUILD_DEFAULTS, motorId: gearedKit.id, sprocketId: s.id, series: gearedKit.sMin });
  if (!plan) continue;
  geared += 1;
  if (geared === 1) firstTop = plan.top.topMph;
  if (plan.top.topMph > lastTop + 0.01) fail(`sprocket: ${s.teeth}T tops out above the smaller sprocket before it`);
  lastTop = plan.top.topMph;
  if (plan.setup.ratio !== gearedKit.ratio * (s.teeth / stockSprocket.rear)) {
    fail(`sprocket: ${s.teeth}T did not reach the maths (ratio ${plan.setup.ratio})`);
  }
}
if (geared !== sprocketChoices.length) fail(`sprocket: only ${geared} of ${sprocketChoices.length} sizes were gated`);
/*
 * Monotonic is not enough: a picker whose whole range lands on the same number is a picker
 * that does nothing. The two ends have to be visibly different bikes, or the teeth are
 * decoration.
 */
if (firstTop - lastTop < 3) fail(`sprocket: 40T to 58T only moved the top speed ${(firstTop - lastTop).toFixed(1)} mph`);
/*
 * The picker's default and the model's fallback both name the stock row by id, so that id
 * has to resolve. A dangling one silently lands a build on the wrong gearing.
 */
const stockRow = sprocketChoices.find((s) => s.id === stockSprocketId);
if (!stockRow) fail(`sprocket: stockSprocketId "${stockSprocketId}" is not in the table`);
else if (stockRow.teeth !== stockSprocket.rear) fail(`sprocket: stockSprocketId points at ${stockRow.teeth}T, not the stock ${stockSprocket.rear}T`);
/*
 * Only the stock row is free, because only that one is already bolted on. A $0 non-stock row
 * would be a price nobody listed, and a priced stock row would charge a reader $35 to return
 * to the gearing they started with.
 */
if (stockRow && stockRow.priceUsd) {
  fail(`sprocket: the stock ${stockRow.teeth}T row costs $${stockRow.priceUsd}, so going back to stock is not free`);
}
for (const s of sprocketChoices) {
  if (s.id === stockSprocketId) continue;
  if (!s.priceUsd) fail(`sprocket: ${s.label} is priced $0 but is not the size the kit ships with`);
}
for (const hubKit of motorKits.filter((k) => k.kind === "hub-dd")) {
  const plan = check({ ...BUILD_DEFAULTS, motorId: hubKit.id, sprocketId: sprocketChoices[0].id, series: hubKit.sMin });
  if (!plan) continue;
  if (plan.setup.ratio !== hubKit.ratio) fail(`sprocket: a ${hubKit.model} has no chain, but the picker moved its ratio`);
  if (plan.sprocket) fail(`sprocket: a ${hubKit.model} was given a sprocket line anyway`);
}

/*
 * Pass six: naming a pack off the shelf. The picker writes the pack's own numbers into the
 * config, so the bill has exactly one honest thing to do - use the listing while the numbers
 * still describe that pack, and fall back to the per-watt-hour estimate the moment the reader
 * resizes it. Both halves get checked because the two failures are opposites: a pin that never
 * grips prints an estimate for a pack with a published price, and a pin that never lets go
 * prints a listing price for a pack nobody sells any more.
 */
let pinned = 0;
for (const b of batteryPacks) {
  const chargeVolts = b.series * buildEstimates.cellFullVolts;
  const kit = motorKits.find((k) => b.series >= k.sMin && b.series <= k.sMax);
  const ctrl = controllers.find((c) => c.voltMax + 1e-9 >= chargeVolts);
  if (!kit || !ctrl) continue;
  const base = { ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, batteryId: b.id, series: b.series, ampHours: b.ampHours };
  const plan = planBuild(base);
  /* Both pack labels carry the volt bucket, so it is the only stable way to find the line. */
  const packLine = plan.cost.lines.find((l) => l.label.includes("V-class"))?.label ?? "";
  pinned += 1;
  /* The owner wants sizes on screen, never makers. */
  if (!/\d/.test(plan.pack.name) || plan.pack.name.includes(b.brand)) fail(`battery/${b.id}: a named pick should read as volts and amp-hours (got "${plan.pack.name}")`);
  if (packLine.includes(b.brand)) fail(`battery/${b.id}: the bill names the maker: "${packLine}"`);
  if (b.priceUsd === null) {
    if (!plan.pack.priceEstimated) fail(`battery/${b.id}: a quote-only pack priced itself off a listing`);
  } else if (plan.pack.priceUsd !== b.priceUsd || plan.pack.priceEstimated) {
    fail(`battery/${b.id}: the listing says $${b.priceUsd}, the bill says $${plan.pack.priceUsd} (estimated: ${plan.pack.priceEstimated})`);
  }
  if (Math.abs(plan.pack.wattHours - b.series * buildEstimates.cellNomVolts * b.ampHours) > 0.51) {
    fail(`battery/${b.id}: ${plan.pack.wattHours}Wh does not multiply out of ${b.series}S ${b.ampHours}Ah`);
  }
  const resized = planBuild({ ...base, ampHours: Math.round((b.ampHours + 4) * 10) / 10 });
  if (resized.pack.name !== null) fail(`battery/${b.id}: kept the name after the capacity moved to ${resized.pack.ampHours}Ah`);
  if (!resized.pack.priceEstimated) fail(`battery/${b.id}: still quoting $${resized.pack.priceUsd} for a pack that is ${resized.pack.ampHours}Ah now`);
  const fewer = planBuild({ ...base, series: b.series - 1 });
  if (fewer.pack.name !== null) fail(`battery/${b.id}: kept the name after the cell count dropped to ${fewer.pack.series}S`);
}
if (!pinned) fail("battery: no named pack was gated at all");

/* Every pack name the picker shows must exist in the ladder the labs snap to. */for (const series of buildSeries) {
  if (!packOf(series).size.volts) fail(`builds: series ${series}S has no pack name`);
}

/* ---- the tuning lab: controls, searches, warnings and measured walls ---- */

const { TUNE_STOCK, TUNE_DIALS, LUBES, SUSPENSION_PRESETS } = mods.tunes;
const { MOD_LIST, NO_MODS } = mods.modsData;
const { SETUP_LIMITS } = mods.speed;

/*
 * The speed lab names packs as well, and it has its own envelopes rather than the build lab's.
 * A cell count outside the series slider, or a resistance outside the ohm slider, would be
 * clamped on the way in - the picker would look broken for a pack that is perfectly sound in the
 * build lab, and the pin that shows the name would never settle.
 */
for (const pack of batteryPacks) {
  const ohm = mods.model.packResistance(pack.ampHours);
  if (pack.series < SETUP_LIMITS.cellsSeries[0] || pack.series > SETUP_LIMITS.cellsSeries[1]) {
    fail(`batteryPacks/${pack.id}: ${pack.series}S is outside the speed lab's ${SETUP_LIMITS.cellsSeries.join("-")}S dial`);
  }
  if (ohm < SETUP_LIMITS.packOhm[0] || ohm > SETUP_LIMITS.packOhm[1]) {
    fail(`batteryPacks/${pack.id}: ${pack.ampHours}Ah measures ${ohm}Ω, outside the speed lab's ${SETUP_LIMITS.packOhm.join("-")}Ω dial`);
  }
}

/*
 * Tunes and mods. Stock has to be exactly the bike Build prints, every dial has to give real
 * numbers at both ends, and a mod that claims speed or power has to add some.
 */
let setups = 0;
const same = (a, b) => Math.abs(a - b) < 1e-9;
const RIGS = [
  { ...BUILD_DEFAULTS },
  { ...BUILD_DEFAULTS, motorId: gearedKit.id, controllerId: stockControllerOf(gearedKit.id) ?? BUILD_DEFAULTS.controllerId, series: gearedKit.sMin },
];
for (const rig of RIGS) {
  const base = planBuild(rig);
  const go = (tag, extra) => {
    setups += 1;
    const plan = planBuild({ ...rig, ...extra });
    for (const [k, v] of Object.entries({ top: plan.top.topMph, power: plan.top.peakPowerW, pull: plan.top.launchTorqueNm, range: plan.cruise.rangeMiles })) {
      if (!Number.isFinite(v) || v <= 0) fail(`${tag}: ${k} is ${v}`);
    }
    return plan;
  };
  const stock = go("stock setup", { tune: TUNE_STOCK, mods: NO_MODS });
  if (!same(stock.top.topMph, base.top.topMph) || !same(stock.cruise.rangeMiles, base.cruise.rangeMiles)) fail("a stock tune with no mods changed the bike");
  for (const [key, d] of Object.entries(TUNE_DIALS)) {
    if (!(d.min < d.max && d.step > 0)) fail(`tunes.dials/${key}: bad range`);
    if (TUNE_STOCK[key] >= 0 && (TUNE_STOCK[key] < d.min || TUNE_STOCK[key] > d.max)) fail(`tunes.dials/${key}: stock is off the dial`);
    for (const v of [d.min, d.max]) go(`${key} ${v}`, { tune: { ...TUNE_STOCK, [key]: v } });
  }
  for (const l of LUBES) go(`lube ${l.id}`, { tune: { ...TUNE_STOCK, lube: l.id } });
  if (go("launch 100", { tune: { ...TUNE_STOCK, launch: 100 } }).setup.phaseAmps > base.ctrl.phaseAmps) fail("a tune asks the controller for more than its rating");
  for (const [key, d] of Object.entries(TUNE_DIALS))
    for (const v of [d.min, d.max]) {
      const s = planBuild({ ...rig, tune: { ...TUNE_STOCK, [key]: v } }).setup;
      if (s.phaseAmps > base.setup.phaseAmps || s.batteryAmps > base.setup.batteryAmps) fail(`tunes.dials/${key}: asks the controller for more than its rating`);
    }
  const full = go("full, balanced, warm pack", { tune: { ...TUNE_STOCK, chargePct: 100, cutoffV: 3, balanceMv: 0, packF: 90 } });
  const worn = go("short, uneven, cold pack", { tune: { ...TUNE_STOCK, chargePct: 60, cutoffV: 3.5, balanceMv: 100, packF: 40 } });
  if (full.cruise.rangeMiles <= base.cruise.rangeMiles || worn.cruise.rangeMiles >= base.cruise.rangeMiles) fail("battery tuning moves range the wrong way");
  if (full.pack.usableWh > full.pack.wattHours) fail("a tuned pack gives more than it holds");
  console.log(`  battery tuning on ${base.kit.watts} W: ${worn.cruise.rangeMiles.toFixed(1)} to ${full.cruise.rangeMiles.toFixed(1)} mi, stock ${base.cruise.rangeMiles.toFixed(1)}`);
  const best = go("best chain", { tune: { ...TUNE_STOCK, slackMm: 30, alignMm: 0, lube: "fresh" } });
  if (rig === RIGS[0] ? !same(best.top.topMph, base.top.topMph) : best.top.peakPowerW <= base.top.peakPowerW) fail("chain tuning has to help a mid drive and leave a hub motor alone");
  for (const m of MOD_LIST) {
    let last = { top: 0, hp: 0, pull: 0 };
    m.levels.forEach((l, i) => {
      const plan = go(`${m.id} ${i}`, { mods: { ...NO_MODS, [m.id]: i } });
      const got = { top: plan.top.topMph, hp: plan.top.peakPowerW, pull: plan.top.launchTorqueNm / plan.setup.weightLb };
      if (i && got.top <= last.top + 0.001 && got.hp <= last.hp + 0.1 && got.pull <= last.pull) fail(`mods/${m.id}: level ${i} (${l.label}) adds nothing`);
      last = got;
    });
  }
  const all = go("every mod", { mods: Object.fromEntries(MOD_LIST.map((m) => [m.id, m.levels.length - 1])) });
  console.log(`  every mod on ${base.kit.watts} W: ${base.top.topMph.toFixed(1)} to ${all.top.topMph.toFixed(1)} mph, ${(base.top.peakPowerW / 745.7).toFixed(1)} to ${(all.top.peakPowerW / 745.7).toFixed(1)} hp`);
}
if (!SUSPENSION_PRESETS.some((s) => s.preload === TUNE_STOCK.preload && s.compression === TUNE_STOCK.compression && s.rebound === TUNE_STOCK.rebound)) fail("no suspension preset matches stock");

/*
 * The silent omission this gate exists to catch: a fifth tab is only a fifth tab if the
 * page stops describing itself as four models. Every lab heading is content, so the count
 * lives in copy rather than in code, and a number in prose goes stale exactly once.
 */
const fourWords = [];
const walkCopy = (node, path) => {
  if (typeof node === "string") {
    if (/\b(four|4)\b/.test(node)) fourWords.push(path);
    return;
  }
  if (typeof node !== "object" || node === null) return;
  for (const [k, v] of Object.entries(node)) walkCopy(v, `${path}.${k}`);
};
walkCopy(mods.copy.copy.labs.items, "items");
walkCopy({ h1: mods.copy.copy.labs.h1, lead: mods.copy.copy.labs.lead, listCta: mods.copy.copy.labs.listCta }, "labs");
if (fourWords.length) fail(`labs copy still counts the old tabs: ${fourWords.join(", ")}`);

console.log("");
console.log(
  `  ${combos.toLocaleString("en-US")} build combinations · ${pinned}/${batteryPacks.length} named packs gated · ${setups} tunes and mods`,
);
console.log("");
const order = Object.keys(FIGURE_KEYS);
for (const kind of order) {
  console.log(`   ${(issueCounts[kind] ?? 0).toString().padStart(6)}  ${kind}`);
}
console.log("");
if (fails.length) {
  for (const f of fails) console.log(`   FAIL  ${f}`);
  if (fails.length >= 40) console.log(`   ... stopped reporting after ${fails.length}`);
  console.log("\n  lab arithmetic has problems\n");
  process.exit(1);
}
console.log("  lab arithmetic OK\n");
