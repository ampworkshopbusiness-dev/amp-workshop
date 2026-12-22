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
  const [builds, model, copy, packs, tunes, tuneModel, speed] = await Promise.all([
    server.ssrLoadModule("/src/data/builds.ts"),
    server.ssrLoadModule("/src/lib/buildModel.ts"),
    server.ssrLoadModule("/src/data/copy.ts"),
    server.ssrLoadModule("/src/data/packs.ts"),
    server.ssrLoadModule("/src/data/tunes.ts"),
    server.ssrLoadModule("/src/lib/tuneModel.ts"),
    server.ssrLoadModule("/src/lib/speedModel.ts"),
  ]);
  mods = { builds, model, copy, packs, tunes, tuneModel, speed };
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

const {
  TUNE_CONTROLS,
  TUNE_CONTROL_LIST,
  TUNE_LIMITS,
  TUNE_OBJECTIVES,
  TUNE_POSTURES,
  TUNE_SERIES,
  TUNE_STOCK,
  TUNE_TEXTURES,
} = mods.tunes;
const { planTune, TUNE_DEFAULTS, controlValue, withControl, applyTuneChanges } = mods.tuneModel;
const { simulate, cruiseDraw, SETUP_LIMITS } = mods.speed;
const tuneIssueCopy = mods.copy.copy.labs.tuning.panel.issues;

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

const TUNE_FIGURE_KEYS = {
  overvolt: ["overvoltLead", "overvoltBody", "overvoltFig", "overvoltFig2"],
  wound: ["woundLead", "woundBody", "woundFig", "woundFig2"],
  harsh: ["harshLead", "harshBody", "harshFig", "harshFig2"],
  rating: ["ratingLead", "ratingBody", "ratingFig", "ratingFig2"],
  class: ["classLead", "classBody", "classFig", "classFig2"],
  speedo: ["speedoLead", "speedoBody", "speedoFig", "speedoFig2"],
  nochange: ["nochangeLead", "nochangeBody", "nochangeFig", "nochangeFig2"],
  cruise: ["cruiseLead", "cruiseBody", "cruiseFig", "cruiseFig2"],
  wall: ["wallLead", "wallBody", "wallFig", "wallFig2", "wallFig3", "wallFig4", "wallHpTail"],
};

const EXPECTED_CONTROLS = [
  "series", "battery", "ampHours", "batteryAmps", "motor", "controller", "phaseAmps", "gear", "limiter",
  "wheel", "pressure", "texture", "frame", "posture", "weight", "cruiseMph",
];
const controlIds = TUNE_CONTROL_LIST.map((control) => control.id);
if (TUNE_CONTROL_LIST.length !== EXPECTED_CONTROLS.length) fail(`tuning: expected ${EXPECTED_CONTROLS.length} controls, got ${TUNE_CONTROL_LIST.length}`);
if (new Set(controlIds).size !== controlIds.length) fail("tuning: duplicate control id");
for (const id of EXPECTED_CONTROLS) {
  if (!controlIds.includes(id)) fail(`tuning: missing control "${id}"`);
}
for (const control of TUNE_CONTROL_LIST) {
  for (const field of ["label", "does", "verdict", "source"]) {
    if (!control[field] || typeof control[field] !== "string") fail(`tunes.controls/${control.id}: no ${field}`);
  }
  if (!["setting", "part"].includes(control.tier)) fail(`tunes.controls/${control.id}: tier "${control.tier}" is invalid`);
  if (!["pick", "drag"].includes(control.kind)) fail(`tunes.controls/${control.id}: kind "${control.kind}" is invalid`);
}
if (TUNE_OBJECTIVES.speed.max !== 150) fail(`tuning: speed dial max is ${TUNE_OBJECTIVES.speed.max}, not 150`);
for (const [id, objective] of Object.entries(TUNE_OBJECTIVES)) {
  if (!(objective.min < objective.start && objective.start < objective.max)) fail(`tuning: ${id} target start is outside its dial`);
  if (!(objective.step > 0)) fail(`tuning: ${id} target step is not positive`);
  if (!(objective.wall > 0)) fail(`tuning: ${id} has no measured wall`);
  if (objective.max <= objective.wall) fail(`tuning: ${id} dial stops at ${objective.max}, at or below its ${objective.wall} wall, so the wall card can never fire`);
}

