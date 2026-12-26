/**
 * The motor, from a real recording of an electric motorcycle.
 *
 * `public/sound/motor.mp3` holds four steady stretches of it, each cleaned and made seamless by
 * `scripts/sound/make_motor.py`, which also prints the table below. They all run the whole time.
 * Speed changes how fast they play and which one is heard, so each only covers the part of the
 * range it was recorded near, and letting go of the throttle fades to the bike coasting.
 */
export const MOTOR_FILE = "/sound/motor.mp3";

interface Cut {
  /** Where it starts in the file and how long it runs, seconds. */
  at: number;
  secs: number;
  /** The motor's own note in it, Hz. */
  note: number;
}
export const CUTS: Record<"low" | "mid" | "high" | "coast", Cut> = {
  low: { at: 0.2, secs: 0.9973, note: 178.4 },
  mid: { at: 1.5973, secs: 2.1997, note: 492.5 },
  high: { at: 4.197, secs: 2.9986, note: 590.1 },
  coast: { at: 7.5956, secs: 2.5984, note: 378.9 },
};
type Name = keyof typeof CUTS;
const NAMES = Object.keys(CUTS) as Name[];

/** The recorded bike's note flat out, and the lowest one worth playing. */
export const TOP_NOTE = 590;
const LOW_NOTE = 48;

const ramp = (v: number, from: number, to: number) => Math.min(1, Math.max(0, (v - from) / (to - from)));

/** How loud each stretch is at this note and throttle. The squares add up to 1, so the level holds. */
export function motorMix(note: number, power: number): Record<Name, number> {
  /* Short handovers: two stretches at once sound like two bikes. */
  const [toMid, toHigh] = [ramp(note, 270, 320), ramp(note, 520, 552)];
  const on = Math.sqrt(ramp(power, 0.05, 0.25));
  return {
    low: on * Math.sqrt(1 - toMid),
    mid: on * Math.sqrt(toMid * (1 - toHigh)),
    high: on * Math.sqrt(toHigh),
    coast: Math.sqrt(1 - on * on),
  };
}

export interface MotorLoops {
  /** `turn` is motor speed, 1 being flat out. `power` is how hard it is pulling, 0 to 1. */
  set(turn: number, power: number, now: number): void;
  stop(): void;
}

export async function loadMotor(c: BaseAudioContext): Promise<AudioBuffer> {
  const res = await fetch(MOTOR_FILE);
  if (!res.ok) throw new Error(`motor sound: ${res.status}`);
  const buffer = await c.decodeAudioData(await res.arrayBuffer());
  const last = CUTS.coast;
  if (buffer.duration < last.at + last.secs) throw new Error("motor sound: cut short");
  return buffer;
}

export function createMotorLoops(c: BaseAudioContext, out: AudioNode, buffer: AudioBuffer): MotorLoops {
  const voices = NAMES.map((name) => {
    const cut = CUTS[name];
    const src = c.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = cut.at;
    src.loopEnd = cut.at + cut.secs;
    const level = c.createGain();
    level.gain.value = 0;
    src.connect(level);
    level.connect(out);
    src.start(0, cut.at);
    return { name, cut, src, level };
  });
  return {
    set(turn, power, now) {
      const note = Math.max(LOW_NOTE, turn * TOP_NOTE);
      const mix = motorMix(note, power);
      for (const v of voices) {
        v.src.playbackRate.setTargetAtTime(note / v.cut.note, now, 0.05);
        v.level.gain.setTargetAtTime(mix[v.name], now, 0.07);
      }
    },
    stop() {
      for (const v of voices) {
        try {
          v.src.stop();
        } catch {
          /* already stopped */
        }
        v.src.disconnect();
        v.level.disconnect();
      }
    },
  };
}
