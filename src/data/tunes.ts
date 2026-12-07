/**
 * The tuning lab's tune list: things a person physically changes to make a bike faster.
 *
 * Nothing here is a speed figure. Each tune carries the *input* it moves on the same
 * `SpeedSetup` the speed lab and the build lab already read, and the model works out what
 * that does to the bike. That is deliberate: a table of "+3 mph" claims is exactly what
 * every tuning forum post on the internet is, and this site does not print numbers it
 * cannot derive. If a tune's real effect is small, the lab says so and the number is small.
 *
 * Three tiers, and the file says which one each tune is in:
 *
 *   - arithmetic the model can prove (a 52T ring over a 16T cog is 44/52 of the reduction),
 *   - a published measurement (`crr` from a rolling-resistance test bench),
 *   - a part number copied from `builds.ts` (the volt ceiling, the winding range, the tire
 *     outer diameter), which is why the stock bike is a build-lab bike and not a new machine.
 *
 * `verdict` is what a technician would actually tell you about the tune, and `source` is
 * where the figure came from, so a reader can check it. All four string fields are ordinary
 * leaves in the content graph (`src/data/content.ts`), so the shop can reword them from a
 * phone without a rebuild.
 *
 * Left out on purpose, because a number would have to be invented for it: traction as a
 * top-speed limiter (grip caps launch, corners and braking - not a steady 30 mph), thermal
 * derating, field weakening, and any price. `speedModel.ts` already excludes the middle two
 * and says why; the third is the honest answer to "what about tire grip".
 */

/**
 * The bike being tuned, as a build-lab parts list rather than a new set of specs.
 *
 * A BBS02B on its own box, on the wheel the site calls the default, at the pack size the
 * listing ships: the configuration a customer is most likely to roll in with. `limiterMph`
 * comes from the controller's own entry (25), so the lab opens with the fact that most of
 * these are held back by a setting rather than by the machine.
 */
export const TUNE_STOCK = {
  motorId: "bafang-bbs02",
  controllerId: "bbs02-stock",
  wheelId: "w26",
  frameId: "fat-hardtail",
  suspId: "f80",
  effortId: "throttle",
  series: 13,
  ampHours: 12.8,
  cruiseMph: 20,
  weightLb: 205,
  budgetUsd: 1800,
};

/**
 * What a tune has to clear before the lab calls it a cost, and what a reader is aiming at.
 *
 * `tireRatingMph` and `classTopMph` are the two ceilings a tuning forum does not argue with:
 * the tire's own speed marking, and the assist cutoff the bike was sold to obey. `deadMph` is
 * this site's editorial choice rather than anyone's specification, and the gate in
 * `scripts/check-builds.mjs` re-derives the cards from these numbers rather than from the model.
 */
export const TUNE_LIMITS = {
  /** 50 km/h, the ECE-R75 marking Schwalbe prints on its speed-rated e-bike casings. */
  tireRatingMph: 31,
  /** US Class 3 assist cutoff, the highest of the three classes. */
  classTopMph: 28,
  /**
   * Less than this many mph is nothing a rider can feel, never mind measure.
   *
   * It decides when the "this bought you nothing" card appears, which is why it sits with the
   * part numbers rather than in the component: a tenth of a mph is a real figure on a phone
   * screen at a workbench, and the owner may decide it should be two tenths.
   */
  deadMph: 0.15,
};

/**
 * What a tune is for, in the currencies the lab keeps ledgers of.
 *
 * `ceiling` claims the top speed moves, `pull` claims the launch torque moves, `unlock`
 * claims only that a setting stops applying, and `feel` claims neither of the first two but
 * says the bike responds better - which is where weight and battery current actually land on
 * a mid-drive that is already against its voltage ceiling. The gate proves each claim by
 * applying the tune alone, which is how a chip that says "top speed" and quietly buys nothing
 * gets caught, and how `feel` earns its place instead of hiding inside "pull".
 */
export type TuneBuys = "ceiling" | "pull" | "unlock" | "feel" | "both";

export interface Tune {
  /** Stable key: the reader's selection is stored under it, so it is never renamed from a browser. */
  id: string;
  /** The chip. A part name, not a promise. */
  label: string;
  /** The physical action, in the words you would use at the bench. */
  does: string;
  /** The caveat a technician repeats, including the ones that make the tune a bad idea. */
  verdict: string;
  /** Where the figure came from, so a reader can look it up. */
  source: string;
  buys: TuneBuys;
  /** Multiplied onto the stock value. Use for anything that scales with a part dimension. */
  mult?: Partial<Record<"ratio" | "kv" | "crr" | "cda" | "weightLb", number>>;
  /** Replaces the stock value. Use for a listed part, a listed pack size, or a setting. */
  set?: Partial<
    Record<"batteryAmps" | "phaseAmps" | "limiterMph" | "cellsSeries" | "tireDiameterIn" | "crr" | "cda" | "weightLb", number>
  >;
}

