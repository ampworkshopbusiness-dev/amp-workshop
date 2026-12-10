import type { FrameBody } from "../../data/types";

/**
 * The numbers the build lab's drawing is made from.
 *
 * A scene normally takes a `fault` string and nothing else. This one is the live bike,
 * so it takes the picked dimensions instead - and every value in it comes from
 * `planBuild`, which means the drawing cannot disagree with the arithmetic.
 */
export interface BuildRigSpec {
  /** Which silhouette to draw, taken from the frame that was picked. */
  body: FrameBody;
  /** Inflated tire diameter, inches - sets both the wheel size and where the ground is. */
  tireDiameterIn: number;
  /** Front tire diameter, inches - for e-motos with different front/rear wheel sizes. */
  frontTireDiameterIn?: number;
  wattHours: number;
  volts: number;
  motorWatts: number;
  /**
   * Which motor the drawing shows. A hub motor is the wheel - it is drawn as the
   * glowing circle on the rear axle. A mid-drive is a motor at the bottom bracket or
   * swingarm pivot driving the rear wheel through a chain, so the axle keeps a plain
   * sprocket and the glow moves to where the motor actually sits.
   */
  motorKind?: "hub" | "mid";
  travelMm: number;
  rearTravelMm: number;
  /** Whether the frame has a rear triangle to put a shock in. */
  rearShock: boolean;
  /** The picked controller's battery-side current rating, in amps. Only the
   *  build-rig reads it: the controller box in the drawing grows with it. */
  controllerAmps?: number;
  /** Mod lab values: visual changes for hypothetical mods. */
  shunt?: number;
  cooling?: number;
  aero?: number;
  field?: number;
  /**
   * How hard the wheels are turning, 0-100, for the throttle sticker only.
   *
   * Left unset everywhere else, because the labs' bike is a picture of a build rather than a
   * thing being ridden: its wheels always roll, and field weakening merely speeds them up. The
   * sticker is driven by a grip the reader is holding, so zero has to mean parked.
   */
  spin?: number;
  batteryCooling?: number;
  drivetrain?: number;
  /** Weight reduction: visually strips parts from the bike. */
  weight?: number;
  /**
   * Final-drive tooth counts. Both cogs are drawn at the same millimetres per tooth, so
   * the picture shows the ratio rather than a generic chain: a 44T rear with a 14T front
   * is a little wheel dragging a big one.
   */
  sprocketTeeth?: number;
  chainringTeeth?: number;
}

export interface SceneProps {
  /** Scene-specific highlight: e.g. "weak-group", "hot", "hall", "gear-wear". */
  fault?: string;
  label: string;
  /** Start with the control strip collapsed. */
  compact?: boolean;
  /** Only `build-rig` reads this; every other scene ignores it. */
  rig?: BuildRigSpec;
  /**
   * Only `build-rig` reads this: drop the sun, the clouds and the scrolling trees, and crop the
   * frame to the bike. The sticker draws at 182px wide, where a row of trees is mush and the
   * machine is the whole point.
   *
   * Named apart from `Scene`'s own `bare`, which means "no panel chrome" and is not the same ask.
   */
  noScenery?: boolean;
  /** Motor kind for the tuning lab: hub motors grow the wheel, mid-drives shift the sprocket. */
  motorKind?: "hub-dd" | "hub-geared" | "mid";
  /** Sprocket ratio for the tuning lab - scales the outer ring radius. Only mid-drives use this. */
  sprocketRatio?: number;
  /** Tire texture for the tuning lab - changes the wheel's visual tread pattern. */
  tireTexture?: string;
  /** Tire diameter in inches for the tuning lab - scales the wheel size. */
  tireDiameterIn?: number;
  /** Battery amps for thermal visualization - higher amps = more heat glow. */
  batteryAmps?: number;
  /** Phase amps for thermal visualization - higher amps = more heat on motor/sprocket. */
  phaseAmps?: number;
  /** Weight for suspension compression visualization. */
  weightLb?: number;
  /** Speed in mph for the tune lab speedometer display. */
  speedMph?: number;
}
