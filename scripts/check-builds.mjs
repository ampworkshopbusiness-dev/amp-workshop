/**
 * Lab arithmetic gate: `npm run builds:check`
 *
 * The build lab cross multiplies six part lists and the tuning lab walks every subset of
 * its tune list, which means both can be handed a combination nobody has looked at. This
 * fails on the two things that would actually embarrass a page:
 *
 *   1. a non-finite number anywhere in the result - a NaN range tile is invisible
 *      in a screenshot and obvious to a reader, and
 *   2. a warning that did not fire when its condition was true (or fired when it
 *      was not), which is how a mismatched build would sit there looking fine.
 *
 * Two passes, because the pickers and the sliders are different axes: one walks the
 * part lists, the other walks speed, effort and weight at fixed parts. Then the tuning
 * sweep, which is the same idea over a different axis: subsets instead of parts.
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

const { buildEstimates, controllers, effortChoices, frames, motorKits, suspensions, wheelChoices, buildSeries } =
  mods.builds;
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
  clearance: ["clearanceLead", "clearanceBody", "clearanceFig", "clearanceFig2"],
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
  if (plan.cost.lines.length !== 7) fail(`${tag}: expected 7 cost lines, got ${plan.cost.lines.length}`);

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
    clearance: wheel.tireDiameterIn > frame.maxTireIn,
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

/* Every pack name the picker shows must exist in the ladder the labs snap to. */for (const series of buildSeries) {
  if (!packOf(series).size.volts) fail(`builds: series ${series}S has no pack name`);
}

/* ---- the tuning lab: every subset of the tune list ---- */

const { TUNES, TUNE_STOCK, TUNE_LIMITS } = mods.tunes;
const { planTune } = mods.tuneModel;
const { SETUP_LIMITS } = mods.speed;
const tuneIssueCopy = mods.copy.copy.labs.tuning.panel.issues;

/**
 * Same contract as `FIGURE_KEYS` above, for the tuning lab's own warnings: a kind the
 * gate does not know about is a warning whose wording nobody can edit from a phone, so
 * this fails on purpose until the entry and the copy leaves are both there.
 *
 * There is deliberately no "you lost torque" kind. That story is the ledger's torque column,
 * and giving it a card as well would be two voices saying one thing - which is how the build
 * lab once carried a `starved` card no combination could reach.
 */
const TUNE_FIGURE_KEYS = {
  overvolt: ["overvoltLead", "overvoltBody", "overvoltFig", "overvoltFig2"],
  wound: ["woundLead", "woundBody", "woundFig", "woundFig2"],
  clearance: ["clearanceLead", "clearanceBody", "clearanceFig", "clearanceFig2"],
  harsh: ["harshLead", "harshBody", "harshFig", "harshFig2"],
  nochange: ["nochangeLead", "nochangeBody", "nochangeFig", "nochangeFig2"],
  rating: ["ratingLead", "ratingBody", "ratingFig", "ratingFig2"],
  class: ["classLead", "classBody", "classFig", "classFig2"],
  speedo: ["speedoLead", "speedoBody", "speedoFig", "speedoFig2"],
};

/** The axes a tune may move, and the slider envelope the model refuses to leave. */
const TUNE_AXES = [
  "batteryAmps",
  "phaseAmps",
  "limiterMph",
  "kv",
  "ratio",
  "cellsSeries",
  "tireDiameterIn",
  "crr",
  "cda",
  "weightLb",
];

/**
 * The setup the data says a subset produces, computed here rather than read back from
 * the model. It starts from `planBuild`, because the tuning bike has to be the same bike
 * the build lab describes - two bases is how two labs end up disagreeing about one
 * machine. If `applyTune` and the tune table ever disagree about what "52T chainring"
 * means, the card the reader copies off the screen is wrong about a physical part.
 */
function expectSetup(ids) {
  const setup = { ...planBuild(TUNE_STOCK).setup };
  for (const id of ids) {
    const tune = TUNES.find((t) => t.id === id);
    if (!tune) {
      fail(`tune id "${id}" is not in the tune list`);
      continue;
    }
    for (const [axis, by] of Object.entries(tune.mult ?? {})) setup[axis] *= by;
    for (const [axis, to] of Object.entries(tune.set ?? {})) setup[axis] = to;
  }
  return setup;
}

