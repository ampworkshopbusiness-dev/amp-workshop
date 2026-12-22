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
export type AccentId = "blue" | "cyan" | "violet" | "amber" | "rose" | "emerald" | "contrast";
/**
 * How much of the site is allowed to move. `calm` keeps the feedback that answers a
 * touch and drops the decorations; `off` is the same thing the reduced-motion setting
 * does, exposed for readers whose device is fine but who just want it to sit still.
 */
export type MotionLevel = "full" | "calm" | "off";
/** 3D and effects quality. Low halves pixel ratio and particle counts. */
export type QualityLevel = "high" | "low";
/** Text size: S is the standard size, M is 10% larger, L is 25% larger. */
export type TextSize = "s" | "m" | "l";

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
  textSize: TextSize;
}

export const STORAGE_KEY = "amp.prefs.v1";

/**
 * "system" is the default rather than "dark" because that is what the pre-paint
 * script in index.html already does with no stored value: a reader who has never
 * opened the panel gets the theme their device asks for, and the panel has to show
 * the same thing it is actually delivering.
 */
export const DEFAULTS: Prefs = {
  /* One dark base theme; the accent preset is the reader's own choice. Blue is the default. */
  theme: "dark",
  accent: "blue",
  quality: "high",
  lang: "en",
  sound: false,
  volume: 0.6,
  haptics: true,
  motion: "full",
  textSize: "m",
};

export const TEXTS: { id: TextSize; label: string; note: string }[] = [
  { id: "s", label: "S", note: "Standard size: body text 16px, helper labels 14px, nothing smaller than 13px." },
  { id: "m", label: "M", note: "Ten percent larger than S. The default." },
  { id: "l", label: "L", note: "Twenty-five percent larger. Best for reading on a phone in bright light." },
];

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
  { id: "dark", label: "Dark", note: "The site as built - neutral charcoal surfaces with one accent." },
  { id: "light", label: "Light", note: "Kept for stored preferences; the site shows the dark base." },
  { id: "system", label: "Match my device", note: "Kept for stored preferences; the site shows the dark base." },
];

/**
 * Accent presets. Blue is the default. Every preset changes the accent family
 * (buttons, links, focus, highlights); backgrounds and panels stay neutral so the
 * accent has room to stand out. `contrast` is the accessibility preset: it also
 * lifts text and border contrast and makes panels solid.
 */
export const ACCENTS: { id: AccentId; label: string; swatch: string; note: string }[] = [
  { id: "blue", label: "Blue", swatch: "#60a5fa", note: "The default highlight - readable links and buttons on charcoal." },
  { id: "cyan", label: "Cyan", swatch: "#22d3ee", note: "Bright cyan highlight." },
  { id: "violet", label: "Violet", swatch: "#a78bfa", note: "Soft violet highlight." },
  { id: "amber", label: "Amber", swatch: "#fbbf24", note: "Warm amber highlight; warnings still use their own amber tone." },
  { id: "rose", label: "Rose", swatch: "#fb7185", note: "Rose highlight; errors still use their own rose tone." },
  { id: "emerald", label: "Emerald", swatch: "#34d399", note: "Green highlight." },
  { id: "contrast", label: "High contrast", swatch: "#ffe600", note: "White text on black, solid panels, thick borders and a 3px focus ring." },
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
      accent: ACCENTS.some((a) => a.id === p.accent) ? (p.accent as AccentId) : DEFAULTS.accent,
      quality: p.quality === "low" ? "low" : "high",
      lang: LANGS.some((l) => l.id === p.lang) ? (p.lang as string) : DEFAULTS.lang,
      sound: typeof p.sound === "boolean" ? p.sound : DEFAULTS.sound,
      volume: Math.min(1, Math.max(0, vol)),
      haptics: typeof p.haptics === "boolean" ? p.haptics : DEFAULTS.haptics,
      motion: MOTIONS.some((m) => m.id === p.motion) ? (p.motion as MotionLevel) : DEFAULTS.motion,
      textSize: TEXTS.some((t) => t.id === p.textSize) ? (p.textSize as TextSize) : DEFAULTS.textSize,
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
  root.dataset.accent = p.accent;
  root.dataset.motion = p.motion;
  root.dataset.quality = p.quality;
  root.dataset.text = p.textSize;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", "#08090c");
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
