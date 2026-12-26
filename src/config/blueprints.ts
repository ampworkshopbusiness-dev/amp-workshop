/** What blueprints pay and cost. The page shows exactly these numbers. */
export const EARN = { road: 2, laps: 1, drag: 1, streak: 3, badge: 2, boss: 3 } as const;
/** Most that repeat rides (road, laps, drag) can pay in a day. The boss, streaks and badges come on top. */
export const DAY_CAP = 5;
export const LONG_RACE = 5;
export const DRAG_GEAR = 4000;
/** One blueprint per this many coins of a part's value, so better parts take more. */
export const PRINT_COINS = 250;
/** Share of a part's value it costs in coins to put together. */
export const BUILD_FEE = 0.1;
/** Where a boss can race, and where it waits every day. */
export type BossMap = "circuit" | "drag" | "course";
export const BOSS_MAP: BossMap = "circuit";