/** Every condition the tuning lab claims to detect, re-derived from the raw tables. */
function expectIssues(ids, targetMph, setup) {
  const kit = motorKits.find((k) => k.id === TUNE_STOCK.motorId);
  const ctrl = controllers.find((c) => c.id === TUNE_STOCK.controllerId);
  const frame = frames.find((f) => f.id === TUNE_STOCK.frameId);
  const stock = expectSetup([]);
  const full = setup.cellsSeries * buildEstimates.cellFullVolts;
  const geared = Math.abs(setup.ratio / stock.ratio - 1) > 0.001;
  return {
    overvolt: full > ctrl.voltMax,
    wound: setup.cellsSeries < kit.sMin || setup.cellsSeries > kit.sMax,
    clearance: setup.tireDiameterIn > frame.maxTireIn + 0.01,
    /* A faster casing is the same rubber with less of it giving, which is the honest half of "grip". */
    harsh: setup.crr < stock.crr - 0.0001,
    rating: targetMph > TUNE_LIMITS.tireRatingMph,
    class: targetMph > TUNE_LIMITS.classTopMph,
    speedo: setup.tireDiameterIn > stock.tireDiameterIn + 0.01 || geared,
  };
}

let tuneSubsets = 0;
const tuneCounts = {};
const ids = TUNES.map((t) => t.id);

/* ---- the tune table itself, before any arithmetic ---- */

if (!ids.length) fail("tuning: the tune list is empty");
if (new Set(ids).size !== ids.length) fail("tuning: duplicate tune id");
if (ids.length > 12) fail(`tuning: ${ids.length} tunes is more than one screen of chips`);

for (const tune of TUNES) {
  for (const field of ["label", "does", "verdict", "source"]) {
    if (!tune[field] || typeof tune[field] !== "string") fail(`tunes/${tune.id}: no ${field} for the recipe card`);
  }
  if (!["ceiling", "pull", "unlock", "feel", "both"].includes(tune.buys)) fail(`tunes/${tune.id}: buys "${tune.buys}" is not one of ceiling/pull/unlock/feel/both`);
  const moved = [...Object.keys(tune.mult ?? {}), ...Object.keys(tune.set ?? {})];
  if (!moved.length) fail(`tunes/${tune.id}: changes no input, so it is a dead control`);
  for (const axis of moved) {
    if (!TUNE_AXES.includes(axis)) fail(`tunes/${tune.id}: "${axis}" is not an input the model reads`);
  }
  const probe = expectSetup([tune.id]);
  for (const axis of TUNE_AXES) {
    /* `crr` and `cda` are physical choices with no slider envelope to stay inside. */
    const range = SETUP_LIMITS[axis];
    if (!range) continue;
    if (probe[axis] < range[0] || probe[axis] > range[1]) {
      fail(`tunes/${tune.id}: ${axis}=${probe[axis]} is outside the slider range ${range[0]}-${range[1]}`);
    }
  }
  if (Math.abs(probe.ratio - expectSetup([]).ratio) < 0.0005 && Math.abs(probe.kv - expectSetup([]).kv) < 0.0005) {
    const only = moved.every((a) => a === "ratio" || a === "kv");
    if (only) fail(`tunes/${tune.id}: moves only ${moved.join(", ")} and by nothing`);
  }
}

/**
 * Pass four: the subsets a reader can reach, in the order they can reach them. Every tune is
 * applied alone as well, because a subset can hide a tune that does nothing behind another
 * tune that does.
 */
/*
 * The quiet baseline is asked for 24, not for the controller's own 25: the model eases assist out
 * over the last mile per hour rather than cutting it dead, so a bike limiter-set to 25 settles at
 * about 24.6. Asking the stock bike for the speed it cannot quite hold would make `reached` false
 * for a reason that has nothing to do with the lab, and this gate exists to catch the lab.
 */
const BASE = planTune([], 24);
if (BASE.steps.length) fail("tuning: no tunes applied but the ledger has steps");
if (BASE.issues.length) fail(`tuning: the stock bike raises ${BASE.issues.map((i) => i.kind).join(", ")} at its own limit`);
if (Math.abs(BASE.now.mph - BASE.base.mph) > 0.001) fail("tuning: the baseline moved itself");
if (!BASE.reached) fail(`tuning: the stock bike cannot reach a speed under its own limiter (${BASE.now.mph})`);
if (BASE.now.freeMph <= BASE.now.mph + 0.5) fail("tuning: the stock bike has no headroom under its own limiter, so the lab opens with nothing to chase");

