/**
 * What the other bikes sound like from the saddle: the motor coming up, passing and dropping away, the
 * air as one goes by, a burnout, and a peg or a fallen bike on the road. Only the nearest few get a
 * voice, and each keeps the same one while it is close.
 */
import { createMotorLoops, type MotorLoops } from "./motorLoops";

export interface HeardBike {
  id: string;
  x: number;
  z: number;
  /** Meters a second, and what it can do flat out. */
  speed: number;
  top: number;
  /** Rear tire spinning or sliding, and metal on the ground, 0 to 1. */
  slip: number;
  scrape: number;
  /** On sand or grass, which hisses instead of screeching. */
  loose: boolean;
}
export interface Ear {
  x: number;
  z: number;
  /** 0 looks down -z, positive turns right. */
  yaw: number;
}
export interface OtherBikes {
  step(bikes: readonly HeardBike[], ear: Ear, dt: number, motor: number): void;
  hush(): void;
  dispose(): void;
}

export const VOICES = 3;
/** Nothing is heard past this many meters. */
export const EARSHOT = 90;
const SOUND = 343;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** How loud something is this far away: full beside the rider, nothing at EARSHOT. */
export const nearness = (gap: number): number => (gap >= EARSHOT ? 0 : (1 - gap / EARSHOT) / (1 + (gap / 9) ** 1.5));
/** -1 is hard left, 1 hard right. A bike right alongside is never all in one ear. */
export function sideOf(ear: Ear, x: number, z: number): number {
  const [dx, dz] = [x - ear.x, z - ear.z];
  return clamp((dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw)) / Math.max(4, Math.hypot(dx, dz)), -1, 1) * 0.85;
}
/** How much higher a sound is while its source closes in at `closing` m/s, and lower once it leaves. */
export const doppler = (closing: number): number => SOUND / (SOUND - clamp(closing, -70, 70));

/** The nearest bikes on the voices, leaving every bike that already has one where it is. */
export function seat(now: readonly (string | null)[], nearest: readonly string[]): (string | null)[] {
  const want = nearest.slice(0, now.length);
  const out = now.map((id) => (id !== null && want.includes(id) ? id : null));
  for (const id of want) if (!out.includes(id)) out[out.indexOf(null)] = id;
  return out;
}

export function createOtherBikes(c: BaseAudioContext, out: AudioNode, noise: AudioBuffer, recording: AudioBuffer): OtherBikes {
  const voices = Array.from({ length: VOICES }, () => {
    const pan = c.createStereoPanner();
    pan.connect(out);
    const gain = () => {
      const g = c.createGain();
      g.gain.value = 0;
      g.connect(pan);
      return g;
    };
    const [motor, air, tire, metal] = [gain(), gain(), gain(), gain()];
    /* Far off, only the low part of a motor carries. */
    const dull = c.createBiquadFilter();
    dull.type = "lowpass";
    dull.connect(motor);
    const loops: MotorLoops = createMotorLoops(c, dull, recording);
    const src = c.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const band = (to: AudioNode, hz: number, q: number) => {
      const f = c.createBiquadFilter();
      f.type = "bandpass";
      f.frequency.value = hz;
      f.Q.value = q;
      src.connect(f).connect(to);
      return f;
    };
    const wind = band(air, 700, 0.6);
    const screech = [band(tire, 1200, 9), band(tire, 2470, 11)];
    band(tire, 620, 0.9);
    const rasp = band(metal, 1700, 1.6);
    band(metal, 3140, 22);
    band(metal, 5200, 3.5);
    src.start(0, Math.random());
    return { id: null as string | null, gap: 0, closing: 0, speed: 0, pull: 0, pan, motor, air, tire, metal, dull, loops, src, wind, screech, rasp };
  });
  const quiet = (v: (typeof voices)[number]) => {
    for (const g of [v.motor, v.air, v.tire, v.metal]) g.gain.setTargetAtTime(0, c.currentTime, 0.08);
  };

  return {
    step(bikes, ear, dt, level) {
      if (dt <= 0) return;
      const t = c.currentTime;
      const near = bikes
        .map((b) => ({ b, gap: Math.hypot(b.x - ear.x, b.z - ear.z) }))
        .filter((q) => q.gap < EARSHOT)
        .sort((a, b) => a.gap - b.gap);
      const seats = seat(voices.map((v) => v.id), near.map((q) => q.b.id));
      for (const [i, v] of voices.entries()) {
        const it = seats[i] === null ? null : near.find((q) => q.b.id === seats[i])!;
        const fresh = v.id !== seats[i];
        v.id = seats[i];
        if (!it) {
          quiet(v);
          continue;
        }
        const { b, gap } = it;
        if (fresh) [v.gap, v.closing, v.speed, v.pull] = [gap, 0, b.speed, 0.4];
        const ease = Math.min(1, dt * 8);
        v.closing += (clamp((v.gap - gap) / dt, -70, 70) - v.closing) * ease;
        /* Nobody says how far the throttle is open, but the speed gives it away. */
        v.pull += (clamp(0.3 + ((b.speed - v.speed) / dt) * 0.18, 0, 1) - v.pull) * Math.min(1, dt * 5);
        [v.gap, v.speed] = [gap, b.speed];
        const loud = nearness(gap);
        const spinning = b.slip > 0.7;
        const turn = Math.max(clamp(b.speed / Math.max(1, b.top), 0, 1.2), spinning ? 0.75 : 0);
        v.pan.pan.setTargetAtTime(sideOf(ear, b.x, b.z), t, 0.05);
        v.loops.set(turn * doppler(v.closing), spinning ? 1 : v.pull, t);
        v.dull.frequency.setTargetAtTime(900 + 7000 * loud, t, 0.08);
        v.motor.gain.setTargetAtTime(clamp(turn * 14, 0, 1) * (0.3 + Math.max(v.pull, spinning ? 1 : 0) * 0.3) * loud * level, t, 0.05);
        /* The air a passing bike pushes: only right beside it, and only when one is really going by. */
        const rush = clamp(Math.max(Math.abs(v.closing) / 14, b.speed / 60), 0, 1);
        v.wind.frequency.setTargetAtTime(420 + rush * 700, t, 0.05);
        v.air.gain.setTargetAtTime((rush * 0.75) / (1 + (gap / 3.5) ** 2), t, 0.05);
        const f = (980 + clamp(b.speed, 0, 32) * 12 + Math.random() * 80) * doppler(v.closing);
        for (const [k, s] of v.screech.entries()) s.frequency.setTargetAtTime(b.loose ? 420 : f * (k ? 2.06 : 1), t, 0.04);
        v.tire.gain.setTargetAtTime(b.slip * (b.loose ? 0.4 : 1.1) * loud * (0.85 + Math.random() * 0.3), t, 0.04);
        v.rasp.frequency.setTargetAtTime(b.loose ? 560 : 1100 + b.scrape * 1200 + Math.random() * 400, t, 0.03);
        v.metal.gain.setTargetAtTime(b.scrape * (b.loose ? 0.5 : 1.3) * loud * (0.5 + Math.random() * 0.5), t, 0.03);
      }
    },
    hush() {
      for (const v of voices) {
        v.id = null;
        quiet(v);
      }
    },
    dispose() {
      for (const v of voices) {
        v.loops.stop();
        v.src.stop();
        v.pan.disconnect();
      }
    },
  };
}
