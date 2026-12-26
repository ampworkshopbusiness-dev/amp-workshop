import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  bikeColors,
  controllers,
  DEFAULT_BIKE_COLOR_ID,
  DEFAULT_TREAD_ID,
  frames,
  motorKits,
  sprocketChoices,
  stockSprocket,
  stockSprocketId,
  suspensions,
  tireTreads,
  treadOf,
  treadScores,
  wheelChoices,
  buildEstimates,
  batteryPacks,
} from "../../data/builds";
import { MemberBar, MemberLock } from "../money/MemberBar";
import { copy } from "../../data/copy";
import { useLabField } from "../../lib/customer";
import { fx } from "../../lib/fx";
import { packOf } from "../../data/packs";
import { allPacks, planBuild, stockControllerOf, BUILD_DEFAULTS, type BuildIssue, type BuildChoices } from "../../lib/buildModel";
import { Slider, Tiles } from "./LabControls";
import { useEntitlement } from "../money/PremiumGate";
import { rich } from "../ui/Rich";
import { Prose } from "../ui/Prose";
import { ThrottleSticker } from "./ThrottleSticker";
import type { EMotoHighlight } from "../labs/EMoto3D";
import { Bays, PartCards, Vitals, type Bay } from "../garage/Bays";
import { LabAbout } from "../garage/LabAbout";
import { PeekBox, peekProps } from "../garage/PeekBox";
import { useStage } from "../garage/stage";
import type { BikeSpot } from "../labs/bikeSpots";
import { usdRangeText, usdSumText } from "../../lib/priceRange";
import { FEATURES } from "../../config/features";
import { PartCompare, PartDetails } from "./PartSelect";
import { rideableChoices, slotKey, slotLabel, useSavedBuildSlots } from "../../lib/savedBuild";
import { decodeBuild, encodeBuild } from "../../lib/buildShare";
import {
  batteryCases,
  brakeSets,
  valvings,
  COSMETIC_KEYS,
  COSMETIC_LISTS,
  forkPlates,
  headlights,
  lensColors,
  plateDesigns,
  resolveCosmetics,
  seatCovers,
  type Cosmetics,
  frameFinishes,
  looksSetups,
  rearShocks,
  rimColors,
  skins,
  spokeColors,
  wheelFinishes,
} from "../../data/cosmetics";
import type { Rank } from "../../config/junkyard";
import { COIN_FRAMES } from "../../config/coins";
import { chassisItem, chassisList, chassisOf } from "../../data/chassis";
import { rarityByCost, rarityOf, rarityOfPart } from "../../data/rarity";
import { Rarity } from "../ui/Rarity";
import { SkinShop } from "./SkinShop";
import { isMythic, partGoal } from "../../config/parts";
import { mythicControllers, mythicMotors, mythicPacks } from "../../data/mythics";
import { useRideStats } from "../../lib/rideStats";
import { controllerName, motorName, oneEach, packName } from "../../lib/partLabels";
import { batteryPart, controllerPart, motorPart, goalsDone, ownsFrame, ownsPart, ownsSkin, unlockFrame, useWallet } from "../../lib/wallet";

const VOLT = "var(--volt)";
const WARN = "var(--warn)";
const DANGER = "var(--danger)";
const BLUE = "var(--info)";

const RideYourSetup = lazy(() => import("../../ride/RideYourSetup"));

const p = copy.labs.build.panel;
const g = copy.labs.garage;
/** Set once the rider has opened a setting from the bike, so the tip stops showing. */
const TIP_KEY = "amp.garage.tapped";
/** Where the camera goes when a part's panel opens. */
const BAY_LOOK: Record<string, EMotoHighlight> = { motor: "motor", controller: "controller", battery: "battery", wheels: "wheels", suspension: "suspension" };
/* The long current explanation from the limits lab: battery current vs phase current. */
const limitPanel = copy.labs.limits.panel;

/**
 * The build lab: a parts list in, a range and a bill out.
 *
 * It is deliberately not a shop. There is no cart and no stock, because the honest
 * version of "what would this cost" is a dated street price and a warning that shipping
 * and sales move it. What the page *can* do credibly is show the relationships: that
 * assist level swings range more than any part on the list, that cruising faster buys
 * you nothing but air resistance, and that a kit wound for 48V is not a 96V kit.
 */
/**
 * A row of finishes to tap. Free ones are plain buttons; members-only ones wear the gold
 * lock and open the membership page, so nothing on the list is a dead end.
 */
/** Finishes first, then the bolt-on parts. */
const LOOK_ORDER: (keyof Cosmetics)[] = [
  "frameFinishId", "wheelFinishId", "rimColorId", "spokeColorId",
  "frontFenderColorId", "rearFenderColorId", "panelColorId", "barColorId", "gripColorId", "pegColorId", "sprocketColorId", "chainColorId",
  "lightId", "lensId", "plateId", "plateDesignId", "seatId", "caseId",
];

/**
 * One row of the Looks tab: closed, it shows what is on the bike; tapped, it drops its choices.
 * They share a name, so the browser closes one when another opens.
 */
function LookPick({
  kind,
  label,
  hint,
  items,
  value,
  unlocked,
  onPick,
  field,
  trying,
  onTry,
}: {
  /** Which rarity list these belong to. */
  kind: string;
  label: string;
  hint?: string;
  items: { id: string; label: string; member?: boolean; color?: number }[];
  value: string;
  unlocked: boolean;
  onPick: (id: string) => void;
  /** The build choice this row sets. */
  field?: string;
  /** A members-only option being looked at without a membership. */
  trying?: string;
  onTry?: (id: string) => void;
}) {
  const t = copy.labs.build.panel.preview;
  const now = items.find((o) => o.id === value);
  const dot = (color: number | undefined) =>
    color === undefined ? null : <i className="look-dot" style={{ background: `#${color.toString(16).padStart(6, "0")}` }} aria-hidden="true" />;
  return (
    <details className="look-drop" name="looks" data-field={field}>
      <summary {...(now ? peekProps(kind, now.id, now.label, now.color) : null)}>
        <span className="look-drop-label">{label}</span>
        <span className="look-drop-value">
          {dot(now?.color)}
          <span>{now?.label ?? copy.labs.build.panel.looks.custom}</span>
          {now ? <Rarity tier={rarityOf(kind, now.id)} /> : null}
        </span>
      </summary>
      <div className="look-drop-list">
        {hint ? <p className="look-pick-hint">{hint}</p> : null}
        {items.map((o) =>
          o.member && !unlocked ? (
            <div key={o.id} className="look-locked">
              <button type="button" className="look-opt is-member" aria-pressed={trying === o.id} onClick={() => onTry?.(o.id)} {...peekProps(kind, o.id, o.label, o.color)}>
                {dot(o.color)}
                <span>{o.label}</span>
                <Rarity tier={rarityOf(kind, o.id)} />
                <em>{trying === o.id ? t.on : t.cta}</em>
              </button>
              <Link to="/passes" className="look-key" title={copy.labs.build.panel.looks.unlockOne} aria-label={`${o.label}: ${copy.labs.build.panel.looks.unlockOne}`}>
                <MemberLock size={15} />
              </Link>
            </div>
          ) : (
            <button key={o.id} type="button" className="look-opt" aria-pressed={o.id === value} onClick={() => onPick(o.id)} {...peekProps(kind, o.id, o.label, o.color)}>
              {dot(o.color)}
              <span>{o.label}</span>
              <Rarity tier={rarityOf(kind, o.id)} />
            </button>
          ),
        )}
      </div>
    </details>
  );
}