/* The target cards must exist without a single tune applied - they are about the ask, not the bike. */
const loud = planTune([], 45);
for (const kind of loud.issues.map((i) => i.kind)) {
  if (kind !== "rating" && kind !== "class") fail(`tuning: an empty tune list raised "${kind}"`);
}
for (const kind of ["rating", "class"]) {
  if (!loud.issues.some((i) => i.kind === kind)) fail(`tuning: a 45 mph target did not raise the ${kind} card`);
}

const subsets = [];
for (let mask = 0; mask < 1 << ids.length; mask++) {
  const picked = ids.filter((_, i) => mask & (1 << i));
  if (picked.length <= 1 || picked.length >= ids.length - 1 || picked.length === 3) subsets.push(picked);
}

for (const picked of subsets) {
  for (const targetMph of picked.length <= 1 ? [20, 28, 45] : [35]) {
    tuneSubsets += 1;
    const plan = planTune(picked, targetMph);
    const tag = `${picked.join("+") || "stock"} @${targetMph}`;
    const setup = plan.setup;

    const bad = [
      ...nonFinite(setup, "setup"),
      ...nonFinite(plan.now, "now"),
      ...nonFinite(plan.base, "base"),
      ...plan.steps.flatMap((s) => nonFinite(s, s.id)),
    ];
    if (bad.length) {
      fail(`${tag}: non-finite ${bad.join(", ")}`);
      continue;
    }

    const wanted = expectSetup(picked);
    for (const axis of TUNE_AXES) {
      if (Math.abs(setup[axis] - wanted[axis]) > 0.0005) {
        fail(`${tag}: ${axis} is ${setup[axis]}, the tune table says ${wanted[axis]}`);
      }
    }

    /* The ledger has to add up: per-step deltas are the only story the reader is told. */
    if (plan.steps.length !== picked.length) fail(`${tag}: ${plan.steps.length} steps for ${picked.length} tunes`);
    const sum = plan.steps.reduce((n, s) => n + s.dMph, 0);
    if (Math.abs(sum - (plan.now.mph - plan.base.mph)) > 0.02) fail(`${tag}: mph deltas sum to ${sum}, the move was ${plan.now.mph - plan.base.mph}`);
    for (const [field, axis] of [
      ["dLaunch", "launchNm"],
      ["dFree", "freeMph"],
      ["dPull", "pullN"],
      ["dRange", "rangeMiles"],
    ]) {
      const acc = plan.steps.reduce((n, s) => n + s[field], 0);
      if (Math.abs(acc - (plan.now[axis] - plan.base[axis])) > 0.02) fail(`${tag}: ${axis} deltas do not telescope (${acc})`);
    }
    if (!(plan.now.launchNm > 0)) fail(`${tag}: no wheel torque at all`);
    if (!(plan.now.mph > 0)) fail(`${tag}: no top speed at all`);
    if (!(plan.now.pullN > 0)) fail(`${tag}: nothing left to push at the mid-range figure`);
    if (!(plan.now.rangeMiles > 0)) fail(`${tag}: no range at the speed it can hold`);
    if (plan.now.mph > plan.now.freeMph + 0.01) fail(`${tag}: limiter on but riding past the limiter-off ceiling`);
    if (plan.reached !== plan.now.mph >= targetMph - 0.05) fail(`${tag}: target verdict disagrees with the number`);

    const kinds = new Set(plan.issues.map((i) => i.kind));
    for (const kind of kinds) {
      tuneCounts[kind] = (tuneCounts[kind] ?? 0) + 1;
      const keys = TUNE_FIGURE_KEYS[kind];
      if (!keys) {
        fail(`${tag}: tuning issue "${kind}" has no entry in this gate - add it`);
        continue;
      }
      const missing = keys.filter((k) => !tuneIssueCopy[k]);
      if (missing.length) fail(`${tag}: tuning issue "${kind}" has no copy for ${missing.join(", ")}`);
    }
    for (const [kind, expected] of Object.entries(expectIssues(picked, targetMph, setup))) {
      if (expected && !kinds.has(kind)) fail(`${tag}: ${kind} card missing`);
      if (!expected && kinds.has(kind)) fail(`${tag}: ${kind} card fired wrongly`);
    }

    /*
     * The "this bought you nothing" card, re-derived from the plan's own figures so a threshold in
     * `tunes.ts` and a sentence in copy cannot drift apart. It is the only card whose condition is
     * a comparison the raw tables cannot answer: it needs the last step's gain, the target, and the
     * headroom the limiter still holds.
     */
    const last = plan.steps[plan.steps.length - 1];
    const headroom = plan.now.freeMph - plan.now.mph;
    const wantDead =
      !!last && last.dMph < TUNE_LIMITS.deadMph && targetMph - plan.now.mph > 0.05 && headroom > TUNE_LIMITS.deadMph;
    for (const [kind, expected] of [["nochange", wantDead]]) {
      if (expected && !kinds.has(kind)) fail(`${tag}: ${kind} card missing`);
      if (!expected && kinds.has(kind)) fail(`${tag}: ${kind} card fired wrongly`);
    }

    /* Turning a setting off is not a mechanical change, so it cannot move the ceiling. */
    for (const step of plan.steps) {
      const tune = TUNES.find((t) => t.id === step.id);
      if (tune.buys === "unlock" && Math.abs(step.dFree) > 0.01) {
        fail(`${tag}: "${tune.label}" is a setting, but it moved the ceiling ${step.dFree} mph`);
      }
    }
  }
}

