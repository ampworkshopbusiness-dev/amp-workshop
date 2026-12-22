/**
 * Ride Your Setup game audio — synthesized live with the Web Audio API.
 *
 * No audio files are shipped. Every cue is built from oscillators and one shared
 * noise buffer:
 *
 *   - Motor: an inverter-like electric whine (sawtooth core plus a quiet sine
 *     harmonic) whose pitch and gain follow speed, throttle and load. No low
 *     combustion rumble.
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
import { getPrefs, subscribe } from "../lib/prefs";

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
  /** Rear tyre slip 0..1 (burnout): raises motor pitch and tyre noise at standstill. */
  slip?: number;
}

export interface RideAudio {
  resume(): void;
  update(f: RideAudioFrame): void;
  landing(strength: number): void;
  /** One-shot crash impact, separate from the jump-landing thud. */
  crash(strength: number): void;
  /** Coin picked up: two short high notes. */
  chime(): void;
  /** Skid-trail event: level > 0 starts one short screech; 0 eases it out. */
  setSkid(level: number): void;
  setMuted(m: boolean): void;
  dispose(): void;
  readonly muted: boolean;
  /** How many short skid screeches have been triggered (one per trail event). */
  readonly skidStarts: number;
}

const MUTE_KEY = "amp.ride.muted";
/** Master ceiling; multiplied by the reader's volume preference (0..1). */
const CEILING = 0.32;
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

