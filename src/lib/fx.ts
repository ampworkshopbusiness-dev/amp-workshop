/**
 * Tap feedback: sound, and the phone vibration that goes with it.
 *
 * Every voice is built from oscillators and a noise buffer at play time rather than
 * shipped as an audio file. That is a deliberate constraint: a downloaded sound is
 * something I would have to licence and something every visitor would have to fetch,
 * and a two-note chime costs about forty lines of code and no bytes at all. It also
 * means a voice can follow the accent color's pitch instead of a fixed recording.
 *
 * Nothing here runs before a gesture, and nothing plays until the reader turns sound
 * on: the default is off (`DEFAULTS.sound` in prefs.ts). Browsers also refuse to start
 * an `AudioContext` from a script - `main.tsx` mounting on page load is not a gesture -
 * so `unlock()` waits for the first pointer or key event and the engine is silent until
 * then. Trying to play before that returns quietly instead of throwing, which is what a
 * reader who never taps anything should get: no console noise, no half-started context.
 */
import { isAway, onAway } from "./away";
import { DEFAULTS, getPrefs, subscribe, type Prefs } from "./prefs";

export type SoundName =
  | "tap"
  | "pick"
  | "toggleOn"
  | "toggleOff"
  | "tick"
  | "slide"
  | "open"
  | "close"
  | "good"
  | "bad"
  | "warn"
  | "pop"
  | "impact"
  | "ratchet"
  | "hex"
  | "hammer"
  | "partOff"
  | "servo"
  | "partOn"
  | "torque"
  | "spring"
  | "thud"
  | "brakeOn"
  | "brakeOff"
  | "lift";

/** The shortest gap two voices of the same kind may sit at. */
const REPEAT: Partial<Record<SoundName, number>> = { tick: 58, tap: 70, slide: 220 };
/** The shortest gap between any two voices, so a fast click never machine-guns. */
const GLOBAL_GAP = 26;
/** The ceiling on simultaneous voices; a runaway observer cannot stack infinitely. */
const MAX_VOICES = 24;
/**
 * Even at the volume slider's top the site stays quieter than a system click.
 * This is a reading tool people use beside their bed and in a shop, not a game.
 */
const MASTER_CEILING = 0.4;

type Voice = "sine" | "triangle" | "square" | "noise";
interface Step {
  f: number;
  /** Pitch the step bends toward, for the ones that glide. */
  to?: number;
  d: number;
  g?: number;
  type?: Voice;
  delay?: number;
}

/**
 * Short, dry, and mostly sine - the "clean UI" end of the range. Anything with a
 * long tail reads as a notification rather than as the button answering a touch.
 */