/*
 * A card no combination can reach is worse than no card: it is a sentence in the copy the owner
 * can edit forever and a reader will never see, which is how the build lab once carried a
 * `starved` warning nothing could trigger. Every kind this gate knows about has to fire somewhere
 * in the sweep above.
 */
for (const kind of Object.keys(TUNE_FIGURE_KEYS)) {
  if (!tuneCounts[kind]) fail(`tuning: the "${kind}" card is unreachable in ${tuneSubsets} subsets`);
}

/*
 * Single-tune isolation: each one alone against the stock bike. This is where a tune's
 * `buys` label earns its keep - a chip that says "top speed" and moves only the pull is a
 * chip the reader will pay for and not notice.
 */
for (const tune of TUNES) {
  const solo = planTune([tune.id], 35);
  const alone = solo.steps[0];
  if (!alone) {
    fail(`tunes/${tune.id}: applying it alone produced no step`);
    continue;
  }
  if (tune.buys === "ceiling" && !(alone.dFree > 0.01)) {
    fail(`tunes/${tune.id}: labelled "ceiling" but moved it ${alone.dFree} mph`);
  }
  if (tune.buys === "pull" && !(alone.dLaunch > 0.01)) {
    fail(`tunes/${tune.id}: labelled "pull" but moved launch torque ${alone.dLaunch}`);
  }
  if (tune.buys === "unlock" && !(alone.dMph > 0.01 && Math.abs(alone.dFree) < 0.01)) {
    fail(`tunes/${tune.id}: labelled "unlock" - mph ${alone.dMph}, ceiling ${alone.dFree}`);
  }
  /*
   * "Feel" is the honest label for the two tunes that change neither the ceiling nor the
   * launch: more battery current only lifts the mid-range pull the stock limit was clipping,
   * and 25 lb only buys range. Both are real and both are the lesson, but a chip must not
   * claim a speed a rider would never measure - so the ceiling stays put and something the
   * rider does notice has to move.
   */
  if (tune.buys === "feel") {
    const noticed = solo.now.pullN > solo.base.pullN + 0.5 || alone.dRange > 0.05;
    if (!noticed) fail(`tunes/${tune.id}: labelled "feel" but nothing a rider notices changed`);
    if (Math.abs(alone.dFree) > 0.2) fail(`tunes/${tune.id}: labelled "feel" but moved the ceiling ${alone.dFree} mph`);
    if (alone.dLaunch > 0.05) fail(`tunes/${tune.id}: labelled "feel" but moved launch torque ${alone.dLaunch}`);
  }
  if (tune.buys === "both" && !(alone.dFree > 0.01 || alone.dLaunch > 0.01)) {
    fail(`tunes/${tune.id}: labelled "both" and moved neither figure`);
  }
  /* The lab's central lesson, asserted on the one tune that is supposed to teach it. */
  if (tune.mult?.ratio < 1 && !(alone.dLaunch < 0)) {
    fail(`tunes/${tune.id}: taller gearing did not cost wheel torque, so the tradeoff is missing`);
  }
  if (Math.abs(alone.dFree) < 0.001 && Math.abs(alone.dLaunch) < 0.001 && Math.abs(alone.dMph) < 0.001) {
    fail(`tunes/${tune.id}: does nothing at all`);
  }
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
  `  ${combos.toLocaleString("en-US")} build combinations · ${TUNES.length} tunes · ${tuneSubsets.toLocaleString("en-US")} tune subsets`,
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
