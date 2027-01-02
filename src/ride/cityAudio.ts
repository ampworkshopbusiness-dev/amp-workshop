/**
 * Everything the ride hears that is not the bike: passing cars, the train, the hollow air of a
 * tunnel, what the tyres are rolling over, and the music for the map. All of it is synthesized
 * into the same master as the motor, so mute, pause and volume cover it too.
 */
import { createAmbience, type PlaceFrame } from "./ambience";
import { createScore, type Genre } from "./score";

export interface SceneFrame extends PlaceFrame {
  grounded: boolean;
  surface: "road" | "dirt" | "walk" | "grass";
  /** Nearest vehicles: metres away, -1 (left) to 1 (right), closing speed in m/s, long vehicle. */
  cars: { gap: number; side: number; closing: number; speed: number; big: boolean }[];
  /** Surf beside the road, 0 to 1. */
  sea?: number;
  /** Which wave is breaking, and how close the water is, 0 to 1. */
  breaker?: { wave: number; near: number };
  /** Lightning just struck: seconds until the thunder gets here. */
  thunder?: number | null;
  /** Metres to the nearest train, or Infinity. */
  train: number;
}

export interface CityAudio {
  step(f: SceneFrame): void;
  hush(): void;
  setMusic(on: boolean, level?: number): void;
  /** The player's own levels for the place and the wind, 1 is normal. */
  setLevels(ambience: number, wind: number): void;
  honk(side: number, gap: number, big: boolean): void;
  dispose(): void;
}