export const TUNES: Tune[] = [
  {
    id: "limiter",
    label: "Limiter off",
    does: "Reprogram the controller's speed cut with the cable and the laptop, or have a shop do it in ten minutes.",
    verdict:
      "This changes a setting, not a machine. The bike was already able to do the number on the right - the map was refusing to ask for it.",
    source: "The controller's own entry in the parts table ships a 25 mph cut.",
    buys: "unlock",
    set: { limiterMph: 0 },
  },
  {
    id: "chainring",
    label: "52T chainring",
    does: "Swap the 44T ring at the crank for a 52T, keeping the 16T cog. Taller gear, same motor.",
    verdict:
      "The classic trade and the one worth understanding first: the wheel turns more per motor rev, so the rpm ceiling lands at a higher road speed and every newton-metre at the wheel gets cheaper. Hills and a loaded rack are where you find out what you sold.",
    source: "Ratio is arithmetic: 44/52 of the old reduction. Forum practice on BBS02/BBSHD drivetrains.",
    buys: "ceiling",
    mult: { ratio: 44 / 52 },
  },
  {
    id: "wheel",
    label: "27.5-inch wheel",
    does: "Rebuild onto a bigger wheel, or fit the larger tire the frame clears. Reset the diameter in the display afterwards.",
    verdict:
      "Wheel size is gearing you can roll. It also moves the speedometer, and it is the one tune here that can fail physically rather than mathematically: check the frame and the fender before ordering a rim.",
    source: "Outer diameter and clearance come from the parts table (27.4in inflated, frame clears 26.6in).",
    buys: "ceiling",
    set: { tireDiameterIn: 27.4 },
  },
  {
    id: "pack",
    label: "13S to 14S",
    does: "A 52V pack instead of a 48V one, or a builder's pack wound one cell group taller.",
    verdict:
      "Volts are the rpm ceiling, so this is the tune that actually moves the top speed. It is also the one that kills controllers: the box, the board and every light on the bike now see 58.8V at a full charge.",
    source: "4.2V per cell at full charge against the controller's 55V rating; 14S is a listed size in the pack ladder.",
    buys: "ceiling",
    set: { cellsSeries: 14 },
  },
  {
    id: "battery-amps",
    label: "45A from the pack",
    does: "A controller that asks the battery for more, and a pack whose cells and board can give it.",
    verdict:
      "Current is the ceiling on power, not on rpm. If the bike was already at its voltage limit, this buys acceleration and heat and very few mph - which is the single most common thing a tuned bike's owner is wrong about.",
    source: "30A to 45A is the step between two controllers already listed in the parts table.",
    buys: "feel",
    set: { batteryAmps: 45 },
  },
  {
    id: "phase-amps",
    label: "80A at the phases",
    does: "Raise the winding current limit, or fit a box with more copper behind it.",
    verdict:
      "This is launch torque, and it is the one figure that makes a bike feel different at a traffic light without changing what it can do on a straight road. The motor's own heat is the bill.",
    source: "45A to 80A, the spread between the listed boxes. Torque per amp is unchanged - a winding does not get stronger, it gets more current.",
    buys: "pull",
    set: { phaseAmps: 80 },
  },
  {
    id: "pressure",
    label: "Air up to 75 psi",
    does: "The same casing, much harder, on a smooth-surface tire rather than a knobby one.",
    verdict:
      "Rolling resistance is real and measured, and it is a range tune masquerading as a speed tune: most of what you gain comes back as distance, not as top speed. What you give up is the contact patch, which is the only grip the bike has.",
    source: "Bench measurement on a Schwalbe Marathon Plus: CRR 0.0110 at 30 psi against 0.0071 at 75 psi.",
    buys: "ceiling",
    set: { crr: 0.0071 },
  },
  {
    id: "tuck",
    label: "Bar ends, tucked",
    does: "Move the rider, not the bike: drop the torso and the arms out of the wind.",
    verdict:
      "Air is the only force that grows faster than the speed it resists, so at the top of the range this is the cheapest mph on the list. It is also the least useful one, because it stops working the moment you sit up.",
    source: "Drag area from the speed lab's own posture choices: 0.55m² upright, 0.46m² leaning in.",
    buys: "ceiling",
    set: { cda: 0.46 },
  },
  {
    id: "lighter",
    label: "Strip 25 pounds",
    does: "Rack, cage, mudguard, phone mount, a lighter pack case. The stuff that is on the bike because it was in the box.",
    verdict:
      "Weight is the tune everybody asks about and the one that barely moves the speedometer, because on flat ground at speed the bike is fighting air, not gravity. Where it pays is hills and stopping distance.",
    source: "205lb to 180lb total, rider and machine, inside the model's own weight range.",
    buys: "feel",
    set: { weightLb: 180 },
  },
];
