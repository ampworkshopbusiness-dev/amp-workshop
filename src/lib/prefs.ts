/**
 * Reader preferences: theme, accent color, and the language request.
 *
 * Two things make this more than a `useState` in a panel. It has to be applied
 * before the first paint - a light-mode reader would otherwise get a dark flash on
 * every page load - and it has to be the same object on every page, so the setting
 * lives in `localStorage` and the DOM attributes on `<html>`, with React subscribing
 * to changes rather than owning the value.
 *
 * `applyPrefs` runs in an inline script in index.html as well as here, which means
 * the two must agree on the storage key and the attribute names.
 */
export type ThemeMode = "dark" | "light" | "system";
export type AccentId = "volt" | "cyan" | "amber" | "violet" | "rose" | "blue";
/**
 * How much of the site is allowed to move. `calm` keeps the feedback that answers a
 * touch and drops the decorations; `off` is the same thing the reduced-motion setting
 * does, exposed for readers whose device is fine but who just want it to sit still.
 */
export type MotionLevel = "full" | "calm" | "off";
/** 3D and effects quality. Low halves pixel ratio and particle counts. */
export type QualityLevel = "high" | "low";

export interface Prefs {
  theme: ThemeMode;
  accent: AccentId;
  quality: QualityLevel;
  /** BCP-47 target for machine translation. "en" means leave it as written. */
  lang: string;
  /** UI voices, off until the reader turns them on. See `src/lib/fx.ts`. */
  sound: boolean;
  /** 0–1, applied against a ceiling well under system volume. */
  volume: number;
  haptics: boolean;
  motion: MotionLevel;
}

export const STORAGE_KEY = "amp.prefs.v1";

/**
 * "system" is the default rather than "dark" because that is what the pre-paint
 * script in index.html already does with no stored value: a reader who has never
 * opened the panel gets the theme their device asks for, and the panel has to show
 * the same thing it is actually delivering.
 */
export const DEFAULTS: Prefs = {
  /* One theme only (design system v2): the stored value is kept for compatibility. */
  theme: "dark",
  accent: "cyan",
  quality: "high",
  lang: "en",
  sound: false,
  volume: 0.6,
  haptics: true,
  motion: "full",
};

/**
 * Sound starts off, as the owner's brief asks: nothing plays until the reader turns it
 * on with the speaker button or the Sound on choice here. The mute stays outside this
 * panel as its own button so it is one tap away on every page.
 */
export const MOTIONS: { id: MotionLevel; label: string; note: string }[] = [
  { id: "full", label: "Full", note: "Sparks on tap, panels rise as you scroll, numbers roll over when they change." },
  { id: "calm", label: "Calm", note: "Keeps the press and the number roll, drops the sparks and the entrances." },
  { id: "off", label: "Off", note: "Nothing moves. Your device's own reduced-motion setting does this too, whatever is picked here." },
];

export const QUALITIES: { id: QualityLevel; label: string; note: string }[] = [
  { id: "high", label: "High", note: "Full 3D city, bike and battery detail. Best on a laptop." },
  { id: "low", label: "Low", note: "Lighter 3D and fewer effects. Best on older phones and slow links." },
];

export const THEMES: { id: ThemeMode; label: string; note: string }[] = [
  { id: "dark", label: "Dark", note: "The site as built - near-black with a green glow." },
  { id: "light", label: "Light", note: "Paper backgrounds, inked text, accents darkened to stay readable." },
  { id: "system", label: "Match my device", note: "Follows whatever your phone or browser is set to, including automatic switching." },
];

export const ACCENTS: { id: AccentId; label: string; swatch: string }[] = [
  { id: "volt", label: "Volt green", swatch: "#34d399" },
  { id: "cyan", label: "Cyan", swatch: "#22d3ee" },
  { id: "amber", label: "Amber", swatch: "#fbbf24" },
  { id: "violet", label: "Violet", swatch: "#a78bfa" },
  { id: "rose", label: "Rose", swatch: "#f472b6" },
  { id: "blue", label: "Blue", swatch: "#60a5fa" },
];

/**
 * Language choices for the translation request. These are machine translations by
 * the browser, offered because the guide library is ~2,000 English paragraphs and
 * no human translation exists yet; the panel says so rather than implying otherwise.
 */
export const LANGS: { id: string; label: string }[] = [
  { id: "en", label: "English (as written)" },
  { id: "es", label: "Spanish - Español" },
  { id: "zh-CN", label: "Chinese (simplified) - 简体中文" },
  { id: "vi", label: "Vietnamese - Tiếng Việt" },
  { id: "ru", label: "Russian - Русский" },
  { id: "tl", label: "Tagalog - Filipino" },
];

const readJSON = (raw: string | null): Prefs => {
  if (!raw) return DEFAULTS;
  try {
    const p = JSON.parse(raw) as Partial<Prefs>;
    const vol = typeof p.volume === "number" && Number.isFinite(p.volume) ? p.volume : DEFAULTS.volume;
    return {
      theme: "dark",
      accent: "cyan",
      quality: p.quality === "low" ? "low" : "high",
      lang: LANGS.some((l) => l.id === p.lang) ? (p.lang as string) : DEFAULTS.lang,
      sound: typeof p.sound === "boolean" ? p.sound : DEFAULTS.sound,
      volume: Math.min(1, Math.max(0, vol)),
      haptics: typeof p.haptics === "boolean" ? p.haptics : DEFAULTS.haptics,
      motion: MOTIONS.some((m) => m.id === p.motion) ? (p.motion as MotionLevel) : DEFAULTS.motion,
    };
  } catch {
    // A hand-edited or half-written value should not break the site.
    return DEFAULTS;
  }
};

export function getPrefs(): Prefs {
  if (typeof localStorage === "undefined") return DEFAULTS;
  return readJSON(localStorage.getItem(STORAGE_KEY));
}

/** Resolved only where a DOM exists; the build-time renderer has no preference to read. */
export function isLight(_mode: ThemeMode): boolean {
  /* One theme only: the site is always the deep-navy night palette. */
  return false;
}

export function setPrefs(next: Partial<Prefs>): Prefs {
  const merged = { ...getPrefs(), ...next };
  if (typeof localStorage !== "undefined") localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
  paint(merged);
  emit(merged);
  return merged;
}

/** Writes the attributes the stylesheet keys off. Shared with the pre-paint script. */
export function paint(p: Prefs): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.dataset.theme = "dark";
  root.dataset.accent = "cyan";
  root.dataset.motion = p.motion;
  root.dataset.quality = p.quality;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", "#02060f");
}

/* ------------------------------------------------------------------ *
 * Subscription: the panel needs to re-render when a value changes, and
 * more than one component can be watching at once.
 * ------------------------------------------------------------------ */
type Listener = (p: Prefs) => void;
const listeners = new Set<Listener>();
const emit = (p: Prefs) => listeners.forEach((fn) => fn(p));

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * "Match my device" has to keep matching after the panel closes, so the media query
 * stays watched rather than sampled once. Only meaningful while that mode is on.
 */
export function watchSystem(): () => void {
  if (typeof matchMedia === "undefined") return () => {};
  const mq = matchMedia("(prefers-color-scheme: light)");
  const on = () => {
    const p = getPrefs();
    if (p.theme === "system") paint(p);
  };
  mq.addEventListener("change", on);
  return () => mq.removeEventListener("change", on);
}

export { readJSON as parsePrefs };