const CONTROL_KEY = {
  motor: "motorId", controller: "controllerId", wheel: "wheelId", frame: "frameId",
  posture: "postureId", gear: "ratioMult", pressure: "pressurePsi", weight: "weightLb", limiter: "limiterMph",
  series: "series", ampHours: "ampHours", battery: "batteryId", batteryAmps: "batteryAmps", phaseAmps: "phaseAmps", cruiseMph: "cruiseMph",
};

function cleanCfg(cfg) {
  const kit = motorKits.find((item) => item.id === cfg.motorId);
  const ctrl = controllers.find((item) => item.id === cfg.controllerId);
  const wheel = wheelChoices.find((item) => item.id === cfg.wheelId);
  const frame = frames.find((item) => item.id === cfg.frameId);
  if (!kit || !ctrl || !wheel || !frame) return false;
  /* A stale pin is not itself unclean - the model drops the name on its own - but a dangling
     id names a pack that left the table, which no page can render. */
  if (cfg.batteryId && !batteryPacks.some((item) => item.id === cfg.batteryId)) return false;
  return cfg.series >= kit.sMin && cfg.series <= kit.sMax &&
    cfg.series * buildEstimates.cellFullVolts <= ctrl.voltMax + 1e-9 &&
    wheel.tireDiameterIn <= frame.maxTireIn + 0.01;
}

function currentClean(cfg) {
  const ctrl = controllers.find((item) => item.id === cfg.controllerId);
  return cfg.batteryAmps <= ctrl.batteryAmps + 1e-9 && cfg.phaseAmps <= ctrl.phaseAmps + 1e-9;
}

function sameConfig(a, b) {
  return Object.values(CONTROL_KEY).every((key) => a[key] === b[key]);
}

let tunePlans = 0;
const tuneCounts = {};

function checkTunePlan(cfg, objective, target, tag) {
  tunePlans += 1;
  const plan = planTune(cfg, objective, target);
  const bad = [
    ...nonFinite(plan.now, "now"),
    ...nonFinite(plan.bench.now, "bench"),
    ...nonFinite(plan.parts.now, "parts"),
    ...nonFinite(plan.potential ?? {}, "potential"),
    ...nonFinite(plan.hints, "hints"),
    ...nonFinite(plan.changes, "changes"),
    ...nonFinite(plan.parts.steps, "steps"),
  ];
  if (bad.length) {
    fail(`${tag}: non-finite ${bad.join(", ")}`);
    return plan;
  }

  if (plan.now.rangeMph !== Math.max(5, cfg.cruiseMph)) fail(`${tag}: range speed moved away from the reader's cruise`);
  if (!plan.now.rangeHeld && plan.now.rangeMiles !== 0) fail(`${tag}: an unavailable cruise still has a range figure`);
  if (plan.now.mph > plan.now.freeMph + 0.01) fail(`${tag}: the limiter-on speed exceeds the limiter-off ceiling`);

  if (cleanCfg(cfg) && !plan.potential) fail(`${tag}: a physically clean sheet has no potential`);
  if (!cleanCfg(cfg) && plan.potential) fail(`${tag}: an invalid sheet promised a potential`);
  if (!cleanCfg(cfg) && plan.hints.length) fail(`${tag}: an invalid sheet still offers hints`);

  if (plan.potential) {
    if (!cleanCfg(plan.parts.cfg)) fail(`${tag}: potential ends outside winding, controller or frame ratings`);
    if (!currentClean(plan.parts.cfg)) fail(`${tag}: potential asks more current than its controller listing`);
    let replay = { ...cfg };
    let partSeen = false;
    for (const [index, step] of plan.parts.steps.entries()) {
      if (step.tier === "part") partSeen = true;
      if (step.tier === "setting" && partSeen) fail(`${tag}: a setting appears after the parts search started`);
      replay = applyTuneChanges(replay, [{ controlId: step.controlId, to: step.to }, ...step.coupled]);
      if (!cleanCfg(replay)) fail(`${tag}: recipe step ${index + 1} is not physically clean`);
      if (!currentClean(replay)) fail(`${tag}: recipe step ${index + 1} exceeds a controller current listing`);
    }
    if (!sameConfig(replay, plan.parts.cfg)) fail(`${tag}: the recipe does not replay to the potential it claims`);
  }

  for (const [index, hint] of plan.hints.entries()) {
    const next = applyTuneChanges(cfg, [{ controlId: hint.controlId, to: hint.to }, ...hint.coupled]);
    if (!cleanCfg(next)) fail(`${tag}: hint ${index + 1} is not physically clean`);
    if (!currentClean(next)) fail(`${tag}: hint ${index + 1} exceeds a controller current listing`);
    if (index && plan.hints[index - 1].gain < hint.gain) fail(`${tag}: hints are not ranked by gain`);
  }

  const kinds = new Set(plan.issues.map((issue) => issue.kind));
  for (const kind of kinds) {
    tuneCounts[kind] = (tuneCounts[kind] ?? 0) + 1;
    const keys = TUNE_FIGURE_KEYS[kind];
    if (!keys) {
      fail(`${tag}: tuning issue "${kind}" has no entry in this gate`);
      continue;
    }
    const missing = keys.filter((key) => !tuneIssueCopy[key]);
    if (missing.length) fail(`${tag}: tuning issue "${kind}" has no copy for ${missing.join(", ")}`);
  }
  return plan;
}

