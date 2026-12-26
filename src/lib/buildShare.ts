/**
 * A build packed into a share link.
 *
 * The configurator this was modelled on lets anyone send a link that opens the exact
 * same bike. The same thing is cheap here: every part choice is a short id or a small
 * number, so the whole build travels in the query string (`?lab=build&b=...`) and the
 * page applies it on open. Nothing is stored on a server and nothing touches the saved
 * slots until the reader chooses to save.
 *
 * Decoding is strict on purpose: every field must pass, and an id has to exist in the
 * bundled tables. A link with an unknown part is refused instead of silently building
 * a different bike than the sender saw. A named pack also sets its own series and
 * amp-hours, so the pack shown and the pack simulated can never disagree.
 */
import { DEFAULT_TREAD_ID,
  bikeColors,
  buildSeries,
  sprocketChoices,
  suspensions,
  tireTreads,
  wheelChoices,
} from "../data/builds";
import { COSMETIC_KEYS, COSMETIC_LISTS, resolveCosmetics } from "../data/cosmetics";
import { chassisList, chassisOf } from "../data/chassis";
import { allControllers, allMotors, allPacks, type BuildChoices } from "./buildModel";

/** A whole build as it travels in a link: every field except the fixed frame. */
export type SharedBuild = Required<Omit<BuildChoices, "frameId" | "skinId" | "tune" | "mods">>;

const toBase64Url = (text: string) =>
  btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const fromBase64Url = (token: string) => {
  const padded = token.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (token.length % 4)) % 4);
  return atob(padded);
};

/** Pack every choice the build carries into a short URL-safe token. */
export function encodeBuild(c: BuildChoices): string {
  const packed = {
    m: c.motorId,
    c: c.controllerId,
    w: c.wheelId,
    fw: c.frontWheelId ?? "",
    s: c.suspId,
    sp: c.sprocketId ?? "",
    b: c.batteryId ?? "",
    t: c.treadId ?? "",
    col: c.colorId ?? "",
    se: c.series,
    ah: c.ampHours,
    cr: c.cruiseMph,
    wt: c.weightLb,
    bu: c.budgetUsd,
    /* Looks-only ids in COSMETIC_KEYS order. Links made before they existed have no `x`. */
    /* Links made before there was a choice of frame have no `fr`, and open on the midsize one. */
    fr: chassisOf(c.chassisId).id,
    x: COSMETIC_KEYS.map((k) => resolveCosmetics(c)[k]),
  };
  return toBase64Url(JSON.stringify(packed));
}

const hasId = (list: { id: string }[], value: unknown): value is string =>
  typeof value === "string" && list.some((item) => item.id === value);

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

const isSeries = (value: unknown): value is number =>
  typeof value === "number" && (buildSeries as readonly number[]).includes(value);

/** Read a link token back into the build it carries. Null means the token is not valid. */
export function decodeBuild(raw: string | null | undefined): SharedBuild | null {
  if (!raw) return null;
  let packed: Record<string, unknown>;
  try {
    const parsed = JSON.parse(fromBase64Url(raw));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    packed = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  const { m, c, w, fw, s, sp, b, col, se, ah, cr, wt, bu, x, fr = "mid" } = packed;
  /* The Moto tread was retired: links made with it open on the default tread. */
  const t = packed.t === "moto" ? DEFAULT_TREAD_ID : packed.t;
  if (!hasId(allMotors, m)) return null;
  if (!hasId(allControllers, c)) return null;
  if (!hasId(wheelChoices, w)) return null;
  if (!hasId(suspensions, s)) return null;
  if (!hasId(tireTreads, t)) return null;
  if (!hasId(bikeColors, col)) return null;
  if (fr !== "light" && !hasId(chassisList, fr)) return null;

  let frontWheelId: string | null;
  if (fw === "") frontWheelId = null;
  else if (hasId(wheelChoices, fw)) frontWheelId = fw;
  else return null;

  let sprocketId: string | null;
  if (sp === "") sprocketId = null;
  else if (hasId(sprocketChoices, sp)) sprocketId = sp;
  else return null;

  if (typeof b !== "string") return null;
  const pack = b ? allPacks.find((item) => item.id === b) ?? null : null;
  if (b && !pack) return null;
  const series = pack ? pack.series : se;
  const ampHours = pack ? pack.ampHours : ah;
  if (typeof series !== "number" || (!pack && !isSeries(series))) return null;
  if (!inRange(ampHours, 0.1, 100)) return null;
  if (!inRange(cr, 1, 80)) return null;
  if (!inRange(wt, 120, 400)) return null;
  if (!inRange(bu, 0, 100000)) return null;

  const looks: Record<string, string> = {};
  if (x !== undefined) {
    if (!Array.isArray(x) || x.length > COSMETIC_KEYS.length) return null;
    for (const [i, id] of x.entries()) {
      if (!hasId(COSMETIC_LISTS[COSMETIC_KEYS[i]], id)) return null;
      looks[COSMETIC_KEYS[i]] = id;
    }
  }

  return {
    ...resolveCosmetics(looks),
    motorId: m,
    controllerId: c,
    wheelId: w,
    frontWheelId,
    suspId: s,
    sprocketId,
    batteryId: pack ? pack.id : null,
    treadId: t,
    colorId: col,
    chassisId: chassisOf(fr).id,
    series,
    ampHours,
    cruiseMph: cr,
    weightLb: wt,
    budgetUsd: bu,
  };
}
