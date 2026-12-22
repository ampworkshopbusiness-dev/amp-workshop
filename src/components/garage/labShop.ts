import type { PartRef } from "../../data/types";
import type { LabId } from "../interactive/LabTabs";

/** One or two honest placements per lab, tied to what the lab just reasoned about. */
export const LAB_SHOP: Record<LabId, { category: string; part: PartRef }[]> = {
  limits: [
    {
      category: "electrical",
      part: {
        name: "Multimeter with DC range",
        why: "The lab argues in volts and amps; the meter is how those numbers meet your bike.",
        beforeBuying: "Auto-ranging, DC volts past 100V, and test leads that reach inside a deck.",
        search: "digital multimeter auto ranging DC voltage backlight",
        estCostUsd: [12, 45],
      },
    },
  ],
  speed: [],
  packs: [
    {
      category: "electrical",
      part: {
        name: "Multimeter with DC range",
        why: "Pack math turns into a pack verdict only when the cells are measured.",
        beforeBuying: "Auto-ranging with DC volts past 100V; a resistance range helps find the dud group.",
        search: "digital multimeter auto ranging DC voltage backlight",
        estCostUsd: [12, 45],
      },
    },
    {
      category: "battery",
      part: {
        name: "Charger matched to the pack's chemistry and voltage",
        why: "Most 'dead' packs are a charger with the wrong voltage curve or a plug that no longer seats.",
        beforeBuying:
          "Match chemistry (li-ion/lifepo4), nominal voltage, and the charge port - and check the pack's own label rather than the bike's marketing.",
        search: "ebike lithium battery charger 54.6V 13S",
        estCostUsd: [25, 70],
      },
    },
  ],
  build: [
    {
      category: "motor",
      part: {
        name: "Hub motor kit, matched to the dropouts",
        why: "The builder's number one lesson is that the motor has to fit the frame before it fits the dream.",
        beforeBuying: "Rear dropout width (135 mm is the common rear), rim and spoke count, and whether your controller can feed it.",
        search: "ebike rear hub motor kit 1000W with controller",
        estCostUsd: [120, 400],
      },
    },
    {
      category: "controller",
      part: {
        name: "Controller matched to the motor's current draw",
        why: "The builder pairs them for a reason: an under-fed motor derates, an over-fed one cooks.",
        beforeBuying: "Voltage, phase-current rating, and the connector family on your harness.",
        search: "ebike brushless motor controller 48V replacement waterproof",
        estCostUsd: [35, 160],
      },
    },
  ],
  tuning: [
    {
      category: "controller",
      part: {
        name: "Controller programming cable",
        why: "The first chip on that lab is a setting, and a setting needs the cable and the laptop to change.",
        beforeBuying:
          "Match the connector on your own box - a program lead is often not the plug a display harness uses - and check the software runs on the computer you have.",
        search: "mid drive e-bike controller programming cable",
        estCostUsd: [8, 25],
      },
    },
    {
      category: "drivetrain",
      part: {
        name: "Chain whip and cassette lockring tool",
        why: "Gearing is the cheapest speed on the list, and at home it is a cog change before it is a wheel build.",
        beforeBuying:
          "Find out whether the rear is a freewheel or a cassette first - the removal tool is different, and the wrong one rounds off the notches.",
        search: "bike chain whip cassette lockring tool kit",
        estCostUsd: [14, 45],
      },
    },
  ],
  mods: [
    {
      category: "electrical",
      part: {
        name: "Infrared thermometer",
        why: "The mods lab argues in temperature rise; the thermometer is how you check whether the motor is actually running hotter.",
        beforeBuying: "Emissivity adjustable, -50 to 380 C range, and a laser pointer that shows where you are aiming.",
        search: "infrared thermometer gun non contact adjustable emissivity",
        estCostUsd: [15, 40],
      },
    },
  ],
};