const stock24 = checkTunePlan(TUNE_DEFAULTS, "speed", 24, "stock @24");
if (stock24.issues.length) fail(`tuning: the stock bike raises ${stock24.issues.map((issue) => issue.kind).join(", ")} at 24 mph`);
if (!stock24.reached) fail(`tuning: the stock bike cannot reach 24 mph (${stock24.now.mph})`);
if (!(stock24.now.freeMph > stock24.now.mph + 0.5)) fail("tuning: the stock bike opens with no limiter headroom");

const loud = checkTunePlan(TUNE_DEFAULTS, "speed", 45, "stock @45");
for (const kind of ["rating", "class", "nochange"]) {
  if (!loud.issues.some((issue) => issue.kind === kind)) fail(`tuning: a 45 mph ask did not raise the ${kind} card`);
}

const invalid = checkTunePlan({ ...TUNE_DEFAULTS, series: 20 }, "speed", 45, "BBS02 @20S");
for (const kind of ["overvolt", "wound"]) {
  if (!invalid.issues.some((issue) => issue.kind === kind)) fail(`tuning: the invalid 20S BBS02 did not raise ${kind}`);
}

const noCruise = checkTunePlan({ ...TUNE_DEFAULTS, cruiseMph: 55 }, "range", 100, "range @55mph");
if (!noCruise.issues.some((issue) => issue.kind === "cruise")) fail("tuning: an unavailable range cruise has no card");
if (noCruise.now.rangeMiles !== 0) fail("tuning: an unavailable range cruise is not empty");

const wallAsk = checkTunePlan(TUNE_DEFAULTS, "speed", 150, "speed @150");
if (!wallAsk.issues.some((issue) => issue.kind === "wall")) fail("tuning: a 150 mph ask did not raise the wall card");
const wallIssue = wallAsk.issues.find((issue) => issue.kind === "wall");
if (!wallIssue || !(wallIssue.numbers[3] >= 80 && wallIssue.numbers[3] <= 100)) fail("tuning: the 150 mph wall card does not report the measured wheel-power demand");

checkTunePlan({ ...TUNE_DEFAULTS, pressurePsi: TUNE_LIMITS.pressureMaxPsi }, "range", 100, "pressure @75psi");
checkTunePlan({ ...TUNE_DEFAULTS, ratioMult: 1.2 }, "speed", 45, "gear @1.20");
checkTunePlan({ ...TUNE_DEFAULTS, batteryAmps: 200, phaseAmps: 300 }, "power", 5, "manual over-current");