const VOICES: Record<SoundName, Step[]> = {
  tap: [{ f: 640, d: 0.05, g: 0.5 }, { f: 1400, d: 0.02, g: 0.22, type: "noise" }],
  pick: [
    { f: 620, d: 0.045, g: 0.5 },
    { f: 930, d: 0.06, g: 0.45, delay: 0.05 },
  ],
  toggleOn: [{ f: 470, to: 700, d: 0.07, g: 0.55 }],
  toggleOff: [{ f: 700, to: 430, d: 0.07, g: 0.5 }],
  tick: [{ f: 1250, d: 0.016, g: 0.3, type: "triangle" }],
  slide: [{ f: 380, to: 1500, d: 0.16, g: 0.4, type: "noise" }],
  open: [{ f: 500, to: 800, d: 0.1, g: 0.45 }],
  close: [{ f: 800, to: 480, d: 0.1, g: 0.4 }],
  good: [
    { f: 660, d: 0.07, g: 0.45 },
    { f: 880, d: 0.07, g: 0.42, delay: 0.07 },
    { f: 1320, d: 0.12, g: 0.34, delay: 0.14 },
  ],
  bad: [{ f: 190, to: 120, d: 0.22, g: 0.6, type: "triangle" }],
  warn: [
    { f: 540, d: 0.05, g: 0.45 },
    { f: 540, d: 0.05, g: 0.4, delay: 0.1 },
  ],
  pop: [{ f: 880, to: 560, d: 0.06, g: 0.55 }],
  /* ---- the garage. Metal rings at uneven intervals, which is what stops it sounding like a chime. */
  /* An impact driver: the motor winds up while the anvil rattles on the bolt. */
  impact: [
    { f: 130, to: 235, d: 0.24, g: 0.2, type: "square" },
    { f: 1100, to: 2300, d: 0.24, g: 0.12, type: "noise" },
    ...Array.from({ length: 8 }, (_, i): Step => ({ f: 2500 + (i % 3) * 290, d: 0.018, g: 0.4, type: "noise", delay: 0.03 + i * 0.026 })),
    { f: 3130, d: 0.12, g: 0.1, delay: 0.23 },
  ],
  ratchet: Array.from({ length: 7 }, (_, i): Step => ({ f: 2100 + (i % 2) * 600, d: 0.016, g: 0.42, type: "noise", delay: i * 0.055 + (i > 3 ? 0.1 : 0) })),
  /* A hex key: a small click home, then the thread turning. */
  hex: [
    { f: 3900, d: 0.03, g: 0.2 },
    { f: 1900, to: 2700, d: 0.2, g: 0.13, type: "noise", delay: 0.03 },
    { f: 2700, d: 0.02, g: 0.22, type: "noise", delay: 0.22 },
  ],
  hammer: [
    { f: 210, to: 90, d: 0.09, g: 0.6, type: "triangle" },
    { f: 2600, d: 0.02, g: 0.55, type: "noise" },
    { f: 1987, d: 0.32, g: 0.2 },
    { f: 3271, d: 0.24, g: 0.12 },
    { f: 5310, d: 0.14, g: 0.06 },
  ],
  partOff: [
    { f: 1700, d: 0.03, g: 0.5, type: "noise" },
    { f: 640, d: 0.22, g: 0.2, type: "triangle" },
    { f: 1487, d: 0.3, g: 0.14 },
    { f: 2611, d: 0.2, g: 0.09 },
    { f: 150, to: 260, d: 0.5, g: 0.13, type: "square", delay: 0.12 },
    { f: 620, to: 1100, d: 0.5, g: 0.1, type: "noise", delay: 0.12 },
  ],
  servo: [
    { f: 190, to: 330, d: 0.34, g: 0.12, type: "square" },
    { f: 330, to: 240, d: 0.26, g: 0.1, type: "square", delay: 0.36 },
    { f: 1500, to: 800, d: 0.6, g: 0.08, type: "noise" },
    { f: 1960, d: 0.04, g: 0.12, delay: 0.64 },
  ],
  partOn: [
    { f: 260, to: 170, d: 0.3, g: 0.12, type: "square" },
    { f: 96, to: 52, d: 0.16, g: 0.75, delay: 0.3 },
    { f: 1300, d: 0.04, g: 0.5, type: "noise", delay: 0.3 },
    { f: 873, d: 0.24, g: 0.16, type: "triangle", delay: 0.31 },
    { f: 2140, d: 0.18, g: 0.1, delay: 0.31 },
  ],
  torque: [
    ...Array.from({ length: 7 }, (_, i): Step => ({ f: 1500 + (i % 2) * 500, d: 0.028, g: 0.45, type: "noise", delay: i * 0.052 })),
    { f: 170, to: 120, d: 0.38, g: 0.16, type: "square" },
    { f: 2350, d: 0.05, g: 0.3, delay: 0.44 },
    { f: 3517, d: 0.34, g: 0.12, delay: 0.45 },
    { f: 5203, d: 0.2, g: 0.06, delay: 0.45 },
  ],
  /* A battery landing on the bench: a low knock, the tray rattling, then the leads clicking in. */
  thud: [
    { f: 118, to: 44, d: 0.24, g: 0.95 },
    { f: 700, to: 240, d: 0.09, g: 0.55, type: "noise" },
    { f: 1180, d: 0.05, g: 0.16, type: "triangle", delay: 0.05 },
    { f: 1640, d: 0.04, g: 0.1, type: "triangle", delay: 0.1 },
    { f: 2100, d: 0.02, g: 0.3, type: "noise", delay: 0.26 },
    { f: 820, to: 1240, d: 0.12, g: 0.14, delay: 0.28 },
  ],
  /* A lever: the switch clicks, the pads land on the rotor, and on the way out it snaps back. */
  brakeOn: [
    { f: 2600, d: 0.014, g: 0.5, type: "noise" },
    { f: 1420, d: 0.02, g: 0.3, type: "triangle" },
    { f: 1900, d: 0.02, g: 0.42, type: "noise", delay: 0.055 },
    { f: 720, to: 540, d: 0.05, g: 0.3, type: "triangle", delay: 0.055 },
    { f: 3300, d: 0.09, g: 0.06, delay: 0.06 },
  ],
  brakeOff: [
    { f: 1100, d: 0.02, g: 0.34, type: "triangle" },
    { f: 3000, d: 0.016, g: 0.44, type: "noise", delay: 0.03 },
    { f: 1750, d: 0.024, g: 0.22, type: "triangle", delay: 0.032 },
  ],
  lift: [
    { f: 260, to: 620, d: 0.2, g: 0.16, type: "triangle" },
    { f: 900, to: 2400, d: 0.18, g: 0.16, type: "noise" },
  ],
  spring: [
    { f: 210, to: 120, d: 0.16, g: 0.3, type: "triangle" },
    { f: 700, to: 300, d: 0.2, g: 0.22, type: "noise" },
    { f: 130, to: 230, d: 0.22, g: 0.2, type: "triangle", delay: 0.17 },
  ],
};