function Pick({
  label,
  items,
  value,
  onPick,
  spec,
  rows,
  note,
  hint,
  details,
  field,
  peek,
}: {
  label: string;
  items: { id: string; label: string; priceUsd?: number; disabled?: boolean; tier?: Rank; locked?: boolean }[];
  value: string;
  onPick: (id: string) => void;
  spec?: string;
  rows?: { label: string; value: string }[];
  note?: string;
  hint?: string;
  details?: ReactNode;
  field?: string;
  peek?: string;
}) {
  const hasMore = !!(note || hint || details);
  return (
    <PartCards
      label={label}
      value={value}
      onPick={onPick}
      field={field}
      peek={peek}
      items={items.map((i) => ({ ...i, price: i.priceUsd !== undefined ? usdRangeText(i.priceUsd) : undefined }))}
      note={
        hasMore ? (
          <>
            {note ? <span className="lab-itemnote">{rich(note)}</span> : null}
            {hint ? <span className="lab-slider-hint">{hint}</span> : null}
            {details}
          </>
        ) : null
      }
    >
      {rows && rows.length > 0 ? <PartCompare rows={rows} /> : null}
      {spec && <span className="lab-spec">{spec}</span>}
    </PartCards>
  );
}

/**
 * Shown under a part the rider has not unlocked. The numbers on the page still use it: only
 * the ride swaps it for a starter part.
 */
function PartLock({ part }: { part: string }) {
  const t = p.unlock;
  const wallet = useWallet();
  const done = goalsDone(useRideStats());
  if (ownsPart(wallet, part)) return null;
  if (isMythic(part))
    return (
      <div className="part-lock">
        <p>{t.mythic}</p>
        <Link className="btn btn-ghost" to="/labs?lab=builder">
          {t.mythicCta}
        </Link>
      </div>
    );
  const goal = partGoal(part);
  return (
    <div className="part-lock">
      <p>{t.note}</p>
      <div className="part-lock-bar" role="progressbar" aria-label={t.progress} aria-valuemin={0} aria-valuemax={goal} aria-valuenow={done}>
        <i style={{ width: `${(100 * done) / goal}%` }} />
      </div>
      <p>
        <b>
          {done}/{goal}
        </b>{" "}
        {t.goals}
      </p>
    </div>
  );
}

/** The coin price of a frame, under its card. Trying one on in the garage is free. */
function FrameLock({ id }: { id: string }) {
  const t = p.chassis;
  const wallet = useWallet();
  const [short, setShort] = useState(0);
  const item = chassisItem(id);
  if (ownsFrame(wallet, item)) return null;
  const price = COIN_FRAMES[item];
  return (
    <div className="part-lock">
      <p>{t.locked}</p>
      <button
        type="button"
        className="btn"
        onClick={() => {
          if (unlockFrame(item)) fx("partOn");
          else setShort(price - wallet.earned);
        }}
      >
        {t.unlockBefore}
        {price.toLocaleString("en-US")}
        {t.unlockAfter}
      </button>
      <p role="status">{short > 0 ? `${t.shortBefore}${short.toLocaleString("en-US")}${t.shortAfter}` : `${t.haveBefore}${wallet.earned.toLocaleString("en-US")}${t.haveAfter}`}</p>
    </div>
  );
}

/**
 * One card, one problem.
 *
 * The model reports a kind and the numbers behind it; every word here comes from
 * `copy.labs.build.panel.issues`. That split is the whole reason a warning can be
 * reworded from a phone: the check that fires lives in the maths, the sentence it
 * produces lives with the rest of the page's prose. Numbers go in `figures` rather
 * than inside the sentence, so a reworded warning cannot accidentally drop the
 * measurement that justifies it.
 */
function issueText(issue: BuildIssue): { lead: string; body: string; figures: string } {
  const s = p.issues;
  const n = issue.numbers;
  switch (issue.kind) {
    case "voltage":
      return {
        lead: s.voltageLead,
        body: s.voltageBody,
        figures: `${s.voltageFig} ${n[0] === n[1] ? n[0] : `${n[0]}–${n[1]}`}V · ${s.voltageFig2} ${n[2]}V`,
      };
    case "overvoltage":
      return {
        lead: s.overvoltageLead,
        body: s.overvoltageBody,
        figures: `${s.overvoltageFig} ${n[0]}V · ${s.overvoltageFig2} ${n[1]}V`,
      };
    case "tire":
      return { lead: s.tireLead, body: s.tireBody, figures: `${s.tireFig} ${n[0]}" · ${s.tireFig2} ${n[1]}"` };
    case "hot":
      return {
        lead: s.hotLead,
        body: s.hotBody,
        figures: `${s.hotFig} ${n[0].toLocaleString("en-US")} W · ${s.hotFig2} ${n[1].toLocaleString("en-US")} W`,
      };
    case "light":
      return {
        lead: s.lightLead,
        body: s.lightBody,
        figures: `${s.lightFig} ${n[0]} lb · ${s.lightFig2} ${n[1]} lb`,
      };
    case "starved":
      return {
        lead: s.starvedLead,
        body: s.starvedBody,
        figures: `${s.starvedFig} ${Math.round(n[0])}A · ${s.starvedFig2} ${Math.round(n[1])}A`,
      };
    case "clamped":
      return {
        lead: s.clampedLead,
        body: s.clampedBody,
        figures: `${s.clampedFig} ${Math.round(n[0])} mph · ${s.clampedFig2} ${n[1].toFixed(1)} mph`,
      };
    case "rough":
      return { lead: s.roughLead, body: s.roughBody, figures: `${s.roughFig} ${n[1]} mph` };
  }
}