const extremes = {
  series: TUNE_SERIES,
  ampHours: [4, 84],
  /* The biggest case on each rung, plus the smallest overall - a 44-row sweep of this one control
     costs more wall time than every other control put together and proves nothing extra. */
  battery: [
    ...new Set([
      ...Object.values(
        batteryPacks.reduce((acc, b) => {
          if (!acc[b.series] || b.ampHours > acc[b.series].ampHours) acc[b.series] = b;
          return acc;
        }, {}),
      ).map((b) => b.id),
      batteryPacks.reduce((a, b) => (b.ampHours < a.ampHours ? b : a)).id,
    ]),
  ],
  batteryAmps: [5, 200],
  motor: motorKits.map((item) => item.id),
  controller: controllers.map((item) => item.id),
  phaseAmps: [5, 300],
  gear: [TUNE_LIMITS.gearMinMult, TUNE_LIMITS.gearMaxMult],
  limiter: [0, 60],
  wheel: wheelChoices.map((item) => item.id),
  pressure: [TUNE_LIMITS.pressureMinPsi, TUNE_LIMITS.pressureMaxPsi],
  texture: TUNE_TEXTURES.map((item) => item.id),
  frame: frames.map((item) => item.id),
  posture: TUNE_POSTURES.map((item) => item.id),
  weight: [SETUP_LIMITS.weightLb[0], SETUP_LIMITS.weightLb[1]],
  cruiseMph: [8, 55],
};
const objectiveIds = Object.keys(TUNE_OBJECTIVES);
let extremeIndex = 0;
for (const control of TUNE_CONTROL_LIST) {
  for (const value of extremes[control.id]) {
    const objective = objectiveIds[extremeIndex++ % objectiveIds.length];
    const cfg = withControl(TUNE_DEFAULTS, control.id, value);
    checkTunePlan(cfg, objective, TUNE_OBJECTIVES[objective].start, `control ${control.id}=${value}`);
  }
}

/* Re-derive the four walls independently through speedModel, not through planTune. */
const packOhmOf = (ah) => Math.min(0.14, Math.max(0.015, 0.6 / Math.max(1, ah)));
/*
 * The wall is measured at the top of every drag the labs offer, which is what the card claims:
 * "the whole list has reached". Capacity comes from `buildEstimates.packAhMax`, the same number
 * the sliders stop at, so the page can never advertise a figure it cannot be driven to. The
 * biggest pack on the shelf is 80Ah, inside that ceiling.
 */
const wallAh = buildEstimates.packAhMax;
const bestWall = { mph: 0, nm: 0, hp: 0, range: 0 };
let wallConfigs = 0;
for (const motor of motorKits) {
  for (const ctrl of controllers) {
    for (const series of buildSeries) {
      if (series < motor.sMin || series > motor.sMax) continue;
      if (series * buildEstimates.cellFullVolts > ctrl.voltMax + 1e-9) continue;
      for (const wheel of wheelChoices) {
        for (const frame of frames) {
          if (wheel.tireDiameterIn > frame.maxTireIn + 0.01) continue;
          for (const gear of motor.kind === "mid" ? [TUNE_LIMITS.gearMinMult, TUNE_LIMITS.gearMaxMult] : [1]) {
            wallConfigs += 1;
            const setup = {
              batteryAmps: ctrl.batteryAmps,
              phaseAmps: ctrl.phaseAmps,
              limiterMph: 0,
              kv: motor.kv,
              ratio: motor.ratio * gear,
              windingOhm: motor.windingOhm,
              cellsSeries: series,
              cellVolts: buildEstimates.cellRideVolts,
              packOhm: packOhmOf(wallAh),
              tireDiameterIn: wheel.tireDiameterIn,
              crr: wheel.crr * TUNE_LIMITS.pressureBestFactor,
              weightLb: SETUP_LIMITS.weightLb[0],
              cda: Math.min(...TUNE_POSTURES.map((item) => item.cda)),
              grade: 0,
            };
            const top = simulate(setup);
            const cruise = 20;
            const draw = cruiseDraw(setup, cruise);
            const wh = series * buildEstimates.cellNomVolts * wallAh * buildEstimates.usableShare;
            const range = top.topMph >= cruise && draw.holds && !draw.starved && draw.packW > 0
              ? wh / (draw.packW / cruise)
              : 0;
            bestWall.mph = Math.max(bestWall.mph, top.topMph);
            bestWall.nm = Math.max(bestWall.nm, top.launchTorqueNm);
            bestWall.hp = Math.max(bestWall.hp, top.peakPowerW / 745.7);
            bestWall.range = Math.max(bestWall.range, range);
          }
        }
      }
    }
  }
}
const measured = {
  mph: Math.round(bestWall.mph * 10) / 10,
  nm: Math.round(bestWall.nm),
  hp: Math.round(bestWall.hp * 10) / 10,
  range: Math.round(bestWall.range),
};
const listed = { mph: TUNE_LIMITS.wallMph, nm: TUNE_LIMITS.wallNm, hp: TUNE_LIMITS.wallHp, range: TUNE_LIMITS.wallMiles };
for (const key of Object.keys(measured)) {
  if (measured[key] !== listed[key]) fail(`tuning: measured ${key} wall ${measured[key]} does not match listed ${listed[key]}`);
}

