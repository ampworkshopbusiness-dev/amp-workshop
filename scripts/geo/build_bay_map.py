"""Builds the Bay Area map: public/map/bay.json (shapes) and public/map/bay-height.png (hills).

Sources, all US public domain:
  - US Census Bureau TIGER/Line 2023: counties, water areas, streams, primary and secondary roads
  - US Census Bureau 2023 Gazetteer: where each city is
  - Terrain tiles on AWS (USGS 3DEP and SRTM elevation in this area), "terrarium" encoding

Usage: python scripts/geo/build_bay_map.py <folder with the Census zips>
Needs pyshp, shapely, numpy, pillow.
"""
import io, json, math, re, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import shapefile
from PIL import Image
from shapely.geometry import LineString, box, shape
from shapely.ops import linemerge, unary_union

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "public" / "map"
# Must match BAY in src/data/geo.ts.
W, E, S, N = -123.12, -121.14, 36.52, 38.36
K = math.cos(math.radians((S + N) / 2))
frame = box(W, S, E, N)
Q = 8192


def read(name):
    return shapefile.Reader(str(SRC / name)).iterShapeRecords()


def q(xy):
    return [round((xy[0] - W) / (E - W) * Q), round((N - xy[1]) / (N - S) * Q)]


def flat(coords):
    """Absolute first point, then steps, which compress well."""
    out, last = [], [0, 0]
    for p in coords:
        a = q(p)
        if out and a == last:
            continue
        out += [a[0] - last[0], a[1] - last[1]]
        last = a
    return out


def rings(geom, tol, least):
    out = []
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type != "Polygon" or g.area < least:
            continue
        g = g.simplify(tol)
        for r in [g.exterior, *g.interiors]:
            c = flat(r.coords)
            if len(c) >= 8:
                out.append(c)
    return out


def lines(geom, tol, least):
    out = []
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type == "LineString" and g.length > least:
            c = flat(g.simplify(tol).coords)
            if len(c) >= 4:
                out.append(c)
    return out


land = []
for sr in read("cb_2023_us_county_500k.zip"):
    if sr.record["STATEFP"] == "06":
        g = shape(sr.shape.__geo_interface__)
        if g.intersects(frame):
            land.append(g.buffer(0).intersection(frame))
land = unary_union(land)

water, names = [], {}
for f in sorted(SRC.glob("tl_2023_06*_areawater.zip")):
    for sr in read(f.name):
        r = sr.record
        if r["MTFCC"] == "H2053" or r["AWATER"] < 250_000:
            continue
        g = shape(sr.shape.__geo_interface__).buffer(0)
        if g.intersects(frame):
            water.append(g.intersection(frame))
water = unary_union(water)

WANT = re.compile(r"\b(Riv|River)$|^(Coyote|Alameda|Stevens|Los Gatos|San Francisquito|Alamitos|Pescadero|San Gregorio|Walnut|Uvas|Llagas|Calaveras|Permanente|Saratoga) (Crk|Creek)$")
streams = {}
for f in sorted(SRC.glob("tl_2023_06*_linearwater.zip")):
    for sr in read(f.name):
        name = sr.record["FULLNAME"]
        if name and WANT.search(name):
            g = shape(sr.shape.__geo_interface__)
            if g.intersects(frame):
                streams.setdefault(name, []).append(g.intersection(frame))

KIND = [(re.compile(r"^I-\s*(\d+)$"), "I"), (re.compile(r"^US Hwy (\d+)$"), "U"), (re.compile(r"^State (?:Rte|Hwy) (\d+)$"), "S")]
roads = {}
for sr in read("tl_2023_06_prisecroads.zip"):
    name = (sr.record["FULLNAME"] or "").strip()
    for rx, kind in KIND:
        m = rx.match(name)
        if m:
            g = shape(sr.shape.__geo_interface__)
            if g.intersects(frame):
                roads.setdefault((kind, m[1]), []).append(g.intersection(frame))


