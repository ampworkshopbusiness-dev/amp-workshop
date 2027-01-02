/**
 * Ride Your Setup - optional rideable prototype, lazily loaded from Build a Bike
 * and the Simulations overview.
 *
 * Contract with callers:
 *   default export RideYourSetup({ choices, onExit })
 *   - choices: the exact BuildChoices of the build the reader launched
 *   - onExit(): close the ride and return to the same build
 *
 * The ride is a fictional simulation prototype. It turns the build lab's own
 * estimates (top speed, launch torque, peak power, weight) into a speed and an
 * acceleration, and it shows the same bike model the builder preview uses: the
 * saved frame, tires, battery, motor, controller and colours all load here.
 *
 * The rider picks a map first (MapPicker.tsx): the free-roam city, the drag strip, or the
 * timed dirt race in ./course, which has no sandbox and asks for a free account.
 *
 * The paved race circuit in ./circuit runs on the dirt race's own lap engine (./course/track.ts).
 *
 * The city is a finite free-roam world (see freeRoam.ts): a fixed street grid with long
 * tunnels, a dirt practice lot, jobs and coins, and a hard city limit. The drag strip in
 * ./drag is a straight sandbox with a computer bike to race.
 * Traffic moves continuously on routes; nothing respawns in view.
 *
 * Wheelie: double-tap throttle at any speed and hold it. A bike with enough pull lifts its
 * own front wheel at full throttle (powerLift) but never past the balance point.
 *
 * Double-tap wheelies: Torque from the saved build,
 * the current speed and the bike state decide how far the front lifts; throttle holds
 * or raises it, brake brings it down, and over-rotation loops the bike out.
 * Stoppie: double-tap brake at speed and keep holding it. The rear lifts under a hard,
 * progressive front brake and settles when the brake eases. The bike keeps rolling on
 * its own momentum while the rear is raised: throttle is ignored until the rear is down,
 * then eases back in without a jump in speed.
 * Cornering slide: a hard, leaned brake (or a handful of throttle at full lean) at
 * speed loads the tyres past their grip and the rear steps out progressively. Ease the
 * brake or straighten the bars and it hooks up again. The slide never throws the bike:
 * only real collisions and a wheelie loop-out still crash.
 * Burnout: hold the brake and the throttle at a standstill and the rear tyre spins.
 *
 * There is no rider avatar: both camera modes show the bike itself. Third person
 * is the default and shows the whole bike; first person looks over the bars.
 */
import { liveDoing } from "../lib/live";
import { LAUNCH_MARKS, keepLaunchBest, newLaunch, readLaunchBest, stepLaunch } from "./launch";
import { TIRES_CATCH } from "./course/tireWall";
import { createChargeFx, createDamage } from "./damage";
import { createLightning } from "./lightning";
import { createRain } from "./rain";
import { blow } from "./trees";
import { createLensSplats } from "./lensSplats";
import { createTireSpray } from "./tireSpray";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";
import type { Material, Mesh, Side, Texture, Vector3 as ThreeVector3, WebGLRenderer } from "three";
import type { BuildChoices } from "../lib/buildModel";
import { DEFAULT_TREAD_ID } from "../data/builds";
import { headlightBeam } from "../data/cosmetics";
import {
  BRAKE_SETUP_ORDER,
  BRAKE_SETUPS,
  BRAKE_FADES,
  BRAKE_GLOW,
  brakeFade,
  burnHeat,
  brakeTempF,
  createRideState,
  createVerticalState,
  MPH_TO_MPS,
  mphOf,
  rideSpec,
  stepRide,
  gradeSpec,
  groundPitch,
  judgeLanding,
  landingScrub,
  powerLift,
  stepShock,
  deckHug, rideGround,
  stepTip,
  stepWheelie,
  wheelieKick,
  drainBattery,
  easeSteer,
  sagSpec,
  flatSpec,
  SELF_CHARGE_S,
  wallAhead,
  WHEELIE_LOOP,
  WHEELIE_SCRAPE,
  SCRAPE_DRAG,
  type Tip,
  type BrakeSetup,
  type Shock,
  type RideSpec,
  type RideState,
  type VerticalState,
} from "./rideModel";
import { kickOf, launchSpec, startOf as startGrade, spinsAt, STARTS, START_SECS, WARM_MAX, type Start } from "./burnout";
import type { FreeWorld } from "./freeRoam";
import { PROP_SPECS } from "./city/street";
import { HILLS_TO, outBy } from "./city/hills";
import { JUNKYARD, LANDMARKS as CITY_NAMES, blockIndex, blockPlan, inTunnel, keepCameraInTunnel } from "./city/layout";
import type { HeardBike } from "./otherBikes";
import { createRideAudio, type RideAudio, type RideAudioFrame } from "./rideAudio";
import { buildBikeModel, type BikeMatFactory } from "../components/labs/emotoBuild";
import { invalidateMember } from "../lib/membership";
import { copy } from "../data/copy";
import { flag, say, showIf } from "./hud";
import { createMinimap, type Blip } from "./minimap";
import { levelBest, noteTry, type LevelBest } from "./mountain/best";
import { HALF_WIDTH as ROAD_EDGE, HUG, LANE, OFF_ROAD, SIDE_GRIP, LEVELS, LOT, cleanShare, roadShare, roamSpot, slipsOf, newRun as newClimb, startOf, stepRun as stepClimb, type LevelId, type RoadPick } from "./mountain/layout";
import type { MountainWorld } from "./mountain/world";
import { MapPicker, type RideHow, type RideMap } from "./MapPicker";
import { TrackPick } from "./TrackPick";
import { Drawer } from "../components/ui/Drawer";
import { Board } from "./course/Board";
import { bestLap, clockOf, keepBest } from "./course/best";
import { DIRT } from "./course/layout";
import { newRun } from "./course/track";
import { CIRCUITS, isCircuitId } from "./circuit/layout";
import { RAMP_FEET, RAMP_TOPS } from "./city/skyway";
import { driveCourse } from "./course/physics";
import { createCrashBody, type CrashMover, type CrashWheel } from "./crashBody";
import { createRiderFall } from "./riderFall";
import { BOOST, createExtras } from "./course/extras";
import { EXTRAS as DIRT_EXTRAS } from "./course/layout";
import { createBossAura } from "./bossAura";
import { COUNTDOWN, DEEDS, TIMES, cleanName, type Gift, type Setup, type Tape, type TimeOfDay } from "../config/rooms";
import { decodeBuild, encodeBuild } from "../lib/buildShare";
import { useMyProfile } from "../lib/progress";
import { racers } from "../data/racers";
import { createWildlife } from "./wildlife";
import { REACH, SAT, along, createBenchGlow, createBikeGlow, looksAt, type Seat } from "./benches";
import { createKickstand, STAND_LEAN } from "./kickstand";
import { BOARD, GET_UP, SETTLE, rising, newWalker, stepWalker, type FootEvent, type FootGround, type Walker } from "./walker";
import { amHost, createTape, fetchTape, hangUp, hearGift, hearGo, join, keptRoom, linkFor, liveNow, others, sendGift, setRoom, sharedPlace, takeDeeds, tapeAt, tellDeed, tellDone, tellPlace, tellPose, together, useLive } from "./live";
import { createBeacon, createRiders, type Shown } from "./riders";
import { ChallengeButton, LivePanel, RoomList } from "./LivePanel";
import { RideMode, RideTool } from "./RideBar";
import { STREET, STREET_START, newSprint, sprintAt, stepSprint, type Sprint } from "./city/sprint";
import { createRaceRoute } from "./city/raceRoute";
import { createMotionBlur } from "./motionBlur";
import { cleanTires, createTireGrime, grimeLoss, spinClean, stepGrime, type GrimeGround } from "./tireGrime";
import { PACK, newPack, stepPack, type PackRider } from "./mountain/pack";
import { spanOf } from "./mountain/layout";
import { SLOTS, createRivals, gearOf, noteRival, playerSpot, readRival, rivalPose, stepRivals } from "./course/rivals";
import { createGhost } from "./course/ghost";
import { createGuide, type GuideStep } from "./guide";
import { createRivalMeshes } from "./course/rivalMeshes";
import type { CourseWorld } from "./course/world";
import * as Drag from "./drag/layout";
import { SHELF, shelfAt } from "./drag/overlooks";
import { holdAtRiver, inRiver } from "./drag/river";
import { createBikeFleet } from "./npcBikes";
import { createMissions, type MissionEvent, type MissionSave, type Missions } from "./city/missions";
import { createPickups } from "./city/pickups";
import { createCityFx } from "./city/cityFx";
import { createDaily, dailyPlan, dayKey, ALL_DONE, STREAK_MAX, STREAK_STEP, type Daily, type DailySave } from "./city/daily";
import { GOLD_COINS, POWERS, createPowerups, type Powerups } from "./city/powerups";
import { FLOW_MAX, createFlow, type Flow, type Move } from "./flow";
import { createScrape } from "./scrape";
import { F, GROUNDS, VIEWS, createPlayer, createReel, keepRecording, readRecording, type Player, type ReplayView } from "./replay";
import { finishChances, finishPay, markPay, MARKS } from "./mountain/rewards";
import { isUpright, turnBack, turnPhone } from "./turnPhone";
import { createSkidTrail } from "./skidTrail";
import { TAKE_FPS, TAKE_MAX, canSaveClips, download, startClip, type ClipSaver } from "./clipSaver";
import { HOP, SEAT, carPerch, climbs, logPerch, lowCar, onPerch, perchAt, rockPerch, wayOut, type Perch } from "./climb";
import ReplayBar, { momentName, type MomentCard, type ReplayState } from "./ReplayBar";
import { TIP_RISK, newOverlean, overleanAngle, stepOverlean } from "./overlean";
import { PEG_DOWN, PEG_DRAG, PEG_RISK, TIRE_LIFT, drawnLean, newPeg, pegAngle, pegGap, pegSteer, stepPeg } from "./pegDrag";
import { TAIL_TIP, tailBend, wheelieLook } from "../components/labs/ultraBee";
import { createJunkSpin, type JunkSpin } from "./junkSpin";
import JunkResult from "./JunkResult";
import { prizesAt, rollPrize, type Prize } from "../lib/junk";
import { BOSS_LOOT, BAG, DROPS_MAX, LUCK_MAX, luckyChances, raceChances, type Laps, type Tier } from "../config/junkyard";
import { LapSelect, readLaps } from "./course/LapSelect";
import { LAP_CHOICES } from "../config/junkyard";
import { choicesOf, isStockSettings, keepSettings, readSettings, settingOf, type SettingId } from "./settings";
import { DETAILS, FPS_GOALS, FPS_LIMITS, autoDetail, detailNow, createDetail, createPacer, further, isLow, keepDetail, keepFpsLimit, readDetail, readFpsLimit, type DetailMode } from "./detail";
import { addStat, localStats, noteStats, syncStats } from "../lib/rideStats";
import { ExpGain } from "../components/ui/PlayerHub";
import { extraRollChance } from "../config/progress";
import { DRAG_GEAR, LONG_RACE } from "../config/blueprints";
import { beatBoss, bossBeaten, bossOf, earnPrints, keepPrints, streakPrints } from "../lib/blueprints";
import { PrintDrop } from "../components/ui/Blueprint";
import { BOSS_MARKS, RIDER_MARKS, type Mark } from "../components/ui/marks";
import { noteFeat } from "../lib/deeds";
import { BUILD_DEFAULTS } from "../lib/buildModel";
import { progressNow } from "../lib/progress";
import { GearScore } from "../components/ui/Profile";
import { WorthBadge, useNetWorth } from "../components/ui/Rating";
import { claimHeld, earnCoins, holdPrizes, keepPrize, loseCoins, payRecharge, useWallet, syncPocket } from "../lib/wallet";
import type { Material as Stuff } from "./impactAudio";
import type { Genre } from "./score";
import { hasWebGL } from "../lib/webgl";
import { LoadingScreen } from "./LoadingScreen";
import { createLampShadows } from "./lampShadows";
import { steadyMaterials } from "./steady";
import { AFTER_DARK, createSunlight, lowSun } from "./sunlight";
import { createRoadMarks, newSway, roughAt, stepSway } from "./bumps";
import { createGlare } from "./glare";
import { createClouds } from "./clouds";
import { createFinish } from "./finish";
import { createRush } from "./rush";
import { Now, createNow } from "./now";
import { TRICK_MAX, createTricks, keepBests, savedBests, trickText } from "./tricks";
import { RECHARGE_COINS, holds } from "../config/parts";
import { useEntitlement } from "../components/money/PremiumGate";
import { SandboxCode } from "./SandboxCode";
import { EVERYONE, readCommand, type Spawn } from "./console";
import { createCosts, type CostReport } from "./costs";
import { createCrew } from "./crew";
import { ITEMS, itemName } from "./gifts";
import { RideConsole } from "./RideConsole";
import { streetBuilds } from "../data/npcBuilds";
import "../styles/ride.css";

type Three = typeof import("three");
type CrashKind = "impact" | "car" | "tree" | "boundary" | "water" | "loopout" | "endo" | "wall" | "nosedive" | "flipped" | "hard" | "lowside";
interface SandboxState {
  /** Game-only top speed override in mph; null follows the saved build. */
  speedMph: number | null;
  /** Game-only torque multiplier on the build's launch acceleration. */
  torqueScale: number;
  density: number;
  time: TimeOfDay;
  /** Nothing brings the bike down. It slides along whatever it hits. */
  safe: boolean;
  /** Loot sliders: prizes for each roll, and how many times likelier a rare one is. */
  drops: number;
  luck: number;
}
const SANDBOX_DEFAULT: SandboxState = { speedMph: null, torqueScale: 1, density: 1, time: "day", safe: false, drops: 1, luck: 1 };
/* Game-only sandbox caps. 100% torque is the selected build's baseline. The strip is one long
   straight, so it can take far more than the streets can. */
const SANDBOX_SPEED_MIN = 10;
const SANDBOX_TORQUE_MIN_PCT = 10;
const CAPS = { city: { mph: 200, torque: 2000 }, drag: { mph: 500, torque: 5000 } };
/** Every map has its own music. */
const TRACKS: Record<RideMap, Genre> = { city: "techno", mountain: "ambient", drag: "rally", course: "hiphop", circuit: "dnb", serpent: "dnb", needle: "dnb" };
/** Coins a crash costs: more in town, and more the faster it was. */
/** Nothing happens to somebody on a bench. */
const SITTING: FootEvent = { jumped: false, landed: 0, hit: 0, grip: false, topped: false };
const ACCENT_GLOW = 0xffb81f;
/** 10 mph. At this or slower nothing throws the rider: the bike just stops or slides along. */
const NO_CRASH = 10 * MPH_TO_MPS + 1e-3;
const CRASH_COINS = { city: 10, fast: 15, away: 3 };
const clampNum = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const clampSpeedTo = (mph: number, max: number) => (Number.isFinite(mph) ? Math.round(clampNum(mph, SANDBOX_SPEED_MIN, max)) : max);
const clampTorqueTo = (pct: number, max: number) => (Number.isFinite(pct) ? Math.round(clampNum(pct, SANDBOX_TORQUE_MIN_PCT, max)) : 100);

/* ------------------------------------------------------------------ camera collision */

/**
 * Building footprints are solid boxes with no interior geometry. `camClearT` returns the
 * furthest fraction (0..1) of the segment from (ax, az) to (bx, bz) that stays clear of
 * every nearby building box, pulled in by `margin`. The camera never enters a wall, so a
 * crash against a wall or a corner shows the outside of the building, not an empty inside.
 */
function LevelSelect({ value, onPick }: { value: RoadPick; onPick: (id: RoadPick) => void }) {
  return (
    <select className="ride-select" value={value} onChange={(e) => onPick(e.target.value as RoadPick)}>
      {[...LEVELS, "free" as const].map((id) => (
        <option key={id} value={id}>
          {copy.labs.ride.mountain.levels[id]}
        </option>
      ))}
    </select>
  );
}

function camClearT(ax: number, az: number, bx: number, bz: number, margin = 0.4): number {
  const dx = bx - ax;
  const dz = bz - az;
  let tHit = 1;
  const i0 = blockIndex(Math.min(ax, bx) - margin);
  const i1 = blockIndex(Math.max(ax, bx) + margin);
  const j0 = blockIndex(Math.min(az, bz) - margin);
  const j1 = blockIndex(Math.max(az, bz) + margin);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (const c of blockPlan(i, j).colliders) {
        const x1 = c.x - c.hx - margin;
        const x2 = c.x + c.hx + margin;
        const z1 = c.z - c.hz - margin;
        const z2 = c.z + c.hz + margin;
        let t0 = 0;
        let t1 = 1;
        if (Math.abs(dx) < 1e-9) {
          if (ax < x1 || ax > x2) continue;
        } else {
          let ta = (x1 - ax) / dx;
          let tb = (x2 - ax) / dx;
          if (ta > tb) {
            const sw = ta;
            ta = tb;
            tb = sw;
          }
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) continue;
        }
        if (Math.abs(dz) < 1e-9) {
          if (az < z1 || az > z2) continue;
        } else {
          let ta = (z1 - az) / dz;
          let tb = (z2 - az) / dz;
          if (ta > tb) {
            const sw = ta;
            ta = tb;
            tb = sw;
          }
          t0 = Math.max(t0, ta);
          t1 = Math.min(t1, tb);
          if (t0 > t1) continue;
        }
        /* Start already against the wall (t0 <= 0): the camera stays at the anchor. */
        const enter = t0 <= 0 ? 0 : t0;
        if (enter < tHit) tHit = enter;
      }
    }
  }
  return clampNum(tHit, 0, 1);
}

/** Push a point out of every building box it overlaps (nearest face + margin). */
function camPushOut(x: number, z: number, margin = 0.4): { x: number; z: number } {
  let px = x;
  let pz = z;
  const i0 = blockIndex(px - margin);
  const i1 = blockIndex(px + margin);
  const j0 = blockIndex(pz - margin);
  const j1 = blockIndex(pz + margin);
  for (let i = i0; i <= i1; i++) {
    for (let j = j0; j <= j1; j++) {
      for (const c of blockPlan(i, j).colliders) {
        const x1 = c.x - c.hx - margin;
        const x2 = c.x + c.hx + margin;
        const z1 = c.z - c.hz - margin;
        const z2 = c.z + c.hz + margin;
        if (px > x1 && px < x2 && pz > z1 && pz < z2) {
          const dl = px - x1;
          const dr = x2 - px;
          const dt = pz - z1;
          const db = z2 - pz;
          const m = Math.min(dl, dr, dt, db);
          if (m === dl) px = x1;
          else if (m === dr) px = x2;
          else if (m === dt) pz = z1;
          else pz = z2;
        }
      }
    }
  }
  return { x: px, z: pz };
}

/* ------------------------------------------------------------------ input */

interface Keys {
  up: boolean;
  down: boolean;
  left: boolean;
  right: boolean;
}
interface Touch {
  throttle: boolean;
  brake: boolean;
  left: boolean;
  right: boolean;
}

function prefersStill(): boolean {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
    const m = document.documentElement.dataset.motion;
    return m === "off" || m === "calm";
  } catch {
    return false;
  }
}

function accentColor(): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    if (/^#[0-9a-f]{6}$/i.test(raw)) return parseInt(raw.slice(1), 16);
    if (/^#[0-9a-f]{3}$/i.test(raw)) {
      const r = raw[1];
      const g = raw[2];
      const b = raw[3];
      return parseInt(`${r}${r}${g}${g}${b}${b}`, 16);
    }
  } catch {
    /* fall through */
  }
  return 0x60a5fa;
}

/* ------------------------------------------------------------------ hud */

/** Losing to the boss is second of two, so it rolls like fourth in a full race. */
const lootPlace = (place: number, duel: boolean) => (duel && place > 1 ? 4 : place);
/** Someone to race: their name, gear score and own sticker. */
interface Foe {
  name: string;
  gear: number;
  mark: Mark;
}
function Stickers({ list, floating = false }: { list: Foe[]; floating?: boolean }) {
  if (!list.length) return null;
  return (
    <ul className={`ride-field${floating ? " is-floating" : ""}`}>
      {list.map((f) => (
        <li key={f.name}>
          <span>{f.name}</span>
          <GearScore score={f.gear} mark={f.mark} />
        </li>
      ))}
    </ul>
  );
}
interface DragResult {
  time: number;
  trapMph: number;
  rival: { gear: number; time: number | null } | null;
}

/** The city's running jobs, as the panel shows them. */
interface Hud {
  goals: ReturnType<Missions["objectives"]>;
  job: { run: boolean; name: string; pay: number; left: number } | null;
  bag: number;
  atYard: boolean;
  powers: ReturnType<Powerups["active"]>;
  daily: ReturnType<Daily["rows"]>;
  streak: number;
  flow: ReturnType<Flow["state"]> | null;
}

/** Whole numbers for counts and metres, one decimal for seconds. */
const goalNumber = (kind: string, n: number) =>
  kind === "dist" || kind === "coins" || kind === "jobs" || kind === "tunnels" || kind === "scrap" ? Math.floor(n).toLocaleString("en-US") : n.toFixed(1);

const MISSION_KEY = "amp.ride.city";
function savedMissions(): MissionSave | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(MISSION_KEY) ?? "null") as MissionSave | null;
    if (raw && Number.isInteger(raw.round) && raw.round >= 0 && Array.isArray(raw.done)) return raw;
  } catch {
    /* Private mode or a torn record: start from the first list. */
  }
  return undefined;
}

const DAILY_KEY = "amp.ride.daily";
function savedDaily(): DailySave | undefined {
  try {
    const raw = JSON.parse(localStorage.getItem(DAILY_KEY) ?? "null") as DailySave | null;
    if (raw && /^\d{4}-\d\d-\d\d$/.test(raw.day) && Array.isArray(raw.done) && Number.isInteger(raw.streak)) return raw;
  } catch {
    /* Private mode or a torn record: today starts fresh. */
  }
  return undefined;
}
function keep(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Not saved in private mode. */
  }
}

/* The battery keeps its charge between city rides, and fills on its own while the bike is parked. */
const CHARGE_KEY = "amp.ride.charge";
function savedCharge(): number {
  try {
    const raw = JSON.parse(localStorage.getItem(CHARGE_KEY) ?? "null") as { level?: number; at?: number } | null;
    const level = Number(raw?.level);
    const parked = (Date.now() - Number(raw?.at)) / 1000;
    if (raw && level >= 0 && level <= 1 && parked >= 0) return Math.min(1, level + parked / SELF_CHARGE_S);
  } catch {
    /* Private mode or a torn record: a full battery. */
  }
  return 1;
}
function saveCharge(level: number) {
  try {
    localStorage.setItem(CHARGE_KEY, JSON.stringify({ level, at: Date.now() }));
  } catch {
    /* Private mode: the charge lasts for this ride. */
  }
}

/* ------------------------------------------------------------------ component */

/** The rider's own street race time, and whether computer riders join on the mountain. */
const STREET_KEY = "amp.ride.street";
const PACK_KEY = "amp.ride.pack";
const LUCK_KEY = "amp.ride.luck";
const readFlag = (key: string): boolean => {
  try {
    return localStorage.getItem(key) === "1";
  } catch {
    return false;
  }
};
const readNumber = (key: string): number | null => {
  try {
    const n = Number(localStorage.getItem(key));
    return n > 0 && Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
};
const readPack = (): boolean => {
  try {
    return localStorage.getItem(PACK_KEY) !== "0";
  } catch {
    return true;
  }
};
/** What the console has changed. Any of it means the ride doesn't count. */
interface Cheats {
  fly: boolean;
  jump: number;
  run: number;
}
const NO_CHEATS: Cheats = { fly: false, jump: 1, run: 1 };
const costLines = (r: CostReport): string => {
  const t = copy.labs.ride.console.cost;
  const ms = (n: number) => n.toFixed(1);
  return [
    t.top.replace("{draw}", ms(r.draw)).replace("{think}", ms(r.think)).replace("{fps}", String(Math.round(r.fps))),
    t.size.replace("{calls}", r.calls.toLocaleString("en-US")).replace("{triangles}", r.triangles.toLocaleString("en-US")),
    ...r.parts.filter((q) => q.ms >= 0.05).map((q) => `${(t.parts[q.part as keyof typeof t.parts] ?? q.part).padEnd(20)}${t.row.replace("{ms}", ms(q.ms).padStart(6))}`),
  ].join("\n");
};
const FRIEND_COLORS = ["#ff6bd6", "#ffd24a", "#7dff8a", "#7ab8ff"];
/** A race on the clock with a friend: in the same room right now, or against a run they sent. */
type Friendly = "room" | "vs" | null;

/** `start` skips the map picker. The race still stops there when nobody is signed in. */
const FEET_PER_M = 3.28084;

/** "ANGLE (Apple, ANGLE Metal Renderer: Apple M1, ...)" is the Apple M1. */
const cardName = (raw: string): string =>
  (raw.match(/Renderer: ([^,(]+)/)?.[1] ?? raw.match(/ANGLE \([^,]+, ([^,(]+)/)?.[1] ?? raw).replace(/Direct3D.*|\/PCIe.*|OpenGL.*/, "").trim();

/** Keeps what is on the display when nothing in it changed, so the page is not drawn again for it mid-ride. */
const unlessSame = <X,>(next: X) => (was: X): X => (JSON.stringify(was) === JSON.stringify(next) ? was : next);

export default function RideYourSetup({ choices, onExit, start, how }: { choices: BuildChoices; onExit: () => void; start?: RideMap; how?: RideHow }) {
  /* Still in a room after changing the bike: straight back to it. */
  const [room] = useState(keptRoom);
  const first = start ?? room?.map;
  const [map, setMap] = useState<RideMap | null>(first && first !== "course" ? first : null);
  const [auto, setAuto] = useState(first === "course");
  /* The map banner can ask for the boss race, or for friends. */
  const [ask, setAsk] = useState(how);
  /* The race tracks and the mountain road ask which part first. A boss race or a friend's link already knows. */
  const [known, setKnown] = useState(() => (room !== null && room.map === first && how !== "boss") || ["room", "vs"].some((k) => new URLSearchParams(window.location.search).has(k)));
  const [level, setLevel] = useState<RoadPick>("gap");
  const [fromMaps, setFromMaps] = useState(false);
  const toMaps = () => {
    setAsk(undefined);
    setKnown(false);
    setFromMaps(true);
    setMap(null);
  };
  if (!map) return <MapPicker auto={auto} onPick={(m, h) => (setAuto(false), setAsk(auto ? ask : h), setMap(m))} onExit={onExit} />;
  /* The boss races on whichever track the rider picks. */
  const forBoss = isCircuitId(map) && !bossBeaten() && (ask === "boss" || new URLSearchParams(window.location.search).get("boss") === "1");
  if (!known && (isCircuitId(map) || map === "mountain"))
    return <TrackPick map={map} boss={forBoss} onBack={fromMaps ? toMaps : onExit} onPick={(m, l) => (setLevel(l ?? "gap"), setKnown(true), setMap(m))} />;
  return <Ride key={map} map={map} startLevel={level} choices={choices} startBoss={ask === "boss"} startFriends={ask === "friends"} onExit={onExit} onMaps={toMaps} onRoom={(m) => (setAsk(undefined), setKnown(true), setAuto(m === "course"), setMap(m === "course" ? null : m))} />;
}

function Ride({
  map,
  startLevel,
  choices,
  startBoss,
  startFriends,
  onExit,
  onMaps,
  onRoom,
}: {
  map: RideMap;
  startLevel: RoadPick;
  choices: BuildChoices;
  startBoss: boolean;
  startFriends: boolean;
  onExit: () => void;
  onMaps: () => void;
  /** A typed code was for a room on another map. */
  onRoom: (map: RideMap) => void;
}) {
  /** Both lap races run on the same engine: the dirt track and the paved circuit. */
  const circuit = isCircuitId(map) ? CIRCUITS[map] : null;
  const isCircuit = circuit !== null;
  const raceTitle = map === "serpent" ? copy.labs.ride.serpentTitle : map === "needle" ? copy.labs.ride.needleTitle : isCircuit ? copy.labs.ride.circuitTitle : copy.labs.ride.courseTitle;
  const isCourse = map === "course" || isCircuit;
  const track = circuit?.track ?? DIRT;
  const isDrag = map === "drag";
  const isClimb = map === "mountain";
  const inTown = map === "city";
  /** The two timed runs are ridden on the bike as built: no sandbox. */
  const isRace = isCourse || isClimb;
  const caps = isDrag ? CAPS.drag : CAPS.city;
  const clampSandboxSpeed = useCallback((mph: number) => clampSpeedTo(mph, caps.mph), [caps]);
  const clampSandboxTorquePct = useCallback((pct: number) => clampTorqueTo(pct, caps.torque), [caps]);
  const words = copy.labs.ride;
  /* The course clock: the digits are written straight to the page each frame; React only
     hears about the countdown, gates and the finish. */
  const clockRef = useRef<HTMLElement | null>(null);
  const restartRef = useRef(false);
  const freeRef = useRef(false);
  const placeRef = useRef<HTMLElement | null>(null);
  /** Laps picked for the next race. The one being ridden keeps its own count. */
  const [laps, setLaps] = useState<Laps>(readLaps);
  const lapsRef = useRef(laps);
  /** The grid waits here until the rider has picked the laps. */
  const [lineup, setLineup] = useState(isCourse);
  const lineupRef = useRef(lineup);
  lineupRef.current = lineup;
  /* The boss of the day waits on one map until it is beaten. The builder links straight to it. */
  const bossWords = copy.labs.builder.boss;
  const [bossDay] = useState(() => bossOf());
  const bossHere = bossDay.map === map || (isCircuitId(bossDay.map) && isCircuitId(map));
  const bossName = bossWords.names[bossDay.who % bossWords.names.length];
  const [boss, setBoss] = useState(() => startBoss || new URLSearchParams(window.location.search).get("boss") === "1");
  const bossRef = useRef(false);
  bossRef.current = boss && bossHere;
  const pickBoss = () => {
    bossRef.current = !boss;
    setBoss(!boss);
    if (isCourse) restartRef.current = true;
  };
  const bossSwitch = bossHere && !bossBeaten() ? (
    <div className="ride-select-row">
      <span id="ride-boss">{bossWords.toggle}</span>
      <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-boss" aria-checked={boss} onClick={pickBoss} />
    </div>
  ) : null;
  const pickLaps = (n: Laps) => {
    lapsRef.current = n;
    setLaps(n);
    restartRef.current = true;
  };
  /* Friends: the room, a run someone sent, and the card at the end. */
  const live = useLive();
  const mine = useMyProfile();
  const gearRef = useRef(mine.gear);
  gearRef.current = mine.gear;
  const liveWords = words.live;
  const [friendsOpen, setFriendsOpen] = useState(startFriends);
  const friendsOpenRef = useRef(false);
  friendsOpenRef.current = friendsOpen;
  const [link] = useState(() => linkFor(map));
  const [vs, setVs] = useState<Tape | null>(null);
  const vsRef = useRef<Tape | null>(null);
  vsRef.current = vs;
  const goRef = useRef(false);
  const streetRef = useRef(false);
  const friendlyRef = useRef<Friendly>(null);
  const [friendly, setFriendly] = useState<Friendly>(null);
  /** The finish card for a race with friends, and for the street race. */
  const [met, setMet] = useState<{ kind: Friendly; time: number; best: number | null } | null>(null);
  const [liveCount, setLiveCount] = useState(0);
  const [street, setStreet] = useState<number | null>(null);
  const lastRunRef = useRef<{ time: number; step: number; path: number[] } | null>(null);
  const [packOn, setPackOn] = useState(readPack);
  const packRef = useRef(packOn);
  packRef.current = packOn;
  const [packPlace, setPackPlace] = useState<[number, number] | null>(null);
  const who = useMemo(() => ({ name: mine.name === copy.ranking.you ? "Rider" : mine.name, gear: mine.gear, build: encodeBuild(choices) }), [mine.name, mine.gear, choices]);
  const whoRef = useRef(who);
  whoRef.current = who;
  const [course, setCourse] = useState<{ count: number; gate: number; lap: number; laps: number; result: { time: number; best: number; record: boolean; place: number; laps: number; duel: boolean; sandbox?: boolean } | null }>({
    count: 3,
    gate: 0,
    lap: 0,
    laps: readLaps(),
    result: null,
  });
  const spec = useMemo(() => rideSpec(choices), [choices]);
  const specRef = useRef<RideSpec>(spec);
  specRef.current = spec;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const speedRef = useRef<HTMLSpanElement | null>(null);
  const [webgl, setWebgl] = useState<"checking" | "ok" | "off">("checking");
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!ready || !map) return;
    liveDoing(`ride:${map}`);
    return () => liveDoing("");
  }, [ready, map]);
  /** Parts of the ride that have finished loading, for the opening screen. */
  const [stage, setStage] = useState(0);
  const [sandbox, setSandbox] = useState<SandboxState>(SANDBOX_DEFAULT);
  const sandboxRef = useRef(sandbox);
  /* In a room the host's day, rain and traffic are everyone's. */
  const hostSky = live.room && live.room.you !== live.room.host ? live.sky : null;
  sandboxRef.current = hostSky ? { ...sandbox, time: hostSky.time, density: hostSky.density } : sandbox;
  const racingNow = friendly === "room" && !!live.room?.racing && met === null;
  /** The timed maps are ridden on the bike as built, unless it is just friends riding around. Never in a race with them. */
  const noSandbox = racingNow || (isRace && !live.room);
  const [sandboxOpen, setSandboxOpen] = useState(isDrag);
  /* The strip: what the rider picked, and what the last race came to. */
  const [distance, setDistance] = useState<Drag.DistanceId>("half");
  const [opponent, setOpponent] = useState(true);
  const dragRef = useRef({ distance, opponent });
  dragRef.current = { distance, opponent };
  const [drag, setDrag] = useState<{ phase: Drag.DragPhase; count: number; result: DragResult | null }>({ phase: "free", count: 0, result: null });
  const sandboxDirty =
    sandbox.speedMph !== null || sandbox.torqueScale !== 1 || sandbox.density !== 1 || sandbox.time !== SANDBOX_DEFAULT.time || sandbox.safe || sandbox.drops !== 1 || sandbox.luck !== 1;
  /* The mountain road: which level, how the tries are going, and what the last finish came to. */
  const [climbFrom, setClimbFrom] = useState<LevelId>(startLevel === "free" ? "full" : startLevel);
  const climbRef = useRef(climbFrom);
  climbRef.current = climbFrom;
  /* Free roam: the same road with no run on it. `roamToRef` is where to put the bike next. */
  const [roam, setRoam] = useState(startLevel === "free");
  const roamRef = useRef(roam);
  const roamToRef = useRef<string | null>("0");
  const roamPlaceRef = useRef<HTMLElement | null>(null);
  const roamFeetRef = useRef<HTMLElement | null>(null);
  const roamNextRef = useRef<HTMLElement | null>(null);
  const pickRoad = (id: RoadPick) => {
    if (id === "free") roamToRef.current = "0";
    else setClimbFrom((climbRef.current = id));
    setRoam((roamRef.current = id === "free"));
    restartRef.current = true;
  };
  const pctRef = useRef<HTMLElement | null>(null);
  const climbBarRef = useRef<HTMLDivElement | null>(null);
  const laneTitleRef = useRef<HTMLElement>(null);
  const cleanRef = useRef<HTMLElement>(null);
  const slipsRef = useRef<HTMLElement>(null);
  const laneNoteRef = useRef<HTMLElement>(null);
  const [tries, setTries] = useState<LevelBest>(() => levelBest(climbRef.current));
  const mapRef = useRef<HTMLCanvasElement | null>(null);
  const [climbed, setClimbed] = useState<{ paid: number; time: number; best: number | null; record: boolean; counted: boolean; topMph: number; clean: number; slips: number } | null>(null);
  const setup: Setup = { map, laps, level: climbFrom, distance, bots: live.room?.setup.bots ?? false };
  /* On the mountain a room can also just ride: friends are brought to the same road. */
  const isMyRoom = live.room !== null && live.room.you === live.room.host;
  const roomLevel = live.room?.setup.level;
  useEffect(() => {
    if (!isClimb || !live.room) return;
    if (isMyRoom) {
      const level = roam ? "free" : climbFrom;
      if (level !== roomLevel) setRoom({ ...live.room.setup, level });
    } else if (roomLevel === "free" && !roamRef.current) pickRoad("free");
    else if (roomLevel !== "free" && roamRef.current) {
      setRoam((roamRef.current = false));
      restartRef.current = true;
    }
    // Only when the host changes it, or the host does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMyRoom, roomLevel, roam, climbFrom]);
  /* The host left and this page took over: the sky stays as it was. */
  const lastSky = useRef(live.sky);
  useEffect(() => {
    const sky = lastSky.current;
    lastSky.current = live.sky;
    if (!isMyRoom || !sky) return;
    setSandbox((v) => ({ ...v, time: sky.time, density: sky.density }));
    setRainOn(sky.rain);
  }, [isMyRoom, live.sky]);
  const setupRef = useRef(setup);
  setupRef.current = setup;
  const takeTape = (): Tape | null => (lastRunRef.current ? { setup, ...who, ...lastRunRef.current } : null);
  useEffect(() => {
    const kept = keptRoom();
    const code = link.room || (kept?.map === map ? kept.code : "");
    if (code) join(code, whoRef.current);
    if (link.room && link.room !== kept?.code) setFriendsOpen(true);
    let gone = false;
    if (link.vs)
      void fetchTape(link.vs).then((t) => {
        if (gone) return;
        if (!t || t.setup.map !== map) return showToast(liveWords.vsGone);
        /* Set up the same race they rode. */
        if (LAP_CHOICES.includes(t.setup.laps as Laps)) setLaps((lapsRef.current = t.setup.laps as Laps));
        if (LEVELS.includes(t.setup.level as LevelId)) setClimbFrom((climbRef.current = t.setup.level as LevelId));
        if (Drag.DISTANCES.some((d) => d.id === t.setup.distance)) {
          setDistance(t.setup.distance as Drag.DistanceId);
          dragRef.current = { ...dragRef.current, distance: t.setup.distance as Drag.DistanceId };
        }
        vsRef.current = t;
        setVs(t);
        restartRef.current = true;
        if (inTown) streetRef.current = true;
      });
    hearGo(() => (goRef.current = true));
    hearGift((g) => takeGiftRef.current(g));
    return () => {
      gone = true;
      hearGo(null);
      hearGift(null);
      hangUp();
    };
    // Once per map: the link and the room belong to this ride.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  /* The room's host picks the race, so everyone's screen shows the same one. */
  const roomSetup = live.room?.setup;
  useEffect(() => {
    if (!roomSetup) return;
    if (LAP_CHOICES.includes(roomSetup.laps as Laps)) setLaps((lapsRef.current = roomSetup.laps as Laps));
    if (LEVELS.includes(roomSetup.level as LevelId)) setClimbFrom((climbRef.current = roomSetup.level as LevelId));
    if (Drag.DISTANCES.some((d) => d.id === roomSetup.distance)) setDistance(roomSetup.distance as Drag.DistanceId);
  }, [roomSetup]);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  const [cameraMode, setCameraMode] = useState<"third" | "first">("third");
  const cameraRef = useRef<"third" | "first">("third");
  cameraRef.current = cameraMode;
  const [brakeSetup, setBrakeSetup] = useState<BrakeSetup>("balanced");
  const brakeSetupRef = useRef<BrakeSetup>("balanced");
  brakeSetupRef.current = brakeSetup;
  const [fpsOn, setFpsOn] = useState(() => {
    try {
      return localStorage.getItem("amp.ride.fps") === "1";
    } catch {
      return false;
    }
  });
  const fpsRef = useRef<HTMLElement | null>(null);
  /** What the loading screen measured: the graphics card, one picture's time, and whether the browser holds the speed down. */
  const [speed, setSpeed] = useState<{ card: string; ms: number; held: number; soft: boolean } | null>(null);
  const [fpsLimit, setFpsLimit] = useState(readFpsLimit);
  const fpsLimitRef = useRef(fpsLimit);
  fpsLimitRef.current = fpsLimit;
  const [detail, setDetail] = useState<DetailMode>(readDetail);
  const [settings, setSettings] = useState(readSettings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  /** The burnout button on the start line is held down, and its meter. */
  const burnRef = useRef(false);
  /** The big word at GO: how good the start was. */
  const [launched, setLaunched] = useState<Start | null>(null);
  useEffect(() => {
    if (!launched) return;
    const t = window.setTimeout(() => setLaunched(null), 2200);
    return () => window.clearTimeout(t);
  }, [launched]);
  const burnBoxRef = useRef<HTMLDivElement | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [crash, setCrash] = useState(false);
  /** Set by the Respawn button or its key, read by the ride on its next picture. */
  const newBikeRef = useRef(false);
  const roadRef = useRef(false);
  const mountRef = useRef(false);
  const dotRef = useRef<HTMLElement>(null);
  /** Jump is held, which swims up. */
  /** On foot the arrow keys turn your head, -1 or 1. A and D step sideways. */
  const turnKeyRef = useRef(0);
  const riseRef = useRef(false);
  const jumpRef = useRef(false);
  /** Off the bike or about to be: "stop" can get off, "walk" is on foot, "bail" can jump off a moving bike, "near" can reach the bike, "lift" can pick it up, "over" is a level ended by a crash. */
  const [foot, setFoot] = useState<"" | "stop" | "bail" | "walk" | "near" | "lift" | "sit" | "seated" | "over">("");
  /** The blue under-water tint over the view; on while the camera is below the sea. */
  const waterRef = useRef<HTMLDivElement | null>(null);
  /** Water and mud thrown onto the first-person view: it sticks to the screen and dries away. */
  const splatRef = useRef<HTMLCanvasElement | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [guide, setGuide] = useState<GuideStep | null>(null);
  const [touch] = useState(() => window.matchMedia("(pointer: coarse)").matches);
  const guideRef = useRef<ReturnType<typeof createGuide> | null>(null);
  const toastTimer = useRef(0);
  const [hudNow] = useState(() => createNow<Hud>({ goals: [], job: null, bag: 0, atYard: false, powers: [], daily: [], streak: 0, flow: null }));
  const wallet = useWallet();
  const { unlocked: member } = useEntitlement();
  /* Read every frame by the 3D loop, which must not restart when they change. */
  const memberRef = useRef(false);
  memberRef.current = member || wallet.unlimited;
  const walletRef = useRef(0);
  walletRef.current = wallet.coins;
  const skinsRef = useRef(wallet.skins);
  skinsRef.current = wallet.skins;
  const rating = useNetWorth();
  /* The junkyard: prizes already rolled and waiting, and the one on show. */
  const spinRef = useRef<JunkSpin | null>(null);
  const queueRef = useRef<Prize[]>([]);
  const bagArrowRef = useRef<HTMLElement | null>(null);
  const bagWayRef = useRef<HTMLElement | null>(null);
  const [spin, setSpin] = useState<{ prize: Prize | null; left: number; odds?: Prize["odds"] } | null>(null);
  const chargeRef = useRef<number>(-1);
  if (chargeRef.current < 0) chargeRef.current = inTown ? savedCharge() : 1;
  const [charge, setCharge] = useState(() => Math.ceil(chargeRef.current * 100));
  const freeCharge = member || wallet.unlimited;
  const arrowRef = useRef<HTMLElement | null>(null);
  const wayRef = useRef<HTMLElement | null>(null);
  const gapRef = useRef<HTMLSpanElement | null>(null);
  const [trafficNow] = useState(() => createNow({ cyclists: 0, cars: 0 }));
  const [muted, setMuted] = useState<boolean>(() => {
    try {
      return localStorage.getItem("amp.ride.muted") === "1";
    } catch {
      return false;
    }
  });
  const mutedRef = useRef(muted);
  mutedRef.current = muted;
  const audioRef = useRef<RideAudio | null>(null);
  const chargeFxRef = useRef<(() => void) | null>(null);

  const toggleMute = useCallback(() => {
    setMuted((m) => {
      const next = !m;
      try {
        localStorage.setItem("amp.ride.muted", next ? "1" : "0");
      } catch {
        /* private mode: in-memory state still applies */
      }
      audioRef.current?.setMuted(next);
      return next;
    });
  }, []);

  /* Each map remembers its own weather. The city starts wet, everywhere you race starts dry. */
  const [rainOn, setRainOn] = useState<boolean | null>(null);
  const stormy = (): boolean => {
    try {
      const kept = localStorage.getItem(`amp.ride.rain.${map}`);
      return kept === null ? inTown : kept === "1";
    } catch {
      return inTown;
    }
  };
  const rain = hostSky ? hostSky.rain : rainOn ?? stormy();
  const rainRef = useRef(rain);
  rainRef.current = rain;
  const pickRain = (on: boolean) => {
    setRainOn(on);
    showToast(on ? copy.labs.ride.rainOn : copy.labs.ride.rainOff);
    try {
      localStorage.setItem(`amp.ride.rain.${map}`, on ? "1" : "0");
    } catch {
      /* storage blocked: the choice lasts for this ride */
    }
  };

  useEffect(() => {
    document.documentElement.classList.add("in-ride");
    /* The tap that opened the ride is still fresh, so a phone that allows it turns by itself. */
    if (isUpright()) void turnPhone();
    return () => {
      document.documentElement.classList.remove("in-ride");
      turnBack();
    };
  }, []);

  const [effects, setEffects] = useState<boolean>(() => {
    try {
      return localStorage.getItem("amp.ride.fx") !== "0";
    } catch {
      return true;
    }
  });
  const effectsRef = useRef(effects);
  effectsRef.current = effects;
  const toggleEffects = useCallback(() => {
    setEffects((v) => {
      const next = !v;
      try {
        localStorage.setItem("amp.ride.fx", next ? "1" : "0");
      } catch {
        /* private mode */
      }
      return next;
    });
  }, []);

  /* Double-tap throttle: second press sets a launch request the physics loop consumes. */
  const launchRef = useRef(0);
  const lastThrottleTap = useRef(0);
  const noteThrottleTap = useCallback(() => {
    const now = performance.now();
    if (now - lastThrottleTap.current < 360) launchRef.current = now;
    lastThrottleTap.current = now;
  }, []);

  /* Double-tap steer: the side to drag a peg on, used up by the next physics frame. */
  const pegAskRef = useRef(0);
  const lastSteerTap = useRef({ dir: 0, at: 0 });
  const noteSteerTap = useCallback((dir: number) => {
    const at = performance.now();
    const last = lastSteerTap.current;
    if (last.dir === dir && at - last.at < 260) pegAskRef.current = dir;
    lastSteerTap.current = { dir, at };
  }, []);

  /* Double-tap brake: the second press raises a pending stoppie request. It is a plain
     flag consumed by the next physics frame, not a timestamp, so a slow frame can never
     drop it. A plain single S press only brakes and never sets this. */
  const stoppieRef = useRef(false);
  const lastBrakeTap = useRef(0);
  const noteBrakeTap = useCallback(() => {
    const now = performance.now();
    if (now - lastBrakeTap.current < 360) stoppieRef.current = true;
    lastBrakeTap.current = now;
  }, []);

  /* Balance meter: DOM refs so the 3D loop can update it every frame without a React render. */
  const wheelieRef = useRef<HTMLDivElement | null>(null);
  const wheelieFillRef = useRef<HTMLElement | null>(null);
  const brakeFrontRef = useRef<HTMLDivElement | null>(null);
  const brakeRearRef = useRef<HTMLDivElement | null>(null);
  const trickRef = useRef<HTMLDivElement | null>(null);
  const zeroRef = useRef<HTMLButtonElement | null>(null);
  const bigMapRef = useRef<HTMLCanvasElement | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const mapOpenRef = useRef(false);
  const wheelieLabelRef = useRef<HTMLSpanElement | null>(null);

  const keysRef = useRef<Keys>({ up: false, down: false, left: false, right: false });
  const touchRef = useRef<Touch>({ throttle: false, brake: false, left: false, right: false });

  const setPause = useCallback((v: boolean) => {
    pausedRef.current = v;
    setPaused(v);
    if (v) {
      keysRef.current = { up: false, down: false, left: false, right: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
      audioRef.current?.update({
        dt: 0,
        speed: 0,
        topSpeed: 1,
        throttle: 0,
        brake: 0,
        surface: "road",
        wheelie: false,
        airborne: false,
        paused: true,
      });
    }
  }, []);
  /** A finished race is worth one roll, at the odds for where you came. It waits for the button. */
  const [loot, setLoot] = useState(false);
  /** Blueprints the ride just finished paid, for the finish card. */
  /** Who is in the other lane of the drag strip. */
  const [foeTag, setFoeTag] = useState<Foe | null>(null);
  /** Who is lined up in a lap race, or riding along on the mountain. */
  const [foes, setFoes] = useState<Foe[]>([]);
  const [packNew, setPackNew] = useState(false);
  const missRef = useRef<HTMLDivElement>(null);
  const missFarRef = useRef<HTMLElement>(null);
  const [paidPrints, setPaidPrints] = useState({ n: 0, lead: "" });
  const printsLine = paidPrints.n ? <PrintDrop {...paidPrints} /> : null;
  /** One roll, and sometimes a second one: each level adds a percent to the chance. */
  const [lucky, setLucky] = useState(() => readFlag(LUCK_KEY));
  const drops = lucky && !noSandbox ? sandbox.drops : 1;
  const luck = lucky && !noSandbox ? sandbox.luck : 1;
  const luckyRef = useRef(false);
  luckyRef.current = drops > 1 || luck > 1;
  /** "One roll" is not true with the drops slider up. */
  const rollsText = (t: string) => (drops > 1 ? t.replace("One roll", `${drops} rolls`) : t);
  const rollLoot = (odds?: Record<Tier, number>, parts = 1) => {
    const list = prizesAt(luckyChances(odds, luck));
    const roll = () => queueRef.current.push(rollPrize(Math.random, list));
    for (let i = 0; i < parts * drops; i++) roll();
    if (Math.random() * 100 < extraRollChance(progressNow().level)) {
      roll();
      showToast(copy.ranking.ride.bonus);
    }
    holdPrizes(queueRef.current);
  };
  const rollLootRef = useRef(rollLoot);
  rollLootRef.current = rollLoot;
  /** EXP when this map was opened, so a result can say what the ride added. */
  const [expFrom] = useState(progressNow);
  const giftName = (g: Gift) => (g.kind === "item" ? itemName(g.id) : copy.labs.ride.console[g.kind].replace("{n}", g.n.toLocaleString("en-US")));
  const takeGift = (g: Gift) => {
    if (g.kind === "item") keepPrize(g.id);
    else if (g.kind === "coins") earnCoins(g.n);
    else if (g.kind === "blueprints") keepPrints(g.n);
    else if (g.kind === "member") {
      /* The server has already put it on their account; this only makes the page ask again. */
      invalidateMember();
      window.dispatchEvent(new Event("amp:member"));
    }
    else {
      rollLoot(undefined, g.n);
      setLoot(true);
    }
    showToast(`${copy.labs.ride.console.got.replace("{what}", giftName(g))}${g.kind === "member" ? `. ${copy.labs.ride.console.memberWait}` : ""}`, 7000);
  };
  const takeGiftRef = useRef(takeGift);
  takeGiftRef.current = takeGift;
  const giveLoot = (place: number, rounds = 1, boss = false) => {
    rollLoot(raceChances(place, rounds, (circuit?.hard ?? 0) + (boss ? BOSS_LOOT : 0)));
    setLoot(true);
  };
  const climbLoot = (level: LevelId, clean: number) => {
    rollLoot(finishChances(level, clean));
    setLoot(true);
  };
  const climbLootRef = useRef(climbLoot);
  climbLootRef.current = climbLoot;
  const openLoot = () => {
    setLoot(false);
    nextSpinRef.current();
  };
  const giveLootRef = useRef(giveLoot);

  /* Highlights: noted while racing, played back on request, made into a video only on download. */
  /* A reel: the ride filmed as it happens, up to a minute, with the computer riders out of the picture. */
  const [taping, setTaping] = useState(false);
  const [canFilm] = useState(canSaveClips);
  const takeRef = useRef<(() => void) | null>(null);
  const takeClockRef = useRef<HTMLSpanElement | null>(null);
  const [recording, setRecording] = useState(readRecording);
  const recordingRef = useRef(recording);
  recordingRef.current = recording;
  const [moments, setMoments] = useState<MomentCard[]>([]);
  const [replay, setReplay] = useState<ReplayState | null>(null);
  const [canSave] = useState(canSaveClips);
  /** A mountain try is under way, so nothing may sit in the middle of the picture. */
  const [moving, setMoving] = useState(false);
  /** What the frame loop should do next with the replay. */
  const replayAskRef = useRef<{ play?: number; view?: ReplayView; rate?: number; save?: boolean; exit?: boolean } | null>(null);
  /** The camera was changed on the picture itself: the buttons follow. */
  const replayRef = useRef<((v: ReplayView) => void) | null>(null);
  replayRef.current = (view) => setReplay((r) => r && { ...r, view });
  const replayOnRef = useRef(false);
  replayOnRef.current = replay !== null;
  const replayAsk = (ask: NonNullable<typeof replayAskRef.current>) => (replayAskRef.current = ask);
  const clipUrl = replay?.file?.url;
  useEffect(() => (clipUrl ? () => URL.revokeObjectURL(clipUrl) : undefined), [clipUrl]);
  giveLootRef.current = giveLoot;
  const nextSpin = () => {
    const prize = queueRef.current.shift();
    if (!prize) {
      spinRef.current?.stop();
      keysRef.current = { up: false, down: false, left: false, right: false };
      setSpin(null);
      rootRef.current?.focus({ preventScroll: true });
      return;
    }
    setSpin({ prize: null, left: queueRef.current.length, odds: prize.odds });
    spinRef.current?.start(prize);
  };
  const settle = (prize: Prize, kept: boolean) => {
    if (kept) keepPrize(prize.id);
    else earnCoins(prize.coins);
    holdPrizes(queueRef.current);
    nextSpin();
  };
  const nextSpinRef = useRef(nextSpin);
  nextSpinRef.current = nextSpin;
  const togglePause = useCallback(() => setPause(!pausedRef.current), [setPause]);
  /** The whole map. The ride waits while it is open. */
  const toggleMap = useCallback(() => {
    if (pausedRef.current && !mapOpenRef.current) return;
    mapOpenRef.current = !mapOpenRef.current;
    setMapOpen(mapOpenRef.current);
    setPause(mapOpenRef.current);
  }, [setPause]);
  useEffect(() => {
    if (mapOpen) drawMapRef.current?.();
  }, [mapOpen]);
  const drawMapRef = useRef<(() => void) | null>(null);

  const showToast = useCallback((msg: string | null, ms = 2600) => {
    setToast(msg);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), ms);
  }, []);
  useEffect(() => () => window.clearTimeout(toastTimer.current), []);
  /* Say why the bike is sliding before the first corner. */
  useEffect(() => {
    if (ready && rainRef.current) showToast(copy.labs.ride.rainOn);
  }, [ready, showToast]);

  /* Focus, scroll lock and restore on exit. */
  useEffect(() => {
    const prevFocus = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = prevOverflow;
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, []);

  /* Keyboard controls. */
  /** The dev password was typed in on this device. Only asked when the coins are unlimited, so no other visitor makes the request. */
  const [dev, setDev] = useState(false);
  useEffect(() => {
    if (!wallet.unlimited) return setDev(false);
    let gone = false;
    const ask = () =>
      void fetch("/api/session")
        .then((r) => r.json() as Promise<{ signedIn?: boolean }>)
        .then((r) => !gone && setDev(r.signedIn === true))
        .catch(() => undefined);
    ask();
    window.addEventListener("amp:member", ask);
    return () => {
      gone = true;
      window.removeEventListener("amp:member", ask);
    };
  }, [wallet.unlimited]);
  const consoleOk = dev && !noSandbox;
  const consoleOkRef = useRef(false);
  consoleOkRef.current = consoleOk;
  const [consoleOpen, setConsoleOpen] = useState(false);
  const openConsoleRef = useRef(() => {});
  openConsoleRef.current = () => {
    /* Nothing stays held down while a command is typed. */
    window.dispatchEvent(new Event("blur"));
    setSandboxOpen(false);
    setConsoleOpen(true);
  };
  const cheatsRef = useRef<Cheats>({ ...NO_CHEATS });
  useEffect(() => {
    if (!consoleOk) Object.assign(cheatsRef.current, NO_CHEATS);
  }, [consoleOk]);
  /** Set by the ride once the map is up. */
  const gameRef = useRef<{ spawn: (what: Spawn, n: number) => number; costs: (on: boolean) => void; onBike: () => boolean } | null>(null);
  const [costs, setCosts] = useState<CostReport | "wait" | null>(null);
  const players = live.room?.players.map((q) => ({ id: q.id, name: q.name, me: q.id === live.room?.you })) ?? [{ id: 0, name: cleanName(mine.name), me: true }];
  const runCommand = async (typed: string): Promise<string[]> => {
    const t = copy.labs.ride.console;
    const cheats = cheatsRef.current;
    const game = gameRef.current;
    const c = readCommand(typed);
    if (c.do === "help") return c.about ? [t.help[c.about]] : t.list;
    if (c.do === "pick") return ITEMS[c.shelf].map((i) => `${i.short}  ${i.name}`);
    if (c.do === "wrong") return [c.about ? t.help[c.about] : t.unknown];
    if (c.do === "fly") {
      cheats.fly = !cheats.fly;
      return [cheats.fly ? (game?.onBike() ? t.flyWait : t.flyOn) : t.flyOff];
    }
    if (c.do === "jump" || c.do === "run") {
      cheats[c.do] = c.times;
      return [c.times === 1 ? t.normal : t[c.do].replace("{n}", String(c.times))];
    }
    if (c.do === "spawn") {
      const came = game?.spawn(c.what, c.n) ?? 0;
      return [came ? t.came[c.what].replace("{n}", String(came)) : t.none[c.what]];
    }
    if (c.do === "debug") {
      const on = costs === null;
      setCosts(on ? "wait" : null);
      game?.costs(on);
      return [on ? t.timing : t.hidden];
    }
    if (c.do === "who") return [t.who.replace("{names}", players.map((q) => (q.me ? `${q.name} (${t.me})` : q.name)).join(", "))];
    const to = c.to.toLowerCase();
    const found = players.filter((q) => to === EVERYONE || q.name.toLowerCase() === to || (q.me && (!to || to === "me")));
    if (!found.length) return [t.noOne.replace("{name}", c.to)];
    const { gift } = c;
    const what = giftName(gift);
    const code = live.code;
    return Promise.all(
      found.map(async (q) => {
        if (q.me && gift.kind === "member") return t.memberMe;
        if (q.me) takeGift(gift);
        else {
          const sent = await sendGift(code, q.id, gift);
          if (sent !== "sent") return sent === "out" ? t.memberOut.replace("{name}", q.name) : t.giftFailed;
        }
        return t.gave.replace("{what}", what).replace("{name}", q.name);
      }),
    );
  };
  useEffect(() => {
    const typing = (t: EventTarget | null) => {
      const el = t as HTMLElement | null;
      const tag = el?.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || !!el?.isContentEditable;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (typing(e.target)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key;
      if (replayOnRef.current) {
        if (k === "Escape") {
          e.preventDefault();
          replayAskRef.current = { exit: true };
        }
        return;
      }
      if (k === "m" || k === "M" || (k === "Escape" && mapOpenRef.current)) {
        e.preventDefault();
        if (!e.repeat) toggleMap();
        return;
      }
      if (k === "Escape" || k === "p" || k === "P") {
        e.preventDefault();
        if (!e.repeat) togglePause();
        return;
      }
      if (rootRef.current?.hasAttribute("data-down") && (k === "r" || k === "R")) {
        e.preventDefault();
        if (!e.repeat) newBikeRef.current = true;
        return;
      }
      if (k === "/" && consoleOkRef.current) {
        e.preventDefault();
        if (!e.repeat) openConsoleRef.current();
        return;
      }
      if (k === "f" || k === "F") {
        e.preventDefault();
        if (!e.repeat) mountRef.current = true;
        return;
      }
      if (k === "t" || k === "T") {
        e.preventDefault();
        if (!e.repeat) roadRef.current = true;
        return;
      }
      if (k === " " && rootRef.current?.hasAttribute("data-foot")) {
        e.preventDefault();
        riseRef.current = true;
        if (!e.repeat) jumpRef.current = true;
        return;
      }
      if (!inTown && (k === "r" || k === "R")) {
        e.preventDefault();
        if (!e.repeat) restartRef.current = true;
        return;
      }
      if (k === "c" || k === "C") {
        e.preventDefault();
        if (!e.repeat && !rootRef.current?.hasAttribute("data-foot")) setCameraMode((m) => (m === "third" ? "first" : "third"));
        return;
      }
      if (k === "n" || k === "N") {
        e.preventDefault();
        if (!e.repeat) toggleMute();
        return;
      }
      /* Let a focused button handle its own Space/Enter activation. */
      if ((k === " " || k === "Enter") && (e.target as HTMLElement | null)?.tagName === "BUTTON") return;
      const keys = keysRef.current;
      if (k === "w" || k === "W" || k === "ArrowUp") {
        e.preventDefault();
        if (!e.repeat) noteThrottleTap();
        keys.up = true;
      } else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") {
        e.preventDefault();
        if (!e.repeat) noteBrakeTap();
        keys.down = true;
      } else if (k === "a" || k === "A" || k === "ArrowLeft") {
        e.preventDefault();
        if (!e.repeat) noteSteerTap(-1);
        if (k === "ArrowLeft") turnKeyRef.current = -1;
        keys.left = true;
      } else if (k === "d" || k === "D" || k === "ArrowRight") {
        e.preventDefault();
        if (!e.repeat) noteSteerTap(1);
        if (k === "ArrowRight") turnKeyRef.current = 1;
        keys.right = true;
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key;
      const keys = keysRef.current;
      if (k === "ArrowLeft" || k === "ArrowRight") turnKeyRef.current = 0;
      if (k === " ") riseRef.current = false;
      if (k === "w" || k === "W" || k === "ArrowUp") keys.up = false;
      else if (k === "s" || k === "S" || k === "ArrowDown" || k === " ") keys.down = false;
      else if (k === "a" || k === "A" || k === "ArrowLeft") keys.left = false;
      else if (k === "d" || k === "D" || k === "ArrowRight") keys.right = false;
    };
    const onBlur = () => {
      keysRef.current = { up: false, down: false, left: false, right: false };
      touchRef.current = { throttle: false, brake: false, left: false, right: false };
      launchRef.current = turnKeyRef.current = 0;
      stoppieRef.current = riseRef.current = false;
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [togglePause, toggleMap, toggleMute, noteThrottleTap, noteBrakeTap, noteSteerTap, inTown]);

  /* Three.js scene: created only when WebGL exists, torn down completely on exit. */
  useEffect(() => {
    if (!hasWebGL()) {
      setWebgl("off");
      return;
    }
    setWebgl("ok");
    /* Prizes left over from a ride that was closed mid-spin. */
    claimHeld();
    let disposed = false;
    let cleanup: (() => void) | null = null;
    /* Live-playtest hook (?ridetest=1): place the bike at a road point on demand. */
    const rideTestOn = new URLSearchParams(window.location.search).has("ridetest");
    let testPlace: { x: number; z: number; yaw: number; hintY?: number } | null = null;
    let testHold = 0;

    void (async () => {
      let T: Three;
      try {
        T = await import("three");
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (disposed) return;
      const host = hostRef.current;
      if (!host) return;

      let renderer: WebGLRenderer;
      try {
        /* On a computer the finishing pass smooths the edges, so the page does not do it again. */
        renderer = new T.WebGLRenderer({ antialias: isLow(), powerPreference: "high-performance" });
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      /* A gap for the opening screen to draw its next step in: building a map holds the page still. */
      const breathe = () => new Promise((r) => (requestAnimationFrame(() => setTimeout(r, 0)), setTimeout(r, 80)));
      if (disposed) return;
      setStage(1);
      await breathe();
      if (disposed) return;
      /* Phones and small machines get the light version of every map, computers the full one. */
      const level = detailNow();
      const phone = level === "low";
      /* Starts sharp and steps down only while the frames keep arriving late. */
      /* The city has the most to shade, above all on a big screen, so it starts a little softer. */
      /* Ultra draws more dots than the screen has and shrinks them, up to about 4K. */
      const screen = window.devicePixelRatio || 1;
      const ultra = level === "ultra";
      let sharp = ultra
        ? Math.max(screen, Math.min(screen * 1.5, Math.sqrt(8.8e6 / Math.max(1, host.clientWidth * host.clientHeight))))
        : Math.min(screen, { low: inTown ? 1.4 : 1.6, medium: 1.25, high: inTown ? 1.5 : 2 }[level]);
      T.Texture.DEFAULT_ANISOTROPY = ultra ? 16 : 1;
      let screenHz = 60;
      /** Pictures a second to aim for: the level's own goal, as far as the limit and the screen allow. */
      const goal = () => Math.min(FPS_GOALS[level], fpsLimitRef.current || 999, screenHz);
      let lateFor = 0;
      let pace = 1 / 60;
      let eased = 0;
      let picture = settingOf(settingsRef.current, "picture");
      let shadows = settingOf(settingsRef.current, "shadows");
      renderer.setPixelRatio(sharp * picture);
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      renderer.setSize(width, height);
      renderer.outputColorSpace = T.SRGBColorSpace;
      renderer.domElement.setAttribute("aria-hidden", "true");
      renderer.domElement.style.touchAction = "none";
      host.appendChild(renderer.domElement);

      const scene = new T.Scene();
      scene.background = new T.Color(0x0a1016);
      scene.fog = new T.Fog(0x0a1016, 80, 235);

      /* Far plane reaches past the far skyline ring (about 400 m) so the skyline is visible. */
      const camera = new T.PerspectiveCamera(62, width / height, 0.08, 1100 * further());
      camera.position.set(0, 2.9, 6.4);
      camera.lookAt(0, 1.0, -10);

      const hemi = new T.HemisphereLight(0xd4e2f2, 0x262b31, 1.75);
      scene.add(hemi);
      const sun = new T.DirectionalLight(0xffffff, 1.85);
      sun.position.set(-8, 16, 6);
      scene.add(sun);
      /* Bike headlamp: a real beam in the build's lamp shape and lens color, plus a soft pool
         around the front wheel so the road beside the bike never goes black. */
      const beam = headlightBeam(choices);
      const headLight = new T.PointLight(beam.color, 2.6, 34, 1.3);
      const headBeam = new T.SpotLight(beam.color, 0, beam.reach, beam.angle, 0.55, 1.1);
      scene.add(headLight, headBeam, headBeam.target);

      /* The city module is loaded on demand, so normal pages never fetch or build it. */
      const accent = accentColor();
      let world: FreeWorld;
      let courseWorld: CourseWorld | null = null;
      let climbWorld: MountainWorld | null = null;
      try {
        if (isCourse) {
          const mod = circuit ? await import("./circuit/world") : await import("./course/world");
          if (disposed) return;
          world = courseWorld = "createCircuitWorld" in mod ? mod.createCircuitWorld(T, scene, { accent }, circuit!) : mod.createCourseWorld(T, scene, { accent });
        } else if (isDrag) {
          const mod = await import("./drag/world");
          if (disposed) return;
          world = mod.createDragWorld(T, scene, phone);
        } else if (isClimb) {
          const mod = await import("./mountain/world");
          const land = await mod.loadMountain();
          if (disposed) return;
          world = climbWorld = mod.createMountainWorld(T, scene, land, { quality: phone ? "low" : "high", level: climbRef.current });
        } else {
          const mod = await import("./freeRoam");
          if (disposed) return;
          world = mod.createFreeWorld(T, scene, { seed: 20261218, trafficSeed: Math.floor(Math.random() * 1e6), accent, quality: phone ? "low" : "high" });
        }
      } catch {
        if (!disposed) setWebgl("off");
        return;
      }
      if (!disposed) {
        setStage(2);
        await breathe();
      }
      if (disposed) {
        world.dispose();
        return;
      }

      if (world.far) {
        camera.far = Math.max(camera.far, world.far);
        camera.updateProjectionMatrix();
      }
      /* Checks drive the ride on machines with no graphics card, where every frame is late. */
      const testing = location.search.includes("ridetest=1");
      /** Notes for the automatic tests. On the page itself they would restyle all of it every frame, so a ride keeps them to itself. */
      const testNotes: DOMStringMap = testing ? host.dataset : {};
      if (testing) (window as unknown as { rideInfo: unknown }).rideInfo = { info: renderer.info, scene, renderer, camera };
      const weather = createRain(T, scene, renderer, { small: phone, still: prefersStill() });
      const spray = createTireSpray(T, scene, renderer, phone);
      const rush = createRush(T, scene, inTown ? [0x35f0ff, 0xff4fd8, 0xffffff, 0xffc93c] : [0xffffff, 0xcfe8ff]);
      const lightning = createLightning(T, scene, { still: prefersStill() });
      let thunder: number | null = null;
      let appliedRain: boolean | null = null;
      let sheltered = false;

      /* Game audio: starts from this launch gesture, muted state remembered. */
      /* Only the city has buildings for the camera to stay out of. */
      const inCity = inTown;
      const clearT: typeof camClearT = inCity ? camClearT : () => 1;
      const pushOut: typeof camPushOut = inCity ? camPushOut : (x, z) => ({ x, z });
      const bound = inCity ? HILLS_TO - 5 : Infinity;

      const audio = createRideAudio(TRACKS[map]);
      audioRef.current = audio;
      audio.setMuted(mutedRef.current);
      audio.resume();

      /* Wind streaks live in the camera view as a DOM overlay (see `.ride-wind`): an
         edge ring that leaves the centre clear, driven by the `--wind` level on the root.
         Nothing is attached to the bike, so first person, third person and orbit all see
         the same streaks. Reduced motion and effects-off keep the level at zero. */
      const rootEl = rootRef.current;
      let windShown = -1;
      let rushShown = 0;
      const setWind = (level: number) => {
        const q = Math.round(clampNum(level, 0, 1) * 50) / 50;
        if (q === windShown) return;
        windShown = q;
        rootEl?.style.setProperty("--wind", q.toFixed(2));
      };

      /* Third-person camera controls: wheel zoom and right-drag orbit, scoped to the stage. */
      let camZoom = 1;
      let camZoomTarget = 1;
      let orbitYaw = 0;
      let orbitYawTarget = 0;
      let orbitPitch = 0.3;
      let orbitPitchTarget = 0.3;
      let orbiting = false;
      let orbitLastX = 0;
      let orbitLastY = 0;
      let orbitMoved = 0;
      let player: Player | null = null;
      let saver: ClipSaver | null = null;
      let take: ClipSaver | null = null;
      let taken = 0;
      let takeAt = 0;
      const endTake = () => {
        const done = take;
        take = null;
        if (!done) return;
        if (!disposed) setTaping(false);
        done.finish().then(
          (blob) => {
            const { url } = download(blob, "ride");
            window.setTimeout(() => URL.revokeObjectURL(url), 60000);
            if (!disposed) showToast(words.take.saved);
          },
          () => !disposed && showToast(words.take.failed),
        );
      };
      takeRef.current = () => {
        if (take) return endTake();
        if (player) return;
        try {
          take = startClip(renderer.domElement, audio.capture(), null, words.replay.brand);
          taken = 0;
          takeAt = performance.now();
          setTaping(true);
          showToast(words.take.begun);
        } catch {
          showToast(words.take.failed);
        }
      };
      /** After every picture. The minute only runs while the ride does. */
      const filmTake = () => {
        if (!take) return;
        const now = performance.now();
        taken += Math.min(0.5, (now - takeAt) / 1000);
        takeAt = now;
        take.hold(false);
        take.draw();
        if (takeClockRef.current) say(takeClockRef.current, `0:${String(Math.min(59, Math.floor(taken))).padStart(2, "0")}`);
        if (taken >= TAKE_MAX) endTake();
      };
      let viewShown: ReplayView = "facing";
      const ZOOM_MIN = 0.55;
      const ZOOM_MAX = 2.4;
      const PITCH_MIN = 0.08;
      const PITCH_MAX = 1.15;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        if (player) return player.zoom(1 + e.deltaY * 0.0012);
        camZoomTarget = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, camZoomTarget * (1 + e.deltaY * 0.0012)));
      };
      const onContextMenu = (e: Event) => e.preventDefault();
      /* Looking with the mouse in first person. On foot it turns the rider, on the bike only the head. */
      let me: Walker | null = null;
      const fingers = window.matchMedia("(pointer: coarse)").matches;
      const gazing = { yaw: 0, pitch: 0, idle: 0 };
      const look = (yaw: number, pitch: number) => {
        if (pausedRef.current || mapOpenRef.current) return;
        /* Some browsers send one huge move now and then. */
        const turn = clampNum(yaw, -0.4, 0.4);
        gazing.idle = 0;
        if (me) {
          if (me.down <= 0) me.yaw += turn;
          else return;
        } else gazing.yaw = clampNum(gazing.yaw + turn, -1.9, 1.9);
        gazing.pitch = clampNum(gazing.pitch - clampNum(pitch, -0.4, 0.4), me ? -1.45 : -0.7, me ? 1.45 : 0.9);
      };
      /* On foot the mouse is held, so a turn never runs out of screen. The browser frees it on Esc, which opens the menu too. */
      let held = false;
      /** Let go for a menu, so it is taken again after it. */
      let holdAgain = false;
      const holdMouse = () => {
        if (held || pausedRef.current || !window.matchMedia("(pointer: fine)").matches) return;
        try {
          /* Refused without a recent key or click. Moving the mouse still looks around then. */
          void (host.requestPointerLock() as Promise<void> | undefined)?.catch(() => {});
        } catch {
          /* not fatal */
        }
      };
      const freeMouse = () => {
        if (!held) return;
        held = false;
        document.exitPointerLock();
      };
      /** Where the screen was just clicked or tapped on foot, -1 to 1 each way. */
      let press: [number, number] | null = null;
      const onHold = () => {
        const on = document.pointerLockElement === host;
        if (on && !me) document.exitPointerLock();
        else if (!on && held && !disposed) {
          holdAgain = true;
          setPause(true);
        }
        held = on && !!me;
      };
      document.addEventListener("pointerlockchange", onHold);
      const onOrbitDown = (e: PointerEvent) => {
        /* In a replay a finger turns the camera too: there is nothing else to steer. */
        if (me && !player && e.pointerType === "mouse") {
          if (e.button === 0) press = [0, 0];
          return holdMouse();
        }
        if (e.button !== 2 && !((player || me) && e.pointerType === "touch")) return;
        orbiting = true;
        orbitMoved = 0;
        orbitLastX = e.clientX;
        orbitLastY = e.clientY;
        e.preventDefault();
        try {
          host.setPointerCapture(e.pointerId);
        } catch {
          /* not fatal */
        }
      };
      const onOrbitMove = (e: PointerEvent) => {
        if (!player && !orbiting && e.pointerType === "mouse" && (me || cameraRef.current === "first")) return look(e.movementX * 0.0023, e.movementY * 0.0021);
        if (!orbiting) return;
        const dx = e.clientX - orbitLastX;
        const dy = e.clientY - orbitLastY;
        orbitLastX = e.clientX;
        orbitLastY = e.clientY;
        orbitMoved += Math.abs(dx) + Math.abs(dy);
        if (me && !player) return look(dx * 0.006, dy * 0.005);
        if (player) {
          if (orbitMoved < 8) return;
          player.turn(dx * 0.007, dy * 0.005);
          if (viewShown !== "free") replayRef.current?.("free");
          viewShown = "free";
          return;
        }
        orbitYawTarget = Math.max(-Math.PI, Math.min(Math.PI, orbitYawTarget + dx * 0.007));
        orbitPitchTarget = Math.max(PITCH_MIN, Math.min(PITCH_MAX, orbitPitchTarget + dy * 0.005));
      };
      const onOrbitUp = (e: PointerEvent) => {
        if (!orbiting) return;
        orbiting = false;
        /* A tap on a bike or a bench uses it. */
        if (me && !player && e.type === "pointerup" && e.pointerType === "touch" && orbitMoved < 10) {
          const box = host.getBoundingClientRect();
          press = [((e.clientX - box.left) / box.width) * 2 - 1, 1 - ((e.clientY - box.top) / box.height) * 2];
        }
        /* A right click that didn't drag goes on to the next view. */
        if (player && !saver && e.type === "pointerup" && e.button === 2 && orbitMoved < 8) {
          const view = VIEWS[(VIEWS.indexOf(player.view) + 1) % VIEWS.length];
          player.look(view);
          viewShown = view;
          replayRef.current?.(view);
        }
        try {
          host.releasePointerCapture(e.pointerId);
        } catch {
          /* not fatal */
        }
      };
      host.addEventListener("wheel", onWheel, { passive: false });
      host.addEventListener("contextmenu", onContextMenu);
      host.addEventListener("pointerdown", onOrbitDown);
      host.addEventListener("pointermove", onOrbitMove);
      host.addEventListener("pointerup", onOrbitUp);
      host.addEventListener("pointercancel", onOrbitUp);
      host.addEventListener("pointerleave", onOrbitUp);

      /* The shared bike model: same geometry and asset mapping as the builder. */
      const gameMats = new Map<string, Material>();
      const matFactory: BikeMatFactory = {
        solid(part, hex, opts) {
          /* One material per part and colour: two parts that happen to share a colour
             still keep separate materials, so recolouring one never touches another. */
          const o = (opts ?? {}) as { metalness?: number; envMap?: Texture; map?: Texture; transparent?: boolean; opacity?: number; depthWrite?: boolean; emissive?: number; emissiveIntensity?: number; side?: Side };
          /* Chrome is the one finish that is nothing without its reflection. The light on the bike still dims it after dark. */
          const mirror = o.metalness === 1 ? o.envMap : undefined;
          const key = `s:${part}:${hex}:${o.map?.uuid ?? ""}:${mirror?.uuid ?? ""}:${o.opacity ?? 1}:${o.emissive ?? 0}:${o.side ?? 0}`;
          let m = gameMats.get(key);
          if (!m) {
            m = new T.MeshLambertMaterial({
              color: hex,
              map: o.map ?? null,
              side: o.side ?? T.FrontSide,
              ...(mirror ? { envMap: mirror, reflectivity: 1, combine: T.MultiplyOperation } : null),
              ...(o.transparent ? { transparent: true, opacity: o.opacity, depthWrite: o.depthWrite } : null),
              ...(o.emissive ? { emissive: o.emissive, emissiveIntensity: o.emissiveIntensity } : null),
            });
            gameMats.set(key, m);
          }
          return m;
        },
        accent(kind) {
          const key = `a:${kind}`;
          let m = gameMats.get(key);
          if (!m) {
            const c = kind === "hi" ? 0xfff3d6 : accent;
            m = new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: 0.22 });
            gameMats.set(key, m);
          }
          return m;
        },
      };
      const built = buildBikeModel(T, matFactory, choices, { quality: "high" });
      const bikeRoot = new T.Group();
      bikeRoot.name = "ride-bike";
      bikeRoot.userData.cost = "bike";
      scene.add(bikeRoot);
      const pitchNode = new T.Group();
      bikeRoot.add(pitchNode);
      const tilt = new T.Group();
      pitchNode.add(tilt);
      const modelRoot = built.root;
      /* Canonical model faces +X; ride forward is local -Z. */
      modelRoot.rotation.y = Math.PI / 2;
      tilt.add(modelRoot);
      const REAR_ABS = -built.rearAxleX;
      const WHEEL_R = built.wheelRadius;
      /* The bike tips about its rear axle, so the back tire stays on the road in a wheelie. */
      pitchNode.position.y = WHEEL_R;
      tilt.position.set(0, -WHEEL_R, -REAR_ABS);
      const rearWheel = built.rearWheel;
      const frontWheel = built.frontWheel;
      let barAngle = 0;

      const state: RideState = createRideState(world.spawn.x, world.spawn.z, world.spawn.yaw);
      let vert: VerticalState = createVerticalState(world.heightAt(world.spawn.x, world.spawn.z, 0.5));

      /** Scratches from a peg or the fender. */
      const scratches = createSkidTrail(T, scene, (x, z, hint) => world.heightAt(x, z, hint), "slick", true);
      const skids = createSkidTrail(T, scene, (x, z, hint) => world.heightAt(x, z, hint), choices.treadId || DEFAULT_TREAD_ID);
      const rearSpot = new T.Vector3();
      /* Burnout smoke: a small pool of billboard puffs recycled oldest-first. */
      const SMOKE_N = 48;
      const smokeGeo = new T.PlaneGeometry(1, 1);
      /* Soft round puff drawn once into a small canvas texture (no asset download). */
      const smokeTex = (() => {
        const cv = document.createElement("canvas");
        cv.width = cv.height = 64;
        const g = cv.getContext("2d");
        if (!g) return null;
        const grd = g.createRadialGradient(32, 32, 2, 32, 32, 31);
        grd.addColorStop(0, "rgba(255,255,255,0.9)");
        grd.addColorStop(0.5, "rgba(255,255,255,0.38)");
        grd.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = grd;
        g.fillRect(0, 0, 64, 64);
        return new T.CanvasTexture(cv);
      })();
      const smokeMat = new T.MeshBasicMaterial({
        color: 0xe4eaf0,
        map: smokeTex,
        transparent: true,
        opacity: 0.5,
        depthWrite: false,
      });
      const puffs: { mesh: Mesh; vel: ThreeVector3; life: number; max: number; size: number }[] = [];
      for (let i = 0; i < SMOKE_N; i++) {
        const m = new T.Mesh(smokeGeo, smokeMat);
        m.visible = false;
        m.frustumCulled = false;
        m.renderOrder = 2;
        scene.add(m);
        puffs.push({ mesh: m, vel: new T.Vector3(), life: 0, max: 1, size: 0.3 });
      }
      let puffCursor = 0;
      const PUFF_TONE: Record<string, number> = { road: 0xe4eaf0, dirt: 0xd9b57c, grass: 0x9a7b55, water: 0xb9dfe8 };
      const spawnPuff = (x: number, y: number, z: number, fx: number, fz: number, ground = "road") => {
        smokeMat.color.setHex(PUFF_TONE[ground] ?? PUFF_TONE.road);
        const p = puffs[puffCursor];
        puffCursor = (puffCursor + 1) % SMOKE_N;
        p.mesh.visible = true;
        p.mesh.position.set(x + (Math.random() - 0.5) * 0.22, y + 0.12, z + (Math.random() - 0.5) * 0.22);
        p.vel.set(-fx * (1.1 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.1, 0.9 + Math.random() * 0.9, -fz * (1.1 + Math.random() * 1.3) + (Math.random() - 0.5) * 1.1);
        p.life = 0;
        p.max = 0.65 + Math.random() * 0.45;
        p.size = 0.22 + Math.random() * 0.14;
        p.mesh.scale.setScalar(p.size);
        /* In first person the spray lands on the view: water beads, or mud and sand. */
        if (cameraRef.current === "first" && ground !== "road") addSplat(ground, 1);
      };
      const stepPuffs = (dt: number) => {
        for (const p of puffs) {
          if (!p.mesh.visible) continue;
          p.life += dt;
          if (p.life >= p.max) {
            p.mesh.visible = false;
            continue;
          }
          const k = p.life / p.max;
          p.mesh.position.addScaledVector(p.vel, dt);
          p.vel.multiplyScalar(Math.max(0, 1 - dt * 1.6));
          p.mesh.scale.setScalar(p.size * (1 + k * 3.4));
          p.mesh.quaternion.copy(camera.quaternion);
        }
      };
      /* ---- first-person lens splatter: a splash or a dirt trail leaves its mark on the view for some seconds. */
      const lens = createLensSplats();
      const addSplat = (ground: string, n = 1) => {
        if (splatRef.current && !prefersStill()) lens.add(ground, n);
      };
      const paintSplats = (dt: number) => {
        /* At speed the wind strips it off. */
        const mph = mphOf(state.speedMps);
        lens.draw(splatRef.current, dt, cameraRef.current === "first" && !under && !prefersStill(), mph > 55 ? 1 + (mph - 55) / 9 : 1);
      };
      let safe = { x: world.spawn.x, z: world.spawn.z, yaw: world.spawn.yaw };
      let safeHintY = 0.5;
      let safeClock = 0;
      let wheelSpin = 0;
      let elapsed = 0;
      /** The clock the streets run on: signals, waves, aircraft. In a room it is the host's. */
      let skew = 0;
      const clock = () => elapsed + skew;
      let last = performance.now();
      let raf = 0;
      let wheeliePitch = 0;
      let wheelieRate = 0;
      let powerUp = false;
      let wheelieCur = 0;
      let wheelieWasUp = false;
      /* Nose-up angle from the ground or from flying through the air, and its rate. */
      let tip: Tip = { angle: 0, rate: 0 };
      let stoppiePitch = 0;
      let stoppieRate = 0;
      let stoppieWasUp = false;
      /* Speed the stoppie launched at: keeps the held pose up while the bike slows. */
      let stoppieHoldSpeed = 0;
      /* Throttle drive allowed during a stoppie: 0 while the rear is raised, eased
         back to 1 after touchdown so the throttle returns without a speed jump. */
      let stoppieDrive = 1;
      let frontSpin = 0;
      /* Fork and shock: share of travel used, and the speed and climb they last saw. */
      let fork: Shock = { x: 0.2, v: 0 };
      let shock: Shock = { x: 0.2, v: 0 };
      /* How high the front has been since it left the ground: that is how hard it comes back. */
      let noseHigh = 0;
      let wheelieDrop = false;
      let sceneClock = 0;
      let chargeClock = 0;
      let lastSpeed = 0;
      let lastVy = 0;
      let pull = 0;
      let puffClock = 0;
      let burnoutNow = false;
      /** A burnout away from any start line, still going. */
      let spun = false;
      /* Tires warmed on the start line. `startGrade` says what that is worth. */
      let warm = 0;
      let start: Start = "ok";
      let kicked = true;
      let warmFor = 0;
      let wasLining = false;
      const WHEELBASE = Math.abs(built.frontAxleX - built.rearAxleX) || 1.27;
      /* Front-lift capability is recomputed per frame from the effective build or
         sandbox torque, so a sandbox torque change lifts like the matching build. */
      let appliedDay = false;
      let appliedTime: TimeOfDay = "night";
      let appliedDensity = 1;
      /* What the last tree or post turned out to be made of. */
      let hitWhat: Stuff = "wood";
      let traveled = 0;
      let invuln = 0;
      let hudClock = 0;
      let nextSlide = 0;
      /* Style coins, everywhere but the strip. */
      const flow = isDrag ? null : createFlow();
      const scrape = createScrape(T, scene, phone);
      let peg = newPeg();
      let laid = newOverlean();
      let grime = cleanTires();
      let grimeTold = 0;
      const grimeLook = createTireGrime(T, bikeRoot);
      let wasLoose = false;
      /** Steering as the bike feels it: it builds while a button is held. */
      let steerNow = 0;
      let crankTurn = 0;
      const pegAt = new T.Vector3();
      const pegSpots: Record<string, ReturnType<typeof bikeRoot.getObjectByName>> = {};
      const tailAt = new T.Vector3();
      let scrapeClock = 0;
      let clankClock = 0;
      let splashClock = 0;
      /** How soon the next handful of dirt leaves the back wheel for the first-person view. */
      let mudClock = 0;
      /** The drag bike is wading through shallow sea water. */
      let wading = false;
      /** The drag bike is fast enough to ride on top of the sea. */
      let planing = false;
      let edgeTold = 0;
      let tail: import("three").Object3D | null = null;
      /* 0..1: how deep in another vehicle's slipstream the bike is. */
      let tow = 0;
      let airTime = 0;
      let towWant = 0;
      /* Knocks for the camera, and moments the ride runs slower than the clock. */
      let jolt = 0;
      /* Public roads have old tar patches. The race tracks are looked after. */
      const roadMarks = inTown || isClimb || isDrag ? createRoadMarks(T, scene, { heightAt: (x, z, y) => world.heightAt(x, z, y), isRoad: (x, z, y) => world.surfaceAt(x, z, y) === "road" }) : null;
      roadMarks?.step(world.spawn.x, world.heightAt(world.spawn.x, world.spawn.z) + 0.6, world.spawn.z);
      /* How the rider's head and the chase camera ride over what the wheels hit. */
      const [heave, nod, rock] = [newSway(), newSway(), newSway()];
      let [lastX, lastZ] = [0, 0];
      let slowFor = 0;
      let slowTo = 1;
      const slow = (secs: number, to: number) => {
        if (isCourse || !effectsRef.current || prefersStill() || together()) return;
        slowFor = secs;
        slowTo = to;
      };
      const missions = inCity ? createMissions({ topMps: spec.topSpeedMps, save: savedMissions() }) : null;
      const pickups = missions ? createPickups(T, scene) : null;
      const daily = missions ? createDaily({ day: dayKey(), save: savedDaily(), topMph: spec.topSpeedMph }) : null;
      const powers = missions ? createPowerups() : null;
      const cityFx = missions ? createCityFx(T, scene) : null;
      const sunMap = isCircuit ? "circuit" : isCourse ? "course" : isDrag ? "drag" : isClimb ? "mountain" : "city";
      const wildlife = isCourse
        ? null
        : createWildlife(T, scene, {
            still: prefersStill(),
            /* Deer keep clear of roads and houses, and in the city they live in the hills round it. */
            deer: (x, z) =>
              (!inCity || outBy(x, z) > 14) &&
              [[10, 0], [-10, 0], [0, 10], [0, -10]].every(([a, b]) => world.surfaceAt(x + a, z + b) !== "road" && (world.roofAt?.(x + a, z + b) ?? null) === null),
            height: (x, z) => world.heightAt(x, z),
            open: (x, z) => !world.outOfBounds(x, z) && !world.inWater(x, z) && !world.collides(x, z, 0.5) && !world.obstaclesNear(x, z, 0.6).some((o) => Math.hypot(o.x - x, o.z - z) < o.r + 0.6),
            ground: (x, z) => world.surfaceAt(x, z),
            trees: (x, z, far) => world.obstaclesNear(x, z, far).filter((o) => o.kind === "tree"),
          });
      const clouds = createClouds(T, scene, { still: prefersStill(), map: sunMap, small: phone, renderer });
      const sunlight = createSunlight(T, scene, renderer, sun, { level, map: sunMap, shadows: settingOf(settingsRef.current, "shadows") });
      /* Corner shade, ground fog and color grading. A phone draws the picture straight to the screen. */
      const finish = phone ? null : createFinish(T, renderer, sunMap, level);
      const lampShadows = createLampShadows(T, scene, headBeam, sun, { map: sunMap, level, glows: world.glows ?? [], shadows: settingOf(settingsRef.current, "shadows") });
      const glare = createGlare(T, scene, modelRoot, modelRoot.getObjectByName("ub_steer_root"), { glows: world.glows ?? [], lampColor: beam.color, rich: level === "ultra" });
      /* Every picture goes through here, so the light, shadows and glare are right in crashes and replays too. */
      let drawnAt = 0;
      const blur = createMotionBlur(T, renderer);
      /** 0 to 1, and the point far ahead that the picture streams away from. */
      let blurNow = 0;
      const blurTo = { x: 0, y: 0, z: 0 };
      const setBlur = (mps: number, yaw: number, at: { x: number; y: number; z: number }) => {
        const want = settingOf(settingsRef.current, "blur");
        const on = effectsRef.current && !prefersStill() && (want === 2 || (want === 1 && !phone));
        blurNow = on ? clampNum((mphOf(mps) - 18) / 85, 0, 1) ** 0.8 : 0;
        Object.assign(blurTo, { x: at.x + Math.sin(yaw) * 260, y: at.y + 2, z: at.z - Math.cos(yaw) * 260 });
      };
      /** Catching up on lost time: this step is ridden but not shown. */
      let unseen = false;
      /* Under water: the whole mix goes muffled and a blue gradient fades in over the view. */
      let under = false;
      /** The sky, the rain and the wind in the trees. The same for a rider, somebody on foot and somebody falling. */
      const stepSky = (dt: number, x: number, y: number, z: number): boolean => {
        const [sb, wet] = [sandboxRef.current, rainRef.current];
        /* A drag race has the coast road to itself. */
        const density = isDrag && strip.phase !== "free" ? 0 : sb.density;
        if (density !== appliedDensity) {
          appliedDensity = density;
          world.setTrafficDensity(density);
        }
        if (sb.time !== appliedTime || wet !== appliedRain) applySky(sb.time, wet);
        if (!prefersStill()) blow(elapsed, wet ? 1.7 : 1);
        roadMarks?.step(x, y + 0.6, z);
        wildlife?.step(dt, clock(), x, y, z);
        weather.step(dt, elapsed, sheltered);
        clouds.step(camera.position.x, isClimb ? y : 0, camera.position.z, clock());
        const struck = lightning.step(dt, wet && !sheltered, camera, !together() || amHost());
        thunder = struck ?? thunder;
        if (struck !== null && amHost()) tellDeed(DEEDS.strike, ...lightning.last());
        return wet;
      };
      /** What can be heard around a place, ten times a second. True when it was listened to this time. */
      const hearAround = (dt: number, x: number, y: number, z: number, fx: number, fz: number, speed: number, surface: RideAudioFrame["surface"], grounded: boolean, lean = 0): boolean => {
        sceneClock += dt;
        if (sceneClock <= 0.1) return false;
        sheltered = inCity && inTunnel(x, z, y);
        const cars = world
          .trafficNear(x, z, 44)
          .filter((o) => Math.abs(o.y - y) < 3)
          .map((o) => {
            const dx = o.x - x;
            const dz = o.z - z;
            const gap = Math.hypot(dx, dz) || 1;
            const closing = -((o.vx - fx * speed) * dx + (o.vz - fz * speed) * dz) / gap;
            return { gap, side: (dx * -fz + dz * fx) / gap, closing, speed: o.speed, big: o.halfLen > 3 };
          })
          .sort((a, b) => a.gap - b.gap);
        const air = world.aircraft?.() ?? { plane: Infinity, heli: Infinity };
        audio.scene({
          dt: sceneClock, night: !appliedDay, lean, plane: air.plane, heli: air.heli, speed, grounded, surface, cars, covered: sheltered,
          raining: rainRef.current, sea: world.roar?.(z) ?? 0, breaker: world.breaker?.(x, z), thunder, train: world.trainGap?.(x, z, y) ?? Infinity,
        });
        sceneClock = 0;
        thunder = null;
        return true;
      };
      /** Off the bike: no motor and no tires, and everything else carries on. */
      const aroundMe = (dt: number, x: number, y: number, z: number, yaw: number, speed: number) => {
        stepSky(dt, x, y, z);
        hearAround(dt, x, y, z, Math.sin(yaw), -Math.cos(yaw), speed, world.surfaceAt(x, z, y + 0.5), true);
        rush.step(dt, 0, 0, x, y, z, yaw);
        skids.lift();
        if (!missions) return;
        pickups?.update(missions, x, z, elapsed);
        if (powers && daily) cityFx?.update({ powers, daily, x, z, time: elapsed, dt });
      };
      const wetCheck = () => {
        const top = world.waterTop;
        const { x: cx, y: cy, z: cz } = camera.position;
        const on = top !== undefined && cy < top + 3 && world.inWater(cx, cz) && cy < (world.waterAt?.(cx, cz) ?? top) - 0.02;
        world.setUnderwater?.(on);
        /* The cloud dome and the sun with its glare are part of the sky: they go too while the camera is under water. */
        clouds.show(!on);
        sunlight.show(!on);
        if (on === under) return;
        under = on;
        /* Hardly any sun gets down there, so the shadows hold as they were instead of being drawn again every picture. */
        renderer.shadowMap.autoUpdate = !on;
        audio.setUnderwater(on);
        const el = waterRef.current;
        if (el) {
          flag(el, "on", on && top !== undefined ? "1" : "0");
          el.style.setProperty("--wet", on && top !== undefined ? (scene.fog instanceof T.Fog && scene.fog.far > 10 ? 0.14 : 0.5).toFixed(2) : "0");
        }
      };
      const draw = () => {
        if (unseen) return;
        wetCheck();
        const at = performance.now();
        paintSplats((at - drawnAt) / 1000);
        const { x, y, z } = me ?? bikeRoot.position;
        lampShadows.step(x, y, z, Math.min(0.1, (at - drawnAt) / 1000));
        sunlight.step(x, y, z, camera, Math.min(0.1, (at - drawnAt) / 1000));
        drawnAt = at;
        climbWorld?.shine(headBeam, headBeam.intensity > 0 && beam.power ? 0.75 + 0.25 * beam.power : 0);
        glare.step(camera, sunlight.shining ? sunlight.dir : null, effectsRef.current, headLight);
        if (finish) finish.draw(scene, camera, effectsRef.current && settingOf(settingsRef.current, "finish") > 0, y, elapsed);
        else renderer.render(scene, camera);
        weather.keep(camera, finish?.mirror);
        if (braced) setBlur(45, state.yaw, camera.position);
        blur.draw(blurNow, blurTo, camera, player === null && cameraRef.current === "first");
        if (!opening) filmTake();
        drawing += performance.now() - at;
      };
      if (testing) Object.assign((window as unknown as { rideInfo: object }).rideInfo, { draw, sky: (time: TimeOfDay, wet: boolean) => (setSandbox((v) => ({ ...v, time })), setRainOn(wet)) });
      /* With no street lamps the back of the bike would be a black shape, so its own colors carry a little light. */
      const plain = new Set<import("three").MeshLambertMaterial>();
      const carryLight = (on: boolean) => {
        for (const m of gameMats.values())
          if (m instanceof T.MeshLambertMaterial && !plain.has(m) && !m.emissive.getHex()) {
            plain.add(m);
            m.emissiveMap = m.map;
          }
        for (const m of plain) m.emissive.setRGB(0.05, 0.056, 0.07).add(m.color).multiplyScalar(on ? 0.05 : 0);
      };
      /* Every bike keeps less of its color after dark: this one, the field, and the one in the next lane. */
      const colors = new Map<import("three").MeshLambertMaterial, import("three").Color>();
      let disposeRiders: (() => void) | null = null;
      let dimRiders: ((k: number) => void) | null = null;
      const dimBikes = (k: number) => {
        dimRiders?.(k);
        for (const m of gameMats.values())
          if (m instanceof T.MeshLambertMaterial && !m.emissive.getHex() && !colors.has(m)) colors.set(m, m.color.clone());
        for (const [m, c] of colors) m.color.copy(c).multiplyScalar(k);
        rivalMeshes?.dim(k);
        foeBike?.dim(k);
      };
      const applySky = (time: TimeOfDay, wet: boolean) => {
        const [day, low, dawn] = [time !== "night", lowSun(time), time === "sunrise"];
        appliedTime = time;
        appliedDay = day;
        appliedRain = wet;
        dimBikes(day ? 1 : AFTER_DARK);
        if (isClimb) carryLight(!day);
        /* After dark the moon only takes the edge off: the city lights do the rest, and on the mountain the headlamp does. */
        hemi.intensity = day ? (wet ? 1.5 : (dawn ? 0.9 : low ? 0.75 : 1.25) * (isClimb ? (low ? 2.5 : 1.35) : 1)) : inTown ? 0.36 : isClimb ? 0.17 : 1.5;
        sun.intensity = day ? (wet ? 0.9 : dawn ? 2.6 : low ? 2.6 : 3.5) : inTown ? 0.5 : isClimb ? 0.24 : 1.85;
        sun.color.setHex(day ? (wet ? 0xdfe7ee : dawn ? 0xffc48f : low ? 0xff9a5c : 0xfff0d9) : inTown || isClimb ? 0x9db4ff : 0xffffff);
        scene.background = new T.Color(day ? 0x7fa8cc : 0x0a1016);
        scene.fog = new T.Fog(day ? 0x8fb2d2 : 0x0a1016, day ? 160 : 125, day ? 415 : 395);
        world.setDaylight(time, wet);
        clouds.set(time, wet);
        sunlight.set(time, wet);
        finish?.set(time, wet, (scene.fog as import("three").Fog).color, sunlight.dir);
        lampShadows.set(day);
        glare.set(day, wet);
        weather.set(wet, day, dawn && !wet ? 0.3 : 0);
      };
      const damage = createDamage(T, scene, bikeRoot);
      const chargeFx = createChargeFx(T, bikeRoot);
      chargeFxRef.current = () => {
        chargeFx.start();
        audio.fx.power();
      };
      const heading = new T.Vector3();
      const chest = new T.Vector3();
      /** Mark whatever stopped the bike. */
      const crackAhead = (x: number, z: number, fx: number, fz: number, speed: number) => {
        const floor = world.heightAt(x, z, vert.y + 0.6);
        damage.crack(chest.set(x, vert.y + 0.95, z), heading.set(fx, 0, fz), speed, floor);
        tellDeed(DEEDS.crack, x, vert.y, z, fx, fz, speed, floor);
      };
      let golden = false;
      /* Sandbox speed or power: everything still plays, nothing pays or counts. */
      let modified = false;
      /** Sandbox speed or power was used in this race or mountain try. */
      let runMod = false;
      let yardTold = false;
      /** The sandbox switch: the bike can't crash. */
      let god = false;
      let perch: Perch | null = null;
      /* Boosts fade out instead of stopping the bike dead when they end. */
      let speedBoost = 1;
      let torqueBoost = 1;
      let wheelieBest = 0;
      let airNow = 0;
      let statClock = 0;
      const bests = { topMph: 0, wheelieFt: 0, airS: 0 };
      let levelSeen = progressNow().level;
      let milesNew = 0;
      /* What the one-off challenges ask about: how this run has gone so far. */
      const newTrial = () => ({ braked: false, crashed: false, eyes: true, warm: false, last: false });
      let trial = newTrial();
      let streak = 0;
      const wonRace = () => {
        if (++streak >= 3) noteFeat("streak");
        if (choices.motorId === BUILD_DEFAULTS.motorId) noteFeat("stock");
        if (trial.eyes) noteFeat("eyes");
      };
      /** Everything measured since the last save, written down together. */
      const saveStats = () => {
        const held = tricks.best();
        noteStats({ ...bests, stoppieFt: held.stoppie * FEET_PER_M, scrapeFt: held.scrape * FEET_PER_M, pegS: held.peg, miles: localStats().miles + milesNew });
        milesNew = 0;
        keepBests(held);
      };
      /* Racers are matched to the hardware collected so far. */
      let spinShown = 0;
      const zero = newLaunch();
      const launchBest = readLaunchBest();
      let smashCount = 0;
      let smashAt = -9;
      const smashed = (pay: number) => {
        smashCount = elapsed - smashAt < 2.4 ? smashCount + pay : pay;
        smashAt = elapsed;
        showToast(`${words.city.smashed}. +${smashCount}${words.city.coinsTail}`);
      };
      const tricks = createTricks(savedBests());
      let trickOn = false;
      const passed = new Map<number, number>();
      const honked = new Map<number, number>();
      let nextHonk = 0;
      const boosted = (n: number) => Math.round(n * (powers?.times("coins", memberRef.current) ?? 1));
      const goldPay = (n: number) => boosted((n * (powers?.times("gold", memberRef.current) ?? 2)) / 2);

      /* Crash state: the bike tumbles by itself (no rider avatar), then lies there until the rider asks to get up. */
      let crashing = false;
      let crashT = 0;
      /** On foot, with the bike left standing or lying somewhere. */
      /** The bike left behind has fallen over, or was crashed. Otherwise it is on its stand. */
      let fallen = false;
      /** This try at a level ended in a crash, so the next bike waits at the start line. */
      let tryOver = false;
      let footShown = "";
      const showFoot = (now: "" | "stop" | "bail" | "walk" | "near" | "lift" | "sit" | "seated" | "over") => {
        if (now !== footShown) setFoot((footShown = now) as typeof now);
      };
      /** The sea has already been hit in this tumble, so it splashes once. */
      let splashed = false;
      /** The bench being sat on. */
      let seat: Seat | null = null;
      const benchGlow = createBenchGlow(T, ACCENT_GLOW);
      scene.add(benchGlow.group);
      const bikeGlow = createBikeGlow(T, bikeRoot, 0xffffff);
      let glowing = 0;
      /** Lights up what a click would use, and the dot with it. */
      const markUse = (what: "bike" | Seat | null, dt: number) => {
        glowing = what ? glowing + dt : 0;
        const pulse = still ? 0.5 : 0.5 - Math.cos(glowing * 5) / 2;
        benchGlow.show(what === "bike" ? null : what, pulse);
        bikeGlow(what === "bike", pulse);
        if (dotRef.current) flag(dotRef.current, "aim", what ? "on" : "");
      };
      const goDown = () => {
        crashing = true;
        boarding = 0;
        splashed = false;
        crashT = 0;
        newBikeRef.current = mountRef.current = jumpRef.current = false;
        showFoot("");
        if (burnBoxRef.current) for (const k of ["line", "on"]) flag(burnBoxRef.current, k, "0");
        rootEl?.setAttribute("data-down", "");
      };
      const getUp = () => {
        crashing = false;
        boarding = 0;
        me = null;
        seat = null;
        markUse(null, 0);
        freeMouse();
        gazing.yaw = gazing.pitch = 0;
        fallen = tryOver = false;
        newBikeRef.current = mountRef.current = jumpRef.current = false;
        showFoot("");
        rootEl?.removeAttribute("data-down");
        rootEl?.removeAttribute("data-foot");
        testNotes.crash = "";
        setCrash(false);
      };
      let crashGroundY = 0;
      let crashFw = new T.Vector3(0, 0, -1);
      let crashRight = new T.Vector3(1, 0, 0);
      const crashCamBase = new T.Vector3();
      const crashLook = new T.Vector3();
      /** Everything a tumbling bike has to stay out of: what the ride itself crashes into, and cars. */
      const crashSolid = (x: number, z: number, y: number, hint = bikeBody.pos.y - 0.4): boolean => {
        if (isDrag && -z > Drag.ROAD_END + 13) return true;
        if (world.outOfBounds(x, z) || world.collides(x, z, 0.06, hint)) return true;
        if (isDrag || hint > -1.6)
          for (const o of world.obstaclesNear(x, z, 0.2)) {
            if (o.h !== undefined && (isDrag ? y > o.h + 0.5 : y > crashGroundY + o.h)) continue;
            if (Math.hypot(o.x - x, o.z - z) < o.r + 0.05) return true;
          }
        return false;
      };
      /** When each car was last dented, so one long scrape is one hit. */
      const dented = new Map<number, number>();
      const crashMovers = (x: number, z: number): CrashMover[] =>
        world.trafficNear(x, z, 5).map((v) => ({
          ...v,
          /* The city measures a car to its bumpers, the mountain to the middle of its rounded ends. */
          halfLen: inTown ? Math.max(0, v.halfLen - v.radius) : v.halfLen,
          tall: v.kind === "car" ? 1.35 : 1.6,
          light: v.kind !== "car",
        }));
      const bikeBody = createCrashBody(T, {
        floor: (x, z, y) => world.heightAt(x, z, y),
        steep: isDrag || isClimb,
        solid: (x, z, y) => crashSolid(x, z, y),
        movers: crashMovers,
        /* A bike that is down still hits traffic, and traffic still hits it: a moving car keeps some
           of its own way on as it slides to a stop. */
        struck: (m, x, y, z, nx, nz, closing) => {
          if (closing < 2 || elapsed - (dented.get(m.id) ?? -9) < 0.7) return;
          dented.set(m.id, elapsed);
          if (m.light) world.knock?.(m.id);
          else {
            world.ram?.(m.id, x, z, -nx, -nz, closing, 0.45);
            tellDeed(DEEDS.ram, m.id, x, z, -nx, -nz, closing, 0.45);
            damage.burst(chest.set(x, Math.max(y, m.y + 0.5), z), heading.set(nx, 0.3, nz), m.y, [0xcfe6f2, 0x20252b, 0xe03a2e, 0xc9ced4], 14, 1.6 + Math.min(4, closing * 0.2));
            if (closing > 6) audio.crash(0.2 + Math.min(0.5, closing / 36), "glass");
          }
          audio.crash(0.3 + Math.min(0.8, closing / 20), "metal");
        },
      });
      /* In first person the view comes off the bike with the rider, and goes down the cliff with them. */
      const fall = createRiderFall(T, {
        floor: (x, z, y) => world.heightAt(x, z, y),
        steep: isDrag || isClimb,
        solid: (x, z, y) => crashSolid(x, z, y, y - 0.4),
        movers: (x, z) => crashMovers(x, z),
      });
      const thrown = { off: false, pitch: 0, roll: 0, eye: new T.Vector3(), from: new T.Vector3(), look: new T.Quaternion() };
      const camPos = new T.Vector3();
      const camLook = new T.Vector3();
      const fpBar = new T.Vector3();
      let fpPitch = 0;
      const camDesired = new T.Vector3();
      const camTarget = new T.Vector3();
      let camInit = false;

      const still = prefersStill();

      const onResize = () => {
        const w = host.clientWidth || window.innerWidth;
        const h = host.clientHeight || window.innerHeight;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        lens.fit(splatRef.current);
      };
      window.addEventListener("resize", onResize);
      /* Opened straight from a link, the page can still be settling when the size is first read.
         Watching the stage itself puts the picture right the moment it does. */
      const fit = new ResizeObserver(onResize);
      fit.observe(host);

      const onMission = (e: MissionEvent) => {
        const c = words.city;
        if (e.kind === "coin") {
          earnCoins(boosted(1));
          daily?.note("coin");
          audio.chime();
        } else if (e.kind === "objective") {
          earnCoins(e.objective.reward);
          showToast(`${c.goalDone}${c.goals[e.objective.kind]}. +${e.objective.reward}${c.coinsTail}`);
          if (missions) keep(MISSION_KEY, missions.save());
        } else if (e.kind === "picked") showToast(`${c.picked}${e.to}: ${e.seconds} s`);
        else if (e.kind === "delivered") {
          earnCoins(boosted(e.pay));
          if (!modified) {
            daily?.note("delivered");
            addStat("jobs");
          }
          showToast(`${c.delivered}${e.to}. +${boosted(e.pay)}${c.coinsTail}`);
        } else if (e.kind === "scrap") {
          audio.fx.tick(1);
          if (missions) keep(MISSION_KEY, missions.save());
          showToast(`${c.scrapFound}${e.bag}/${BAG}. ${c.scrapHint}`);
        } else if (e.kind === "full") showToast(c.scrapFull);
        else if (e.kind === "junked") {
          earnCoins(e.pay);
          if (!modified) {
            daily?.note("scrap", e.parts);
            addStat("parts", e.parts);
          }
          if (missions) keep(MISSION_KEY, missions.save());
          /* One spin a part, decided here and now. The show only plays it out. */
          queueRef.current = [];
          rollLootRef.current(undefined, e.parts);
          spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
          state.speedMps = 0;
          setOptionsOpen(false);
          setSandboxOpen(false);
          nextSpinRef.current();
        } else showToast(c.late);
      };

      /** The bike as a loose body from here on, with the wheels the way they stand now. */
      const letGo = (fx: number, fz: number) => {
        const flat = bikeRoot.quaternion.clone().invert();
        const wheelNow = (node: typeof rearWheel, fit: { radius: number; half: number } | undefined, radius: number): CrashWheel => ({
          at: bikeRoot.worldToLocal(node.getWorldPosition(new T.Vector3())),
          axle: new T.Vector3(0, 0, 1).applyQuaternion(node.getWorldQuaternion(new T.Quaternion())).applyQuaternion(flat).normalize(),
          radius: (fit?.radius ?? radius) + 0.004,
          half: fit?.half ?? 0.045,
        });
        bikeBody.start(bikeRoot, { x: -fx, z: -fz }, [wheelNow(rearWheel, built.fits?.rear, WHEEL_R), wheelNow(frontWheel, built.fits?.front, built.frontRadius)]);
      };
      const startCrash = (
        speed: number,
        steerDir: number,
        kind: CrashKind = "impact",
        into: Stuff = "stone",
      ) => {
        if (crashing) return;
        if (god || state.speedMps <= NO_CRASH) {
          /* Whatever was about to throw the rider is taken back to the edge, and the ride goes on. */
          wheeliePitch = Math.min(wheeliePitch, WHEELIE_LOOP * 0.9);
          wheelieRate = Math.min(0, wheelieRate);
          wheelieDrop = true;
          stoppiePitch = Math.min(stoppiePitch, 0.9);
          stoppieRate = 0;
          peg = newPeg();
          laid = newOverlean();
          return;
        }
        goDown();
        trial.crashed = true;
        reel?.stop();
        daily?.note("crash");
        const pot = flow?.crash() ?? 0;
        if (pot > 0) showToast(`${words.flow.lost}${pot}${words.city.coinsTail}`);
        /* Every crash costs a little, the city most. A sandbox ride pays nothing and costs nothing. */
        if (!modified) loseCoins(inTown ? CRASH_COINS.city + Math.min(CRASH_COINS.fast, speed * 0.6) : CRASH_COINS.away);
        if (isClimb && climb && climb.phase === "run" && climbCounts) {
          noteTry(climb.level, climb.at * 100);
          noteStats({ climbPct: roadShare(climb.level, climb.at) });
          if (!beam.power && !appliedDay && roadShare(climb.level, climb.at) >= 50) noteFeat("dark");
        }
        jolt = 0;
        towWant = tow = 0;
        wheelieBest = 0;
        testNotes.crash = kind;
        wheelieRef.current?.toggleAttribute("hidden", true);
        trickRef.current?.toggleAttribute("hidden", true);
        tricks.drop();
        keepBests(tricks.best());
        blurNow = 0;
        const yaw = state.yaw;
        const fx = Math.sin(yaw);
        const fz = -Math.cos(yaw);
        crashFw = new T.Vector3(fx, 0, fz);
        crashRight = new T.Vector3(-fz, 0, fx);
        crashGroundY = world.heightAt(bikeRoot.position.x, bikeRoot.position.z, bikeRoot.position.y + 0.6);
        /* Crash camera stays put behind the impact and watches the tumbling bike. */
        crashCamBase.set(
          bikeRoot.position.x - fx * 6.2 + crashRight.x * 1.8,
          3.0 + Math.max(0, crashGroundY),
          bikeRoot.position.z - fz * 6.2 + crashRight.z * 1.8,
        );
        const chance = Math.sin(elapsed * 13.7 + 3);
        const flip = chance > 0 ? 1 : -1;
        bikeRoot.updateMatrixWorld(true);
        /* The crash takes over with the lean, slide and pitch the bike had, not standing up straight:
           all of it moves onto the root, so the drawn bike and the one that hits things are the same. */
        thrown.off = false;
        thrown.eye.copy(tilt.localToWorld(new T.Vector3(0, 1.55, 0.36)));
        const held = tilt.matrixWorld.clone();
        pitchNode.rotation.x = 0;
        tilt.rotation.set(0, 0, 0);
        bikeRoot.updateMatrixWorld(true);
        held.multiply(tilt.matrixWorld.clone().invert()).multiply(bikeRoot.matrixWorld).decompose(bikeRoot.position, bikeRoot.quaternion, bikeRoot.scale);
        bikeRoot.updateMatrixWorld(true);
        letGo(fx, fz);
        /* The bike goes down but keeps going: it slides on at the speed it had, to the outside of
           the bend. Whatever it hits takes only the part of the speed that points into it. */
        const carry = Math.min(70, Math.max(2.6, state.speedMps));
        const over = kind === "loopout" || kind === "flipped";
        const struck = kind === "car" || kind === "tree" || kind === "wall" || kind === "impact";
        /* Round a trunk or a bumper instead of stopping dead against it. */
        const past = struck ? flip * (1.2 + carry * 0.22) : -steerDir * carry * 0.14;
        bikeBody.vel
          .copy(crashFw)
          .multiplyScalar(carry * (struck ? 0.85 : 0.95) + 0.8)
          .addScaledVector(crashRight, past)
          .add(new T.Vector3(0, (struck ? 2.3 : 1.2) + Math.min(2.4, carry * 0.1), 0));
        /* Into the sea the bike stops pushing forward and goes under. */
        if (kind === "water") bikeBody.vel.multiplyScalar(0.45).add(new T.Vector3(2.8, -3, 0));
        if (over) bikeBody.ang.copy(crashRight).multiplyScalar(2.2 + Math.min(1.4, carry * 0.08));
        else bikeBody.ang.set(0, -steerDir * 1.6 - past * 0.12, 0).addScaledVector(crashFw, (steerDir ? Math.sign(steerDir) : flip) * (3.8 + Math.abs(chance) * 1.8 + Math.min(2, carry * 0.07))).addScaledVector(crashRight, struck || kind === "endo" || kind === "nosedive" ? -2.4 : 0);
        if (kind === "water") bikeBody.ang.multiplyScalar(0.55);
        /* The rider: over the bars when the front stops, off the back when it loops, and down on the inside when it lets go. */
        const front = struck || kind === "endo" || kind === "nosedive";
        thrown.pitch = over ? -3.4 : front ? 3.6 + Math.min(4, carry * 0.16) : 1.6;
        thrown.roll = (steerDir ? Math.sign(steerDir) : flip) * (front || over ? 2 : 4.6 + Math.min(2.5, carry * 0.1));
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        stoppieRef.current = false;
        nextSlide = 0;
        burnoutNow = spun = false;
        invuln = 0;
        setCrash(true);
        /* One crash cue per impact, louder for faster hits. Separate from landing. Water gets its own splash. */
        const bang = 0.35 + Math.min(1, speed / 18) * 0.75 + (kind === "loopout" ? -0.1 : 0.1);
        if (kind === "water") audio.splash(bang);
        else audio.crash(bang, ["loopout", "endo", "nosedive", "flipped", "hard"].includes(kind) ? "ground" : kind === "car" ? "metal" : kind === "tree" ? hitWhat : into);
        /* A car is bodywork and windows. */
        if (kind === "car" && !isCourse && speed > 5) audio.crash(0.25 + Math.min(0.6, speed / 30), "glass");
      };

      const respawn = () => {
        const spot = backWithFriends();
        if (spot) {
          /* A throttle still held down carries on, as it does after any crash. */
          const [keys, touch] = [keysRef.current, touchRef.current];
          relocate(spot.x, spot.z, spot.yaw, spot.y);
          keysRef.current = keys;
          touchRef.current = touch;
          return;
        }
        getUp();
        invuln = 1.3;
        state.speedMps = 0;
        state.leanRad = 0;
        state.headingRad = 0;
        state.x = safe.x;
        state.z = safe.z;
        state.yaw = safe.yaw;
        vert = createVerticalState(world.heightAt(safe.x, safe.z, safeHintY));
        skids.cut();
        scratches.cut();
        bikeRoot.position.set(safe.x, vert.y + 0.02, safe.z);
        bikeRoot.rotation.set(0, -safe.yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        peg = newPeg();
        laid = newOverlean();
        wasLoose = false;
        steerNow = 0;
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        state.brakeBuild = 0;
        /* The rotors cool while the bike lies there. */
        state.brakeHeat *= 0.5;
        state.rearHeat = (state.rearHeat ?? 0) * 0.5;
        state.coastBlend = 0;
        state.slideRad = 0;
        nextSlide = 0;
        stoppieRef.current = false;
        camera.fov = cameraRef.current === "first" ? 70 : 62;
        camera.updateProjectionMatrix();
        camInit = false;
        if (speedRef.current) say(speedRef.current, "0");
      };

      /* Test hook (?ridetest=1): put the bike on any road point, with the same reset as a
         spawn. Only reachable from the query flag; normal rides never use it. */
      const relocate = (x: number, z: number, yaw: number, hintY?: number) => {
        getUp();
        keysRef.current = { up: false, down: false, left: false, right: false };
        touchRef.current = { throttle: false, brake: false, left: false, right: false };
        wheeliePitch = 0;
        tip = { angle: 0, rate: 0 };
        wheelieRate = 0;
        wheelieWasUp = false;
        stoppiePitch = 0;
        stoppieRate = 0;
        stoppieWasUp = false;
        stoppieHoldSpeed = 0;
        stoppieDrive = 1;
        stoppieRef.current = false;
        nextSlide = 0;
        state.speedMps = 0;
        state.leanRad = 0;
        state.headingRad = 0;
        state.slideRad = 0;
        state.brakeBuild = 0;
        state.brakeHeat = state.rearHeat = 0;
        state.coastBlend = 0;
        state.x = x;
        state.z = z;
        state.yaw = yaw;
        safe = { x, z, yaw };
        safeClock = 0;
        const hint = hintY ?? world.heightAt(x, z);
        vert = createVerticalState(hint);
        safeHintY = hint;
        skids.cut();
        scratches.cut();
        const sfx = Math.sin(yaw);
        const sfz = -Math.cos(yaw);
        bikeRoot.position.set(x - sfx * REAR_ABS, vert.y + 0.02, z - sfz * REAR_ABS);
        bikeRoot.rotation.set(0, -yaw, 0);
        bikeRoot.quaternion.setFromEuler(bikeRoot.rotation);
        pitchNode.rotation.x = 0;
        tilt.rotation.z = 0;
        tilt.rotation.y = 0;
        peg = newPeg();
        laid = newOverlean();
        grime = cleanTires();
        wasLoose = false;
        steerNow = 0;
        world.update(x, z, clock());
        testNotes.pos = `${Math.round(x)},${Math.round(z)}`;
        testNotes.yaw = yaw.toFixed(3);
        testNotes.speed = "0.00";
        testNotes.slide = "0.00";
        testNotes.spawnReady = "0";
        testHold = 0.35;
        invuln = 1.6;
        camInit = false;
        if (speedRef.current) say(speedRef.current, "0");
      };
      /* ---------------- the course clock */
      let run = newRun(lapsRef.current);
      let best = isCourse ? bestLap(track.id) : null;
      let countShown = 3;
      /** Stays up from the moment a gate goes by until the bike is through it: which way it is, and how far. */
      let missing = false;
      const warnMiss = (gate: { x: number; z: number } | null) => {
        const el = missRef.current;
        if (!el) return;
        if (!!gate !== missing) {
          missing = !!gate;
          if (missing) audio.warn(true);
          testNotes.missed = missing ? "1" : "0";
        }
        showIf(el, missing);
        if (!gate) return;
        const [dx, dz] = [gate.x - state.x, gate.z - state.z];
        const turn = Math.round(((Math.atan2(dx, -dz) - state.yaw) * 180) / Math.PI / 6) * 6;
        const arrow = el.firstElementChild as SVGElement;
        if (arrow.dataset.turn !== String(turn)) {
          arrow.dataset.turn = String(turn);
          arrow.style.transform = `rotate(${turn}deg)`;
        }
        if (missFarRef.current) say(missFarRef.current, `${Math.round((Math.hypot(dx, dz) * 3.281) / 10) * 10}${words.missedFeet}`);
      };
      let lapRecord = false;
      const bossOn = () => bossRef.current && !bossBeaten();
      const tellPrints = (n: number, lead = "") => {
        setPaidPrints({ n, lead });
      };
      let rivals = isCourse ? createRivals(Math.random, run.laps, track, bossOn(), 0, bossDay.who) : [];
      /** The gear score stickers of everyone on the grid. */
      const tellField = () =>
        setFoes(rivals.map((r) => ({ name: r.boss ? bossName : words.riders[r.who], gear: gearOf(r.who, gearRef.current, r.boss), mark: r.boss ? BOSS_MARKS[bossDay.who % BOSS_MARKS.length] : RIDER_MARKS[r.who] })));
      if (isCourse) tellField();
      /** Smoke off the back tire of a rider warming it up. */
      let foeSmoke = 0;
      /* Every other bike says where it is as it moves, and the sound picks out the nearest. */
      const heard: HeardBike[] = [];
      const hear = (b: Pick<HeardBike, "id" | "x" | "z" | "speed"> & Partial<HeardBike>) => heard.push({ top: specRef.current.topSpeedMps, slip: 0, scrape: 0, loose: false, ...b });
      const playOthers = (dt: number) => {
        audio.others(heard, state, dt);
        testNotes.others = heard.map((b) => `${b.id}:${b.slip.toFixed(1)}/${b.scrape.toFixed(1)}`).join(" ");
        heard.length = 0;
      };
      const smokeFoes = (dt: number, at: { x: number; y: number; z: number; yaw: number }[]) => {
        foeSmoke -= dt;
        if (foeSmoke > 0 || !at.length) return;
        foeSmoke = 0.035;
        const p = at[Math.floor(Math.random() * at.length)];
        const [fx, fz] = [Math.sin(p.yaw), -Math.cos(p.yaw)];
        spawnPuff(p.x - fx * 0.65, p.y, p.z - fz * 0.65, fx, fz, track === DIRT ? "dirt" : "road");
      };
      /* A red marker over the boss, so nobody has to guess which one it is. */
      const bossMark = isCourse ? new T.Mesh(new T.ConeGeometry(0.24, 0.5, 4).rotateX(Math.PI), new T.MeshBasicMaterial({ color: 0xff3b6b })) : null;
      if (bossMark) {
        bossMark.visible = false;
        scene.add(bossMark);
      }
      /* And an aura to suit the name. Only made when the boss is on this map today. */
      const aura = bossHere ? createBossAura(T, scene, bossDay.who, still) : null;
      const markBoss = (dt: number) => {
        const chief = rivals.find((r) => r.boss);
        if (!bossMark) return;
        bossMark.visible = !!chief && !take;
        if (!chief || take) return aura?.step(dt, null);
        const at = rivalPose(chief, track);
        bossMark.position.set(at.x, at.y + 2.1, at.z);
        bossMark.rotation.y = performance.now() / 500;
        aura?.step(dt, { x: at.x, y: at.y, z: at.z, yaw: at.yaw, speed: chief.down > 0 ? 0 : chief.speed });
      };
      const rivalMeshes = isCourse ? createRivalMeshes(T, scene, track) : null;
      let place = 1;
      /* Coins, boost pads and corner targets, and a shove for getting the start just right. */
      const extras = isCourse ? createExtras(track, circuit?.extras ?? DIRT_EXTRAS) : null;
      let throttleAt = -9;
      let throttleWas = false;
      let goAt = Number.NaN;
      let launch = 0;
      let inMud = false;
      const ghost = isCourse ? createGhost(T, scene, choices, track.id) : null;
      /* ---------------- highlights */
      const reel = isCourse || isClimb ? createReel() : null;
      const listMoments = () => setMoments((reel?.moments() ?? []).map(({ kind, secs, far }) => ({ kind, secs, far })));
      let savedFor = 0;
      let savedShown = 0;
      let replayAt = 0;
      let replayRate = 1;
      let sprayLight = 1;
      const dropClip = () => {
        saver?.cancel();
        saver = null;
      };
      const endReplay = () => {
        dropClip();
        player = null;
        camInit = false;
        camera.fov = 62;
        camera.updateProjectionMatrix();
        appliedDensity = Number.NaN;
        setReplay(null);
      };
      const answerReplay = (ask: NonNullable<typeof replayAskRef.current>, now: number) => {
        if (ask.exit) return endReplay();
        const list = reel?.moments() ?? [];
        if (ask.play !== undefined && list[ask.play]) {
          endTake();
          const view = player?.view ?? "facing";
          dropClip();
          player = createPlayer(list[ask.play], (x, z, y) => world.heightAt(x, z, y));
          player.look(view);
          viewShown = view;
          replayAt = now;
          /* Today's traffic is not where it was: the road is left empty instead. */
          world.setTrafficDensity(0);
          wheelieRef.current?.toggleAttribute("hidden", true);
          setWind(0);
          setReplay({ at: ask.play, view, rate: replayRate, saving: null, file: null, failed: false });
        }
        if (!player) return;
        if (ask.view) {
          player.look(ask.view);
          viewShown = ask.view;
          setReplay((r) => r && { ...r, view: ask.view!, file: null });
        }
        if (ask.rate) {
          replayRate = ask.rate;
          setReplay((r) => r && { ...r, rate: ask.rate!, file: null });
        }
        if (ask.save && !saver) {
          player.rewind();
          savedFor = savedShown = 0;
          try {
            saver = startClip(renderer.domElement, audio.capture(), momentName(player.moment), words.replay.brand);
            setReplay((r) => r && { ...r, saving: 0, failed: false });
          } catch {
            setReplay((r) => r && { ...r, failed: true });
          }
        }
      };
      const field = rivals.map((r) => ({ ...r, vert: { ...r.vert }, tip: { ...r.tip } }));
      /** One frame of the replay. The ride itself stands still behind it. */
      const playReplay = (now: number) => {
        if (!player) return;
        /* On a slow device it drops pictures rather than running slow. */
        const dt = Math.min(0.25, Math.max(0, (now - replayAt) / 1000));
        replayAt = now;
        elapsed += dt;
        const ended = player.step(dt * replayRate);
        const { pose, field: others } = player.pose();
        const [x, y, z, yaw, s] = [pose[F.x], pose[F.y], pose[F.z], pose[F.yaw], pose[F.speed]];
        const [fx, fz] = [Math.sin(yaw), -Math.cos(yaw)];
        blurNow = 0;
        bikeRoot.position.set(pose[0], pose[1], pose[2]);
        bikeRoot.quaternion.set(pose[F.qx], pose[F.qx + 1], pose[F.qx + 2], pose[F.qx + 3]);
        pitchNode.rotation.x = pose[F.pitch];
        tilt.rotation.z = pose[F.lean];
        tilt.rotation.y = pose[F.twist];
        tilt.position.y = pose[F.tiltY];
        rearWheel.rotation.z = pose[F.rear];
        frontWheel.rotation.z = pose[F.front];
        built.setSteer(pose[F.bar]);
        built.setSuspension(pose[F.fork], pose[F.shock]);
        built.setTail(pose[F.tail], pose[F.reach]);
        built.setPeg(pose[F.crank]);
        built.setBrake(pose[F.brake]);
        built.setDisplay(mphOf(s));
        field.forEach((r, i) => {
          r.who = rivals[i].who;
          readRival(r, others, i);
        });
        rivalMeshes?.update(field, dt);
        const fire = pose[F.fire];
        scrape.step(dt, effectsRef.current && fire > 0.3 ? fire : 0, pose[F.sx], pose[F.sx + 1], pose[F.sx + 2], fx, fz, s);
        scrapeClock -= dt;
        audio.setGrate(fire > 0.3 ? fire : 0, pose[F.soft] > 0.5);
        if (fire > 0.3 && scrapeClock <= 0) {
          scrapeClock = 0.14 + Math.random() * 0.12;
          audio.fx.grind();
        }
        const ground = GROUNDS[pose[F.ground]] ?? "road";
        if (!prefersStill()) {
          spray.step(dt, {
            x, y: y + 0.02, z, fx, fz, speed: s, grounded: pose[F.air] < 0.5, front: pose[F.nose] > 0.5, ground, rain: pose[F.wet] > 0.5,
            first: cameraRef.current === "first", pool: pose[F.pool], throttle: pose[F.throttle], slide: pose[F.slide], light: sprayLight,
          });
        }
        puffClock -= dt;
        if (pose[F.puff] > 0.5 && puffClock <= 0) {
          puffClock = 0.05;
          spawnPuff(pose[F.sx], y, pose[F.sx + 2], fx, fz, ground);
        }
        stepPuffs(dt);
        if (!prefersStill()) blow(elapsed, appliedRain ? 1.7 : 1);
        world.update(x, z, elapsed, y);
        headLight.position.set(x + fx * 3.4, y + 1.35, z + fz * 3.4);
        headBeam.position.set(x + fx * 0.9, y + 1.25, z + fz * 0.9);
        headBeam.target.position.set(x + fx * 13, y, z + fz * 13);
        audio.setGrate(0, false);
        audio.setSkid(0);
        audio.update({
          dt,
          speed: s,
          topSpeed: specRef.current.topSpeedMps,
          throttle: pose[F.throttle],
          brake: pose[F.brake],
          surface: pose[F.soft] > 0.5 ? "dirt" : "road",
          wheelie: player.moment.kind === "wheelie",
          airborne: pose[F.air] > 0.5,
          paused: false,
        });
        const cam = player.camera(dt);
        camera.up.set(0, 1, 0);
        camera.position.set(cam.eye.x, cam.eye.y, cam.eye.z);
        camera.lookAt(cam.at.x, cam.at.y, cam.at.z);
        if (camera.fov !== cam.fov) {
          camera.fov = cam.fov;
          camera.updateProjectionMatrix();
        }
        weather.step(dt, elapsed, false);
        clouds.step(camera.position.x, isClimb ? y : 0, camera.position.z, elapsed);
        draw();
        if (!saver) return;
        saver.draw();
        savedFor += dt;
        const share = Math.min(1, savedFor / player.lasts);
        if (share - savedShown > 0.04) {
          savedShown = share;
          setReplay((r) => r && { ...r, saving: share });
        }
        if (!ended) return;
        const done = saver;
        saver = null;
        const kind = player.moment.kind;
        done.finish().then(
          (blob) => {
            if (disposed || !player) return;
            const file = download(blob, kind);
            setReplay((r) => r && { ...r, saving: null, file });
          },
          () => setReplay((r) => r && { ...r, saving: null, failed: true }),
        );
      };
      const restartCourse = () => {
        reel?.reset();
        setMoments([]);
        ghost?.restart();
        lapRecord = false;
        run = newRun(lapsRef.current);
        runMod = false;
        extras?.reset();
        goAt = Number.NaN;
        launch = 0;
        freshStart();
        rivals = friendlyRef.current === "vs" ? [] : friendlyRef.current === "room" ? (botsHere() ? createRivals(Math.random, run.laps, track, false, 4 - botsHere()) : []) : createRivals(Math.random, run.laps, track, bossOn(), 0, bossDay.who);
        tellField();
        countShown = 3;
        relocate(track.START.x, track.START.z, track.START.yaw);
        testHold = 0;
        courseWorld?.setNextGate(0);
        courseWorld?.setLights?.(3);
        if (clockRef.current) say(clockRef.current, clockOf(0));
        setCourse({ count: 3, gate: 0, lap: 0, laps: run.laps, result: null });
      };
      /* ---------------- the mountain run */
      let climb = climbWorld && !roamRef.current ? newClimb(climbRef.current) : null;
      let climbCounts = true;
      let marks = 0;
      let climbPaid = 0;
      let rolling = false;
      /** Free roam: to the spot that was picked, or back onto the nearest piece of road. */
      let roamAt = -1;
      let roamTold = 0;
      const startRoam = () => {
        const map = climbWorld!.map;
        climb = null;
        beginPack();
        setMoving((rolling = false));
        climbWorld!.setLevel(null, !together());
        setClimbed(null);
        const to = roamToRef.current;
        roamToRef.current = null;
        const s = map.locate(state.x, state.z)?.s ?? 0;
        const back = Math.cos(state.yaw - map.yawAt(s)) < 0;
        const at = to !== null ? roamSpot(map, to) : ((p) => ({ ...p, yaw: p.yaw + (back ? Math.PI : 0) }))(map.pointAt(s, back ? -LANE : LANE));
        relocate(at.x, at.z, at.yaw);
        testHold = 0;
        invuln = 0;
        chargeRef.current = 1;
        roamTold = 0;
      };
      const stepRoam = (dt: number) => {
        roamTold -= dt;
        if (roamTold > 0 || !climbWorld) return;
        roamTold = 0.25;
        const map = climbWorld.map;
        const here = map.locate(state.x, state.z);
        if (!here) return;
        const { views, roam: say2 } = words.mountain;
        if (roamPlaceRef.current) say(roamPlaceRef.current, map.placeAt(here.s));
        if (roamFeetRef.current) say(roamFeetRef.current, `${(Math.round(map.feetAt(here.s) / 10) * 10).toLocaleString("en-US")}${say2.feet}`);
        /* The next one the way the bike is facing, or the nearest behind when there are no more. */
        const way = Math.cos(state.yaw - map.yawAt(here.s)) < 0 ? -1 : 1;
        const inLot = map.lots.findIndex((l) => Math.abs(l.s - here.s) < LOT.half + 6 && here.d * l.side > ROAD_EDGE);
        if (inLot >= 0 && inLot !== roamAt) showToast(`${views.names[inLot]}. ${Math.round(map.feetAt(here.s)).toLocaleString("en-US")}${say2.feet}.`);
        roamAt = inLot;
        const gaps = map.lots.map((l, i) => ({ i, gap: (l.s - here.s) * way })).filter((v) => v.i !== inLot && Math.abs(v.gap) > 30);
        const next = gaps.filter((v) => v.gap > 0).sort((a, b) => a.gap - b.gap)[0] ?? gaps.sort((a, b) => b.gap - a.gap)[0];
        if (roamNextRef.current && next) say(roamNextRef.current, `${views.names[next.i]}, ${(Math.abs(next.gap) / 1609.344).toFixed(1)}${next.gap > 0 ? say2.ahead : say2.behind}`);
      };
      const startClimb = () => {
        if (!climbWorld) return;
        /* A crash only ends the try. What came before it can still be watched from the start line. */
        if (climb?.phase === "done") reel?.reset();
        else reel?.stop();
        listMoments();
        freshStart();
        if (roamRef.current) return startRoam();
        climb = newClimb(climbRef.current);
        climbCounts = !friendlyRef.current;
        runMod = false;
        beginPack();
        marks = climbPaid = 0;
        setMoving((rolling = false));
        climbWorld.setLevel(climbRef.current, !together() || (friendlyRef.current === "room" && amHost()));
        setTries(levelBest(climbRef.current));
        const at = startOf(climbWorld.map, climbRef.current);
        relocate(at.x, at.z, at.yaw);
        testHold = 0;
        invuln = 0;
        chargeRef.current = 1;
        if (clockRef.current) say(clockRef.current, clockOf(0));
        if (pctRef.current) say(pctRef.current, "0%");
        climbBarRef.current?.style.setProperty("--at", "0");
        setClimbed(null);
      };
      /* ---------------- the corner map, every frame */
      let corner: ReturnType<typeof createMinimap> | null = null;
      let legShown = -1;
      const drawCorner = () => {
        const canvas = mapRef.current;
        if (!canvas) return;
        corner ??= createMinimap(canvas, world.sampleMinimap(state.x, state.z, 0), isClimb ? { radius: 190, road: 10 } : isCourse ? { radius: isCircuit ? 170 : 130, road: isCircuit ? 14 : 11 } : { radius: 150, road: 15 });
        if (isDrag) {
          const long = strip.phase === "free" ? Drag.ROAD_END : strip.meters;
          corner.bar([-state.z / long, ...(foe ? [foe.s / long] : [])], strip.phase === "free" ? "" : words.dragDistances[dragRef.current.distance]);
          return;
        }
        const leg = sprint && sprint.phase !== "done" ? sprint.next : -1;
        if (leg !== legShown) corner.route((legShown = leg) < 0 ? null : streetLine.slice(leg));
        corner.draw(state, blipsNow());
      };
      /** Ways onto the highway from the street, ways off it from up there. The closest one stays on the rim of the corner map. */
      const rampBlips = (all: boolean): Blip[] => {
        const high = vert.y > 6;
        const list = (all ? [...RAMP_FEET.map((p) => ({ p, up: true })), ...RAMP_TOPS.map((p) => ({ p, up: false }))] : (high ? RAMP_TOPS : RAMP_FEET).map((p) => ({ p, up: !high }))).map(({ p, up }) => ({ x: p.x, z: p.z, color: "", ramp: up ? ("up" as const) : ("down" as const), gap: Math.hypot(p.x - state.x, p.z - state.z) }));
        const near = Math.min(...list.map((b) => b.gap));
        return list.map((b) => ({ ...b, keep: b.gap === near }));
      };
      const blipsNow = (whole = false): Blip[] => {
        const blips: Blip[] = [...(inTown && !sprint ? rampBlips(whole) : []), ...blipOthers];
        if (sprint && sprint.next < STREET.length) blips.push({ x: STREET[sprint.next][0], z: STREET[sprint.next][1], color: "#ffffff", r: 5, keep: true });
        if (isCourse) {
          for (const q of take ? [] : rivals) blips.push({ ...rivalPose(q, track), color: "#ff7a6b", r: 3.6 });
          if (run.next < track.GATES.length) blips.push({ ...track.pointAt(track.GATES[run.next]), color: "#2ee6a0", r: 4, keep: true });
        }
        if (missions) {
          const part = missions.scrapTarget({ x: state.x, y: vert.y, z: state.z });
          blips.push({ x: part.x, z: part.z, color: "#7dff5a", r: 4.4, keep: true });
          const job = missions.target();
          if (job) blips.push({ x: job.x, z: job.z, color: "#23e6ff", r: 4.4, keep: true });
        }
        return blips;
      };
      drawMapRef.current = () => {
        const canvas = bigMapRef.current;
        if (!canvas) return;
        const big = createMinimap(canvas, world.sampleMinimap(state.x, state.z, 0), { radius: 1, road: isClimb ? 8 : 15 });
        if (sprint && sprint.phase !== "done") big.route(streetLine.slice(sprint.next));
        const names = isClimb && climbWorld ? [...climbWorld.map.sides.filter((q) => !q.name.endsWith("Trail")).map((q) => ({ ...climbWorld!.map.pointAt(q.s, 90), text: q.name })), ...climbWorld.map.lots.map((l, i) => ({ ...climbWorld!.map.pointAt(l.s, l.side * 90), text: words.mountain.views.names[i] }))] : inTown ? CITY_NAMES.map((l) => ({ x: l.x, z: l.z, text: l.name })) : [];
        big.full(state, isDrag && foe ? [{ x: -Drag.LANE_X, z: -foe.s, color: "#ff7a6b" }] : blipsNow(true), names);
      };
      let laneSeen = "lane";
      let laneHeld = 0;
      let laneTold = -9;
      let cleanShown = 100;
      let slipShown = "";
      const runClimb = (dt: number) => {
        if (roamRef.current) return stepRoam(dt);
        if (!climb || !climbWorld || crashing) return;
        if (climb.phase === "run" && !rolling) setMoving((rolling = true));
        const event = stepClimb(climb, climbWorld.map, state.x, state.z, state.speedMps, dt);
        if (climb.phase === "run" && modified) climbCounts = false;
        if (clockRef.current && climb.phase === "run") say(clockRef.current, clockOf(climb.time));
        /* Every tenth of the level pays on the spot, and a crash doesn't take it back. */
        while (climb.phase === "run" && marks < MARKS - 1 && climb.at * MARKS >= marks + 1) {
          marks++;
          if (climbCounts) {
            const pay = boosted(markPay(climb.level, marks));
            earnCoins(pay);
            climbPaid += pay;
            audio.combo(marks / MARKS);
            showToast(`${marks * (100 / MARKS)}%. +${pay}${words.city.coinsTail}`);
          }
        }
        const pct = `${Math.floor(climb.at * 100)}%`;
        if (pctRef.current) say(pctRef.current, pct);
        climbBarRef.current?.style.setProperty("--at", climb.at.toFixed(4));
        const clean = Math.floor(cleanShare(climb) * 100);
        if (clean !== cleanShown && climbBarRef.current && cleanRef.current) {
          cleanShown = clean;
          say(cleanRef.current, `${clean}%`);
          climbBarRef.current.style.setProperty("--clean", String(clean / 100));
          flag(climbBarRef.current, "clean", clean >= 90 ? "good" : clean >= 70 ? "fair" : "poor");
        }
        /* Each time out of the lane leaves its own mark on the progress bar, where it happened. */
        const slips = slipsOf(climb);
        const slipKey = slips.length ? `${slips.length}:${slips[slips.length - 1].to.toFixed(3)}` : "";
        if (slipKey !== slipShown && slipsRef.current) {
          slipShown = slipKey;
          const at = (v: number) => `${(v * 100).toFixed(2)}%`;
          slipsRef.current.style.background = slips.length
            ? `linear-gradient(90deg, ${slips.map((q) => ((c) => `transparent ${at(q.from)}, ${c} ${at(q.from)} ${at(Math.max(q.to, q.from + 0.006))}, transparent ${at(Math.max(q.to, q.from + 0.006))}`)(q.off ? "#ff4a3d" : "#ffb020")).join(", ")})`
            : "";
        }
        const spot = climbWorld.map.locate(state.x, state.z);
        /* The shoulder counts as off the road, whichever side it is on. */
        const seen = climb.phase !== "run" ? "lane" : climb.where === "out" && spot && Math.abs(spot.d) > ROAD_EDGE + 0.15 ? "off" : climb.where;
        laneHeld = seen === laneSeen ? laneHeld + dt : 0;
        laneSeen = seen;
        const bar = climbBarRef.current;
        /* A wheel over the line for a blink says nothing. Coming back clears the sign at once. */
        if (bar && bar.dataset.lane !== seen && (seen === "lane" || laneHeld > 0.15)) {
          flag(bar, "lane", seen);
          if (seen !== "lane") {
            /* Stays on after the sign clears, so it fades out in its own color. */
            flag(bar, "warn", seen === "out" ? "out" : "off");
            if (laneTitleRef.current) say(laneTitleRef.current, words.mountain.where[seen].title);
            if (laneNoteRef.current) say(laneNoteRef.current, words.mountain.where[seen].note);
            if (elapsed - laneTold > 1.2) {
              laneTold = elapsed;
              audio.warn(seen !== "out");
            }
          }
        }
        if (bar && spot && seen !== "lane") {
          /* The arrow points back to the lane from wherever the bike is facing. */
          const back = climbWorld.map.pointAt(seen === "skipped" ? climb.reach : spot.s + 7, LANE);
          const turn = Math.atan2(back.x - state.x, -(back.z - state.z)) - state.yaw;
          bar.style.setProperty("--turn", `${((Math.atan2(Math.sin(turn), Math.cos(turn)) * 180) / Math.PI).toFixed(0)}deg`);
          flag(bar, "side", Math.sin(turn) > 0 ? "left" : "right");
        }
        if (event !== "finish") return;
        if (recordingRef.current) reel?.finish();
        listMoments();
        if (finishFriendly(climb.time)) return;
        if (pack.length) setPackPlace([1 + pack.filter((r) => r.finish !== null || r.s >= spanOf(climb!.level)[1]).length, pack.length + 1]);
        const old = levelBest(climb.level);
        const { best, record } = climbCounts ? noteTry(climb.level, 100, climb.time) : { best: old, record: false };
        audio.fx.power();
        setTries(best);
        if (climbCounts) {
          const pay = boosted(markPay(climb.level, MARKS) + finishPay(climb.level, cleanShare(climb)));
          earnCoins(pay);
          climbPaid += pay;
          if (climb.level === "full" && !beam.power && !appliedDay) noteFeat("blind");
          noteStats({ climbPct: roadShare(climb.level, 1), ...(climb.level === "full" ? { climbS: climb.time } : null) });
          addStat("races");
          tellPrints(climb.level === "full" && slipsOf(climb).length === 0 ? earnPrints("road") : 0);
          spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
          climbLootRef.current(climb.level, cleanShare(climb));
        } else if (luckyRef.current && runMod && !friendlyRef.current) {
          spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
          climbLootRef.current(climb.level, cleanShare(climb));
        }
        setClimbed({ paid: climbPaid, time: climb.time, best: best.time ?? null, record, counted: climbCounts, topMph: mphOf(climb.topMps), clean: Math.floor(cleanShare(climb) * 100), slips: slipsOf(climb).length });
      };
      /** The rider pressed Respawn: a short fade, then back to the start on the mountain, back on the road anywhere else. */
      const underfoot: FootGround = {
        floor: (x, z, y) => world.heightAt(x, z, y),
        solid: (x, z, y) => crashSolid(x, z, y + 0.5, y) || !!world.propAt?.(x, y + 0.3, z, 0.02),
        water: (x, z) => world.inWater(x, z),
        top: world.waterAt,
        /* Buildings have a top to stand on, and so does a parked car. A tree does not. */
        roof: (x, z, y) => {
          if (world.outOfBounds(x, z)) return null;
          const top = world.roofAt?.(x, z) ?? null;
          if (top !== null) return top;
          const prop = world.propAt?.(x, y + 0.3, z, 0.33);
          if (prop) return prop.kind === "lamp" || prop.kind === "meter" ? null : prop.y + PROP_SPECS[prop.kind].h;
          for (const o of world.obstaclesNear(x, z, 0.3))
            if (o.h !== undefined && Math.hypot(o.x - x, o.z - z) < o.r + 0.33) return isDrag ? o.h : world.heightAt(o.x, o.z, y + 0.6) + o.h;
          return null;
        },
        movers: crashMovers,
        edge: (x, z) => world.outOfBounds(x, z),
      };
      /** A dry, open spot for a bike: as close as it gets to one of these. */
      const openSpot = (x: number, z: number, y: number) =>
        !world.inWater(x, z) && !world.outOfBounds(x, z) && !crashSolid(x, z, y + 0.5, y) && Math.abs(world.heightAt(x, z, y + 0.6) - y) < 1.5;
      /* The stand swings out under a parked bike, and the bike settles over onto it. */
      let stand: ReturnType<typeof createKickstand> | null = null;
      let standing = 0;
      let settling = true;
      const stepStand = (down: boolean, dt: number) => {
        settling = down;
        if (!stand && bikeRoot.getObjectByName("ub_peg_left")) stand = createKickstand(T, modelRoot, -0.02);
        const was = standing;
        standing = clampNum(standing + (down ? dt / 0.75 : -dt / 0.6), 0, 1);
        stand?.set(glideBy(standing / 0.45));
        if (down && was < 0.45 && standing >= 0.45) audio.fx.foot.stand();
      };
      const glideBy = (t: number) => {
        const k = clampNum(t, 0, 1);
        return k * k * (3 - 2 * k);
      };
      /** How far over the bike is on its stand: it drops onto it, and gives a little. */
      const standLean = () => {
        /* Coming up off it is one smooth push, with none of the rocking it does going down. */
        if (!settling) return STAND_LEAN * standing ** 3 * (standing * (standing * 6 - 15) + 10);
        const k = clampNum((standing - 0.4) / 0.6, 0, 1);
        return STAND_LEAN * (glideBy(k * 1.25) + Math.sin(k * Math.PI * 3) * 0.14 * (1 - k));
      };
      /* Getting on and off, the eyes travel from where they were instead of jumping. */
      const glide = { t: 1, secs: 1, pos: new T.Vector3(), quat: new T.Quaternion(), from: new T.Vector3(), swing: true, carry: false };
      /** Seconds left of getting on. It is all seen from the rider's own eyes, and only then does the camera pull back. */
      let boarding = 0;
      const board = () => {
        cheatsRef.current.fly = false;
        if (still) return;
        glideFrom(BOARD - SETTLE);
        boarding = BOARD;
      };
      /** A bike that was brought to you, or you to it: already on the seat when the picture comes back. */
      const seated = () => {
        if (still) return;
        glide.t = 1;
        boarding = SETTLE;
      };
      const glideOut = new T.Euler();
      const glideIn = new T.Euler();
      const ownEyes = () => cameraRef.current === "first" || boarding > 0;
      const glideFrom = (secs: number) => {
        glide.t = still ? 1 : 0;
        glide.secs = secs;
        glide.pos.copy(camera.position);
        glide.quat.copy(camera.quaternion);
        glide.from.set(state.x, vert.y, state.z);
        glide.swing = true;
        glide.carry = !me;
      };
      const stepGlide = (dt: number) => {
        if (glide.t >= 1) return;
        glide.t = Math.min(1, glide.t + dt / glide.secs);
        const k = glide.t ** 3 * (glide.t * (glide.t * 6 - 15) + 10);
        /* Nothing here may start or stop with a kick, so the rise and the roll both ease in and out. */
        const ease = Math.sin(glide.t * Math.PI) ** 2;
        /* Riding off already: where the eyes started comes along with the bike. */
        if (!me || glide.carry) {
          glide.pos.x += state.x - glide.from.x;
          if (!me) glide.pos.y += vert.y - glide.from.y;
          glide.pos.z += state.z - glide.from.z;
          glide.from.set(state.x, vert.y, state.z);
        }
        camera.position.lerpVectors(glide.pos, camera.position, k);
        if (glide.swing) camera.position.y += ease * 0.13;
        /* Turned and tilted apart from each other: done as one, looking down while turning tips the head over. */
        glideOut.setFromQuaternion(glide.quat, "YXZ");
        glideIn.setFromQuaternion(camera.quaternion, "YXZ");
        const turn = Math.atan2(Math.sin(glideIn.y - glideOut.y), Math.cos(glideIn.y - glideOut.y));
        camera.rotation.set(glideOut.x + (glideIn.x - glideOut.x) * k, glideOut.y + turn * k, glideOut.z + (glideIn.z - glideOut.z) * k, "YXZ");
        /* A leg swinging over the seat rolls the head a little. */
        if (glide.swing) camera.rotateZ(Math.sin(glide.t * Math.PI * 2) * ease * 0.05);
      };
      /** On the seat the weight drops and comes back up. Then, in third person, the camera eases out behind. */
      const stepBoard = (dt: number) => {
        if (boarding <= 0) return;
        if (boarding < SETTLE) camera.position.y -= Math.sin((boarding / SETTLE) * Math.PI) ** 2 * 0.045;
        boarding -= dt;
        if (boarding > 0) return;
        boarding = 0;
        if (cameraRef.current === "first") return;
        glideFrom(1.15);
        glide.swing = false;
      };
      /** A fallen bike on its way up to its wheels, in somebody's hands. */
      const raise = { t: 1, pos: new T.Vector3(), quat: new T.Quaternion(), to: new T.Vector3(), yaw: 0, roll: 0, pitch: 0, turn: 0, slope: 0, sink: 0 };
      const upright = new T.Quaternion();
      const upAxis = new T.Vector3(0, 1, 0);
      const startRaise = (x: number, z: number, y: number, yaw: number) => {
        const [sx, sz] = [Math.sin(yaw), -Math.cos(yaw)];
        const floor = world.heightAt(x, z, y + 0.6);
        raise.t = 0;
        raise.pos.copy(bikeRoot.position);
        raise.quat.copy(bikeRoot.quaternion);
        raise.to.set(x - sx * REAR_ABS, floor + 0.02, z - sz * REAR_ABS);
        Object.assign(raise, { yaw, roll: tilt.rotation.z, turn: tilt.rotation.y, pitch: pitchNode.rotation.x, sink: tilt.position.y + WHEEL_R });
        raise.slope = clampNum(Math.atan2(world.heightAt(x + sx * WHEELBASE, z + sz * WHEELBASE, floor + 0.6) - floor, WHEELBASE), -0.5, 0.5);
        fallen = false;
        standing = 0;
        audio.fx.foot.lift();
      };
      const stepRaise = (dt: number) => {
        raise.t = Math.min(1, raise.t + dt / 1.25);
        /* A heave to get it moving, then slower as it comes over the top. */
        const k = glideBy(raise.t) ** 0.85;
        upright.setFromAxisAngle(upAxis, -raise.yaw);
        bikeRoot.position.lerpVectors(raise.pos, raise.to, k);
        bikeRoot.quaternion.slerpQuaternions(raise.quat, upright, k);
        pitchNode.rotation.x = raise.pitch + (raise.slope - raise.pitch) * k;
        tilt.rotation.y = raise.turn * (1 - k);
        tilt.rotation.z = raise.roll * (1 - k) + Math.sin(raise.t * 15) * 0.025 * k * (1 - raise.t);
        tilt.position.y = raise.sink * (1 - k) - WHEEL_R;
        if (raise.t >= 1) audio.fx.thud(0.12);
      };
      /** Nobody on it and still rolling: it runs straight for a while, then starts to weave, and goes down. */
      let loose: { speed: number; yaw: number; t: number; y: number } | null = null;
      const dropLoose = (speed: number, side: number) => {
        if (!loose) return;
        const [sx, sz] = [Math.sin(loose.yaw), -Math.cos(loose.yaw)];
        loose = null;
        fallen = true;
        bikeRoot.updateMatrixWorld(true);
        letGo(sx, sz);
        bikeBody.vel.set(sx * speed, 0.3, sz * speed);
        /* Over to one side, rolling about the way it was going. */
        bikeBody.ang.set(sx * side * 2.6, side * -0.5, sz * side * 2.6);
      };
      const stepLoose = (dt: number) => {
        if (!loose) return;
        const l = loose;
        l.t += dt;
        const weave = Math.sin(l.t * 4.3) * Math.min(0.3, 0.008 + l.t * l.t * 0.006) * clampNum(9 / (l.speed + 2), 0.5, 1.6);
        l.yaw += weave * dt * 0.9;
        const [sx, sz] = [Math.sin(l.yaw), -Math.cos(l.yaw)];
        let [x, z] = [bikeRoot.position.x + sx * REAR_ABS, bikeRoot.position.z + sz * REAR_ABS];
        const moves = Math.max(1, Math.ceil((l.speed * dt) / 0.4));
        for (let i = 0; i < moves; i++) {
          const [nx, nz] = [x + (sx * l.speed * dt) / moves, z + (sz * l.speed * dt) / moves];
          const [ax, az] = [nx + sx * (WHEELBASE + 0.3), nz + sz * (WHEELBASE + 0.3)];
          const car = crashMovers(ax, az).some((m) => Math.hypot(m.x - ax, m.z - az) < m.radius + m.halfLen * 0.7 + 0.3);
          if (car || crashSolid(ax, az, l.y + 0.6, l.y) || world.outOfBounds(ax, az)) {
            audio.crash(clampNum(l.speed / 18, 0.25, 1), "metal");
            return dropLoose(l.speed * 0.45, weave < 0 ? -1 : 1);
          }
          [x, z] = [nx, nz];
        }
        const floor = world.heightAt(x, z, l.y + 0.6);
        /* Off an edge it is a falling bike, not a rolling one. */
        if (l.y - floor > 0.5) return dropLoose(l.speed, weave < 0 ? -1 : 1);
        const rise = (floor - l.y) / Math.max(0.01, l.speed * dt);
        l.y = floor;
        l.speed += (-0.55 - l.speed * 0.02 - clampNum(rise, -0.5, 0.5) * 7) * dt;
        bikeRoot.position.set(x - sx * REAR_ABS, floor + 0.02, z - sz * REAR_ABS);
        bikeRoot.rotation.set(0, -l.yaw, 0);
        const front = world.heightAt(x + sx * WHEELBASE, z + sz * WHEELBASE, floor + 0.6);
        pitchNode.rotation.x += (clampNum(Math.atan2(front - floor, WHEELBASE), -0.5, 0.5) - pitchNode.rotation.x) * Math.min(1, dt * 12);
        tilt.rotation.z = -weave;
        tilt.rotation.y = 0;
        rearWheel.rotation.z -= (l.speed * dt) / WHEEL_R;
        frontWheel.rotation.z -= (l.speed * dt) / WHEEL_R;
        if (l.speed < 2.2 || Math.abs(weave) > 0.24 || world.inWater(x, z)) dropLoose(Math.max(0.5, l.speed), weave < 0 ? 1 : -1);
      };
      const rideOffFrom = (x: number, z: number, y: number, yaw: number) => {
        loose = null;
        raise.t = 1;
        relocate(x, z, yaw, world.heightAt(x, z, y + 0.6));
        launchRef.current = 0;
        audio.fx.thud(0.15);
      };
      /** A fresh bike on the nearest road, pointing along it. Not while a run is on the clock. */
      const toRoad = (): boolean => {
        roadRef.current = false;
        if (tryOver || !world.roadNear) return false;
        const at = world.roadNear(state.x, state.z);
        const walking = !!me;
        rideOffFrom(at.x, at.z, world.heightAt(at.x, at.z), at.yaw);
        if (walking) seated();
        return true;
      };
      /** Off the bike and on your own feet, beside it. */
      const stepOff = (x: number, z: number, y: number, yaw: number, down: number) => {
        seat = press = null;
        boarding = 0;
        me = newWalker(x, world.heightAt(x, z, y + 0.6), z, yaw, down);
        if (world.waterTop !== undefined && world.inWater(x, z)) me.y = Math.max(me.y, Math.min(y, world.waterTop - 1.15));
        state.x = x;
        state.z = z;
        state.yaw = yaw;
        state.speedMps = 0;
        mountRef.current = jumpRef.current = false;
        rootEl?.setAttribute("data-down", "");
        rootEl?.setAttribute("data-foot", "");
        orbitYaw = orbitYawTarget = 0;
        orbitPitch = orbitPitchTarget = 0.3;
        gazing.yaw = 0;
        gazing.pitch = -0.09;
        bailed = sprinting = riseRef.current = false;
        launchRef.current = 0;
        holdMouse();
        camInit = false;
        if (speedRef.current) say(speedRef.current, "0");
      };
      const getOff = () => {
        const [fx, fz] = [Math.sin(state.yaw), -Math.cos(state.yaw)];
        /* The left side, unless something is in the way. */
        const side = [-1.05, 1.05, -0.75, 0.75].find((k) => !crashSolid(state.x - fz * k, state.z + fx * k, vert.y + 0.5, vert.y)) ?? 0;
        fallen = tryOver = false;
        reel?.stop();
        skids.cut();
        scratches.cut();
        wheelieRef.current?.toggleAttribute("hidden", true);
        glideFrom(1.3);
        standing = 0;
        raise.t = 1;
        loose = null;
        bikeSunk = false;
        const [speed, yaw, y] = [state.speedMps, state.yaw, vert.y];
        const spill = speed > 2;
        stepOff(state.x - fz * side, state.z + fx * side, y, yaw, spill ? GET_UP + clampNum(speed * 0.12, 1, 3) : 0);
        bailed = spill;
        glide.carry = spill;
        /* Stepping off, you turn round to the side of the bike. */
        if (!spill && me && side) {
          (me as Walker).yaw = yaw - (Math.sign(side) * Math.PI) / 2;
          gazing.pitch = -0.5;
        }
        if (!spill || !me) return;
        /* Jumping off a moving bike: you slide, it does not know you have gone. */
        glide.secs = 0.55;
        glide.from.set(state.x, vert.y, state.z);
        const who = me as Walker;
        who.y = Math.max(who.y, y);
        who.vx = fx * speed * 0.86 - fz * side * 1.6;
        who.vz = fz * speed * 0.86 + fx * side * 1.6;
        who.vy = 1.4;
        who.grounded = false;
        loose = { speed, yaw, t: 0, y };
        audio.fx.foot.fall(world.surfaceAt(who.x, who.z, who.y + 0.5), Math.min(9, 3 + speed * 0.25));
      };
      /** On the ground after jumping off, watching the bike go. */
      let bailed = false;
      let bikeSunk = false;
      /** After a crash the rider stands up once the bike has stopped, or when they have waited long enough. */
      const crashOver = () => {
        const asked = newBikeRef.current || mountRef.current || jumpRef.current;
        if (crashT < (asked ? 0.5 : 1) || (!asked && crashT < 4 && (bikeBody.vel.length() > 1.2 || (thrown.off && fall.speed() > 0.8)))) return;
        const at = thrown.off ? fall.head : bikeBody.pos;
        /* Beside the bike, not on top of it. In first person, where the rider rolled to. */
        const aside = thrown.off ? 0 : -1.05;
        let [x, z] = [at.x + crashRight.x * aside, at.z + crashRight.z * aside];
        for (let i = 0; i < 16 && (world.outOfBounds(x, z) || crashSolid(x, z, at.y, at.y - 0.5)); i++) {
          const [far, turn] = [0.5 + (i >> 3) * 0.7, (i * Math.PI) / 4];
          [x, z] = [at.x + Math.sin(turn) * far, at.z + Math.cos(turn) * far];
        }
        const over = isClimb && climb?.phase === "run" && friendlyRef.current !== "room" && !roamRef.current;
        const again = newBikeRef.current;
        crashing = false;
        fallen = true;
        tryOver = over;
        setCrash(false);
        footCut = !thrown.off;
        stepOff(x, z, at.y, Math.atan2(crashFw.x, -crashFw.z), still || world.inWater(x, z) ? 0 : GET_UP);
        newBikeRef.current = again;
      };
      const gaze = new T.Vector3();
      /** What the look is on and close enough to use: the bike, or a bench. */
      const aimed = (who: Walker, at: readonly [number, number], bike: { x: number; y: number; z: number }, bikeOk: boolean, seats: Seat[]): "bike" | Seat | null => {
        gaze.set(at[0], at[1], 0.5).unproject(camera).sub(camera.position).normalize();
        let [best, found]: [number, "bike" | Seat | null] = [Infinity, null];
        const mid = bikeRoot.rotation;
        const far = bikeOk ? looksAt(camera.position, gaze, fallen ? [[bike.x, bike.y, bike.z]] : along(bike.x, bike.y + 0.55, bike.z, -mid.y + Math.PI / 2, 0.55), fallen ? 0.85 : 0.6) : null;
        if (far !== null) [best, found] = [far, "bike"];
        for (const s of seats) {
          if (Math.hypot(s.x - who.x, s.z - who.z) > REACH || Math.abs(s.y - who.y) > 2.2) continue;
          const d = looksAt(camera.position, gaze, along(s.x, s.y + 0.55, s.z, s.yaw, 0.65), 0.5);
          if (d !== null && d < best) [best, found] = [d, s];
        }
        return found;
      };
      const sitDown = (who: Walker, on: Seat) => {
        /* Turning right round to sit takes longer than dropping straight onto it. */
        glideFrom(1 + Math.abs(Math.atan2(Math.sin(on.yaw - who.yaw), Math.cos(on.yaw - who.yaw))) * 0.2);
        seat = on;
        sprinting = false;
        Object.assign(who, { x: on.x, y: on.y, z: on.z, yaw: on.yaw, vx: 0, vy: 0, vz: 0, grounded: true, climbing: false });
        gazing.pitch = -0.04;
        audio.fx.foot.stand();
      };
      /** Up off the bench and a step clear of it: in front, or wherever there is room. */
      const standUp = (who: Walker) => {
        if (!seat) return;
        const on = seat;
        const spot = [0, 0.8, -0.8, 1.6, -1.6, Math.PI].map((a) => [on.x + Math.sin(on.yaw + a) * 1.15, on.z - Math.cos(on.yaw + a) * 1.15] as const).find(([x, z]) => !crashSolid(x, z, on.y + 0.5, on.y) && Math.abs(world.heightAt(x, z, on.y + 0.6) - on.y) < 1);
        if (!spot) return;
        glideFrom(0.9);
        seat = null;
        [who.x, who.z] = spot;
        who.y = world.heightAt(who.x, who.z, on.y + 0.6);
        audio.fx.foot.stand();
      };
      const eye = new T.Vector3();
      const footTurn = new T.Quaternion();
      /** The view has just come from behind the bike, so there is nothing to ease from. */
      let footCut = false;
      /** Steps taken so far, in half turns of this: one foot, then the other. */
      let gait = 0;
      /** How far into a walk, 0 to 1, so the head never snaps into its bounce. */
      let stepping = 0;
      let sprinting = false;
      /* The knees: a landing squashes them and they come back. */
      const knees = { x: 0, v: 0, side: 1 };
      /** The sounds of getting up have started. */
      let heaving = false;
      let stoodFor = 0;
      const walk = (who: Walker, dt: number) => {
        const [keys, touch] = [keysRef.current, touchRef.current];
        const jump = jumpRef.current;
        jumpRef.current = false;
        if (holdAgain) {
          holdAgain = false;
          holdMouse();
        }
        /* A and D step sideways, the arrow keys and the touch buttons turn. */
        const steer = (touch.right ? 1 : 0) - (touch.left ? 1 : 0);
        const aside = (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
        const ahead = keys.up || touch.throttle;
        /* A double tap on W or Run, then held. */
        if (launchRef.current) sprinting = true;
        launchRef.current = 0;
        if (!ahead && !aside && who.grounded && !riseRef.current) sprinting = false;
        /* Sitting down, any move gets up again. */
        if (seat && glide.t >= 1 && (jump || ahead || keys.down || (held && aside))) standUp(who);
        const event = seat ? SITTING : stepWalker(
          who,
          {
            run: raise.t < 1 ? 0 : (ahead ? 1 : 0) - (keys.down ? 1 : 0),
            turn: turnKeyRef.current || steer,
            side: turnKeyRef.current || steer ? 0 : aside,
            sprint: sprinting,
            gaze: gazing.pitch,
            rise: riseRef.current,
            /* Hold it down and you hop again the moment you land. */
            fly: cheatsRef.current.fly && !seat,
            high: cheatsRef.current.jump,
            quick: cheatsRef.current.run,
            jump: jump || (riseRef.current && who.grounded && !who.climbing),
          },
          underfoot,
          dt,
        );
        state.x = who.x;
        state.z = who.z;
        state.yaw = who.yaw;
        vert = createVerticalState(who.y);
        const pace = Math.hypot(who.vx, who.vz);
        const ground = world.surfaceAt(who.x, who.z, who.y + 0.5);
        const steps = audio.fx.foot;
        if (event.hit) {
          steps.fall(ground, event.hit);
          heaving = false;
        } else if (event.jumped && !who.swimming) steps.jump(ground);
        else if (event.landed > 2 && !who.swimming) who.down > 0 ? steps.fall(ground, event.landed) : steps.land(ground, event.landed);
        if (!heaving && who.down > 0 && who.down <= GET_UP) {
          heaving = true;
          steps.getUp(ground);
        } else if (who.down <= 0) heaving = false;
        const striding = who.down <= 0 && (who.grounded || who.swimming) && pace > 0.4;
        stepping += ((striding ? 1 : 0) - stepping) * Math.min(1, dt * 8);
        if (who.down > 0 && who.grounded && pace > 2) {
          /* Cloth and boots scraping along. */
          gait += (pace * dt) / 1.1;
          if (gait > 1) (gait = 0), steps.step(ground, Math.min(6, pace));
        } else if (striding) {
          const was = Math.floor(gait);
          /* A stride is longer at a run, and a stroke goes further than a step. */
          gait += (pace * dt) / (who.swimming ? 2.4 : clampNum(0.55 + pace * 0.2, 0.8, 2.9));
          if (Math.floor(gait) > was) {
            if (who.swimming) steps.stroke();
            else steps.step(ground, pace);
          }
        }
        if (event.grip) {
          steps.grip(ground);
          knees.v -= 0.7;
          knees.side = -knees.side || 1;
        } else if (event.topped) steps.land(ground, 3);
        if (event.jumped) knees.v -= 0.5;
        if (event.landed > 1) {
          knees.v -= Math.min(2.6, event.landed * 0.26);
          knees.side = Math.floor(gait) % 2 ? 1 : -1;
        }
        knees.v += (-knees.x * 120 - knees.v * 13) * dt;
        knees.x = clampNum(knees.x + knees.v * dt, -0.4, 0.2);
        if (world.inWater(who.x, who.z) && (event.landed > 3 || event.jumped)) {
          world.splash?.(who.x, who.z, 0.35);
          audio.splash(0.3);
        }
        if (speedRef.current) say(speedRef.current, String(Math.round(mphOf(Math.hypot(who.vx, who.vz)))));

        /* The bike left behind: still sliding, or standing until something hits it. */
        if (raise.t < 1) stepRaise(dt);
        else if (loose) stepLoose(dt);
        else if (!fallen) {
          stepStand(true, dt);
          tilt.rotation.z = standLean();
          const hit = crashMovers(bikeRoot.position.x, bikeRoot.position.z).find((m) => Math.hypot(m.x - bikeRoot.position.x, m.z - bikeRoot.position.z) < m.radius + m.halfLen + 0.7 && Math.hypot(m.vx, m.vz) > 1);
          if (hit) {
            fallen = true;
            bikeRoot.updateMatrixWorld(true);
            letGo(Math.sin(-bikeRoot.rotation.y), -Math.cos(bikeRoot.rotation.y));
            bikeBody.vel.set(hit.vx * 0.6, 1.2, hit.vz * 0.6);
            bikeBody.ang.set(hit.vz * 0.3, 0.8, -hit.vx * 0.3);
            audio.crash(0.5, "metal");
          }
        }
        if (fallen) {
          stepStand(false, dt);
          bikeBody.step(dt);
          bikeBody.place(bikeRoot);
        }
        const bike = fallen ? bikeBody.pos : bikeRoot.position;
        const ready = who.down <= 0;
        const wet = world.inWater(bike.x, bike.z);
        if (wet && !bikeSunk && world.waterAt && bike.y < world.waterAt(bike.x, bike.z) + 0.3) {
          bikeSunk = true;
          world.splash?.(bike.x, bike.z, 0.8);
          audio.splash(0.7);
        }
        const near = ready && raise.t >= 1 && !loose && !wet && Math.hypot(bike.x - who.x, bike.z - who.z) < 2.3 && Math.abs(bike.y - who.y) < 2 && (!fallen || bikeBody.vel.length() < 1.5);
        const seats = ready && !seat && who.grounded && !who.swimming ? (world.seatsNear?.(who.x, who.z, REACH) ?? []) : [];
        const tapped = press;
        press = null;
        const look = seat || !ready ? null : aimed(who, tapped ?? [0, 0], bike, near, seats);
        /* Looked at first, then whatever is right beside you. */
        const use = look ?? (near ? "bike" : seat ? null : seats.find((s) => Math.hypot(s.x - who.x, s.z - who.z) < 1.5 && Math.abs(s.y - who.y) < 1.7) ?? null);
        markUse(tapped ? null : look, dt);
        if (tapped && (look || seat) && glide.t >= 1) mountRef.current = true;
        showFoot(tryOver ? "over" : seat ? "seated" : use === "bike" ? (fallen ? "lift" : "near") : use ? "sit" : "walk");
        if (roadRef.current && toRoad()) return;
        const [fresh, on] = [newBikeRef.current, mountRef.current];
        newBikeRef.current = mountRef.current = false;
        if (fresh || (on && tryOver)) {
          if (tryOver) startClimb();
          else if (openSpot(who.x, who.z, who.y)) {
            rideOffFrom(who.x, who.z, who.y, who.yaw);
            board();
          } else {
            respawn();
            seated();
          }
        } else if (on && seat) {
          standUp(who);
        } else if (on && use && use !== "bike") {
          sitDown(who, use);
        } else if (on && use) {
          const turned = fallenYaw.setFromQuaternion(bikeRoot.quaternion, "YXZ");
          const [bx, bz] = [bikeRoot.position.x - Math.sin(turned.y) * REAR_ABS, bikeRoot.position.z - Math.cos(turned.y) * REAR_ABS];
          const y = bike.y - (fallen ? 0.3 : 0);
          const open = openSpot(bx, bz, y);
          if (fallen) return startRaise(open ? bx : who.x, open ? bz : who.z, open ? y : who.y, -turned.y);
          if (open) rideOffFrom(bx, bz, y, -turned.y);
          else rideOffFrom(who.x, who.z, who.y, -turned.y);
          board();
        }
      };
      /** Always from the rider's own eyes: nobody is drawn on foot. */
      const watchWalker = (who: Walker, dt: number) => {
        const watching = bailed && who.down > 0;
        const sat = watching ? glideBy(1 - who.down / GET_UP) : 1;
        const pose = seat ? { high: SAT, down: 0, tilt: 0 } : still ? rising(0) : watching ? { high: 0.36 + (rising(0).high - 0.36) * sat, down: 0, tilt: 0.3 * (1 - sat) } : rising(who.down);
        const pace = Math.hypot(who.vx, who.vz);
        const much = still ? 0 : stepping * clampNum(pace / 4.2, 0.35, 1.5);
        const [swing, lift] = [Math.cos(gait * Math.PI), Math.abs(Math.sin(gait * Math.PI))];
        /* Each foot takes the head down, over to its own side and back up. In the water it only rocks. */
        const bob = seat ? (still ? 0 : Math.sin(elapsed * 1.5) * 0.006) : who.swimming ? (still ? 0 : Math.sin(elapsed * 1.7) * 0.03) : (lift - 0.6) * 0.055 * much + (still ? 0 : knees.x * 0.9);
        const sway = swing * (who.swimming ? 0.05 : 0.032) * much;
        const rock = still ? 0 : swing * (who.swimming ? 0.03 : 0.0095) * much + (who.swimming ? Math.sin(elapsed * 1.15) * 0.022 : 0) + knees.x * 0.16 * knees.side;
        const nodding = still ? 0 : (who.swimming ? 0 : (0.5 - lift) * 0.011 * much) - knees.x * 0.4;
        if (watching) {
          /* A little ahead of the bike, so the head does not whip round as it goes by. */
          const on = loose ? 2.5 : 0;
          const to = Math.atan2(bikeRoot.position.x + Math.sin(loose?.yaw ?? 0) * on - who.x, -(bikeRoot.position.z - Math.cos(loose?.yaw ?? 0) * on - who.z));
          who.yaw += Math.atan2(Math.sin(to - who.yaw), Math.cos(to - who.yaw)) * Math.min(1, dt * 4);
          gazing.pitch += (clampNum(Math.atan2(bikeRoot.position.y + 0.3 - who.y, Math.hypot(bikeRoot.position.x - who.x, bikeRoot.position.z - who.z) + 1), -0.5, 0.5) - gazing.pitch) * Math.min(1, dt * 4);
        }
        const was = camera.position.y;
        footTurn.copy(camera.quaternion);
        camera.position.set(who.x + Math.cos(who.yaw) * sway, who.y + pose.high + bob, who.z + Math.sin(who.yaw) * sway);
        const level = Math.cos(gazing.pitch);
        eye.set(who.x + Math.sin(who.yaw) * level, camera.position.y + Math.sin(gazing.pitch), who.z - Math.cos(who.yaw) * level);
        camera.up.set(0, 1, 0);
        camera.lookAt(eye);
        camera.rotateX(-pose.down - nodding);
        camera.rotateZ(pose.tilt + rock);
        /* Knocked over or just landed from a crash, the head comes down to the ground instead of jumping there. */
        if (who.down > 0 && !footCut && !still) {
          const k = 1 - Math.exp(-dt * 9);
          camera.quaternion.copy(footTurn.slerp(camera.quaternion, k));
          if (Math.abs(was - camera.position.y) < 3) camera.position.y = was + (camera.position.y - was) * k;
        }
        footCut = false;
        stepGlide(dt);
        camInit = false;
        testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
      };
      /** Your place out of everyone here: two against the boss, five in a normal race. */
      const showPlace = (now: number) => {
        if (friendlyRef.current === "room") return;
        const label = `${now}/${rivals.length + 1}`;
        if (placeRef.current) say(placeRef.current, label);
      };
      const runCourse = (dt: number) => {
        if (run.phase === "count") showPlace(1);
        if (lineupRef.current) {
          rivalMeshes?.update(take ? [] : rivals, 0);
          markBoss(dt);
          return;
        }
        const event = track.stepRun(run, state.x, state.z, dt);
        if (run.phase !== "count") {
          const spot = playerSpot(state.x, state.z, crashing ? 0 : state.speedMps, run.next, run.phase === "done", run.lap, track);
          stepRivals(rivals, specRef.current, spot, run.time, dt, track, extras?.set.pads);
          if (extras && !crashing) {
            const at = track.locate(state.x, state.z);
            inMud = vert.grounded && extras.inMud(at.s, at.d);
            for (const e of extras.step(at.s, at.d, vert.y, vert.grounded, dt)) {
              if (modified && e.kind !== "pad") continue;
              if (e.kind === "coin") {
                earnCoins(boosted(1));
                audio.chime();
              } else if (e.kind === "pad") {
                audio.fx.whip();
                jolt = Math.max(jolt, 0.12);
              } else {
                /* Each corner clipped in a row sounds higher and pays a little more, up to five. */
                const pay = boosted(Math.min(5, e.run));
                earnCoins(pay);
                audio.combo(Math.min(1, e.run / 8));
                showToast(`${words.apex}${e.run > 1 ? ` x${e.run}` : ""}. +${pay}${words.city.coinsTail}`);
              }
            }
          }
          if (run.phase === "run") {
            const now = 1 + rivals.filter((q) => q.s > spot.s).length;
            showPlace(now);
            place = now;
          }
        }
        const burning = (r: { start: Start }) => run.phase === "count" && spinsAt(r.start, run.count);
        rivalMeshes?.update(take ? [] : rivals, dt, burning);
        for (const [i, r] of (take ? [] : rivals).entries()) {
          const at = rivalPose(r, track);
          const sliding = Math.abs(r.twist) > 0.1 ? Math.min(0.5, Math.abs(r.twist) * 1.5) : 0;
          hear({ id: `r${i}`, x: at.x, z: at.z, speed: r.speed, slip: burning(r) ? 1 : sliding, scrape: r.down > 0 ? Math.min(1, r.speed / 6) : r.peg > 0.4 ? r.peg : 0, loose: track === DIRT });
        }
        if (!take && run.phase === "count") smokeFoes(dt, rivals.filter(burning).map((r) => rivalPose(r, track)));
        markBoss(dt);
        courseWorld?.drawExtras(extras, elapsed);
        if (run.phase === "count") {
          const left = Math.ceil(run.count);
          if (left !== countShown) {
            countShown = left;
            courseWorld?.setLights?.(left);
            setCourse((c) => ({ ...c, count: left }));
          }
          return;
        }
        if (run.phase === "run") ghost?.tape(run.time - run.lapFrom, state.x, vert.y, state.z, state.yaw, wheeliePitch);
        ghost?.show(run.time - run.lapFrom, run.phase === "run" && !take);
        const lost = run.phase === "run" && !crashing && !me && track.passed(run, state.x, state.z);
        warnMiss(lost ? track.pointAt(track.GATES[run.next]) : null);
        if (clockRef.current) say(clockRef.current, clockOf(run.time));
        testNotes.course = `${run.phase},${run.next},${run.time.toFixed(2)}`;
        if (event === "go") {
          courseWorld?.setLights?.(0);
          goAt = elapsed;
          setCourse((c) => ({ ...c, count: 0 }));
          showToast(rivals.some((r) => r.boss) ? `${bossName}${bossWords.here}` : null);
        } else if (event === "gate") {
          const back = track.pointAt(track.GATES[run.next - 1]);
          safe = { x: back.x, z: back.z, yaw: back.yaw };
          safeHintY = 0.5;
          courseWorld?.setNextGate(run.next);
          setCourse((c) => ({ ...c, gate: run.next }));
          const was = best?.splits[run.next - 1];
          if (was) {
            const gap = run.time - run.lapFrom - was;
            showToast(`${gap <= 0 ? "-" : "+"}${Math.abs(gap).toFixed(2)} ${words.vsBest}`);
          }
        } else if (event === "lap" || event === "finish") {
          /* Every lap can be the best one, however many the race has. */
          const lap = { time: run.lapTimes[run.lapTimes.length - 1], splits: run.splits, topMph: specRef.current.topSpeedMph };
          const record = !runMod && keepBest(lap, track.id) && (!best || lap.time < best.time);
          if (!runMod) noteStats({ [track.id === "dirt" ? "lapS" : `${track.id}S`]: lap.time });
          if (record) {
            best = lap;
            lapRecord = true;
            ghost?.keep();
          }
          ghost?.restart();
          if (event === "lap") {
            if (run.lap === run.laps - 1) trial.last = place === rivals.length + 1;
            safe = { x: track.START.x, z: track.START.z, yaw: track.START.yaw };
            safeHintY = 0.5;
            extras?.refill();
            courseWorld?.setNextGate(0);
            setCourse((c) => ({ ...c, gate: 0, lap: run.lap }));
            showToast(`${words.lapBefore}${run.lap + 1}${words.lapMiddle}${run.laps}. ${words.lapLast}${clockOf(lap.time)}`);
            return;
          }
          if (finishFriendly(run.time)) {
            setCourse((c) => ({ ...c, gate: track.GATES.length }));
            return;
          }
          place = 1 + rivals.filter((q) => q.finish !== null).length;
          if (runMod) {
            /* A sandbox run: the time is shown and nothing is kept. Only the loot sliders still pay out. */
            if (luckyRef.current) {
              spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
              giveLootRef.current(lootPlace(place, rivals.length === 1), run.laps);
            }
            setCourse((c) => ({ ...c, gate: track.GATES.length, result: { time: run.time, best: best?.time ?? lap.time, record: false, place, laps: run.laps, duel: rivals.length === 1, sandbox: true } }));
            return;
          }
          addStat("races");
          tellPrints(0);
          if (isCircuit && !trial.braked) noteFeat("coast");
          if (Math.max(state.brakeHeat, state.rearHeat ?? 0) > BRAKE_FADES) noteFeat("redhot");
          if (place !== 1) streak = 0;
          let chief = 0;
          if (place === 1) {
            addStat("wins");
            wonRace();
            if (isCircuit && appliedRain) noteFeat("rain");
            if (trial.last && rivals.length > 1) noteFeat("comeback");
            if (run.laps >= 5 && !trial.crashed) noteFeat("clean");
            chief = rivals.some((r) => r.boss) ? beatBoss(undefined, circuit?.hard) : 0;
            tellPrints(chief + (run.laps >= LONG_RACE ? earnPrints("laps") : 0), chief ? bossWords.won : "");
          }
          if (recordingRef.current) reel?.finish();
          listMoments();
          spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
          giveLootRef.current(lootPlace(place, rivals.length === 1), run.laps, chief > 0);
          setCourse((c) => ({ ...c, gate: track.GATES.length, result: { time: run.time, best: best?.time ?? lap.time, record: lapRecord, place, laps: run.laps, duel: rivals.length === 1 } }));
        }
      };
      courseWorld?.setNextGate(0);

      /* ---------------- the drag strip */
      let strip = Drag.newDragRun(Drag.metersOf("half"));
      let foe: Drag.DragRival | null = null;
      let foeBoss = false;
      /* A different bike lines up each race, so every design is loaded and one is shown. */
      let foeDesign = Math.floor(Math.random() * streetBuilds.length);
      /** Sandbox speed or power was used at any point of this run. */
      let stripMod = false;
      let raceOpened = false;
      const foeBike = isDrag ? createBikeFleet(T, scene, streetBuilds.map((choices) => ({ choices })), 1) : null;
      const foeAt = new T.Matrix4();
      /* ---------------- racing friends, a run they sent, and riders on the mountain */
      const riders = createRiders(T, scene);
      const fine = createDetail(T, scene, level);
      fine.texture(settingOf(settingsRef.current, "texture"));
      const moves = (o: import("three").Object3D) => o === bikeRoot || o === riders.root || o === route?.root || o.userData.moves === true;
      let fineAt = 0;
      let scanAt = 0;
      disposeRiders = () => (fine.dispose(), riders.dispose(), route?.dispose());
      riders.dim(appliedDay ? 1 : AFTER_DARK);
      dimRiders = riders.dim;
      const tape = createTape();
      let pack: PackRider[] = [];
      let packClock = 0;
      let sprint: Sprint | null = null;
      const beacon = inTown ? createBeacon(T, scene) : null;
      const streetLine: [number, number][] = [[STREET_START.x, STREET_START.z], ...STREET];
      const route = inTown ? createRaceRoute(T, scene, streetLine, (x, z) => world.heightAt(x, z, 0.6)) : null;
      /** Three, two, one on maps that have no countdown of their own. */
      let hold = 0;
      let holdShown = 0;
      let friendsShown = "";
      const builds = new Map<string, BuildChoices>();
      const buildOf = (raw: string, i: number): BuildChoices => {
        let b = builds.get(raw);
        if (!b) builds.set(raw, (b = (decodeBuild(raw) as BuildChoices | null) ?? streetBuilds[i % streetBuilds.length]));
        return b;
      };
      const setFriendlyNow = (kind: Friendly) => {
        friendlyRef.current = kind;
        setFriendly(kind);
        setMet(null);
        lastRunRef.current = null;
        tape.reset();
      };
      const mySlot = () => Math.max(0, liveNow().room?.players.findIndex((p) => p.id === liveNow().room?.you) ?? 0);
      const isHost = () => liveNow().room !== null && liveNow().room!.host === liveNow().room!.you;
      /** How many computer riders this page looks after in a room race. */
      const botsHere = () => (isHost() && liveNow().room!.setup.bots ? Math.max(0, 5 - liveNow().room!.players.length) : 0);
      let packTold = 0;
      const beginPack = () => {
        if (!climbWorld) return;
        const count = friendlyRef.current === "room" ? botsHere() : friendlyRef.current === "vs" || roamRef.current || !packRef.current ? 0 : PACK;
        const before = pack;
        pack = newPack(climbRef.current, gearRef.current, streetBuilds.length, racers.length, count);
        /* The same riders come back for the next try: new ones would have to be built, which stops the ride for a moment. */
        for (const [i, r] of pack.entries()) if (before[i]) [r.design, r.who] = [before[i].design, before[i].who];
        packClock = 0;
        setPackPlace(null);
        if (pack.length && !friendlyRef.current) {
          setFoes(pack.map((r) => ({ name: racers[r.who]?.name ?? words.riders[r.who % words.riders.length], gear: r.gear, mark: RIDER_MARKS[r.who % RIDER_MARKS.length] })));
          setPackNew(true);
          window.clearTimeout(packTold);
          packTold = window.setTimeout(() => setPackNew(false), 7000);
        }
      };
      /** Lights the street race's walls and arrows ahead of the bike, or puts them away. */
      const pointWay = () => route?.set(sprint && sprint.phase !== "done" ? sprintAt(sprint, state.x, state.z) : null, elapsed);
      const startStreet = () => {
        sprint = newSprint();
        world.holdTraffic?.(true);
        const side = SLOTS[friendlyRef.current === "room" ? mySlot() : 0];
        relocate(STREET_START.x, STREET_START.z + side, STREET_START.yaw);
        testHold = 0;
        countShown = 0;
        setStreet(0);
        beacon?.set(STREET[0], undefined, world.heightAt(...STREET[0]));
        if (clockRef.current) say(clockRef.current, clockOf(0));
      };
      const endStreet = () => {
        sprint = null;
        world.holdTraffic?.(false);
        beacon?.set(null);
        pointWay();
        setStreet(null);
        setLiveCount(0);
      };
      /** The host pressed start: everyone lines up side by side. */
      /** Your own place on the mountain's start line. */
      const climbGrid = () => {
        const [ahead, right] = [[0, LANE], [0, 3], [-3, 0.9], [-3, 2.4], [-6, LANE]][mySlot()];
        const at = climbWorld!.map.pointAt(Math.max(3, spanOf(climbRef.current)[0] + ahead), right);
        relocate(at.x, at.z, at.yaw);
      };
      const startLive = () => {
        const room = liveNow().room;
        if (!room) return;
        endReplay();
        setFriendsOpen(false);
        setOptionsOpen(false);
        setSandboxOpen(false);
        if (pausedRef.current) setPause(false);
        setFriendlyNow("room");
        const side = SLOTS[mySlot()];
        if (isCourse) {
          lineupRef.current = false;
          setLineup(false);
          restartCourse();
          const at = track.pointAt(track.locate(track.START.x, track.START.z).s, side);
          relocate(at.x, at.z, at.yaw);
        } else if (isDrag) {
          dragRef.current = { ...dragRef.current, distance: room.setup.distance as Drag.DistanceId };
          startDrag();
          relocate([Drag.LANE_X, -Drag.LANE_X, 4.8, -4.8, 0][mySlot()], 0, 0);
        } else if (isClimb && climbWorld) {
          setRoam((roamRef.current = false));
          startClimb();
          climbGrid();
          hold = COUNTDOWN;
        } else if (inTown) startStreet();
        testHold = 0;
      };
      /** Across the line in a race with a friend. True when it was one, so nothing else is paid. */
      const finishFriendly = (time: number): boolean => {
        const kind = friendlyRef.current;
        lastRunRef.current = modified || stripMod || runMod ? null : { time, ...tape.take() };
        if (!kind) return false;
        if (kind === "room") tellDone(time);
        setMet({ kind, time, best: null });
        audio.fx.power();
        return true;
      };
      /** Seconds on the race clock while a race is on, for the tape and for a run that was sent. */
      const raceClock = (): number | null =>
        isCourse ? (run.phase === "run" ? run.time : null) : isDrag ? (strip.phase === "run" ? strip.time : null) : climb ? (climb.phase === "run" ? climb.ridden : null) : sprint?.phase === "run" ? sprint.time : null;
      const progress = (): number =>
        isCourse
          ? playerSpot(state.x, state.z, state.speedMps, run.next, run.phase === "done", run.lap, track).s
          : isDrag
            ? -state.z
            : climb && climbWorld
              ? climbWorld.map.locate(state.x, state.z)?.s ?? 0
              : sprint
                ? sprintAt(sprint, state.x, state.z)
                : 0;
      const packPose = (r: PackRider): number[] => {
        const m = climbWorld!.map;
        const p = m.pointAt(r.s, r.d);
        return [p.x, m.heightAt(p.x, p.z), p.z, p.yaw + Math.atan2(r.vd, Math.max(3, r.speed)), r.lean, r.nose, r.speed, -r.bars, r.s];
      };
      /** The closest computer rider dragging a peg: heat, where it touches, its heading and speed. */
      const nearestPeg = (): number[] | null => {
        if (!effectsRef.current) return null;
        let best: number[] | null = null;
        let near = 45;
        const look = (heat: number, lean: number, x: number, y: number, z: number, yaw: number, speed: number) => {
          const far = Math.hypot(x - state.x, z - state.z);
          if (heat < 0.6 || far > near) return;
          near = far;
          const side = Math.sign(lean) * 0.42;
          best = [0.35 + heat * 0.3, x + Math.cos(yaw) * side, y, z + Math.sin(yaw) * side, yaw, speed];
        };
        if (isCourse)
          for (const r of rivals) {
            if (r.peg < 0.6) continue;
            const p = rivalPose(r, track);
            look(r.peg, r.lean, p.x, p.y, p.z, p.yaw, r.speed);
          }
        for (const r of pack) {
          if (r.peg < 0.6) continue;
          const p = packPose(r);
          look(r.peg, r.lean, p[0], p[1], p[2], p[3], r.speed);
        }
        return best;
      };
      const botPoses = (): number[][] =>
        isCourse
          ? rivals.map((r) => {
              const p = rivalPose(r, track);
              return [r.who, r.finish ?? 0, p.x, p.y, p.z, p.yaw - r.twist, r.lean, r.nose + r.tip.angle, r.speed, -r.bars, r.s];
            })
          : isDrag
            ? foe
              ? [[foeDesign, foe.finish ?? 0, foeX + Drag.bend(-foe.s), Drag.rise(-foe.s), -foe.s, Drag.heading(-foe.s), 0, 0, foe.speed, 0, foe.s]]
              : []
            : pack.map((r) => [r.design, r.finish ?? 0, ...packPose(r)]);
      let blipOthers: Blip[] = [];
      /** Everything the others did to the place since the last frame, done here too. */
      const doDeeds = () => {
        for (const [what, a, b, c, d, e, f, g] of takeDeeds()) {
          if (what === DEEDS.ram) world.ram?.(a, b, c, d, e, f, g);
          else if (what === DEEDS.crack) damage.crack(chest.set(a, b + 0.95, c), heading.set(d, 0, e), f, g);
          else if (what === DEEDS.strike) lightning.now(a, b);
          else if (what === DEEDS.smash) {
            cityFx?.smash(b, c, d, e, f, true);
            world.smash?.(a, state.x, state.z);
          } else if (what === DEEDS.parked) {
            const car = world.smashParked?.(a, b);
            if (car) cityFx?.smash(car.x, car.y, car.z, c, d, true);
          } else if (what === DEEDS.prop) {
            const prop = world.propAt?.(a, b + 0.2, c, 0.3);
            if (!prop || !world.breakProp) continue;
            const { geo, mat } = world.breakProp(prop);
            damage.fling(geo, mat, prop, heading.set(d, 0, e), f, PROP_SPECS[prop.kind].drag);
          } else if (what === DEEDS.tree) {
            const tree = world.obstaclesNear(a, c, 0.6).find((o) => o.kind === "tree");
            const felled = tree && world.fellTree?.(tree);
            if (felled) damage.fell(felled, heading.set(d, 0, e), f);
          }
        }
      };
      /** The streets themselves: the host runs them, everyone else's follow. */
      const sharePlace = () => {
        const room = liveNow().room;
        const there = room ? others().filter((o) => o.bot === null) : [];
        const lead = room && !amHost() ? there.find((o) => o.id === room.host) : null;
        const spot = ({ pose: [x, y, z] }: { pose: number[] }) => ({ x, y, z });
        world.crowd?.(there.map(spot), lead ? spot(lead) : null);
        const word = room ? sharedPlace() : null;
        world.follow?.(word?.v ?? null, word?.age ?? 0);
        if (word) {
          const off = word.clock - clock();
          skew += Math.abs(off) > 0.4 ? off : off * 0.05;
        }
        if (!room) return;
        doDeeds();
        const sky = sandboxRef.current;
        tellPlace(() => ({ w: [clock(), TIMES.indexOf(sky.time), rainRef.current ? 1 : 0, sky.density], v: world.share?.() ?? [] }));
      };
      const friendsHere = () => (liveNow().room ? others().filter((o) => o.bot === null) : []);
      /** A clear spot next to a friend, facing the way they face. */
      const beside = (lead: { pose: number[] }, near: { pose: number[] }[]) => {
        const [x, y, z, yaw] = lead.pose;
        const road = climbWorld?.map.locate(x, z);
        const spots = [[-2.4, -3], [2.4, -3], [0, -6], [-2.4, -7], [2.4, -7], [0, -10], [0, 9]].map(([right, ahead]) =>
              road
                ? climbWorld!.map.pointAt(road.s + (ahead - Math.abs(right)) * (Math.cos(yaw - climbWorld!.map.yawAt(road.s)) < 0 ? -1 : 1), Math.sign(road.d || 1) * LANE)
                : { x: x + Math.sin(yaw) * ahead + Math.cos(yaw) * right, z: z - Math.cos(yaw) * ahead + Math.sin(yaw) * right },
            );
        const free = spots.find(
          (p) =>
            !world.outOfBounds(p.x, p.z) &&
            !world.inWater(p.x, p.z, y + 0.6) &&
            !world.collides(p.x, p.z, 0.6, y + 0.6) &&
            Math.abs(world.heightAt(p.x, p.z, y + 0.6) - y) < 1.5 &&
            near.every((o) => Math.hypot(o.pose[0] - p.x, o.pose[2] - p.z) > 1.4),
        );
        return free ? { x: free.x, z: free.z, yaw, y: world.heightAt(free.x, free.z, y + 0.6) } : null;
      };
      /** After a crash: next to the closest friend. In a timed run you go on from your own spot, or the clock would mean nothing. */
      const backWithFriends = () => {
        if (raceClock() !== null || (friendlyRef.current === "room" && hold > 0)) return null;
        const near = friendsHere().sort((a, b) => Math.hypot(a.pose[0] - state.x, a.pose[2] - state.z) - Math.hypot(b.pose[0] - state.x, b.pose[2] - state.z));
        for (const f of near) {
          const spot = beside(f, near);
          if (spot) return spot;
        }
        return null;
      };
      /* Joining a room: next to the friend who is already riding, or on the start line where there is one. */
      let placedIn = "";
      let joinWait = 0;
      const placeInRoom = (dt: number) => {
        const { room, code } = liveNow();
        if (!room || placedIn === code) return void (placedIn = room ? code : "");
        joinWait += dt;
        const near = friendsHere();
        const lead = near.find((o) => o.id === room.host) ?? near[0];
        if (!amHost() && !lead && joinWait < 3.5) return;
        /* The room's own road first, then the spot on it. */
        if (isClimb && !amHost() && (restartRef.current || ((room.setup.level === "free") !== roamRef.current && joinWait < 3.5))) return;
        joinWait = 0;
        placedIn = code;
        if (amHost() || sprint || friendlyRef.current === "room") return;
        const slot = mySlot();
        if (isCourse) {
          if (run.phase !== "count") restartCourse();
          const at = track.pointAt(track.locate(track.START.x, track.START.z).s, SLOTS[slot]);
          relocate(at.x, at.z, at.yaw);
        } else if (isClimb && !roamRef.current) {
          startClimb();
          climbGrid();
        } else {
          if (isDrag) freeDrag();
          const free = lead && beside(lead, near);
          if (free) relocate(free.x, free.z, free.yaw, free.y);
          else relocate(world.spawn.x, world.spawn.z, world.spawn.yaw);
          const name = room.players.find((p) => p.id === lead?.id)?.name;
          if (free && name) showToast(`${liveWords.beside}${name}.`);
        }
      };
      const fallenYaw = new T.Euler();
      const tellMe = (at: number) => {
        /* A bike that is down is sent the way it is tumbling, not standing where it crashed. */
        const down = crashing || me ? fallenYaw.setFromQuaternion(bikeRoot.quaternion, "YXZ") : null;
        tellPose(() => ({
          p: down
            ? [bikeRoot.position.x - Math.sin(down.y) * REAR_ABS, bikeRoot.position.y - 0.02, bikeRoot.position.z - Math.cos(down.y) * REAR_ABS, -down.y, -down.z, down.x, 0, 0, at]
            : [state.x, vert.y, state.z, state.yaw, -tilt.rotation.z, wheeliePitch - stoppiePitch, state.speedMps, barAngle, at],
          b: friendlyRef.current === "room" && isHost() ? botPoses() : undefined,
        }));
      };
      /** While something else fills the screen, so nobody in the room loses the streets or this bike. */
      const stayInRoom = () => {
        sharePlace();
        tellMe(progress());
      };
      const crew = createCrew((x, z, y) => world.heightAt(x, z, y + 0.6));
      const stepFriends = (dt: number) => {
        sharePlace();
        const list: Shown[] = [];
        const room = liveNow().room;
        const clock = raceClock();
        if (clock !== null) tape.add(clock, state.x, vert.y, state.z, state.yaw, wheeliePitch);
        const at = progress();
        let ahead = 0;
        let total = 1;
        if (pack.length) {
          const rolling = climb?.phase === "run" || climb?.phase === "done";
          if (rolling && climbWorld) {
            packClock += dt;
            stepPack(pack, climbWorld.map, specRef.current, climbRef.current, { s: at, d: climbWorld.map.locate(state.x, state.z)?.d ?? 0, speed: state.speedMps }, packClock, dt, climbWorld.roadCars());
          }
          for (const [i, r] of pack.entries()) {
            total++;
            if (r.finish !== null || r.s > at) ahead++;
            const pose = packPose(r);
            list.push({ key: `m${i}`, name: racers[r.who].name, choices: streetBuilds[r.design], pose, color: "#ffffff", far: Math.hypot(pose[0] - state.x, pose[2] - state.z) > 340 });
          }
        }
        if (room) {
          for (const o of others()) {
            const p = room.players.find((q) => q.id === o.id);
            /* The host already draws the computer riders it looks after. */
            if (o.bot === null ? !p : isHost()) continue;
            const slot = p ? room.players.indexOf(p) : 0;
            const design = Math.abs(Math.round(o.bot ?? 0)) % streetBuilds.length;
            list.push({
              key: o.key,
              name: p ? p.name : `${liveWords.rider}${Number(o.key.slice(1)) + 1}`,
              choices: p ? buildOf(p.build, slot) : streetBuilds[design],
              pose: o.pose,
              color: p ? FRIEND_COLORS[slot % FRIEND_COLORS.length] : "#ffffff",
            });
            total++;
            if (o.time !== null || (p && p.time !== null) || o.pose[8] > at + 0.3) ahead++;
          }
          tellMe(at);
        }
        const sent = friendlyRef.current === "vs" ? vsRef.current : null;
        if (sent) {
          const pose = tapeAt(sent, clock ?? (run.phase === "done" || strip.phase === "done" || climb?.phase === "done" || sprint?.phase === "done" ? 1e9 : 0));
          if (pose && isDrag) {
            pose[0] = foeX + Drag.bend(pose[2]);
            pose[1] = Math.max(pose[1], Drag.rise(pose[2]));
            pose[3] = Drag.heading(pose[2]);
          }
          /* Side by side or not drawn: two bikes in one spot hide each other. */
          if (pose && Math.hypot(pose[0] - state.x, pose[2] - state.z) > 1.3) list.push({ key: "vs", name: sent.name, choices: buildOf(sent.build, 0), pose, color: "#59d8ff" });
        }
        if (crew.size) {
          const ride = me || crashing ? null : { x: state.x, y: vert.y, z: state.z, yaw: state.yaw };
          for (const [i, pose] of crew.step(ride, dt).entries()) list.push({ key: `crew${i}`, name: "", choices: streetBuilds[i % streetBuilds.length], pose, color: FRIEND_COLORS[i % FRIEND_COLORS.length] });
        }
        /* Filming: only real friends stay in the picture. */
        if (take) list.splice(0, list.length, ...list.filter((q) => q.color !== "#ffffff"));
        riders.show(list, dt, camera.position);
        for (const q of list) {
          const peg = q.key.startsWith("m") ? pack[Number(q.key.slice(1))].peg : Math.abs(q.pose[4]) > 0.8 ? 0.7 : 0;
          hear({ id: q.key, x: q.pose[0], z: q.pose[2], speed: Math.abs(q.pose[6]), scrape: peg > 0.4 ? peg : 0 });
        }
        if (elapsed - fineAt > 0.35) {
          fineAt = elapsed;
          /* New streets and trees arrive as the bike moves on. */
          if (elapsed - scanAt > 1.4) {
            scanAt = elapsed;
            fine.scan(moves);
          }
          fine.trim(camera.position);
        }
        blipOthers = list.map((s) => ({ x: s.pose[0], z: s.pose[2], color: s.color === "#ffffff" ? "#ff7a6b" : s.color, r: 3.6, keep: s.color !== "#ffffff" }));
        if (!isCourse || friendlyRef.current === "room") {
          const label = total > 1 && (!inTown || sprint) ? `${ahead + 1 + (isCourse ? rivals.filter((r) => r.s > at).length : 0)}/${total + (isCourse ? rivals.length : 0)}` : "";
          if (label !== friendsShown && placeRef.current && !(sprint?.phase === "done" || climb?.phase === "done")) {
            friendsShown = label;
            say(placeRef.current, label);
          }
        }
        if (hold > 0 || holdShown) {
          hold = Math.max(0, hold - dt);
          const left = Math.ceil(hold);
          if (left !== holdShown) setLiveCount((holdShown = left));
          /* The clock starts for everyone at once, not when each bike first moves. */
          if (!left && climb?.phase === "ready") climb.phase = "run";
        }
      };
      const runStreet = (dt: number) => {
        if (!sprint) return;
        const event = stepSprint(sprint, state.x, state.z, dt);
        warnMiss(sprint.phase === "run" && sprint.missed ? { x: STREET[sprint.next][0], z: STREET[sprint.next][1] } : null);
        if (sprint.phase === "count") {
          const left = Math.ceil(sprint.count);
          if (left !== countShown) setLiveCount((countShown = left));
          return;
        }
        if (clockRef.current) say(clockRef.current, clockOf(sprint.time));
        if (event === "go") {
          setLiveCount(0);
          showToast(words.street.hint);
        } else if (event === "gate") {
          audio.chime();
          setStreet(sprint.next);
          beacon?.set(STREET[sprint.next], undefined, world.heightAt(...STREET[sprint.next]));
        } else if (event === "finish") {
          beacon?.set(null);
          pointWay();
          setStreet(sprint.next);
          const time = sprint.time;
          const old = readNumber(STREET_KEY);
          const clean = !modified;
          if (clean && (!old || time < old)) keep(STREET_KEY, time);
          if (!finishFriendly(time)) {
            setMet({ kind: null, time, best: clean ? Math.min(old ?? time, time) : old });
            audio.fx.power();
          }
        }
      };
      /** Off the line on any map: nothing left over from the last one. */
      const freshStart = () => {
        if (friendlyRef.current !== "room") setFriendlyNow(vsRef.current ? "vs" : null);
      };
      let foeX = -Drag.LANE_X;
      if (roamRef.current) startClimb();
      else if (isClimb) beginPack();
      const foeTurn = new T.Quaternion();
      /** The quarter mile has been timed on the way down a longer strip. */
      let split = true;
      const startDrag = () => {
        const pick = dragRef.current;
        strip = Drag.newDragRun(Drag.metersOf(pick.distance), "count");
        stripMod = false;
        freshStart();
        foeBoss = !friendlyRef.current && bossOn();
        foeX = friendlyRef.current === "room" ? [-Drag.LANE_X, -Drag.LANE_X, 4.8, -4.8, 0][Math.min(4, liveNow().room?.players.length ?? 1)] : -Drag.LANE_X;
        const me = Drag.dragPlayer(gearRef.current, specRef.current, rainRef.current);
        split = false;
        foe = foeBoss ? Drag.newDragBoss(strip.meters, me) : friendlyRef.current === "vs" ? null : (friendlyRef.current === "room" ? botsHere() > 0 : pick.opponent) ? Drag.newDragRival(strip.meters, me) : null;
        foeBike?.place(foeDesign, 0, null);
        foeDesign = (foeDesign + 1 + Math.floor(Math.random() * (streetBuilds.length - 1))) % streetBuilds.length;
        countShown = 3;
        relocate(Drag.START.x, Drag.START.z, Drag.START.yaw);
        testHold = 0;
        if (clockRef.current) say(clockRef.current, clockOf(0));
        setSandboxOpen(false);
        setDrag({ phase: "count", count: 3, result: null });
        setFoeTag(foe ? { name: foeBoss ? bossName : words.dragFoe, gear: foe.gear, mark: foeBoss ? BOSS_MARKS[bossDay.who % BOSS_MARKS.length] : RIDER_MARKS[foeDesign % RIDER_MARKS.length] } : null);
        if (foeBoss) showToast(`${bossName}${bossWords.hereDrag}`);
      };
      /* Back to the line with no clock, no opponent and the controls live. */
      const freeDrag = () => {
        setFoeTag(null);
        raceOpened = true;
        strip = Drag.newDragRun(strip.meters);
        foe = null;
        countShown = 0;
        relocate(Drag.START.x, Drag.START.z, Drag.START.yaw);
        testHold = 0;
        setDrag({ phase: "free", count: 0, result: null });
      };
      const drawFoe = (dt: number) => {
        if (!foeBike) return;
        if (!foe || take) {
          foeBike.place(foeDesign, 0, null);
          foeBike.commit();
          aura?.step(dt, null);
          return;
        }
        const over = Math.min(1.25, foe.down * 5);
        /* Off the line under power, and one more for the crowd after the finish. */
        const lift = foe.down || strip.phase === "count" ? 0 : foe.finish !== null ? (foe.speed > 9 ? 0.4 : 0) : Math.min(0.5, powerLift(foe.accel, foe.speed, foe.topMph * MPH_TO_MPS));
        const nose = (foeNose += (lift - foeNose) * Math.min(1, dt * 5));
        const burning = strip.phase === "count" && spinsAt(foe.start, strip.count);
        const [foeZ, foeIn, foeUp, foeYaw] = [-foe.s, foeX + Drag.bend(-foe.s), Drag.rise(-foe.s), Drag.heading(-foe.s)];
        if (burning) smokeFoes(dt, [{ x: foeX, y: 0, z: -foe.s, yaw: 0 }]);
        hear({ id: "foe", x: foeIn, z: foeZ, speed: foe.speed, top: foe.topMph * MPH_TO_MPS, slip: burning ? 1 : 0, scrape: foe.down ? Math.min(1, foe.speed / 6) : 0 });
        foeSpin -= ((burning ? 36 : foe.speed) * dt) / WHEEL_R;
        foeTurn.setFromEuler(new T.Euler(over, Math.PI / 2 - foeYaw, Math.atan(Drag.climbAt(foeZ)), "YZX"));
        /* The nose comes up about the rear axle, not the middle of the bike. */
        foeAt.makeTranslation(foeIn, foeUp + 0.02 + over * 0.14, foeZ).multiply(new T.Matrix4().makeRotationFromQuaternion(foeTurn));
        foeAt.multiply(new T.Matrix4().makeTranslation(-0.635, 0, 0)).multiply(new T.Matrix4().makeRotationZ(nose)).multiply(new T.Matrix4().makeTranslation(0.635, 0, 0));
        foeBike.place(foeDesign, 0, foeAt, foeSpin);
        foeBike.commit();
        aura?.step(dt, foeBoss ? { x: foeIn, y: foeUp + 0.02, z: foeZ, yaw: foeYaw, speed: foe.speed } : null);
      };
      let foeSpin = 0;
      let foeNose = 0;
      let foeTold = false;
      const runDrag = (dt: number) => {
        /* The strip opens on a race, like the dirt track. Free ride is one tap away afterwards. */
        if (!raceOpened) {
          raceOpened = true;
          startDrag();
        }
        const s = -state.z;
        const event = Drag.stepDrag(strip, s, state.speedMps, dt);
        const quarter = Drag.metersOf("quarter");
        if (!split && strip.phase === "run" && strip.meters > quarter && s >= quarter) {
          split = true;
          if (!stripMod) noteStats({ dragS: strip.time - (s - quarter) / Math.max(1, state.speedMps) });
        }
        if (strip.phase === "count") {
          const left = Math.ceil(strip.count);
          if (left !== countShown) {
            countShown = left;
            setDrag((d) => ({ ...d, count: left }));
          }
        } else if (strip.phase !== "free") {
          strip.after = (strip.after ?? 0) + (strip.phase === "done" ? dt : 0);
          if (foe) Drag.stepDragRival(foe, strip.meters, strip.time + (strip.after ?? 0), dt);
          if (clockRef.current) say(clockRef.current, clockOf(strip.time));
        }
        drawFoe(dt);
        if (gapRef.current) {
          const gap = foe && strip.phase === "run" ? Math.round(foe.s - s) : 0;
          say(gapRef.current, gap ? `${Math.abs(gap)}${gap > 0 ? words.dragAhead : words.dragBehind}` : "");
        }
        if (event === "go") {
          foeTold = false;
          setDrag((d) => ({ ...d, phase: "run", count: 0 }));
          showToast(foeBoss ? `${bossName}${bossWords.hereDrag}` : null);
        }
        if (foe && foe.down > 0 && !foeTold && strip.phase === "run") {
          foeTold = true;
          showToast(words.dragRivalDown);
        }
        testNotes.drag = `${strip.phase},${s.toFixed(0)},${strip.time.toFixed(2)}`;
        if (event === "finish" && finishFriendly(strip.time)) setDrag({ phase: "done", count: 0, result: null });
        else if (event === "finish") {
          const rival = foe ? { gear: foe.gear, time: foe.finish } : null;
          tellPrints(0);
          if (!stripMod) {
            if (strip.meters === Drag.metersOf("quarter")) noteStats({ dragS: strip.time });
            addStat("races");
            if (wheeliePitch > 0.12) noteFeat("onewheel");
            if (foe && foe.finish !== null && foe.finish <= strip.time) streak = 0;
            if (foe && (foe.finish === null || strip.time < foe.finish)) {
              addStat("wins");
              wonRace();
              if (trial.warm) noteFeat("warm");
              if (foe.speed > 1 && (strip.meters - foe.s) / foe.speed < 0.1) noteFeat("photo");
              if (foeBoss) tellPrints(beatBoss(), bossWords.won);
              else if (foe.gear >= DRAG_GEAR) tellPrints(earnPrints("drag"));
            }
          }
          setDrag({ phase: "done", count: 0, result: { time: strip.time, trapMph: mphOf(strip.trap), rival } });
          /* Two bikes and a few seconds: a win here rolls like fourth in the dirt, a loss like last. */
          if (foe && (!stripMod || luckyRef.current)) {
            spinRef.current ??= createJunkSpin(T, audio.fx, prefersStill(), renderer);
            giveLootRef.current(foe.finish === null || strip.time < foe.finish ? 4 : 5);
          }
        }
        if (!crashing && !me && s >= Drag.ROAD_END) {
          /* Rolled up to the cones, or cannot crash: back to the line. */
          strip = Drag.newDragRun(strip.meters);
          relocate(Drag.START.x, Drag.START.z, Drag.START.yaw);
          setDrag((d) => (d.result ? d : { phase: "free", count: 0, result: null }));
          showToast(words.dragEnd);
        }
      };

      if (rideTestOn) {
        (window as unknown as { __rideTest?: unknown }).__rideTest = {
          left: () => fine.left(),
          clock,
          sent: () => world.share?.() ?? [],
          race: () => run,
          friends: () => ({ kind: friendlyRef.current, others: others(), pack, sprint, hold, place: placeRef.current?.textContent, tape: tape.take().path.length }),
          rivals: () => rivals.map((r) => ({ ...r, at: rivalPose(r, track) })),
          pack: (s: number, speed: number) => rivals.forEach((r, i) => Object.assign(r, { s: s - i * 4, speed })),
          extras: () => extras && { coins: extras.set.coins.filter((_, i) => !extras.coinUp(i)).length, pushed: extras.boosting(), mud: inMud, at: track.locate(state.x, state.z), mph: mphOf(state.speedMps) },
          climb: () => climb,
          moments: () => reel?.moments() ?? [],
          place: (x: number, z: number, yaw: number, hintY?: number) => {
            testPlace = { x, z, yaw, hintY };
            return true;
          },
          dig: (deep: number) => {
            peg = { dir: 1, dig: deep, t: 0 };
          },
          lift: (angle: number) => {
            wheeliePitch = angle;
          },
          push: (mps: number) => {
            state.speedMps = mps;
            invuln = 0;
          },
          world,
          wildlife,
          foot: () => me && { ...me, pitch: gazing.pitch, sprinting, standing, loose, fallen, raise: raise.t, knees: knees.x },
          boarding: () => boarding,
          put: (at: Partial<Walker>, pitch = gazing.pitch) => void (me && Object.assign(me, at), (gazing.pitch = pitch)),
          damage: damage.counts,
          down: () => startCrash(state.speedMps, 0, "impact"),
          body: () => ({ x: bikeBody.pos.x, y: bikeBody.pos.y, z: bikeBody.pos.z, v: bikeBody.vel.length() }),
          spray: () => spray.live,
          puddle: weather.puddle,
          strike: lightning.now,
          crash: startCrash,
          heat: (front: number, rear = front) => {
            [state.brakeHeat, state.rearHeat] = [front, rear];
          },
          pos: () => ({
            x: state.x,
            z: state.z,
            y: vert.y,
            yaw: state.yaw,
            speed: state.speedMps,
            grounded: vert.grounded,
            crash: crashing,
            foot: me && { ...me },
            fallen,
            hold: testHold > 0,
            surface: testNotes.surface || "",
          }),
          near: (x: number, z: number, r: number) => world.trafficNear(x, z, r),
        };
      }

      /* Put the bike at its spawn point before the first frame. */
      {
        const fx = Math.sin(state.yaw);
        const fz = -Math.cos(state.yaw);
        bikeRoot.position.set(state.x - fx * REAR_ABS, vert.y + 0.02, state.z - fz * REAR_ABS);
        bikeRoot.rotation.set(0, -state.yaw, 0);
        world.update(state.x, state.z, 0);
        testNotes.traffic = `${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
        testNotes.spawnReady = "1";
        testNotes.slide = "0.00";
      }
      if (speedRef.current) say(speedRef.current, "0");
      /* One bad frame must never freeze the ride: whatever broke, the bike goes back on the road. */
      let faultAt = -9e9;
      /** While the opening picture is still up. */
      let opening = false;
      /** Finding out what this computer can draw: as it looks at speed, since that is when it has to keep up. */
      let braced = false;
      let unsteady: (() => void) | undefined;
      const onTime = createPacer();
      /** One step lighter, the least missed first: corner shade, a softer picture, shadows, and the effects near the end. */
      const ease = () => {
        const step = eased++;
        if (step === 0 || step === 4) finish?.rest();
        else if (step === 2) (sunlight.rest(), lampShadows.rest());
        else {
          sharp = Math.max(0.65, sharp * 0.84);
          renderer.setPixelRatio(sharp * picture);
        }
      };
      const gl = renderer.getContext();
      const dot = new Uint8Array(4);
      /** How long something takes to draw, in ms, counting the graphics card: reading one dot back waits for it. */
      const timed = (work: () => void): number => {
        const from = performance.now();
        work();
        renderer.setRenderTarget(null);
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
        return performance.now() - from;
      };
      const costing = createCosts(renderer, scene, timed, draw, [
        { part: "shadows", off: () => (renderer.shadowMap.autoUpdate = false), on: () => (renderer.shadowMap.autoUpdate = true) },
        { part: "effects", off: () => (effectsRef.current = false), on: () => (effectsRef.current = true) },
        { part: "sharpness", off: () => renderer.setPixelRatio((sharp * picture) / 2), on: () => renderer.setPixelRatio(sharp * picture) },
      ]);
      let costingNow = false;
      /** What the ride itself takes, without the picture, smoothed. */
      let thinking = 0;
      let drawing = 0;
      gameRef.current = {
        onBike: () => !me,
        costs: (on) => {
          costingNow = on;
          if (on) costing.start();
          else costing.stop();
        },
        spawn: (what, n) => {
          const yaw = me ? me.yaw : state.yaw;
          if (what === "traffic") return world.bringTraffic?.(state.x, state.z, n) ?? 0;
          if (what === "animals") return wildlife?.bring(state.x, state.z, yaw, n) ?? 0;
          crew.set(n);
          return n;
        },
      };
      const tick = (now: number) => {
        raf = requestAnimationFrame(tick);
        /* A lower limit waits while a video is being made. */
        const limit = fpsLimitRef.current;
        if (!onTime(now, limit && (take || saver) ? Math.max(TAKE_FPS, limit) : limit)) return;
        /* A slow picture never means a slow bike: time that passed is ridden in small steps, and only
           the last one is drawn. Up to 0.3 s, which is 3 pictures a second. */
        const steps = player || opening ? 1 : clampNum(Math.ceil((now - last) / 50), 1, 6);
        const from = Math.max(last, now - 300);
        try {
          for (let i = 1; i <= steps; i++) {
            unseen = i < steps;
            const began = performance.now();
            drawing = 0;
            frame(steps > 1 ? from + ((now - from) * i) / steps : now, now - from);
            thinking += (performance.now() - began - drawing - thinking) * 0.1;
          }
          if (costingNow && !player && !crashing && !spinRef.current) {
            const report = costing.step(thinking);
            if (report) {
              costingNow = false;
              setCosts(report);
            }
          }
        } catch (e) {
          unseen = false;
          if (now - faultAt < 2000) return;
          faultAt = now;
          console.error(e);
          if (isClimb) startClimb();
          else respawn();
        }
      };
      let fpsCount = 0;
      let fpsFrom = performance.now();
      const frame = (now: number, gap = now - last) => {
        /* Pictures drawn over the last half second, for the counter in the corner. */
        if (!unseen) fpsCount++;
        if (now - fpsFrom >= 500) {
          if (fpsRef.current) say(fpsRef.current, `${Math.round((fpsCount * 1000) / (now - fpsFrom))} FPS`);
          fpsCount = 0;
          fpsFrom = now;
        }
        const real = Math.min(0.05, Math.max(0, (now - last) / 1000));
        slowFor = Math.max(0, slowFor - real);
        /* Slow against what was asked for: a 30 limit is not a struggling machine. */
        const late = 1.12 / goal();
        /* Judged on the average, not on single late frames: every other frame late is 40 a second,
           and the good ones in between used to cancel the bad ones out, so it stayed there. */
        if (!unseen) pace += (Math.min(gap / 1000, 0.1) - pace) * 0.06;
        lateFor = pace > late ? lateFor + real : 0;
        if (lateFor > 1.5 && eased < 6 && !testing && !unseen) {
          /* Only when the picture itself is slow to draw. A browser saving battery holds every page to
             30 a second, and a softer picture would not change that. */
          const took = timed(draw);
          if (took < 840 / goal()) lateFor = -30;
          else {
            ease();
            /* Under 40 a second is felt at once, so it takes two steps. */
            if (pace > 1 / 40 && eased < 6) ease();
            lateFor = 0;
          }
        }
        const mine = settingsRef.current;
        if (settingOf(mine, "picture") !== picture) renderer.setPixelRatio(sharp * (picture = settingOf(mine, "picture")));
        if (settingOf(mine, "shadows") !== shadows) {
          shadows = settingOf(mine, "shadows");
          sunlight.quality(shadows);
          lampShadows.quality(shadows);
          applySky(appliedTime, rainRef.current);
        }
        fine.texture(settingOf(mine, "texture"));
        /* The loot roll has its own sounds, and the friends window covers the ride: quiet under both. */
        const rolling = !!spinRef.current && spinRef.current.phase !== "idle";
        if (rolling || friendsOpenRef.current) audio.setMix(0, 0, 0, 0);
        else audio.setMix(settingOf(mine, "motor"), settingOf(mine, "music"), settingOf(mine, "ambience"), settingOf(mine, "wind"));
        const dt = !crashing && slowFor > 0 && !spinRef.current?.prize ? real * slowTo : real;
        last = now;
        /* A room full of friends can't be stopped for one of them. */
        if (held && (pausedRef.current || mapOpenRef.current || player)) {
          holdAgain = true;
          freeMouse();
        }
        if (((pausedRef.current && !together()) || document.hidden) && !opening) {
          take?.hold(true);
          audio.update({
            dt,
            speed: 0,
            topSpeed: specRef.current.topSpeedMps,
            throttle: 0,
            brake: 0,
            surface: "road",
            wheelie: false,
            airborne: false,
            paused: true,
          });
          return;
        }
        /* The junkyard spin takes over the whole picture; the ride waits behind it. */
        const show = spinRef.current;
        if (goRef.current && show && show.phase !== "idle") {
          /* The host started a race: what was won is kept, and the race doesn't wait. */
          show.stop();
          claimHeld();
          queueRef.current = [];
          setSpin(null);
          showToast(liveWords.kept);
        }
        if (goRef.current && player) endReplay();
        if (show && show.phase !== "idle") {
          const was = show.phase;
          audio.update({ dt, speed: 0, topSpeed: specRef.current.topSpeedMps, throttle: 0, brake: 0, surface: "road", wheelie: false, airborne: false, paused: false });
          show.step(dt, (host.clientWidth || 1) / (host.clientHeight || 1));
          if (unseen) {
            /* Catching up: only the last step is drawn. */
          } else if (finish) finish.draw(show.scene, show.camera, false, 0, 0);
          else renderer.render(show.scene, show.camera);
          testNotes.spin = show.phase;
          spinShown = show.phase === "show" ? spinShown + dt : 0;
          if (was === "show" && spinShown > 0.7 && spinShown - dt <= 0.7) setSpin((v) => (v ? { ...v, prize: show.prize } : v));
          state.speedMps = 0;
          if (together()) {
            /* The room goes on behind it: the streets still run, and friends still see this bike. */
            elapsed += dt;
            world.update(state.x, state.z, clock(), vert.y, camera.position);
            stayInRoom();
          }
          return;
        }
        if (replayAskRef.current && !crashing && !me) {
          const ask = replayAskRef.current;
          replayAskRef.current = null;
          answerReplay(ask, now);
        }
        if (player) {
          playReplay(now);
          if (together()) stayInRoom();
          return;
        }
        elapsed += dt;
        invuln = Math.max(0, invuln - dt);
        if (testPlace) {
          const tp = testPlace;
          testPlace = null;
          relocate(tp.x, tp.z, tp.yaw, tp.hintY);
        }
        if (testHold > 0) {
          testHold = Math.max(0, testHold - dt);
          if (testHold <= 0) testNotes.spawnReady = "1";
        }

        if (goRef.current) {
          goRef.current = false;
          startLive();
        }
        if (friendlyRef.current === "room" && !liveNow().room) setFriendlyNow(null);
        placeInRoom(dt);
        if (streetRef.current || (restartRef.current && sprint)) {
          streetRef.current = restartRef.current = false;
          if (friendlyRef.current === "room" && raceClock() !== null) showToast(liveWords.blocked);
          else {
            friendlyRef.current = null;
            freshStart();
            startStreet();
          }
        }
        if (freeRef.current && inTown) {
          freeRef.current = false;
          endStreet();
          setFriendlyNow(null);
        }
        if (restartRef.current && friendlyRef.current === "room") {
          if (raceClock() !== null) {
            restartRef.current = false;
            showToast(liveWords.blocked);
          } else friendlyRef.current = null;
        }
        if (restartRef.current) {
          restartRef.current = false;
          if (isCourse) restartCourse();
          if (isDrag) startDrag();
          if (isClimb) startClimb();
        }
        if (freeRef.current) {
          freeRef.current = false;
          freeDrag();
        }

        /* ---------------- on foot: the ride goes on around you */
        if (me) {
          audio.update({ dt, speed: 0, topSpeed: specRef.current.topSpeedMps, throttle: 0, brake: 0, surface: "road", wheelie: false, airborne: false, paused: false, afoot: true });
          audio.setSkid(0);
          audio.setGrate(0, false);
          if (isCourse) runCourse(dt);
          if (isDrag) runDrag(dt);
          if (climb?.phase === "run" && !tryOver) climb.time += dt;
          runStreet(dt);
          stepFriends(dt);
          playOthers(dt);
          const who = me as Walker | null;
          if (who) {
            walk(who, dt);
            if (me) watchWalker(who, dt);
          }
          stepPuffs(dt);
          scrape.step(dt, 0, bikeRoot.position.x, bikeRoot.position.y, bikeRoot.position.z, 0, 0, 0);
          damage.step(dt);
          if (me) aroundMe(dt, state.x, vert.y, state.z, state.yaw, Math.hypot((me as Walker).vx, (me as Walker).vz));
          world.update(state.x, state.z, clock(), vert.y, camera.position);
          drawCorner();
          pointWay();
          setWind(0);
          testNotes.streaks = testNotes.burnout = "0";
          if (me) draw();
          return;
        }

        /* ---------------- crash branch: tumble, then stand up */
        if (crashing) {
          audio.update({
            dt,
            speed: 0,
            topSpeed: specRef.current.topSpeedMps,
            throttle: 0,
            brake: 0,
            surface: "road",
            wheelie: false,
            airborne: false,
            /* Not paused: the crash cue needs the master live to ring out. */
            paused: false,
            afoot: true,
          });
          crashT += real;
          if (isCourse) runCourse(dt);
          if (isDrag) runDrag(dt);
          if (climb?.phase === "run" && friendlyRef.current === "room") climb.time += dt;
          runStreet(dt);
          stepFriends(dt);
          playOthers(dt);
          bikeBody.step(dt);
          bikeBody.place(bikeRoot);
          audio.setSkid(0);
          /* A bike that falls or slides into the sea throws up one splash: spray, rings and the sound.
             The splash is at the surface; where the water has a surface of its own, use that. */
          const seaTop = world.waterTop;
          const surfaceY = seaTop ?? world.heightAt(bikeBody.pos.x, bikeBody.pos.z, bikeBody.pos.y);
          const inSea = world.inWater(bikeBody.pos.x, bikeBody.pos.z);
          const sunk = seaTop !== undefined ? bikeBody.pos.y <= seaTop + 0.35 : bikeBody.pos.y < surfaceY + 1.2;
          if (!splashed && testNotes.crash !== "water" && inSea && sunk) {
            splashed = true;
            const power = 0.55 + Math.min(0.55, bikeBody.vel.length() * 0.03);
            world.splash?.(bikeBody.pos.x, bikeBody.pos.z, power);
            audio.splash(power);
            addSplat("water", 36);
            damage.burst(chest.set(bikeBody.pos.x, surfaceY + 0.4, bikeBody.pos.z), heading.set(0, 1, 0), surfaceY - 1, [0xf2fbff, 0xbfe6ff, 0x8fd4e6], 34, 3.4 + Math.min(3.5, bikeBody.vel.length() * 0.14));
          }
          if (inSea && bikeBody.vel.length() > 2 && sunk) spawnPuff(bikeBody.pos.x, bikeBody.pos.y, bikeBody.pos.z, crashFw.x, crashFw.z, "water");
          /* Down and sliding: bars, pegs and frame drag on the ground until it stops. */
          const { rub } = bikeBody;
          const under = world.inWater(rub.x, rub.z) ? "water" : world.surfaceAt(rub.x, rub.z, rub.y + 0.5);
          const loose = under === "dirt" || under === "grass";
          const drag = rub.on && rub.speed > 0.7 && under !== "water" ? clampNum(0.2 + rub.speed / 9, 0, 1) : 0;
          /* From inside the helmet it is the rider who hits the road, not the bike: thuds, no scraping. */
          const falling = thrown.off;
          audio.setGrate(falling ? 0 : drag, loose);
          /* Sand and grass give up dust and the odd spark. Tarmac gives fire. */
          scrape.step(dt, effectsRef.current ? drag * (loose ? 0.12 : 1) : 0, rub.x, rub.y, rub.z, bikeBody.vel.x / (rub.speed || 1), bikeBody.vel.z / (rub.speed || 1), rub.speed);
          scrapeClock -= dt;
          if (loose && drag > 0.3 && scrapeClock <= 0) {
            scrapeClock = 0.05;
            spawnPuff(rub.x, rub.y + 0.1, rub.z, crashFw.x, crashFw.z, under);
          }
          clankClock -= dt;
          if (!falling && crashT > 0.18 && rub.bang > 2.2 && clankClock <= 0) {
            clankClock = 0.17;
            audio.crash(0.2 + Math.min(0.55, rub.bang * 0.07), loose ? "ground" : "metal");
          }
          testNotes.grate = drag.toFixed(2);
          wheelSpin -= dt * 6;
          rearWheel.rotation.z = wheelSpin;
          frontWheel.rotation.z = wheelSpin;
          stepPuffs(dt);
          /* The street carries on, so a shoved car slides and a snapped tree falls while you tumble. */
          damage.step(dt);
          aroundMe(dt, bikeBody.pos.x, bikeBody.pos.y, bikeBody.pos.z, state.yaw, bikeBody.vel.length());
          world.update(bikeBody.pos.x, bikeBody.pos.z, clock(), vert.y, camera.position);

          setWind(0);
          testNotes.streaks = "0";
          testNotes.burnout = "0";
          if (!still) {
            /* In both views: the view becomes the rider's own, thrown off and tumbling until it comes to rest. */
            if (!thrown.off) {
              thrown.off = true;
              if (crashT > 0.12) thrown.eye.set(bikeBody.pos.x, bikeBody.pos.y + 1, bikeBody.pos.z);
              else if (camera.position.distanceTo(thrown.eye) < 1.5) thrown.eye.copy(camera.position);
              chest.copy(bikeBody.vel).multiplyScalar(1.04);
              chest.y += 1.3 + Math.min(2.6, bikeBody.vel.length() * 0.11);
              thrown.from.copy(camera.position);
              thrown.look.copy(camera.quaternion);
              fall.start(thrown.eye, camera.quaternion, crashFw, chest, thrown.pitch, thrown.roll);
            }
            fall.step(dt, bikeBody.pos);
            const met = fall.hit();
            if (met > 1.6 && clankClock <= 0) {
              clankClock = 0.16;
              audio.fx.foot.fall(world.surfaceAt(fall.head.x, fall.head.z, fall.head.y + 0.5), met);
            }
            camera.position.copy(fall.head);
            camera.quaternion.copy(fall.quat);
            /* From behind the bike, the view rushes into the rider's helmet as they come off. */
            const into = Math.min(1, crashT / 0.22);
            if (into < 1 && cameraRef.current === "third") {
              camera.position.lerpVectors(thrown.from, fall.head, into * into);
              camera.quaternion.slerpQuaternions(thrown.look, fall.quat, into * into);
            }
            testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
            testNotes.camClip = "0";
            camInit = false;
            draw();
            crashOver();
            return;
          }
          if (cameraRef.current === "first") {
            /* With reduced motion the view holds steady along the last heading instead, no swing.
               The view point is pulled in front of any wall behind the bike. */
            const fpX = clampNum(bikeBody.pos.x - crashFw.x * 1.2, -bound, bound);
            const fpZ = clampNum(bikeBody.pos.z - crashFw.z * 1.2, -bound, bound);
            const tClear = clearT(bikeBody.pos.x, bikeBody.pos.z, fpX, fpZ, 0.35);
            const fpSafe = pushOut(
              bikeBody.pos.x + (fpX - bikeBody.pos.x) * tClear,
              bikeBody.pos.z + (fpZ - bikeBody.pos.z) * tClear,
              0.35,
            );
            camera.position.set(fpSafe.x, world.heightAt(fpSafe.x, fpSafe.z, bikeBody.pos.y + 0.6) + 1.3, fpSafe.z);
            testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
            testNotes.camClip = tClear < 0.999 ? "1" : "0";
            camera.up.set(0, 1, 0);
            camera.lookAt(
              camera.position.x + crashFw.x * 10,
              camera.position.y - 0.25,
              camera.position.z + crashFw.z * 10,
            );
            draw();
            crashOver();
            return;
          }
          {
            /* The camera is towed along behind the slide. */
            const [dx, dz] = [bikeBody.pos.x - crashCamBase.x, bikeBody.pos.z - crashCamBase.z];
            const far = Math.hypot(dx, dz);
            if (far > 7.5) {
              crashCamBase.x += dx * (1 - 7.5 / far);
              crashCamBase.z += dz * (1 - 7.5 / far);
            }
            const floorY = world.heightAt(crashCamBase.x, crashCamBase.z, bikeBody.pos.y + 0.6);
            /* In the sea the camera goes down with the bike; in deep water it follows the bike under
               the surface, so the sinking bike and the dark blue water fill the view. */
            let camWant = floorY + 2.6;
            if (world.waterTop !== undefined && world.inWater(crashCamBase.x, crashCamBase.z)) {
              const deep = world.waterTop - Math.min(floorY, world.heightAt(bikeBody.pos.x, bikeBody.pos.z, bikeBody.pos.y + 0.6));
              camWant = deep > 1.9 ? Math.max(floorY + 0.9, bikeBody.pos.y + 1.3) : Math.max(floorY + 2.6, bikeBody.pos.y + 1.8);
            }
            crashCamBase.y += (camWant - crashCamBase.y) * Math.min(1, dt * 6);
          }
          crashLook.copy(bikeBody.pos);
          crashLook.y = isDrag ? crashLook.y + 0.8 : Math.max(crashLook.y + 0.8, 0.8);
          if (!camInit) {
            camPos.copy(crashCamBase);
            camLook.copy(crashLook);
            camInit = true;
          } else {
            camPos.lerp(crashCamBase, 1 - Math.exp(-dt * 4.5));
            camLook.lerp(crashLook, 1 - Math.exp(-dt * 8));
          }
          const crashWantX = clampNum(camPos.x, -bound, bound);
          const crashWantZ = clampNum(camPos.z, -bound, bound);
          const crashClear = clearT(bikeBody.pos.x, bikeBody.pos.z, crashWantX, crashWantZ, 0.4);
          const crashSafe = pushOut(
            bikeBody.pos.x + (crashWantX - bikeBody.pos.x) * crashClear,
            bikeBody.pos.z + (crashWantZ - bikeBody.pos.z) * crashClear,
            0.4,
          );
          camera.position.set(crashSafe.x, camPos.y, crashSafe.z);
          testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          testNotes.camClip = crashClear < 0.999 ? "1" : "0";
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          draw();
          crashOver();
          return;
        }

        /* ---------------- normal ride: free roam */
        const keys = keysRef.current;
        const touch = touchRef.current;
        /* Controls stay locked while a spawn is handing over the road. */
        const finished = (isCourse && run.phase === "done") || (isDrag && strip.phase === "done") || (isClimb && climb?.phase === "done") || sprint?.phase === "done";
        const holdControls = pausedRef.current || testHold > 0 || hold > 0 || sprint?.phase === "count" || (isCourse && run.phase === "count") || (isDrag && strip.phase === "count");
        const canLeave = !holdControls && !finished && !take && !burnoutNow && !world.inWater(state.x, state.z);
        const canStop = canLeave && vert.grounded;
        stoodFor = canStop && state.speedMps < 0.5 && !keys.up && !touch.throttle ? stoodFor + dt : 0;
        /* With keys, F does it. A phone needs something to tap, and only where a race is not at stake. */
        showFoot(stoodFor > 0.5 ? "stop" : canLeave && fingers && state.speedMps > 4 && (inCity || roamRef.current) ? "bail" : "");
        if (cheatsRef.current.fly && canLeave) {
          getOff();
          draw();
          return;
        }
        if (mountRef.current) {
          mountRef.current = false;
          if (state.speedMps < 2 ? canStop : canLeave) {
            getOff();
            draw();
            return;
          }
        }
        if (roadRef.current && !((inCity || roamRef.current) && canLeave && toRoad())) roadRef.current = false;
        /* Still getting on: the bike waits. */
        if (boarding > 0) state.speedMps = 0;
        const input = {
          throttle: boarding <= 0 && !holdControls && !finished && (keys.up || touch.throttle) ? 1 : 0,
          brake: finished || (boarding <= 0 && !holdControls && (keys.down || touch.brake)) ? 1 : 0,
          steer: holdControls || boarding > 0 ? 0 : (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0),
        };
        /* On the start line: hold the button, or throttle and brake, to spin the rear tire warm. The
           lights wait for it, unless friends are on the grid too. */
        const lining = testHold <= 0 && !crashing && ((isCourse && run.phase === "count") || (isDrag && strip.phase === "count") || sprint?.phase === "count");
        const burning = lining && (burnRef.current || ((keys.up || touch.throttle) && (keys.down || touch.brake)));
        if (lining && !wasLining) {
          warm = warmFor = 0;
          trial = newTrial();
        }
        if ((isCourse && run.phase === "run") || (isDrag && strip.phase === "run")) {
          if (input.brake > 0.1) trial.braked = true;
          if (cameraRef.current !== "first") trial.eyes = false;
        }
        if (!lining && wasLining) {
          burnRef.current = false;
          /* Quitting or crashing on the line is not a start. */
          if ((isCourse && run.phase === "run") || (isDrag && strip.phase === "run") || sprint?.phase === "run") {
            start = startGrade(warm);
            warmFor = START_SECS;
            kicked = false;
            trial.warm = start === "perfect";
            if (start === "bad") noteFeat("cooked");
            setLaunched(start);
          }
        }
        wasLining = lining;
        if (burning && warm < WARM_MAX) {
          warm += dt / 1.6;
          if (!friendlyRef.current && isCourse) run.count += dt;
          if (!friendlyRef.current && isDrag) strip.count += dt;
        }
        /* Anywhere else it works the same, on pavement: spin the tire warm, let go and leave quicker. */
        if (burnoutNow && !lining && world.surfaceAt(state.x, state.z, vert.y + 0.5) === "road") {
          warm = Math.min(WARM_MAX, (spun ? warm : 0) + dt / 1.6);
          spun = true;
        } else if (spun) {
          spun = false;
          if (!lining && startGrade(warm) !== "ok") {
            start = startGrade(warm);
            warmFor = START_SECS;
            kicked = false;
            setLaunched(start);
          }
        }
        if (burnBoxRef.current) {
          flag(burnBoxRef.current, "line", lining && !lineupRef.current ? "1" : "0");
          flag(burnBoxRef.current, "on", spun || (lining && warm > 0) ? "1" : "0");
        }
        if ((lining || spun) && burnBoxRef.current) {
          burnBoxRef.current.style.setProperty("--warm", String(Math.min(1, warm / WARM_MAX)));
          flag(burnBoxRef.current, "zone", startGrade(warm));
        }
        /* Sandbox overrides are game-only: they never touch the saved build. */
        /* Races are on the bikes as built. Riding around with friends, the sandbox is anyone's. */
        const racing = friendlyRef.current !== null && (isDrag ? strip.phase !== "free" && strip.phase !== "done" : inTown ? sprint !== null && sprint.phase !== "done" : true);
        const shown = sandboxRef.current;
        const sb = !racing ? shown : friendlyRef.current === "room" ? { ...SANDBOX_DEFAULT, time: shown.time, density: shown.density } : { ...SANDBOX_DEFAULT, time: shown.time };
        const baseSpec = specRef.current;
        /* Clamp even if a stored value bypassed the inputs. */
        const locked = isRace && !liveNow().room;
        const sbSpeed = locked || sb.speedMph === null ? null : clampSandboxSpeed(sb.speedMph);
        const sbTorque = locked ? 1 : clampSandboxTorquePct(sb.torqueScale * 100) / 100;
        god = !locked && sb.safe;
        const cheats = cheatsRef.current;
        modified = god || sbSpeed !== null || sbTorque !== 1 || cheats.fly || cheats.jump !== 1 || cheats.run !== 1;
        stripMod ||= modified;
        runMod ||= modified;
        let specNow: RideSpec =
          sbSpeed !== null || sbTorque !== 1
            ? {
                ...baseSpec,
                topSpeedMph: sbSpeed ?? baseSpec.topSpeedMph,
                topSpeedMps: (sbSpeed ?? baseSpec.topSpeedMph) * MPH_TO_MPS,
                accelMps2: baseSpec.accelMps2 * sbTorque,
              }
            : baseSpec;
        if (powers) {
          const toward = (now: number, want: number) => (want > now ? want : Math.max(want, now - now * 0.9 * dt));
          speedBoost = toward(speedBoost, powers.times("speed", memberRef.current));
          torqueBoost = toward(torqueBoost, powers.times("torque", memberRef.current));
          if (speedBoost > 1 || torqueBoost > 1)
            specNow = {
              ...specNow,
              topSpeedMph: specNow.topSpeedMph * speedBoost,
              topSpeedMps: specNow.topSpeedMps * speedBoost,
              accelMps2: specNow.accelMps2 * torqueBoost * (1 + (speedBoost - 1) * 0.6),
            };
        }
        if (climbWorld) {
          const spot = climbWorld.map.locate(state.x, state.z);
          if (spot) {
            const map = climbWorld.map;
            const [dx, dz] = [Math.sin(state.yaw) * 3, -Math.cos(state.yaw) * 3];
            const grade =
              Math.abs(spot.d) > OFF_ROAD
                ? (map.heightAt(state.x + dx, state.z + dz) - map.heightAt(state.x - dx, state.z - dz)) / 6
                : ((map.levelAt(spot.s + 6) - map.levelAt(spot.s - 6)) / 12) * Math.cos(state.yaw - map.yawAt(spot.s));
            specNow = gradeSpec(specNow, grade);
          }
        } else if (isDrag && strip.phase === "free" && vert.grounded) {
          /* Hills are felt on a free ride. A race leaves them out, so times still compare with the ones already on the board. */
          const [dx, dz] = [Math.sin(state.yaw) * 3, -Math.cos(state.yaw) * 3];
          specNow = gradeSpec(specNow, (world.heightAt(state.x + dx, state.z + dz) - world.heightAt(state.x - dx, state.z - dz)) / 6);
        }
        /* What lifts the front wheel. A pad or a perfect start pushes the bike along, but never flips it. */
        let lift = specNow;
        if (extras) {
          /* On the throttle as the lights go out, not before: the clutch-perfect start. */
          const on = input.throttle > 0.5;
          if (on && !throttleWas) throttleAt = elapsed;
          throttleWas = on;
          if (on && elapsed >= goAt && Math.abs(throttleAt - goAt) < 0.3) {
            launch = 1.5;
            audio.fx.power();
            showToast(words.launch);
            goAt = Number.NaN;
          } else if (elapsed - goAt > 0.3) goAt = Number.NaN;
          launch = Math.max(0, launch - dt);
          if (launch > 0 || extras.boosting())
            specNow = { ...specNow, topSpeedMph: specNow.topSpeedMph * BOOST.top, topSpeedMps: specNow.topSpeedMps * BOOST.top, accelMps2: specNow.accelMps2 * BOOST.pull };
        }
        /* A burnout on the line pays off in the first few seconds. */
        if (warmFor > 0) {
          warmFor -= dt;
          specNow = launchSpec(specNow, start);
          if (!kicked && input.throttle > 0) {
            kicked = true;
            state.speedMps = Math.max(state.speedMps, kickOf(start, specNow.topSpeedMps));
          }
        }
        /* Tucked in behind a vehicle the air is already moving, so the bike runs on past its own top speed. */
        tow += (towWant - tow) * Math.min(1, dt * 1.8);
        if (tow > 0.02) specNow = { ...specNow, topSpeedMph: specNow.topSpeedMph * (1 + 0.12 * tow), topSpeedMps: specNow.topSpeedMps * (1 + 0.12 * tow), accelMps2: specNow.accelMps2 * (1 + 0.25 * tow) };
        /* The pack empties as you ride. A flat one still limps along to earn a recharge; races
           always start full and never cut out half way round. */
        const streetRace = sprint !== null && sprint.phase !== "done";
        if (!isClimb && !streetRace) chargeRef.current = drainBattery(chargeRef.current, baseSpec, state.speedMps, input.throttle, dt);
        const flat = chargeRef.current <= 0 && inTown && !streetRace;
        /* A tired pack is a slower bike. The strip and the mountain always run on a full one. */
        if ((inTown && !streetRace) || isCourse) specNow = sagSpec(specNow, chargeRef.current);
        if (flat) specNow = flatSpec(specNow);
        if (flat) noteFeat("empty");
        testNotes.charge = chargeRef.current.toFixed(3);
        /* Wheelie capability from the effective launch acceleration (the build's own plus
           sandbox torque). A logarithmic curve keeps responding across the whole
           100-2000% range: each step in torque lifts the front higher and at more speed,
           and only the top of the range over-rotates into a loop-out. */
        if (!extras || (launch <= 0 && !extras.boosting())) lift = specNow;
        const aNow = lift.accelMps2;
        const capNow = 0.7 * Math.log(1 + aNow / 1.6);
        const setupNow = BRAKE_SETUPS[brakeSetupRef.current] ?? BRAKE_SETUPS.balanced;
        /* Stoppie: the rear wheel is raised (or lifting) means drive torque is off.
           W cannot add speed, but the bike keeps rolling on its own momentum and
           braking/rolling resistance slow it normally. On touchdown the drive eases
           back in so the speed never jumps. */
        const stoppieKick =
          stoppieRef.current &&
          stoppiePitch < 0.05 &&
          wheeliePitch < 0.05 &&
          vert.grounded &&
          !crashing &&
          state.speedMps >= 6 &&
          input.brake >= 0.5;
        const rearRaised = stoppieWasUp || stoppiePitch > 0.015 || stoppieKick;
        if (rearRaised) stoppieDrive = 0;
        else if (stoppieDrive < 1) stoppieDrive = Math.min(1, stoppieDrive + dt * 4);
        /* A peg drag is a trick of its own: the button there works the lean meter. */
        steerNow = easeSteer(steerNow, peg.dir ? pegSteer(peg, input.steer) : input.steer, state.speedMps, dt * settingOf(mine, "steering"));
        const driveInput = { ...input, steer: steerNow, throttle: input.throttle * stoppieDrive };
        const underfoot = testNotes.surface;
        if (isDrag && vert.grounded && Math.abs(state.x - Drag.bend(state.z)) <= Drag.HALF_WIDTH) {
          const way = Drag.heading(state.z);
          const off = Math.atan2(Math.sin(state.yaw - way), Math.cos(state.yaw - way));
          const racing = strip.phase !== "free";
          /* The bike follows the sweep of the road by itself in a race, and on a free ride once it is too fast to be steered round it. */
          const hold = racing ? 1 : Math.abs(off) < 0.35 ? clampNum((state.speedMps - 45) / 45, 0, 1) : 0;
          state.yaw += (Drag.heading(state.z - Math.cos(state.yaw) * state.speedMps * dt) - way) * hold;
          if (racing) {
            /* The bars do less as speed builds, and the bike lines itself up again. In free roam it steers like any bike. */
            driveInput.steer = steerNow / (1 + (state.speedMps / 18) ** 2);
            if (!input.steer) state.yaw -= off * (1 - Math.exp(-dt * 2.2));
          }
        }
        const loose = underfoot === "dirt" || underfoot === "grass";
        const wetNow = rainRef.current && !sheltered;
        /* Peg drag: only on hard ground with both wheels down. The strip has no room for it. */
        peg = stepPeg(peg, {
          ask: pegAskRef.current, steer: input.steer, speed: state.speedMps,
          able: !isDrag && !loose && vert.grounded && input.brake < 0.5 && wheeliePitch < 0.12 && stoppiePitch < 0.05,
          lean: specNow.tread?.[wetNow ? "wet" : "dry"].lean ?? 30,
          grip: (specNow.tread?.[wetNow ? "wet" : "dry"].hold ?? 1) * (1 - grimeLoss(grime, "road", wetNow)),
        }, dt);
        /* The ask stands until the lean is under way, so one bump does not cancel it, or until the rider lets go. */
        if (peg.dig > 0.1 || input.steer !== pegAskRef.current) pegAskRef.current = 0;
        if (peg.dig >= 1) {
          startCrash(state.speedMps, peg.dir, "lowside");
          draw();
          return;
        }
        /* Big Basin Way: off the pavement in a lean, the bike goes on falling into it. */
        if (isClimb) {
          laid = stepOverlean(laid, {
            loose, wasLoose, shown: tilt.rotation.z, normal: state.leanRad, steer: input.steer,
            speed: state.speedMps, grounded: vert.grounded, hold: specNow.tread?.loose.hold ?? 1,
          }, dt);
          wasLoose = loose;
          testNotes.over = `${laid.dir},${laid.k.toFixed(2)}`;
          if (laid.k >= 1) {
            startCrash(state.speedMps, -laid.dir, "lowside");
            draw();
            return;
          }
        }
        /* What the tires have picked up, and what it costs them. */
        const rainOn = wetNow && rainRef.current;
        const under: GrimeGround = inMud || (isClimb && climbWorld?.map.inCreek(state.x, state.z)) ? "mud" : loose ? "loose" : rainOn && weather.puddle(state.x, state.z) > 0.15 ? "puddle" : "road";
        /* On pavement a burnout scrubs the tire. On dirt it only digs up more. */
        if (burnoutNow) grime = under === "road" ? spinClean(grime, dt) : stepGrime(grime, under, rainOn, 36 * dt);
        else if (vert.grounded) grime = stepGrime(grime, under, rainOn, state.speedMps * dt, Math.abs(state.slideRad ?? 0) > 0.25);
        const dirtyBy = grimeLoss(grime, under, rainOn);
        if (dirtyBy > 0.12 && under === "road" && elapsed > grimeTold) {
          grimeTold = elapsed + 60;
          showToast(grime.mud > grime.dirt ? words.grime.mud : words.grime.dirt);
        }
        grimeLook.show(grime, appliedDay ? 1 : 0.45);
        testNotes.grime = `${grime.dirt.toFixed(2)},${grime.mud.toFixed(2)},${grime.wet.toFixed(2)}`;
        const next = stepRide(state, driveInput, specNow, dt, setupNow.id, {
          loose,
          dirty: dirtyBy,
          wet: wetNow,
          tuck: peg.dig,
          /* On the mountain a bend taken too fast runs wide, as it would. */
          sideMps2: isClimb ? SIDE_GRIP : track.side && isCourse ? track.side : undefined,
          brakes: isCourse ? track.brakes : undefined,
          steady: isClimb && underfoot === "road",
          grounded: vert.grounded,
          only: wheeliePitch > 0.12 ? "rear" : stoppiePitch > 0.12 ? "front" : undefined,
        });
        if (burnoutNow) next.rearHeat = burnHeat(next.rearHeat ?? 0, dt);
        const s = next.speedMps;
        const fx = Math.sin(next.yaw);
        const fz = -Math.cos(next.yaw);
        testNotes.brakeSetup = setupNow.id;
        testNotes.brake = next.brakeBuild.toFixed(2);
        /* Squeeze the silver levers on the real bike with the brake input. */
        built.setBrake(Math.min(1, next.brakeBuild * input.brake));
        built.setDisplay(mphOf(s));
        const heats = [next.brakeHeat, next.rearHeat ?? 0];
        built.setHeat(heats[0], heats[1]);
        testNotes.heat = heats.map((h) => h.toFixed(3)).join();
        /* A box for each end, shown once it is properly warm and gone when it has cooled right down. */
        for (const [i, gauge] of [brakeFrontRef.current, brakeRearRef.current].entries()) {
          if (!gauge) continue;
          const heat = heats[i];
          showIf(gauge, heat >= (gauge.hidden ? 0.2 : 0.12));
          if (gauge.hidden) continue;
          const zone = heat > BRAKE_FADES ? "fading" : heat > BRAKE_GLOW ? "hot" : "warm";
          flag(gauge, "zone", zone);
          const [label, temp, fill, note] = gauge.querySelectorAll<HTMLElement>("[data-b]");
          const words = copy.labs.ride.brakes[i ? "rear" : "front"];
          say(label, words.name);
          say(temp, `${brakeTempF(heat).toLocaleString("en-US")}\u00b0F`);
          fill.style.transform = `scaleX(${Math.max(0.02, heat).toFixed(3)})`;
          say(note, words[zone]);
        }

        /* ---------------- wheelie: double-tap throttle at any speed, then balance.
           The faster the bike goes, the harder it is to hold. A weak build barely lifts. */
        /* Asked for while the rear is still up from a stoppie: it waits until both wheels are down. */
        const wantsUp = launchRef.current > 0 && performance.now() - launchRef.current < 320;
        const rearFirst = wantsUp && stoppiePitch > 0.015;
        if (rearFirst) {
          if (input.throttle > 0.5) launchRef.current = performance.now();
        } else if (wantsUp) {
          launchRef.current = 0;
          if ((wheeliePitch < 0.06 || powerUp) && vert.grounded && !crashing) {
            if (capNow > 0.18) {
              /* Enough effective launch torque at this speed: kick the front wheel up. */
              wheelieRate = Math.max(0, wheelieRate) + wheelieKick(capNow, s, s / specNow.topSpeedMps) * (specNow.frame?.kick ?? 1);
              wheelieWasUp = true;
              powerUp = false;
              testNotes.launch = "up";
            } else {
              /* Weak build: a small nose lift only, then normal acceleration. */
              wheelieRate += 0.45;
              wheelieWasUp = true;
              testNotes.launch = "weak";
              showToast("This build has little launch torque - the front only lifts a little");
            }
          } else {
            testNotes.launch = "missed";
          }
        }
        /* Power wheelie: a hard enough pull floats the front with no double-tap. Shutting the
           throttle or touching the brake hands it back to the normal, fast drop. */
        const float =
          vert.grounded && input.throttle > 0.9 && input.brake < 0.1 && stoppiePitch < 0.05
            ? powerLift(aNow, s, specNow.topSpeedMps) * (warmFor > 0 ? STARTS[start].lift : 1) * Math.min(1.1, specNow.frame?.kick ?? 1)
            : 0;
        if (float > 0.03 && (powerUp || wheeliePitch < 0.06) && !(wheelieRate > 0.1 && !powerUp)) {
          powerUp = true;
          wheelieWasUp = true;
          wheelieRate += ((float - wheeliePitch) * 16 - wheelieRate * 6.5) * dt;
          wheeliePitch = Math.max(0, wheeliePitch + wheelieRate * dt);
        } else if (wheeliePitch > 0.001 || wheelieRate > 0.001) {
          /* Once a power wheelie runs out of pull, the front goes all the way down. */
          if (powerUp) wheelieDrop = true;
          powerUp = false;
          /* A balancing act, not a pose: see stepWheelie. */
          const w = stepWheelie({ angle: wheeliePitch, rate: wheelieRate }, wheelieDrop ? 0 : input.throttle, input.brake * brakeFade(next.rearHeat ?? 0), s, capNow, dt, s / lift.topSpeedMps, Math.sin(elapsed * 5.1) * 0.6 + Math.sin(elapsed * 11.3) * 0.4, specNow.frame?.tippy);
          wheeliePitch = w.angle;
          wheelieRate = w.rate;
          if (wheeliePitch > WHEELIE_LOOP) {
            startCrash(s, input.steer, "loopout");
            draw();
            return;
          }
          /* Settle only once the lift has stopped rising, so a launch kick is never
             cancelled on a short first frame. */
          if (wheeliePitch <= 0.02 && wheelieRate <= 0.05) {
            if (wheelieWasUp && input.throttle < 0.2) {
              showToast("Front wheel down");
            }
            wheeliePitch = Math.max(0, wheeliePitch);
            wheelieRate = 0;
            wheelieWasUp = false;
            wheelieDrop = false;
          }
        }
        if (wheeliePitch > 0.3) {
          wheelieCur += dt;
        } else if (wheeliePitch <= 0.02) {
          wheelieCur = 0;
        }
        /* ---------------- stoppie: double-tap brake at speed, then keep holding it.
           The rear lifts under the front brake, grows with setup stoppie bias and
           speed, and comes back down when the brake eases. Throttle is ignored for
           drive while raised and cannot set it down; it eases back in after touchdown.
           A plain single S press only brakes and never sets stoppieRef. */
        if (stoppieRef.current) {
          stoppieRef.current = false;
          if (stoppiePitch < 0.05 && wheeliePitch < 0.05 && vert.grounded && !crashing) {
            if (s < 6) {
              testNotes.stoppieLaunch = "too-slow";
              showToast("Too slow for a stoppie - get up to speed first");
            } else if (input.brake < 0.5) {
              testNotes.stoppieLaunch = "missed";
              showToast("Hold the brake after the second tap to lift the rear");
            } else {
              stoppieRate += (0.95 + setupNow.stoppie * (specNow.frame?.stoppie ?? 1) * 0.9) * (0.35 + 0.65 * clampNum((s - 4) / 12, 0, 1));
              stoppieHoldSpeed = s;
              stoppieWasUp = true;
              testNotes.stoppieLaunch = "up";
            }
          } else {
            testNotes.stoppieLaunch = "missed";
          }
        }
        if (stoppiePitch > 0.001 || stoppieRate > 0.001) {
          /* The pose lift follows the speed at launch, not the decaying road speed, so
             the rear stays up while the bike rolls on and slows. Throttle is left out of
             the balance on purpose: W cannot drive the bike or push the rear down while
             the trick is held; easing the brake is what sets it down. */
          const spd = clampNum((Math.max(s, stoppieHoldSpeed) - 2) / 8, 0, 1);
          /* Nothing holds the rear up once the bike has stopped: it falls back onto both
             wheels, brake held or not. */
          const rolling = clampNum((s - 0.4) / 2.2, 0, 1);
          const rise = rearFirst ? 0 : input.brake * brakeFade(next.brakeHeat) * (0.85 + setupNow.stoppie * (specNow.frame?.stoppie ?? 1) * 0.8) * (0.3 + 0.7 * spd) * rolling;
          const drop = (1 - input.brake) * 2.8 + 1.0 - 0.3 * (1 - spd) + (1 - rolling) * 7 + (rearFirst ? 12 : 0);
          stoppieRate += (rise - drop - stoppiePitch * 1.1 - stoppieRate * 2.6) * dt;
          stoppiePitch += stoppieRate * dt;
          if (stoppiePitch > 1.15) {
            startCrash(s, input.steer, "endo");
            draw();
            return;
          }
          if (stoppiePitch <= 0.015 && stoppieRate <= 0.05) {
            if (stoppieWasUp) showToast("Rear wheel down");
            stoppiePitch = Math.max(0, stoppiePitch);
            stoppieRate = 0;
            stoppieWasUp = false;
            stoppieHoldSpeed = 0;
          }
        }
        const stoppieAngle = stoppiePitch;
        /* Forward momentum stays intact: stepRide already moved the bike by its own
           speed and slowed it with brake and rolling resistance. Drive torque is
           suppressed while the rear is raised, so W cannot add speed. */
        testNotes.stoppie = stoppiePitch.toFixed(2);
        testNotes.stoppieDrive = stoppieDrive.toFixed(3);

        /* Cornering slide: stepRide already moved the rear out by next.slideRad when the
           tyres were loaded past their grip. It is recoverable by design: no crash, no
           reset, no crash sound. The slide shows on the bike and scrubs a little speed. */
        nextSlide = next.slideRad;
        const slideAbs = Math.abs(nextSlide);
        testNotes.slide = nextSlide.toFixed(3);

        const wheelieAngle = wheeliePitch;
        if (wheelieRef.current) {
          const wEl = wheelieRef.current;
          const wOn = wheeliePitch > 0.05 || wheelieRate > 0.05;
          const sOn = !wOn && stoppiePitch > 0.04;
          const oOn = !wOn && !sOn && laid.k > 0.04;
          const pOn = !wOn && !sOn && !oOn && peg.dig > 0.14;
          showIf(wEl, wOn || sOn || pOn || oOn);
          if (wOn || sOn || pOn || oOn) {
            if (oOn) {
              const zone = laid.k > TIP_RISK ? "high" : "rising";
              flag(wEl, "zone", zone);
              if (wheelieFillRef.current) wheelieFillRef.current.style.transform = `scaleX(${laid.k.toFixed(3)})`;
              if (wheelieLabelRef.current) say(wheelieLabelRef.current, zone === "high" ? words.tipping.risk : words.tipping.going);
            } else if (pOn) {
              const zone = peg.dig > PEG_RISK ? "high" : peg.dig >= PEG_DOWN ? "balanced" : "rising";
              flag(wEl, "zone", zone);
              if (wheelieFillRef.current) wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, peg.dig).toFixed(3)})`;
              if (wheelieLabelRef.current) say(wheelieLabelRef.current, zone === "high" ? words.peg.risk : zone === "balanced" ? words.peg.down : words.peg.going);
            } else if (sOn) {
              flag(wEl, "zone", "stoppie");
              if (wheelieFillRef.current) {
                wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, stoppiePitch / 0.9)).toFixed(3)})`;
              }
              if (wheelieLabelRef.current) say(wheelieLabelRef.current, "Stoppie - ease the brake to set it down");
            } else {
              const zone =
                wheeliePitch > WHEELIE_SCRAPE
                  ? "high"
                  : wheeliePitch >= 0.72
                    ? "balanced"
                    : wheelieRate > 0.05
                      ? "rising"
                      : "falling";
              flag(wEl, "zone", zone);
              if (wheelieFillRef.current) {
                wheelieFillRef.current.style.transform = `scaleX(${Math.max(0.02, Math.min(1, wheeliePitch / WHEELIE_LOOP)).toFixed(3)})`;
              }
              if (wheelieLabelRef.current) {
                wheelieLabelRef.current.textContent =
                  zone === "high"
                    ? words.wheelieHigh
                    : zone === "balanced"
                      ? words.wheelieBalanced
                      : zone === "rising"
                        ? words.wheelieRising
                        : words.wheelieFalling;
              }
            }
          }
        }

        /* Collisions: city limit, canal, trees/posts, traffic and buildings. A glancing
           touch deflects and bleeds speed; a harder hit tips or tumbles the bike. */
        const probeX = next.x + fx * 0.55;
        const probeZ = next.z + fz * 0.55;
        const layerHint = vert.y + 0.6;
        const easy = god || s <= NO_CRASH;
        /* Off the road, a log or rock no taller than the seat rolls under the bike. Nothing crashes into it. */
        const rolls = (o: ReturnType<typeof world.obstaclesNear>[number]) =>
          o.kind === "prop" && o.h !== undefined && (isDrag ? o.what === "rock" || o.what === "log" : isClimb && !o.what) && o.h - world.heightAt(o.x, o.z, layerHint) <= SEAT;
        /* Low enough to ride over: the nose or tail of a low car, logs and small rocks. */
        if (!isCourse && !golden && (s > 0.6 || perch)) {
          const low: Perch[] = [];
          for (const v of world.trafficNear(next.x, next.z, 7)) if (Math.abs(v.y - vert.y) < 2.4 && lowCar(v.variant)) low.push(carPerch(`c${v.id}`, v.variant!, { x: v.x, y: v.y, z: v.z, ax: Math.cos(v.yaw), az: Math.sin(v.yaw), vx: v.vx, vz: v.vz }));
          if (isDrag || vert.y > -1.6) {
            for (const c of world.parkedNear?.(next.x, next.z) ?? []) if (Math.abs(c.y - vert.y) < 2.4 && lowCar(c.variant)) low.push(carPerch(c.key, c.variant, c));
            for (const o of world.obstaclesNear(next.x, next.z, isDrag ? 4 : 1.8)) {
              if (o.kind !== "prop" || o.h === undefined || (isDrag ? !rolls(o) : o.what)) continue;
              const floor = world.heightAt(o.x, o.z, layerHint);
              const rock = o.what === "log" ? logPerch(o.x, floor, o.z, o.ax ?? 1, o.az ?? 0, o.long ?? o.r, o.wide ?? o.r, o.h - floor) : rockPerch(o.x, floor, o.z, o.r, isClimb || isDrag ? o.h - floor : o.h, isClimb || isDrag);
              if (rock) low.push(rock);
            }
          }
          const was = perch?.key;
          perch = low.find((q) => q.key === was && onPerch(q, state.x, state.z, 1.4)) ?? low.find((q) => climbs(q, { x: next.x, y: vert.y, z: next.z, fx, fz, speed: s, lifted: wheeliePitch > 0.15 })) ?? null;
          if (perch && perch.key !== was && !perch.low && perch.ax + perch.az !== 0) audio.crash(0.25, "metal");
        } else perch = null;
        /** Is this part of what the bike is riding over? */
        const rideOver = (x: number, z: number, pad = 0.9) => perch !== null && onPerch(perch, x, z, pad);
        const collideAt = (nx: number, nz: number, closing: number, kind: CrashKind, label: string) => {
          if (closing < 1.1) return false;
          /* A tough frame bounces off what would drop a light one. */
          const tough = specNow.frame?.tough ?? 1;
          const glancing = closing < 3.4 * tough || closing < s * Math.min(0.75, 0.55 * tough);
          if (glancing && s > 3.5) {
            next.x += nx * 0.24;
            next.z += nz * 0.24;
            next.speedMps = Math.max(0, s * Math.max(0.4, 1 - 0.28 - closing * 0.05));
            invuln = 0.35;
            testNotes.impact = "glancing";
            showToast(`Glancing blow off the ${label}`);
            return false;
          }
          testNotes.impact = "hard";
          startCrash(Math.max(2.6, closing), input.steer, kind);
          return true;
        };
        if (isDrag) {
          /* Off the pavement is sand, then the cliff, the beach and the sea. The hillside on the left
             can be climbed: a steep one scrubs speed, but it never throws the bike. Only a face too
             steep to ride (caught by wallAhead below) stops it. */
          const off = Drag.HALF_WIDTH + Drag.SAND + SHELF * shelfAt(next.z);
          const side = next.x - Drag.bend(next.z);
          if (vert.grounded && s > 2) {
            const climb = (world.heightAt(next.x + fx * 0.5, next.z + fz * 0.5) - world.heightAt(next.x, next.z)) * 2;
            if (climb > 0.25) next.speedMps *= Math.max(0.25, 1 - dt * (climb - 0.25) * 1.15);
          }
          /* Bushes slow the bike the longer it is in them: a little at the edge, more in the middle. */
          const brush = world.brushAt?.(next.x, next.z) ?? 0;
          if (brush > 0 && vert.grounded && s > 0.6) {
            next.speedMps *= Math.exp(-dt * (1.35 + 0.55 * brush));
            if (next.speedMps > 10) next.speedMps -= next.speedMps * 0.4 * dt;
            jolt = Math.max(jolt, 0.03 * brush);
            splashClock -= dt;
            if (splashClock <= 0) {
              splashClock = 0.06;
              spawnPuff(next.x, vert.y + 0.1, next.z, fx, fz, "grass");
            }
          }
          /* The sea: wade through the shallows with spray and drag while the water is below the seat.
             A fast bike skips off the surface like a stone and loses speed each time; once it is slow,
             or plunges in steeply, or the water comes over the seat, it goes under. */
          if (side > off && world.inWater(probeX, probeZ)) {
            const seaTop = world.waterTop ?? world.heightAt(probeX, probeZ) + 0.15;
            const depth = seaTop - world.heightAt(probeX, probeZ);
            if (!wading) {
              wading = true;
              world.splash?.(probeX, probeZ, 0.4);
              audio.splash(0.3);
              addSplat("water", 18);
            }
            const atSurface = vert.y <= seaTop + 0.35;
            if (!easy && invuln <= 0 && atSurface && depth > 1.45) {
              const speed = Math.max(s, next.speedMps);
              /* Planing: at 150 mph (67 m/s) or more, with the bike flat, it rides on top of the water like a
                 stone skipping. It keeps going while it stays that fast; slow down or dig the nose in and it goes under. */
              const skip = speed >= 67 && tip.angle > -0.6 && vert.vy > -(9 + speed * 0.6);
              if (skip) {
                if (!planing) {
                  const hit = Math.min(1, Math.max(0.25, Math.abs(vert.vy) / 18 + speed / 90));
                  world.splash?.(probeX, probeZ, 0.5 + 0.4 * hit);
                  audio.splash(0.45);
                  damage.burst(chest.set(probeX, seaTop + 0.2, probeZ), heading.set(fx * 0.6, 0.7, fz * 0.6), seaTop - 0.5, [0xf2fbff, 0xbfe6ff, 0x9fd0de], 20, 2.4 + Math.min(2.5, speed * 0.06));
                  addSplat("water", 26);
                }
                planing = true;
                /* Held on the surface, nose a little up, skimming with a rooster tail of spray. */
                vert = { y: seaTop + 0.12, vy: 1.2, grounded: false };
                tip = { angle: Math.max(-0.14, Math.min(tip.angle, 0.16)), rate: 0.6 };
                next.speedMps = Math.max(0, next.speedMps - (1.4 + speed * 0.02) * dt);
                splashClock -= dt;
                if (splashClock <= 0) {
                  splashClock = 0.045;
                  spawnPuff(probeX, seaTop + 0.12, probeZ, fx, fz, "water");
                  if (speed > 20) world.splash?.(probeX, probeZ, 0.24);
                }
                testNotes.impact = "skip";
              } else {
                planing = false;
                const power = 0.55 + Math.min(0.55, s * 0.022);
                world.splash?.(probeX, probeZ, power);
                damage.burst(chest.set(probeX, seaTop + 0.35, probeZ), heading.set(0, 1, 0), seaTop - 1, [0xf2fbff, 0xbfe6ff, 0x9fd0de, 0x6fb0c4], 34, 3.4 + Math.min(4, s * 0.22));
                addSplat("water", 42);
                testNotes.impact = "water";
                startCrash(Math.max(2.6, Math.min(s, 30)), input.steer, "water");
                draw();
                return;
              }
            } else if (depth <= 1.45) planing = false;
            /* The water drags at the wheels and throws spray while the bike pushes through it. */
            if (!planing && vert.grounded && s > 1.5) {
              next.speedMps = Math.max(0, next.speedMps - (2.2 + depth * 1.5) * dt);
              splashClock -= dt;
              if (splashClock <= 0) {
                splashClock = 0.05;
                spawnPuff(probeX, seaTop + 0.1, probeZ, fx, fz, "water");
              }
            }
          } else {
            wading = false;
            planing = false;
          }
          /* Over the seaward lip the bike leaves the ground and falls. Until then it rides the sand. */
          if (side > off + 1.2 && side < Drag.HALF_WIDTH + Drag.SAND + 42 && vert.grounded) vert = { ...vert, grounded: false, vy: Math.min(vert.vy, 0) };
          /* Far up the hillside, out of sight of the strip: turn the rider back. */
          if (side < -260) {
            next.x = state.x;
            next.z = state.z;
            next.speedMps *= Math.max(0, 1 - dt * 5);
          }
          /* A river closes off each end, from the hill to the sea. The current drags at the wheels, then holds the bike. */
          const deep = inRiver(next.z, side);
          if (deep > 0) {
            next.speedMps *= Math.exp(-dt * 2.2 * deep);
            splashClock -= dt;
            if (s > 1.5 && vert.grounded && splashClock <= 0) {
              splashClock = 0.05;
              spawnPuff(next.x, vert.y + 0.3, next.z, fx, fz, "water");
            }
          }
          next.z = holdAtRiver(next.z, side, state.z);
          /* The road is gone past the cones. The rider gets up back at the line. */
          if (-next.z > Drag.ROAD_END && -state.z < Drag.ROAD_END + 30 && Math.abs(side) < Drag.HALF_WIDTH + Drag.SAND) {
            next.z = -Drag.ROAD_END;
            state.z = next.z;
            startCrash(Math.min(s, 40), input.steer, "hard");
            if (crashing) {
              Object.assign(safe, Drag.START);
              strip = Drag.newDragRun(strip.meters);
              foe = null;
              setFoeTag(null);
              setDrag({ phase: "free", count: 0, result: null });
              draw();
              return;
            }
            next.speedMps = 0;
          }
        }
        if (climbWorld) {
          const { map } = climbWorld;
          const out = map.rimAt(next.x, next.z);
          /* The cliffs round the valley hold the bike back. It never crashes it. */
          if (out > 0.55 && out > map.rimAt(state.x, state.z)) {
            next.x = state.x;
            next.z = state.z;
            next.speedMps *= Math.max(0, 1 - dt * 2.5);
            if (elapsed > edgeTold) {
              edgeTold = elapsed + 4;
              showToast(words.mountain.turnBack);
            }
          }
          /* Through a creek: spray, and it drags. */
          if (vert.grounded && s > 1.5 && map.inCreek(next.x, next.z)) {
            next.speedMps *= Math.max(0, 1 - dt * 0.7);
            splashClock -= dt;
            if (splashClock <= 0) {
              splashClock = 0.05;
              spawnPuff(next.x, vert.y + 0.15, next.z, fx, fz, "water");
            }
          }
        }
        /* Gold rush: a car the bike touches bursts, whether it is driving, waiting at a light or parked. */
        if (golden && s > 0.6) {
          const burst = (x: number, y: number, z: number) => {
            cityFx?.smash(x, y, z, fx * s, fz * s, true);
            audio.fx.smash(true);
            jolt = 0.3;
            slow(0.09, 0.15);
            if (!modified) {
              earnCoins(goldPay(GOLD_COINS.car));
              daily?.note("gold");
            }
            smashed(goldPay(GOLD_COINS.car));
          };
          for (const v of world.trafficNear(probeX, probeZ, 6)) {
            if (v.kind !== "car" || Math.abs(v.y - vert.y) > 2.2) continue;
            const [cs, sn] = [Math.cos(v.yaw), Math.sin(v.yaw)];
            const rel = clampNum((probeX - v.x) * cs + (probeZ - v.z) * sn, -v.halfLen, v.halfLen);
            if (Math.hypot(probeX - v.x - cs * rel, probeZ - v.z - sn * rel) > 0.42 + v.radius) continue;
            burst(v.x, v.y, v.z);
            world.smash?.(v.id, next.x, next.z);
            tellDeed(DEEDS.smash, v.id, v.x, v.y, v.z, fx * s, fz * s);
          }
          const still = vert.y > -1.6 && vert.y < 2.5 ? world.smashParked?.(probeX, probeZ) : null;
          if (still) {
            burst(still.x, still.y, still.z);
            tellDeed(DEEDS.parked, probeX, probeZ, fx * s, fz * s);
          }
        }
        /* Nothing can crash the bike right now, so everything solid just holds it. */
        if (easy || invuln > 0) {
          /** Anything the bike can't go through, tested where its front wheel would be. */
          const solid = (x: number, z: number): boolean => {
            const [px, pz] = [x + fx * 0.55, z + fz * 0.55];
            if (world.outOfBounds(px, pz) || world.inWater(px, pz, layerHint) || (!rideOver(px, pz) && world.collides(px, pz, 0.42, layerHint))) return true;
            if ((isDrag || vert.y >= -1.6) && world.obstaclesNear(px, pz, 1.4).some((o) => !rideOver(o.x, o.z, 0) && !rolls(o) && !(o.h !== undefined && vert.y > o.h + 0.5) && Math.hypot(px - o.x, pz - o.z) < 0.45 + o.r)) return true;
            return world.trafficNear(px, pz, 6).some((v) => {
              if (perch?.key === `c${v.id}`) return false;
              if (Math.abs(v.y - vert.y) > 2.2) return false;
              const [cs, sn] = [Math.cos(v.yaw), Math.sin(v.yaw)];
              const rel = clampNum((px - v.x) * cs + (pz - v.z) * sn, -v.halfLen, v.halfLen);
              if (Math.hypot(px - v.x - cs * rel, pz - v.z - sn * rel) > 0.42 + v.radius) return false;
              if (s > 4 && elapsed - (dented.get(v.id) ?? -9) > 1.2) {
                dented.set(v.id, elapsed);
                if (v.kind === "car") {
                  world.ram?.(v.id, px, pz, fx, fz, s);
                  tellDeed(DEEDS.ram, v.id, px, pz, fx, fz, s, 0);
                }
                else world.knock?.(v.id);
                audio.crash(0.4, "metal");
              }
              return true;
            });
          };
          if (solid(next.x, next.z)) {
            if (!solid(next.x, state.z)) next.z = state.z;
            else if (!solid(state.x, next.z)) next.x = state.x;
            else {
              /* Turning on the spot can swing the front wheel into a wall: the bike is nudged back out, never let through. */
              const spot = solid(state.x, state.z) ? wayOut(solid, state.x, state.z) : state;
              next.x = (spot ?? state).x;
              next.z = (spot ?? state).z;
              next.speedMps *= Math.max(0, 1 - dt * 5);
            }
            next.speedMps *= Math.max(0, 1 - dt * 0.8);
          }
          const prop = s > 1.5 ? world.propAt?.(probeX, vert.y + 0.2, probeZ, 0.3) : null;
          if (prop && world.breakProp) {
            const { geo, mat } = world.breakProp(prop);
            tellDeed(DEEDS.prop, prop.x, prop.y, prop.z, fx, fz, s);
            damage.fling(geo, mat, prop, heading.set(fx, 0, fz), s, PROP_SPECS[prop.kind].drag);
            audio.crash(0.4, PROP_SPECS[prop.kind].what);
          }
        } else {
          if (s > 1.2 && world.outOfBounds(probeX, probeZ)) {
            startCrash(s, input.steer, "boundary");
            draw();
            return;
          }
          if (!isDrag && s > 1.2 && world.inWater(probeX, probeZ, layerHint) && vert.y <= world.heightAt(probeX, probeZ, layerHint) + 1.5) {
            const power = 0.55 + Math.min(0.55, s * 0.022);
            world.splash?.(probeX, probeZ, power);
            damage.burst(chest.set(probeX, vert.y + 0.4, probeZ), heading.set(0, 1, 0), vert.y - 1, [0xf2fbff, 0xbfe6ff, 0x9fd0de, 0x6fb0c4], 34, 3.4 + Math.min(4, s * 0.22));
            startCrash(s, input.steer, "water");
            draw();
            return;
          }
          if (s > 0.6) {
            /* Bins, benches, meters, fences and lamps break. Most only cost speed; the solid ones
               bring a fast bike down with them. */
            const prop = s > 1.5 ? world.propAt?.(probeX, vert.y + 0.2, probeZ, 0.3) : null;
            if (prop && world.breakProp) {
              const spec = PROP_SPECS[prop.kind];
              const { geo, mat } = world.breakProp(prop);
              tellDeed(DEEDS.prop, prop.x, prop.y, prop.z, fx, fz, s);
              heading.set(fx, 0, fz);
              damage.fling(geo, mat, prop, heading, s, spec.drag);
              damage.burst(chest.set(prop.x, prop.y + Math.min(0.9, spec.h * 0.6), prop.z), heading, prop.y, spec.bits, 10 + Math.round(Math.min(16, s)), 1.8 + Math.min(4, s * 0.2));
              if (prop.kind === "hydrant") damage.spout(prop.x, prop.y, prop.z);
              hitWhat = spec.what;
              if (spec.stops && s > spec.stops) {
                startCrash(s, input.steer, "tree");
                draw();
                return;
              }
              audio.crash(0.25 + Math.min(0.7, s / 26), spec.what);
              next.speedMps *= 1 - spec.drag;
              jolt = Math.max(jolt, 0.12 + spec.drag * 0.5);
            }
            /* Static obstacles: trees, rocks and lamp posts, none of them down in a tunnel. */
            for (const o of !isDrag && vert.y < -1.6 ? [] : world.obstaclesNear(probeX, probeZ, 1.4)) {
              if ((o.h !== undefined && vert.y > o.h + 0.5) || rideOver(o.x, o.z, 0) || rolls(o)) continue;
              const ox = probeX - o.x;
              const oz = probeZ - o.z;
              const od = Math.hypot(ox, oz) || 1;
              if (od > 0.45 + o.r) continue;
              const nx = ox / od;
              const nz = oz / od;
              const closing = -(fx * nx + fz * nz) * s;
              /* Tires give: a slow bike is caught and handed back, a fast one goes in among them. */
              if (o.what === "tires") {
                world.hitTires?.(probeX, probeZ, fx, fz, Math.max(1, closing));
                damage.burst(chest.set(o.x, vert.y + 0.5, o.z), heading.set(nx, 0.4, nz), vert.y, [0x24272c, 0x3a3e45, 0xb9a27a], 8, 1.6);
                if (closing < TIRES_CATCH * (specNow.frame?.tough ?? 1)) {
                  audio.crash(0.2 + closing / 40, "rubber");
                  jolt = Math.max(jolt, 0.08 + closing * 0.02);
                  next.x = state.x + nx * 0.25;
                  next.z = state.z + nz * 0.25;
                  next.speedMps = s * Math.max(0.12, 1 - closing / Math.max(s, 1));
                  invuln = 0.3;
                  break;
                }
                hitWhat = "rubber";
                startCrash(closing * 0.7, input.steer, "tree");
                draw();
                return;
              }
              const what = o.what;
              hitWhat = what === "car" || what === "boat" || what === "ship" ? "metal" : what === "log" ? "wood" : what === "rock" || what === "island" ? "stone" : o.kind === "tree" ? "wood" : isCircuit && o.r > 0.4 ? "wood" : isCircuit ? "metal" : isCourse ? "wood" : isClimb ? "stone" : "metal";
              /* A tree, post, rock or boat stops the bike head-on; a shallow clip only deflects it. */
              if (collideAt(nx, nz, closing, what === "car" ? "car" : "tree", what === "boat" ? "boat" : what === "ship" ? "ship" : what === "island" ? "island" : what === "rock" ? "rock" : what === "log" ? "log" : o.kind === "tree" ? "tree" : isCourse ? "barrier" : what === "car" ? "parked car" : isClimb ? "rock" : "post")) {
                const felled = o.kind === "tree" && closing > 5 ? world.fellTree?.(o) : null;
                heading.set(fx, 0, fz);
                if (felled) {
                  damage.fell(felled, heading, closing);
                  tellDeed(DEEDS.tree, o.x, vert.y, o.z, fx, fz, closing);
                }
                else damage.burst(chest.set(o.x - fx * o.r, vert.y + 0.7, o.z - fz * o.r), heading.negate(), world.heightAt(o.x, o.z, vert.y + 0.6), [0xffc36b, 0x8a9098, 0x5d636b], 12, 2.5);
                draw();
                return;
              }
              break;
            }
            /* Moving traffic: cars and other bikes, a capsule along their heading. */
            {
              for (const v of world.trafficNear(probeX, probeZ, 6)) {
                if (Math.abs(v.y - vert.y) > 2.2 || perch?.key === `c${v.id}`) continue;
                const cs = Math.cos(v.yaw);
                const sn = Math.sin(v.yaw);
                const rel = Math.max(-v.halfLen, Math.min(v.halfLen, (probeX - v.x) * cs + (probeZ - v.z) * sn));
                const qx = v.x + cs * rel;
                const qz = v.z + sn * rel;
                const ox = probeX - qx;
                const oz = probeZ - qz;
                const od = Math.hypot(ox, oz) || 1;
                if (od > 0.42 + v.radius) continue;
                const nx = ox / od;
                const nz = oz / od;
                const closing = -((fx * s - v.vx) * nx + (fz * s - v.vz) * nz);
                if (golden) {
                  world.knock?.(v.id);
                  continue;
                }
                if (closing > 3) {
                  if (v.kind === "car") {
                    const hit = world.ram?.(v.id, probeX, probeZ, fx, fz, closing);
                    tellDeed(DEEDS.ram, v.id, probeX, probeZ, fx, fz, closing, 0);
                    dented.set(v.id, elapsed);
                    if (hit) damage.burst(chest.set(probeX, v.y + 0.8, probeZ), heading.set(nx, 0.2, nz), v.y, [0xcfe6f2, 0x20252b, 0xe03a2e, 0xc9ced4], 20, 2 + Math.min(4, closing * 0.2));
                  } else world.knock?.(v.id);
                }
                const down = collideAt(nx, nz, closing, "car", v.kind === "car" ? "car" : "bike");
                if (down) {
                  draw();
                  return;
                }
                break;
              }
            }
          }
          if (s > 1.2 && !rideOver(probeX, probeZ) && world.collides(probeX, probeZ, 0.42, layerHint)) {
            crackAhead(next.x, next.z, fx, fz, s);
            startCrash(s, input.steer, "impact");
            draw();
            return;
          }
        }

        const from = { x: state.x, z: state.z };
        /* Faces too steep to climb: ramp backs and sides, tunnel walls. Hit one square and the bike crashes; brush it and the bike slides along. */
        const heightHere = (x: number, z: number) => Math.max(world.heightAt(x, z, vert.y + 0.6), (perch && perchAt(perch, x, z)) ?? -1e3);
        const wall = s > 0.4 ? (isDrag ? wallAhead(from, fx, fz, s * dt + 0.45, vert.y, heightHere, 0.5, 0.85) : wallAhead(from, fx, fz, s * dt + 0.45, vert.y, heightHere)) : null;
        if (wall) {
          const closing = -(fx * wall.nx + fz * wall.nz) * s;
          if (!easy && invuln <= 0 && closing > 3.4 * (specNow.frame?.tough ?? 1) && closing > s * Math.min(0.7, 0.5 * (specNow.frame?.tough ?? 1))) {
            testNotes.impact = "hard";
            crackAhead(from.x, from.z, fx, fz, closing);
            startCrash(closing, input.steer, "wall");
            draw();
            return;
          }
          const along = -fx * wall.nz + fz * wall.nx;
          const slide = along * s * dt;
          next.x = from.x - wall.nz * slide + wall.nx * 0.02;
          next.z = from.z + wall.nx * slide + wall.nz * 0.02;
          if (heightHere(next.x, next.z) - vert.y > 0.5) {
            next.x = from.x;
            next.z = from.z;
          }
          next.speedMps = Math.min(s, Math.abs(along) * s * (1 - 1.2 * dt));
        }
        Object.assign(state, next);
        if (isCourse) runCourse(dt);
        if (isDrag) runDrag(dt);
        if (isClimb) runClimb(dt);
        runStreet(dt);
        stepFriends(dt);
        playOthers(dt);
        drawCorner();
        traveled += s * dt;
        safeClock += dt;
        const nextSurface = world.surfaceAt(next.x, next.z, layerHint);
        if (safeClock > 0.6 && s > 0.5 && nextSurface === "road" && (isClimb || isDrag || vert.y < 3.4)) {
          safeClock = 0;
          safe = isDrag ? { x: Drag.bend(next.z) + clampNum(next.x - Drag.bend(next.z), -6, 6), z: next.z, yaw: Drag.heading(next.z) } : { x: next.x, z: next.z, yaw: next.yaw };
          safeHintY = vert.y + 0.6;
        }

        /* Terrain: follow sidewalks, dirt mounds and ramp faces; launch from the real
           slope at the lip, then land. */
        const wasUp = !vert.grounded;
        /* Mud drags at the wheels until the bike is crawling. */
        if (inMud && vert.grounded && state.speedMps > 7) state.speedMps -= 2.5 * dt;
        const vr = isCourse ? driveCourse(from, state, vert, dt, track) : rideGround(from, state, vert, heightHere, dt, next.speedMps, isClimb ? HUG : nextSurface === "road" && (isDrag || vert.y > 0.6) ? deckHug(s) : 0);
        vert = perch && !vr.state.grounded && vr.state.vy > HOP ? { ...vr.state, vy: HOP } : vr.state;
        const groundY = heightHere(next.x, next.z);
        const slope = groundPitch(next.x, next.z, fx, fz, heightHere);
        if (vert.grounded) {
          if (wasUp && vr.landing > 0) {
            const how = judgeLanding(tip.angle, slope, vr.landing, specNow.suspension?.landing);
            if (how !== "ok" && easy) tip = { angle: slope, rate: 0 };
            else if (how !== "ok" && invuln <= 0) {
              startCrash(s, input.steer, how === "nosedive" ? "nosedive" : how === "hard" ? "hard" : "flipped");
              draw();
              return;
            }
          }
          if (vr.landing > 0) state.speedMps = Math.max(0, state.speedMps - landingScrub(vr.landing, specNow.suspension));
          const angle = tip.angle + (slope - tip.angle) * Math.min(1, dt * 16);
          tip = { angle, rate: clampNum((angle - tip.angle) / Math.max(dt, 1e-3), -1.6, 1.6) };
        } else {
          /* A wheelie carried off a lip becomes part of the tumble in the air. */
          if (wheeliePitch > 0) {
            tip = { angle: tip.angle + wheeliePitch, rate: tip.rate + wheelieRate };
            wheeliePitch = 0;
            wheelieRate = 0;
          }
          tip = stepTip(tip, input.throttle, input.brake, vert.vy, s, dt);
        }
        testNotes.tip = tip.angle.toFixed(2);
        if (vr.landing > 0) audio.landing(vr.landing);
        if (vr.landing > 4) jolt = Math.max(jolt, Math.min(0.3, vr.landing * 0.022));
        if (wasUp && vert.grounded) {
          if (airTime > 0.7) {
            if (!modified) flow?.hit("landing");
            slow(0.06, 0.2);
          }
          airTime = 0;
        } else if (!vert.grounded) airTime += dt;
        const surface = world.surfaceAt(next.x, next.z, layerHint);
        /* Anywhere off the road, the back wheel throws dirt, sand or mud up onto the first-person view. */
        if (cameraRef.current === "first" && vert.grounded && s > 2 && (surface === "dirt" || surface === "grass")) {
          mudClock -= dt;
          if (mudClock <= 0) {
            mudClock = 0.05 + Math.random() * 0.07;
            addSplat(surface, s > 12 && Math.random() < 0.45 ? 2 : 1);
          }
        } else mudClock = Math.min(mudClock, 0.04);

        /* Burnout: brake held with the throttle open at a standstill. The bike stays put,
           the rear tyre spins up, smoke puffs rise and a dark rubber patch grows under it.
           Releasing either control ends it. */
        burnoutNow =
          !crashing &&
          vert.grounded &&
          wheeliePitch < 0.05 &&
          stoppiePitch < 0.05 &&
          (burning || (input.throttle > 0.7 && input.brake > 0.7)) &&
          s < 2.5;
        testNotes.burnout = burnoutNow ? "1" : "0";

        /* One skid event drives BOTH the rubber trail and the quiet screech, so they
           always agree: a hard brake lock at speed on pavement, a burnout patch, or the
           recoverable cornering slide as the rear tyre scrubs sideways. */
        const skidding =
          !crashing &&
          !burnoutNow &&
          input.brake > 0.6 &&
          input.throttle < 0.5 &&
          s > 2.5 &&
          vert.grounded &&
          wheeliePitch < 0.05 &&
          stoppiePitch < 0.05;
        const slideSkid = !crashing && !burnoutNow && vert.grounded && slideAbs > 0.04 && s > 4 ? Math.min(0.6, slideAbs * 1.6) : 0;
        const skidTrail = skidding || burnoutNow || slideSkid > 0;
        const skidStrength = burnoutNow ? 0.8 : skidding ? Math.min(1, 0.45 + s / 22) : slideSkid;
        /* Rubber screeches on pavement; on sand and grass it only hisses. */
        const lock = skidding && !slideSkid ? clampNum((next.brakeBuild - 0.3) / 0.4, 0, 1) : 1;
        audio.setSkid(skidTrail ? skidStrength * lock : 0, burnoutNow ? 14 : s, surface === "dirt" || surface === "grass");
        testNotes.skid = skidTrail ? "1" : "0";
        testNotes.skidAudioStarts = String(audio.skidStarts);
        testNotes.skids = String(skids.count);
        if (burnoutNow) {
          puffClock -= dt;
          if (puffClock <= 0) {
            puffClock = 0.045;
            spawnPuff(next.x - fx * 0.46, groundY, next.z - fz * 0.46, fx, fz, surface);
          }
          const jitter = 0.012;
          rearWheel.rotation.z = wheelSpin + Math.sin(elapsed * 90) * jitter;
        }
        stepPuffs(dt);
        damage.step(dt);
        chargeFx.step(dt);

        /* Bike transform. A stoppie pivots about the front contact patch: the pitch
           rotates about the rear axle pivot, so lift and shift the root to keep the
           front wheel planted on the road. */
        const feel = specNow.suspension;
        /* What each wheel is standing on. The whole way since the last picture is looked at, so a fast bike still finds the bumps. */
        const offRoad = surface !== "road" && surface !== "walk";
        const moved = Math.hypot(next.x - lastX, next.z - lastZ);
        const contact = vert.grounded && !(perch && perchAt(perch, next.x, next.z)) ? Math.min(1, s / (offRoad ? 5 : 7)) : 0;
        const wheelOn = (ahead: number) => {
          let most = 0;
          for (let k = 0; k < 4; k++) {
            const back = ahead - Math.min(moved, 8) * (k / 4);
            const y = roughAt(next.x + fx * back, next.z + fz * back, offRoad, !!roadMarks);
            if (Math.abs(y) > Math.abs(most)) most = y;
          }
          return most * contact;
        };
        const bumpF = wheeliePitch < 0.04 ? wheelOn(WHEELBASE - REAR_ABS) : 0;
        const bumpR = stoppiePitch < 0.04 ? wheelOn(-REAR_ABS) : 0;
        [lastX, lastZ] = [next.x, next.z];
        testNotes.bump = `${bumpF.toFixed(3)},${bumpR.toFixed(3)}`;
        let sinkF = 0;
        let sinkR = 0;
        if (feel && dt > 0) {
          /* Braking dives the fork, drive squats the shock, and every bump or landing hits both. */
          pull += (clampNum((s - lastSpeed) / dt / 10, -1.2, 1.2) - pull) * Math.min(1, dt * 10);
          const hit = vert.grounded ? clampNum((vert.vy - lastVy) * 0.9 + vr.landing * 1.5, -4, 16) : 0;
          /* The front slapping down after a wheelie, or the rear after a stoppie, squeezes its end. */
          noseHigh = Math.max(noseHigh, wheelieAngle);
          const noseHit = wheeliePitch < 0.04 && noseHigh > 0.08 && vert.grounded ? 3 + noseHigh * 13 : 0;
          if (noseHit) {
            audio.landing(Math.min(1, noseHigh * 1.3));
            noseHigh = 0;
          }
          const onF = vert.grounded && wheeliePitch < 0.04 && stoppiePitch < 1;
          const onR = vert.grounded && stoppiePitch < 0.04;
          fork = stepShock(fork, onF ? 0.26 + bumpF * 4.2 + Math.max(0, -pull) * 0.95 - Math.max(0, pull) * 0.3 + stoppieAngle * 0.4 : 0, onF ? hit + noseHit : 0, feel, dt);
          shock = stepShock(shock, onR ? 0.26 + bumpR * 4.2 + Math.max(0, pull) * 0.9 - Math.max(0, -pull) * 0.24 + wheelieAngle * 0.6 : 0, onR ? hit : 0, feel, dt);
          if (built.setSuspension(fork.x * feel.front, shock.x * feel.rear)) {
            sinkF = fork.x * feel.front * 0.905;
            sinkR = shock.x * feel.rear;
          }
          testNotes.shock = `${fork.x.toFixed(2)},${shock.x.toFixed(2)}`;
        }
        lastSpeed = s;
        lastVy = vert.vy;
        const stLift = WHEELBASE * Math.sin(stoppieAngle);
        const stBack = WHEELBASE * (1 - Math.cos(stoppieAngle));
        bikeRoot.position.set(
          next.x - fx * (REAR_ABS + stBack),
          vert.y + 0.02 + stLift - sinkR + bumpR * 0.7,
          next.z - fz * (REAR_ABS + stBack),
        );
        bikeRoot.rotation.set(0, -next.yaw, 0);
        pitchNode.rotation.x =
          wheelieLook(wheelieAngle) - stoppieAngle + tip.angle + Math.atan2(sinkR - sinkF + (bumpF - bumpR) * 0.7, WHEELBASE);
        const inside = -laid.dir || peg.dir || -Math.sign(next.leanRad) || 1;
        crankTurn += ((inside < 0 && (peg.dig > 0.14 || Math.abs(next.leanRad) > 0.45) ? 1 : 0) - crankTurn) * Math.min(1, dt * 9);
        built.setPeg(crankTurn);
        /* The bike model arrives after the first frames, so keep looking until it is there. */
        const spot = (pegSpots[inside < 0 ? "ub_peg_left" : "ub_peg_right"] ??= bikeRoot.getObjectByName(inside < 0 ? "ub_peg_left" : "ub_peg_right"));
        let lean = laid.dir ? overleanAngle(laid) : next.leanRad;
        tilt.position.y = -WHEEL_R + TIRE_LIFT * (1 - Math.cos(lean));
        if (spot && (peg.dir || Math.abs(lean) > 0.6)) {
          tilt.updateWorldMatrix(true, true);
          tilt.worldToLocal(spot.getWorldPosition(pegAt));
          const [out, up] = [Math.abs(pegAt.x), pegAt.y - sinkR + 0.02];
          const touch = pegAngle(out, up);
          if (!laid.dir) lean = drawnLean(lean, peg, touch);
          /* Past the touch the bike rides up on its peg instead of sinking into the road. */
          tilt.position.y = -WHEEL_R + TIRE_LIFT * (1 - Math.cos(lean)) + Math.max(0, -pegGap(Math.abs(lean), out, up));
        }
        /* Loose ground rocks the bike from side to side too. */
        const sideways = offRoad && !still ? roughAt(next.x * 0.8 + 40, next.z * 0.8, true, false) * contact * 0.55 : 0;
        /* It stays on its stand until somebody is sitting on it. */
        if (boarding <= SETTLE) {
          if (boarding > 0 && standing >= 1) audio.fx.foot.stand();
          stepStand(false, dt);
        }
        tilt.rotation.z = lean + sideways + standLean();
        tilt.rotation.y = -next.headingRad * 0.5 - nextSlide * 0.55;
        /* Red on the meter: the fender comes down and drags, and the road sets it alight. */
        const scraping = wheeliePitch > WHEELIE_SCRAPE && vert.grounded && !crashing;
        const reach = clampNum((wheeliePitch - WHEELIE_SCRAPE + 0.1) / 0.1, 0, 1);
        const bend = reach > 0 ? reach * tailBend(pitchNode.rotation.x, sinkR - 0.02, WHEEL_R, choices.chassisId) : 0;
        built.setTail(bend, reach);
        if (scraping) {
          state.speedMps = Math.max(0, state.speedMps - SCRAPE_DRAG * dt);
          bikeRoot.updateMatrixWorld(true);
          tail ??= bikeRoot.getObjectByName("ub_rear_fender") ?? null;
          if (tail) tail.localToWorld(tailAt.set(TAIL_TIP[0], TAIL_TIP[1], 0));
          jolt = Math.max(jolt, 0.09);
          scrapeClock -= dt;
          if (scrapeClock <= 0) {
            scrapeClock = 0.14 + Math.random() * 0.12;
            audio.fx.grind();
          }
        }
        const pegging = peg.dig >= PEG_DOWN && !!spot && !scraping && !crashing;
        if (pegging) {
          bikeRoot.updateMatrixWorld(true);
          spot.getWorldPosition(tailAt);
          state.speedMps = Math.max(0, state.speedMps - PEG_DRAG * dt);
          jolt = Math.max(jolt, 0.06);
          scrapeClock -= dt;
          if (scrapeClock <= 0) {
            scrapeClock = 0.14 + Math.random() * 0.12;
            audio.fx.grind();
          }
        }
        const fire = s <= 2 ? 0 : pegging ? clampNum(0.62 + (peg.dig - PEG_DOWN), 0, 1) : scraping && tail ? clampNum(0.62 + (wheeliePitch - WHEELIE_SCRAPE) * 4, 0, 1) : 0;
        const onLoose = surface === "dirt" || surface === "grass";
        audio.setGrate(fire, onLoose);
        /* One set of sparks: the player's own first, else the nearest rider with a peg down. */
        const rubbing = fire ? null : nearestPeg();
        if (rubbing) scrape.step(dt, rubbing[0], rubbing[1], rubbing[2], rubbing[3], Math.sin(rubbing[4]), -Math.cos(rubbing[4]), rubbing[5]);
        else scrape.step(dt, onLoose ? fire * 0.25 : fire, tailAt.x, vert.y, tailAt.z, fx, fz, s);
        if (fire) scratches.add(tailAt.x, tailAt.z, vert.y + 0.6, 0, fire, onLoose ? (surface as "dirt" | "grass") : pegging ? "peg" : "fender", false);
        else scratches.lift();
        testNotes.scratches = String(scratches.count);
        testNotes.peg = `${peg.dir},${peg.dig.toFixed(2)}`;
        testNotes.scrape = scraping ? "1" : "0";
        /* A locked wheel does not turn. */
        wheelSpin -= ((burnoutNow ? 36 : skidding ? 0 : s) * dt) / WHEEL_R;
        frontSpin -= (s * dt) / built.frontRadius;
        rearWheel.rotation.z = wheelSpin;
        frontWheel.rotation.z = frontSpin;
        /* In a slide the front wheel stays pointed where the bike is actually going. */
        /* Bars turn a lot at walking pace and only a few degrees at speed, where the lean does the work. */
        const barWant = clampNum(-steerNow * (0.05 + 0.4 / (1 + (s / 6) ** 2)) + nextSlide * 0.6, -0.6, 0.6);
        barAngle += (barWant - barAngle) * Math.min(1, dt * 8);
        built.setSteer(barAngle);
        /* Highlights: only numbers are noted here, so it stays cheap on any phone. */
        if (reel && recordingRef.current && invuln <= 0 && (isCourse ? run.phase === "run" : climb?.phase === "run")) {
          reel.step(dt, s * dt, { wheelie: wheeliePitch > 0.3, stoppie: stoppiePitch > 0.2, scrape: scraping, peg: pegging, jump: !vert.grounded && s > 4 }, () => {
            const { position: p, quaternion: q } = bikeRoot;
            const r = pitchNode.rotation.x;
            const travel = feel ? [fork.x * feel.front, shock.x * feel.rear] : [0, 0];
            return {
              pose: [p.x, p.y, p.z, q.x, q.y, q.z, q.w, r, tilt.rotation.z, tilt.rotation.y, tilt.position.y, wheelSpin, frontSpin, barAngle, ...travel, bend, reach, crankTurn, next.x, vert.y, next.z, next.yaw, s, input.throttle, input.brake, fire, tailAt.x, vert.y, tailAt.z, vert.grounded ? 0 : 1, surface === "road" ? 0 : 1, GROUNDS.indexOf(isClimb && climbWorld?.map.inCreek(next.x, next.z) ? "water" : surface), wheelieWasUp ? 0 : 1, (rainRef.current && !sheltered) || inMud ? 1 : 0, rainRef.current && !sheltered ? weather.puddle(next.x, next.z) : 0, nextSlide, burnoutNow || (skidTrail && surface !== "road" && s > 4) ? 1 : 0],
              field: rivals.flatMap(noteRival),
            };
          });
        }
        /* The mark goes down where the rear tyre really is, swung-out tail included. */
        /* No rubber goes down while metal is throwing sparks. */
        if (skidTrail && !fire) {
          bikeRoot.updateMatrixWorld(true);
          rearWheel.getWorldPosition(rearSpot);
          const shake = burnoutNow ? (Math.random() - 0.5) * 0.3 : 0;
          skids.add(rearSpot.x + shake, rearSpot.z + shake * 0.6, vert.y + 0.6, nextSlide, skidStrength, surface === "dirt" || surface === "grass" ? surface : "road", rainRef.current && !sheltered);
          testNotes.skids = String(skids.count);
          if (!burnoutNow && surface !== "road" && s > 4) {
            puffClock -= dt;
            if (puffClock <= 0) {
              puffClock = 0.05;
              spawnPuff(rearSpot.x, groundY, rearSpot.z, fx, fz, surface);
            }
          }
        } else skids.lift();

        /* Chunk streaming around the bike. */
        world.update(next.x, next.z, clock(), vert.y, camera.position);
        testNotes.chunks = String(world.activeChunks);
        testNotes.pos = `${Math.round(next.x)},${Math.round(next.z)}`;
        testNotes.yaw = next.yaw.toFixed(3);
        testNotes.speed = s.toFixed(2);
        testNotes.surface = surface;
        testNotes.air = vert.grounded ? "0" : "1";
        testNotes.traffic = `${world.trafficCounts.cyclists},${world.trafficCounts.cars}`;
        testNotes.wheelie = wheeliePitch.toFixed(2);
        testNotes.wheelieCap = capNow.toFixed(2);
        testNotes.speedOverride = sb.speedMph === null ? "saved" : String(sb.speedMph);
        testNotes.torqueOverride = String(sb.torqueScale);
        testNotes.time = sb.time;
        testNotes.density = String(sb.density);

        /* Sandbox: daylight looks, headlamp and traffic density. */
        const wet = stepSky(dt, next.x, vert.y, next.z);
        const day = sb.time !== "night";
        if (!prefersStill()) {
          const ground = isClimb && climbWorld?.map.inCreek(next.x, next.z) ? "water" : surface;
          const rain = wet && !sheltered;
          spray.step(dt, {
            x: next.x, y: groundY, z: next.z, fx, fz, speed: s, grounded: vert.grounded, front: !wheelieWasUp, ground, rain: rain || inMud,
            pool: rain ? weather.puddle(next.x, next.z) : 0, first: cameraRef.current === "first", throttle: input.throttle, slide: nextSlide, light: (sprayLight = day ? (wet ? 0.8 : 1) : inCity ? 0.55 : isClimb ? 0.26 : 0.75),
          });
        }
        rush.step(dt, prefersStill() || !effectsRef.current || sheltered ? 0 : clampNum((mphOf(s) - 38) / 70, 0, 1), s, next.x, vert.y, next.z, next.yaw);
        headLight.position.set(next.x + fx * 3.4, vert.y + 1.35, next.z + fz * 3.4);
        headLight.intensity = day || !beam.power ? 0 : 1.6;
        headBeam.position.set(next.x + fx * 0.9, vert.y + 1.25, next.z + fz * 0.9);
        headBeam.target.position.set(next.x + fx * 13, vert.y, next.z + fz * 13);
        headBeam.intensity = day ? 0 : 230 * beam.power;

        /* What is around the bike, ten times a second. */
        if (hearAround(dt, next.x, vert.y, next.z, fx, fz, s, surface, vert.grounded, next.leanRad)) {
          /* Too close for comfort: riding in front of a bumper, or down an oncoming lane. */
          if (!isCourse && s > 1.5 && elapsed > nextHonk)
            for (const v of world.trafficNear(next.x, next.z, 24)) {
              if (v.kind !== "car" || v.speed < 1 || Math.abs(v.y - vert.y) > 2 || elapsed < (honked.get(v.id) ?? 0)) continue;
              const [cx, cz] = [Math.cos(v.yaw), Math.sin(v.yaw)];
              const ahead = (next.x - v.x) * cx + (next.z - v.z) * cz - v.halfLen;
              const off = Math.abs((next.x - v.x) * -cz + (next.z - v.z) * cx);
              const meeting = fx * cx + fz * cz < -0.5;
              if (ahead < -v.halfLen * 2 || ahead > (meeting ? 20 : 6.5) || off > (ahead < 1 ? 2.1 : 1.45)) continue;
              honked.set(v.id, elapsed + 7);
              nextHonk = elapsed + 1.4;
              world.beam?.(v.id);
              const gap = Math.hypot(v.x - next.x, v.z - next.z) || 1;
              audio.honk(((v.x - next.x) * -fz + (v.z - next.z) * fx) / gap, gap, v.halfLen > 3);
              break;
            }
          /* Close behind something going the same way is out of the wind. */
          towWant = 0;
          if (s > 6)
            for (const v of isCourse ? (take ? [] : rivals).map((q) => { const at = rivalPose(q, track); return { ...at, yaw: Math.PI / 2 - at.yaw, halfLen: 0.8 }; }) : world.trafficNear(next.x, next.z, 16)) {
              const ahead = (v.x - next.x) * fx + (v.z - next.z) * fz - v.halfLen;
              const side = Math.abs((v.x - next.x) * -fz + (v.z - next.z) * fx);
              if (ahead < 0.8 || ahead > 13 || side > 1.2 || Math.abs(v.y - vert.y) > 1.5) continue;
              if (Math.cos(v.yaw) * fx + Math.sin(v.yaw) * fz < 0.85) continue;
              towWant = Math.max(towWant, 1 - (ahead - 0.8) / 14);
            }
          /* A close pass: nearly touching something that is going a different speed. */
          if (daily && s > 6)
            for (const v of world.trafficNear(next.x, next.z, 4)) {
              if (Math.abs(v.y - vert.y) > 2 || elapsed - (passed.get(v.id) ?? -9) < 6) continue;
              const [cx, cz] = [Math.cos(v.yaw), Math.sin(v.yaw)];
              const on = clampNum((next.x - v.x) * cx + (next.z - v.z) * cz, -v.halfLen, v.halfLen);
              const gap = Math.hypot(next.x - v.x - cx * on, next.z - v.z - cz * on) - v.radius - 0.42;
              if (gap > 1.3 || Math.hypot(fx * s - v.vx, fz * s - v.vz) < 6) continue;
              passed.set(v.id, elapsed);
              if (!modified) {
                daily.note("miss");
                flow?.hit("pass");
              }
              audio.fx.whip();
              if (gap < 0.5 && s > 11) slow(0.22, 0.35);
            }
        }

        /* Audio follows throttle, load, surface and air state. */
        audio.update({
          dt,
          speed: s,
          topSpeed: specNow.topSpeedMps,
          throttle: burning ? 1 : input.throttle,
          brake: input.brake,
          surface,
          wheelie: wheeliePitch > 0.12,
          airborne: !vert.grounded,
          paused: false,
          slip: burnoutNow ? 1 : 0,
          heat: Math.max(next.brakeHeat, next.rearHeat ?? 0),
        });

        /* Speed effects: streaks and a small dynamic FOV ease in with speed, and stop
           under reduced motion or when the rider turns effects off. */
        const mph = mphOf(s);
        const fxOn = effectsRef.current && !prefersStill();
        /* Wind streak level for the camera-view overlay: scales with speed, stays off
           under reduced motion or when effects are off, and leaves the view centre clear. */
        const windLevel = fxOn
          ? clampNum(Math.max(0, (mph - 12) / 14) * 0.35 + Math.max(0, (mph - 30) / 16) * 0.45 + Math.max(0, (mph - 55) / 45) * 0.3, 0, 1)
          : 0;
        setWind(windLevel);
        setBlur(s, next.yaw + (next.headingRad ?? 0), bikeRoot.position);
        /* The view widens from walking pace up and keeps opening to 300 mph. */
        const fast = clampNum((mph - 45) / 75, 0, 1);
        const fovBoost = fxOn ? 13 * clampNum((mph - 6) / 26, 0, 1) + 18 * clampNum((mph - 28) / 92, 0, 1) + 8 * clampNum((mph - 120) / 180, 0, 1) : 0;
        const rushNow = fxOn ? Math.round(fast * 20) / 20 : 0;
        if (rootEl && rushNow !== rushShown) {
          rushShown = rushNow;
          rootEl.style.setProperty("--rush", String(rushNow));
          rootEl.toggleAttribute("data-rush", rushNow > 0.1);
        }
        /* Flat out, the whole view trembles. */
        if (fxOn && vert.grounded) jolt = Math.max(jolt, fast * 0.035 + 0.04 * clampNum((mph - 120) / 180, 0, 1));
        const fovTarget = Math.min(104, (ownEyes() ? 70 : 62) + settingOf(mine, "view") + fovBoost * (ownEyes() ? 0.78 : 1));
        if (Math.abs(camera.fov - fovTarget) > 0.02) {
          camera.fov += (fovTarget - camera.fov) * Math.min(1, dt * 3.2);
          camera.updateProjectionMatrix();
        }
        testNotes.fov = camera.fov.toFixed(1);
        testNotes.streaks = windLevel > 0.03 ? "1" : "0";
        testNotes.fx = fxOn ? "on" : "off";

        /* The bumps reach the camera through a spring, so each one is a dip and a rebound. */
        const shaky = !still && effectsRef.current && !!settingOf(mine, "shake");
        const rise = clampNum(stepSway(heave, shaky ? (bumpF + bumpR) * 0.5 : 0, 4.2, real), -0.1, 0.1);
        const tipUp = clampNum(stepSway(nod, shaky ? (bumpF - bumpR) * 0.5 : 0, 4.8, real), -0.06, 0.06);
        const roll = clampNum(stepSway(rock, shaky ? sideways : 0, 3.6, real), -0.05, 0.05);
        testNotes.sway = `${rise.toFixed(3)},${tipUp.toFixed(3)},${roll.toFixed(3)}`;

        /* Camera: third person by default, optional first person (no rider avatar). */
        const speedFactor = Math.min(1, s / 10);
        const bob = still ? 0 : Math.sin(elapsed * 8.5) * 0.016 * speedFactor;
        if (ownEyes()) {
          /* The rider's head. It hangs off the bike, so the bars stay in view through every
             lean, wheelie and stoppie, and it moves with the trick: back over the seat as
             the front comes up, forward over the bars as the rear does. */
          const pitch = wheelieAngle - stoppieAngle + tip.angle;
          fpPitch += (pitch - fpPitch) * (still ? 1 : Math.min(1, dt * 9));
          const back = clampNum(fpPitch, 0, 1);
          const over = clampNum(-fpPitch, 0, 1);
          bikeRoot.updateMatrixWorld(true);
          fpBar.set(0, 1.167 + ((choices.tune?.barMm ?? 0) / 1000) * 1.1, -0.363);
          tilt.localToWorld(fpBar);
          camDesired.set(0, 1.585 - back * 0.1 + over * 0.12, (camera.aspect < 0.8 ? 0.52 : 0.36) + back * 0.3 - over * 0.24);
          tilt.localToWorld(camDesired);
          camDesired.y = Math.max(camDesired.y + bob, vert.y + 0.7);
          const fpSafe = pushOut(
            clampNum(camDesired.x, -bound, bound),
            clampNum(camDesired.z, -bound, bound),
            0.2,
          );
          camDesired.x = fpSafe.x;
          camDesired.z = fpSafe.z;
          /* Look a set angle above the bars, so they always sit low in the picture. */
          const reach = Math.max(0.12, (fpBar.x - camDesired.x) * fx + (fpBar.z - camDesired.z) * fz);
          const gaze = clampNum(Math.atan2(fpBar.y - camDesired.y, reach) + 0.42 - back * 0.3 + over * 0.12, -1.1, 0.75);
          camTarget.set(
            camDesired.x + fx * 10 * Math.cos(gaze),
            camDesired.y + 10 * Math.sin(gaze),
            camDesired.z + fz * 10 * Math.cos(gaze),
          );
          camera.position.copy(camDesired);
          testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          testNotes.camClip = "0";
          testNotes.gaze = gaze.toFixed(2);
          camera.up.set(0, 1, 0);
          camera.lookAt(camTarget);
          /* A glance with the mouse, which comes back to the road once the mouse is left alone. */
          gazing.idle += real;
          if (gazing.idle > 1.2) {
            gazing.yaw *= Math.exp(-real * 3);
            gazing.pitch *= Math.exp(-real * 3);
          }
          if (gazing.yaw) camera.rotateOnWorldAxis(camera.up, -gazing.yaw);
          if (gazing.pitch) camera.rotateX(gazing.pitch);
          if (!still) camera.rotateZ((laid.dir ? tilt.rotation.z : next.leanRad) * 0.4);
          /* First person: a gentle shake that grows with speed, 40% softer than the first pass.
             Knocks and landings add a little on top. */
          const speedShake = (clampNum(mph / 200, 0, 1) * 0.0134) * (vert.grounded ? 1 : 0.35);
          const kick = Math.min(0.028, jolt * 0.35 + speedShake) * 0.36;
          if (!still && effectsRef.current && settingOf(mine, "shake") && kick > 0.0004) {
            camera.position.x += Math.sin(elapsed * 67 + 0.7) * kick * 0.6;
            camera.position.y += Math.sin(elapsed * 83) * kick * 0.85;
            camera.position.z += Math.sin(elapsed * 59 + 2.1) * kick * 0.35;
            camera.rotateX(Math.sin(elapsed * 71 + 1.3) * kick * 0.6);
            camera.rotateY(Math.sin(elapsed * 89) * kick * 0.42);
            camera.rotateZ(Math.sin(elapsed * 63 + 0.4) * kick * 0.65);
          }
          camera.position.y += rise * 0.48;
          camera.rotateX(tipUp * 0.54);
          camera.rotateZ(roll * 0.42);
          jolt *= Math.exp(-real * 7);
          camInit = false;
        } else {
          /* Third person: wheel zoom and right-drag orbit around the bike. */
          camZoom += (camZoomTarget - camZoom) * Math.min(1, dt * 9);
          orbitYaw += (orbitYawTarget - orbitYaw) * Math.min(1, dt * 10);
          orbitPitch += (orbitPitchTarget - orbitPitch) * Math.min(1, dt * 10);
          const dist = 4.5 * camZoom * settingOf(mine, "distance");
          const ang = next.yaw + orbitYaw;
          const ox = Math.sin(ang);
          const oz = -Math.cos(ang);
          const horiz = dist * Math.cos(orbitPitch);
          const targetY = vert.y + 1.0 + wheelieAngle * 0.5;
          camDesired.set(next.x - ox * horiz, targetY + dist * Math.sin(orbitPitch), next.z - oz * horiz);
          /* Never dip below the ground or into the bike. */
          const floor = world.heightAt(camDesired.x, camDesired.z, vert.y + 0.8) + 0.45;
          if (camDesired.y < floor) camDesired.y = floor;
          /* Over the brow of a hill the ground in between must not hide the bike either. */
          if (isClimb)
            for (const k of [0.3, 0.55, 0.8]) {
              const brow = world.heightAt(next.x + (camDesired.x - next.x) * k, next.z + (camDesired.z - next.z) * k) + 0.35;
              const sight = vert.y + 0.5;
              camDesired.y = Math.max(camDesired.y, sight + (brow - sight) / k);
            }
          camTarget.set(next.x + fx * 1.4, targetY, next.z + fz * 1.4);
          if (!camInit) {
            camPos.copy(camDesired);
            camLook.copy(camTarget);
            camInit = true;
          } else {
            /* Past city speeds the camera is carried along, or it would be left behind. */
            const carry = clampNum((s - 14) / 30, 0, 0.94) * s * dt;
            camPos.x += fx * carry;
            camPos.z += fz * carry;
            camLook.x += fx * carry;
            camLook.z += fz * carry;
            camPos.lerp(camDesired, 1 - Math.exp(-dt * 11));
            camLook.lerp(camTarget, 1 - Math.exp(-dt * 13));
          }
          camera.position.copy(camPos);
          /* Keep the camera outside building walls: clip the view point toward the bike. */
          const wantX = clampNum(camPos.x, -bound, bound);
          const wantZ = clampNum(camPos.z, -bound, bound);
          const tClear = clearT(next.x, next.z, wantX, wantZ, 0.4);
          const camSafe = pushOut(next.x + (wantX - next.x) * tClear, next.z + (wantZ - next.z) * tClear, 0.4);
          camera.position.set(camSafe.x, camPos.y, camSafe.z);
          if (inCity) keepCameraInTunnel(next.x, next.z, vert.y, camera.position);
          testNotes.camPos = `${camera.position.x.toFixed(2)},${camera.position.y.toFixed(2)},${camera.position.z.toFixed(2)}`;
          testNotes.camClip = tClear < 0.999 ? "1" : "0";
          if (!still && effectsRef.current && settingOf(mine, "shake") && jolt > 0.004) {
            camera.position.y += Math.sin(elapsed * 47) * jolt * 0.35;
            camera.position.x += Math.sin(elapsed * 61 + 1) * jolt * 0.21;
          }
          jolt *= Math.exp(-real * 7);
          camera.up.set(0, 1, 0);
          camera.lookAt(camLook);
          if (!still) camera.rotateZ(-(laid.dir ? tilt.rotation.z : next.leanRad) * 0.08);
          camera.position.y += rise * 0.52;
          camera.rotateX(tipUp * 0.21);
          camera.rotateZ(roll * 0.25);
          testNotes.zoom = camZoom.toFixed(2);
          testNotes.orbit = orbitYaw.toFixed(2);
        }

        pointWay();
        if (speedRef.current) say(speedRef.current, String(Math.round(mphOf(s))));

        /* The trick in hand: how far, against the best so far, and what the next second pays. */
        const trick = tricks.state();
        const tEl = trickRef.current;
        if (tEl && (trick || trickOn)) {
          showIf(tEl, !!trick);
          if (trick) {
            flag(tEl, "record", trick.record ? "1" : "0");
            flag(tEl, "max", trick.mult === TRICK_MAX ? "1" : "0");
            const put = (t: string, v: string) => {
              const el = tEl.querySelector(`[data-t="${t}"]`);
              if (el) say(el, v);
            };
            put("name", words.flow.moves[trick.trick]);
            put("time", trickText(trick.trick, trick.got));
            put("best", trick.record ? words.trickRecord : `${words.mountain.bestMark}${trickText(trick.trick, trick.best)}`);
            put("mult", `${trick.mult}x`);
            put("earned", `+${boosted(trick.earned)}`);
          } else keepBests(tricks.best());
        }
        trickOn = trick !== null;
        /* 0-30 and 0-60, beside the trick card. Sandbox runs are timed but never kept as a best. */
        if (zeroRef.current) {
          const el = zeroRef.current;
          const mark = stepLaunch(zero, mph, crashing ? 0 : dt) as 0 | 30 | 60 | 100;
          if (mark) {
            const got = zero.times[mark];
            const record = !modified && (!launchBest[mark] || got < launchBest[mark]);
            if (record) keepLaunchBest(Object.assign(launchBest, { [mark]: got }));
            const row = el.querySelector<HTMLElement>(`[data-mark="${mark}"]`)!;
            flag(row, "record", record ? "1" : "0");
            say(row.querySelector("b")!, `${got.toFixed(2)}${words.zeroTo.unit}`);
            say(row.querySelector("small")!, record ? words.zeroTo.record : `${words.zeroTo.best} ${launchBest[mark] ? `${launchBest[mark].toFixed(2)}${words.zeroTo.unit}` : "-"}`);
            if (mark === 30) for (const m of [60, 100]) el.querySelector<HTMLElement>(`[data-mark="${m}"]`)!.hidden = true;
            row.hidden = false;
          }
          showIf(el, zero.show > 0 && settingOf(mine, "launch") !== 0 && el.dataset.shut !== "1");
          if (zero.show <= 0) flag(el, "shut", "0");
        }
        /* The rider's own bests. The strip and sandbox settings don't count. */
        if (!isDrag && !modified && invuln <= 0) {
          wheelieBest = wheeliePitch > 0.3 ? wheelieBest + s * dt * 3.28084 : 0;
          airNow = vert.grounded ? 0 : airNow + dt;
          bests.topMph = Math.max(bests.topMph, mph);
          bests.wheelieFt = Math.max(bests.wheelieFt, wheelieBest);
          bests.airS = Math.max(bests.airS, airNow);
        }
        if (!modified && !crashing) milesNew += (s * dt) / 1609.34;
        statClock += dt;
        if (statClock > 2) {
          statClock = 0;
          saveStats();
          const lv = progressNow().level;
          if (lv > levelSeen) {
            levelSeen = lv;
            audio.fx.power();
            showToast(`${copy.ranking.ride.levelUp}${lv}.`);
          }
        }

        /* Measured on every map. Sandbox speed or power still shows the count, but pays nothing. */
        if (invuln <= 0) {
          const due = tricks.step(dt, s * dt, { wheelie: wheeliePitch > 0.3, stoppie: stoppiePitch > 0.2, scrape: scraping, peg: pegging }, !modified);
          if (due) {
            audio.combo(due.combo / TRICK_MAX);
            if (due.coins) earnCoins(boosted(due.coins));
          }
        }
        if (flow && !modified && invuln <= 0) {
          const held: Move[] = [];
          if (s > 2) {
            /* Wheelies, stoppies and scrapes pay by the second instead: see tricks.ts. */
            if (Math.abs(next.slideRad) > 0.2 && vert.grounded && !peg.dir) held.push("slide");
            if (tow > 0.45) held.push("tow");
          }
          const paid = flow.step({ dt, speed: s, held });
          if (paid.ride) earnCoins(boosted(paid.ride));
          if (paid.bank) {
            earnCoins(boosted(paid.bank));
            audio.chime();
            showToast(`${words.flow.banked}${boosted(paid.bank)}${words.city.coinsTail}`);
          }
        }

        /* Objective checks. */
        if (missions) {
          const heard = {
            dt,
            x: next.x,
            y: vert.y,
            z: next.z,
            speed: s,
            wheelie: wheeliePitch > 0.3,
            stoppie: stoppiePitch > 0.12,
            slide: s > 3 && Math.abs(next.slideRad) > 0.12,
            air: !vert.grounded,
          };
          /* No parts or jobs in the middle of a race with friends: a spin would stop the bike. */
          if ((!modified || luckyRef.current) && !(sprint && friendlyRef.current === "room")) for (const e of missions.step(heard)) onMission(e);
          else if (modified) {
            const spot = missions.scrapTarget({ x: next.x, y: vert.y, z: next.z });
            const there = Math.hypot(spot.x - next.x, spot.z - next.z) < (spot.junkyard ? 7 : 3) || (missions.bag() > 0 && Math.hypot(JUNKYARD.drop.x - next.x, JUNKYARD.drop.z - next.z) < JUNKYARD.drop.r);
            if (there && !yardTold) showToast(words.city.scrapSandbox);
            yardTold = there;
          }
          pickups?.update(missions, next.x, next.z, elapsed);
          if (powers && daily && cityFx) {
            for (const k of powers.step({ dt, x: next.x, y: vert.y, z: next.z, speed: s })) {
              audio.fx.power();
              const p = powers.active(memberRef.current).find((a) => a.id === k);
              showToast(`${words.powers[k].got} ${k === "gold" ? "" : `${p?.times ?? 2}x`}`.trim());
            }
            if (powers.on("gold") !== golden) {
              golden = !golden;
              world.setGold?.(golden);
            }
            cityFx.update({ powers, daily, x: next.x, z: next.z, time: elapsed, dt });
            /* Sandbox speed and power don't count toward the dailies. */
            if (!modified) {
              for (const e of daily.step(heard)) {
                if (e.kind === "done") {
                  earnCoins(e.row.reward);
                  addStat("dailies");
                  audio.fx.reveal(2);
                  showToast(`${words.daily.done}${words.daily.kinds[e.row.kind].replace("{goal}", String(e.row.goal))}. +${e.row.reward}${words.city.coinsTail}`);
                } else {
                  earnCoins(e.reward);
                  audio.fx.reveal(4);
                  const week = streakPrints(e.streak);
                  showToast(`${words.daily.allDone}. +${e.reward}${words.city.coinsTail}${week ? `, +${week}${copy.labs.builder.toast}` : ""}`);
                }
                keep(DAILY_KEY, daily.save());
              }
            }
          }
          const part = missions.scrapTarget({ x: next.x, y: vert.y, z: next.z });
          if (bagArrowRef.current && bagWayRef.current) {
            bagArrowRef.current.style.transform = `rotate(${Math.atan2(part.x - next.x, next.z - part.z) - next.yaw}rad)`;
            say(bagWayRef.current, `${Math.round(Math.hypot(part.x - next.x, part.z - next.z))} m`);
          }
          const to = missions.target();
          if (to && arrowRef.current && wayRef.current) {
            const far = Math.hypot(to.x - next.x, to.z - next.z);
            arrowRef.current.style.transform = `rotate(${Math.atan2(to.x - next.x, next.z - to.z) - next.yaw}rad)`;
            say(wayRef.current, `${Math.round(far)} m`);
          }
        }

        /* HUD updates, throttled so the 3D loop never re-renders React every frame. */
        hudClock += dt;
        if (hudClock > 0.15) {
          hudClock = 0;
          if (missions) {
            const guide = (guideRef.current ??= createGuide());
            setGuide(unlessSame<GuideStep | null>(guide.step({ mph: state.speedMps * 2.23694, braking: input.brake > 0.1, wheelie: wheelieWasUp, peg: peg.dig >= PEG_DOWN, coins: walletRef.current, bag: missions.bag() })));
            const job = missions.job();
            hudNow.set(unlessSame<Hud>({
              flow: null,
              goals: missions.objectives(),
              bag: missions.bag(),
              atYard: missions.scrapTarget({ x: next.x, y: vert.y, z: next.z }).junkyard,
              powers: powers?.active(memberRef.current) ?? [],
              daily: daily?.rows() ?? [],
              streak: daily?.streak() ?? 0,
              job: job && { run: job.phase === "run", name: missions.target()?.name ?? "", pay: job.pay, left: Math.max(0, Math.ceil(job.left)) },
            }));
          }
          if (flow) {
            const run = flow.state();
            hudNow.set((h) => unlessSame({ ...h, flow: run.last ? run : null })(h));
          }
          trafficNow.set(unlessSame({ ...world.trafficCounts }));
          setCharge(Math.ceil(chargeRef.current * 100));
          chargeClock += 1;
          if (inCity && chargeClock % 14 === 0) saveCharge(chargeRef.current);
        }
        stepGlide(dt);
        stepBoard(dt);
        draw();
      };

      cleanup = () => {
        if (inCity) saveCharge(chargeRef.current);
        if (rideTestOn) delete (window as unknown as { __rideTest?: unknown }).__rideTest;
        cancelAnimationFrame(raf);
        window.removeEventListener("resize", onResize);
        fit.disconnect();
        host.removeEventListener("wheel", onWheel);
        host.removeEventListener("contextmenu", onContextMenu);
        document.removeEventListener("pointerlockchange", onHold);
        stand?.dispose();
        benchGlow.dispose();
        freeMouse();
        host.removeEventListener("pointerdown", onOrbitDown);
        host.removeEventListener("pointermove", onOrbitMove);
        host.removeEventListener("pointerup", onOrbitUp);
        host.removeEventListener("pointercancel", onOrbitUp);
        host.removeEventListener("pointerleave", onOrbitUp);
        dropClip();
        endTake();
        takeRef.current = null;
        audio.dispose();
        audioRef.current = null;
        pickups?.dispose();
        cityFx?.dispose();
        damage.dispose();
        ghost?.dispose();
        chargeFx.dispose();
        chargeFxRef.current = null;
        scrape.dispose();
        earnCoins(flow?.cashOut() ?? 0);
        spinRef.current?.dispose();
        /* Leaving mid-spin never costs a prize: what was won is kept, or paid out. */
        claimHeld();
        queueRef.current = [];
        spinRef.current = null;
        saveStats();
        void syncStats();
        void syncPocket();
        weather.dispose();
        roadMarks?.dispose();
        spray.dispose();
        lightning.dispose();
        wildlife?.dispose();
        clouds.dispose();
        finish?.dispose();
        grimeLook.dispose();
        blur.dispose();
        sunlight.dispose();
        lampShadows.dispose();
        glare.dispose();
        rush.dispose();
        drawMapRef.current = null;
        world.dispose();
        built.dispose();
        skids.dispose();
        scratches.dispose();
        disposeRiders?.();
        rivalMeshes?.dispose();
        foeBike?.dispose();
        smokeGeo.dispose();
        smokeMat.dispose();
        smokeTex?.dispose();
        for (const m of new Set(gameMats.values())) m.dispose();
        gameMats.clear();
        scene.traverse((obj) => {
          const mesh = obj as Mesh;
          if (mesh.geometry) mesh.geometry.dispose?.();
        });
        unsteady?.();
        renderer.dispose();
        try {
          renderer.forceContextLoss();
        } catch {
          /* context already gone */
        }
        if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement);
      };

      /* The opening picture stays up until the ride looks finished behind it: every bike built, every
         material ready, and a few whole frames drawn with their shadows. The clock starts after that. */
      const within = (p: Promise<unknown>, ms: number) => Promise.race([p.catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
      /* Your own bike is worth a longer wait on a slow connection than the rest of the scenery. */
      if (pack.length) stepFriends(0);
      await Promise.all([within(built.ready, 60000), within(Promise.all([world.ready, rivalMeshes?.ready, ghost?.ready, foeBike?.ready, riders.ready()]), 15000)]);
      if (disposed) return;
      setStage(3);
      await breathe();
      if (disposed) return;
      opening = true;
      const oneFrame = () => {
        last = performance.now() - 1;
        frame(last + 1);
      };
      try {
        applySky(sandboxRef.current.time, rainRef.current);
        sunlight.look();
        fine.scan(moves);
        unsteady = steadyMaterials(T, scene);
        await within(renderer.compileAsync(scene, camera), 10000);
        fine.trim(camera.position);
        for (let i = 0; i < 3 && !disposed; i++) {
          oneFrame();
          sunlight.look();
          await breathe();
        }
        /* Draw every last thing once, seen or not, so nothing has to be built or sent during the ride. */
        const undo: (() => void)[] = [];
        scene.traverse((o) => {
          if ((o as import("three").Light).isLight) return;
          /* Another lamp switched on would change every material. */
          if (!o.visible && !o.getObjectByProperty("isLight", true)) (undo.push(() => (o.visible = false)), (o.visible = true));
          const { frustumCulled, layers: { mask } } = o;
          undo.push(() => ((o.frustumCulled = frustumCulled), (o.layers.mask = mask)));
          o.frustumCulled = false;
          if (!o.userData.empty) o.layers.enable(0);
          /* Smoke, spray and the like start at none, and none is not drawn: show one. Shadows come and go
             with distance, so everything solid throws one here. */
          const m = o as import("three").InstancedMesh;
          if (m.isInstancedMesh && m.count === 0) (undo.push(() => (m.count = 0)), (m.count = 1));
          const range = m.geometry?.drawRange;
          if (range && range.count === 0 && !o.userData.empty) (undo.push(() => (range.count = 0)), (range.count = 3));
          if (m.isMesh && !m.castShadow && ![m.material].flat().every((x) => x.transparent)) (undo.push(() => (m.castShadow = false)), (m.castShadow = true));
        });
        /* The looks that only come later: motion blur, dirty tires and hot brakes. */
        grimeLook.show({ dirt: 1, mud: 1, wet: 1 }, 1);
        built.setHeat(1, 1);
        setBlur(45, state.yaw, camera.position);
        for (let i = 0; i < 2; i++) timed(draw);
        grimeLook.show(grime, 1);
        built.setHeat(0, 0);
        for (const u of undo) u();
        setStage(4);
        await breathe();
        /* Settle how much this computer can draw now, behind the picture, not in the first corner. */
        braced = true;
        const typical = (n: number) => Array.from({ length: n }, () => timed(oneFrame)).sort((a, b) => a - b)[n >> 1];
        let took = typical(5);
        /* How often this screen shows a picture: asking for more than that is wasted. */
        const shown: number[] = [];
        for (let i = 0; i < 16 && !disposed && !document.hidden; i++) {
          const was = performance.now();
          await new Promise(requestAnimationFrame);
          shown.push(performance.now() - was);
        }
        screenHz = Math.max(60, Math.round(1000 / Math.max(4, shown.sort((a, b) => a - b)[shown.length >> 1] ?? 16.7)));
        const room = 800 / goal();
        for (const from = performance.now(); took > room && eased < 6 && !testing && !disposed && performance.now() - from < 4000; ) {
          ease();
          timed(oneFrame);
          took = typical(4);
          await breathe();
        }
        braced = false;
        /* And hold the picture until frames come evenly, for two seconds at most. */
        const gaps: number[] = [];
        for (const from = performance.now(); !disposed && !document.hidden && performance.now() - from < 2000; ) {
          const was = performance.now();
          await new Promise(requestAnimationFrame);
          gaps.push(performance.now() - was);
          oneFrame();
          const recent = gaps.slice(-15).sort((a, b) => a - b);
          if (recent.length === 15 && recent[14] < recent[7] * 1.5) break;
        }
        const beat = gaps.slice(-15).sort((a, b) => a - b)[Math.min(7, gaps.length >> 1)] ?? 16;
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        const card = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        setSpeed({ card: cardName(card), ms: Math.round(took * 10) / 10, held: beat > 25 && took < beat * 0.6 ? Math.round(1000 / beat) : 0, soft: /swiftshader|llvmpipe|basic render|software/i.test(card) });
      } catch (e) {
        console.error(e);
      }
      opening = braced = false;
      riders.calm();
      if (disposed) return;
      last = performance.now();
      setReady(true);
      raf = requestAnimationFrame(tick);
    })();

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [showToast, choices, isCourse, isDrag, isClimb, isCircuit, track, isRace, inTown, words, clampSandboxSpeed, clampSandboxTorquePct]);

  const [charging, setCharging] = useState(false);
  const [fill, setFill] = useState<number | null>(null);
  const recharge = async () => {
    if (!freeCharge && wallet.coins < RECHARGE_COINS) return showToast(words.battery.short);
    setCharging(true);
    try {
      if (!freeCharge) await payRecharge();
      const from = chargeRef.current;
      chargeRef.current = 1;
      saveCharge(1);
      chargeFxRef.current?.();
      /* The meter climbs while the current runs up the bike. */
      const start = performance.now();
      await new Promise<void>((done) => {
        const id = setInterval(() => {
          const k = Math.min(1, (performance.now() - start) / 1700);
          setFill(Math.ceil((from + (1 - from) * k) * 100));
          if (k < 1) return;
          clearInterval(id);
          done();
        }, 40);
      });
      setCharge(100);
      setFill(null);
      showToast(words.battery.done);
    } catch (err) {
      showToast((err as Error).message || words.battery.failed);
    }
    setCharging(false);
  };

  const afoot = foot !== "" && foot !== "stop" && foot !== "bail";
  const hold = (key: keyof Touch) => ({
    onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        /* not fatal */
      }
      touchRef.current[key] = true;
      if (key === "throttle") noteThrottleTap();
      if (key === "brake") noteBrakeTap();
      if (key === "left" || key === "right") noteSteerTap(key === "left" ? -1 : 1);
    },
    onPointerUp: () => {
      touchRef.current[key] = false;
    },
    onPointerCancel: () => {
      touchRef.current[key] = false;
    },
    onLostPointerCapture: () => {
      touchRef.current[key] = false;
    },
    onContextMenu: (e: ReactMouseEvent) => e.preventDefault(),
  });

  const watch = moments.length ? (
    <button type="button" className="ride-btn ride-watch-btn" onClick={() => replayAsk({ play: 0 })}>
      <i aria-hidden="true" />
      <b>{words.replay.watch}</b>
      <span>{momentName(moments[0])}</span>
    </button>
  ) : null;
  const packSwitch = (
    <button
      type="button"
      role="switch"
      className="ride-switch"
      aria-label={words.mountain.pack}
      aria-checked={packOn}
      onClick={() => {
        packRef.current = !packOn;
        setPackOn(!packOn);
        restartRef.current = true;
        try {
          localStorage.setItem(PACK_KEY, packOn ? "0" : "1");
        } catch {
          /* Private mode: it lasts for this ride. */
        }
      }}
    />
  );
  const pick = (id: SettingId) => (
    <label className="ride-select-row">
      <span>{words.settings[id].label}</span>
      <select
        className="ride-select"
        value={settings[id]}
        onChange={(e) => {
          const next = { ...settings, [id]: e.target.value };
          keepSettings(next);
          setSettings(next);
        }}
      >
        {choicesOf(id).map((v) => (
          <option key={v} value={v}>
            {(words.settings[id].options as Record<string, string>)[v]}
          </option>
        ))}
      </select>
    </label>
  );
  const optionsDirty = cameraMode !== "third" || brakeSetup !== "balanced" || muted || !effects || !isStockSettings(settings);

  return (
    <div
      className="ride-root"
      ref={rootRef}
      data-replay={replay ? "" : undefined}
      onClickCapture={(e) => {
        /* A mouse or finger leaves no focus behind, so Space stays the brake. */
        if (e.detail > 0) (e.target as HTMLElement).closest("button")?.blur();
      }}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Ride your setup: ${spec.motorLabel}`}
    >
      <div className="ride-stage" ref={hostRef} />
      {ready && !replay ? <i className="ride-dot" ref={dotRef} data-view={cameraMode} aria-hidden="true" /> : null}
      {webgl === "off" ? null : <LoadingScreen body={isClimb && roam ? copy.labs.ride.choose.levels.free : undefined} map={map} stage={stage} ready={ready} />}

      {webgl === "off" ? (
        <div className="ride-fallback" role="alert">
          <h2>Ride Your Setup needs WebGL</h2>
          <p>
            This browser or device has WebGL turned off, so the 3D ride cannot start. Your build is
            unchanged.
          </p>
          <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
            Back to the build
          </button>
        </div>
      ) : !ready ? null : (
        <>
          <div className="ride-hud ride-hud-top">
            <div className="ride-hud-left">
              <div className="ride-card ride-build">
                <strong>{spec.motorLabel}</strong>
                <span className="ride-lab-top">
                  {spec.topSpeedMph.toFixed(1)}
                  {words.topSpeedTail}
                </span>
                <details className="ride-details">
                  <summary>{words.detailsCta}</summary>
                  <span>{spec.controllerLabel}</span>
                  <span>{spec.packLabel}</span>
                  <span>{spec.weightLb} lb rider</span>
                  {!inTown ? null : (
                    <span className="ride-city" aria-live="off">
                      City: <Now of={trafficNow}>{(traffic) => `${traffic.cars} cars, ${traffic.cyclists} bikes`}</Now>
                    </span>
                  )}
                  <span className="ride-credit">
                    Bike model:{" "}
                    <a href="https://skfb.ly/pNRnI" target="_blank" rel="noopener noreferrer">
                      &ldquo;Electric off-road dirt bike&rdquo; by Macai140
                    </a>
                    , CC BY 4.0. Split, simplified, recolored, new running gear.
                  </span>
                </details>
              </div>
              {!inTown || street !== null ? null : (
                <Now of={hudNow}>{(hud) => <div className="ride-objectives" aria-label={words.city.goalsTitle}>
                  <span className="ride-obj-head">
                    {words.city.goalsTitle}
                    <b className="ride-coins">
                      <i aria-hidden="true" />
                      {wallet.unlimited ? "∞" : wallet.coins.toLocaleString("en-US")}
                    </b>
                  </span>
                  <ul className="ride-obj-list">
                    {[...hud.goals].sort((a, b) => Number(a.value >= a.goal) - Number(b.value >= b.goal)).map((o) => (
                      <li key={o.id} className="ride-obj">
                        <span className="ride-obj-title">{words.city.goals[o.kind]}</span>
                        <span className="ride-obj-value">
                          {goalNumber(o.kind, o.value)} / {goalNumber(o.kind, o.goal)}
                          {words.city.units[o.kind]}
                        </span>
                        <span className="ride-obj-bar" aria-hidden="true">
                          <i style={{ transform: `scaleX(${Math.min(1, o.value / o.goal)})` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="ride-bag">
                    <i ref={bagArrowRef} aria-hidden="true">
                      <svg viewBox="0 0 24 24" width="16" height="16">
                        <path d="M12 2 20 21 12 16.5 4 21z" fill="currentColor" />
                      </svg>
                    </i>
                    <span>{hud.atYard ? words.city.bagFull : words.city.bagNext}</span>
                    <b ref={bagWayRef} />
                    <b>
                      {words.city.bag} {hud.bag}/{BAG}
                    </b>
                  </p>
                  <Drawer title={words.daily.title} value={`${hud.daily.filter((d) => d.done).length}/${hud.daily.length}`} className="ride-daily">
                    <ul className="ride-obj-list">
                      {hud.daily.map((d) => (
                        <li key={d.kind} className="ride-obj" data-done={d.done || undefined}>
                          <span className="ride-obj-title">
                            {words.daily.kinds[d.kind].replace("{goal}", String(d.goal))}
                            {d.kind === "hidden" && !d.done ? `. ${words.daily.hiddenAt}${dailyPlan(dayKey()).near}` : ""}
                            {d.kind === "camera" && !d.done ? `. ${words.daily.cameraAt}${(dailyPlan(dayKey()).camera as { name?: string }).name ?? ""}` : ""}
                          </span>
                          <span className="ride-coins">
                            <i aria-hidden="true" />
                            {d.reward}
                          </span>
                          <span className="ride-obj-bar" aria-hidden="true">
                            <i style={{ transform: `scaleX(${Math.min(1, d.value / d.goal)})` }} />
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p>
                      {words.daily.streakBefore}
                      {hud.streak}
                      {hud.streak === 1 ? words.daily.streakOne : words.daily.streakMany}. {words.daily.bonusBefore}
                      {ALL_DONE + STREAK_STEP * Math.min(hud.streak, STREAK_MAX - 1)}
                      {words.daily.bonusTail}
                    </p>
                  </Drawer>
                </div>}</Now>
              )}
              <Now of={hudNow}>{(hud) => hud.powers.length ? (
                <ul className="ride-powers">
                  {hud.powers.map((p) => (
                    <li key={p.id} style={{ "--power": `#${POWERS.find((q) => q.id === p.id)!.color.toString(16).padStart(6, "0")}` } as CSSProperties}>
                      <span>{words.powers[p.id].name}</span>
                      <b>{p.id === "gold" ? "" : `${p.times}x`}</b>
                      <i style={{ transform: `scaleX(${p.share})` }} aria-hidden="true" />
                    </li>
                  ))}
                </ul>
              ) : null}</Now>
            </div>
            <div className="ride-actions">
              <div className="ride-modes">
                {inTown ? (
                  street === null ? (
                    <RideMode icon="flag" lit onClick={() => (streetRef.current = true)}>
                      {words.street.cta}
                    </RideMode>
                  ) : (
                    <>
                      <RideMode icon="again" lit onClick={() => (streetRef.current = true)}>
                        {words.restartCta}
                      </RideMode>
                      <RideMode icon="road" onClick={() => (freeRef.current = true)}>
                        {words.dragFree}
                      </RideMode>
                    </>
                  )
                ) : (
                  <RideMode icon={isDrag && drag.phase === "free" ? "flag" : "again"} lit onClick={() => (restartRef.current = true)}>
                    {isDrag && drag.phase === "free" ? words.dragCta : words.restartCta}
                  </RideMode>
                )}
                {isDrag && (drag.phase === "count" || drag.phase === "run") ? (
                  <RideMode icon="road" onClick={() => (freeRef.current = true)}>
                    {words.dragFree}
                  </RideMode>
                ) : null}
                {noSandbox ? null : (
                  <RideMode
                    icon="sliders"
                    open={sandboxOpen}
                    controls="ride-sandbox"
                    dot={sandboxDirty}
                    onClick={() => {
                      setOptionsOpen(false);
                      setSandboxOpen((v) => !v);
                    }}
                  >
                    {words.bar.sandbox}
                  </RideMode>
                )}
              </div>
              <div className="ride-tools">
                <RideTool icon="friends" label={liveWords.button} count={live.room?.players.length} onClick={() => setFriendsOpen(true)} />
                <RideTool
                  icon="gear"
                  label={words.bar.options}
                  open={optionsOpen}
                  controls="ride-options"
                  dot={optionsDirty}
                  onClick={() => {
                    setSandboxOpen(false);
                    setOptionsOpen((v) => !v);
                  }}
                />
                {canFilm ? (
                  <span className="ride-film">
                    {taping ? <span className="ride-take" ref={takeClockRef} /> : null}
                    <RideTool icon="record" label={taping ? words.take.stop : words.take.start} pressed={taping} onClick={() => takeRef.current?.()} />
                  </span>
                ) : null}
                <RideTool icon={paused ? "play" : "pause"} label={paused ? words.bar.resume : words.bar.pause} pressed={paused} onClick={togglePause} />
                <RideTool icon="exit" label={words.bar.exit} onClick={onExit} />
              </div>
            </div>
          </div>

          {optionsOpen && (
            <div className="ride-sandbox ride-options" id="ride-options" role="group" aria-label="Ride options">
              <div className="ride-sandbox-head">
                <strong>Options</strong>
                <span>Camera, brakes, sound and world. Nothing here changes your saved build.</span>
                <button type="button" className="ride-btn ride-side-close" aria-label={words.options.close} onClick={() => setOptionsOpen(false)}>
                  ×
                </button>
              </div>
              <Drawer title={words.options.graphics} value={fpsLimit ? `${fpsLimit} FPS` : undefined} open>
              <label className="ride-select-row">
                <span>{words.options.detail}</span>
                <select
                  className="ride-select"
                  value={detail}
                  onChange={(e) => {
                    keepDetail(e.target.value as DetailMode);
                    setDetail(e.target.value as DetailMode);
                    showToast(words.options.detailNote);
                  }}
                >
                  <option value="auto">{words.options.detailAuto[autoDetail()]}</option>
                  {DETAILS.map((d) => (
                    <option key={d} value={d}>
                      {words.options.details[d]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="ride-select-row">
                <span>{words.options.fpsLimit}</span>
                <select
                  className="ride-select"
                  value={fpsLimit}
                  onChange={(e) => {
                    keepFpsLimit(Number(e.target.value));
                    setFpsLimit(Number(e.target.value));
                  }}
                >
                  {FPS_LIMITS.map((n) => (
                    <option key={n} value={n}>
                      {n ? `${n} FPS` : words.options.fpsNoLimit}
                    </option>
                  ))}
                </select>
              </label>
              <p className="ride-select-note">{words.options.fpsLimitNote}</p>
              {speed ? (
                <p className="ride-select-note">
                  {words.options.speed.replace("{card}", speed.card).replace("{ms}", String(speed.ms))}
                  {speed.soft ? ` ${words.options.speedSoft}` : speed.held ? ` ${words.options.speedHeld.replace("{n}", String(speed.held))}` : ""}
                </p>
              ) : null}
              <div className="ride-select-row">
                <span id="ride-fps">{words.options.fps}</span>
                <button
                  type="button"
                  role="switch"
                  className="ride-switch"
                  aria-labelledby="ride-fps"
                  aria-checked={fpsOn}
                  onClick={() => {
                    setFpsOn(!fpsOn);
                    try {
                      localStorage.setItem("amp.ride.fps", fpsOn ? "0" : "1");
                    } catch {
                      /* Private mode: it lasts for this ride. */
                    }
                  }}
                />
              </div>
              {pick("picture")}
              {pick("texture")}
              {pick("shadows")}
              <div className="ride-select-row">
                <span id="ride-fx">Speed effects</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-fx" aria-checked={effects} onClick={toggleEffects} />
              </div>
              {pick("shake")}
              {pick("blur")}
              </Drawer>
              <Drawer title={words.options.ride}>
              <label className="ride-select-row">
                <span>Camera view</span>
                <select
                  className="ride-select"
                  value={cameraMode}
                  onChange={(e) => setCameraMode(e.target.value as "third" | "first")}
                >
                  <option value="third">Third person</option>
                  <option value="first">First person</option>
                </select>
              </label>
              {pick("distance")}
              {pick("view")}
              {pick("steering")}
              {pick("touch")}
              <label className="ride-select-row">
                <span>Brakes</span>
                <select
                  className="ride-select"
                  value={brakeSetup}
                  onChange={(e) => setBrakeSetup(e.target.value as BrakeSetup)}
                  aria-label="Brake setup"
                >
                  {BRAKE_SETUP_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {BRAKE_SETUPS[id].label}
                    </option>
                  ))}
                </select>
              </label>
              <p className="ride-select-note">{BRAKE_SETUPS[brakeSetup].blurb}</p>
              </Drawer>
              <Drawer title={words.options.world} value={`${words.options.times[hostSky?.time ?? sandbox.time]}, ${(rain ? words.options.rain : words.options.clear).toLowerCase()}`}>
              <label className="ride-select-row">
                <span>{words.options.weather}</span>
                <select className="ride-select" disabled={!!hostSky} value={rain ? "rain" : "clear"} onChange={(e) => pickRain(e.target.value === "rain")}>
                  <option value="rain">{words.options.rain}</option>
                  <option value="clear">{words.options.clear}</option>
                </select>
              </label>
              <p className="ride-select-note">{hostSky ? liveWords.hostSky : words.options.rainNote}</p>
              <label className="ride-select-row">
                <span>{words.options.time}</span>
                <select
                  className="ride-select"
                  disabled={!!hostSky}
                  value={hostSky?.time ?? sandbox.time}
                  onChange={(e) => setSandbox((v) => ({ ...v, time: e.target.value as TimeOfDay }))}
                >
                  {(["sunrise", "day", "sunset", "night"] as const).map((t) => (
                    <option key={t} value={t}>
                      {words.options.times[t]}
                    </option>
                  ))}
                </select>
              </label>
              {isClimb ? (
                <label className="ride-select-row">
                  <span>{words.mountain.levelLabel}</span>
                  <LevelSelect
                    value={roam ? "free" : climbFrom}
                    onPick={pickRoad}
                  />
                </label>
              ) : null}
              {isClimb && roam ? (
                <>
                  <label className="ride-select-row">
                    <span>{words.mountain.roam.goTo}</span>
                    <select
                      className="ride-select"
                      value=""
                      onChange={(e) => {
                        roamToRef.current = e.target.value;
                        restartRef.current = true;
                        e.target.blur();
                      }}
                    >
                      <option value="" disabled>
                        {words.mountain.roam.pick}
                      </option>
                      <option value="start">{words.mountain.roam.start}</option>
                      {words.mountain.views.names.map((name, i) => (
                        <option key={name} value={i}>
                          {name}
                        </option>
                      ))}
                      <option value="end">{words.mountain.roam.end}</option>
                    </select>
                  </label>
                  <p className="ride-select-note">{words.mountain.roam.note}</p>
                </>
              ) : null}
              {isClimb && !roam ? (
                <>
                  <div className="ride-select-row">
                    <span id="ride-pack">{words.mountain.pack}</span>
                    {packSwitch}
                  </div>
                  <p className="ride-select-note">{words.mountain.packNote}</p>
                </>
              ) : null}
              {isCourse ? <LapSelect value={laps} hard={circuit?.hard} onPick={pickLaps} /> : null}
              {isCourse ? null : <label className="ride-select-row">
                <span>Traffic</span>
                <select
                  className="ride-select"
                  disabled={!!hostSky}
                  value={String(hostSky?.density ?? sandbox.density)}
                  onChange={(e) => setSandbox((v) => ({ ...v, density: Number(e.target.value) }))}
                >
                  <option value="0">Off</option>
                  <option value="0.5">Low</option>
                  <option value="1">Normal</option>
                </select>
              </label>}
              {pick("launch")}
              </Drawer>
              <Drawer title={words.options.feel}>
              {isCourse || isClimb ? (
                <>
                  <div className="ride-select-row">
                    <span id="ride-record">{words.replay.record}</span>
                    <button
                      type="button"
                      role="switch"
                      className="ride-switch"
                      aria-labelledby="ride-record"
                      aria-checked={recording}
                      onClick={() => {
                        keepRecording(!recording);
                        setRecording(!recording);
                      }}
                    />
                  </div>
                  <p className="ride-select-note">{words.replay.recordNote}</p>
                </>
              ) : null}
              <div className="ride-select-row">
                <span id="ride-sound">Sound</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-sound" aria-checked={!muted} onClick={toggleMute} />
              </div>
              {pick("motor")}
              {pick("music")}
              {pick("ambience")}
              {pick("wind")}
              </Drawer>
              <button type="button" className="ride-btn ride-sandbox-reset" onClick={onMaps}>
                {words.mapsCta}
              </button>
            </div>
          )}

          {!noSandbox && sandboxOpen && (
            <div className="ride-sandbox" id="ride-sandbox" role="group" aria-label="Sandbox settings (game only)">
              <div className="ride-sandbox-head">
                <strong>Sandbox</strong>
                <span>Game-only overrides. Your saved build is not changed.</span>
                <button type="button" className="ride-btn ride-side-close" aria-label={words.options.close} onClick={() => setSandboxOpen(false)}>
                  ×
                </button>
              </div>
              <label className="ride-sandbox-row">
                <span>
                  Top speed{" "}
                  <b>
                    {sandbox.speedMph === null
                      ? `Saved build (${spec.topSpeedMph.toFixed(0)} mph)`
                      : `${clampSandboxSpeed(sandbox.speedMph)} mph`}
                  </b>
                </span>
                <input
                  type="range"
                  min={SANDBOX_SPEED_MIN}
                  max={caps.mph}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label={`Sandbox top speed in mph, up to ${caps.mph}`}
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_SPEED_MIN}
                  max={caps.mph}
                  step={1}
                  value={sandbox.speedMph === null ? Math.round(spec.topSpeedMph) : clampSandboxSpeed(sandbox.speedMph)}
                  onChange={(e) => setSandbox((v) => ({ ...v, speedMph: clampSandboxSpeed(Number(e.target.value)) }))}
                  aria-label={`Sandbox top speed in mph, typed value, 10 to ${caps.mph}`}
                />
              </label>
              <label className="ride-sandbox-row">
                <span>
                  Torque{" "}
                  <b>
                    {Math.round(clampSandboxTorquePct(sandbox.torqueScale * 100))}%
                  </b>{" "}
                  <small className="muted">100% = selected build baseline</small>
                </span>
                <input
                  type="range"
                  min={SANDBOX_TORQUE_MIN_PCT}
                  max={caps.torque}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label={`Sandbox torque percent of the build baseline, up to ${caps.torque}%`}
                />
                <input
                  type="number"
                  className="ride-sandbox-num"
                  min={SANDBOX_TORQUE_MIN_PCT}
                  max={caps.torque}
                  step={5}
                  value={clampSandboxTorquePct(sandbox.torqueScale * 100)}
                  onChange={(e) => setSandbox((v) => ({ ...v, torqueScale: clampSandboxTorquePct(Number(e.target.value)) / 100 }))}
                  aria-label={`Sandbox torque percent, typed value, 10 to ${caps.torque}`}
                />
              </label>
              <div className="ride-select-row">
                <span id="ride-safe">{words.safe.label}</span>
                <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-safe" aria-checked={sandbox.safe} onClick={() => setSandbox((v) => ({ ...v, safe: !v.safe }))} />
              </div>
              <p className="ride-select-note">{words.safe.note}</p>
              {isDrag ? (
                <>
                  <label className="ride-select-row">
                    <span>{words.dragDistance}</span>
                    <select className="ride-select" value={distance} onChange={(e) => setDistance(e.target.value as Drag.DistanceId)}>
                      {Drag.DISTANCES.map((d) => (
                        <option key={d.id} value={d.id}>
                          {words.dragDistances[d.id]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="ride-select-row">
                    <span id="ride-foe">{words.dragOpponent}</span>
                    <button type="button" role="switch" className="ride-switch" aria-labelledby="ride-foe" aria-checked={opponent} onClick={() => setOpponent((v) => !v)} />
                  </div>
                  <p className="ride-select-note">{words.dragOpponentNote}</p>
                  {bossSwitch}
                </>
              ) : null}
              {isDrag ? (
                <button
                  type="button"
                  className="ride-btn ride-btn-go"
                  onClick={() => {
                    setSandboxOpen(false);
                    restartRef.current = true;
                  }}
                >
                  {words.dragCta}
                </button>
              ) : null}
              <button
                type="button"
                className="ride-btn ride-sandbox-reset"
                onClick={() => setSandbox(SANDBOX_DEFAULT)}
                disabled={!sandboxDirty}
              >
                Reset to saved build
              </button>
              {lucky ? (
                <>
                  {(
                    [
                      ["drops", words.luck.drops, DROPS_MAX],
                      ["luck", words.luck.rare, LUCK_MAX],
                    ] as const
                  ).map(([key, label, most]) => (
                    <label className="ride-sandbox-row" key={key}>
                      <span>
                        {label} <b>{sandbox[key]}x</b>
                      </span>
                      <input type="range" min={1} max={most} step={1} value={sandbox[key]} onChange={(e) => setSandbox((v) => ({ ...v, [key]: clampNum(Number(e.target.value), 1, most) }))} />
                    </label>
                  ))}
                  <p className="ride-select-note">{words.luck.note}</p>
                </>
              ) : null}
              {consoleOk ? (
                <div className="ride-code">
                  <button type="button" className="ride-btn" onClick={() => openConsoleRef.current()}>{words.console.open}</button>
                  <p>{words.console.note}</p>
                </div>
              ) : null}
              <SandboxCode
                open={dev}
                lucky={lucky}
                onLucky={() => {
                  keep(LUCK_KEY, 1);
                  setLucky(true);
                  showToast(words.luck.done);
                }}
              />
            </div>
          )}

          <div className="ride-dash" data-view={cameraMode}>
          {(crash || foot) && !replay ? (
            <div className="ride-foot">
              {foot && foot !== "walk" && foot !== "over" ? (
                <button type="button" className={`ride-btn${foot === "near" || foot === "lift" || foot === "sit" ? " ride-btn-go" : ""}`} onClick={() => (mountRef.current = true)}>
                  {foot === "stop" ? words.foot.off : foot === "bail" ? words.foot.bail : foot === "lift" ? words.foot.lift : foot === "sit" ? words.foot.sit : foot === "seated" ? words.foot.stand : words.foot.on}
                  {touch ? null : <kbd>F</kbd>}
                </button>
              ) : null}
              {foot !== "stop" && foot !== "bail" ? (
                <button type="button" className="ride-btn" onClick={() => (newBikeRef.current = true)}>
                  {foot === "over" ? words.foot.over : words.foot.fresh}
                  {touch ? null : <kbd>R</kbd>}
                </button>
              ) : null}
              {foot && foot !== "stop" && foot !== "bail" && foot !== "over" ? (
                <button type="button" className="ride-btn" onClick={() => (roadRef.current = true)}>
                  {words.foot.road}
                  {touch ? null : <kbd>T</kbd>}
                </button>
              ) : null}
            </div>
          ) : null}
          <div className="ride-brake-row" aria-hidden="true">
            {[brakeFrontRef, brakeRearRef].map((ref, i) => (
              <div key={i} className="ride-wheelie ride-brakes" ref={ref} hidden>
                <span className="ride-wheelie-label">
                  <span data-b="label" />
                  <b data-b="temp" />
                </span>
                <span className="ride-wheelie-track">
                  <i className="ride-wheelie-fill" data-b="fill" />
                </span>
                <small data-b="note" />
              </div>
            ))}
          </div>
          <div className="ride-wheelie" ref={wheelieRef} hidden aria-hidden="true">
            <span className="ride-wheelie-label" ref={wheelieLabelRef}>
              Coming up
            </span>
            <span className="ride-wheelie-track">
              <i className="ride-wheelie-fill" ref={wheelieFillRef} />
            </span>
          </div>
          {isClimb ? null : <div className={`ride-charge${fill !== null ? " is-filling" : charge <= 20 ? " is-low" : ""}`} role="group" aria-label={words.battery.label}>
            <span className="ride-charge-cell" aria-hidden="true">
              <i style={{ transform: `scaleX(${(fill ?? charge) / 100})` }} />
            </span>
            <b>{fill ?? charge}%</b>
            {inTown && (charge < 100 || fill !== null) ? (
              <button type="button" className="ride-btn" disabled={charging} onClick={recharge}>
                {words.battery.cta}
                {freeCharge ? null : (
                  <span className="ride-coins">
                    <i aria-hidden="true" />
                    {RECHARGE_COINS}
                  </span>
                )}
              </button>
            ) : null}
          </div>}
          </div>
          <div className="ride-speed" data-view={cameraMode} aria-label="Current speed">
            <span className="ride-speed-num" ref={speedRef}>
              0
            </span>
            <span className="ride-speed-unit">mph</span>
            <span className="ride-speed-top">
              of {(sandbox.speedMph ?? Math.round(spec.topSpeedMph)).toString()} mph{" "}
              {sandbox.speedMph !== null ? "sandbox top speed" : "lab top speed"}
            </span>
          </div>

          <button type="button" className="ride-launch" ref={zeroRef} hidden title={words.zeroTo.hide} onClick={(e) => (e.currentTarget.dataset.shut = "1")}>
            {LAUNCH_MARKS.map((m) => (
              <span key={m} data-mark={m} hidden>
                {words.zeroTo.names[m]}
                <b />
                <small />
              </span>
            ))}
          </button>

          <div className="ride-trick" ref={trickRef} hidden>
            <span data-t="name" />
            <b data-t="time" />
            <span data-t="best" />
            <span className="ride-trick-pay">
              <strong data-t="mult" />
              <span className="ride-coins">
                <i aria-hidden="true" />
                <span data-t="earned" />
              </span>
            </span>
          </div>

          <Now of={hudNow}>{(hud) => hud.flow ? (
            <div className="ride-flow" data-hot={hud.flow.mult >= FLOW_MAX || undefined}>
              <b>{hud.flow.mult.toFixed(1)}x</b>
              <span>{hud.flow.last ? words.flow.moves[hud.flow.last] : ""}</span>
              <span className="ride-coins">
                <i aria-hidden="true" />+{hud.flow.pot}
              </span>
              <i className="ride-flow-left" style={{ transform: `scaleX(${hud.flow.left})` }} aria-hidden="true" />
            </div>
          ) : null}</Now>
          {isCourse && (
            <div className="ride-clock" role="timer" aria-label={words.clockLabel}>
              <b ref={clockRef}>0.00</b>
              <span className="ride-place">
                {words.placeLabel} <strong ref={placeRef} />
              </span>
              {course.laps > 1 ? (
                <span>
                  {words.lapBefore}
                  <strong>{`${course.lap + 1}/${course.laps}`}</strong>
                </span>
              ) : null}
              <span>
                {words.gateBefore}
                {Math.min(course.gate + (course.gate < track.GATES.length ? 1 : 0), track.GATES.length)}/{track.GATES.length}
              </span>
            </div>
          )}
          <Now of={hudNow}>{(hud) => hud.job && street === null && (
            <div className={`ride-job${hud.job.run ? " is-run" : ""}`} aria-label={words.city.jobLabel}>
              <i className="ride-job-arrow" ref={arrowRef} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <path d="M12 2 20 21 12 16.5 4 21z" fill="currentColor" />
                </svg>
              </i>
              <span>
                {hud.job.run ? words.city.dropAt : words.city.pickAt}
                <strong>{hud.job.name}</strong>
              </span>
              <span className="ride-job-meta">
                <b ref={wayRef} />
                {hud.job.run ? <b className={hud.job.left <= 10 ? "is-low" : undefined}>{hud.job.left} s</b> : null}
                <span className="ride-coins">
                  <i aria-hidden="true" />+{hud.job.pay}
                </span>
              </span>
              <span className="ride-purse">
                <span>
                  {words.city.purseCoins}
                  <span className="ride-coins">
                    <i aria-hidden="true" />
                    {wallet.unlimited ? "∞" : wallet.coins.toLocaleString("en-US")}
                  </span>
                </span>
                <span>
                  {words.city.purseWorth}
                  <b>{rating.toLocaleString("en-US")}</b>
                </span>
              </span>
            </div>
          )}</Now>
          {isDrag && (
            <div className="ride-clock" role="timer" aria-label={words.dragClock} hidden={drag.phase === "free"}>
              <b ref={clockRef}>0.00</b>
              <span>{words.dragDistances[distance]}</span>
              <span ref={gapRef} />
            </div>
          )}
          {street !== null && (
            <div className="ride-clock" role="timer" aria-label={words.clockLabel}>
              <b ref={clockRef}>0.00</b>
              <span className="ride-place">
                <strong ref={placeRef} />
              </span>
              <span>
                {words.street.gateBefore}
                {Math.min(street + 1, STREET.length)}/{STREET.length}
              </span>
            </div>
          )}
          <button type="button" className={`ride-mini-tap${inTown ? " is-town" : ""}`} onClick={toggleMap} aria-label={words.bigMap}>
            <canvas ref={mapRef} className={`ride-mini${inTown ? " is-town" : ""}`} />
          </button>
          {isClimb && roam && (
            <div className="ride-run ride-roam">
              <div className="ride-run-line">
                <span>{words.mountain.levels.free}</span>
                <b ref={roamPlaceRef} />
                <span ref={roamFeetRef} />
              </div>
              <span ref={roamNextRef} />
            </div>
          )}
          {isClimb && !roam && (
            <div className="ride-run" ref={climbBarRef} role="group" aria-label={words.mountain.progress}>
              <div className="ride-run-line">
                <span>{words.mountain.levels[climbFrom]}</span>
                <b ref={pctRef}>0%</b>
                <span role="timer" aria-label={words.mountain.clock}>
                  <b ref={clockRef}>0.00</b>
                </span>
              </div>
              <div className="ride-run-track" aria-hidden="true">
                <i />
                <s ref={slipsRef} />
                {tries.pct > 0 && tries.pct < 100 ? <em style={{ left: `${tries.pct}%` }} /> : null}
              </div>
              <div className="ride-run-clean">
                <span>{words.mountain.accuracy}</span>
                <div aria-hidden="true">
                  <i />
                </div>
                <b ref={cleanRef}>100%</b>
              </div>
              <div className="ride-run-line ride-run-foot">
                <span>
                  {words.mountain.attempt}
                  {tries.tries + 1}
                </span>
                <strong ref={placeRef} />
                <span>
                  {words.mountain.bestMark}
                  {tries.time ? clockOf(tries.time) : `${tries.pct}%`}
                </span>
              </div>
              <div className="ride-lane" role="status">
                <svg viewBox="0 0 48 48" aria-hidden="true">
                  <path d="M24 5L41 25H31V43H17V25H7Z" />
                </svg>
                <span>
                  <strong ref={laneTitleRef} />
                  <span ref={laneNoteRef} />
                </span>
              </div>
            </div>
          )}
          {vs && friendly === "vs" && !met ? (
            <div className="ride-foe">
              <span>
                {liveWords.vsBefore}
                {vs.name}
                {liveWords.vsAfter}
                {clockOf(vs.time)}
              </span>
            </div>
          ) : null}
          {liveCount > 0 && (
            <div className="ride-count" key={`l${liveCount}`} role="status">
              {liveCount}
            </div>
          )}
          {met && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>
                  {met.kind === "vs" && vs
                    ? met.time < vs.time ? liveWords.won : liveWords.lost
                    : met.kind === "room" && live.room && live.room.players.length > 1 && live.room.players.every((p) => p.time !== null) && live.room.players.every((p) => p.id === live.room!.you || p.time! > live.room!.players.find((q) => q.id === live.room!.you)!.time!)
                      ? liveWords.won
                      : liveWords.doneTitle}
                </h2>
                <p className="ride-result-time">{clockOf((met.kind === "room" ? live.room?.players.find((p) => p.id === live.room?.you)?.time : null) ?? met.time)}</p>
                {met.kind === "vs" && vs ? (
                  <p>
                    {vs.name}
                    {liveWords.theirs}: <b>{clockOf(vs.time)}</b>
                  </p>
                ) : null}
                {met.kind === null && met.best !== null ? (
                  <p>
                    {words.street.bestBefore}
                    <b>{clockOf(met.best)}</b>
                  </p>
                ) : null}
                {met.kind === "room" ? <RoomList times /> : null}
                {met.kind ? <p className="live-note">{liveWords.noPay}</p> : null}
                {watch}
                <div className="ride-pause-actions">
                  {met.kind === "room" ? (
                    <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => setFriendsOpen(true)}>
                      {live.room && live.room.you === live.room.host ? liveWords.again : liveWords.button}
                    </button>
                  ) : (
                    <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => (restartRef.current = true)}>
                      {words.againCta}
                    </button>
                  )}
                  {lastRunRef.current ? <ChallengeButton take={takeTape} /> : null}
                  {inTown ? (
                    <button type="button" className="ride-btn" onClick={() => (freeRef.current = true)}>
                      {words.dragFree}
                    </button>
                  ) : null}
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                </div>
              </div>
            </div>
          )}
          {friendsOpen && <LivePanel setup={setup} who={who} onRoom={onRoom} onClose={() => setFriendsOpen(false)} />}
          {climbed && !spin && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>{climbed.record ? words.recordTitle : words.mountain.done}</h2>
                <p className="ride-result-time">{clockOf(climbed.time)}</p>
                <p>
                  {words.mountain.laneBefore}
                  <b>{climbed.clean}%</b>. {words.mountain.slipsBefore}
                  <b>{climbed.slips}</b>. {words.mountain.topBefore}
                  <b>{Math.round(climbed.topMph)} mph</b>.{" "}
                  {climbed.best !== null ? `${words.bestBefore}${clockOf(climbed.best)}.` : null} {climbed.counted ? null : words.mountain.noBest}
                </p>
                {packPlace ? (
                  <p>
                    {words.mountain.packPlace}
                    <b>{packPlace[0]}</b>
                    {words.mountain.packOf}
                    {packPlace[1]}.
                  </p>
                ) : null}
                <ExpGain from={expFrom} />
                {climbed.paid ? (
                  <p>
                    {words.mountain.paidBefore}
                    <span className="ride-coins">
                      <i aria-hidden="true" />
                      {climbed.paid.toLocaleString("en-US")}
                    </span>
                  </p>
                ) : null}
                {printsLine}
                {loot && !spin ? (
                  <button type="button" className="ride-btn ride-loot" onClick={openLoot}>
                    <b>{words.junk.lootCta}</b>
                    <span>{words.mountain.lootNote}</span>
                  </button>
                ) : null}
                {watch}
                <label className="ride-select-row">
                  <span>{words.mountain.levelLabel}</span>
                  <LevelSelect
                    value={roam ? "free" : climbFrom}
                    onPick={pickRoad}
                  />
                </label>
                <div className="ride-select-row">
                  <span>{words.mountain.pack}</span>
                  {packSwitch}
                </div>
                <div className="ride-pause-actions">
                  <ChallengeButton take={takeTape} />
                  {climbFrom !== "full" ? (
                    <button
                      type="button"
                      className="ride-btn ride-btn-go"
                      autoFocus
                      onClick={() => {
                        climbRef.current = LEVELS[LEVELS.indexOf(climbFrom) + 1];
                        setClimbFrom(climbRef.current);
                        restartRef.current = true;
                      }}
                    >
                      {words.mountain.nextLevel}
                    </button>
                  ) : null}
                  <button type="button" className={`ride-btn${climbFrom === "full" ? " ride-btn-go" : ""}`} onClick={() => (restartRef.current = true)}>
                    {words.againCta}
                  </button>
                  <button type="button" className="ride-btn" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    {words.backCta}
                  </button>
                </div>
                <Board race="climb" />
              </div>
            </div>
          )}
            <div className="ride-burn" ref={burnBoxRef}>
              <button
                type="button"
                onPointerDown={() => (burnRef.current = true)}
                onPointerUp={() => (burnRef.current = false)}
                onPointerLeave={() => (burnRef.current = false)}
                onPointerCancel={() => (burnRef.current = false)}
                onContextMenu={(e) => e.preventDefault()}
              >
                <b className="burn-cta">{words.burnout.cta}</b>
                <b className="burn-live">{words.burnout.live}</b>
                <i aria-hidden="true">
                  <u />
                </i>
                <span>
                  {words.burnout.how} <em>{words.burnout.keys}</em>
                </span>
              </button>
              <ul>
                {(["good", "perfect", "bad", "ok"] as const).map((s) => (
                  <li key={s} data-start={s}>
                    <b>{words.burnout.starts[s]}</b> <span>{words.burnout.means[s]}</span>
                  </li>
                ))}
              </ul>
            </div>
          {isDrag && drag.count > 0 && (
            <div className="ride-count" key={`d${drag.count}`} role="status">
              {drag.count}
            </div>
          )}
          {drag.result && !spin && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>
                  {!drag.result.rival
                    ? words.resultTitle
                    : drag.result.rival.time === null || drag.result.time < drag.result.rival.time
                      ? words.dragWon
                      : words.dragLost}
                </h2>
                <p className="ride-result-time">{clockOf(drag.result.time)}</p>
                <p>
                  {words.dragTrapBefore}
                  <b>{Math.round(drag.result.trapMph)} mph</b>.
                  {drag.result.rival ? (
                    <>
                      {" "}
                      {words.dragFoeBefore}
                      <GearScore score={drag.result.rival.gear} size="sm" />.{" "}
                      {drag.result.rival.time === null ? words.dragFoeOut : `${words.dragFoeTime}${clockOf(drag.result.rival.time)}.`}
                    </>
                  ) : null}
                </p>
                {printsLine}
                {loot && !spin ? (
                  <button type="button" className="ride-btn ride-loot" onClick={openLoot}>
                    <b>{words.junk.lootCta}</b>
                    <span>{rollsText(words.junk.lootDrag)}</span>
                  </button>
                ) : null}
                <ExpGain from={expFrom} />
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => (restartRef.current = true)}>
                    {words.dragAgain}
                  </button>
                  <button type="button" className="ride-btn" onClick={() => (freeRef.current = true)}>
                    {words.dragFree}
                  </button>
                  {lastRunRef.current ? <ChallengeButton take={takeTape} /> : null}
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                </div>
                <Board race="strip" />
              </div>
            </div>
          )}
          {lineup && !friendsOpen && (
            <div className="ride-pause" role="group" aria-label={raceTitle}>
              <div className="ride-pause-card">
                <h2>{raceTitle}</h2>
                {isCircuit ? <p>{words.circuitTip}</p> : null}
                <Stickers list={foes} />
                <LapSelect value={laps} hard={(circuit?.hard ?? 0) + (bossRef.current && !bossBeaten() ? BOSS_LOOT : 0)} onPick={pickLaps} />
                {bossSwitch}
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => setLineup(false)}>
                    {words.courseCta}
                  </button>
                  <button type="button" className="ride-btn" onClick={() => setFriendsOpen(true)}>
                    {liveWords.title}
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                </div>
              </div>
            </div>
          )}
          {isCourse && !lineup && course.count > 0 && (
            <div className="ride-count" key={course.count} role="status">
              {course.count}
            </div>
          )}
          {course.result && !friendly && !spin && (
            <div className="ride-pause ride-result" role="group" aria-label={words.resultTitle}>
              <div className="ride-pause-card">
                <h2>{course.result.record ? (course.result.laps > 1 ? words.recordLap : words.recordTitle) : words.resultTitle}</h2>
                <p className="ride-result-time">{clockOf(course.result.time)}</p>
                <p>
                  {course.result.duel ? (
                    course.result.place === 1 ? bossWords.beat : bossWords.lost
                  ) : (
                    <>
                      {words.finishedBefore}
                      <b>{words.places[course.result.place - 1]}</b>
                      {words.finishedAfter}
                    </>
                  )}{" "}
                  {course.result.sandbox ? words.mountain.noBest : `${words.bestBefore}${clockOf(course.result.best)}.`}
                </p>
                {watch}
                <ExpGain from={expFrom} />
                {printsLine}
                {loot && !spin ? (
                  <button type="button" className="ride-btn ride-loot" onClick={openLoot}>
                    <b>{words.junk.lootCta}</b>
                    <span>{`${rollsText(words.junk.lootBefore)}${words.places[lootPlace(course.result.place, course.result.duel) - 1]}${words.junk.lootAfter}${course.result.laps > 1 ? `${words.junk.lootLaps}${course.result.laps}${words.junk.lootLapsAfter}` : ""}`}</span>
                  </button>
                ) : null}
                <LapSelect value={laps} hard={circuit?.hard} onPick={pickLaps} />
                {bossSwitch}
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={() => (restartRef.current = true)}>
                    {words.againCta}
                  </button>
                  <ChallengeButton take={takeTape} />
                  <button type="button" className="ride-btn" onClick={onMaps}>
                    {words.mapsCta}
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    {words.backCta}
                  </button>
                </div>
                <Board race={track.id} />
              </div>
            </div>
          )}

          <canvas className="ride-splat" ref={splatRef} aria-hidden="true" />
          <div className="ride-water" ref={waterRef} data-on="0" aria-hidden="true" />
          {guide && !crash && !afoot && (
            <div className="ride-guide" role="status" key={guide}>
              <b>{words.guide.steps[guide].title}</b>
              <span>{touch ? words.guide.steps[guide].touch : words.guide.steps[guide].keys}</span>
              <button
                type="button"
                className="ride-btn"
                onClick={() => {
                  guideRef.current?.skip();
                  setGuide(null);
                }}
              >
                {words.guide.skip}
              </button>
            </div>
          )}
          {foes.length > 0 && !friendly && isClimb && packNew ? <Stickers list={foes} floating /> : null}
          {foeTag && isDrag && !drag.result && (drag.phase === "count" || drag.phase === "run") ? (
            <div className="ride-foe">
              <span>{foeTag.name}</span>
              <GearScore score={foeTag.gear} mark={foeTag.mark} />
            </div>
          ) : null}
          {launched ? (
            <div className="ride-start" data-start={launched} role="status">
              <b>{words.burnout.starts[launched]}</b>
              <span>{words.burnout.told[launched]}</span>
            </div>
          ) : null}
          {toast && (
            <div className="ride-toast" role="status">
              {toast}
            </div>
          )}

          {isClimb && !climbed && !crash && !replay && !moving && moments.length ? <div className="ride-watch">{watch}</div> : null}
          {replay && moments.length ? (
            <ReplayBar
              moments={moments}
              state={replay}
              canSave={canSave}
              onPick={(i) => replayAsk({ play: i })}
              onView={(view) => replayAsk({ view })}
              onRate={(rate) => replayAsk({ rate })}
              onSave={() => replayAsk({ save: true })}
              onExit={() => replayAsk({ exit: true })}
            />
          ) : null}

          {consoleOpen && consoleOk ? (
            <RideConsole
              names={players.map((q) => (q.me ? "me" : q.name))}
              onRun={runCommand}
              onClose={() => {
                setConsoleOpen(false);
                rootRef.current?.focus({ preventScroll: true });
              }}
            />
          ) : null}
          {costs && costs !== "wait" && consoleOk ? <pre className="ride-costs">{costLines(costs)}</pre> : null}

          {fpsOn || costs ? <b className="ride-fps" ref={fpsRef} aria-hidden="true" /> : null}

          <div className="ride-rush" aria-hidden="true" />
          {(isCourse || inTown) && (
            <div className="ride-miss" role="alert" hidden ref={missRef}>
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path d="M24 5L41 25H31V43H17V25H7Z" />
              </svg>
              <span>
                <strong>{words.missed}</strong>
                <span>
                  {words.missedNote} <b ref={missFarRef} />
                </span>
              </span>
            </div>
          )}
          {isClimb && <div className="ride-lane-edge" aria-hidden="true" />}
          <div className="ride-wind" aria-hidden="true">
            {[-90, -60, -30, 0, 30, 60, 90, 120, 150, 180, 210, 240].map((a) => (
              <i key={a} style={{ "--a": `${a}deg` } as CSSProperties} />
            ))}
          </div>

          <details className="drawer ride-help">
            <summary>Controls</summary>
            <div className="ride-legend drawer-body">
              <span><kbd>W</kbd>/<kbd>↑</kbd> throttle</span>
              <span><kbd>S</kbd>/<kbd>↓</kbd>/<kbd>Space</kbd> brake</span>
              <span><kbd>A</kbd><kbd>D</kbd>/<kbd>←</kbd><kbd>→</kbd> steer</span>
              <span><kbd>W</kbd><kbd>W</kbd> hold: wheelie · brake lowers it</span>
              <span><kbd>S</kbd><kbd>S</kbd> hold while moving: stoppie · ease brake to set down</span>
              <span><kbd>A</kbd><kbd>A</kbd>/<kbd>D</kbd><kbd>D</kbd> hold: drag a peg · let go to stand up</span>
              <span>Brake + throttle at rest: burnout</span>
              <span>Hard leaned brake at speed: rear slides out · ease brake to recover</span>
              <span><kbd>P</kbd>/<kbd>Esc</kbd> pause · <kbd>C</kbd> camera · <kbd>M</kbd> map · <kbd>N</kbd> mute</span>
              <span><kbd>F</kbd> {words.foot.keyMount} · <kbd>Space</kbd> {words.foot.keyJump} · <kbd>T</kbd> {words.foot.keyRoad}</span>
              <span>{words.foot.keyLook}</span>
              <span>Scroll zoom · right-drag orbit</span>
              {!inTown ? (
                <span>
                  <kbd>R</kbd> {isDrag ? words.dragCta : isClimb ? (roam ? words.mountain.roam.restartKey : words.mountain.restartKey) : words.restartKey}
                </span>
              ) : null}
            </div>
          </details>

          <div className="ride-touch" data-size={settings.touch} aria-label="Touch controls">
            <div className="ride-touch-group ride-touch-steer">
              <button type="button" className="ride-touch-btn" aria-label="Steer left" {...hold("left")}>
                ◀
              </button>
              <button type="button" className="ride-touch-btn" aria-label="Steer right" {...hold("right")}>
                ▶
              </button>
            </div>
            <div className="ride-touch-group ride-touch-drive">
              {afoot ? (
                <button
                  type="button"
                  className="ride-touch-btn ride-touch-brake"
                  onContextMenu={(e) => e.preventDefault()}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    jumpRef.current = riseRef.current = true;
                  }}
                  onPointerUp={() => (riseRef.current = false)}
                  onPointerCancel={() => (riseRef.current = false)}
                  onPointerLeave={() => (riseRef.current = false)}
                >
                  {words.foot.jump}
                </button>
              ) : (
                <button type="button" className="ride-touch-btn ride-touch-brake" aria-label="Brake" {...hold("brake")}>
                  Brake
                </button>
              )}
              <button
                type="button"
                className="ride-touch-btn ride-touch-throttle"
                aria-label={afoot ? words.foot.run : "Throttle"}
                {...hold("throttle")}
              >
                {afoot ? words.foot.run : "Throttle"}
              </button>
            </div>
          </div>

          {spin ? (
            <JunkResult
              prize={spin.prize}
              owned={spin.prize !== null && holds(wallet.skins, spin.prize.id)}
              left={spin.left}
              odds={spin.odds}
              onSkip={() => spinRef.current?.skip()}
              onHurry={() => spinRef.current?.hurry()}
              onKeep={() => spin.prize && settle(spin.prize, true)}
              onSalvage={() => spin.prize && settle(spin.prize, false)}
              onAll={() => {
                claimHeld();
                queueRef.current = [];
                nextSpin();
              }}
            />
          ) : null}

          {mapOpen && (
            <div className="ride-pause ride-bigmap" role="dialog" aria-label={words.bigMap}>
              <canvas ref={bigMapRef} />
              <div className="ride-bigmap-bar">
                <span>
                  <i style={{ background: "#ffffff" }} />
                  {words.mapYou}
                </span>
                {inTown ? (
                  <>
                    <span>
                      <i className="is-ramp" style={{ background: "#3dffa2" }}>↑</i>
                      {words.mapOn}
                    </span>
                    <span>
                      <i className="is-ramp" style={{ background: "#ffb11f" }}>↓</i>
                      {words.mapOff}
                    </span>
                    <span>
                      <i style={{ background: "#7dff5a" }} />
                      {words.mapPart}
                    </span>
                    <span>
                      <i style={{ background: "#23e6ff" }} />
                      {words.mapJob}
                    </span>
                    <span>
                      <i style={{ background: "#b06cff" }} />
                      {words.mapTunnel}
                    </span>
                  </>
                ) : null}
                <button type="button" className="ride-btn ride-btn-go" autoFocus onClick={toggleMap}>
                  {words.mapClose}
                </button>
              </div>
            </div>
          )}
          {paused && !mapOpen && (
            <div className="ride-pause" role="group" aria-label="Ride paused">
              <div className="ride-pause-card">
                <h2>Paused</h2>
                <WorthBadge worth={rating} />
                <p>Your build is waiting. Resume the ride or go back to the build lab.</p>
                <div className="ride-pause-actions">
                  <button type="button" className="ride-btn ride-btn-go" onClick={() => setPause(false)}>
                    Resume ride
                  </button>
                  <button type="button" className="ride-btn ride-btn-exit" onClick={onExit}>
                    Exit to build
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
