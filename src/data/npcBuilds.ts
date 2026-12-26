import { BUILD_DEFAULTS, type BuildChoices } from "../lib/buildModel";
import { NO_MODS, type Mods } from "./mods";

/**
 * The bikes the computer rides. Every one is a real pick list from the build lab, so the
 * motor, frame, tires, light, plate, brakes, case, plastics and paint all differ from bike to bike.
 * These are the dirt bikes. `streetBuilds` and `raceBuilds` are the same six dressed for the road.
 */
const npc = (over: Partial<BuildChoices>): BuildChoices => ({ ...BUILD_DEFAULTS, frameId: "dirt", ...over });

export const npcBuilds: BuildChoices[] = [
  npc({ chassisId: "heavy", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 24, ampHours: 45, treadId: "knobby", colorId: "racing", lightId: "baja", lensId: "yellow", plateId: "race", plateDesignId: "number", seatId: "red", brakeId: "big", suspId: "emoto200", rimColorId: "gold", spokeColorId: "black", panelColorId: "white", frontFenderColorId: "white", rearFenderColorId: "red", gripColorId: "red", chainColorId: "gold", rearShockId: "remote" }),
  npc({ chassisId: "short", treadId: "supermoto", colorId: "volt", lightId: "bar", plateId: "shield", plateDesignId: "stripes", seatId: "blue", brakeId: "four", suspId: "dual180", rimColorId: "blue", panelColorId: "black", frontFenderColorId: "blue", rearFenderColorId: "blue", barColorId: "blue", rearShockId: "air" }),
  npc({ chassisId: "short", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 20, ampHours: 40, treadId: "dual", colorId: "forest", lightId: "stock", plateId: "vented", plateDesignId: "camo", seatId: "tan", caseId: "carbon", suspId: "emoto200", frontFenderColorId: "yellow", rearFenderColorId: "yellow", barColorId: "gold", sprocketColorId: "gold", pegColorId: "gold", rearShockId: "piggyback" }),
  npc({ chassisId: "mid", treadId: "slick", colorId: "ice", lightId: "baja", lensId: "blue", plateId: "race", plateDesignId: "slash", seatId: "ribbed", brakeId: "big", rimColorId: "white", spokeColorId: "blue", wheelFinishId: "powder", panelColorId: "blue", frontFenderColorId: "white", rearFenderColorId: "white", gripColorId: "blue" }),
  npc({ chassisId: "long", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 24, ampHours: 60, treadId: "knobby", colorId: "stealth", lightId: "bar", plateId: "shield", plateDesignId: "carbon", seatId: "black", caseId: "carbon", brakeId: "four", suspId: "f160", frameFinishId: "blackout", wheelFinishId: "blackout", frontFenderColorId: "purple", rearFenderColorId: "purple", chainColorId: "purple", barColorId: "purple", rearShockId: "remote" }),
  npc({ treadId: "dual", colorId: "orange", rimColorId: "orange", lightId: "baja", lensId: "red", plateId: "vented", plateDesignId: "number", seatId: "red", brakeId: "four", panelColorId: "black", frontFenderColorId: "orange", rearFenderColorId: "orange", gripColorId: "orange", rearShockId: "piggyback" }),
];

const fitted = (list: Partial<Mods>[]): BuildChoices[] => npcBuilds.map((b, i) => ({ ...b, mods: { ...NO_MODS, ...list[i] } }));
/** On the road: a mix of full fairings, noses and open bikes. */
export const streetBuilds: BuildChoices[] = fitted([{ fairing: 1 }, { fairing: 2, discs: 1 }, {}, { fairing: 2 }, { fairing: 1, discs: 2 }, { lighten: 1 }]);
/** On the race circuit: every bike in a full race kit on road tires, no two alike. */
const RACE_PANELS = ["stock", "white", "stock", "blue", "black", "stock"];
export const raceBuilds: BuildChoices[] = fitted([{ fairing: 2, discs: 1 }, { fairing: 2 }, { fairing: 2, discs: 2 }, { fairing: 2, discs: 1 }, { fairing: 2, discs: 2 }, { fairing: 2 }]).map((b, i) => ({
  ...b,
  treadId: i % 2 ? "slick" : "supermoto",
  panelColorId: RACE_PANELS[i],
}));
