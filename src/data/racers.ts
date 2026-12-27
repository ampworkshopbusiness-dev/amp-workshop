/**
 * The made-up riders on both leaderboards: lap times for the dirt race, net worth for the rankings.
 *
 * None of them is a customer or a real account, and both boards say so. `time` is a lap in
 * seconds, `worth` a garage in coins (see config/rating.ts), highest first. The quickest lap is about what
 * the strongest mythic parts can do (scripts/ride/check_course.ts rides the track), so no time is out of reach.
 */
export interface Racer {
  name: string;
  time: number;
  worth: number;
}

const known: Racer[] = [
  { name: "xShadowFang", time: 48.21, worth: 1284500 },
  { name: "GhostPepper99", time: 52.64, worth: 412300 },
  { name: "FrostByte_", time: 57.18, worth: 186900 },
  { name: "NoScopeNina", time: 123.48, worth: 131750 },
  { name: "SilentReaper7", time: 121.24, worth: 88400 },
  { name: "ItzKairo", time: 118.68, worth: 71250 },
  { name: "toxic_waffle", time: 66.40, worth: 64800 },
  { name: "NightOwl404", time: 112.91, worth: 52900 },
  { name: "LootGoblinX", time: 124.93, worth: 47100 },
  { name: "PixelPanda", time: 78.26, worth: 38650 },
  { name: "Vortexx", time: 119.95, worth: 31900 },
  { name: "arcticfox_x", time: 134.56, worth: 27400 },
  { name: "lagspike22", time: 114.78, worth: 24150 },
  { name: "CrimsonAce", time: 147.31, worth: 19800 },
  { name: "potato_aim", time: 131.86, worth: 17250 },
  { name: "DarkMatter_", time: 125.91, worth: 14600 },
  { name: "zer0chill", time: 137.33, worth: 12900 },
  { name: "MochiTheCat", time: 142.57, worth: 11350 },
  { name: "RageQuitRicky", time: 140.22, worth: 10400 },
  { name: "BlazeStorm21", time: 153.99, worth: 9650 },
  { name: "afk_andy", time: 128.03, worth: 8720 },
  { name: "PhantomKoi", time: 133.40, worth: 7980 },
  { name: "StormBreaker_x", time: 162.20, worth: 7140 },
  { name: "sleepyraccoon", time: 143.61, worth: 6390 },
  { name: "QuickScopez", time: 129.65, worth: 5870 },
  { name: "EZclapEthan", time: 166.19, worth: 5210 },
  { name: "IronDuckling", time: 168.85, worth: 4680 },
  { name: "cozyghost_", time: 146.00, worth: 4150 },
  { name: "HeadshotHank", time: 137.95, worth: 3720 },
  { name: "Nova_Strike", time: 156.43, worth: 3290 },
  { name: "L33tLlama", time: 160.27, worth: 2870 },
  { name: "MidnightRogue", time: 157.68, worth: 2460 },
  { name: "BubbleTeaBoss", time: 172.62, worth: 2130 },
  { name: "respawn_rae", time: 150.15, worth: 1840 },
  { name: "TitanSlayer08", time: 181.60, worth: 1520 },
  { name: "its_just_ty", time: 152.27, worth: 1310 },
  { name: "Glitchyyy", time: 164.26, worth: 1090 },
  { name: "ShadowNoodle", time: 171.13, worth: 940 },
  { name: "campfire_kid", time: 187.80, worth: 865 },
  { name: "OneTapTony", time: 186.30, worth: 790 },
  { name: "waffleknight", time: 176.38, worth: 705 },
  { name: "SaltySamurai", time: 175.05, worth: 640 },
  { name: "CtrlAltDefeat", time: 184.31, worth: 560 },
  { name: "LilDragon_", time: 194.25, worth: 480 },
  { name: "BananaSniper", time: 179.47, worth: 410 },
  { name: "NotABot_47", time: 190.20, worth: 335 },
  { name: "MysticMango", time: 197.17, worth: 270 },
  { name: "brokencontroller", time: 192.87, worth: 190 },
  { name: "SirLagsALot", time: 203.58, worth: 140 },
  { name: "GG_Gabby", time: 199.07, worth: 85 },
  { name: "noobmaster_jr", time: 206.92, worth: 60 },
  { name: "Player_8841", time: 201.32, worth: 25 },
];

