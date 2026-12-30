#!/usr/bin/env python3
"""Synthesises falcon-cat@local/sounds/*.wav. No recordings are used.

A voice is a rough pitch glide, rich in harmonics, shaped by the mouth. What makes it a cat and not a
whistle: most of the sound is the ring of the mouth at 2 to 3.5 kHz, far above the pitch itself, which
wavers a little all the time.
"""
import wave
from pathlib import Path
import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "falcon-cat@local/sounds"
rng = np.random.default_rng(4)


def smooth(x, n):
    window = np.hanning(2 * n + 1)
    return np.convolve(np.pad(x, n, mode="edge"), window / window.sum(), "valid")


def curve(t, *points):
    """Smooth curve through (time 0..1, value) points."""
    x, y = zip(*points)
    return smooth(np.interp(t, x, y), max(3, len(t) // 16))


def waver(n, seconds):
    """Slow noise around 0, about -1..1."""
    x = smooth(rng.standard_normal(n + 2000), int(SR * seconds))[1000:n + 1000]
    return x / (np.abs(x).max() + 1e-9)


def band(x, low, high):
    """Keeps low..high Hz, with soft edges."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    keep = 1 / (1 + (low / np.maximum(f, 1)) ** 6) / (1 + (f / high) ** 6)
    return np.fft.irfft(np.fft.rfft(x) * keep, len(x))


def voice(seconds, pitch, mouth, loud, rough=0.012, breath=0.05):
    """`mouth` lists resonances: (points of the frequency, bandwidth, points of the strength)."""
    n = int(SR * seconds)
    t = np.linspace(0, 1, n)
    f0 = curve(t, *pitch) * (1 + rough * waver(n, 0.006) + 0.012 * waver(n, 0.05))
    phase = 2 * np.pi * np.cumsum(f0) / SR
    shapes = [(curve(t, *f), width, curve(t, *g)) for f, width, g in mouth]
    out = np.zeros(n)
    for h in range(1, 34):
        f = f0 * h
        ring = sum(g / np.sqrt(1 + ((f - at) / width) ** 2) ** 1.7 for at, width, g in shapes)
        # each harmonic flickers on its own, as in a real throat
        flicker = 1 + 0.22 * waver(n, 0.012)
        out += np.where(f < 15000, ring * h ** -0.35 * flicker * np.sin(phase * h + h * h * 0.7), 0)
    out /= np.abs(out).max()
    air = band(rng.standard_normal(n), 1800, 7000)
    air *= 0.6 + 0.4 * np.sin(phase)  # the breath comes in puffs with the voice
    return (out + breath * air / np.abs(air).max()) * curve(t, *loud)


def room(x, strength=0.16):
    """The faint echo of a small room, so that it does not sound glued to the ear."""
    n = int(SR * 0.13)
    tail = band(rng.standard_normal(n), 300, 5000) * np.exp(-np.linspace(0, 7, n))
    tail /= np.sqrt((tail ** 2).sum())
    size = len(x) + n
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(tail, size), size)
    return np.pad(x, (0, n)) + strength * wet


def save(name, x, peak):
    fade = int(SR * 0.006)
    x = x.copy()
    x[:fade] *= np.linspace(0, 1, fade)
    x[-fade:] *= np.linspace(1, 0, fade)
    x = x / np.abs(x).max() * peak
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())


def meow(seconds, pitch, wide):
    """m - ee - ow: closed and humming, then open and ringing, then rounding off."""
    mouth = [
        ([(0, 620), (0.16, 800), (0.4, 1250 * wide), (0.75, 1050), (1, 700)], 190, [(0, 0.5), (0.2, 0.28), (0.6, 0.36), (1, 0.6)]),
        ([(0, 1900), (0.16, 2500), (0.4, 2650 * wide), (0.75, 1900), (1, 1350)], 260, [(0, 0.12), (0.18, 0.9), (0.6, 1), (0.85, 0.6), (1, 0.25)]),
        ([(0, 3000), (0.3, 3350), (0.75, 3000), (1, 2700)], 330, [(0, 0.05), (0.2, 0.8), (0.6, 0.75), (1, 0.08)]),
        ([(0, 5200), (1, 5000)], 600, [(0, 0), (0.25, 0.22), (0.7, 0.14), (1, 0)]),
    ]
    loud = [(0, 0), (0.07, 0.28), (0.24, 0.85), (0.42, 1), (0.7, 0.72), (0.9, 0.22), (1, 0)]
    return room(voice(seconds, pitch, mouth, loud))


def chirp(seconds, pitch, trill):
    """The rolled "mrrp?" of a cat that says hello."""
    n = int(SR * seconds)
    t = np.linspace(0, 1, n)
    mouth = [
        ([(0, 700), (0.6, 900), (1, 1300)], 200, [(0, 0.8), (1, 0.4)]),
        ([(0, 1800), (0.6, 2200), (1, 2900)], 280, [(0, 0.3), (0.5, 0.7), (1, 1)]),
        ([(0, 3100), (1, 3500)], 350, [(0, 0.12), (1, 0.6)]),
    ]
    x = voice(seconds, pitch, mouth, [(0, 0), (0.12, 0.7), (0.75, 1), (1, 0)], breath=0.07)
    roll = (0.5 + 0.5 * np.sin(2 * np.pi * trill * t * seconds)) ** 1.5
    return room(x * (1 - 0.72 * roll * curve(t, (0, 1), (0.5, 1), (0.74, 0), (1, 0))), 0.12)


def purr():
    """Little thuds in the throat, 25 a second, in and out with the breath."""
    seconds = 3.4
    n = int(SR * seconds)
    x = np.zeros(n + SR)
    at = 0.03
    while at < seconds - 0.05:
        u = at / seconds * 2 % 1  # two breaths
        out = at / seconds * 2 % 2 < 1
        level = np.sin(np.pi * u) ** 0.6 * (1 if out else 0.68)
        m = int(SR * 0.06)
        s = np.arange(m) / SR
        thud = sum(g * np.exp(-s / d) * np.sin(2 * np.pi * f * (1 + 0.05 * rng.standard_normal()) * s)
                   for f, d, g in [(95, 0.012, 1), (210, 0.009, 0.9), (430, 0.006, 0.8), (900, 0.004, 0.55)])
        rasp = band(rng.standard_normal(m), 350, 2600 if out else 3400) * np.exp(-s / 0.007)
        x[int(at * SR):int(at * SR) + m] += level * (0.85 + 0.3 * rng.random()) * (thud + 0.55 * rasp / np.abs(rasp).max())
        at += (1 / (25.5 if out else 23)) * (1 + 0.035 * rng.standard_normal())
    breath = band(rng.standard_normal(n), 500, 2400)
    x[:n] += 0.05 * breath / np.abs(breath).max() * np.abs(np.sin(2 * np.pi * np.arange(n) / n))
    return room(x[:n], 0.08)


def pat():
    """A soft paw on a table."""
    n = int(SR * 0.11)
    s = np.arange(n) / SR
    body = np.sin(2 * np.pi * np.cumsum(120 + 110 * np.exp(-s / 0.012)) / SR) * np.exp(-s / 0.022)
    fur = band(rng.standard_normal(n), 300, 2200) * np.exp(-s / 0.008)
    return body + 0.4 * fur / np.abs(fur).max()


def squeak():
    n = int(SR * 0.15)
    t = np.linspace(0, 1, n)
    f = curve(t, (0, 2300), (0.35, 3300), (0.6, 2900), (1, 2500)) * (1 + 0.01 * waver(n, 0.004))
    phase = 2 * np.pi * np.cumsum(f) / SR
    x = np.sin(phase) + 0.3 * np.sin(2 * phase) + 0.1 * np.sin(3 * phase)
    return room(x * curve(t, (0, 0), (0.15, 1), (0.6, 0.7), (1, 0)), 0.1)


def thump():
    """An empty cardboard box lands."""
    n = int(SR * 0.26)
    s = np.arange(n) / SR
    x = sum(g * np.sin(2 * np.pi * f * s) * np.exp(-s / d) for f, d, g in [(105, 0.05, 1), (178, 0.035, 0.7), (290, 0.025, 0.4)])
    card = band(rng.standard_normal(n), 250, 1800) * np.exp(-s / 0.03)
    return room(x + 0.8 * card / np.abs(card).max(), 0.1)


def crash():
    """A cup on a hard floor: a knock, then the pieces ring, each a little later."""
    n = int(SR * 0.8)
    x = np.zeros(n)
    s = np.arange(int(SR * 0.03)) / SR
    knock = band(rng.standard_normal(len(s)), 500, 9000) * np.exp(-s / 0.006)
    x[:len(s)] += 1.6 * knock / np.abs(knock).max()
    for i in range(22):
        at, f = 0.004 + 0.42 * rng.random() ** 2.2, 1900 + 5200 * rng.random()
        m = int(SR * 0.16)
        s = np.arange(m) / SR
        ring = sum(np.sin(2 * np.pi * f * r * s + rng.random() * 6) * g for r, g in [(1, 1), (1.52, 0.6), (2.31, 0.3)]) * np.exp(-s / (0.012 + 0.03 * rng.random()))
        x[int(at * SR):int(at * SR) + m] += ring * (0.55 * np.exp(-at / 0.2))
    return room(x, 0.12)


def screech(notes, low, high):
    """kree - kree: a falcon; each cry goes up, breaks and falls off."""
    out = []
    for i in range(notes):
        n = int(SR * (0.17 if i < notes - 1 else 0.3))
        t = np.linspace(0, 1, n)
        f = curve(t, (0, low), (0.25, high), (0.6, high * 0.94), (1, low * 0.8)) * (1 + 0.02 * waver(n, 0.003))
        phase = 2 * np.pi * np.cumsum(f) / SR
        x = np.sin(phase) + 0.45 * np.sin(2 * phase) + 0.2 * np.sin(3 * phase)
        rasp = 1 + 0.45 * np.sin(2 * np.pi * 92 * t * n / SR)
        hiss = band(rng.standard_normal(n), 1800, 6000)
        out += [(x * rasp + 0.5 * hiss / np.abs(hiss).max()) * curve(t, (0, 0), (0.08, 1), (0.6, 0.8), (1, 0)), np.zeros(int(SR * 0.04))]
    return room(np.concatenate(out), 0.14)


def trill():
    """A contented falcon, quietly to itself."""
    out = []
    for i in range(6):
        n = int(SR * 0.055)
        t = np.linspace(0, 1, n)
        phase = 2 * np.pi * np.cumsum(curve(t, (0, 1500 - 60 * i), (0.5, 1950 - 70 * i), (1, 1400 - 60 * i))) / SR
        out += [(np.sin(phase) + 0.2 * np.sin(2 * phase)) * np.sin(np.pi * t) ** 1.5 * (1 - 0.1 * i), np.zeros(int(SR * 0.03))]
    return room(np.concatenate(out), 0.16)


save("meow", meow(0.72, [(0, 520), (0.2, 660), (0.45, 700), (0.75, 630), (1, 470)], 1), 0.5)
save("meow-2", meow(0.5, [(0, 600), (0.3, 780), (0.6, 800), (1, 640)], 1.06), 0.45)
save("meow-3", meow(0.95, [(0, 470), (0.15, 600), (0.35, 720), (0.6, 640), (0.85, 560), (1, 420)], 0.95), 0.5)
save("chirp", chirp(0.32, [(0, 380), (0.5, 470), (1, 760)], 28), 0.4)
save("chirp-2", chirp(0.24, [(0, 450), (0.5, 560), (1, 900)], 31), 0.36)
save("purr", purr(), 0.42)
save("pat", pat(), 0.3)
save("squeak", squeak(), 0.22)
save("thump", thump(), 0.35)
save("crash", crash(), 0.32)
save("screech", screech(3, 1700, 2500), 0.3)
save("screech-2", screech(2, 1850, 2700), 0.3)
save("trill", trill(), 0.28)


def bleat(seconds, pitch, shakes):
    """meh-eh-eh: one throaty vowel, chopped by the throat about nine times a second."""
    mouth = [
        ([(0, 480), (0.14, 720), (0.8, 690), (1, 560)], 150, [(0, 0.8), (0.2, 0.9), (1, 0.7)]),
        ([(0, 1500), (0.14, 1850), (0.8, 1760), (1, 1500)], 210, [(0, 0.1), (0.16, 0.85), (0.8, 0.8), (1, 0.3)]),
        ([(0, 2600), (1, 2500)], 300, [(0, 0.05), (0.2, 0.6), (0.8, 0.5), (1, 0.1)]),
    ]
    x = voice(seconds, pitch, mouth, [(0, 0), (0.06, 0.4), (0.18, 1), (0.6, 0.85), (0.9, 0.4), (1, 0)], rough=0.02, breath=0.06)
    t = np.linspace(0, 1, len(x))
    chop = (0.5 + 0.5 * np.sin(2 * np.pi * shakes * t * seconds)) ** 1.3
    return room(x * (1 - 0.8 * chop * curve(t, (0, 0), (0.22, 0.2), (0.35, 1), (1, 1))), 0.12)


save("bleat", bleat(0.85, [(0, 300), (0.2, 385), (0.6, 365), (1, 290)], 9), 0.45)
save("bleat-2", bleat(0.55, [(0, 340), (0.25, 450), (1, 350)], 10), 0.4)
