/**
 * Ride Your Setup game audio, mixed live with the Web Audio API.
 *
 * The motor is a real recording (motorLoops.ts). Every other cue is built from oscillators
 * and one shared noise buffer:
 *
 *   - Motor: loops cut from an electric motorcycle, whose pitch and mix follow speed and
 *     throttle. If the file cannot load, a plain synthesized whine stands in.
 *   - Tires: filtered noise that switches character between bright pavement hiss
 *     and a lower, crunchier dirt/grass wash.
 *   - Landing: a short low thump plus a soft noise burst, triggered by the ride's
 *     `landing(strength)` call.
 *   - City ambience: a quiet band-passed noise bed with a slow LFO so traffic far
 *     away feels alive without competing with the bike cues.
 *
 * The engine starts only from a user gesture (`resume()`), never on its own.
 * Mute is remembered in localStorage under `amp.ride.muted`; the site's volume
 * preference (src/lib/prefs) scales the master gain live. Pausing, muting or
 * disposing fades the master to zero and suspends the context, so no game sound
 * survives outside the ride.
 */
import { isAway, onAway } from "../lib/away";
import type { SpinSounds } from "./junkSpin";
import { getPrefs, subscribe } from "../lib/prefs";
import { createBikeSounds, type BikeSounds } from "./bikeAudio";
import { createCityAudio, type CityAudio, type SceneFrame } from "./cityAudio";
import { playImpact, type Material } from "./impactAudio";
import { createMotorLoops, loadMotor, type MotorLoops } from "./motorLoops";
import { createOtherBikes, type Ear, type HeardBike, type OtherBikes } from "./otherBikes";
import type { Genre } from "./score";

/** `walk` is a sidewalk: as hard as the road. */
export type FootGroundKind = "road" | "walk" | "dirt" | "grass";
/** Off the bike: boots, the toolbag, and the body meeting the ground. */
export interface FootSounds {
  step(ground: FootGroundKind, pace: number): void;
  /** A hand finding its next hold on a wall. */
  grip(ground: FootGroundKind): void;
  jump(ground: FootGroundKind): void;
  land(ground: FootGroundKind, speed: number): void;
  fall(ground: FootGroundKind, speed: number): void;
  getUp(ground: FootGroundKind): void;
  /** The kickstand snapping out or back. */
  stand(): void;
  /** Heaving a bike up onto its wheels. */
  lift(): void;
  stroke(): void;
}

export interface RideAudioFrame {
  dt: number;
  speed: number;
  topSpeed: number;
  throttle: number;
  brake: number;
  surface: "road" | "dirt" | "walk" | "grass";
  wheelie: boolean;
  airborne: boolean;
  paused: boolean;
  /** Crash tumble: silence the loops but keep the master live for the crash one-shot. */
  silent?: boolean;
  /** Off the bike: no motor or tires, and the place around you carries on. */
  afoot?: boolean;
  /** Rear tyre slip 0..1 (burnout): raises motor pitch and tyre noise at standstill. */
  slip?: number;
  /** How hot the brakes are, 0..1. Hot pads squeal. */
  heat?: number;
}

export interface RideAudio {
  resume(): void;
  update(f: RideAudioFrame): void;
  /** Traffic, train, tunnel and terrain around the bike, plus the score. */
  scene(f: SceneFrame): void;
  /** The player's own levels, 1 is normal. */
  setMix(motor: number, music: number, ambience: number, wind: number): void;
  landing(strength: number): void;
  /** One-shot crash impact, separate from the jump-landing thud. */
  crash(strength: number, what: Material): void;
  /** A bike going into the sea: a heavy slap, spray and the hiss after. */
  splash(strength: number): void;
  /** A driver leans on the horn: -1 (left) to 1 (right), metres away. */
  honk(side: number, gap: number, big: boolean): void;
  /** Another second held: 0 to 1 of the way up the combo, a step higher every time. */
  combo(share: number): void;
  /** Coin picked up: two short high notes. */
  chime(): void;
  /** Two short beeps: out of lane. Lower and rougher for off the road. */
  warn(off: boolean): void;
  /** Junkyard spin, boosts and breaking gold. */
  fx: SpinSounds & { power(): void; smash(big: boolean): void; grind(): void; whip(): void; thud(level: number): void; foot: FootSounds };
  /** Skid trail, every frame: above 0 the tyre screeches, or scrapes on `loose` ground. */
  setSkid(level: number, speed?: number, loose?: boolean): void;
  setMuted(m: boolean): void;
  /** Below the water: the whole mix goes muffled, as heard from under the sea. */
  setUnderwater(on: boolean): void;
  /** The game's sound for a video being made, or null when it is off. */
  capture(): MediaStream | null;
  dispose(): void;
  readonly muted: boolean;
  /** A crashed bike dragging along the ground: 0 to 1, every frame. `loose` is sand or grass. */
  setGrate(level: number, loose: boolean): void;
  /** Every other bike on the road, every frame. The nearest few are heard. */
  others(bikes: readonly HeardBike[], ear: Ear, dt: number): void;
  /** How many skids have been heard (one per trail event). */
  readonly skidStarts: number;
}

