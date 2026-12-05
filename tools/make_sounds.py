#!/usr/bin/env python3
"""
Generates the app's UI sounds.

They are synthesised rather than downloaded so the repo has no opaque binary
blobs: if you want a different tick, change the numbers here and re-run.

    python3 tools/make_sounds.py

Design notes. These play over a swipe, so they have to be short enough not to
overlap the next one and quiet enough not to be the loudest thing in a bar.
Everything is a sine with a fast attack and an exponential decay -- square or
saw waves read as "error beep" on a phone speaker. Each file ends on a true
zero crossing so there is no click when playback stops.
"""
import math
import struct
import wave
from pathlib import Path

RATE = 22050          # plenty for a 1 kHz-ish tick, and a quarter the size of 48k
OUT = Path(__file__).resolve().parent.parent / "assets" / "sounds"


def tone(freq, seconds, decay, volume, start=0.0, sweep=0.0):
    """One exponentially decaying sine, optionally sweeping in pitch."""
    n = int(RATE * seconds)
    out = []
    for i in range(n):
        t = i / RATE
        f = freq + sweep * (t / seconds)
        # 4 ms attack stops the speaker popping on the first sample.
        attack = min(1.0, t / 0.004)
        env = attack * math.exp(-decay * t)
        out.append(volume * env * math.sin(2 * math.pi * f * (start + t)))
    return out


def mix(*layers):
    longest = max(len(x) for x in layers)
    out = [0.0] * longest
    for layer in layers:
        for i, v in enumerate(layer):
            out[i] += v
    return out


def write(name, samples):
    # Fade the last 3 ms to zero so the file cannot end mid-wave.
    tail = int(RATE * 0.003)
    for i in range(max(0, len(samples) - tail), len(samples)):
        samples[i] *= (len(samples) - i) / tail

    peak = max(abs(s) for s in samples) or 1.0
    # Leave headroom: these sit under speech and music, they do not compete.
    scale = 0.55 / peak

    path = OUT / name
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(b"".join(
            struct.pack("<h", int(max(-1.0, min(1.0, s * scale)) * 32767)) for s in samples
        ))
    print(f"  {name:16} {path.stat().st_size / 1024:6.1f} KB  {len(samples) / RATE * 1000:5.0f} ms")


OUT.mkdir(parents=True, exist_ok=True)
print("writing sounds:")

# Yes: a short tick that lifts slightly. Reads as "kept".
write("yes.wav", mix(
    tone(660, 0.085, decay=42, volume=1.0, sweep=180),
    tone(1320, 0.060, decay=60, volume=0.22),
))

# No: the same gesture, pitched down and duller. Reads as "gone" without
# sounding like a failure -- rejecting a bar is not an error.
write("no.wav", mix(
    tone(300, 0.090, decay=46, volume=1.0, sweep=-70),
))

# Match: a major triad, arpeggiated fast. The only sound allowed to feel good.
write("match.wav", mix(
    tone(523.25, 0.55, decay=7.0, volume=0.9),                      # C5
    [0.0] * int(RATE * 0.055) + tone(659.25, 0.52, decay=7.0, volume=0.8),   # E5
    [0.0] * int(RATE * 0.110) + tone(783.99, 0.60, decay=6.0, volume=0.9),   # G5
    [0.0] * int(RATE * 0.110) + tone(1567.98, 0.45, decay=9.0, volume=0.18), # G6 shimmer
))
