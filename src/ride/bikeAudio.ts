/**
 * The bike's own mechanical sounds, on top of the motor: chain links running over the sprocket,
 * a chain slapping its guide on a landing, pads dragging on the rotors, and a tyre screeching
 * when the brakes lock it. Everything is made from one tick buffer and the shared noise buffer.
 */
export interface BikeSounds {
  /** Every frame of a live ride. `heat` is how hot the rotors are, 0 to 1. */
  step(f: { speed: number; load: number; brake: number; heat: number; airborne: boolean }): void;
  /** A locked or sliding tyre: 0 to 1, every frame. `loose` is sand or grass, which never screeches. */
  skid(level: number, speed: number, loose: boolean): void;
  /** The chain jumping against its guide: 0 to 1. */
  slap(strength: number): void;
  hush(): void;
  dispose(): void;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Pitch of the tire screech: 1 is where it started out, this is two notes above. */
const SCREECH = 1.12;
/** The metal of a chain, a guide and a gear cover: low, uneven notes that die at once. */
const METAL = [310, 540, 850, 1290, 1930];

/**
 * One second of a steel chain at work. `hits` is how many links land: few of them is the loose
 * clatter of rolling slowly, many run together into the whir of a chain under power.
 */
export function chainLoop(c: BaseAudioContext, hits: number): AudioBuffer {
  const rate = c.sampleRate;
  const buf = c.createBuffer(1, rate, rate);
  const out = buf.getChannelData(0);
  const crowd = Math.min(1, hits / 60);
  let hum = 0;
  for (let k = 0; k < hits; k++) {
    const at = Math.floor(((k + Math.random() * 0.45) / hits) * rate);
    /* Every other link is a wide one and lands harder. */
    const loud = (k % 2 ? 0.55 : 1) * (0.6 + Math.random() * 0.4);
    const bend = 0.94 + Math.random() * 0.12;
    const phase = Math.random() * 6.283;
    hum = 0;
    for (let i = 0; i < rate * 0.07; i++) {
      const t = i / rate;
      /* The knock is dull noise, not a click, so it reads as weight. */
      hum += ((Math.random() * 2 - 1) - hum) * 0.22;
      let v = hum * 2.4 * Math.exp(-t * 260);
      for (let n = 0; n < METAL.length; n++) v += Math.sin(phase + t * METAL[n] * bend * 6.283) * [0.5, 0.85, 0.8, 0.5, 0.22][n] * Math.exp(-t * (48 + n * 34));
      out[(at + i) % rate] += v * loud * (1 - crowd * 0.45);
    }
  }
  for (let i = 0; i < rate; i++) out[i] = Math.tanh(out[i] * 1.5) * 0.62;
  return buf;
}

export function createBikeSounds(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer): BikeSounds {
  const loops: AudioScheduledSourceNode[] = [];
  const ends: AudioNode[] = [];
  const gain = (to: AudioNode, level = 0) => {
    const g = c.createGain();
    g.gain.value = level;
    g.connect(to);
    return g;
  };
  const band = (to: AudioNode, hz: number, q: number, type: BiquadFilterType = "bandpass") => {
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(to);
    return f;
  };
  const loop = (buffer: AudioBuffer, ...to: AudioNode[]) => {
    const s = c.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    for (const t of to) s.connect(t);
    s.start();
    loops.push(s);
    return s;
  };
  const tone = (type: OscillatorType, hz: number, to: AudioNode) => {
    const o = c.createOscillator();
    o.type = type;
    o.frequency.value = hz;
    o.connect(to);
    o.start();
    loops.push(o);
    return o;
  };

  /* Two layers: loose links at a crawl, and the whir they run together into at speed. */
  const links = chainLoop(c, 17);
  const chain = gain(out);
  const body = band(chain, 2600, 0.5, "lowpass");
  const slow = gain(body, 1);
  const fast = gain(body);
  const clatter = loop(links, slow);
  const whir = loop(chainLoop(c, 118), fast);

  const pads = gain(out);
  const rub = band(pads, 2600, 1.8);
  loop(noise, rub);
  const sing = gain(pads);
  const squeal = tone("triangle", 2400, sing);

  /* A screech is a note with a rough edge: two tight bands of noise and a wavering tone between them. */
  const tyre = gain(out);
  const bright = gain(tyre, 1);
  const [low, high] = [band(bright, 1100, 9), band(bright, 2300, 11)];
  const scrub = band(tyre, 620, 0.9);
  loop(noise, low, high, scrub);
  const wail = gain(bright, 0.12);
  const voice = tone("sawtooth", 1100, band(wail, 1680, 1.2));
  ends.push(chain, pads, tyre);

  const quiet = (secs: number) => {
    for (const g of [chain, pads, tyre]) g.gain.setTargetAtTime(0, c.currentTime, secs);
  };

  return {
    step({ speed, load, brake, heat, airborne }) {
      const t = c.currentTime;
      /* Speeding a loop up also raises its pitch, so neither one moves far: the blend carries the speed. */
      const pace = clamp(speed / 11, 0, 1);
      clatter.playbackRate.setTargetAtTime(clamp(0.55 + speed / 12, 0.55, 1.25), t, 0.06);
      whir.playbackRate.setTargetAtTime(0.72 + clamp(speed / 30, 0, 1) * 0.42, t, 0.08);
      slow.gain.setTargetAtTime(1 - pace * 0.72, t, 0.08);
      fast.gain.setTargetAtTime(pace, t, 0.08);
      /* Under power the chain is tight, louder and brighter. Rolling, it only mutters. */
      body.frequency.setTargetAtTime(1500 + load * 1100 + pace * 500, t, 0.08);
      chain.gain.setTargetAtTime(clamp(speed / 3, 0, 1) * (0.26 + load * 0.34) * (airborne ? 1.3 : 1), t, 0.05);
      const press = airborne ? 0 : brake * clamp(speed / 4, 0, 1);
      pads.gain.setTargetAtTime(press * (0.16 + heat * 0.14), t, 0.05);
      if (!press) return;
      rub.frequency.setTargetAtTime(1500 + Math.min(speed, 30) * 70, t, 0.08);
      /* Hot pads sing, and drop to a groan as the bike stops. */
      squeal.frequency.setTargetAtTime(1500 + Math.min(speed, 14) * 75 + Math.random() * 60, t, 0.05);
      sing.gain.setTargetAtTime(clamp((heat - 0.35) * 0.5, 0, 0.22) + (speed < 4 ? 0.05 : 0), t, 0.08);
    },
    skid(level, speed, loose) {
      const t = c.currentTime;
      const want = clamp(level, 0, 1);
      tyre.gain.setTargetAtTime(want ? (loose ? 0.4 : 0.3 + want * 0.42) * want * (0.85 + Math.random() * 0.3) : 0, t, want ? 0.03 : 0.06);
      if (!want) return;
      bright.gain.setTargetAtTime(loose ? 0 : 1, t, 0.03);
      /* The note rises with speed and slides down as the bike stops. */
      const f = (760 + clamp(speed, 0, 32) * 17 + want * 90 + Math.random() * 70) * SCREECH;
      low.frequency.setTargetAtTime(f, t, 0.04);
      high.frequency.setTargetAtTime(f * 2.06, t, 0.04);
      voice.frequency.setTargetAtTime(f * (0.99 + Math.random() * 0.03), t, 0.03);
      scrub.frequency.setTargetAtTime(loose ? 420 : 640, t, 0.05);
    },
    slap(strength) {
      const t = c.currentTime;
      const s = c.createBufferSource();
      s.buffer = links;
      s.playbackRate.setValueAtTime(1.15, t);
      s.playbackRate.linearRampToValueAtTime(0.6, t + 0.3);
      const g = gain(out);
      g.gain.setValueAtTime(clamp(strength, 0, 1) * 0.9, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34);
      s.connect(g);
      s.start(t, Math.random() * 0.4);
      s.stop(t + 0.36);
      s.onended = () => g.disconnect();
    },
    hush: () => quiet(0.02),
    dispose() {
      for (const s of loops) {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      }
      for (const e of ends) e.disconnect();
    },
  };
}