/** Buzz once for the confirmations, twice for the things that went wrong. */
const HAPTIC: Partial<Record<SoundName, number | number[]>> = {
  tap: 6,
  pick: 9,
  toggleOn: 11,
  toggleOff: 8,
  tick: 4,
  good: [10, 40, 16],
  bad: [22, 40, 22],
  warn: [12, 40, 12],
  pop: 12,
  slide: 5,
  open: 8,
  close: 7,
};

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
let master: GainNode | null = null;
let unlocked = false;
let voices = 0;
const lastAt = new Map<string, number>();
/** The preference panel writes here; the engine reads instead of subscribing so a
 *  page with no sound still costs one localStorage read and no audio graph. */
let prefs: Prefs = DEFAULTS;

if (typeof window !== "undefined") {
  prefs = { ...getPrefs() };
  subscribe((p) => {
    prefs = p;
    if (master) master.gain.value = p.volume * MASTER_CEILING;
  });
  onAway(() => {
    if (!ctx) return;
    if (isAway()) void ctx.suspend().catch(() => {});
    else if (unlocked) void ctx.resume().catch(() => {});
  });
}

function ensureCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (ctx) return ctx;
  const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = prefs.volume * MASTER_CEILING;
    master.connect(ctx.destination);
    const len = Math.floor(ctx.sampleRate * 0.3);
    noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  } catch {
    // A blocked or unsupported AudioContext simply means a silent, still-usable site.
    ctx = null;
  }
  return ctx;
}

/** The tap and tool sounds as a track for a video. Null when sound is off. */
export function captureFx(): MediaStream | null {
  if (!ctx || !master || !prefs.sound || !master.gain.value || ctx.state !== "running") return null;
  const out = ctx.createMediaStreamDestination();
  const level = ctx.createGain();
  level.gain.value = 0.8 / master.gain.value;
  master.connect(level).connect(out);
  out.stream.getAudioTracks()[0]?.addEventListener("ended", () => level.disconnect());
  return out.stream;
}

/** Safe to call on every gesture; the expensive part happens once. */
export function unlock(): void {
  if (typeof window === "undefined") return;
  const c = ensureCtx();
  if (!c) return;
  unlocked = true;
  if (c.state === "suspended") void c.resume();
}

