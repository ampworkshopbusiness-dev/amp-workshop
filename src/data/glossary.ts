/**
 * Plain-English definitions for the workshop words this content cannot avoid.
 *
 * The rule for adding a term: it has to be one a rider would genuinely not know,
 * not one they'd resent being explained. "Rotor" stays; "voltage" stays. Each
 * definition is one sentence, written the way you'd say it to someone standing at
 * the bike - and it must not use a second term that itself needs defining.
 */
export interface GlossEntry {
  /** Shown in the bubble. */
  means: string;
  /**
   * Only annotate when the phrase appears in this context. Some words ("bleed",
   * "keyed") are ordinary words in another trade, so they need a nearby hint
   * before they're treated as jargon.
   */
  requires?: RegExp;
}

export const GLOSSARY: Record<string, GlossEntry> = {
  ohm: {
    means: "the unit for how much a wire or connection resists current - the higher the ohms, the more voltage is lost as heat",
  },
  ohms: {
    means: "the unit for how much a wire or connection resists current - the higher the ohms, the more voltage is lost as heat",
  },
  Ah: {
    means: "amp-hours: a battery's capacity, so a 13Ah pack can deliver about 13 amps for an hour when new",
  },
  "amp-hour": {
    means: "a unit of battery capacity - one amp-hour is roughly an hour of one amp of current",
  },
  "cell group": {
    means: "a set of cells wired side by side inside the pack that the management board watches as one unit",
  },
  sprag: {
    means: "a tiny wedge-shaped roller inside a one-way clutch that locks in one direction and slips in the other",
  },
  pawl: {
    means: "a small hinged tooth that catches in one direction and skips in the other, letting a gear clutch freewheel",
  },
  bushing: {
    means: "a plain sleeve bearing - no rolling balls, just a hard surface that a shaft turns against",
  },
  bushings: {
    means: "plain sleeve bearings - no rolling balls, just hard surfaces that a shaft turns against",
  },
  grommet: {
    means: "a soft rubber ring that a wire passes through so the frame's sharp edge cannot cut its insulation",
  },
  preload: {
    means: "the squeeze already built into a spring or bearing before the bike's weight arrives",
    requires: /(fork|shock|spring|suspension|bearing)/i,
  },
  "heat shrink": {
    means: "a tube that shrinks tight when warmed, used to insulate and hold a soldered joint",
  },
  BMS: {
    means: "the small board inside a battery that watches its cells and cuts power to protect them",
  },
  "management board": {
    means: "the small board inside a battery that watches its cells and cuts power to protect them",
  },
  "internal resistance": {
    means: "how much a battery fights its own current - the higher it is, the more voltage drops away when you ask for power",
  },
  cutoff: {
    means: "the voltage the controller decides is 'empty' and stops pulling power at, whether the battery is empty or not",
  },
  sag: {
    means: "voltage falling while current is flowing, then bouncing back when you stop loading the battery",
  },
  "parallel group": {
    means: "a set of cells wired side by side inside a battery to add capacity - if one drops out you lose a chunk of power, not the whole pack",
  },
  thermistor: {
    means: "a temperature sensor; the battery uses it to decide when to slow down or shut off",
  },
  "open circuit": {
    means: "a wire path that is broken somewhere, so no current can flow at all",
  },
  continuity: {
    means: "a test for whether a wire path is unbroken - the meter beeps when electricity can get through",
  },
  multimeter: {
    means: "a handheld meter that measures voltage, current and whether a wire is broken",
  },
  "dielectric grease": {
    means: "a non-conducting jelly that keeps water out of a connector without stopping the signal",
  },
  "contact cleaner": {
    means: "a fast-evaporating spray that dissolves dirt inside electrical connectors and leaves nothing conductive behind",
  },
  "strain relief": {
    means: "the clamp or loop that takes the pulling force off a wire so the joint isn't the thing holding it",
  },
  phase: {
    means: "one of the three heavy wires that feed the motor; the controller energises them in turn to make it spin",
    requires: /(lead|wire|current|pair|connector|motor|controller)/i,
  },
  stator: {
    means: "the fixed half of the motor, with the copper coils, that the spinning half turns around",
  },
  windings: {
    means: "the coils of copper wire inside a motor that the controller energises to make it pull",
  },
  planetary: {
    means: "a gear-inside-a-gear arrangement that trades the motor's spin for pulling force inside the hub",
    requires: /(gear|set|stage)/i,
  },
  "sine wave": {
    means: "the smooth shape of motor power delivered gently, rather than in rough steps",
  },
  "mid-drive": {
    means: "a motor mounted at the pedals that drives the chain instead of the wheel, so it gets to use the bike's gears",
  },
  crimp: {    means: "a connection made by squeezing a metal sleeve onto a wire, not by soldering it",
  },
  "cold solder joint": {
    means: "a solder connection that looks finished but never truly bonded, so it comes and goes with vibration",
  },
  loom: {
    means: "a bundle of wires wrapped together as one cable",
  },
  chafe: {
    means: "a wire worn through by rubbing against something, usually the frame or a bolt",
  },
  pinout: {
    means: "which wire goes into which hole in a connector - get it wrong and the right signal lands on the wrong pin",
  },
  keyed: {
    means: "shaped so a plug only fits one socket, in one direction",
    requires: /plug|socket|connector|header|pin/i,
  },
  capacitor: {
    means: "a part that stores electrical charge and can still shock you after the battery is unplugged",
  },
  FOC: {
    means: "field-oriented control - a smooth way of driving the motor that replaces the older hard switching, and needs the sensor wiring to be right",
  },
  commutate: {
    means: "switch the motor's coils in the correct order as it turns, which is what makes it spin instead of buzzing",
  },
  sensorless: {
    means: "the controller guessing where the motor is instead of reading it from sensors",
  },
  hall: {
    means: "one of three small sensors in the motor that tell the controller exactly how far round it has turned",
    requires: /sensor|wire|connect|plug|signal|motor|board|phase|lead/i,
  },
  "phase current": {
    means: "the limit on how much power the controller pushes through the motor's windings - this is the one that sets pulling force from a standstill",
  },
  "battery current": {
    means: "the limit on how much the controller may take from the battery - this is the one that sets total power and range",
  },
  KV: {
    means: "how fast a motor spins for every volt it gets, with nothing holding it back - the number that decides top speed far more than wattage does",
  },
  "back-EMF": {
    means: "the voltage a spinning motor makes by itself, which pushes back against the battery - the faster it turns, the less the pack can add",
  },
  "power stage": {
    means: "the group of switches in the controller that actually carry the heavy current to the motor",
  },
  MOSFET: {
    means: "the type of switch the controller uses to pass heavy current; when one fails it usually fails permanently conducting",
  },
  "output device": {
    means: "one of the heavy current switches in the controller that feed the motor",
  },
  derating: {
    means: "the controller easing off on purpose to stop itself overheating, which feels like losing power",
  },
  cadence: {
    means: "the sensor that counts how fast you are pedaling, so the motor knows when to help",
  },
  PAS: {
    means: "Pedal assist: the motor helps while you pedal.",
  },
  "hub motor": {
    means: "a motor built into the middle of the wheel, so it turns the wheel directly with no chain",
  },
  controller: {
    means: "the box that decides how much power the battery sends to the motor, based on what you ask the throttle or pedals for",
  },
  torque: {
    means: "pulling force - how hard the motor can twist the wheel, which matters most from a stop and up a hill",
  },
  "watt-hour": {
    means: "a unit of battery energy - one watt-hour is one watt used for one hour, so a 500Wh pack can run a 500W load for about an hour",
  },
  Wh: {
    means: "watt-hours: a unit of battery energy - 500Wh can run a 500W load for about an hour",
  },
  "torque arm": {
    means: "a bracket that stops a powerful hub motor from twisting itself out of the frame dropouts",
  },
  caliper: {
    means: "the clamp that squeezes the brake pads onto the disc",
  },
  rotor: {
    means: "the metal disc the brake pads grip, fixed to the wheel",
  },
  runout: {
    means: "how far a disc wobbles from side to side as it spins - a bent disc rubs once per turn",
  },
  bleed: {
    means: "pushing fresh fluid through a hydraulic brake line to get the air out",
    requires: /brake|fluid|hydraulic|lever|pad|line/i,
  },
  cassette: {
    means: "the stack of gears on the rear wheel that the chain runs across",
  },
  intermittent: {
    means: "coming and going at random rather than being reliably broken - the hardest kind of fault to find",
  },
  "at rest": {
    means: "measured with the bike switched off and nothing drawing current, after it has sat for a few minutes",
  },
  nominal: {
    means: "the label number, like a 48V pack, rather than what a meter actually reads at that moment",
  },
  "balance lead": {
    means: "the thin wire that taps each cell group inside a battery so the management board can read them separately",
  },
  "balance leads": {
    means: "the thin wires that tap each cell group inside a battery so the management board can read them separately",
  },
  "hard discharge": {
    means: "pulling a lot of current at once, like a steep climb, rather than trundling along",
  },
  dropout: {
    means: "the slot in the frame that the wheel axle clamps into",
    requires: /axle|wheel|frame|hub|torque|seated|home|square/i,
  },
  dropouts: {
    means: "the slots in the frame that the wheel axle clamps into",
    requires: /axle|wheel|frame|hub|torque|seated|home|square/i,
  },
  freewheel: {
    means: "the ratchet in the gears that lets the wheel spin forward freely while the pedals rest",
  },
  bedded: {
    means: "worn in, just enough that the pad and the disc have settled against each other",
  },
  clotted: {
    means: "old brake fluid that has thickened into sludge and can no longer flow",
  },
  reseat: {
    means: "unplug a connector and push it back in firmly, to break up any film on the contacts",
  },
  "thru-axle": {
    means: "a hollow axle that screws through the frame and the wheel hub, clamping them together",
  },
  "quick-release": {
    means: "the lever-and-skewer setup that holds a wheel in without tools",
  },
};
