import { BUILD_DEFAULTS, type BuildChoices } from "../lib/buildModel";

/**
 * The bikes the computer rides. Every one is a real pick list from the build lab, so the
 * motor, frame, tires, light, plate, brakes, case and paint all differ from bike to bike.
 */
const npc = (over: Partial<BuildChoices>): BuildChoices => ({ ...BUILD_DEFAULTS, frameId: "dirt", ...over });

export const npcBuilds: BuildChoices[] = [
  npc({ chassisId: "heavy", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 24, ampHours: 45, treadId: "knobby", colorId: "racing", lightId: "baja", lensId: "yellow", plateId: "race", plateDesignId: "number", seatId: "red", brakeId: "big", suspId: "emoto200", rimColorId: "gold", spokeColorId: "black" }),
  npc({ chassisId: "light", treadId: "supermoto", colorId: "volt", lightId: "bar", plateId: "shield", plateDesignId: "stripes", seatId: "blue", brakeId: "four", suspId: "dual180", rimColorId: "blue" }),
  npc({ chassisId: "short", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 20, ampHours: 40, treadId: "dual", colorId: "forest", lightId: "stock", plateId: "vented", plateDesignId: "camo", seatId: "tan", caseId: "carbon", suspId: "emoto200" }),
  npc({ chassisId: "light", treadId: "slick", colorId: "ice", lightId: "baja", lensId: "blue", plateId: "race", plateDesignId: "slash", seatId: "ribbed", brakeId: "big", rimColorId: "white", spokeColorId: "blue", wheelFinishId: "powder" }),
  npc({ chassisId: "long", motorId: "torp-tm40-pro", controllerId: "fardriver-nd72195", series: 24, ampHours: 60, treadId: "knobby", colorId: "stealth", lightId: "bar", plateId: "shield", plateDesignId: "carbon", seatId: "black", caseId: "carbon", brakeId: "four", suspId: "f160", frameFinishId: "blackout", wheelFinishId: "blackout" }),
  npc({ treadId: "dual", colorId: "orange", rimColorId: "orange", lightId: "baja", lensId: "red", plateId: "vented", plateDesignId: "number", seatId: "red", brakeId: "four" }),
];
