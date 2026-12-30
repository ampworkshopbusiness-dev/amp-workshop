/** What the bike ran into, by sound: each one is built from scratch, so no two hits are quite the same. */
export type Material = "metal" | "wood" | "glass" | "stone" | "ground" | "rubber" | "water";

const rnd = (lo: number, hi: number) => lo + Math.random() * (hi - lo);

export function playImpact(c: AudioContext, out: AudioNode, noise: AudioBuffer, what: Material, amount: number): void {
  const t0 = c.currentTime;
  const ping = (type: OscillatorType, f: number, to: number, at: number, len: number, level: number) => {
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t0 + at);
    o.frequency.exponentialRampToValueAtTime(to, t0 + at + len);
    g.gain.setValueAtTime(0.0001, t0 + at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, level * amount), t0 + at + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
    o.connect(g).connect(out);
    o.start(t0 + at);
    o.stop(t0 + at + len + 0.02);
    o.onended = () => g.disconnect();
  };
  const grit = (type: BiquadFilterType, f: number, to: number, at: number, len: number, level: number, q = 0.8) => {
    const s = c.createBufferSource();
    const b = c.createBiquadFilter();
    const g = c.createGain();
    s.buffer = noise;
    s.loop = true;
    b.type = type;
    b.Q.value = q;
    b.frequency.setValueAtTime(f, t0 + at);
    b.frequency.exponentialRampToValueAtTime(to, t0 + at + len);
    g.gain.setValueAtTime(level * amount, t0 + at);
    g.gain.exponentialRampToValueAtTime(0.0003, t0 + at + len);
    s.connect(b).connect(g).connect(out);
    s.start(t0 + at, Math.random() * 1.5);
    s.stop(t0 + at + len + 0.02);
    s.onended = () => g.disconnect();
  };

  if (what === "metal") {
    /* A panel folds: a clang that rings unevenly, then scraping. */
    const root = rnd(210, 290);
    [1, 2.76, 5.4, 8.93].forEach((k, i) => ping("triangle", root * k, root * k * 0.985, i * 0.004, 0.9 - i * 0.16, 0.26 / (i + 1)));
    ping("sine", 120, 42, 0, 0.3, 0.6);
    grit("bandpass", 2600, 900, 0, 0.2, 0.5);
    grit("bandpass", rnd(3200, 4600), 2200, 0.16, 0.5, 0.16, 5);
    for (let i = 0; i < 3; i++) ping("triangle", rnd(900, 2100), rnd(700, 900), rnd(0.25, 0.8), 0.16, 0.07);
  } else if (what === "wood") {
    /* A trunk or a plank: a hollow knock, a crack, then splinters. */
    for (const f of [150, 290, 520]) ping("sine", f * rnd(0.95, 1.05), f * 0.7, 0, 0.13, 0.5);
    grit("bandpass", 1700, 700, 0.03, 0.09, 0.8, 1.6);
    for (let i = 0; i < 9; i++) grit("bandpass", rnd(900, 3200), rnd(600, 900), rnd(0.07, 0.5), rnd(0.012, 0.04), rnd(0.16, 0.5), 2.4);
    ping("sine", 95, 40, 0.42, 0.3, 0.4);
  } else if (what === "glass") {
    /* A pane goes, then the pieces land. */
    grit("highpass", 5200, 3400, 0, 0.28, 0.6);
    ping("sine", 150, 60, 0, 0.14, 0.5);
    for (let i = 0; i < 20; i++) {
      const f = rnd(2300, 7600);
      ping("sine", f, f * 0.99, 0.02 + Math.random() ** 1.7 * 0.95, rnd(0.05, 0.22), rnd(0.03, 0.12));
    }
  } else if (what === "rubber") {
    /* A tire stack: soft and hollow, then the loose ones bounce. */
    ping("sine", 120, 62, 0, 0.2, 0.7);
    for (let i = 0; i < 5; i++) ping("sine", rnd(135, 190), 78, 0.16 + i * rnd(0.13, 0.2), 0.11, 0.3 - i * 0.05);
    grit("lowpass", 620, 260, 0, 0.16, 0.35, 0.8);
  } else if (what === "stone") {
    /* Dead weight: a dull thud, grinding, then crumbs. */
    ping("sine", 105, 30, 0, 0.42, 0.9);
    grit("lowpass", 1200, 240, 0, 0.32, 0.9);
    for (let i = 0; i < 10; i++) grit("bandpass", rnd(500, 1800), rnd(350, 600), rnd(0.1, 0.8), rnd(0.02, 0.06), rnd(0.08, 0.3), 1.4);
  } else if (what === "water") {
    /* Into the sea: a deep slap, a wide sheet of spray that falls away, then bubbles under it. */
    ping("sine", 82, 30, 0, 0.42, 0.85);
    grit("lowpass", 900, 180, 0, 0.22, 0.75);
    grit("bandpass", 3200, 700, 0.01, 0.55, 0.9, 0.6);
    grit("highpass", 5200, 2800, 0.06, 0.9, 0.32);
    for (let i = 0; i < 9; i++) {
      const f = rnd(320, 880);
      ping("sine", f, f * rnd(1.5, 2.4), rnd(0.05, 0.7), rnd(0.04, 0.1), rnd(0.05, 0.14));
    }
  } else {
    /* Off into the dirt. */
    ping("sine", 96, 30, 0, 0.45, 0.62);
    grit("bandpass", 1100, 300, 0, 0.42, 0.42, 0.7);
  }
  /* Whatever it was, the bike itself rattles. */
  if (what !== "metal") ping("triangle", 430 + amount * 120, 160, 0.01, 0.2, 0.14);
}
