"""Builds public/ride/big-basin.bin: the real Big Basin Way (CA 236), Waterman Gap to the park headquarters.

    python3 -I scripts/geo/build_big_basin.py <work dir> public/ride/big-basin.bin

Needs numpy and Pillow. The work dir holds the downloads, which are not kept in the repo:
  t*.json              OpenStreetMap API extracts (/api/0.6/map.json) covering the road
  dem/14_X_Y.png       AWS terrain tiles, terrarium format, zoom 14 (fetched if missing)

Road line: (c) OpenStreetMap contributors, ODbL. Heights: Mapzen/AWS terrain tiles (USGS 3DEP).

File, gzipped, little endian: u32 length of a JSON header, the header padded to 4 bytes, then
  road   n * (f32 x, f32 z, f32 y)      every `step` metres, x east, z south, y above the start
  land   w * h * u16                     decimetres above `low`, row by row from the north west
"""
import glob
import gzip
import heapq
import json
import math
import os
import struct
import sys
import urllib.request

import numpy as np
from PIL import Image

work, out = sys.argv[1], sys.argv[2]
START = (37.2116, -122.1567)
END = (37.1716, -122.2212)
STEP = 3.0
CELL = 20.0
MARGIN = 420.0

nodes, ways = {}, {}
for f in sorted(glob.glob(f"{work}/t*.json")):
    for e in json.load(open(f))["elements"]:
        if e["type"] == "node":
            nodes[e["id"]] = e
        elif e["type"] == "way":
            ways[e["id"]] = e

lat0, lon0 = START
KX = 111320 * math.cos(math.radians(lat0))
KZ = 110990
xz = lambda n: ((nodes[n]["lon"] - lon0) * KX, -(nodes[n]["lat"] - lat0) * KZ)

# ---- the road: walk the graph of CA 236 ways from Waterman Gap to the park headquarters
near = {}
for w in ways.values():
    if w.get("tags", {}).get("ref") != "CA 236":
        continue
    for a, b in zip(w["nodes"], w["nodes"][1:]):
        if a in nodes and b in nodes:
            d = math.dist(xz(a), xz(b))
            near.setdefault(a, []).append((b, d, w))
            near.setdefault(b, []).append((a, d, w))
closest = lambda p: min(near, key=lambda n: math.hypot((nodes[n]["lat"] - p[0]) * KZ, (nodes[n]["lon"] - p[1]) * KX))
a, z = closest(START), closest(END)
best, prev, todo = {a: 0.0}, {}, [(0.0, a)]
while todo:
    d, n = heapq.heappop(todo)
    if n == z:
        break
    if d > best[n]:
        continue
    for m, e, w in near[n]:
        if d + e < best.get(m, 1e18):
            best[m] = d + e
            prev[m] = (n, w)
            heapq.heappush(todo, (d + e, m))
chain, bridges, n = [z], [], z
while n != a:
    n, w = prev[n]
    chain.append(n)
    if w["tags"].get("bridge"):
        bridges.append((chain[-2], n))
chain.reverse()
line = np.array([xz(n) for n in chain])
cum = np.r_[0, np.cumsum(np.hypot(*np.diff(line, axis=0).T))]
length = cum[-1]
at = {n: s for n, s in zip(chain, cum)}

