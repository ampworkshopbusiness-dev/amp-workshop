"""
Cuts the ride's motor loops out of a real recording of an electric motorcycle.

Each loop is a stretch of the recording with its pitch held still (the bike was speeding up or
slowing down), the background noise taken out, and its end faded into its start. All of them go in
one file, because `src/ride/motorLoops.ts` knows where each one sits. It prints that table.

Run: python3 scripts/sound/make_motor.py recording.wav out.wav   (mono, 44.1 kHz; needs numpy, scipy)
"""
import sys

import numpy as np
import scipy.io.wavfile as wavfile
import scipy.ndimage as nd
import scipy.signal as sg

SR = 44100
PAD = 0.2
# name, from, to (seconds), a time where the pitch is known, that pitch, loop length
CUTS = [
    ("low", 4.15, 5.55, 5.3, 199, 1.0),
    ("mid", 6.35, 9.3, 7.0, 420, 2.2),
    ("high", 9.9, 15.5, 12.0, 591, 3.0),
    ("coast", 16.3, 22.6, 17.0, 479, 2.6),
]


def pitch(x, start, stop, at, known):
    """The motor's own note through a stretch, followed outward from a moment where it is known."""
    hop = 256
    f, t, z = sg.stft(x, SR, nperseg=4096, noverlap=4096 - hop, nfft=16384)
    m = np.log(np.abs(z) + 1e-5)
    step = f[1]

    def best(i, near, width):
        tries = near * np.linspace(1 - width, 1 + width, 61)
        score = [sum(np.interp(c * h / step, np.arange(len(m)), m[:, i]) for h in (1, 2, 3, 4, 5)) for c in tries]
        return tries[int(np.argmax(score))]

    lo, hi, mid = (int(np.argmin(abs(t - v))) for v in (start, stop, at))
    out = np.zeros(len(t))
    out[mid] = best(mid, known, 0.05)
    for way, end in ((1, hi), (-1, lo)):
        i = mid
        while i != end:
            out[i + way] = best(i + way, out[i], 0.012)
            i += way
    return t[lo : hi + 1], nd.gaussian_filter1d(out[lo : hi + 1], 5)


def straighten(x, t, f0, to):
    """Plays the stretch back at a changing speed so its note stays at `to`."""
    up = sg.resample_poly(x, 4, 1)
    fine = np.arange(t[0], t[-1], 1 / SR)
    turns = np.concatenate([[0], np.cumsum(np.interp(fine, t, f0))[:-1]]) / SR
    even = np.arange(0, turns[-1], to / SR)
    where = np.interp(even, turns, fine)
    return np.interp(where * SR * 4, np.arange(len(up)), up)


def clean(x, keep):
    """Keeps what holds still (the motor's notes) and `keep` of everything else (wind, chain, room)."""
    f, _, z = sg.stft(x, SR, nperseg=4096, noverlap=4096 - 512)
    m = np.abs(z)
    held = nd.median_filter(m, size=(1, 61), mode="reflect")
    rest = nd.median_filter(m, size=(41, 1), mode="reflect")
    mask = held**2 / (held**2 + (1.6 * rest) ** 2 + 1e-12)
    mask = keep + (1 - keep) * mask
    mask[f < 70] = 0
    mask[f > 9000] *= 0.3
    _, y = sg.istft(z * mask, SR, nperseg=4096, noverlap=4096 - 512)
    return y


def loop(x, secs, note):
    """A seamless `secs` of it: the start that best matches its own end, then a crossfade."""
    n, fade = int(secs * SR), int(0.18 * SR)
    spare = len(x) - n - fade
    if spare < 0:
        raise SystemExit(f"stretch too short: {len(x) / SR:.2f}s for {secs}s")
    best = (-2.0, 0, n)
    for a in range(0, max(1, spare), max(1, spare // 24)):
        head = x[a : a + fade]
        for cut in range(n - int(SR / note), n + 1, 4):
            tail = x[a + cut : a + cut + fade]
            if len(tail) < fade:
                continue
            c = float(np.dot(head, tail) / (np.linalg.norm(head) * np.linalg.norm(tail) + 1e-9))
            best = max(best, (c, a, cut))
    match, a, n = best
    y = x[a : a + n].copy()
    k = np.linspace(0, 1, fade)
    # Closely matched ends add up like one sound, so a straight fade keeps the level; others need more.
    up, down = (k, 1 - k) if match > 0.5 else (np.sqrt(k), np.sqrt(1 - k))
    y[:fade] = x[a : a + fade] * up + x[a + n : a + n + fade] * down
    # Even out slow swells, so it does not pulse every time round.
    level = np.sqrt(nd.uniform_filter1d(np.tile(y**2, 3), int(0.25 * SR)))[n : 2 * n]
    y *= level.mean() / np.maximum(level, level.mean() * 0.3)
    return y / np.sqrt((y**2).mean()), match


rate, x = wavfile.read(sys.argv[1])
assert rate == SR and x.ndim == 1
x = x.astype(float) / 32768
parts, at = [], 0.0
for name, a, b, when, known, secs in CUTS:
    t, f0 = pitch(x, a, b, when, known)
    note = float(np.median(f0))
    y = straighten(x, t, f0, note)
    y, match = loop(clean(y, 0.03), secs, note)
    pad = int(PAD * SR)
    parts.append(np.concatenate([y[-pad:], y, y[:pad]]))
    print(f"  {name}: {{ at: {at + PAD:.4f}, secs: {len(y) / SR:.4f}, note: {note:.1f} }},  // {f0[0]:.0f} to {f0[-1]:.0f} Hz, ends match {match:.2f}")
    at += len(parts[-1]) / SR
y = np.concatenate(parts)
y *= 0.16
print(f"  // {at:.2f}s in all, peak {np.abs(y).max():.2f}")
wavfile.write(sys.argv[2], SR, (np.clip(y, -1, 1) * 32767).astype(np.int16))
