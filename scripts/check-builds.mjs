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
  buildEstimates,
  controllers,
  effortChoices,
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
  light: ["lightLead", "lightBody", "lightFig", "lightFig2"],
  starved: ["starvedLead", "starvedBody", "starvedFig", "starvedFig2"],
  clamped: ["clampedLead", "clampedBody", "clampedFig", "clampedFig2"],
  effort: ["effortLead", "effortBody", "effortFig"],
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
  const effort = effortChoices.find((e) => e.id === choices.effortId);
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
  if (kinds.has("effort") && effort.share >= 1) fail(`${tag}: effort warning on full assist`);
  if (kinds.has("effort") && plan.cruise.riderW <= 260) fail(`${tag}: effort warning under 260W`);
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
      for (const el of effortChoices) {
        for (const cruiseMph of [10, 20, 28, 40, 55]) {
          check({
            ...BUILD_DEFAULTS,
            motorId: kit.id,
            controllerId: ctrl.id,
            effortId: el.id,
            cruiseMph,
            series,
          });
        }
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
      ampHours: 60,
      weightLb: 120,
      cruiseMph: 55,
      effortId: effortChoices[0].id,
    });
    check({ ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, ampHours: 4, weightLb: 120, series: 10 });
    check({ ...BUILD_DEFAULTS, motorId: kit.id, controllerId: ctrl.id, ampHours: 60, series: buildSeries[buildSeries.length - 1] });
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
  "series", "ampHours", "batteryAmps", "motor", "controller", "phaseAmps", "gear", "limiter",
  "wheel", "pressure", "texture", "frame", "posture", "weight", "effort", "cruiseMph",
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
}

const CONTROL_KEY = {
  motor: "motorId", controller: "controllerId", wheel: "wheelId", frame: "frameId", effort: "effortId",
  posture: "postureId", gear: "ratioMult", pressure: "pressurePsi", weight: "weightLb", limiter: "limiterMph",
  series: "series", ampHours: "ampHours", batteryAmps: "batteryAmps", phaseAmps: "phaseAmps", cruiseMph: "cruiseMph",
};

function cleanCfg(cfg) {
  const kit = motorKits.find((item) => item.id === cfg.motorId);
  const ctrl = controllers.find((item) => item.id === cfg.controllerId);
  const wheel = wheelChoices.find((item) => item.id === cfg.wheelId);
  const frame = frames.find((item) => item.id === cfg.frameId);
  if (!kit || !ctrl || !wheel || !frame) return false;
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
  ampHours: [4, 60],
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
  effort: effortChoices.map((item) => item.id),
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
              packOhm: packOhmOf(60),
              tireDiameterIn: wheel.tireDiameterIn,
              crr: wheel.crr * TUNE_LIMITS.pressureBestFactor,
              weightLb: SETUP_LIMITS.weightLb[0],
              cda: Math.min(...TUNE_POSTURES.map((item) => item.cda)),
              grade: 0,
            };
            const top = simulate(setup);
            const cruise = 20;
            const draw = cruiseDraw(setup, cruise, Math.min(...effortChoices.map((item) => item.share)));
            const wh = series * buildEstimates.cellNomVolts * 60 * buildEstimates.usableShare;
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
  ["speed", "mph", 0.2],
  ["torque", "launchNm", 0.5],
  ["power", "peakHp", 0.1],
  ["range", "rangeMiles", 2],
];
for (const [objective, figure, tolerance] of potentialChecks) {
  const plan = checkTunePlan(TUNE_DEFAULTS, objective, TUNE_OBJECTIVES[objective].start, `potential ${objective}`);
  if (!plan.potential) continue;
  const wall = TUNE_OBJECTIVES[objective].wall;
  if (wall - plan.potential[figure] > tolerance) fail(`tuning: ${objective} potential ${plan.potential[figure]} does not approach wall ${wall}`);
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
  `  ${combos.toLocaleString("en-US")} build combinations · ${TUNE_CONTROL_LIST.length} tuning controls · ${tunePlans.toLocaleString("en-US")} tune plans · ${wallConfigs.toLocaleString("en-US")} wall configurations`,
);
console.log("");
const order = Object.keys(FIGURE_KEYS);
for (const kind of order) {
  console.log(`   ${(issueCounts[kind] ?? 0).toString().padStart(6)}  ${kind}`);
}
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