# ---- resample, then round the corners OSM draws as straight pieces
count = int(length // STEP) + 1
s = np.arange(count) * STEP
road = np.c_[np.interp(s, cum, line[:, 0]), np.interp(s, cum, line[:, 1])]


def smooth(v, sigma):
    r = int(sigma * 3)
    k = np.exp(-0.5 * (np.arange(-r, r + 1) / sigma) ** 2)
    k /= k.sum()
    return np.convolve(np.r_[2 * v[0] - v[r:0:-1], v, 2 * v[-1] - v[-2:-r - 2:-1]], k, "valid")


road = np.c_[smooth(road[:, 0], 1.5), smooth(road[:, 1], 1.5)]

# ---- heights
Z = 14
os.makedirs(f"{work}/dem", exist_ok=True)
tiles = {}


def tile(x, y):
    if (x, y) not in tiles:
        p = f"{work}/dem/{Z}_{x}_{y}.png"
        if not os.path.exists(p):
            urllib.request.urlretrieve(f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png", p)
        t = np.asarray(Image.open(p).convert("RGB")).astype(float)
        tiles[x, y] = t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
    return tiles[x, y]


def height(x, z):
    lon, lat = lon0 + x / KX, lat0 - z / KZ
    n = 2**Z * 256
    px = (lon + 180) / 360 * n - 0.5
    py = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n - 0.5
    ix, iy = math.floor(px), math.floor(py)
    fx, fy = px - ix, py - iy
    g = lambda i, j: tile(i // 256, j // 256)[j % 256, i % 256]
    return (g(ix, iy) * (1 - fx) + g(ix + 1, iy) * fx) * (1 - fy) + (g(ix, iy + 1) * (1 - fx) + g(ix + 1, iy + 1) * fx) * fy


y = np.array([height(*p) for p in road])
base = y[0]
# A graded road has no 5 m steps: average along it, and hold the steepest pitch to 10%.
y = smooth(y, 24)
for _ in range(60):
    g = np.clip(np.diff(y) / STEP, -0.1, 0.1)
    y = smooth(np.r_[y[0], y[0] + np.cumsum(g * STEP)] + np.linspace(0, y[-1] - (y[0] + np.sum(g * STEP)), count), 2)
    if np.abs(np.diff(y) / STEP).max() < 0.102:
        break

x0, z0 = road.min(0) - MARGIN
x1, z1 = road.max(0) + MARGIN
w, h = int((x1 - x0) / CELL) + 2, int((z1 - z0) / CELL) + 2
gx, gz = np.meshgrid(x0 + np.arange(w) * CELL, z0 + np.arange(h) * CELL)
gap = np.full(gx.shape, 1e9)
for p in road[::8]:
    gap = np.minimum(gap, np.hypot(gx - p[0], gz - p[1]))
# Far from the road the land is never seen: left flat, so it packs down to nothing.
land = np.full(gx.shape, np.nan)
for j, i in zip(*np.where(gap <= MARGIN + 30)):
    land[j, i] = height(gx[j, i], gz[j, i]) - base
low = float(np.nanmin(land))
land = np.nan_to_num(land, nan=low)

# ---- side roads, named, where they leave the road
sides = []
for way in ways.values():
    t = way.get("tags", {})
    if "highway" not in t or t.get("ref") == "CA 236" or not t.get("name") or t["highway"] in ("footway", "path", "service", "steps", "cycleway"):
        continue
    for n in way["nodes"]:
        if n in at:
            k = way["nodes"].index(n)
            m = way["nodes"][k + 1 if k + 1 < len(way["nodes"]) else k - 1]
            if m not in nodes:
                continue
            p, q = xz(n), xz(m)
            sides.append({"s": round(float(at[n]), 1), "name": t["name"], "yaw": round(math.atan2(q[0] - p[0], -(q[1] - p[1])), 2)})
sides.sort(key=lambda r: r["s"])
seen, named = {}, []
for r in sides:
    if (r["name"], round(r["s"] / 60)) not in seen:
        seen[r["name"], round(r["s"] / 60)] = 1
        named.append(r)

# A bridge is mapped as many short pieces.
spans = []
for lo, hi in sorted(sorted((float(at[p]), float(at[q]))) for p, q in bridges):
    if spans and lo - spans[-1][1] < 2:
        spans[-1][1] = hi
    else:
        spans.append([lo, hi])

head = {
    "step": STEP, "n": count, "cell": CELL, "x0": round(float(x0), 2), "z0": round(float(z0), 2), "w": w, "h": h, "low": round(low, 2),
    "sea": round(float(base), 1),
    "bridges": [[round(lo, 1), round(hi, 1)] for lo, hi in spans],
    "sides": named,
}
blob = json.dumps(head, separators=(",", ":")).encode()
blob += b" " * (-len(blob) % 4)
body = struct.pack("<I", len(blob)) + blob + np.c_[road, y - y[0]].round(2).astype("<f4").tobytes() + np.clip((land - low) * 10, 0, 65535).astype("<u2").tobytes()
os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
with open(out, "wb") as f:
    f.write(gzip.compress(body, 9, mtime=0))

heading = np.unwrap(np.arctan2(*np.diff(road, axis=0).T))
bend = np.abs(smooth(np.diff(heading), 1.2)) / STEP
print(f"{length:.0f} m ({length / 1609.34:.2f} mi), {base:.0f} m to {base + y[-1] - y[0]:.0f} m, steepest {np.abs(np.diff(y) / STEP).max() * 100:.1f}%")
print(f"tightest bend {1 / bend.max():.1f} m, land {w}x{h}, {os.path.getsize(out)} bytes")
print([(r["s"], r["name"]) for r in named], head["bridges"])
# Which stretches are the twistiest: degrees turned and tight bends in each half kilometre.
k = int(500 / STEP)
for i in range(0, len(bend) - k, k):
    b = bend[i:i + k]
    tight = lambda r: int(np.sum((b[1:] > 1 / r) & (b[:-1] <= 1 / r)))
    print(f"{i * STEP / 1000:5.1f} km  turn {math.degrees(np.sum(b) * STEP):5.0f}  under 15 m {tight(15):2d}  under 25 m {tight(25):2d}  climb {y[i + k] - y[i]:6.1f}")