const MUTE_KEY = "amp.ride.muted";
/** Master ceiling; multiplied by the reader's volume preference (0..1). */
const CEILING = 0.32;
/** Cut-off of the low-pass that muffles everything while the camera is under water. */
const MUFFLE_HZ = 420;
const FADE = 0.025;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeMuted(m: boolean): void {
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    /* private mode: the in-memory state still applies for this ride */
  }
}

function audioCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

export function createRideAudio(genre: Genre = "techno"): RideAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  /** Sits after the master: wide open in air, a low-pass under water. */
  let muffle: BiquadFilterNode | null = null;
  let underwater = false;
  let noiseBuffer: AudioBuffer | null = null;

  let motorOsc: OscillatorNode | null = null;
  let whineOsc: OscillatorNode | null = null;
  let motorGain: GainNode | null = null;
  let motorCore: BiquadFilterNode | null = null;
  /** The recording, once it has loaded. The synthesized motor plays only if it cannot. */
  let motorLoops: MotorLoops | null = null;

  let tireSrc: AudioBufferSourceNode | null = null;
  let tireFilter: BiquadFilterNode | null = null;
  let tireGain: GainNode | null = null;

  let ambSrc: AudioBufferSourceNode | null = null;
  let ambFilter: BiquadFilterNode | null = null;
  let ambGain: GainNode | null = null;
  let ambLfo: OscillatorNode | null = null;
  let ambLfoGain: GainNode | null = null;

  /* The sound of being under water: a deep rolling bed with rising bubbles, heard only below the surface.
     It runs round the muffle filter and straight to the speakers, behind the master's volume and mute. */
  let waterSrc: AudioBufferSourceNode | null = null;
  let waterFilter: BiquadFilterNode | null = null;
  let waterSwell: BiquadFilterNode | null = null;
  let waterOut: GainNode | null = null;
  let waterLfo: OscillatorNode | null = null;
  let waterLfoGain: GainNode | null = null;
  let bubbleAt = 0;

  let city: CityAudio | null = null;
  let bike: BikeSounds | null = null;
  let mix = { motor: 1, music: 1, ambience: 1, wind: 1 };

  let volume = 0.6;
  try {
    volume = clamp(getPrefs().volume, 0, 1);
  } catch {
    volume = 0.6;
  }

  let started = false;
  let paused = true;
  let disposed = false;
  let muted = readMuted();

  const unsub = subscribe((p) => {
    volume = clamp(p.volume, 0, 1);
    applyMaster();
  });

  const unwatch = onAway(() => applyMaster());

  function targetGain(): number {
    if (disposed || !started || paused || muted || isAway()) return 0;
    return volume * CEILING;
  }

  function applyMaster(immediate = false): void {
    if (!master || !ctx) return;
    const target = targetGain();
    const now = ctx.currentTime;
    try {
      master.gain.cancelScheduledValues(now);
      if (immediate || target === 0) {
        master.gain.setTargetAtTime(target, now, target === 0 ? 0.008 : FADE);
      } else {
        master.gain.setTargetAtTime(target, now, FADE);
      }
    } catch {
      master.gain.value = target;
    }
    applyWater();
    if (target === 0) {
      if (ctx.state === "running") void ctx.suspend().catch(() => {});
    } else if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
  }

  /** Fades the under-water bed in below the surface and out again above it. */
  function applyWater(): void {
    if (!waterOut || !ctx) return;
    const on = underwater && targetGain() > 0;
    const target = on ? targetGain() * 1.35 : 0;
    try {
      waterOut.gain.setTargetAtTime(target, ctx.currentTime, on ? 0.14 : 0.08);
    } catch {
      waterOut.gain.value = target;
    }
  }

  /** One bubble: a short sine rising in pitch, heard only under water. */
  function bubble(): void {
    if (disposed || !ctx || !waterOut || ctx.state !== "running" || !started || paused || muted || !underwater) return;
    const c = ctx;
    const t = c.currentTime + Math.random() * 0.03;
    const osc = c.createOscillator();
    const g = c.createGain();
    const from = 170 + Math.random() * 230;
    const len = 0.09 + Math.random() * 0.09;
    osc.type = "sine";
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(from * (1.6 + Math.random() * 1.1), t + len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08 + Math.random() * 0.07, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.05);
    osc.connect(g).connect(waterOut);
    osc.start(t);
    osc.stop(t + len + 0.08);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        /* cleaned up */
      }
    };
  }

  function makeNoise(c: AudioContext): AudioBuffer {
    const len = Math.floor(c.sampleRate * 2);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const data = buf.getChannelData(0);
    /* Slightly pink-tinted noise: a little smoother than flat white for tire and city beds. */
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = clamp((b0 + b1 + b2 + white * 0.1848) * 0.22, -1, 1);
    }
    return buf;
  }

  function build(): boolean {
    if (ctx) return true;
    const Ctor = audioCtor();
    if (!Ctor) return false;
    try {
      ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = 0;
      muffle = ctx.createBiquadFilter();
      muffle.type = "lowpass";
      muffle.frequency.value = underwater ? MUFFLE_HZ : 20000;
      muffle.Q.value = 0.7;
      master.connect(muffle);
      muffle.connect(ctx.destination);
      noiseBuffer = makeNoise(ctx);

      /* ---------------- electric motor: the recording, over a synthesized stand-in ---------------- */
      const c = ctx;
      void loadMotor(c)
        .then((buffer) => {
          if (ctx !== c || !motorGain || !motorCore) return;
          motorLoops = createMotorLoops(c, motorGain, buffer);
          recording = buffer;
        })
        .catch(() => {
          /* No recording: the stand-in is only ever heard now, never under the real one. */
          if (ctx === c && motorCore && motorGain) motorCore.connect(motorGain);
        });
      motorCore = ctx.createBiquadFilter();
      motorCore.type = "lowpass";
      motorCore.frequency.value = 2400;
      motorCore.Q.value = 0.4;
      motorGain = ctx.createGain();
      motorGain.gain.value = 0;
      motorGain.connect(master);

      motorOsc = ctx.createOscillator();
      motorOsc.type = "sawtooth";
      motorOsc.frequency.value = 150;
      const coreLevel = ctx.createGain();
      coreLevel.gain.value = 0.42;
      motorOsc.connect(coreLevel);
      coreLevel.connect(motorCore);
      motorOsc.start();

      whineOsc = ctx.createOscillator();
      whineOsc.type = "sine";
      whineOsc.frequency.value = 300;
      const whineLevel = ctx.createGain();
      whineLevel.gain.value = 0.3;
      whineOsc.connect(whineLevel);
      whineLevel.connect(motorCore);
      whineOsc.start();

      /* ---------------- tire noise: one looped source through a switchable filter ---------------- */
      tireSrc = ctx.createBufferSource();
      tireSrc.buffer = noiseBuffer;
      tireSrc.loop = true;
      tireFilter = ctx.createBiquadFilter();
      tireFilter.type = "highpass";
      tireFilter.frequency.value = 1800;
      tireFilter.Q.value = 0.7;
      tireGain = ctx.createGain();
      tireGain.gain.value = 0;
      tireSrc.connect(tireFilter);
      tireFilter.connect(tireGain);
      tireGain.connect(master);
      tireSrc.start();

      /* ---------------- city ambience: quiet filtered bed with a slow swell ---------------- */
      ambSrc = ctx.createBufferSource();
      ambSrc.buffer = noiseBuffer;
      ambSrc.loop = true;
      ambFilter = ctx.createBiquadFilter();
      ambFilter.type = "bandpass";
      ambFilter.frequency.value = 260;
      ambFilter.Q.value = 0.55;
      ambGain = ctx.createGain();
      ambGain.gain.value = 0;
      ambSrc.connect(ambFilter);
      ambFilter.connect(ambGain);
      ambGain.connect(master);
      ambLfo = ctx.createOscillator();
      ambLfo.type = "sine";
      ambLfo.frequency.value = 0.13;
      ambLfoGain = ctx.createGain();
      ambLfoGain.gain.value = 0.006;
      ambLfo.connect(ambLfoGain);
      ambLfoGain.connect(ambGain.gain);
      ambLfo.start();
      ambSrc.start();

      /* ---------------- under the water: deep rolling noise with rising bubbles ---------------- */
      waterSrc = ctx.createBufferSource();
      waterSrc.buffer = noiseBuffer;
      waterSrc.loop = true;
      waterFilter = ctx.createBiquadFilter();
      waterFilter.type = "lowpass";
      waterFilter.frequency.value = 560;
      waterFilter.Q.value = 1.2;
      waterSwell = ctx.createBiquadFilter();
      waterSwell.type = "lowpass";
      waterSwell.frequency.value = 150;
      waterOut = ctx.createGain();
      waterOut.gain.value = 0;
      waterSrc.connect(waterFilter);
      waterFilter.connect(waterSwell);
      waterSwell.connect(waterOut);
      waterOut.connect(ctx.destination);
      /* A slow swell on the filter, so the water breathes and rolls. */
      waterLfo = ctx.createOscillator();
      waterLfo.type = "sine";
      waterLfo.frequency.value = 0.23;
      waterLfoGain = ctx.createGain();
      waterLfoGain.gain.value = 210;
      waterLfo.connect(waterLfoGain);
      waterLfoGain.connect(waterFilter.frequency);
      waterLfo.start();
      waterSrc.start();
      bike = createBikeSounds(ctx, master, noiseBuffer);
      city = createCityAudio(ctx, master, noiseBuffer, mix.music > 0, genre);
      city.setMusic(mix.music > 0, mix.music);
      return true;
    } catch {
      teardown();
      return false;
    }
  }

  /* The other bikes. Made the first time there is one, and quiet again when nobody says where they are. */
  let recording: AudioBuffer | null = null;
  let crowd: OtherBikes | null = null;
  let crowdAt = 0;
  function others(bikes: readonly HeardBike[], ear: Ear, dt: number): void {
    if (disposed || !started || paused || muted || !ctx || ctx.state !== "running" || !master || !noiseBuffer || !recording) return;
    if (!bikes.length && !crowd) return;
    crowd ??= createOtherBikes(ctx, master, noiseBuffer, recording);
    crowd.step(bikes, ear, dt, mix.motor);
    crowdAt = ctx.currentTime;
  }

  function teardown(): void {
    crowd?.dispose();
    crowd = null;
    recording = null;
    try {
      grate?.stop();
    } catch {
      /* already stopped */
    }
    grate = null;
    city?.dispose();
    city = null;
    bike?.dispose();
    bike = null;
    const stop = (n: AudioScheduledSourceNode | null) => {
      try {
        n?.stop();
      } catch {
        /* already stopped */
      }
      try {
        n?.disconnect();
      } catch {
        /* already disconnected */
      }
    };
    motorLoops?.stop();
    motorLoops = null;
    stop(motorOsc);
    stop(whineOsc);
    stop(tireSrc);
    stop(ambSrc);
    stop(ambLfo);
    stop(waterSrc);
    stop(waterLfo);
    for (const n of [motorGain, motorCore, tireFilter, tireGain, ambFilter, ambGain, ambLfoGain, waterFilter, waterSwell, waterOut, waterLfoGain, master, muffle]) {
      try {
        n?.disconnect();
      } catch {
        /* already disconnected */
      }
    }
    motorOsc = null;
    whineOsc = null;
    motorGain = null;
    motorCore = null;
    tireSrc = null;
    tireFilter = null;
    tireGain = null;
    ambSrc = null;
    ambFilter = null;
    ambGain = null;
    ambLfo = null;
    ambLfoGain = null;
    waterSrc = null;
    waterFilter = null;
    waterSwell = null;
    waterOut = null;
    waterLfo = null;
    waterLfoGain = null;
    master = null;
    muffle = null;
    noiseBuffer = null;
    const c = ctx;
    ctx = null;
    if (c) {
      try {
        void c.close().catch(() => {});
      } catch {
        /* context already closed */
      }
    }
  }

  function resume(): void {
    if (disposed) return;
    started = true;
    paused = false;
    if (!build() || !ctx) return;
    applyMaster();
  }

  function landing(strength: number): void {
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (!started || paused || muted) return;
    const amt = clamp(strength, 0, 1);
    if (amt <= 0.02) return;
    if (amt > 0.12) bike?.slap(amt);
    const c = ctx;
    const t = c.currentTime;

    /* Low body thump. */
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(118, t);
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.17);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.44 * amt), t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.34);
    osc.onended = () => {
      try {
        osc.disconnect();
        g.disconnect();
      } catch {
        /* cleaned up */
      }
    };

    /* A hard one bottoms the fork: a short ring of metal over the thump. */
    if (amt > 0.45) {
      for (const [hz, len, vol] of [[742, 0.2, 0.09], [1873, 0.16, 0.05], [3119, 0.1, 0.03]]) {
        const o = c.createOscillator();
        const v = c.createGain();
        o.type = "triangle";
        o.frequency.value = hz;
        v.gain.setValueAtTime(vol * amt, t + 0.02);
        v.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(v);
        v.connect(master);
        o.start(t + 0.02);
        o.stop(t + len + 0.02);
        o.onended = () => v.disconnect();
      }
    }

    /* Soft grit burst around the tire landing. */
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(620, t);
    lp.frequency.exponentialRampToValueAtTime(220, t + 0.14);
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.2 * amt), t + 0.006);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(master);
    src.start(t);
    src.stop(t + 0.18);
    src.onended = () => {
      try {
        src.disconnect();
        lp.disconnect();
        ng.disconnect();
      } catch {
        /* cleaned up */
      }
    };
  }

  function chime(): void {
    if (disposed || !ctx || !master || ctx.state !== "running" || paused || muted) return;
    const t = ctx.currentTime;
    for (const [hz, at] of [[988, 0], [1319, 0.07]] as const) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = hz;
      gain.gain.setValueAtTime(0.22, t + at);
      gain.gain.exponentialRampToValueAtTime(0.001, t + at + 0.16);
      osc.connect(gain).connect(master);
      osc.start(t + at);
      osc.stop(t + at + 0.18);
    }
  }

  /** One note: `from` Hz sliding to `to`, `at` seconds from now. */
  const note = (type: OscillatorType, from: number, to: number, at: number, secs: number, level: number) => {
    if (disposed || !ctx || !master || ctx.state !== "running" || paused || muted) return;
    const t = ctx.currentTime + at;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + secs);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(level, t + Math.min(0.012, secs / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + secs);
    osc.connect(g).connect(master);
    osc.start(t);
    osc.stop(t + secs + 0.02);
  };
  const hiss = (at: number, secs: number, hz: number, level: number, rise = false) => {
    if (disposed || !ctx || !master || !noiseBuffer || ctx.state !== "running" || paused || muted) return;
    const t = ctx.currentTime + at;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer;
    src.loop = true;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(rise ? hz / 4 : hz, t);
    bp.frequency.exponentialRampToValueAtTime(rise ? hz : hz / 4, t + secs);
    const g = ctx.createGain();
    g.gain.setValueAtTime(rise ? 0.0001 : level, t);
    g.gain.exponentialRampToValueAtTime(rise ? level : 0.0001, t + secs);
    src.connect(bp).connect(g).connect(master);
    src.start(t);
    src.stop(t + secs);
  };
  const vary = (lo: number, hi: number) => lo + Math.random() * (hi - lo);
  /** One boot: heel, then sole. Hard on the road, a crunch on dirt, a soft brush in grass. */
  const scuff = (ground: FootGroundKind, level: number, at: number) => {
    const k = vary(0.88, 1.14);
    if (ground === "road" || ground === "walk") {
      note("sine", 165 * k, 62, at, 0.07, 0.3 * level);
      hiss(at, 0.035, 2100 * k, 0.34 * level);
      hiss(at + 0.05, 0.05, 3200 * k, 0.13 * level);
    } else if (ground === "dirt") {
      note("sine", 120 * k, 48, at, 0.08, 0.26 * level);
      for (let i = 0; i < 4; i++) hiss(at + i * vary(0.014, 0.026), 0.035, vary(1500, 3800), vary(0.12, 0.28) * level);
    } else {
      note("sine", 98 * k, 42, at, 0.09, 0.28 * level);
      hiss(at, 0.13, 1250 * k, 0.2 * level);
      hiss(at + 0.05, 0.1, 4200 * k, 0.07 * level);
    }
  };
  /** Tools knocking together in the bag. */
  const rattle = (level: number, at: number) => {
    for (let i = 0; i < 3; i++) {
      const hz = vary(1900, 3600);
      note("triangle", hz, hz * 0.96, at + i * vary(0.02, 0.045), 0.05, level * vary(0.4, 1));
    }
  };
  /* A minor pentatonic run: the rarer the prize, the further up it climbs. */
  const LADDER = [220, 261.6, 329.6, 392, 440, 523.3, 659.3, 784, 880, 1046.5, 1318.5, 1568];
  const fx: RideAudio["fx"] = {
    press() {
      note("sine", 120, 28, 0, 0.7, 0.9);
      note("square", 70, 32, 0, 0.3, 0.2);
      hiss(0, 0.5, 2600, 0.8);
      hiss(0.45, 1, 3200, 0.25, true);
    },
    tick(k) {
      note("triangle", 700 + k * 900, 420 + k * 500, 0, 0.05, 0.16 + k * 0.16);
    },
    hush(secs) {
      hiss(0, secs, 5200, 0.35, true);
      note("sine", 55, 110, 0, secs, 0.5);
      for (let i = 0; i < Math.ceil(secs / 0.3); i++) note("sine", 62, 44, i * 0.3, 0.16, 0.6);
    },
    reveal(rank) {
      note("sine", 150, 34, 0, 0.9, 0.8);
      hiss(0, 0.5 + rank * 0.25, 6000, 0.35 + rank * 0.1);
      const n = 4 + rank * 2;
      for (let i = 0; i < n; i++) note(rank > 2 ? "sawtooth" : "triangle", LADDER[i], LADDER[i], 0.05 + i * 0.075, 0.5, rank > 2 ? 0.14 : 0.24);
      for (const i of rank > 2 ? [4, 6, 8, 11] : [4, 6]) note("triangle", LADDER[i], LADDER[i], 0.1 + n * 0.075, 0.9 + rank * 0.35, 0.18);
    },
    power() {
      for (const [i, hz] of [523, 659, 784, 1047].entries()) note("square", hz, hz, i * 0.05, 0.14, 0.1);
      hiss(0, 0.35, 4200, 0.25, true);
    },
    grind() {
      /* A hard edge catching: a crack, a low thump and a short clang. */
      hiss(0, 0.13, 3600 + Math.random() * 2600, 0.4);
      note("sawtooth", 120 + Math.random() * 60, 60, 0, 0.16, 0.2);
      note("triangle", 900 + Math.random() * 900, 700, 0.01, 0.12, 0.1);
    },
    /** A body landing: a low, dull thump, the slap of a jacket, and a knock inside the helmet. */
    thud(level) {
      const v = Math.min(1, Math.max(0.15, level));
      note("sine", 96 + Math.random() * 18, 34, 0, 0.26 + v * 0.16, 0.95 * v);
      note("triangle", 170, 58, 0, 0.1, 0.4 * v);
      hiss(0, 0.09 + v * 0.05, 520, 0.7 * v);
      if (v > 0.55) note("sine", 340, 190, 0.012, 0.07, 0.2 * v);
    },
    foot: {
      step(ground, pace) {
        const v = 0.45 + 0.55 * clamp(pace / 6.4, 0, 1);
        scuff(ground, v * vary(0.8, 1.1), 0);
        /* The toolbag shifts on the back now and then. */
        if (pace > 3 && Math.random() < 0.3) rattle(0.05 * v, 0.05);
      },
      grip(ground) {
        scuff(ground, vary(0.35, 0.5), 0);
        hiss(0.03, 0.14, 1100, 0.12);
        if (Math.random() < 0.4) rattle(0.06, 0.05);
      },
      jump(ground) {
        scuff(ground, 0.9, 0);
        hiss(0.02, 0.2, 900, 0.16, true);
        rattle(0.07, 0.06);
      },
      land(ground, speed) {
        const v = clamp(speed / 12, 0.25, 1);
        note("sine", 105 * vary(0.9, 1.1), 38, 0, 0.16 + v * 0.14, 0.75 * v);
        scuff(ground, 0.9 + v * 0.5, 0);
        scuff(ground, 0.6 + v * 0.3, vary(0.045, 0.08));
        rattle(0.14 * v, 0.03);
      },
      fall(ground, speed) {
        const v = clamp(speed / 9, 0.2, 1);
        /* The body first, then an elbow or a knee, then cloth sliding. */
        note("sine", 88 * vary(0.9, 1.15), 30, 0, 0.3 + v * 0.2, v);
        note("triangle", 190 * vary(0.9, 1.1), 62, 0, 0.09, 0.45 * v);
        hiss(0, 0.08, 1500, 0.6 * v);
        const second = vary(0.07, 0.13);
        note("sine", 130 * vary(0.9, 1.1), 48, second, 0.15, 0.55 * v);
        hiss(second, 0.06, 900, 0.4 * v);
        hiss(second + 0.03, 0.22 + v * 0.3, ground === "road" || ground === "walk" ? 2600 : 1100, 0.22 * v);
        if (v > 0.5) {
          /* The helmet shell knocks. */
          note("triangle", 620 * vary(0.9, 1.1), 410, 0.015, 0.06, 0.28 * v);
          rattle(0.2 * v, 0.1);
        }
      },
      stand() {
        note("triangle", 1250 * vary(0.94, 1.06), 900, 0, 0.05, 0.3);
        note("sine", 420, 210, 0.01, 0.08, 0.35);
        rattle(0.08, 0.03);
      },
      lift() {
        hiss(0, 0.5, 700, 0.14, true);
        rattle(0.16, 0.12);
        rattle(0.1, 0.7);
      },
      getUp(ground) {
        /* Gloves, two pushes, then a boot planted. Timed to `rising`. */
        scuff(ground, 0.45, 0.42);
        hiss(0.5, 0.4, 700, 0.1, true);
        scuff(ground, 0.5, 1.05);
        hiss(1.1, 0.45, 800, 0.12, true);
        rattle(0.08, 1.3);
        scuff(ground, 0.8, 1.75);
        scuff(ground, 0.6, 2.25);
      },
      stroke() {
        hiss(0, 0.5, 950 * vary(0.8, 1.2), 0.2, true);
        hiss(0.42, 0.5, 1300, 0.16);
        for (let i = 0; i < 3; i++) note("sine", vary(380, 620), vary(700, 1000), 0.3 + i * vary(0.06, 0.12), 0.06, 0.05);
      },
    },
    whip() {
      hiss(0, 0.28, 2400, 0.4);
    },
    smash(big) {
      note("sine", big ? 130 : 210, 40, 0, big ? 0.4 : 0.2, big ? 0.8 : 0.35);
      hiss(0, big ? 0.45 : 0.2, 5200, big ? 0.6 : 0.35);
      for (let i = 0; i < (big ? 6 : 3); i++) note("triangle", 1500 + i * 310, 1400 + i * 300, 0.03 + i * 0.035, 0.22, 0.12);
    },
  };

  function crash(strength: number, what: Material): void {
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (!started || paused || muted) return;
    playImpact(ctx, master, noiseBuffer, what, clamp(strength, 0.25, 1.4));
  }

  function splash(strength: number): void {
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (!started || paused || muted) return;
    playImpact(ctx, master, noiseBuffer, "water", clamp(strength, 0.25, 1.4));
  }

  /* Metal over tarmac: a deep growl, a harsh rasp, two notes the metal rings at, a high tearing edge
     and a squeal that wanders with the speed. Loud on purpose (owner's call). Made on the first scrape and kept. On sand it is only a dull hiss. */
  let grate: { gain: GainNode; rasp: BiquadFilterNode; growl: GainNode; ring: GainNode; edge: GainNode; squeal: OscillatorNode; squealGain: GainNode; stop(): void } | null = null;
  let grating = false;
  function setGrate(level: number, loose: boolean): void {
    const want = clamp(level, 0, 1);
    if (!want && !grating) return;
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (want && !grate) {
      const c = ctx;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      src.loop = true;
      const gain = c.createGain();
      gain.gain.value = 0;
      const rasp = c.createBiquadFilter();
      rasp.type = "bandpass";
      rasp.Q.value = 1.6;
      const tear = c.createBiquadFilter();
      tear.type = "bandpass";
      tear.frequency.value = 5200;
      tear.Q.value = 3.5;
      const edge = c.createGain();
      const squeal = c.createOscillator();
      squeal.type = "sawtooth";
      const thin = c.createBiquadFilter();
      thin.type = "bandpass";
      thin.frequency.value = 2400;
      thin.Q.value = 5;
      const squealGain = c.createGain();
      src.connect(rasp).connect(gain);
      const deep = c.createBiquadFilter();
      deep.type = "lowpass";
      deep.frequency.value = 210;
      const growl = c.createGain();
      src.connect(deep).connect(growl).connect(gain);
      const ring = c.createGain();
      for (const hz of [1870, 3140]) {
        const bell = c.createBiquadFilter();
        bell.type = "bandpass";
        bell.frequency.value = hz;
        bell.Q.value = 22;
        src.connect(bell).connect(ring);
      }
      ring.connect(gain);
      src.connect(tear).connect(edge).connect(gain);
      squeal.connect(thin).connect(squealGain).connect(gain);
      gain.connect(master);
      src.start(0, Math.random());
      squeal.start();
      grate = {
        gain, rasp, growl, ring, edge, squeal, squealGain,
        stop() {
          src.stop();
          squeal.stop();
          gain.disconnect();
        },
      };
    }
    if (!grate) return;
    grating = want > 0;
    const t = ctx.currentTime;
    /* Never steady: it catches and skips the way a bar end does. */
    const catching = 0.55 + Math.random() * 0.45;
    grate.gain.gain.setTargetAtTime(want ? (0.45 + want * 0.95) * catching * (loose ? 0.5 : 1) : 0, t, want ? 0.02 : 0.07);
    if (!want) return;
    grate.rasp.frequency.setTargetAtTime(loose ? 480 + want * 260 : 1050 + want * 1300 + Math.random() * 500, t, 0.03);
    grate.growl.gain.setTargetAtTime(0.35 + want * 0.4, t, 0.03);
    grate.ring.gain.setTargetAtTime(loose ? 0 : (1.6 + want * 2.4) * (0.4 + Math.random() * 0.6), t, 0.02);
    grate.edge.gain.setTargetAtTime(loose ? 0 : 0.35 + want * 0.5, t, 0.03);
    grate.squeal.frequency.setTargetAtTime(560 + want * 700 + Math.random() * 180, t, 0.04);
    grate.squealGain.gain.setTargetAtTime(loose ? 0 : 0.05 + Math.random() * 0.12, t, 0.03);
  }

  /* A locked or sliding tyre screeches for as long as it slides. Driven by the same event as the
     rubber trail, so the two always agree. */
  let skidOn = false;
  let skidStarts = 0;
  function setSkid(level: number, speed = 0, loose = false): void {
    if (level <= 0 && !skidOn) return;
    if (disposed || !bike || !started || ctx?.state !== "running") return;
    if (level > 0 && !skidOn) skidStarts += 1;
    skidOn = level > 0;
    bike.skid(level, speed, loose);
  }

  function update(f: RideAudioFrame): void {
    if (disposed) return;
    const wantPaused = !!f.paused;
    if (wantPaused && !paused) {
      paused = true;
      applyMaster();
    } else if (!wantPaused && paused && started) {
      paused = false;
      applyMaster();
    }
    if (crowd && ctx && ctx.currentTime - crowdAt > 0.3) {
      crowd.hush();
      crowdAt = Infinity;
    }
    if (underwater && f.dt > 0) {
      bubbleAt -= f.dt;
      if (bubbleAt <= 0) {
        bubbleAt = 0.14 + Math.random() * 0.5;
        bubble();
      }
    }
    if (f.silent) {
      /* Crash tumble: fade the motor, tyres, city bed and skid loop to zero, but do not
         pause the master. Pausing here would drop the master gain within a few ms and
         cut off the crash cue that startCrash() just fired. */
      skidOn = false;
      city?.hush();
      bike?.hush();
      if (ctx && started && !paused && !muted) {
        const st = ctx.currentTime;
        for (const g of [motorGain, tireGain, ambGain]) {
          if (g) g.gain.setTargetAtTime(0, st, 0.02);
        }
      }
      return;
    }
    if (!ctx || !started || paused || muted) {
      /* Keep the context suspended while paused or muted (guards a late resume race). */
      if (ctx && started && (paused || muted)) applyMaster();
      return;
    }
    if (f.afoot) {
      skidOn = false;
      bike?.hush();
      motorGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      tireGain?.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
      ambGain?.gain.setTargetAtTime(0.032, ctx.currentTime, 0.4);
      return;
    }
    if (!motorGain || !motorOsc || !whineOsc || !motorCore || !tireFilter || !tireGain || !ambGain) return;

    const now = ctx.currentTime;
    const top = Math.max(1, f.topSpeed);
    const ratio = clamp(f.speed / top, 0, 1.25);
    const throttle = clamp(f.throttle, 0, 1);
    const brake = clamp(f.brake, 0, 1);
    const airborne = !!f.airborne;
    const slip = clamp(f.slip ?? 0, 0, 1);

    /* Load rises with throttle and falls a little at speed; unloaded wheel in the air.
       A burnout keeps the motor loaded and spinning hard while the bike stands still. */
    const load = clamp(throttle * (1 - 0.5 * Math.min(1, ratio)) + Math.min(1, ratio) * 0.18 + slip * 0.55, 0, 1.4);
    const airMul = airborne ? 0.62 : 1;

    /* Pitch climbs with speed, with a small throttle/load lift so the motor answers the grip;
       tyre slip spins the motor up toward its upper rev range without road speed. */
    const base = 132 + Math.min(1, ratio) * 860 + throttle * (110 + Math.min(1, ratio) * 150) + load * 60 + slip * 430;
    const freq = clamp(base, 90, 1500);
    motorOsc.frequency.setTargetAtTime(freq, now, 0.055);
    whineOsc.frequency.setTargetAtTime(freq * 2.02, now, 0.055);
    motorCore.frequency.setTargetAtTime(1300 + freq * 1.15, now, 0.08);

    const motorLevel = (0.055 + load * 0.21 + Math.min(1, ratio) * 0.05) * airMul * (brake > 0.2 && slip < 0.5 ? 0.75 : 1);
    if (motorLoops) {
      /* A real motor is silent standing still, and turns exactly as fast as the wheel does. */
      const turn = clamp(ratio + slip * (0.75 - Math.min(0.75, ratio)) + (airborne ? throttle * 0.08 : 0), 0, 1.25);
      motorLoops.set(turn, Math.max(throttle, slip) * (airborne ? 0.6 : 1), now);
      const awake = clamp(turn * 14, 0, 1);
      motorGain.gain.setTargetAtTime(clamp(motorLevel * 1.7 + 0.04, 0, 0.62) * awake * mix.motor, now, 0.045);
    } else {
      motorGain.gain.setTargetAtTime(clamp(motorLevel, 0, 0.42) * mix.motor, now, 0.045);
    }

    /* Tire noise character by surface and speed. */
    const onPavement = f.surface === "road" || f.surface === "walk";
    const ground = airborne ? 0 : 1;
    const speedFactor = Math.min(1.25, ratio * 1.5);
    const dirt = f.surface === "dirt" || f.surface === "grass";
    try {
      tireFilter.type = onPavement ? "highpass" : "lowpass";
      tireFilter.frequency.setTargetAtTime(
        onPavement ? 1450 + speedFactor * 1100 : (dirt ? 470 : 380) + speedFactor * 260,
        now,
        0.06,
      );
      tireFilter.Q.setTargetAtTime(onPavement ? 0.65 : dirt ? 0.95 : 0.8, now, 0.08);
    } catch {
      /* very old engines: keep the default filter */
    }
    const tireLevel =
      (onPavement ? 0.155 : dirt ? 0.14 : 0.115) * Math.max(speedFactor, slip * 0.9) * (brake > 0.3 ? 1.12 : 1) * ground * (1 + slip * 0.5);
    tireGain.gain.setTargetAtTime(clamp(tireLevel, 0, 0.26), now, 0.06);

    bike?.step({ speed: f.speed, load: Math.max(throttle, slip), brake, heat: f.heat ?? 0, airborne });

    /* Quiet city bed whenever the ride is live. */
    ambGain.gain.setTargetAtTime(0.032, now, 0.4);
  }

  function scene(f: SceneFrame): void {
    if (disposed || !started || paused || muted || ctx?.state !== "running") return;
    city?.step(f);
  }

  function setMix(motor: number, level: number, ambience: number, wind: number): void {
    if (mix.motor === motor && mix.music === level && mix.ambience === ambience && mix.wind === wind) return;
    mix = { motor, music: level, ambience, wind };
    city?.setMusic(level > 0, level);
    city?.setLevels(ambience, wind);
  }

  function setMuted(m: boolean): void {
    if (disposed) return;
    muted = m;
    writeMuted(m);
    if (ctx) {
      if (m) {
        applyMaster();
      } else if (started) {
        paused = false;
        applyMaster();
      }
    }
  }

  function setUnderwater(on: boolean): void {
    if (underwater === on) return;
    underwater = on;
    if (!ctx || !muffle) return;
    try {
      muffle.frequency.setTargetAtTime(on ? MUFFLE_HZ : 20000, ctx.currentTime, 0.06);
    } catch {
      muffle.frequency.value = on ? MUFFLE_HZ : 20000;
    }
    applyWater();
    /* Going under: a couple of bubbles gurgle up at once. */
    if (on) {
      bubbleAt = 0;
      bubble();
      bubble();
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    started = false;
    paused = true;
    unsub();
    unwatch();
    teardown();
  }

  return {
    resume,
    update,
    scene,
    setMix,
    landing,
    chime,
    warn(off) {
      const hz = off ? 330 : 620;
      for (const at of [0, 0.15]) note(off ? "sawtooth" : "square", hz, hz * 0.97, at, 0.11, off ? 0.16 : 0.11);
    },
    combo(share) {
      const f = 440 * 2 ** ([0, 2, 4, 7, 9, 12, 14, 16, 19][Math.round(clamp(share, 0, 1) * 8)] / 12);
      note("triangle", f * 1.5, f * 1.5, 0, 0.12, 0.2);
      note("triangle", f * 2, f * 2, 0.055, 0.24, 0.22);
      if (share >= 1) for (const [i, k] of [2, 2.5, 3, 4].entries()) note("sine", f * k, f * k, 0.09 + i * 0.045, 0.3, 0.14);
    },
    fx,
    crash,
    splash,
    honk(side, gap, big) {
      if (disposed || !started || paused || muted || ctx?.state !== "running") return;
      city?.honk(side, gap, big);
    },
    setSkid,
    setGrate,
    others,
    setMuted,
    setUnderwater,
    capture() {
      if (disposed || !ctx || !master || muted || ctx.state !== "running" || targetGain() <= 0) return null;
      const out = ctx.createMediaStreamDestination();
      /* The video gets full level, whatever the volume is set to here. */
      const level = ctx.createGain();
      level.gain.value = 0.8 / targetGain();
      master.connect(level).connect(out);
      out.stream.getAudioTracks()[0]?.addEventListener("ended", () => level.disconnect());
      return out.stream;
    },
    dispose,
    get muted() {
      return muted;
    },
    get skidStarts() {
      return skidStarts;
    },
  };
}
