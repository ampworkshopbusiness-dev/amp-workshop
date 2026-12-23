/**
 * The music for each map, written in code and played on the game's own synth: calm ambient on the
 * mountain, dark acid techno in the city, rally house on the strip and hip hop on the dirt track.
 */
export type Genre = "ambient" | "techno" | "rally" | "hiphop";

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
  bus.connect(out);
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
    o.connect(b).connect(g).connect(bus);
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

  /** 132 beats a minute in a cellar: rumble, hats, and a line that squelches. */
  const RIFFS = [
    [0, 0, 12, 0, 3, 0, 0, 10, 0, 0, 15, 0, 1, 0, 12, 0],
    [0, 12, 0, 0, 0, 3, 0, 0, 13, 0, 0, 1, 0, 0, 10, 0],
  ];
  const techno: Player = (i, bar, at) => {
    const part = Math.floor(bar / 8) % 4;
    const drop = part === 3 && bar % 8 < 4;
    if (!drop && i % 4 === 0) kick(at, 0.62, 170, 42, 0.24);
    if (!drop && i % 4) tone({ type: "sine", f: hz(26), at, len: 0.13, level: 0.2, cut: 120 });
    if (i % 4 === 2) burst("highpass", 7600, at, 0.07, 0.12);
    if (part > 0 && i % 2) burst("highpass", 9800, at, 0.025, 0.05);
    if (part > 0 && i % 8 === 4) clap(at, 0.12);
    if (bar % 4 === 3 && i === 14) burst("bandpass", 900, at, 0.3, 0.16, 0.6);
    /* The filter climbs for eight bars, falls, then climbs again. */
    const open = 0.5 - 0.5 * Math.cos(((bar + i / 16) / 16) * Math.PI * 2);
    const step = RIFFS[Math.floor(bar / 4) % 2][i];
    if (bar >= 2 && dice((bar % 4) * 16 + i) < 0.78) {
      const hot = i % 5 === 0;
      tone({ type: "sawtooth", f: hz(33 + step), at, len: hot ? 0.2 : 0.11, level: hot ? 0.13 : 0.085, cut: 320 + open * 2700 + (hot ? 900 : 0), end: 150 + open * 220, q: 13, send: hot ? 0.35 : 0.08, to: hot ? hz(33 + step + (i % 2 ? 1 : 0)) : undefined });
    }
    if (i === 0 && bar % 4 === 0) for (const m of [45, 48, 51]) tone({ type: "sawtooth", f: hz(m), at, len: 7, level: 0.022, cut: 260, end: 520, attack: 2, send: 0.4, detune: m === 48 ? 9 : -7 });
  };

  /** 140 and full throttle: rave stabs, an off-beat bass and a siren into every drop. */
  const STABS = [
    [57, 60, 64, 69],
    [53, 57, 60, 65],
    [48, 55, 60, 64],
    [55, 59, 62, 67],
  ];
  const rally: Player = (i, bar, at) => {
    const loop = bar % 16;
    const build = loop >= 14;
    const chord = STABS[Math.floor(bar / 2) % 4];
    if (!build && i % 4 === 0) kick(at, 0.62, 190, 48, 0.2);
    if (build && i % (loop === 15 ? 1 : 2) === 0) burst("bandpass", 1300 + i * 60 + (loop - 14) * 900, at, 0.07, 0.13);
    if (!build && i % 8 === 4) clap(at, 0.24);
    if (i % 4 === 2) burst("highpass", 7000, at, 0.09, 0.16);
    if (loop >= 4 && i % 2 === 1) burst("highpass", 9500, at, 0.03, 0.06);
    if (!build && i % 4 !== 0) tone({ type: "sawtooth", f: hz(chord[0] - 24), at, len: 0.1, level: i % 4 === 2 ? 0.2 : 0.11, cut: 900, end: 200, q: 3 });
    if (loop >= 2 && [0, 3, 6, 10, 12].includes(i) && !(build && i > 6)) for (const m of chord) for (const d of [-9, 9]) tone({ type: "sawtooth", f: hz(m + 12), at, len: 0.13, level: 0.034, cut: 4200, end: 900, q: 2, send: 0.18, detune: d });
    /* The hook, on the second half of every sixteen. */
    if (loop >= 8 && !build && dice((bar % 2) * 16 + i + 3) < 0.45) tone({ type: "square", f: hz(chord[Math.floor(dice(i + (bar % 2) * 5) * 4)] + 24), at, len: 0.11, level: 0.035, cut: 3600, end: 1400, send: 0.4 });
    if (loop === 14 && i === 0) tone({ type: "sawtooth", f: 320, to: 1500, at, len: 3.3, level: 0.05, cut: 2600, attack: 1.4, send: 0.3 });
    if (loop === 0 && i === 0) burst("highpass", 4200, at, 1.5, 0.2, 0.2);
  };

  /** 88, a little late on the off beats, with dust on the needle. */
  const KEYS = [
    [50, 60, 65, 69, 72],
    [43, 58, 62, 65, 69],
    [48, 58, 63, 67, 70],
    [41, 57, 60, 63, 67],
  ];
  const hiphop: Player = (i, bar, at) => {
    const chord = KEYS[bar % 4];
    const flip = bar % 2;
    if ((flip ? [0, 3, 10] : [0, 7, 10]).includes(i)) kick(at, 0.68, 130, 46, 0.3);
    if (i === 4 || i === 12) {
      burst("bandpass", 1900, at, 0.17, 0.34, 0.08, 0.6);
      tone({ f: 196, to: 150, at, len: 0.12, level: 0.18, cut: 1400 });
    }
    if (bar % 4 === 3 && i === 15) burst("bandpass", 1900, at, 0.08, 0.13);
    if (i % 2 === 0) burst("highpass", 8200, at, i % 8 === 6 ? 0.13 : 0.035, 0.085);
    if (i % 4 === 3 && dice(bar * 9 + i) < 0.4) burst("highpass", 8800, at, 0.025, 0.05);
    if (i === 0 || i === 6 || i === 10) tone({ type: "sine", f: hz(chord[0] - (i === 10 ? 5 : 12)), at, len: i ? 0.3 : 0.55, level: 0.34, cut: 420 });
    if (i === 0 || (i === 7 && flip)) for (const m of chord.slice(1)) tone({ type: "triangle", f: hz(m), at, len: i ? 0.7 : 1.5, level: 0.06, cut: 1700, end: 500, send: 0.25, detune: 4 });
    if (bar % 8 >= 4 && dice((bar % 2) * 16 + i * 3) < 0.26) tone({ type: "sine", f: hz(chord[1 + Math.floor(dice(i * 5 + flip) * 4)] + 12), at, len: 0.4, level: 0.075, cut: 2600, end: 900, send: 0.5 });
    /* A record nudged back and forth into the turnaround. */
    if (bar % 8 === 7 && i >= 12) burst("bandpass", i % 2 ? 2600 : 1100, at, 0.09, 0.2, 0, 5);
    if (dice(bar * 16 + i + 0.5) < 0.5) burst("highpass", 5200, at + dice(i) * 0.08, 0.004, 0.06);
  };

  const SETUPS: Record<Genre, { play: Player; step: number; swing: number; echo: number; back: number; level: number }> = {
    ambient: { play: ambient, step: 0.62, swing: 0, echo: 0.93, back: 0.55, level: 1.25 },
    techno: { play: techno, step: 60 / 132 / 4, swing: 0, echo: (60 / 132) * 0.75, back: 0.45, level: 0.85 },
    rally: { play: rally, step: 60 / 140 / 4, swing: 0, echo: (60 / 140) * 0.75, back: 0.32, level: 0.8 },
    hiphop: { play: hiphop, step: 60 / 88 / 4, swing: 0.24, echo: (60 / 88) * 0.75, back: 0.34, level: 0.9 },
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
