import { bikeColors, tireTreads } from "./builds";
import { chassisList } from "./chassis";
import { COSMETIC_LISTS, looksSetups, skins } from "./cosmetics";

/**
 * Options with a small picture of what they look like, by list. The pictures are shots of the
 * site's own 3D bike: after changing the bike or a list, run `npm run peeks` to take them again.
 */
export const PEEKS: Record<string, { id: string }[]> = {
  seatId: COSMETIC_LISTS.seatId,
  skin: skins,
  color: bikeColors,
  setup: looksSetups,
  frameFinishId: COSMETIC_LISTS.frameFinishId,
  wheelFinishId: COSMETIC_LISTS.wheelFinishId,
  lightId: COSMETIC_LISTS.lightId,
  lensId: COSMETIC_LISTS.lensId,
  plateId: COSMETIC_LISTS.plateId,
  plateDesignId: COSMETIC_LISTS.plateDesignId,
  caseId: COSMETIC_LISTS.caseId,
  brakeId: COSMETIC_LISTS.brakeId,
  rearShockId: COSMETIC_LISTS.rearShockId,
  chassisId: chassisList,
  tread: tireTreads,
};
export const peekFile = (kind: string, id: string): string => `/img/peeks/${kind}-${id || "none"}.webp`;
export const hasPeek = (kind: string | undefined, id: string): boolean => !!kind && !!PEEKS[kind]?.some((o) => o.id === id);
