/**
 * The player's own ride settings: picture, camera, steering and sound levels. Kept on this device.
 * None of them make the bike faster. Detail and the FPS limit live in `detail.ts`.
 */
export const SETTING_CHOICES = {
  picture: { full: 1, medium: 0.75, low: 0.5 },
  shadows: { sharp: 3, soft: 2, fast: 1, off: 0 },
  shake: { on: 1, off: 0 },
  distance: { close: 0.8, normal: 1, far: 1.35 },
  view: { narrow: -8, normal: 0, wide: 10 },
  steering: { calm: 0.7, normal: 1, quick: 1.4 },
  touch: { normal: 1, large: 1.25 },
  motor: { off: 0, low: 0.5, normal: 1, high: 1.5 },
  music: { off: 0, low: 0.5, normal: 1, high: 1.6 },
  ambience: { off: 0, low: 0.5, normal: 1, high: 1.6 },
  wind: { off: 0, low: 0.5, normal: 1, high: 1.5 },
  /** Automatic is on where detail is high. */
  blur: { auto: 1, on: 2, off: 0 },
  /** How strong the grain on roads, walls and ground is. Automatic follows Detail. */
  texture: { auto: -1, off: 0, soft: 0.8, normal: 1.5, strong: 2.4 },
  launch: { on: 1, off: 0 },
  /** Corner shade, ground fog and color grading, on computers. */
  finish: { on: 1, off: 0 },
} as const;
export type SettingId = keyof typeof SETTING_CHOICES;
export type RideSettings = { [K in SettingId]: string };

export const SETTINGS_STOCK: RideSettings = { picture: "full", shadows: "sharp", shake: "on", distance: "normal", view: "normal", steering: "normal", touch: "normal", motor: "normal", music: "normal", ambience: "normal", wind: "normal", blur: "auto", texture: "auto", launch: "on", finish: "on" };
const IDS = Object.keys(SETTINGS_STOCK) as SettingId[];
const KEY = "amp.ride.settings";

export const choicesOf = (id: SettingId): string[] => Object.keys(SETTING_CHOICES[id]);
/** The number a setting stands for. */
export const settingOf = (s: RideSettings, id: SettingId): number => (SETTING_CHOICES[id] as Record<string, number>)[s[id]];
export const isStockSettings = (s: RideSettings): boolean => IDS.every((id) => s[id] === SETTINGS_STOCK[id]);

export function readSettings(): RideSettings {
  const out = { ...SETTINGS_STOCK };
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Record<string, unknown> | null;
    for (const id of IDS) if (typeof raw?.[id] === "string" && choicesOf(id).includes(raw[id])) out[id] = raw[id];
    /* Music used to have its own on and off switch, kept apart. */
    if (localStorage.getItem("amp.ride.music") === "0") {
      out.music = "off";
      localStorage.removeItem("amp.ride.music");
      keepSettings(out);
    }
  } catch {
    /* Nothing saved, or private mode. */
  }
  return out;
}
export function keepSettings(s: RideSettings): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Private mode: it lasts for this ride. */
  }
}
