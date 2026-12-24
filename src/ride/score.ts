/**
 * The music for each map, written in code and played on the game's own synth: calm ambient on the
 * mountain, dark acid techno in the city, rally house on the strip and hip hop on the dirt track
 * and drum and bass on the circuit.
 * The loud ones run through a saturator, so their bass still reads on a phone speaker.
 */
export type Genre = "ambient" | "techno" | "rally" | "hiphop" | "dnb";

export interface Score {
  /** Call often: lays down the next notes a little ahead of time. */
  step(): void;
  dispose(): void;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
/** The same number every time for the same step, so a phrase repeats like a phrase. */
const dice = (n: number) => {
  const x = Math.sin(n * 127.1 + 11.7) * 43758.5453;
  return x - Math.floor(x);
};

export function createScore(c: AudioContext, out: AudioNode, noise: AudioBuffer, genre: Genre): Score {
  const nodes: AudioNode[] = [];
  const keep = <N extends AudioNode>(n: N): N => (nodes.push(n), n);
  const bus = keep(c.createGain());
  if (genre === "ambient") bus.connect(out);
  else {
    /* Drive, then squeeze: louder and thicker without ever clipping. */
    const curve = new Float32Array(1025);
    for (let i = 0; i < 1025; i++) curve[i] = Math.tanh((i / 512 - 1) * 2.2) / Math.tanh(2.2);
    const drive = keep(c.createWaveShaper());
    drive.curve = curve;
    const squeeze = keep(c.createDynamicsCompressor());
    squeeze.threshold.value = -16;
    squeeze.ratio.value = 5;
    squeeze.attack.value = 0.004;
    squeeze.release.value = 0.11;
    /* Deep bass is wasted on small speakers, so the weight sits a little higher up. */
    const bite = keep(c.createBiquadFilter());
    bite.type = "highshelf";
    bite.frequency.value = 900;
    bite.gain.value = 4;
    bus.connect(drive).connect(bite).connect(squeeze).connect(out);
  }
  /** Everything but the drums ducks under each kick, which is what makes it pump. */
  const pump = keep(c.createGain());
  pump.connect(bus);
  const duck = (at: number, depth: number, len: number) => {
    pump.gain.setValueAtTime(depth, at);
    pump.gain.linearRampToValueAtTime(1, at + len);
  };
  /* One echo for everything that wants space. */
  const echo = keep(c.createDelay(2));
  const back = keep(c.createGain());
  const soft = keep(c.createBiquadFilter());
  soft.type = "lowpass";
  soft.frequency.value = 2400;
  const wet = keep(c.createGain());
  wet.gain.value = 0.5;
  echo.connect(soft).connect(back).connect(echo);
  soft.connect(wet).connect(bus);

  interface Tone {
    type?: OscillatorType;
    f: number;
    at: number;
    len: number;
    level: number;
    /** Filter: where it opens to, where it closes to, and how much it rings. */
    cut?: number;
    end?: number;
    q?: number;
    attack?: number;
    send?: number;
    detune?: number;
    /** Slide here over the note. */
    to?: number;
  }
  const tone = ({ type = "triangle", f, at, len, level, cut = 2000, end = cut, q = 0.7, attack = 0.005, send = 0, detune = 0, to }: Tone) => {
    const o = c.createOscillator();
    const b = c.createBiquadFilter();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + len * 0.8);
    o.detune.value = detune;
    b.type = "lowpass";
    b.Q.value = q;
    b.frequency.setValueAtTime(cut, at);
    b.frequency.exponentialRampToValueAtTime(Math.max(40, end), at + len);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + attack);
    g.gain.setTargetAtTime(0.0001, at + Math.max(attack, len * 0.55), len * 0.18);
    o.connect(b).connect(g).connect(pump);
    if (send) {
      const s = c.createGain();
      s.gain.value = send;
      g.connect(s).connect(echo);
    }
    o.start(at);
    o.stop(at + len + 0.35);
    o.onended = () => g.disconnect();
  };
  const burst = (type: BiquadFilterType, f: number, at: number, len: number, level: number, send = 0, q = 0.8) => {
    const s = c.createBufferSource();
    const b = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = noise;
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0004, at + len);
    s.connect(b).connect(g).connect(bus);
    if (send) {
      const w = c.createGain();
      w.gain.value = send;
      g.connect(w).connect(echo);
    }
    s.start(at, dice(at) * 1.2, len + 0.02);
    s.onended = () => g.disconnect();
  };
  const kick = (at: number, level: number, top = 150, low = 44, len = 0.26) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.frequency.setValueAtTime(top, at);
    o.frequency.exponentialRampToValueAtTime(low, at + 0.07);
    g.gain.setValueAtTime(level, at);
    g.gain.exponentialRampToValueAtTime(0.0004, at + len);
    o.connect(g).connect(bus);
    o.start(at);
    o.stop(at + len + 0.02);
    o.onended = () => g.disconnect();
    burst("highpass", 3000, at, 0.012, level * 0.25);
  };
  /** A bass note with a second voice an octave up, for speakers that cannot reach the first. */
  const bass = (midi: number, at: number, len: number, level: number, cut: number, q = 4) => {
    tone({ type: "sawtooth", f: hz(midi), at, len, level, cut, end: cut * 0.3, q });
    tone({ type: "square", f: hz(midi + 12), at, len: len * 0.9, level: level * 0.4, cut: cut * 1.5, end: cut * 0.5, q: 1 });
  };
  const clap = (at: number, level: number) => {
    for (const late of [0, 0.011, 0.024]) burst("bandpass", 1500, at + late, late ? 0.16 : 0.03, level, 0.12, 1.1);
  };

  /* Each player gets (step in the bar, bar number, time) sixteen times a bar. */
  type Player = (i: number, bar: number, at: number) => void;

  /** Slow pads and a few bells: nothing to hurry for. */
  const ambient: Player = (i, bar, at) => {
    const chords = [
      [38, 57, 62, 66, 73],
      [43, 59, 62, 66, 69],
      [35, 57, 61, 66, 69],
      [40, 55, 59, 64, 66],
    ];
    const chord = chords[bar % 4];
    if (i === 0) {
      for (const m of chord.slice(1)) for (const d of [-6, 6]) tone({ type: "triangle", f: hz(m), at, len: 11.5, level: 0.05, cut: 700, end: 420, attack: 3.4, send: 0.35, detune: d });
      tone({ type: "sine", f: hz(chord[0]), at, len: 11, level: 0.15, cut: 300, attack: 2 });
    }
    if (dice(bar * 16 + i) < 0.24) tone({ type: "sine", f: hz(chord[1 + Math.floor(dice(bar * 31 + i * 7) * 4)] + 12), at, len: 2.6, level: 0.055, cut: 3000, end: 900, attack: 0.02, send: 0.9 });
    /* A breath of air through the trees. */
    if (i === 8 && bar % 2) burst("bandpass", 620, at, 5, 0.03, 0.3, 0.4);
  };

  /** 138 beats a minute in a cellar: a rolling bass, driving hats, and a line that squelches. */
  const RIFFS = [
    [0, 0, 12, 0, 3, 0, 12, 10, 0, 0, 15, 0, 1, 0, 12, 13],
    [0, 12, 0, 3, 0, 3, 12, 0, 13, 0, 0, 1, 12, 0, 10, 15],
  ];
  const techno: Player = (i, bar, at) => {
    const loop = bar % 16;
    const fill = loop === 7 || loop === 15;
    const cut = fill && i >= 8;
    if (!cut && i % 4 === 0) {
      kick(at, 0.8, 200, 48, 0.24);
      duck(at, 0.35, 0.17);
    }
    if (cut) burst("bandpass", 900 + i * 220, at, 0.06, 0.1 + i * 0.014);
    if (i % 4) bass(33 + (loop >= 8 && i > 11 ? 3 : 0), at, 0.1, i % 4 === 2 ? 0.2 : 0.14, 620);
    if (i % 4 === 2) burst("highpass", 7200, at, 0.09, 0.26);
    burst("highpass", 9800, at, 0.024, i % 2 ? 0.11 : 0.06);
    if (i % 8 === 4) clap(at, 0.3);
    if (loop >= 4 && (i === 7 || i === 15)) burst("bandpass", 2400, at, 0.05, 0.16, 0.3, 3);
    /* The filter climbs for eight bars, falls, then climbs again. It never closes right down. */
    const open = 0.3 + 0.7 * (0.5 - 0.5 * Math.cos(((bar + i / 16) / 16) * Math.PI * 2));
    const step = RIFFS[Math.floor(bar / 4) % 2][i];
    if (dice((bar % 4) * 16 + i) < 0.86) {
      const hot = i % 5 === 0;
      tone({ type: "sawtooth", f: hz(45 + step), at, len: hot ? 0.2 : 0.11, level: hot ? 0.2 : 0.13, cut: 520 + open * 3400 + (hot ? 1100 : 0), end: 260 + open * 420, q: 12, send: hot ? 0.3 : 0.08, to: hot ? hz(45 + step + (i % 2 ? 1 : 0)) : undefined });
    }
    /* Rave stabs, on the off beat of the off beat. */
    if (loop >= 4 && [3, 6, 11, 14].includes(i) && !cut) for (const m of [57, 60, 64]) tone({ type: "sawtooth", f: hz(m + (loop >= 12 ? 1 : 0)), at, len: 0.12, level: 0.06, cut: 3600, end: 700, q: 3, send: 0.3 });
    if (fill && i === 0) tone({ type: "sawtooth", f: 180, to: 1900, at, len: 1.7, level: 0.07, cut: 4200, attack: 0.9, send: 0.3 });
    if (loop % 8 === 0 && i === 0 && bar) burst("highpass", 3800, at, 1.4, 0.3, 0.2);
  };

  /** 146 and full throttle: rave stabs, an off-beat bass, a big hook and a siren into every drop. */
  const STABS = [
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [48, 55, 60, 64],
    [55, 59, 62, 67],
  ];
  /** The hook, in notes above the A it is built on. Zero is a rest. */
  const HOOK = [24, 0, 24, 27, 0, 24, 0, 31, 0, 29, 0, 27, 24, 0, 22, 0];
  const rally: Player = (i, bar, at) => {
    const loop = bar % 16;
    const build = loop >= 14;
    const chord = STABS[Math.floor(bar / 2) % 4];
    if (!build && i % 4 === 0) {
      kick(at, 0.85, 210, 52, 0.2);
      duck(at, 0.3, 0.16);
    }
    if (build && i % (loop === 15 ? 1 : 2) === 0) burst("bandpass", 1300 + i * 60 + (loop - 14) * 900, at, 0.07, 0.22 + (loop - 14) * 0.08);
    if (!build && i % 8 === 4) clap(at, 0.42);
    if (i % 4 === 2) burst("highpass", 7000, at, 0.1, 0.3);
    if (i % 2 === 1) burst("highpass", 9500, at, 0.03, 0.13);
    if (!build && i % 4 !== 0) bass(chord[0] - 24, at, 0.1, i % 4 === 2 ? 0.3 : 0.17, 1000);
    if ([0, 3, 6, 10, 12].includes(i) && !(build && i > 6)) for (const m of chord) for (const d of [-12, 12]) tone({ type: "sawtooth", f: hz(m + 12), at, len: 0.15, level: 0.062, cut: 5200, end: 1200, q: 2, send: 0.18, detune: d });
    if (loop >= 4 && !build && HOOK[i]) for (const d of [-7, 7]) tone({ type: "sawtooth", f: hz(45 + HOOK[i] + (loop % 4 === 3 && i > 8 ? 3 : 0)), at, len: 0.14, level: 0.09, cut: 5200, end: 2000, q: 2, send: 0.4, detune: d });
    if (loop === 14 && i === 0) tone({ type: "sawtooth", f: 320, to: 1700, at, len: 3.2, level: 0.12, cut: 3600, attack: 1.2, send: 0.3 });
    if (loop % 8 === 0 && i === 0) burst("highpass", 4200, at, 1.5, 0.36, 0.2);
  };

  /** Trap at 150 with the snare on three: rolling hats, a slide in the 808 and brass on top. */
  const ROOTS = [38, 38, 34, 41];
  const BRASS = [
    [62, 65, 69],
    [62, 65, 69],
    [58, 62, 65],
    [65, 69, 72],
  ];
  const hiphop: Player = (i, bar, at) => {
    const root = ROOTS[Math.floor(bar / 2) % 4];
    const horn = BRASS[Math.floor(bar / 2) % 4];
    const flip = bar % 2;
    const beat = 60 / 150 / 4;
    if ((flip ? [0, 6, 11] : [0, 3, 10]).includes(i)) {
      kick(at, 0.85, 170, 50, 0.24);
      duck(at, 0.45, 0.14);
      /* The 808: a long low note, with enough edge on it to hear on a phone. */
      const len = i ? 0.34 : 0.55;
      tone({ type: "sine", f: hz(root), at, len, level: 0.34, cut: 500, to: flip && i === 11 ? hz(root + 5) : undefined });
      tone({ type: "sawtooth", f: hz(root + 12), at, len: len * 0.9, level: 0.24, cut: 1300, end: 320, q: 2, to: flip && i === 11 ? hz(root + 17) : undefined });
    }
    if (i === 8) {
      clap(at, 0.5);
      burst("bandpass", 1900, at, 0.2, 0.55, 0.1, 0.6);
      tone({ f: 220, to: 160, at, len: 0.12, level: 0.3, cut: 1800 });
    }
    /* Hats in eighths, breaking into rolls. */
    const roll = (flip && i >= 12) || (bar % 4 === 1 && i === 6);
    for (let k = 0; k < (roll ? 3 : 1); k++) if (roll || i % 2 === 0) burst("highpass", 8600, at + (k * beat) / 3, 0.03, roll ? 0.13 + k * 0.03 : 0.2);
    if (i === 14 && !flip) burst("highpass", 7200, at, 0.2, 0.2);
    /* Brass hits, then the answer. */
    if ((flip ? [0, 6, 12] : [0, 3, 6]).includes(i)) for (const m of horn) for (const d of [-8, 8]) tone({ type: "sawtooth", f: hz(m), at, len: i === 12 ? 0.5 : 0.17, level: 0.095, cut: 3800, end: 1100, q: 1.4, attack: 0.012, send: 0.15, detune: d });
    if (bar % 8 >= 4 && dice((bar % 2) * 16 + i * 3) < 0.4) tone({ type: "square", f: hz(horn[Math.floor(dice(i * 5 + flip) * 3)] + 12), at, len: 0.13, level: 0.075, cut: 3800, end: 1500, send: 0.4 });
    /* A record nudged back and forth into the turnaround. */
    if (bar % 8 === 7 && i >= 10) burst("bandpass", i % 2 ? 2600 : 1100, at, 0.09, 0.4, 0, 5);
    if (bar % 8 === 0 && i === 0) burst("highpass", 4600, at, 1.3, 0.3, 0.2);
  };

  /** Drum and bass at 174: a broken beat, a rolling growl underneath and bright stabs over the top. */
  const DEEP = [33, 33, 29, 31];
  const PADS = [
    [57, 60, 64, 67],
    [57, 60, 64, 71],
    [53, 57, 60, 64],
    [55, 59, 62, 66],
  ];
  const RUN = [12, 0, 15, 0, 19, 17, 0, 15, 0, 12, 0, 10, 12, 0, 7, 0];
  const dnb: Player = (i, bar, at) => {
    const loop = bar % 16;
    const lift = loop >= 14;
    const root = DEEP[Math.floor(bar / 2) % 4];
    const pad = PADS[Math.floor(bar / 2) % 4];
    const odd = bar % 2;
    if ((odd ? [0, 7, 10] : [0, 10]).includes(i) && !(lift && i)) {
      kick(at, 0.9, 200, 54, 0.15);
      duck(at, 0.42, 0.1);
    }
    if (i === 4 || i === 12) {
      clap(at, 0.34);
      burst("bandpass", 1800, at, 0.15, 0.6, 0.12, 0.7);
      tone({ f: 260, to: 170, at, len: 0.1, level: 0.34, cut: 2200 });
    }
    /* Ghost snares and hats keep it running between the big hits. */
    if ([7, 9, 15].includes(i)) burst("bandpass", 2300, at, 0.05, 0.13, 0, 0.9);
    burst("highpass", i % 4 === 2 ? 7600 : 9800, at, i % 4 === 2 ? 0.09 : 0.03, i % 2 ? 0.1 : 0.2);
    if (lift && i % (loop === 15 ? 1 : 2) === 0) burst("bandpass", 1500 + i * 90 + (loop - 14) * 1100, at, 0.06, 0.18 + (loop - 14) * 0.1);
    if (!lift && [0, 3, 6, 8, 11, 14].includes(i)) {
      const up = i === 6 || i === 14 ? 12 : i === 11 ? 7 : 0;
      for (const d of [-14, 14]) tone({ type: "sawtooth", f: hz(root + 12 + up), at, len: 0.17, level: 0.16, cut: 500 + 900 * dice(bar * 16 + i), end: 260, q: 6, detune: d });
      tone({ type: "sine", f: hz(root + up), at, len: 0.18, level: 0.26, cut: 400 });
    }
    if ((odd ? [2, 5, 11] : [0, 6, 13]).includes(i)) for (const m of pad) for (const d of [-9, 9]) tone({ type: "sawtooth", f: hz(m + 12), at, len: 0.13, level: 0.05, cut: 5600, end: 1500, q: 1.6, send: 0.3, detune: d });
    if (loop >= 4 && !lift && RUN[i]) tone({ type: "square", f: hz(69 + RUN[i]), at, len: 0.1, level: 0.06, cut: 5200, end: 2200, send: 0.45 });
    if (loop % 8 === 0 && i === 0) burst("highpass", 4400, at, 1.4, 0.32, 0.2);
  };

  const SETUPS: Record<Genre, { play: Player; step: number; swing: number; echo: number; back: number; level: number }> = {
    ambient: { play: ambient, step: 0.62, swing: 0, echo: 0.93, back: 0.55, level: 1.25 },
    techno: { play: techno, step: 60 / 138 / 4, swing: 0, echo: (60 / 138) * 0.75, back: 0.4, level: 0.8 },
    rally: { play: rally, step: 60 / 146 / 4, swing: 0, echo: (60 / 146) * 0.75, back: 0.3, level: 0.75 },
    dnb: { play: dnb, step: 60 / 174 / 4, swing: 0, echo: (60 / 174) * 0.75, back: 0.35, level: 0.75 },
    hiphop: { play: hiphop, step: 60 / 150 / 4, swing: 0.08, echo: (60 / 150) * 0.75, back: 0.3, level: 0.75 },
  };
  const now = SETUPS[genre];
  echo.delayTime.value = now.echo;
  back.gain.value = now.back;
  bus.gain.value = now.level;

  let next = 0;
  let n = 0;
  return {
    step() {
      if (next < c.currentTime) next = c.currentTime + 0.05;
      while (next < c.currentTime + 0.3) {
        now.play(n % 16, Math.floor(n / 16), next + (n % 2 ? now.swing * now.step : 0));
        next += now.step;
        n++;
      }
    },
    dispose() {
      for (const node of nodes) node.disconnect();
    },
  };
}