/** A hundred more, whose numbers are worked out from where they come in this list. */
const more = (
  "AceOfSpudz AfkInSpace AlmondMilkd angrytoaster AquaPhantom astro_benny BackspaceBen BagelBandit BeanWizard BigTimeLag bl1zzardbri BlinkTwiceBro " +
  "blueberry_kai BoomerangBo bot_whisperer BrainLagBrady ByteMeBella CactusJuiced captain_nap CerealKillah ChaosNugget chilltoadd CloudNineCam " +
  "CouchCommander cr1tical_miss CrumbCollector CyberSloth DawnBreaker_ derpy_dolphin DinoNuggies4 DizzyComet DoubleTapDre DuskWalker77 EchoFalcon " +
  "EggrollElite ElectricMoth_ FinalBossFinn FluffyMenace fr0stbitten_ FunkyFerret GalaxyBrainGus GhostedAgain GravyTrain88 grumpy_gecko HadesHotline " +
  "HexedHollow HyperNovaH icedlattelexi InfiniteIzzy JadeViper_ jellybean_jin JoltCrow KarmaKraken KiwiKnockout lazylemur_ LobbyLegendLee LowPingLuna " +
  "LunarLynx_ MagicMuffin maple_mayhem MeteorMax MilkshakeMel MuteCityMo NachoAverage NeonNarwhal ninja_nugget NullPointerNat OctoPunch oops_all_crits " +
  "OverTimeOz PancakePilot ParadoxPaz pickle_rickety PlasmaPug PogoPenguin QuantumQuokka QuietStorm_ RainbowRiot RetroRaptor RocketRamen RogueBiscuit " +
  "sadtrombone SirNapsALot SkyboundSol SnackAttackz SonicSnail SourPatchSam SpicyRamenz StaticShade sudden_lee_afk SushiSamuri TacoTornado ThunderBunn " +
  "tiltedtoby TurboTurnip UltraVioletV VelvetViper WanderingWok WiFiWarlock YetiSpaghetti"
).split(" ");
/** The upper ranks: Pro, Legend and a few Icons. */
const high = (
  "KingKoopaKev VoidWalkerZ OmegaOtter SaffronStrike Hyperion_X ApexArmadillo DrDoomscroll NitroNebula CelestialCid MidasTouchd TheRealGoldie " +
  "BaronVonByte ObsidianOwl zenith_zoe DiamondHandsDan LordOfTheLoot CaptainCrit EmperorPenguino VaultHunterVee xX_Zephyr_Xx PrestigePat BigBrainBea " +
  "TripleKillTrish DragonBoba SovereignSky lunchbox_legend KrakenKween AtomicAlpaca GrandmasterGabe CoinflipCarl NeverMissMika RiftRaider_ " +
  "SilverSurge7 ImmortalIvy TurboTanuki QueenOfClutch PhoenixDown_ grindset_greg WarpDriveWes SneakyBiscotti FeverDreamz OneMoreGameOmar BossRushBri " +
  "MaxedOutMax ElixirElena StarlitStag HighRollerHugo LegendaryLint CosmicCactus sweatlord_sam HoloHamster PlatinumPlum NoSleepNoor RiskyRamenRon " +
  "SpeedrunSuki CritterCrusher DuchessDamage TopFragTheo ChromaChameleon endgame_eddie"
).split(" ");
const spread = (i: number, by: number) => (i * by) % 1;
/** Everyone, highest net worth first. */
export const racers: Racer[] = [
  ...known,
  ...more.map((name, i) => {
    const up = spread(i + 1, 0.6180339887);
    return { name, worth: Math.round(30 * 2600 ** up), time: Math.round((214 - 78 * up + 24 * (spread(i + 1, 0.7548776662) - 0.5)) * 100) / 100 };
  }),
  ...high.map((name, i) => {
    /* 1 for the richest: ten Icons, twenty Legends, thirty Pros. */
    const up = 1 - (i + spread(i + 1, 0.6180339887)) / high.length;
    return { name, worth: Math.round(105000 * 10 ** (2.35 * up ** 1.15)), time: Math.round((61 + 70 * spread(i + 1, 0.7548776662) * (1.25 - up / 2)) * 100) / 100 };
  }),
].sort((a, b) => b.worth - a.worth);

/** The quickest five on the circuit. Everyone else is worked out from their dirt time, and just as made up. */
const CIRCUIT_ACES: Record<string, number> = { Vortexx: 62.37, NightOwl404: 66.08, CrimsonAce: 71.91, IronDuckling: 78.44, MochiTheCat: 88.15 };
/** How much longer a lap of the other two takes, from riding them all in scripts/ride/check_course.ts. */
const LAP_OF = { circuit: 1, serpent: 1.06, needle: 1.15 };
export const circuitLap = (r: Racer, on: keyof typeof LAP_OF = "circuit"): number => Math.round(LAP_OF[on] * 100 * (CIRCUIT_ACES[r.name] ?? (r.time < 100 ? 72 + (r.time - 48) * 0.5 : 98 + (r.time - 100) * 0.55))) / 100;

/** Paint for the five bikes that line up in the dirt race. */
export const RACE_PAINT = [0xe03a2e, 0x2673e0, 0x1f9d55, 0xf08a1c, 0x8b46d6, 0xe9c81f];
