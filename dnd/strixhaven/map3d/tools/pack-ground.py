# Packs the ground small for the page (terrain-pack.js reads it). The full samples stay as they are in terrain/campus-<size>-<print>.bin.gz; this writes terrain/ground-<size>-1.bin.gz beside them,
# about a quarter of the size. Heights keep steps of 1/256, colours 1024 steps on a scale even to the eye, materials 1/1024: none of it can be seen.
# Each point says only how far it is from what its neighbours lead one to expect; red and blue say it against green.      python tools/pack-ground.py terrain/campus-880-ec74182b21d8.bin.gz terrain/ground-880-1.bin.gz
import gzip, struct, sys
import numpy as np

raw = gzip.open(sys.argv[1]).read()
assert raw[:4] == b'SXT1'
nx, nz, hmax = struct.unpack('<IId', raw[4:20])
n = nx * nz
bytes_, at = np.frombuffer(raw, np.uint8, offset=20), 0


def samples(channels):
    global at
    out = np.zeros((channels, nz, nx), np.float32)
    for c in range(channels):
        w = sum(bytes_[at + i * n:at + (i + 1) * n].astype(np.uint32) << (8 * i) for i in range(4)).astype(np.uint32)
        out[c] = np.bitwise_xor.accumulate(w).view(np.float32).reshape(nz, nx)
        at += 4 * n
    return out


height, colour, material = samples(1)[0], samples(3), samples(4)
steps = lambda a, by: np.rint(a.astype(np.float64) * by).astype(np.int64)
r, g, b = (steps(np.sqrt(np.maximum(c, 0)), 1023) for c in colour)
planes = [steps(height, 256), g, r - g, b - g] + [steps(m, 1024) for m in material]


def expected(q):
    p = np.zeros_like(q)
    p[0, 1:], p[1:, 0] = q[0, :-1], q[:-1, 0]
    left, up, corner = q[1:, :-1], q[:-1, 1:], q[:-1, :-1]
    low, high = np.minimum(left, up), np.maximum(left, up)
    p[1:, 1:] = np.where(corner >= high, low, np.where(corner <= low, high, left + up - corner))
    return p


body = b'SXT2' + struct.pack('<IId', nx, nz, hmax)
for i, q in enumerate(planes):
    d = (q - expected(q)).ravel()
    z = np.where(d >= 0, 2 * d, -2 * d - 1)
    parts = 3 if i == 0 else 2   # a cliff is a long step in height
    assert z.max() < 1 << 8 * parts
    body += b''.join((z >> 8 * k & 255).astype(np.uint8).tobytes() for k in range(parts))
packed = gzip.compress(body, 9, mtime=0)
open(sys.argv[2], 'wb').write(packed)
print(sys.argv[2], len(raw), 'bytes of samples in', len(packed))
