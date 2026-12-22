"""Builds the California map: public/map/california.json (shapes).

Sources, all US public domain:
  - US Census Bureau TIGER/Line 2023: counties, water areas, streams, primary and secondary roads
  - US Census Bureau 2023 Gazetteer: where each city is

Usage: python scripts/geo/build_map.py <folder with the Census zips>
Needs pyshp and shapely.
"""
import json, re, sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import shapefile
from shapely.geometry import box, shape
from shapely.ops import linemerge, unary_union

SRC = Path(sys.argv[1])
OUT = Path(__file__).resolve().parents[2] / "public" / "map"
# Must match MAP in src/data/geo.ts.
W, E, S, N = -124.6, -114.0, 32.4, 42.1
BAY = box(-122.7, 36.9, -121.5, 38.1)
Q = 65536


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
    """One entry per shape: its outline first, then any holes."""
    out = []
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type != "Polygon" or g.area < least:
            continue
        g = g.simplify(tol)
        poly = [flat(r.coords) for r in [g.exterior, *(h for h in g.interiors if box(*h.bounds).area > least)]]
        if len(poly[0]) >= 8:
            out.append([r for r in poly if len(r) >= 8])
    return out


def lines(geom, tol, least):
    out = []
    for g in getattr(geom, "geoms", [geom]):
        if g.geom_type == "LineString" and g.length > least:
            c = flat(g.simplify(tol).coords)
            if len(c) >= 4:
                out.append(c)
    return out


RIVER = re.compile(r"^(Sacramento|San Joaquin|Klamath|Trinity|Feather|American|Yuba|Eel|Russian|Kern|Kings|Merced|Tuolumne|Stanislaus|Mokelumne|Salinas|Pit|Owens|Colorado|Truckee|Santa Ynez|Napa|Guadalupe) Riv(er)?$")


def lakes(name):
    out = []
    for sr in read(name):
        r = sr.record
        if r["MTFCC"] in ("H2053", "H2051") or r["AWATER"] < 1_500_000:
            continue
        g = shape(sr.shape.__geo_interface__).buffer(0)
        if r["AWATER"] > 6_000_000 or g.intersects(BAY):
            out.append(g)
    return out


def rivers(name):
    return [(sr.record["FULLNAME"], shape(sr.shape.__geo_interface__)) for sr in read(name) if sr.record["FULLNAME"] and RIVER.match(sr.record["FULLNAME"])]


def merged(parts):
    g = unary_union(parts)
    return g if g.geom_type == "LineString" else linemerge([x for x in getattr(g, "geoms", [g]) if x.geom_type == "LineString"])


KIND = [(re.compile(r"^I-\s*(\d+)$"), "I"), (re.compile(r"^US Hwy (\d+)$"), "U"), (re.compile(r"^State (?:Rte|Hwy) (\d+)$"), "S")]
US = set("6 50 95 97 101 199 395".split())
STATE = set("1 4 14 17 20 24 41 46 49 58 60 62 70 78 85 87 88 89 91 92 99 120 126 138 140 152 178 198 237 299".split())

PICK = """San Jose,1|San Francisco,1|Oakland,1|Los Angeles,1|San Diego,1|Sacramento,1|Fresno,1|Palo Alto,2|Fremont,2|Redwood City,2|Santa Cruz,1|Los Gatos,2|Half Moon Bay,2|Hayward,2|Berkeley,2|Livermore,2|San Mateo,2|Gilroy,2|Salinas,2|Monterey,2|San Rafael,2|Napa,2|Santa Rosa,2|Stockton,2|Modesto,2|Merced,3|Vallejo,3|Bakersfield,1|Redding,1|Eureka,1|Chico,2|Ukiah,3|Fort Bragg,3|Crescent City,3|Yreka,3|Susanville,3|South Lake Tahoe,2|Truckee,3|Auburn,3|Yuba City,3|Bishop,2|Visalia,2|San Luis Obispo,2|Paso Robles,3|Santa Maria,3|Santa Barbara,1|Ventura,3|Long Beach,2|Anaheim,3|Riverside,2|San Bernardino,3|Palm Springs,2|Oceanside,3|El Centro,3|Barstow,2|Needles,3|Ridgecrest,3|Lancaster,3|Blythe,3|Mammoth Lakes,3"""

if __name__ == "__main__":
    land = unary_union([shape(sr.shape.__geo_interface__).buffer(0) for sr in read("cb_2023_us_county_500k.zip") if sr.record["STATEFP"] == "06"])
    # Small slivers between county outlines.
    land = land.buffer(0.0005).buffer(-0.0005)
    with ProcessPoolExecutor() as pool:
        water = unary_union([g for part in pool.map(lakes, [f.name for f in sorted(SRC.glob("tl_2023_06*_areawater.zip"))]) for g in part]).intersection(land)
        streams = {}
        for part in pool.map(rivers, [f.name for f in sorted(SRC.glob("tl_2023_06*_linearwater.zip"))]):
            for n, g in part:
                streams.setdefault(re.sub(r" Riv$", " River", n), []).append(g)
    roads = {}
    for sr in read("tl_2023_06_prisecroads.zip"):
        name = (sr.record["FULLNAME"] or "").strip()
        for rx, kind in KIND:
            m = rx.match(name)
            if m and (kind == "I" or m[1] in (US if kind == "U" else STATE)):
                roads.setdefault((kind, m[1]), []).append(shape(sr.shape.__geo_interface__))
    road_out = [{"k": k, "n": n, "p": lines(merged(p), 0.0022, 0.02)} for (k, n), p in roads.items()]
    road_out = sorted((r for r in road_out if r["p"]), key=lambda r: ("SUI".index(r["k"]), int(r["n"])))
    towns = {}
    for row in (SRC / "2023_gaz_place_06.txt").read_text(encoding="latin-1").splitlines()[1:]:
        c = [x.strip() for x in row.split("\t")]
        towns[re.sub(r" (city|town|CDP)$", "", c[3])] = (float(c[-2]), float(c[-1]))
    towns["Ventura"] = towns.get("San Buenaventura (Ventura)", (34.2805, -119.2945))
    towns["Paso Robles"] = towns["El Paso de Robles (Paso Robles)"]
    # San Francisco's Census point sits out by the Farallones; use the city center.
    towns["San Francisco"] = (37.7725, -122.4147)
    town_out = []
    for t in PICK.split("|"):
        name, rank = t.split(",")
        if name not in towns:
            sys.exit(f"no such town: {name}")
        town_out.append({"n": name, "r": int(rank), "lat": round(towns[name][0], 4), "lon": round(towns[name][1], 4)})
    data = {
        "q": Q,
        "land": rings(land, 0.0022, 0.0004),
        "water": rings(water, 0.002, 0.00012),
        "rivers": [{"n": n, "p": lines(merged(p), 0.004, 0.03)} for n, p in sorted(streams.items())],
        "roads": road_out,
        "towns": town_out,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    (OUT / "california.json").write_text(json.dumps(data, separators=(",", ":")))
    print({k: len(json.dumps(v, separators=(",", ":"))) for k, v in data.items()}, [r["k"] + r["n"] for r in road_out], [r["n"] for r in data["rivers"]], len(data["water"]))
