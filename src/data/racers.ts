/**
 * The made-up riders on both leaderboards: lap times for the dirt race, net worth for the rankings.
 *
 * None of them is a customer or a real account, and both boards say so. `time` is a lap in
 * seconds, `worth` a garage in coins (see config/rating.ts), highest first.
 */
export interface Racer {
  name: string;
  time: number;
  worth: number;
}

export const racers: Racer[] = [
  { name: "voltvandal", time: 115.71, worth: 1284500 },
  { name: "slowgrin_sam", time: 116.89, worth: 412300 },
  { name: "kneedown.jules", time: 109.84, worth: 186900 },
  { name: "mikey_torque", time: 123.48, worth: 131750 },
  { name: "n0brakes_nate", time: 121.24, worth: 88400 },
  { name: "dustbowl.dani", time: 118.68, worth: 71250 },
  { name: "wattsupdoc", time: 110.63, worth: 64800 },
  { name: "ridgeline_rae", time: 112.91, worth: 52900 },
  { name: "chainlube", time: 124.93, worth: 47100 },
  { name: "priya.rides", time: 111.60, worth: 38650 },
  { name: "coldsolder", time: 119.95, worth: 31900 },
  { name: "late_apex_leo", time: 134.56, worth: 27400 },
  { name: "40ampfuse", time: 114.78, worth: 24150 },
  { name: "marcobikes88", time: 147.31, worth: 19800 },
  { name: "sj_nightrider", time: 131.86, worth: 17250 },
  { name: "gravelgremlin", time: 125.91, worth: 14600 },
  { name: "tessa_onthrottle", time: 137.33, worth: 12900 },
  { name: "bermsniper", time: 142.57, worth: 11350 },
  { name: "loose_spokes", time: 140.22, worth: 10400 },
  { name: "kev.wrenches", time: 153.99, worth: 9650 },
  { name: "halfcharged", time: 128.03, worth: 8720 },
  { name: "omw_in5", time: 133.40, worth: 7980 },
  { name: "zincplated", time: 162.20, worth: 7140 },
  { name: "hannah.hops", time: 143.61, worth: 6390 },
  { name: "stripped_bolt", time: 129.65, worth: 5870 },
  { name: "east_side_eli", time: 166.19, worth: 5210 },
  { name: "regenbraker", time: 168.85, worth: 4680 },
  { name: "tuan_two_wheels", time: 146.00, worth: 4150 },
  { name: "pinionpete", time: 137.95, worth: 3720 },
  { name: "rust.and.dust", time: 156.43, worth: 3290 },
  { name: "squeakyfreewheel", time: 160.27, worth: 2870 },
  { name: "noah_builds", time: 157.68, worth: 2460 },
  { name: "lowsidelucy", time: 172.62, worth: 2130 },
  { name: "phase_wire", time: 150.15, worth: 1840 },
  { name: "curb.hopper", time: 181.60, worth: 1520 },
  { name: "dre408", time: 152.27, worth: 1310 },
  { name: "torquewrench_t", time: 164.26, worth: 1090 },
  { name: "mudguard_mo", time: 171.13, worth: 940 },
  { name: "sprocketrocket", time: 187.80, worth: 865 },
  { name: "ana.on.a.bike", time: 186.30, worth: 790 },
  { name: "flatfixer", time: 176.38, worth: 705 },
  { name: "jetlag_jesse", time: 175.05, worth: 640 },
  { name: "bigringben", time: 184.31, worth: 560 },
  { name: "solderfumes", time: 194.25, worth: 480 },
  { name: "whoopsection", time: 179.47, worth: 410 },
  { name: "ivy_rides_late", time: 190.20, worth: 335 },
  { name: "deadbatterydan", time: 197.17, worth: 270 },
  { name: "tinytires", time: 192.87, worth: 190 },
  { name: "first_gear_only", time: 203.58, worth: 140 },
  { name: "ohmygrip", time: 199.07, worth: 85 },
  { name: "parkinglot_pro", time: 206.92, worth: 60 },
  { name: "newbie_nina", time: 201.32, worth: 25 },
];

/** Paint for the five bikes that line up in the dirt race. */
export const RACE_PAINT = [0xe03a2e, 0x2673e0, 0x1f9d55, 0xf08a1c, 0x8b46d6];
