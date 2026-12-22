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
  /** Paint on its bike. The rest of the build is in npcBuilds.ts. */
  color: number;
}

export const racers: Racer[] = [
  { id: "volt", name: "Volt", time: 109.84, color: 0xe03a2e },
  { id: "mudslide", name: "Mudslide", time: 114.37, color: 0x2673e0 },
  { id: "ohm", name: "Big Ohm", time: 119.06, color: 0x1f9d55 },
  { id: "whoops", name: "Whoops Daisy", time: 124.52, color: 0xf08a1c },
  { id: "flat", name: "Flat Tire Phil", time: 131.9, color: 0x8b46d6 },
  { id: "torque", name: "Lady Torque", time: 116.71, color: 0xd6358b },
  { id: "chain", name: "Chain Slap", time: 127.28, color: 0x18a7b5 },
  { id: "kick", name: "Kickstand Kev", time: 142.63, color: 0xc9b037 },
];
