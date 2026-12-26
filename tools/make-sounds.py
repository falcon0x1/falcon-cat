#!/usr/bin/env python3
"""Synthesises falcon-cat@local/sounds/*.wav: harmonics of a pitch glide, shaped by moving formants."""
import wave
from pathlib import Path
import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "falcon-cat@local/sounds"
rng = np.random.default_rng(4)


def curve(t, *points):
    """Smooth curve through (time 0..1, value) points."""
    x, y = zip(*points)
    raw = np.interp(t, x, y)
    n = max(3, len(t) // 14)
    return np.convolve(np.pad(raw, n, mode="edge"), np.hanning(2 * n + 1) / np.hanning(2 * n + 1).sum(), "valid")


def voice(t, f0, formants, tilt=1.1, breath=0.02):
    """Sum of harmonics of f0; each formant is (frequency curve, bandwidth, gain)."""
    phase = 2 * np.pi * np.cumsum(f0) / SR
    out = np.zeros_like(t)
    for h in range(1, 26):
        f = f0 * h
        gain = sum(g / (1 + ((f - fc) / bw) ** 2) for fc, bw, g in formants)
        out += np.where(f < SR * 0.4, gain * h ** -tilt * np.sin(phase * h + h * h * 0.7), 0)
    return out + breath * rng.standard_normal(len(t)) * np.abs(out).max()


def save(name, x, peak):
    fade = int(SR * 0.008)
    x[:fade] *= np.linspace(0, 1, fade)
    x[-fade:] *= np.linspace(1, 0, fade)
    x = x / np.abs(x).max() * peak
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def meow():
    n = int(SR * 0.62); t = np.linspace(0, 1, n)
    f0 = curve(t, (0, 480), (0.22, 700), (0.45, 760), (1, 430)) * (1 + 0.012 * np.sin(2 * np.pi * 6.5 * t * 0.62))
    mouth = [(curve(t, (0, 420), (0.18, 700), (0.45, 1150), (0.8, 750), (1, 480)), 170, 1.0),
             (curve(t, (0, 1500), (0.16, 2500), (0.45, 1900), (0.8, 1150), (1, 900)), 240, 0.75),
             (curve(t, (0, 3000), (0.4, 3400), (1, 2800)), 380, 0.3)]
    return voice(t, f0, mouth) * curve(t, (0, 0), (0.1, 0.35), (0.3, 1), (0.6, 0.85), (1, 0))


def chirp():
    n = int(SR * 0.3); t = np.linspace(0, 1, n)
    f0 = curve(t, (0, 360), (0.5, 470), (1, 800))
    trill = 1 - 0.55 * (0.5 + 0.5 * np.sin(2 * np.pi * 27 * t * 0.3)) * curve(t, (0, 1), (0.55, 1), (0.8, 0), (1, 0))
    mouth = [(curve(t, (0, 480), (1, 850)), 180, 1), (curve(t, (0, 1300), (1, 2300)), 280, 0.5)]
    return voice(t, f0, mouth, breath=0.03) * trill * curve(t, (0, 0), (0.15, 0.8), (0.75, 1), (1, 0))


def purr():
    secs = 2.6; n = int(SR * secs); t = np.arange(n) / SR; u = t / secs
    rate = curve(u, (0, 25), (0.45, 27), (0.55, 22), (1, 23))
    beat = np.exp(-7 * (np.cumsum(rate) / SR % 1))
    noise = np.fft.rfft(rng.standard_normal(n)); f = np.fft.rfftfreq(n, 1 / SR)
    noise = np.fft.irfft(noise * np.exp(-((np.log2(np.maximum(f, 1) / 190)) ** 2) / 1.6), n)
    return noise * beat * curve(u, (0, 0), (0.12, 0.9), (0.42, 1), (0.5, 0.35), (0.6, 0.8), (0.85, 0.7), (1, 0))


save("meow", meow(), 0.5)
save("chirp", chirp(), 0.35)
save("purr", purr(), 0.4)
