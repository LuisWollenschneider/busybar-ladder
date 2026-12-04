#!/usr/bin/env python3
"""Writes Ladder's sounds into src/sounds/.

.snd is what the firmware's own asset build makes from a WAV: headerless signed
16-bit little-endian mono PCM at 44.1 kHz. Kept short, so they cost little flash:

  win.snd     two rising notes: a match won
  draw.snd    two even notes: a draw
  leader.snd  a short fanfare: a new leader at the top

    python3 tools/sounds.py [volume 0-100, default 70]
"""
import math
import os
import struct
import sys

RATE = 44100
FADE_S = 0.004
TAU = 2.0 * math.pi


def tone(w):
    return (math.sin(w) + 0.25 * math.sin(2 * w) + 0.1 * math.sin(3 * w)) / 1.35


def note(freq, duration, decay=0.0):
    count = max(1, round(duration * RATE))
    fade = max(1, min(count // 2, round(FADE_S * RATE)))
    for i in range(count):
        env = min(1.0, i / fade, (count - 1 - i) / fade)
        if decay:
            env *= math.exp(-decay * i / RATE)
        yield tone(TAU * freq * i / RATE) * env


def rest(duration):
    return [0.0] * round(duration * RATE)


SOUNDS = {
    "win": lambda: [*note(784.0, 0.09), *rest(0.03), *note(1175.0, 0.18, decay=8)],
    "draw": lambda: [*note(880.0, 0.09), *rest(0.04), *note(880.0, 0.14, decay=10)],
    "leader": lambda: [*note(784.0, 0.1), *rest(0.02), *note(988.0, 0.1), *rest(0.02),
                       *note(1175.0, 0.1), *rest(0.02), *note(1568.0, 0.35, decay=4)],
}


def main():
    volume = int(sys.argv[1]) if len(sys.argv) > 1 else 70
    gain = max(0.0, min(1.0, volume / 100.0))
    folder = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "src", "sounds")
    os.makedirs(folder, exist_ok=True)
    for name, make in SOUNDS.items():
        data = [int(max(-1.0, min(1.0, v * gain)) * 32767) for v in make()]
        with open(os.path.join(folder, name + ".snd"), "wb") as fh:
            fh.write(struct.pack("<%dh" % len(data), *data))
        print("%s %.2f s, %d bytes" % (name, len(data) / RATE, len(data) * 2))


if __name__ == "__main__":
    main()