const VOICES = 4;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function createCityAudio(c: AudioContext, master: AudioNode, noise: AudioBuffer, musicOn: boolean, genre: Genre): CityAudio {
  const nodes: AudioNode[] = [];
  const sources: AudioScheduledSourceNode[] = [];
  const keep = <N extends AudioNode>(n: N): N => (nodes.push(n), n);
  const gain = (v: number, to: AudioNode) => {
    const g = keep(c.createGain());
    g.gain.value = v;
    g.connect(to);
    return g;
  };
  const filter = (type: BiquadFilterType, f: number, q: number, to: AudioNode) => {
    const b = keep(c.createBiquadFilter());
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    b.connect(to);
    return b;
  };
  const loop = (to: AudioNode, rate: number) => {
    const s = keep(c.createBufferSource());
    s.buffer = noise;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(to);
    s.start(0, Math.random() * 1.5);
    sources.push(s);
  };

  const fx = gain(0, master);
  fx.gain.value = 1;

  /* Tunnel: a short feedback echo that only opens under cover. */
  const echo = keep(c.createDelay(0.5));
  echo.delayTime.value = 0.11;
  const wet = gain(0, master);
  const back = gain(0.46, echo);
  const dull = filter("lowpass", 1500, 0.4, back);
  echo.connect(dull);
  echo.connect(wet);
  fx.connect(echo);
  const rumble = gain(0, fx);
  loop(filter("lowpass", 95, 0.8, rumble), 0.5);

  /* Cars: tyre wash plus a low engine note, panned to the side they pass on. */
  const cars = Array.from({ length: VOICES }, () => {
    const pan = keep(c.createStereoPanner());
    pan.connect(fx);
    const level = gain(0, pan);
    const wash = filter("bandpass", 700, 0.6, level);
    loop(wash, 0.8 + Math.random() * 0.3);
    const hum = gain(0.2, level);
    const low = filter("lowpass", 240, 0.7, hum);
    const osc = keep(c.createOscillator());
    osc.type = "sawtooth";
    osc.frequency.value = 60;
    osc.connect(low);
    osc.start();
    sources.push(osc);
    return { pan, level, wash, osc };
  });

  /* Rain: a soft wash with a brighter patter on top. */
  const rain = gain(0, fx);
  loop(filter("bandpass", 1500, 0.35, rain), 0.9);
  const patter = gain(0.35, rain);
  loop(filter("highpass", 5200, 0.5, patter), 1.2);
  /* Under it, a low roar that swells and sinks, so it never sounds like static. */
  const roar = gain(0.9, rain);
  loop(filter("lowpass", 420, 0.4, roar), 0.45);
  const swell = keep(c.createOscillator());
  swell.frequency.value = 0.07;
  const depth = keep(c.createGain());
  depth.gain.value = 0.35;
  swell.connect(depth);
  depth.connect(roar.gain);
  swell.start();
  sources.push(swell);
  let drip = 0;

  /* Surf: a deep push under a long hiss, both rising with every wave that comes down. */
  const surf = gain(0, fx);
  loop(filter("lowpass", 380, 0.5, surf), 0.4);
  const hiss = gain(0.5, surf);
  loop(filter("bandpass", 2300, 0.4, hiss), 0.8);

  /** One wave coming down: a boom through the sand, the crash itself, then the foam hissing back to sea. No two alike. */
  const breakWave = (near: number) => {
    const size = near * (0.7 + Math.random() * 0.5);
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.2 - 0.6;
    pan.connect(fx);
    const parts: [BiquadFilterType, number, number, number, number, number, number][] = [
      ["lowpass", 130, 60, 1.5, 0, 0.16, 1.5],
      ["lowpass", 500, 1700, 0.3, 0, 0.5, 1.1],
      ["bandpass", 1500, 480, 0.55, 0.3, 0.35, 2.9],
      ["highpass", 2600, 5200, 0.13 * near, 0.6, 0.9, 4.4],
    ];
    parts.forEach(([type, from, to, level, late, rise, len], i) => {
      const at = c.currentTime + 0.02 + late;
      const s = c.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.playbackRate.value = 0.7 + Math.random() * 0.4;
      const f = c.createBiquadFilter();
      f.type = type;
      f.Q.value = 0.5;
      f.frequency.setValueAtTime(from, at);
      f.frequency.exponentialRampToValueAtTime(to, at + len);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * size), at + rise);
      g.gain.exponentialRampToValueAtTime(0.0001, at + len);
      s.connect(f).connect(g).connect(pan);
      s.start(at, Math.random());
      s.stop(at + len + 0.05);
      s.onended = () => {
        for (const n of [s, f, g]) n.disconnect();
        if (i === parts.length - 1) pan.disconnect();
      };
    });
  };
  let lastWave = -1;

  /** A crack when it is close, then a long roll that rumbles away. */
  const thunderclap = (delay: number) => {
    const at = c.currentTime + delay;
    const near = clamp(1.9 - delay, 0.25, 0.9);
    const rolls: [number, number, number, number, number][] = [
      [0, 900, 0.5 * near, 0.02, 0.5],
      [0.05, 190, 1.1, 0.12, 2.6],
      [0.9, 120, 0.8, 0.5, 2.8],
      [2.1, 85, 0.55, 0.7, 3.4],
    ];
    for (const [late, tone, level, rise, len] of rolls) {
      const s = c.createBufferSource();
      s.buffer = noise;
      s.loop = true;
      s.playbackRate.value = 0.35 + Math.random() * 0.2;
      const f = c.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.setValueAtTime(tone * 1.6, at + late);
      f.frequency.exponentialRampToValueAtTime(tone * 0.5, at + late + len);
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, at + late);
      g.gain.exponentialRampToValueAtTime(level, at + late + rise);
      g.gain.exponentialRampToValueAtTime(0.0001, at + late + len);
      s.connect(f);
      f.connect(g);
      g.connect(fx);
      s.start(at + late, Math.random());
      s.stop(at + late + len + 0.05);
      s.onended = () => {
        s.disconnect();
        f.disconnect();
        g.disconnect();
      };
    }
  };

  const train = gain(0, fx);
  loop(filter("bandpass", 420, 1.6, train), 0.6);

  /** One short piece of filtered noise: gravel, a joint in the road, grass on a spoke. */
  const grain = (type: BiquadFilterType, f: number, level: number, len: number) => {
    const t = c.currentTime;
    const s = c.createBufferSource();
    const b = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = noise;
    b.type = type;
    b.frequency.value = f;
    b.Q.value = 1.1;
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + len);
    s.connect(b).connect(g).connect(fx);
    s.start(t, Math.random() * 1.8, len + 0.02);
    s.onended = () => g.disconnect();
  };
  let travel = 0;
  let train2 = 0;

  /* The score, on its own fader. */
  const bed = gain(musicOn ? 0.5 : 0, master);
  const around = createAmbience(c, fx, noise, genre);
  const score = createScore(c, bed, noise, genre);
  let music = musicOn;

  /** Two notes at once, the way a car horn is built. Trucks and buses sit lower. */
  const honk = (side: number, gap: number, big: boolean) => {
    const t = c.currentTime;
    const pan = c.createStereoPanner();
    pan.pan.value = clamp(side, -0.9, 0.9);
    const low = c.createBiquadFilter();
    low.type = "lowpass";
    low.frequency.value = 2300;
    const g = c.createGain();
    const loud = 0.17 * clamp(1.15 - gap / 30, 0.25, 1);
    /* Two short ones or one long lean. */
    const beeps = Math.random() < 0.55 ? [[0, 0.16], [0.24, 0.3]] : [[0, 0.62]];
    g.gain.setValueAtTime(0.0001, t);
    for (const [from, len] of beeps) {
      g.gain.setTargetAtTime(loud, t + from, 0.008);
      g.gain.setTargetAtTime(0.0001, t + from + len, 0.02);
    }
    low.connect(g).connect(pan).connect(fx);
    const base = (big ? 185 : 392) * (0.94 + Math.random() * 0.12);
    for (const f of [base, base * 1.26]) {
      const o = c.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.connect(low);
      o.start(t);
      o.stop(t + 0.9);
      o.onended = () => pan.disconnect();
    }
  };

  const ease = (p: AudioParam, v: number, k = 0.12) => p.setTargetAtTime(v, c.currentTime, k);
  return {
    step(f) {
      ease(fx.gain, 1, 0.1);
      ease(surf.gain, (f.sea ?? 0) * (0.3 + 0.35 * (f.breaker?.near ?? 0)), 0.3);
      if (f.breaker && f.breaker.wave !== lastWave) {
        if (lastWave >= 0 && f.breaker.near > 0.02) breakWave(f.breaker.near);
        lastWave = f.breaker.wave;
      }
      ease(rain.gain, f.raining ? (f.covered ? 0.035 : 0.16) : 0, 0.5);
      if (f.thunder != null) thunderclap(f.thunder);
      around.step(f);
      /* Single drops on metal and glass near the rider. */
      if (f.raining && !f.covered && (drip -= f.dt) < 0) {
        drip = 0.06 + Math.random() * 0.22;
        grain("bandpass", 2200 + Math.random() * 3800, 0.05 + Math.random() * 0.05, 0.02);
      }
      for (let i = 0; i < VOICES; i++) {
        const v = cars[i];
        const o = f.cars[i];
        if (!o) {
          ease(v.level.gain, 0, 0.25);
          continue;
        }
        const close = clamp(1 - o.gap / 42, 0, 1) ** 2;
        const moving = clamp(o.speed / 12, 0.12, 1.2);
        const doppler = clamp(1 + o.closing / 90, 0.8, 1.25);
        ease(v.level.gain, close * (0.16 + moving * 0.5) * (o.big ? 1.35 : 1));
        ease(v.pan.pan, clamp(o.side, -0.9, 0.9));
        ease(v.wash.frequency, (420 + moving * 620) * doppler);
        ease(v.osc.frequency, (o.big ? 38 : 56) * (0.8 + moving * 0.7) * doppler);
      }
      ease(train.gain, 0.5 * clamp(1 - f.train / 90, 0, 1) ** 2, 0.2);
      if (f.train < 60 && (train2 += f.dt) > 0.62) {
        /* Two wheels over a rail joint. */
        train2 = 0;
        grain("bandpass", 240, 0.3 * (1 - f.train / 60), 0.09);
      }
      ease(wet.gain, f.covered ? 0.5 : 0, 0.25);
      ease(rumble.gain, f.covered ? 0.5 : 0, 0.4);

      /* Terrain: sounds are laid down per metre, so they speed up with the bike. */
      if (f.grounded && f.speed > 0.8) {
        travel += f.speed * f.dt;
        const every = f.surface === "dirt" ? 0.45 : f.surface === "grass" ? 0.7 : f.surface === "walk" ? 1.6 : 9;
        if (travel > every) {
          travel = 0;
          const loud = clamp(f.speed / 14, 0.25, 1);
          if (f.surface === "dirt") grain("bandpass", 380 + Math.random() * 1500, 0.24 * loud, 0.05 + Math.random() * 0.05);
          else if (f.surface === "grass") grain("highpass", 2600 + Math.random() * 1500, 0.09 * loud, 0.1);
          else if (f.surface === "walk") grain("bandpass", 170, 0.34 * loud, 0.05);
          else grain("bandpass", 120, 0.2 * loud, 0.07);
        }
      }
      if (music) score.step();
    },
    hush() {
      ease(fx.gain, 0, 0.03);
    },
    setMusic(on, level = 1) {
      music = on;
      ease(bed.gain, on ? 0.5 * level : 0, 0.3);
    },
    setLevels: around.setLevels,
    honk,
    dispose() {
      around.dispose();
      score.dispose();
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
