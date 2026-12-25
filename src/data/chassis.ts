/**
 * The frames a build can sit on. All five are the same bike, stretched, braced or cut down.
 *
 * What each one does is a ride-game setting, not a measured figure for any real frame: every
 * number multiplies the midsize one. Coin prices are in `src/config/coins.ts`.
 */
export interface ChassisRide {
  /** Top speed and pull. */
  top: number;
  pull: number;
  brake: number;
  /** Speed and pull on dirt, sand and grass, on top of the above. */
  dirt: number;
  /** How far it leans, and how fast it comes round. */
  lean: number;
  turn: number;
  /** Tire grip before it slides. A steadier frame keeps more. */
  steady: number;
  /** Hardest landing it survives, and share of a landing's speed loss it soaks up (added). */
  landing: number;
  soak: number;
  /** How quickly a wheelie tips away from the balance point. Lower is easier to hold. */
  tippy: number;
  /** How hard a double tap throws the front up. */
  kick: number;
  /** How readily the back lifts in a hard stop. */
  stoppie: number;
  /** Hits it shrugs off before it goes down. */
  tough: number;
}
export type ChassisId = "mid" | "heavy" | "light" | "long" | "short";
export interface Chassis {
  id: ChassisId;
  label: string;
  note: string;
  good: string;
  weak: string;
  ride: ChassisRide;
}

export const chassisList: Chassis[] = [
  {
    id: "mid", label: "Midsize", note: "The frame every build starts on.", good: "Balanced everywhere", weak: "Nothing stands out",
    ride: { top: 1, pull: 1, brake: 1, dirt: 1, lean: 1, turn: 1, steady: 1, landing: 1, soak: 0, tippy: 1, kick: 1, stoppie: 1, tough: 1 },
  },
  {
    id: "heavy", label: "Heavy", note: "Thick spars, a full cradle and crash bars. Made for the dirt race.", good: "Speed on dirt, jumps, long wheelies, taking hits", weak: "Speed on pavement, braking, leaning",
    ride: { top: 0.93, pull: 0.94, brake: 0.86, dirt: 1.13, lean: 0.88, turn: 0.93, steady: 1.04, landing: 1.3, soak: 0.2, tippy: 0.62, kick: 1, stoppie: 0.75, tough: 1.5 },
  },
  {
    id: "light", label: "Light", note: "Drilled spars, a bare tail and no side panels. Made for the circuit.", good: "Leaning, turning, top speed", weak: "Dirt, hard landings, hits, holding wheelies",
    ride: { top: 1.05, pull: 1.07, brake: 1.04, dirt: 0.94, lean: 1.08, turn: 1.1, steady: 1, landing: 0.84, soak: -0.1, tippy: 1.4, kick: 1.08, stoppie: 1.1, tough: 0.72 },
  },
  {
    id: "long", label: "Long", note: "A stretched, braced swingarm and a low belly. Made for the drag strip.", good: "Launches, high-speed grip", weak: "Tight turns, getting the front up",
    ride: { top: 1.06, pull: 1.1, brake: 1.04, dirt: 0.92, lean: 0.94, turn: 0.8, steady: 1.08, landing: 1, soak: 0.05, tippy: 0.9, kick: 0.78, stoppie: 0.6, tough: 1.1 },
  },
  {
    id: "short", label: "Short", note: "A short back end, tall bars and stunt pegs on both axles.", good: "Quick turns, wheelies, stoppies", weak: "Top speed, high-speed grip",
    ride: { top: 0.95, pull: 1, brake: 0.98, dirt: 1.04, lean: 1, turn: 1.16, steady: 0.93, landing: 0.96, soak: 0, tippy: 0.78, kick: 1.15, stoppie: 1.15, tough: 1 },
  },
];
/** Id of a frame in the wallet. */
export const chassisItem = (id: string) => (id === "mid" ? "" : `frame-${id}`);
export const chassisOf = (id: unknown): Chassis => chassisList.find((c) => c.id === id) ?? chassisList[0];