function step(c: AudioContext, s: Step, at: number) {
  const g = c.createGain();
  const peak = (s.g ?? 0.5) * 0.9;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + s.d);

  let src: AudioScheduledSourceNode;
  if (s.type === "noise") {
    src = c.createBufferSource();
    (src as AudioBufferSourceNode).buffer = noise;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(s.f, at);
    if (s.to) bp.frequency.linearRampToValueAtTime(s.to, at + s.d);
    bp.Q.value = 1.1;
    src.connect(bp);
    bp.connect(g);
  } else {
    const o = c.createOscillator();
    o.type = s.type ?? "sine";
    o.frequency.setValueAtTime(s.f, at);
    if (s.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, s.to), at + s.d);
    src = o;
    o.connect(g);
  }
  g.connect(master!);
  src.start(at);
  src.stop(at + s.d + 0.02);
  voices++;
  src.onended = () => {
    voices--;
    g.disconnect();
  };
}

export function fx(name: SoundName): void {
  if (typeof window === "undefined") return;

  if (prefs.haptics) {
    const pattern = HAPTIC[name];
    if (pattern) {
      try {
        navigator.vibrate?.(pattern);
      } catch {
        /* Firefox behind a permission prompt, or a device with no motor. */
      }
    }
  }

  if (!prefs.sound || isAway()) return;
  const c = ensureCtx();
  if (!c || (!unlocked && c.state !== "running")) return;
  if (c.state === "suspended") void c.resume();

  const now = c.currentTime;
  const prev = lastAt.get(name) ?? -1;
  if (now - prev < (REPEAT[name] ?? GLOBAL_GAP) / 1000) return;
  if (voices >= MAX_VOICES) return;
  lastAt.set(name, now);

  for (const s of VOICES[name]) step(c, s, now + (s.delay ?? 0));
}

/**
 * Classifies a pointerdown for the delegated listener. Ordered most-specific first:
 * a pressed toggle chip is a `button` with `aria-pressed`, and the toggle reading is
 * the more informative one.
 */
export function soundFor(target: EventTarget | null): SoundName | null {
  const el = (target as Element | null)?.closest?.(
    "button,a,input,summary,[role='button'],[role='tab'],[role='switch']",
  ) as HTMLElement | null;
  if (!el) return null;
  if (el.dataset.fxIgnore === "1") return null;
  if (el.tagName === "INPUT") {
    const type = (el as HTMLInputElement).type;
    return type === "checkbox" || type === "radio" ? "toggleOn" : "tap";
  }
  const pressed = el.getAttribute("aria-pressed");
  if (pressed !== null) return pressed === "true" ? "toggleOff" : "toggleOn";
  if (el.getAttribute("role") === "tab" || el.getAttribute("aria-selected") !== null) return "pick";
  const tag = el.tagName.toLowerCase();
  if (tag === "a") return el.classList.contains("btn") ? "pick" : "tap";
  if (tag === "summary") return "open";
  if (el.classList.contains("btn-primary")) return "pick";
  return "tap";
}

/** True when the reader should get moving things at all. */
export function motionOn(): boolean {
  return prefs.motion !== "off";
}

/**
 * Asks the FX layer for a spark burst at an element. Dispatched as an event rather
 * than a direct call so a form deep in the tree does not have to reach up to the
 * overlay that draws it, and so the overlay stays removable without touching callers.
 */
export function spark(el?: Element | null): void {
  if (typeof window === "undefined" || prefs.motion === "off") return;
  const r = el?.getBoundingClientRect?.();
  const at = r
    ? { x: r.left + r.width / 2, y: r.top + r.height / 2 }
    : { x: window.innerWidth / 2, y: window.innerHeight * 0.3 };
  window.dispatchEvent(new CustomEvent("amp:spark", { detail: at }));
}

export function fxLevel(): Prefs["motion"] {
  return prefs.motion;
}