export function BuildLab() {
  const savedSlots = useSavedBuildSlots();
  const { unlocked, loading: checkingMember } = useEntitlement();
  const [rigHighlight, setRigHighlight] = useState<EMotoHighlight>(null);
  /* The ride always launches the exact choices object on screen; a saved slot launches its
     own snapshot, so picking Build 2 never loads whichever build was edited last. */
  const [ridingChoices, setRidingChoices] = useState<BuildChoices | null>(null);
  const [, setSlot1] = useLabField("buildSaved", "slot1", "");
  const [, setSlot2] = useLabField("buildSaved", "slot2", "");
  const [, setSlot3] = useLabField("buildSaved", "slot3", "");
  const [, setSlot4] = useLabField("buildSaved", "slot4", "");
  const slotSetters = [setSlot1, setSlot2, setSlot3, setSlot4];
  const [motorId, setMotorId] = useLabField("build", "motorId", BUILD_DEFAULTS.motorId);
  const [controllerId, setControllerId] = useLabField("build", "controllerId", BUILD_DEFAULTS.controllerId);
  const [wheelId, setWheelId] = useLabField("build", "wheelId", BUILD_DEFAULTS.wheelId);
  const [frontWheelId, setFrontWheelId] = useLabField("build", "frontWheelId", BUILD_DEFAULTS.frontWheelId ?? "");
  const [frameId, setFrameId] = useLabField("build", "frameId", "dirt");
  const [chassisId, setChassisId] = useLabField<string>("build", "chassisId", chassisList[0].id);
  const [treadId, setTreadId] = useLabField("build", "treadId", DEFAULT_TREAD_ID);
  const [colorId, setColorId] = useLabField("build", "colorId", DEFAULT_BIKE_COLOR_ID);
  /* Looks-only parts. Stored one field each, like every other pick. */
  const [lightId, setLightId] = useLabField("build", "lightId", headlights[0].id);
  const [lensId, setLensId] = useLabField("build", "lensId", lensColors[0].id);
  const [plateId, setPlateId] = useLabField("build", "plateId", forkPlates[0].id);
  const [plateDesignId, setPlateDesignId] = useLabField("build", "plateDesignId", plateDesigns[0].id);
  const [seatId, setSeatId] = useLabField("build", "seatId", seatCovers[0].id);
  const [caseId, setCaseId] = useLabField("build", "caseId", batteryCases[0].id);
  const [brakeId, setBrakeId] = useLabField("build", "brakeId", brakeSets[0].id);
  const [valvingId, setValvingId] = useLabField("build", "valvingId", valvings[0].id);
  const [skinId, setSkinId] = useLabField("build", "skinId", "");
  const [frameFinishId, setFrameFinishId] = useLabField("build", "frameFinishId", frameFinishes[0].id);
  const [wheelFinishId, setWheelFinishId] = useLabField("build", "wheelFinishId", wheelFinishes[0].id);
  const [rimColorId, setRimColorId] = useLabField("build", "rimColorId", rimColors[0].id);
  const [spokeColorId, setSpokeColorId] = useLabField("build", "spokeColorId", spokeColors[0].id);
  const [rearShockId, setRearShockId] = useLabField("build", "rearShockId", rearShocks[0].id);
  const [sprocketColorId, setSprocketColorId] = useLabField("build", "sprocketColorId", COSMETIC_LISTS.sprocketColorId[0].id);
  const [chainColorId, setChainColorId] = useLabField("build", "chainColorId", COSMETIC_LISTS.chainColorId[0].id);
  const [barColorId, setBarColorId] = useLabField("build", "barColorId", COSMETIC_LISTS.barColorId[0].id);
  const [gripColorId, setGripColorId] = useLabField("build", "gripColorId", COSMETIC_LISTS.gripColorId[0].id);
  const [frontFenderColorId, setFrontFenderColorId] = useLabField("build", "frontFenderColorId", COSMETIC_LISTS.frontFenderColorId[0].id);
  const [rearFenderColorId, setRearFenderColorId] = useLabField("build", "rearFenderColorId", COSMETIC_LISTS.rearFenderColorId[0].id);
  const [panelColorId, setPanelColorId] = useLabField("build", "panelColorId", COSMETIC_LISTS.panelColorId[0].id);
  const [pegColorId, setPegColorId] = useLabField("build", "pegColorId", COSMETIC_LISTS.pegColorId[0].id);
  const wallet = useWallet();
  const skinEff = ownsSkin(wallet, skinId) ? skinId : "";
  const setLook: Record<keyof Cosmetics, (id: string) => void> = {
    lightId: setLightId,
    lensId: setLensId,
    plateId: setPlateId,
    plateDesignId: setPlateDesignId,
    seatId: setSeatId,
    caseId: setCaseId,
    brakeId: setBrakeId,
    valvingId: setValvingId,
    frameFinishId: setFrameFinishId,
    wheelFinishId: setWheelFinishId,
    rimColorId: setRimColorId,
    spokeColorId: setSpokeColorId,
    rearShockId: setRearShockId,
    sprocketColorId: setSprocketColorId,
    chainColorId: setChainColorId,
    barColorId: setBarColorId,
    gripColorId: setGripColorId,
    frontFenderColorId: setFrontFenderColorId,
    rearFenderColorId: setRearFenderColorId,
    panelColorId: setPanelColorId,
    pegColorId: setPegColorId,
  };
  const looks = useMemo(
    () => resolveCosmetics({ lightId, lensId, plateId, plateDesignId, seatId, caseId, brakeId, valvingId, frameFinishId, wheelFinishId, rimColorId, spokeColorId, rearShockId, sprocketColorId, chainColorId, barColorId, gripColorId, frontFenderColorId, rearFenderColorId, panelColorId, pegColorId }, unlocked),
    [lightId, lensId, plateId, plateDesignId, seatId, caseId, brakeId, valvingId, frameFinishId, wheelFinishId, rimColorId, spokeColorId, rearShockId, sprocketColorId, chainColorId, barColorId, gripColorId, frontFenderColorId, rearFenderColorId, panelColorId, pegColorId, unlocked],
  );
  const [suspId, setSuspId] = useLabField("build", "suspId", BUILD_DEFAULTS.suspId);
  const [sprocketId, setSprocketId] = useLabField("build", "sprocketId", BUILD_DEFAULTS.sprocketId ?? "");
  const [series, setSeries] = useLabField("build", "series", BUILD_DEFAULTS.series);
  const [ampHours, setAmpHours] = useLabField("build", "ampHours", BUILD_DEFAULTS.ampHours);
  const [batteryId, setBatteryId] = useLabField("build", "batteryId", BUILD_DEFAULTS.batteryId ?? "");
  const [fansOn, setFansOn] = useLabField("build", "fans", 0);
  const [cruiseMph, setCruiseMph] = useLabField("build", "cruiseMph", BUILD_DEFAULTS.cruiseMph);
  const [weightLb, setWeightLb] = useLabField("build", "weightLb", BUILD_DEFAULTS.weightLb);
  const [budgetUsd, setBudgetUsd] = useLabField("build", "budgetUsd", BUILD_DEFAULTS.budgetUsd);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<"" | "copied" | "failed">("");
  const [sharedLoaded, setSharedLoaded] = useState(false);
  const shareInputRef = useRef<HTMLInputElement | null>(null);

  /* A build link carries every part choice in its query string. Opening one fills the lab
     with that build, the same way a saved slot does, and never overwrites the saved slots. */
  useEffect(() => {
    const shared = decodeBuild(new URLSearchParams(window.location.search).get("b"));
    if (!shared) return;
    setMotorId(shared.motorId);
    setControllerId(shared.controllerId);
    setWheelId(shared.wheelId);
    setFrontWheelId(shared.frontWheelId ?? "");
    setSuspId(shared.suspId);
    setSprocketId(shared.sprocketId ?? "");
    setBatteryId(shared.batteryId ?? "");
    setTreadId(shared.treadId);
    setColorId(shared.colorId);
    setChassisId(shared.chassisId);
    for (const k of COSMETIC_KEYS) setLook[k](shared[k]);
    setSeries(shared.series);
    setAmpHours(shared.ampHours);
    setCruiseMph(shared.cruiseMph);
    setWeightLb(shared.weightLb);
    setBudgetUsd(shared.budgetUsd);
    setSharedLoaded(true);
    // Run once on open: the link describes the build the page was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /* Back from the course's Google sign-in: reopen the ride with the build that was left here. */
  useEffect(() => {
    if (checkingMember) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("ride") !== "course") return;
    url.searchParams.delete("ride");
    window.history.replaceState(window.history.state, "", url);
    setRidingChoices(rideableChoices(choices, wallet));
    // Runs once, when the membership answer (which decides the finishes) is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkingMember]);

  useEffect(() => {
    if (!shareOpen) return;
    shareInputRef.current?.focus();
    const onShareKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeShare();
    };
    window.addEventListener("keydown", onShareKey);
    return () => window.removeEventListener("keydown", onShareKey);
  }, [shareOpen]);

  /* Frame colour is a member entitlement: non-members see a locked state and the bike
     renders and saves with the default finish. Frame paint stays separate from the
     component brand finishes, which follow the hardware. */
  const colorEff = unlocked ? colorId : DEFAULT_BIKE_COLOR_ID;
  /* An old save may still name a retired frame. Show the notice and use the dirt frame;
     the stored record is left as it was until the rider saves. */
  const retiredFrame = frameId !== "dirt" ? frames.find((f) => f.id === frameId) : null;

  /* One exact BuildChoices object feeds the plan, the 3D preview and the ride. */
  const choices = useMemo<BuildChoices>(
    () => ({
      motorId,
      controllerId,
      wheelId,
      frontWheelId: frontWheelId || null,
      frameId: "dirt",
      suspId,
      sprocketId: sprocketId || null,
      batteryId: batteryId || null,
      treadId,
      colorId: colorEff,
      series,
      ampHours,
      cruiseMph,
      weightLb,
      budgetUsd,
      skinId: skinEff,
      chassisId: chassisOf(chassisId).id,
      ...looks,
    }),
    [motorId, controllerId, wheelId, frontWheelId, suspId, sprocketId, batteryId, treadId, colorEff, looks, skinEff, chassisId, series, ampHours, cruiseMph, weightLb, budgetUsd],
  );
  /* Looks the rider has not unlocked, put on the bike to look at. They live only on the bike in
     front of you: never in the saved build, the share link or the ride. */
  const [tryOn, setTryOn] = useState<Partial<BuildChoices>>({});
  const tryLook = (key: keyof BuildChoices, id: string) => {
    setRigHighlight(null);
    setTryOn((was) => {
      const { [key]: now, ...rest } = was;
      return now === id ? rest : { ...rest, [key]: id };
    });
  };
  const dropTry = (key: keyof BuildChoices) => setTryOn(({ [key]: _, ...rest }) => rest);
  const shown = useMemo<BuildChoices>(() => {
    const out = { ...choices, ...tryOn };
    /* A skin covers the paint, so looking at paint takes the skin off. */
    if ((tryOn.colorId || tryOn.frameFinishId) && !tryOn.skinId) out.skinId = "";
    return out;
  }, [choices, tryOn]);
  const tryNames = [
    tryOn.skinId && skins.find((o) => o.id === tryOn.skinId)?.label,
    tryOn.colorId && bikeColors.find((o) => o.id === tryOn.colorId)?.label,
    ...COSMETIC_KEYS.map((k) => tryOn[k] && COSMETIC_LISTS[k].find((o) => o.id === tryOn[k])?.label),
  ].filter((n): n is string => !!n);
  const plan = useMemo(() => planBuild(choices), [choices]);
  const rideable = useMemo(() => rideableChoices(choices, wallet), [choices, unlocked, wallet]);

  const kit = plan.kit;
  const ctrl = plan.ctrl;
  const cr = plan.cruise;
  /** Battery lines: the pack sized by hand first, then every listed size the shop knows. */
  const sized = { series: batteryId ? BUILD_DEFAULTS.series : series, ampHours: batteryId ? BUILD_DEFAULTS.ampHours : ampHours };
  const packLabelOf = (b: { series: number; ampHours: number }) => packName(packOf(b.series).size.volts, b.ampHours);
  const packItems = [
    { id: "", label: packLabelOf(sized), tier: rarityOfPart(batteryPart(sized.series)), locked: !ownsPart(wallet, batteryPart(sized.series)) },
    ...[...oneEach([...batteryPacks].sort((a, b) => a.series - b.series || a.ampHours - b.ampHours), packLabelOf, batteryId), ...mythicPacks].map((b) => ({
      id: b.id,
      label: packLabelOf(b),
      tier: rarityOfPart(batteryPart(b.series)),
      locked: !ownsPart(wallet, batteryPart(b.series)),
      priceUsd: b.priceUsd || undefined,
      disabled: b.series * buildEstimates.cellFullVolts > ctrl.voltMax + 0.05,
    })),
  ];
  const pickBattery = (id: string) => {
    const b = allPacks.find((x) => x.id === id) ?? sized;
    setBatteryId(id);
    setSeries(b.series);
    setAmpHours(b.ampHours);
    setRigHighlight("battery");
  };

  const reset = () => {
    setTryOn({});
    setMotorId(BUILD_DEFAULTS.motorId);
    setControllerId(BUILD_DEFAULTS.controllerId);
    setWheelId(BUILD_DEFAULTS.wheelId);
    setFrontWheelId(BUILD_DEFAULTS.frontWheelId ?? "");
    setFrameId("dirt");
    setChassisId(chassisList[0].id);
    setTreadId(DEFAULT_TREAD_ID);
    setColorId(DEFAULT_BIKE_COLOR_ID);
    for (const k of COSMETIC_KEYS) setLook[k](COSMETIC_LISTS[k][0].id);
    setSuspId(BUILD_DEFAULTS.suspId);
    setSprocketId(BUILD_DEFAULTS.sprocketId ?? "");
    setSeries(BUILD_DEFAULTS.series);
    setAmpHours(BUILD_DEFAULTS.ampHours);
    setBatteryId(BUILD_DEFAULTS.batteryId ?? "");
    setFansOn(0);
    setCruiseMph(BUILD_DEFAULTS.cruiseMph);
    setWeightLb(BUILD_DEFAULTS.weightLb);
    setBudgetUsd(BUILD_DEFAULTS.budgetUsd);
  };

  /**
   * Picking a motor also picks the box it arrives with, when there is one.
   *
   * A mid-drive's controller is not a separate purchase, so leaving a 140A e-moto box
   * selected after a switch to a TSDZ2 would be modelling a bike nobody can buy. A bare
   * hub keeps whatever is already chosen: there the controller genuinely is a decision.
   */
  const pickMotor = (id: string) => {
    setMotorId(id);
    setRigHighlight("motor");
    const stock = stockControllerOf(id);
    if (stock) setControllerId(stock);
  };

  /** The one sentence that says what the page is for, built out of editable fragments. */
  const reason =
    plan.top.limitReason === "limiter"
      ? `${p.reasonLimiterBefore}${ctrl.limiterMph}${p.reasonLimiterTail}`
      : plan.top.limitReason === "voltage"
        ? p.reasonVoltage
        : plan.top.limitReason === "power"
          ? p.reasonPower
          : p.reasonTorque;

  const verdict = (
    <>
      <b>{p.verdictLead}</b>
      {motorName(kit)} {p.verdictF1}
      <b>{cr.whPerMile.toFixed(1)} {p.whMiUnit}</b> {p.verdictF2}
      <b>{cr.mph.toFixed(0)}</b> {p.verdictF3}
      <b>{Math.round(plan.pack.usableWh)} Wh</b> {p.verdictF4}
      <b>{Math.round(cr.rangeMiles)}</b> {p.verdictF5}
      <b>{cr.hours.toFixed(1)}</b> {p.verdictF6}
      <b>{plan.top.topMph.toFixed(1)}</b>
      {p.verdictTail} {rich(reason)}
    </>
  );

  const saveCurrentBuild = () => {
    /* Fill the first free slot; when all four are taken, replace the oldest snapshot. */
    let id = "";
    for (let i = 0; i < 4; i++) {
      const key = slotKey(i);
      if (!savedSlots.some((s) => s.slot === key)) {
        id = key;
        break;
      }
    }
    if (!id) id = [...savedSlots].sort((a, b) => a.savedAt - b.savedAt)[0]?.slot ?? slotKey(0);
    const index = Number(id.replace("slot", "")) - 1;
    slotSetters[index]?.(JSON.stringify({ at: Date.now(), choices }));
  };
  const deleteSlot = (slot: string) => {
    const index = Number(slot.replace("slot", "")) - 1;
    slotSetters[index]?.("");
  };
  const shareUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return window.location.origin + "/labs/?lab=build&b=" + encodeBuild(choices);
  }, [choices]);
  const closeShare = () => {
    setShareOpen(false);
    setShareStatus("");
  };
  const copyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareStatus("copied");
    } catch {
      const field = shareInputRef.current;
      if (field) {
        field.focus();
        field.select();
      }
      let ok = false;
      try {
        ok = document.execCommand("copy");
      } catch {
        ok = false;
      }
      setShareStatus(ok ? "copied" : "failed");
    }
  };
  const nativeShare = async () => {
    try {
      await navigator.share({ title: document.title, url: shareUrl });
    } catch {
      /* the reader closed the share sheet */
    }
  };
  const canNativeShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const [throttle] = useLabField("build", "throttle", 0);
  const [bay, setBay] = useState(() => (new URLSearchParams(window.location.search).get("coins") ? "skins" : "motor"));
  const openBay = (id: string) => {
    setBay(id);
    setRigHighlight(BAY_LOOK[id] ?? null);
  };
  /* A double-tap on the bike opens the setting for that piece, and lights it up. */
  const [spot, setSpot] = useState<(BikeSpot & { n: number }) | null>(null);
  const [tipOn, setTipOn] = useState(false);
  useEffect(() => {
    try {
      setTipOn(localStorage.getItem(TIP_KEY) !== "1");
    } catch {
      setTipOn(true);
    }
  }, []);
  const openSpot = (hit: BikeSpot) => {
    /* A hub motor has no swappable sprocket, so its color is the setting to show. */
    const to = hit.field === "sprocketId" && kit.kind !== "mid" ? { bay: "looks", field: "sprocketColorId" } : hit;
    fx("slide");
    setBay(to.bay);
    setSpot((was) => ({ ...to, n: (was?.n ?? 0) + 1 }));
    setTipOn(false);
    try {
      localStorage.setItem(TIP_KEY, "1");
    } catch {
      /* Private mode: the tip shows again next time. */
    }
  };
  useEffect(() => {
    if (!spot) return;
    const panel = document.querySelector(".gar-panel");
    const row = panel?.querySelector<HTMLElement>(`[data-field="${spot.field}"]`) ?? null;
    if (!panel || !row) return;
    if (row instanceof HTMLDetailsElement) row.open = true;
    row.removeAttribute("data-spot");
    void row.offsetWidth;
    row.setAttribute("data-spot", "on");
    const top = panel.scrollTop + row.getBoundingClientRect().top - panel.getBoundingClientRect().top;
    panel.scrollTo({ top: Math.max(0, top - 64), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    row.querySelector<HTMLElement>("summary, button")?.focus({ preventScroll: true });
    const id = window.setTimeout(() => row.removeAttribute("data-spot"), 2000);
    return () => window.clearTimeout(id);
  }, [spot]);
  const serious = plan.issues.filter((i) => i.kind !== "light" && i.kind !== "clamped" && i.kind !== "rough");

  useStage({
    highlight: rigHighlight,
    spin: Number(throttle) || 0,
    label: p.rigLabel,
    choices: shown,
    onSpot: openSpot,
    mods: { cooling: fansOn > 0 ? 1 : 0 },
    onSettled: () => setRigHighlight(null),
  });

  const bays: Bay[] = [
    {
      id: "frame",
      icon: "frame",
      label: g.bays.frame,
      value: chassisOf(chassisId).label,
      body: (
        <>
          <Pick
            label={p.chassis.label}
            field="chassisId"
            peek="chassisId"
            items={chassisList.map((c) => ({ id: c.id, label: c.label, tier: rarityOf("chassisId", c.id), locked: !ownsFrame(wallet, chassisItem(c.id)) }))}
            value={chassisOf(chassisId).id}
            onPick={(id) => {
              setChassisId(id);
              setRigHighlight(null);
            }}
            rows={[
              { label: p.chassis.good, value: chassisOf(chassisId).good },
              { label: p.chassis.weak, value: chassisOf(chassisId).weak },
            ]}
            spec={chassisOf(chassisId).note}
            hint={p.chassis.hint}
          />
          <FrameLock key={chassisId} id={chassisOf(chassisId).id} />
        </>
      ),
    },
    {
      id: "motor",
      icon: "motor",
      label: g.bays.motor,
      value: motorName(kit),
      body: (
        <>
          <Pick
              label={p.pickers.motor}
              field="motorId"
              items={[...oneEach([...motorKits].sort((a, b) => a.watts - b.watts), motorName, motorId, BUILD_DEFAULTS.motorId), ...mythicMotors].map((k) => ({ id: k.id, label: motorName(k), priceUsd: k.priceUsd || undefined, tier: rarityOfPart(motorPart(k)), locked: !ownsPart(wallet, motorPart(k)) }))}
              value={motorId}
              onPick={pickMotor}
              rows={[
                { label: "Watts", value: `${kit.watts.toLocaleString("en-US")}W` },
                { label: "KV", value: `${kit.kv} kv` },
                { label: "Added weight", value: `${kit.addedWeightLb} lb` },
                { label: "Wound for", value: `${packOf(kit.sMin).size.volts}–${packOf(kit.sMax).size.volts}${p.motorWoundTail}` },
              ]}
              hint={p.kitHint}
            />
          <PartLock key={motorPart(kit)} part={motorPart(kit)} />
        </>
      ),
    },
    {
      id: "controller",
      icon: "controller",
      label: g.bays.controller,
      value: controllerName(ctrl),
      body: (
        <>
          <Pick
              label={p.pickers.controller}
              field="controllerId"
              items={[...oneEach([...controllers].sort((a, b) => a.batteryAmps - b.batteryAmps || a.phaseAmps - b.phaseAmps), controllerName, controllerId, BUILD_DEFAULTS.controllerId), ...mythicControllers].map((c) => ({ id: c.id, label: controllerName(c), priceUsd: c.priceUsd || undefined, tier: rarityOfPart(controllerPart(c)), locked: !ownsPart(wallet, controllerPart(c)) }))}
              value={controllerId}
              onPick={(id) => {
                setControllerId(id);
                setRigHighlight("controller");
              }}
              rows={[
                { label: "From pack", value: `${ctrl.batteryAmps}A` },
                { label: "At windings", value: `${ctrl.phaseAmps}A` },
                { label: "Rated to", value: `${ctrl.voltMax}${p.ctrlVoltTail}` },
                {
                  label: "Limiter",
                  value: ctrl.limiterMph > 0 ? `${ctrl.limiterMph}${p.kitLimiterTail}` : p.kitNoLimiter,
                },
                ...(ctrl.app ? [{ label: "App", value: p.ctrlApp }] : []),
              ]}
              hint={p.ctrlHint}
              details={
                <div className="lab-more-block">
                  <p className="lab-more-p">
                    <b>{limitPanel.battLabel}:</b> {limitPanel.battHint}
                  </p>
                  <p className="lab-more-p">
                    <b>{limitPanel.phaseLabel}:</b> {limitPanel.phaseHint}
                  </p>
                </div>
              }
            />
          <PartLock key={controllerPart(ctrl)} part={controllerPart(ctrl)} />
        </>
      ),
    },
    {
      id: "battery",
      icon: "battery",
      label: g.bays.battery,
      value: packName(plan.pack.volts, plan.pack.ampHours),
      body: (
        <>
          <Pick
              label={p.pickers.battery}
              field="batteryId"
              items={packItems}
              value={batteryId}
              onPick={pickBattery}
              rows={[
                { label: p.packRows.volts, value: `${plan.pack.volts} V` },
                { label: p.packRows.ampHours, value: `${Number(ampHours.toFixed(1))} Ah` },
                { label: p.packRows.energy, value: `${Math.round(plan.pack.wattHours).toLocaleString("en-US")} Wh` },
              ]}
              hint={p.packRows.hint}
            />
          <PartLock key={batteryPart(series)} part={batteryPart(series)} />
          <div className="lab-fieldgroup lab-fans">
              <div className="lab-slider-top">
                <span className="t-kicker lab-fieldgroup-label">{p.batteryPick.fansLabel}</span>
              </div>
              <div className="lab-battery-row">
                <span className="muted lab-setnote">{p.batteryPick.fansHint}</span>
                <button
                  type="button"
                  className="btn btn-ghost lab-miniact"
                  aria-pressed={fansOn > 0}
                  onClick={() => setFansOn(fansOn > 0 ? 0 : 1)}
                >
                  {fansOn > 0 ? p.batteryPick.fansOn : p.batteryPick.fansOff}
                </button>
              </div>
            </div>
        </>
      ),
    },
    {
      id: "wheels",
      icon: "wheels",
      label: g.bays.wheels,
      value: `${plan.wheel.tireDiameterIn}" ${tireTreads.find((t) => t.id === treadId)?.label ?? ""}`,
      body: (
        <>
          <Pick
              label={p.tread.label}
              field="treadId"
              peek="tread"
              items={tireTreads.map((t) => ({ id: t.id, label: t.label, tier: rarityOf("tread", t.id) }))}
              value={treadId}
              onPick={(id) => {
                setTreadId(id);
                setRigHighlight("wheels");
              }}
              spec={`Rolling drag x${(tireTreads.find((t) => t.id === treadId)?.factor ?? 1).toFixed(2)}`}
              note={tireTreads.find((t) => t.id === treadId)?.note}
              hint={p.tread.hint}
            />
          <div className="tread-grip" role="group" aria-label={p.tread.title}>
            <strong>{p.tread.title}</strong>
            {(["dry", "wet", "loose"] as const).map((on) => {
              const share = Math.round(treadScores(treadId)[on] * 100);
              return (
                <div key={on}>
                  <span>{p.tread[on]}</span>
                  <i aria-hidden="true">
                    <b style={{ transform: `scaleX(${share / 100})` }} />
                  </i>
                  <span>{share}%</span>
                </div>
              );
            })}
            <p>
              {p.tread.leanBefore}
              {treadOf(treadId).grip.dry.lean}
              {p.tread.leanMiddle}
              {treadOf(treadId).grip.wet.lean}
              {p.tread.leanAfter}
            </p>
            <small>{p.tread.note}</small>
          </div>
          <Pick
              label={p.pickers.tire}
              field="wheelId"
              items={wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd, tier: rarityByCost(wheelChoices, w.id) }))}
              value={wheelId}
              onPick={(id) => {
                setWheelId(id);
                setRigHighlight("wheels");
              }}
              spec={`${p.tireDiaBefore}${plan.wheel.tireDiameterIn}" · ${plan.wheel.widthIn}" ${p.tireWide}${p.tireCrrBefore}${plan.wheel.crr}`}
              note={plan.wheel.note}
              hint={p.wheelHint}
            />
          <Pick
              label="Front wheel"
              items={[{ id: "", label: "Same as rear" }, ...wheelChoices.map((w) => ({ id: w.id, label: w.label, priceUsd: w.priceUsd, tier: rarityByCost(wheelChoices, w.id) }))]}
              value={frontWheelId}
              onPick={(id) => {
                setFrontWheelId(id);
                setRigHighlight("wheels");
              }}
              spec={plan.frontWheel ? `${plan.frontWheel.tireDiameterIn}" · ${plan.frontWheel.widthIn}" wide` : "Matches rear wheel"}
              note={plan.frontWheel?.note ?? "One wheel size front and rear - the common setup"}
              hint="E-motos often run a smaller front wheel for quicker steering"
            />
          {kit.kind === "mid" ? (
              <Pick
                label={p.pickers.sprocket}
                field="sprocketId"
                items={sprocketChoices.map((s) => ({ id: s.id, label: s.label, priceUsd: s.priceUsd, tier: rarityByCost(sprocketChoices, s.id) }))}
                value={sprocketId || stockSprocketId}
                onPick={(id) => {
                  setSprocketId(id);
                  setRigHighlight("wheels");
                }}
                spec={`${stockSprocket.front}T front / ${plan.sprocket?.teeth ?? stockSprocket.rear}T rear · ${p.gearRatioBefore}${plan.setup.ratio.toFixed(2)}:1`}
                note={plan.sprocket?.note ?? p.sprocketStockNote}
                hint={p.sprocketHint}
              />
            ) : (
              <p className="lab-setnote">{p.sprocketNoChain}</p>
            )}
        </>
      ),
    },
    {
      id: "brakes",
      icon: "brakes",
      label: g.bays.brakes,
      value: brakeSets.find((b) => b.id === looks.brakeId)?.label,
      body: (
        <Pick
              label={p.looks.labels.brakeId}
              field="brakeId"
              peek="brakeId"
              items={brakeSets.map((b) => ({ id: b.id, label: b.label, tier: rarityOf("brakeId", b.id) }))}
              value={looks.brakeId}
              onPick={(id) => {
                setBrakeId(id);
                setRigHighlight("wheels");
              }}
              hint={p.looks.hints.brakeId}
            />
      ),
    },
    {
      id: "suspension",
      icon: "suspension",
      label: g.bays.suspension,
      value: suspensions.find((q) => q.id === suspId)?.label,
      body: (
        <>
          <Pick
              label={p.pickers.suspension}
              field="suspId"
              items={suspensions.map((q) => ({ id: q.id, label: q.label, priceUsd: q.priceUsd, tier: rarityByCost(suspensions, q.id) }))}
              value={suspId}
              onPick={(id) => {
                setSuspId(id);
                setRigHighlight("suspension");
              }}
              note={suspensions.find((q) => q.id === suspId)?.note}
              hint={p.suspHint}
            />
          <Pick
              label={p.looks.labels.valvingId}
              items={valvings.map((v) => ({ id: v.id, label: v.label, tier: rarityOf("valvingId", v.id) }))}
              value={looks.valvingId}
              onPick={(id) => {
                setValvingId(id);
                setRigHighlight("suspension");
              }}
              hint={p.looks.hints.valvingId}
            />
          <Pick
              label={p.looks.labels.rearShockId}
              field="rearShockId"
              peek="rearShockId"
              items={rearShocks.map((r) => ({ id: r.id, label: r.label, tier: rarityOf("rearShockId", r.id) }))}
              value={looks.rearShockId}
              onPick={(id) => {
                setRearShockId(id);
                setRigHighlight("suspension");
              }}
              hint={p.looks.hints.rearShockId}
            />
        </>
      ),
    },
    {
      id: "looks",
      icon: "looks",
      label: g.bays.looks,
      value: bikeColors.find((c) => c.id === colorEff)?.label,
      body: (
        <>
          <p className="lab-setnote">{p.looks.note}</p>
          <div className="look-drops">
            <LookPick
              kind="color"
              label={p.frameColorLockLabel}
              items={bikeColors.map((c) => ({ id: c.id, label: c.label, color: c.frame, member: c.id !== DEFAULT_BIKE_COLOR_ID }))}
              value={colorEff}
              unlocked={unlocked}
              field="colorId"
              trying={tryOn.colorId}
              onTry={(id) => tryLook("colorId", id)}
              onPick={(id) => {
                dropTry("colorId");
                setColorId(id);
              }}
            />
            <LookPick
              kind="setup"
              label={p.looks.setups}
              hint={p.looks.setupsHint}
              items={looksSetups}
              value={looksSetups.find((o) => Object.entries(o.set).every(([k, v]) => looks[k as keyof Cosmetics] === v))?.id ?? ""}
              unlocked={unlocked}
              onPick={(id) => {
                setTryOn({});
                for (const [k, v] of Object.entries(looksSetups.find((o) => o.id === id)?.set ?? {})) setLook[k as keyof Cosmetics](v);
                /* A coin skin would cover the new finish. */
                setSkinId("");
                setRigHighlight(null);
              }}
            />
            {LOOK_ORDER.map((key) => {
              if (key === "lensId" && looks.lightId !== "baja") return null;
              /* Chrome and matte black have one color. */
              if ((key === "rimColorId" || key === "spokeColorId") && wheelFinishes.find((f) => f.id === looks.wheelFinishId)?.color !== undefined) return null;
              return (
                <LookPick
                  key={key}
                  kind={key}
                  label={p.looks.labels[key]}
                  hint={p.looks.hints[key]}
                  items={COSMETIC_LISTS[key]}
                  value={looks[key]}
                  unlocked={unlocked}
                  field={key}
                  trying={tryOn[key]}
                  onTry={(id) => tryLook(key, id)}
                  onPick={(id) => {
                    dropTry(key);
                    setLook[key](id);
                    setRigHighlight(null);
                  }}
                />
              );
            })}
          </div>
            {unlocked ? null : (
              <MemberBar title={p.looks.unlockTitle} note={p.looks.unlockNote} cta={p.looks.unlockCta} />
            )}
        </>
      ),
    },
    {
      id: "skins",
      icon: "skins",
      label: g.bays.skins,
      body: (
          <SkinShop value={skinEff} trying={tryOn.skinId} onTry={(id) => tryLook("skinId", id)} onPick={(id) => {
            dropTry("skinId");
            setSkinId(id);
            setRigHighlight(null);
          }} />
      ),
    },
    {
      id: "rider",
      icon: "rider",
      label: g.bays.rider,
      value: `${weightLb} lb`,
      body: (
        <>
          <Slider
              label={p.weightLabel}
              value={weightLb}
              min={120}
              max={400}
              step={5}
              unit="lb"
              accent={WARN}
              onChange={(v) => {
                setWeightLb(v);
                setRigHighlight("frame");
              }}
              hint={`${p.weightHint} ${p.partsWeighBefore}${Math.round(plan.partsWeightLb)}${p.partsWeighTail}`}
            />
            <button type="button" className="btn btn-ghost lab-reset" onClick={reset}>
              {p.resetCta}
            </button>
          <div className="build-saves">
              <button type="button" className="btn btn-ghost build-save-btn" onClick={saveCurrentBuild}>
                Save this build
              </button>
              {savedSlots.length ? (
                <ul className="build-save-list" aria-label="Saved builds">
                  {savedSlots.map((s) => (
                    <li key={s.slot} className="build-save-row">
                      <button
                        type="button"
                        className="build-save-load"
                        onClick={() => setRidingChoices(s.build.choices)}
                        title={`Ride ${s.build.summary}`}
                      >
                        <b>{slotLabel(s.slot)}</b> · {s.build.summary}
                      </button>
                      <button
                        type="button"
                        className="build-save-del"
                        aria-label={`Delete ${slotLabel(s.slot)}`}
                        onClick={() => deleteSlot(s.slot)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted build-ride-note">Save up to four builds and ride any one of them.</p>
              )}
            </div>
          <button type="button" className="btn btn-ghost build-save-btn" onClick={() => setShareOpen(true)}>
            {p.share.cta}
          </button>
        </>
      ),
    },
    {
      id: "numbers",
      icon: "numbers",
      label: g.bays.numbers,
      badge: plan.issues.length,
      body: (
        <>
          <div className="lab-reading" style={{ "--lab-status": VOLT, "--lab-ink": "var(--volt-soft)" } as CSSProperties}>
            {verdict}
          </div>

          {plan.issues.map((issue) => {
            const t = issueText(issue);
            const bad = issue.kind === "voltage" || issue.kind === "overvoltage" || issue.kind === "tire" || issue.kind === "starved";
            const tone = bad ? DANGER : WARN;
            return (
              <div
                key={issue.kind}
                className="lab-reading"
                style={{ "--lab-status": tone, "--lab-ink": bad ? "var(--danger-soft)" : "var(--warn-soft)" } as CSSProperties}
              >
                <span>
                  <b>{t.lead}</b>
                  {rich(t.body)}
                </span>
                <span className="lab-reading-figures">{t.figures}</span>
              </div>
            );
          })}
          <h3 className="gar-sub">{p.costTitle}</h3>
          <dl className="lab-cost-list">
              {plan.cost.lines.map((line) => (
                <div key={line.label} className="lab-cost-row">
                  <dt className="lab-cost-name">
                    {line.label}
                    <span className="lab-cost-sub">{line.note}</span>
                  </dt>
                  <dd className="t-num lab-cost-fig">
                    {usdRangeText(line.usd)}
                  </dd>
                </div>
              ))}
            </dl>
          <div className="lab-cost-total">
            <span className="lab-cost-total-name">{p.costTotal}</span>
            <span className="t-num lab-cost-total-fig">{usdSumText(plan.cost.lines.map((l) => l.usd))}</span>
          </div>
          <p className="lab-setnote">
            {g.priceNote}
            {buildEstimates.asOf}.
          </p>
          <Tiles
            items={[
              { l: p.tiles.range, v: `${Math.round(cr.rangeMiles)} ${p.milesUnit}`, note: `${cr.whPerMile.toFixed(1)} ${p.whMiUnit}`, tone: VOLT },
              { l: p.wattsWord, v: `${Math.round(cr.packW)} W`, note: p.wattsAll },
              { l: p.ampsWord, v: `${cr.amps.toFixed(0)} A`, note: `${cr.sagV.toFixed(1)} ${p.ampsSag}`, tone: cr.amps > ctrl.batteryAmps * 0.85 ? WARN : "var(--text)" },
              { l: p.energyWord, v: `${Math.round(plan.pack.wattHours)} Wh`, note: `${Math.round(plan.pack.usableWh)} ${p.whWord}`, tone: BLUE },
            ]}
          />
          <PartDetails>
            <p className="lab-note-intro">{rich(p.body)}</p>
            <Prose text={p.issues.footnote} />
          </PartDetails>
        </>
      ),
    },
    { id: "about", icon: "about", label: g.bays.about, body: <LabAbout id="build" /> },
  ];

  return (
    <>
    <Bays
      bays={bays}
      open={bay}
      onOpen={openBay}
      label={g.railBuild}
      top={
        tryNames.length ? (
          <div className="try-bar">
            <p role="status">
              {p.preview.barBefore}
              <b>{tryNames[0]}</b>
              {tryNames.length > 1 ? `${p.preview.and}${tryNames.length === 2 ? tryNames[1] : `${tryNames.length - 1}${p.preview.more}`}` : ""}
              {p.preview.barAfter}
            </p>
            <button type="button" onClick={() => setTryOn({})}>
              {p.preview.stop}
            </button>
          </div>
        ) : null
      }
    />
    <PeekBox />
    {tipOn ? <p className="gar-tip">{p.preview.tip}</p> : null}
    <Vitals
      items={[
        { label: g.top, value: plan.top.topMph, unit: "mph", digits: 1, full: 90 },
        { label: g.range, value: cr.rangeMiles, unit: "mi", full: 120 },
        { label: g.peak, value: plan.top.peakPowerW / 1000, unit: "kW", digits: 1, full: 25 },
        { label: g.price, value: plan.cost.totalUsd, unit: "", full: 12000, text: usdSumText(plan.cost.lines.map((l) => l.usd)) },
      ]}
      alert={serious.length ? issueText(serious[0]).lead : undefined}
      onAlert={() => openBay("numbers")}
    />
    <div className="gar-side">
      <ThrottleSticker lab="build" topMph={plan.top.topMph} compact />
      {FEATURES.rideYourSetup ? (
        <button type="button" className="btn btn-primary gar-ride" onClick={() => setRidingChoices(rideable)}>
          {g.ride}
        </button>
      ) : null}
      {rideable === choices ? null : <p className="gar-ride-note">{p.unlock.rideNote}</p>}
    </div>
    {sharedLoaded || retiredFrame ? (
      <p className="gar-note" role="status">
        {retiredFrame ? `${p.retiredFrameBefore}${retiredFrame.label}${p.retiredFrameAfter}` : p.share.loaded}
      </p>
    ) : null}
    {shareOpen ? (
      <div
        className="build-share-backdrop"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeShare();
        }}
      >
        <div className="build-share-dialog" role="dialog" aria-modal="true" aria-label={p.share.title}>
          <div className="build-share-head">
            <h3 className="t-h3">{p.share.title}</h3>
            <button type="button" className="build-share-close" aria-label={p.share.closeCta} onClick={closeShare}>
              ×
            </button>
          </div>
          <p className="t-sm">{p.share.note}</p>
          <div className="build-share-row">
            <input
              ref={shareInputRef}
              className="build-share-url"
              readOnly
              value={shareUrl}
              aria-label={p.share.linkLabel}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" className="btn btn-primary lab-miniact" onClick={copyShareLink}>
              {p.share.copyCta}
            </button>
          </div>
          {canNativeShare ? (
            <button type="button" className="btn btn-ghost lab-miniact" onClick={nativeShare}>
              {p.share.nativeCta}
            </button>
          ) : null}
          <p className="t-meta build-share-status" role="status">
            {shareStatus === "copied" ? p.share.copied : shareStatus === "failed" ? p.share.failed : ""}
          </p>
        </div>
      </div>
    ) : null}
    {ridingChoices ? (
      <Suspense fallback={<div className="ride-black" role="status" aria-label={copy.labs.ride.opening.steps[0]} />}>
        <RideYourSetup choices={ridingChoices} onExit={() => setRidingChoices(null)} />
      </Suspense>
    ) : null}
    </>
  );
}