export function createRideAudio(): RideAudio {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let noiseBuffer: AudioBuffer | null = null;

  let motorOsc: OscillatorNode | null = null;
  let whineOsc: OscillatorNode | null = null;
  let motorGain: GainNode | null = null;
  let motorCore: BiquadFilterNode | null = null;

  let tireSrc: AudioBufferSourceNode | null = null;
  let tireFilter: BiquadFilterNode | null = null;
  let tireGain: GainNode | null = null;

  let ambSrc: AudioBufferSourceNode | null = null;
  let ambFilter: BiquadFilterNode | null = null;
  let ambGain: GainNode | null = null;
  let ambLfo: OscillatorNode | null = null;
  let ambLfoGain: GainNode | null = null;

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

  function targetGain(): number {
    if (disposed || !started || paused || muted) return 0;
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
    if (target === 0) {
      if (ctx.state === "running") void ctx.suspend().catch(() => {});
    } else if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }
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
      master.connect(ctx.destination);
      noiseBuffer = makeNoise(ctx);

      /* ---------------- electric motor: saw core + sine whine, low-passed ---------------- */
      motorCore = ctx.createBiquadFilter();
      motorCore.type = "lowpass";
      motorCore.frequency.value = 2400;
      motorCore.Q.value = 0.4;
      motorGain = ctx.createGain();
      motorGain.gain.value = 0;
      motorCore.connect(motorGain);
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
      return true;
    } catch {
      teardown();
      return false;
    }
  }

  function teardown(): void {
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
    stop(motorOsc);
    stop(whineOsc);
    stop(tireSrc);
    stop(ambSrc);
    stop(ambLfo);
    for (const n of [motorGain, motorCore, tireFilter, tireGain, ambFilter, ambGain, ambLfoGain, master]) {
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
    master = null;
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
    if (ctx.state === "suspended") void ctx.resume().catch(() => {});
    applyMaster();
  }

  function landing(strength: number): void {
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (!started || paused || muted) return;
    const amt = clamp(strength, 0, 1);
    if (amt <= 0.02) return;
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

  function crash(strength: number): void {
    if (disposed || !ctx || !master || !noiseBuffer) return;
    if (!started || paused || muted) return;
    const amt = clamp(strength, 0.25, 1.4);
    const c = ctx;
    const t = c.currentTime;

    /* Low chassis boom. */
    const boom = c.createOscillator();
    const bg = c.createGain();
    boom.type = "sine";
    boom.frequency.setValueAtTime(96, t);
    boom.frequency.exponentialRampToValueAtTime(30, t + 0.36);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.62 * amt), t + 0.01);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.52);
    boom.connect(bg);
    bg.connect(master);
    boom.start(t);
    boom.stop(t + 0.55);
    boom.onended = () => {
      try {
        boom.disconnect();
        bg.disconnect();
      } catch {
        /* cleaned up */
      }
    };

    /* Crunching grit burst (bike and ground). */
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const bp = c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.setValueAtTime(1400, t);
    bp.frequency.exponentialRampToValueAtTime(320, t + 0.34);
    bp.Q.value = 0.7;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.0001, t);
    ng.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.42 * amt), t + 0.008);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
    src.connect(bp);
    bp.connect(ng);
    ng.connect(master);
    src.start(t);
    src.stop(t + 0.45);
    src.onended = () => {
      try {
        src.disconnect();
        bp.disconnect();
        ng.disconnect();
      } catch {
        /* cleaned up */
      }
    };

    /* Short metallic clank. */
    const clank = c.createOscillator();
    const cg = c.createGain();
    clank.type = "triangle";
    clank.frequency.setValueAtTime(430 + amt * 120, t);
    clank.frequency.exponentialRampToValueAtTime(160, t + 0.14);
    cg.gain.setValueAtTime(0.0001, t);
    cg.gain.exponentialRampToValueAtTime(Math.max(0.0002, 0.16 * amt), t + 0.005);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    clank.connect(cg);
    cg.connect(master);
    clank.start(t);
    clank.stop(t + 0.22);
    clank.onended = () => {
      try {
        clank.disconnect();
        cg.disconnect();
      } catch {
        /* cleaned up */
      }
    };
  }

  /* Skid screech: one looped noise source through a band-pass, created on first use.
     `setSkid(level)` is driven by the skid-trail event: the first frame with a trail
     (level > 0) plays ONE short, subdued burst (peak 0.14, well under the 0.62 crash
     impact); later frames and new trail segments do nothing until the tyres grip again
     (level 0), which eases the gain out. Pause and mute already drop the master gain
     to zero, so the screech stays silent then. */
  let skidSrc: AudioBufferSourceNode | null = null;
  let skidGain: GainNode | null = null;
  let skidOn = false;
  let skidStarts = 0;
  function setSkid(level: number): void {
    const want = clamp(level, 0, 1);
    if (want > 0) {
      if (skidOn) return;
      if (disposed || !ctx || !master || !noiseBuffer) return;
      if (!started || ctx.state !== "running") return;
      if (!skidSrc) {
        try {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuffer;
          src.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = "bandpass";
          bp.frequency.value = 1750;
          bp.Q.value = 1.4;
          const g = ctx.createGain();
          g.gain.value = 0.0001;
          src.connect(bp);
          bp.connect(g);
          g.connect(master);
          src.start();
          skidSrc = src;
          skidGain = g;
        } catch {
          return;
        }
      }
      if (!skidGain) return;
      skidOn = true;
      skidStarts += 1;
      const t = ctx.currentTime;
      const g = skidGain.gain;
      const peak = 0.03 + want * 0.11;
      try {
        g.cancelScheduledValues(t);
      } catch {
        /* older engines */
      }
      g.setValueAtTime(0.0001, t);
      g.linearRampToValueAtTime(peak, t + 0.018);
      g.exponentialRampToValueAtTime(0.0001, t + 0.36);
      return;
    }
    if (!skidOn) return;
    skidOn = false;
    if (skidGain && ctx) {
      const t = ctx.currentTime;
      try {
        skidGain.gain.cancelScheduledValues(t);
      } catch {
        /* older engines */
      }
      skidGain.gain.setTargetAtTime(0.0001, t, 0.045);
    }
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
    if (f.silent) {
      /* Crash tumble: fade the motor, tyres, city bed and skid loop to zero, but do not
         pause the master. Pausing here would drop the master gain within a few ms and
         cut off the crash cue that startCrash() just fired. */
      skidOn = false;
      if (ctx && started && !paused && !muted) {
        const st = ctx.currentTime;
        for (const g of [motorGain, tireGain, ambGain, skidGain]) {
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
    motorGain.gain.setTargetAtTime(clamp(motorLevel, 0, 0.42), now, 0.045);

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

    /* Quiet city bed whenever the ride is live. */
    ambGain.gain.setTargetAtTime(0.032, now, 0.4);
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
        if (ctx.state === "suspended") void ctx.resume().catch(() => {});
        applyMaster();
      }
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;
    started = false;
    paused = true;
    unsub();
    teardown();
  }

  return {
    resume,
    update,
    landing,
    chime,
    crash,
    setSkid,
    setMuted,
    dispose,
    get muted() {
      return muted;
    },
    get skidStarts() {
      return skidStarts;
    },
  };
}
