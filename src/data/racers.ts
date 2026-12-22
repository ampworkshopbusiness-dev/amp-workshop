/**
 * The computer racers on the obstacle course, and the times they hold on the leaderboard.
 *
 * These are made-up game characters, not customers, and the board says so. `time` is the
 * lap in seconds they are listed with. The first five line up against the rider.
 */
export interface Racer {
  id: string;
  name: string;
  /** Lap time shown on the leaderboard, seconds. */
  time: number;
  /** Jersey and bike color, then helmet color. */
  color: number;
  helmet: number;
}

export const racers: Racer[] = [
  { id: "volt", name: "Volt", time: 109.84, color: 0xe03a2e, helmet: 0xf4f6f8 },
  { id: "mudslide", name: "Mudslide", time: 114.37, color: 0x2673e0, helmet: 0xf2b705 },
  { id: "ohm", name: "Big Ohm", time: 119.06, color: 0x1f9d55, helmet: 0x14181f },
  { id: "whoops", name: "Whoops Daisy", time: 124.52, color: 0xf08a1c, helmet: 0xf4f6f8 },
  { id: "flat", name: "Flat Tire Phil", time: 131.9, color: 0x8b46d6, helmet: 0xd9dde2 },
  { id: "torque", name: "Lady Torque", time: 116.71, color: 0xd6358b, helmet: 0xf4f6f8 },
  { id: "chain", name: "Chain Slap", time: 127.28, color: 0x18a7b5, helmet: 0x14181f },
  { id: "kick", name: "Kickstand Kev", time: 142.63, color: 0xc9b037, helmet: 0xe03a2e },
];