const potentialChecks = [
  ["speed", "mph", { within: 0.2 }],
  ["torque", "launchNm", { within: 0.5 }],
  /*
   * Speed and torque the climb reaches exactly: one control at a time gets a bike to the top of the
   * list. Power and range it does not, because the largest case in the pack table sits on a rung no
   * single part swap can afford on its own - a 30S bike wants the motor and the box moved together,
   * and a greedy search refuses the neutral step that gets there. That gap is on the page rather than
   * hidden from it: the wall card prints "this sheet can reach" beside "the whole list has reached".
   * So these two are floored, not equalled. Under four fifths of the wall means the climb broke,
   * rather than merely being short by one coupled step.
   */
  ["power", "peakHp", { floor: 0.8 }],
  ["range", "rangeMiles", { floor: 0.8 }],
];
const reach = [];
for (const [objective, figure, rule] of potentialChecks) {
  const plan = checkTunePlan(TUNE_DEFAULTS, objective, TUNE_OBJECTIVES[objective].start, `potential ${objective}`);
  if (!plan.potential) continue;
  const wall = TUNE_OBJECTIVES[objective].wall;
  const got = plan.potential[figure];
  if (rule.within !== undefined && wall - got > rule.within) fail(`tuning: ${objective} potential ${got} does not approach wall ${wall}`);
  if (rule.floor !== undefined && got < wall * rule.floor) fail(`tuning: ${objective} potential ${got} falls under ${Math.round(rule.floor * 100)}% of the ${wall} wall`);
  reach.push(`${objective} ${Math.round((got / wall) * 100)}%`);
  if (plan.bench.now[figure] > plan.potential[figure] + 0.001) fail(`tuning: ${objective} settings-only result exceeds parts potential`);
}

for (const kind of Object.keys(TUNE_FIGURE_KEYS)) {
  if (!tuneCounts[kind]) fail(`tuning: the "${kind}" card is unreachable in ${tunePlans} plans`);
}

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
  `  ${combos.toLocaleString("en-US")} build combinations · ${pinned}/${batteryPacks.length} named packs gated · ${TUNE_CONTROL_LIST.length} tuning controls · ${tunePlans.toLocaleString("en-US")} tune plans · ${wallConfigs.toLocaleString("en-US")} wall configurations`,
);
console.log("");
const order = Object.keys(FIGURE_KEYS);
for (const kind of order) {
  console.log(`   ${(issueCounts[kind] ?? 0).toString().padStart(6)}  ${kind}`);
}
console.log("");
console.log(`  wall reach from the default sheet: ${reach.join(" · ")}`);
console.log("   ------");
for (const kind of Object.keys(TUNE_FIGURE_KEYS)) {
  console.log(`   ${(tuneCounts[kind] ?? 0).toString().padStart(6)}  tuning:${kind}`);
}
console.log("");

if (fails.length) {
  for (const f of fails) console.log(`   FAIL  ${f}`);
  if (fails.length >= 40) console.log(`   ... stopped reporting after ${fails.length}`);
  console.log("\n  lab arithmetic has problems\n");
  process.exit(1);
}
console.log("  lab arithmetic OK\n");
