/**
 * Build-lab gate: `npm run builds:check`
 *
 * The lab now cross multiplies six part lists, which means it can be handed a
 * combination nobody has looked at. It fails on the two things that would actually
 * embarrass the page:
 *
 *   1. a non-finite number anywhere in the result - a NaN range tile is invisible
 *      in a screenshot and obvious to a reader, and
 *   2. a warning that did not fire when its condition was true (or fired when it
 *      was not), which is how a mismatched build would sit there looking fine.
 *
 * Two passes, because the pickers and the sliders are different axes: one walks the
 * part lists, the other walks speed, effort and weight at fixed parts.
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
  const [builds, model, copy, packs] = await Promise.all([
    server.ssrLoadModule("/src/data/builds.ts"),
    server.ssrLoadModule("/src/lib/buildModel.ts"),
    server.ssrLoadModule("/src/data/copy.ts"),
    server.ssrLoadModule("/src/data/packs.ts"),
  ]);
  mods = { builds, model, copy, packs };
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
  const maxVolts = Math.round(choices.series * buildEstimates.cellFullVolts);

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

console.log("");
console.log(
  `  ${combos.toLocaleString("en-US")} build combinations · ${motorKits.length} motors · ${controllers.length} controllers · ${wheelChoices.length} tires · ${frames.length} frames · ${suspensions.length} forks`,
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
  console.log("\n  build lab has problems\n");
  process.exit(1);
}
console.log("  build lab OK\n");