def merged(parts):
    g = unary_union(parts)
    return g if g.geom_type == "LineString" else linemerge([x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString"])


MAJOR = {"101", "280", "880", "680", "580", "80", "85", "17", "1", "5", "87", "237", "92", "84", "238", "24", "4", "99", "152", "9", "35", "205", "380", "780", "37", "13", "156", "25", "68", "82", "12", "29", "121", "129", "183", "130", "242", "160", "980"}
road_out = []
for (kind, no), parts in roads.items():
    if no in MAJOR:
        g = merged(parts)
        # Both sides of a freeway run about 20 m apart. Thinned to one line at this scale.
        paths = lines(g, 0.0009, 0.004)
        road_out.append({"k": kind, "n": no, "p": paths})
road_out.sort(key=lambda r: ("SUI".index(r["k"]), int(r["n"])))

towns = {}
for row in (SRC / "2023_gaz_place_06.txt").read_text(encoding="latin-1").splitlines()[1:]:
    c = [x.strip() for x in row.split("\t")]
    towns[re.sub(r" (city|town|CDP)$", "", c[3])] = (float(c[-2]), float(c[-1]))
PICK = """San Jose,1|San Francisco,1|Oakland,1|Palo Alto,2|Fremont,1|Redwood City,2|Santa Cruz,1|Mountain View,2|Sunnyvale,2|Santa Clara,3|Los Gatos,2|Saratoga,3|Campbell,3|Milpitas,2|San Mateo,2|Hayward,2|Berkeley,2|Livermore,2|Pleasanton,3|Half Moon Bay,2|Pacifica,3|Daly City,3|Gilroy,2|Morgan Hill,2|Watsonville,2|Hollister,2|Salinas,2|Monterey,2|Walnut Creek,2|Concord,3|Antioch,3|Richmond,3|San Rafael,2|Vallejo,2|Napa,2|Fairfield,2|Tracy,2|Stockton,1|Lodi,3|Menlo Park,3|Los Altos,3|San Leandro,3|Union City,3|Newark,3|Scotts Valley,3|Capitola,3|Petaluma,3|Novato,3|Burlingame,3|Danville,3|San Ramon,3|Dublin,3"""
town_out = []
for t in PICK.split("|"):
    name, rank = t.split(",")
    lat, lon = towns[name]
    town_out.append({"n": name, "r": int(rank), "lat": round(lat, 4), "lon": round(lon, 4)})
# San Francisco's Census point sits out by the Farallones; use the city center.
for t in town_out:
    if t["n"] == "San Francisco":
        t["lat"], t["lon"] = 37.7725, -122.4147

# Heights, sampled on a plain latitude and longitude grid.
Z, GW = 10, 512
GH = round(GW * (N - S) / ((E - W) * K))
tx = lambda lon: (lon + 180) / 360 * 2**Z
ty = lambda lat: (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * 2**Z
x0, x1, y0, y1 = int(tx(W)), int(tx(E)), int(ty(N)), int(ty(S))


def tile(p):
    u = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{p[0]}/{p[1]}.png"
    a = np.asarray(Image.open(io.BytesIO(urllib.request.urlopen(u, timeout=40).read())).convert("RGB")).astype(float)
    return p, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768


mosaic = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
with ThreadPoolExecutor(12) as pool:
    for (x, y), a in pool.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
        mosaic[(y - y0) * 256 : (y - y0 + 1) * 256, (x - x0) * 256 : (x - x0 + 1) * 256] = a
cols = [min(mosaic.shape[1] - 1, int((tx(W + (E - W) * (i + 0.5) / GW) - x0) * 256)) for i in range(GW)]
rows = [min(mosaic.shape[0] - 1, int((ty(N - (N - S) * (j + 0.5) / GH) - y0) * 256)) for j in range(GH)]
h = np.clip(mosaic[np.ix_(rows, cols)], 0, 1400)
OUT.mkdir(parents=True, exist_ok=True)
# Square root keeps the low hills smooth in eight bits.
Image.fromarray((np.sqrt(h / 1400) * 255).round().astype("uint8")).save(OUT / "bay-height.png", optimize=True)

data = {
    "q": Q,
    "land": rings(land, 0.0008, 0.00002),
    "water": rings(water.intersection(land.buffer(0.01)), 0.0008, 0.00002),
    "rivers": [{"n": n, "p": lines(merged(p), 0.001, 0.006)} for n, p in sorted(streams.items())],
    "roads": road_out,
    "towns": town_out,
}
(OUT / "bay.json").write_text(json.dumps(data, separators=(",", ":")))
print({k: len(json.dumps(v)) for k, v in data.items()}, GW, GH, h.max(), [r["k"] + r["n"] for r in road_out], [r["n"] for r in data["rivers"]])
