"""Fails unless a good part of a simulator screenshot has the water colour of the made-up map.
Uses only what is on GitHub's Mac: python3 tests/water.py offline.png"""
import os
import struct
import subprocess
import sys
import tempfile

bmp = os.path.join(tempfile.mkdtemp(), "x.bmp")
subprocess.run(["sips", "-s", "format", "bmp", "-Z", "400", sys.argv[1], "--out", bmp], check=True, stdout=subprocess.DEVNULL)
data = open(bmp, "rb").read()
start, = struct.unpack_from("<I", data, 10)
width, height = struct.unpack_from("<ii", data, 18)
bits, = struct.unpack_from("<H", data, 28)
step, row = bits // 8, (width * bits + 31) // 32 * 4
seen = water = 0
for y in range(abs(height)):
    for x in range(width):
        blue, green, red = data[start + y * row + x * step:][:3]
        seen += 1
        water += abs(red - 128) < 30 and abs(green - 222) < 20 and abs(blue - 234) < 20
print(f"water: {100 * water // seen} % of the picture")
sys.exit(water < seen // 5)
