"""Cuts the snow, wind and camera sounds out of ESC-50 recordings (src/sounds/README.md says who made them).

Usage: python make_sounds.py <folder with the ESC-50 wavs>
"""
import subprocess, sys, wave
from pathlib import Path
import numpy as np

src = Path(sys.argv[1])
out = Path(__file__).resolve().parent.parent / "src" / "sounds"
RATE = 44100

def cut(clip, start, length, fx="anull"):
    raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(start), "-t", str(length), "-i", str(src / f"{clip}.wav"), "-af", fx, "-ac", "1", "-ar", str(RATE), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).copy()

def save(name, a, peak, tail):
    if tail: a[-int(tail * RATE):] *= np.linspace(1, 0, int(tail * RATE)) ** 2
    a = a / np.abs(a).max() * peak
    tmp = out / f"{name}.wav"
    with wave.open(str(tmp), "wb") as w:
        w.setparams((1, 2, RATE, 0, "NONE", "")); w.writeframes((a * 32767).astype("<i2").tobytes())
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(tmp), "-b:a", "80k", str(out / f"{name}.mp3")], check=True)
    tmp.unlink()

def hit(a, level=0.3):
    first = int(np.argmax(np.abs(a) > level * np.abs(a).max()))
    return a[max(0, first - 100):]

save("shutter", hit(cut("1-95563-A-31", 2.35, 0.5, "highpass=f=300"))[: int(0.3 * RATE)], 0.9, 0.1)
# Snow under a foot: a shoe on the street with the hard low part removed.
save("step", hit(cut("3-249913-A-25", 3.2, 0.3, "highpass=f=700,lowpass=f=5200"))[: int(0.16 * RATE)], 0.8, 0.1)
# Wind: 4 s blended into itself so it repeats without a seam, plus a little more for the silence mp3 adds.
a = cut("3-117504-A-16", 0.1, 4.8)
loop, blend = 4 * RATE, RATE // 2
k = np.linspace(0, np.pi / 2, blend)
one = a[:loop].copy()
one[:blend] = a[:blend] * np.sin(k) + a[loop:loop + blend] * np.cos(k)
save("wind", np.concatenate([one, one[: RATE // 2]]), 0.7, 0)
