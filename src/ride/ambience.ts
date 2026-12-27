import type { Genre } from "./score";

/** What the place around the bike sounds like. Each map has its own. */
export interface PlaceFrame {
  dt: number;
  speed: number;
  /** After dark: crickets and owls instead of a full dawn chorus. */
  night: boolean;
  raining: boolean;
  covered: boolean;
  /** How far the bike is leaned, radians. Turns one ear into the wind. */
  lean?: number;
  plane: number;
  heli: number;
}
type Place = "city" | "forest" | "coast" | "dirt" | "circuit";
/** The music picks the map, so the place comes with it. */
const PLACE: Record<Genre, Place> = { techno: "city", ambient: "forest", rally: "coast", hiphop: "dirt", dnb: "circuit" };
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** Standing sounds (leaves, crowd, distant traffic) plus single ones (a bird, a horn, a gull) at random. Also the wind past the rider's ears, sirens and aircraft. */
export function createAmbience(c: AudioContext, out: AudioNode, noise: AudioBuffer, genre: Genre) {
  const place = PLACE[genre];
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const keep = <N extends AudioNode>(n: N): N => (nodes.push(n), n);
  const gain = (v: number, to: AudioNode) => {
    const g = keep(c.createGain());
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  /** A bed of noise through one filter, off until it is asked for. */
  const bed = (type: BiquadFilterType, f: number, q: number, rate: number, to: AudioNode = all) => {
    const level = gain(0, to);
    const b = keep(c.createBiquadFilter());
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(level);
    const s = keep(c.createBufferSource());
    s.buffer = noise;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(b);
    s.start(0, Math.random() * 1.5);
    sources.push(s);
    return { level: level.gain, tone: b.frequency };
  };
  const osc = (type: OscillatorType, f: number, to: AudioNode | AudioParam) => {
    const o = keep(c.createOscillator());
    o.type = type;
    o.frequency.value = f;
    if (to instanceof AudioParam) o.connect(to);
    else o.connect(to);
    o.start();
    sources.push(o);
    return o;
  };
  const ease = (p: AudioParam, v: number, k = 0.3) => p.setTargetAtTime(v, c.currentTime, k);

  const all = gain(1, out);
  const air = gain(1, out);

  /** One short sung or honked note: pitches visited in turn, from one side. */
  const note = (type: OscillatorType, pitches: number[], len: number, level: number, side: number, late = 0, soft = 6000) => {
    const at = c.currentTime + late;
    const o = c.createOscillator();
    const f = c.createBiquadFilter();
    const g = c.createGain();
    const p = c.createStereoPanner();
    o.type = type;
    f.type = "lowpass";
    f.frequency.value = soft;
    p.pan.value = clamp(side, -1, 1);
    o.frequency.setValueAtTime(pitches[0], at);
    pitches.slice(1).forEach((h, i) => o.frequency.linearRampToValueAtTime(h, at + (len * (i + 1)) / (pitches.length - 1)));
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(level, at + Math.min(0.03, len * 0.25));
    g.gain.setValueAtTime(level, at + len * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, at + len);
    o.connect(f).connect(g).connect(p).connect(all);
    o.start(at);
    o.stop(at + len + 0.02);
    o.onended = () => p.disconnect();
  };
  const swell = (type: BiquadFilterType, f: number, q: number, level: number, rise: number, len: number, side = 0) => {
    const at = c.currentTime;
    const s = c.createBufferSource();
    const b = c.createBiquadFilter();
    const g = c.createGain();
    const p = c.createStereoPanner();
    s.buffer = noise;
    s.loop = true;
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    p.pan.value = side;
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    s.connect(b).connect(g).connect(p).connect(all);
    s.start(at, Math.random());
    s.stop(at + len + 0.05);
    s.onended = () => p.disconnect();
  };

  const bird = (level = 1) => {
    const side = rand(-0.9, 0.9);
    const far = rand(0.35, 1) * level;
    const base = rand(2300, 4300);
    const kind = Math.floor(Math.random() * 4);
    if (kind === 0) for (let i = 0; i < 3 + Math.random() * 4; i++) note("sine", [base, base * 1.35, base * 0.95], 0.09, 0.05 * far, side, i * 0.15);
    else if (kind === 1) note("sine", [base * 1.2, base * 0.8, base * 1.05, base * 0.7], 0.5, 0.045 * far, side);
    else if (kind === 2) for (let i = 0; i < 9; i++) note("triangle", [base * 0.9, base], 0.045, 0.035 * far, side, i * 0.07);
    else for (const [i, k] of [1, 0.78].entries()) note("sine", [base * k, base * k * 0.98], 0.24, 0.045 * far, side, i * 0.32);
  };
  const cricket = () => {
    const [side, f] = [rand(-0.9, 0.9), rand(4100, 4900)];
    for (let i = 0; i < 3; i++) note("sine", [f, f], 0.032, 0.014, side, i * 0.05, 9000);
  };
  const owl = () => {
    const side = rand(-0.8, 0.8);
    for (const [t, len] of [[0, 0.16], [0.3, 0.13], [0.52, 0.55]]) note("sine", [350, 372, 340], len, 0.075, side, t, 900);
  };
  const gull = () => {
    const side = rand(-0.9, 0.9);
    for (let i = 0; i < 2 + Math.random() * 3; i++) note("sawtooth", [980, 1500, 1180], 0.27, 0.022, side, i * 0.34, 2400);
  };
  const farHorn = () => {
    const [side, f, twice] = [rand(-1, 1), rand(330, 450), Math.random() < 0.5];
    for (const t of twice ? [0, 0.3] : [0]) for (const k of [1, 1.26]) note("sawtooth", [f * k, f * k], twice ? 0.18 : rand(0.4, 0.9), 0.045, side, t, 1300);
  };
  const airHorn = () => {
    const side = rand(-0.8, 0.8);
    for (const t of [0, 0.24, 0.48]) for (const k of [1, 1.19, 1.5]) note("sawtooth", [466 * k, 460 * k], t === 0.48 ? 0.7 : 0.17, 0.017, side, t, 1500);
  };
  const cheer = () => {
    swell("bandpass", rand(900, 1300), 0.7, 0.12, 0.7, 3.2, rand(-0.5, 0.5));
    for (let i = 0; i < 4; i++) note("sine", [rand(1500, 1900), rand(2300, 2900), rand(1700, 2100)], rand(0.3, 0.6), 0.012, rand(-0.8, 0.8), rand(0, 1.4));
  };
  /** A voice over a far loudspeaker: the shape of speech with no words in it. */
  const speaker = () => {
    let t = 0;
    for (let i = 0; i < 9 + Math.random() * 7; i++) {
      const [len, f] = [rand(0.07, 0.2), rand(110, 175)];
      note("sawtooth", [f, f * rand(0.85, 1.15)], len, 0.03, 0.35, t, rand(500, 1500));
      t += len + rand(0.02, 0.09);
    }
  };

  /* Beds: what never stops. */
  const leaves = bed("bandpass", 3600, 0.5, 0.9);
  const low = bed("lowpass", 210, 0.5, 0.5);
  const crowd = bed("bandpass", 620, 0.9, 0.7);

  /*
   * Wind the way it sounds inside a helmet. The shell lets the low end through and dulls the rest, so it
   * is mostly rumble and a hollow roar, with the air thumping at the shell many times a second. Each ear
   * gets its own noise, which is what makes it sit around the head and not in front of it. The visor's
   * edge hisses at speed, and whistles a little.
   */
  const buffets: GainNode[] = [];
  const ear = (side: number) => {
    const pan = keep(c.createStereoPanner());
    pan.pan.value = side * 0.85;
    pan.connect(air);
    const shell = keep(c.createBiquadFilter());
    shell.type = "lowpass";
    shell.frequency.value = 900;
    shell.Q.value = 0.4;
    shell.connect(pan);
    const thump = gain(0.75, shell);
    const flutter = keep(c.createGain());
    flutter.gain.value = 0;
    flutter.connect(thump.gain);
    /* Noise slowed down until all that is left is its uneven wobble. */
    const slow = keep(c.createBiquadFilter());
    slow.type = "lowpass";
    slow.frequency.value = 11;
    slow.connect(flutter);
    const s = keep(c.createBufferSource());
    s.buffer = noise;
    s.loop = true;
    s.playbackRate.value = 0.31 + side * 0.043;
    s.connect(slow);
    s.start(0, 0.4 + side * 0.3);
    sources.push(s);
    buffets.push(flutter);
    const k = 1 + side * 0.06;
    return {
      side,
      rumble: bed("lowpass", 130 * k, 0.9, 0.5 * k, thump),
      roar: bed("bandpass", 340 * k, 0.6, 0.72 * k, thump),
      hiss: bed("bandpass", 3400 * k, 0.8, 1, pan),
    };
  };
  const ears = [ear(-1), ear(1)];
  const whistle = bed("bandpass", 1250, 14, 0.9, air);

  /* A siren that wails up and down. The same one plays far off in the city at random. */
  const sirenPan = keep(c.createStereoPanner());
  sirenPan.connect(all);
  const sirenLevel = gain(0, sirenPan);
  const sirenTone = keep(c.createBiquadFilter());
  sirenTone.type = "lowpass";
  sirenTone.frequency.value = 900;
  sirenTone.connect(sirenLevel);
  const wail = osc("sawtooth", 960, sirenTone);
  const wailWide = keep(c.createGain());
  wailWide.gain.value = 330;
  wailWide.connect(wail.frequency);
  const wailRate = osc("triangle", 0.28, wailWide);

  /* Helicopter: low noise chopped by the blades. Plane: a long low roar with a thin whine over it. */
  const chop = gain(0, all);
  const blades = bed("lowpass", 230, 0.8, 0.6, chop);
  blades.level.value = 0.5;
  const beat = keep(c.createGain());
  beat.gain.value = 0.5;
  beat.connect(blades.level);
  osc("sawtooth", 11, beat);
  const jet = bed("lowpass", 480, 0.4, 0.5);
  const whine = bed("bandpass", 2600, 7, 1);

  const next: Record<string, number> = {};
  /** Every `a` to `b` seconds. */
  const now_and_then = (key: string, dt: number, a: number, b: number, play: () => void) => {
    next[key] = (next[key] ?? rand(0.4, b)) - dt;
    if (next[key] > 0) return;
    next[key] = rand(a, b);
    play();
  };
  let clock = 0;
  let farSiren = rand(3, 7);
  let farSide = 0;
  return {
    setLevels(ambience: number, windLevel: number) {
      ease(all.gain, ambience, 0.1);
      ease(air.gain, windLevel, 0.1);
    },
    step(f: PlaceFrame) {
      clock += f.dt;
      const open = f.covered ? 0.12 : 1;
      const gust = 0.55 + 0.3 * Math.sin(clock * 0.37) + 0.15 * Math.sin(clock * 0.93 + 1);
      /* Wind in the ears: from a jog up it grows with the square of the speed, and it brightens. */
      const v = clamp(f.speed / 38, 0, 1.4);
      const push = Math.min(1.15, v * v * 1.05 + v * 0.16);
      /* The air is never even: a slow swell, a different one for each ear, and the leaned-into side louder. */
      for (const e of ears) {
        const swirl = 0.86 + 0.16 * Math.sin(clock * (1.7 + e.side * 0.31) + e.side) + 0.12 * Math.sin(clock * 4.3 + e.side * 2);
        const turned = 1 + 0.4 * clamp((f.lean ?? 0) * e.side, -1, 1);
        const on = push * swirl * turned * (0.85 + 0.25 * gust);
        ease(e.rumble.level, 1.15 * on, 0.09);
        ease(e.rumble.tone, 95 + 95 * v, 0.2);
        ease(e.roar.level, 0.62 * on, 0.09);
        ease(e.roar.tone, 250 + 330 * v, 0.2);
        ease(e.hiss.level, 0.055 * clamp((f.speed - 13) / 28, 0, 1.2) * swirl * turned, 0.14);
      }
      /* The thumping: gentle at 30 mph, hard past 60. */
      for (const b of buffets) ease(b.gain, 13 * clamp((f.speed - 7) / 26, 0, 1), 0.2);
      ease(whistle.level, 0.075 * clamp((f.speed - 24) / 22, 0, 1) * clamp(gust * 1.7 - 0.75, 0, 1), 0.3);
      ease(whistle.tone, 1080 + 420 * v + 70 * Math.sin(clock * 1.1), 0.25);

      const calm = open * (f.raining ? 0.45 : 1);
      if (place === "forest") {
        ease(leaves.level, 0.17 * gust * open, 0.6);
        ease(leaves.tone, 3000 + 1300 * gust, 0.8);
        ease(low.level, 0.09 * gust * open, 0.8);
        now_and_then("bird", f.dt, f.night ? 4 : 0.7, f.night ? 9 : 2.6, () => bird(calm));
        if (f.night && !f.raining && open === 1) now_and_then("cricket", f.dt, 0.28, 0.75, cricket);
        if (f.night) now_and_then("owl", f.dt, 11, 24, owl);
      } else if (place === "coast") {
        ease(low.level, 0.1 * gust, 0.8);
        ease(leaves.level, 0.035 * gust, 0.8);
        now_and_then("gull", f.dt, 3, 9, gull);
      } else if (place === "dirt" || place === "circuit") {
        ease(crowd.level, 0.075 * (0.7 + 0.5 * gust), 0.8);
        ease(leaves.level, 0.03 * gust, 0.8);
        now_and_then("cheer", f.dt, 6, 15, cheer);
        now_and_then("horn", f.dt, 14, 30, airHorn);
        if (place === "circuit") now_and_then("speaker", f.dt, 7, 15, speaker);
        else if (f.night) now_and_then("cricket", f.dt, 0.6, 1.6, cricket);
        else now_and_then("bird", f.dt, 3, 8, () => bird(0.7));
      } else {
        /* A big city that never goes quiet: the hum of it, voices, horns, brakes, a siren somewhere. */
        ease(low.level, 0.42 * open, 0.8);
        ease(crowd.level, 0.07 * open * (0.7 + 0.5 * gust), 0.8);
        now_and_then("horn", f.dt, 1.4, 4.5, () => open === 1 && farHorn());
        now_and_then("speaker", f.dt, 9, 20, () => open === 1 && speaker());
        now_and_then("whoosh", f.dt, 2.5, 6, () => open === 1 && swell("bandpass", rand(500, 900), 0.6, 0.12, rand(0.5, 1), rand(1.6, 2.6), rand(-0.9, 0.9)));
        now_and_then("brakes", f.dt, 6, 15, () => open === 1 && note("sine", [rand(2300, 2700), 2100], rand(0.4, 0.8), 0.014, rand(-0.9, 0.9)));
        farSiren -= f.dt;
        if (farSiren < -9) {
          farSiren = rand(5, 13);
          farSide = rand(-0.9, 0.9);
        }
      }

      const far = place === "city" && farSiren < 0 && open === 1 ? 0.034 * Math.sin((Math.min(9, -farSiren) / 9) * Math.PI) : 0;
      ease(sirenLevel.gain, far, 0.25);
      ease(sirenPan.pan, farSide, 0.2);
      ease(sirenTone.frequency, 900, 0.3);
      ease(wailRate.frequency, 0.24, 0.3);
      ease(chop.gain, 0.75 * clamp(1 - f.heli / 190, 0, 1) ** 2 * open, 0.3);
      ease(jet.level, 0.42 * clamp(1 - f.plane / 720, 0, 1) ** 2 * open, 0.4);
      ease(whine.level, 0.07 * clamp(1 - f.plane / 420, 0, 1) ** 2 * open, 0.4);
    },
    dispose() {
      for (const s of sources) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      for (const n of nodes) n.disconnect();
    },
  };
}
