"""Blender road-plan geometry builder for revision 2 (Amp City 15 x 15).

Builds the real 3D route geometry and elevation changes from scripts/city/out/plan.json
(the layout.ts export): hill terrain, surface streets, curved perimeter corners, the
racetrack, Jump Park, The Belt deck, the I-64 Crosstown, all 20 ramps and interchange
links, columns, buildings, trees, parked cars and the backdrop city beyond the fence.
Renders a top-down orthographic base image and writes blender_geometry.json.

Run:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup \
      --python scripts/city/build_road_plan.py
"""
import json
import math
import os

import bpy
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
PLAN_PATH = os.path.join(HERE, "out", "plan.json")
BASE_PNG = os.path.join(HERE, "out", "base_top.png")
GEOM_JSON = os.path.join(HERE, "out", "blender_geometry.json")
RES = int(os.environ.get("ROAD_PLAN_RES", "2600"))

with open(PLAN_PATH, "r", encoding="utf-8") as fh:
    P = json.load(fh)

META = P["meta"]
HALF = META["worldHalf"]  # 560 m visible half-size
ORTHO = HALF * 2.0
BELT = P["belt"]
CROSS = P["crosstown"]
TER = P["terrain"]


def hex_to_lin(hexcol):
    h = hexcol.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))
    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(r), lin(g), lin(b), 1.0)


# Material colour buckets: name -> hex colour
COLORS = {
    "belt": "#1d4ed8",
    "belt_line": "#e0ecff",
    "belt_rail": "#172554",
    "cross": "#b45309",
    "cross_line": "#ffedd5",
    "cross_rail": "#7c2d12",
    "link": "#facc15",
    "ramp_ring": "#0ea5e9",
    "ramp_cross": "#fb923c",
    "ramp_line": "#f8fafc",
    "col": "#3f4754",
    "street": "#4b515c",
    "walk": "#9aa0a8",
    "track": "#2f333b",
    "infield": "#5d8a57",
    "dirt": "#b08a5c",
    "sand": "#e6b45e",
    "sand_side": "#c9924a",
    "sand_mound": "#d9a75c",
    "bld_core": "#7e8794",
    "bld_mid": "#9ba2ac",
    "bld_home": "#c0ad97",
    "bld_ind": "#948b7f",
    "bld_campus": "#b6a689",
    "bld_park": "#a2a9b3",
    "lm_tower": "#4b5563",
    "lm_stadium": "#6b7280",
    "lm_hall": "#a58f6f",
    "lm_works": "#9b5f47",
    "lm_market": "#b0855f",
    "lm_hospital": "#c3ccd6",
    "lm_clock": "#7a6c5d",
    "tree": "#3f7a4c",
    "car": "#d5dbe3",
    "backdrop": "#a9a396",
    "roof": "#6c7480",
}

BUCKETS = {k: {"v": [], "f": []} for k in COLORS}


def add_quad(key, a, b, c, d):
    bk = BUCKETS[key]
    i = len(bk["v"])
    bk["v"].extend([a, b, c, d])
    bk["f"].append((i, i + 1, i + 2, i + 3))


def add_tri(key, a, b, c):
    bk = BUCKETS[key]
    i = len(bk["v"])
    bk["v"].extend([a, b, c])
    bk["f"].append((i, i + 1, i + 2))


def add_box(key, cx, cz, y0, w, d, h, key_top=None):
    """Axis-aligned box. w along x, d along z, h up from y0. Optional roof colour."""
    x0, x1 = cx - w / 2, cx + w / 2
    z0, z1 = cz - d / 2, cz + d / 2
    y1 = y0 + h
    # sides (counter-clockwise from above so normals point outward after Y flip)
    add_quad(key, (x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0))  # north
    add_quad(key, (x1, y0, z0), (x1, y0, z1), (x1, y1, z1), (x1, y1, z0))  # east
    add_quad(key, (x1, y0, z1), (x0, y0, z1), (x0, y1, z1), (x1, y1, z1))  # south
    add_quad(key, (x0, y0, z1), (x0, y0, z0), (x0, y1, z0), (x0, y1, z1))  # west
    add_quad(key_top or key, (x0, y1, z0), (x1, y1, z0), (x1, y1, z1), (x0, y1, z1))  # top


def add_prism(key, cx, cz, y0, r, h, n=8, key_top=None):
    pts = [(cx + r * math.cos(2 * math.pi * i / n), cz + r * math.sin(2 * math.pi * i / n)) for i in range(n)]
    y1 = y0 + h
    for i in range(n):
        ax, az = pts[i]
        bx, bz = pts[(i + 1) % n]
        add_quad(key, (ax, y0, az), (bx, y0, bz), (bx, y1, bz), (ax, y1, az))
    bk = BUCKETS[key_top or key]
    base = len(bk["v"])
    for (x, z) in pts:
        bk["v"].append((x, y1, z))
    bk["f"].append(tuple(range(base, base + n)))


def add_ribbon(key, pts, width, closed=False, y_off=0.0):
    """Extrude a flat ribbon along [{x,z,y}] points. Closed loops wrap around."""
    n = len(pts)
    if n < 2:
        return
    left, right = [], []
    for i in range(n):
        if closed:
            pa, pb = pts[(i - 1) % n], pts[(i + 1) % n]
        else:
            pa, pb = pts[max(0, i - 1)], pts[min(n - 1, i + 1)]
        tx, tz = pb["x"] - pa["x"], pb["z"] - pa["z"]
        l = math.hypot(tx, tz) or 1.0
        rx, rz = -tz / l, tx / l
        p = pts[i]
        hw = width / 2.0
        yy = p["y"] + y_off
        left.append((p["x"] + rx * hw, yy, p["z"] + rz * hw))
        right.append((p["x"] - rx * hw, yy, p["z"] - rz * hw))
    segs = n if closed else n - 1
    for i in range(segs):
        j = (i + 1) % n
        add_quad(key, left[i], left[j], right[j], right[i])


def add_disc_on_terrain(key, cx, cz, rx, rz, step=4.0):
    """Filled ellipse following the terrain (used for the racetrack infield)."""
    rings = max(2, int(max(rx, rz) / step))
    for k in range(rings):
        r0 = k / rings
        r1 = (k + 1) / rings
        n = 24
        for i in range(n):
            a0 = 2 * math.pi * i / n
            a1 = 2 * math.pi * (i + 1) / n
            corners = [
                (cx + rx * r0 * math.cos(a0), cz + rz * r0 * math.sin(a0)),
                (cx + rx * r1 * math.cos(a0), cz + rz * r1 * math.sin(a0)),
                (cx + rx * r1 * math.cos(a1), cz + rz * r1 * math.sin(a1)),
                (cx + rx * r0 * math.cos(a1), cz + rz * r0 * math.sin(a1)),
            ]
            add_quad(key, *[(x, terrain_y(x, z) + 0.05, z) for (x, z) in corners])


def terrain_y(x, z):
    """Bilinear sample of the exported layout.ts heightfield."""
    tmin, step, rows = TER["min"], TER["step"], TER["rows"]
    n = len(rows[0])
    fx = (x - tmin) / step
    fz = (z - tmin) / step
    ix = min(max(int(math.floor(fx)), 0), n - 2)
    iz = min(max(int(math.floor(fz)), 0), n - 2)
    u = min(max(fx - ix, 0.0), 1.0)
    v = min(max(fz - iz, 0.0), 1.0)
    h00, h10 = rows[iz][ix], rows[iz][ix + 1]
    h01, h11 = rows[iz + 1][ix], rows[iz + 1][ix + 1]
    return (h00 * (1 - u) + h10 * u) * (1 - v) + (h01 * (1 - u) + h11 * u) * v


# ---------------------------------------------------------------- scene reset
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- ground with height colours
t_h = TER["rows"]
nz, nx = len(t_h), len(t_h[0])
gv, gf = [], []
for j in range(nz):
    for i in range(nx):
        x = TER["min"] + i * TER["step"]
        z = TER["min"] + j * TER["step"]
        gv.append((x, -z, t_h[j][i]))
for j in range(nz - 1):
    for i in range(nx - 1):
        a = j * nx + i
        gf.append((a, a + 1, a + nx + 1, a + nx))
gmesh = bpy.data.meshes.new("ground")
gmesh.from_pydata(gv, [], gf)
gmesh.update()
gobj = bpy.data.objects.new("ground", gmesh)
scene.collection.objects.link(gobj)
col_attr = gmesh.color_attributes.new(name="Col", type="BYTE_COLOR", domain="CORNER")
low = Vector(hex_to_lin("#6f915d")[:3])
high = Vector(hex_to_lin("#c2a66d")[:3])
for poly in gmesh.polygons:
    for li in poly.loop_indices:
        vi = gmesh.loops[li].vertex_index
        h = gmesh.vertices[vi].co.z / 5.0
        c = low.lerp(high, min(max(h, 0.0), 1.0))
        col_attr.data[li].color = (c.x, c.y, c.z, 1.0)
gmat = bpy.data.materials.new("ground_mat")
gmat.use_nodes = True
nt = gmat.node_tree
bsdf = nt.nodes.get("Principled BSDF")
attr = nt.nodes.new("ShaderNodeVertexColor")
attr.layer_name = "Col"
nt.links.new(attr.outputs["Color"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.95
gmesh.materials.append(gmat)

# ---------------------------------------------------------------- surface streets
# Only OPEN grid segments (closed streets inside superblocks, Jump Yard and the raceway
# are merged away), plus curved roads (rounded corners, Maple Crescent) and the diagonal.
for run in P["streetRuns"]:
    x1, z1, x2, z2 = run["x1"], run["z1"], run["x2"], run["z2"]
    steps = max(2, int(math.hypot(x2 - x1, z2 - z1) / 16))
    pts = []
    for i in range(steps + 1):
        x = x1 + (x2 - x1) * i / steps
        z = z1 + (z2 - z1) * i / steps
        pts.append({"x": x, "z": z, "y": terrain_y(x, z) + 0.03})
    add_ribbon("walk", pts, 12.4, y_off=0.0)
    add_ribbon("street", [{"x": p["x"], "z": p["z"], "y": p["y"] + 0.02} for p in pts], 8.4)
# Curved roads: perimeter corners + Maple Crescent
for c in P["curvedRoads"]:
    steps = 36 if c["id"] == "maple-crescent" else 28
    pts = []
    for i in range(steps + 1):
        a = c["a0"] + (c["a1"] - c["a0"]) * i / steps
        x, z = c["cx"] + math.cos(a) * c["r"], c["cz"] + math.sin(a) * c["r"]
        pts.append({"x": x, "z": z, "y": terrain_y(x, z) + 0.04})
    sw = c["halfW"] * 2.0
    add_ribbon("walk", pts, sw + 4.0, y_off=0.0)
    add_ribbon("street", [{"x": p["x"], "z": p["z"], "y": p["y"] + 0.03} for p in pts], sw)
# Straight non-grid boulevards (Southbank Diagonal)
for s in P["straightRoads"]:
    steps = max(2, int(math.hypot(s["x2"] - s["x1"], s["z2"] - s["z1"]) / 14))
    pts = []
    for i in range(steps + 1):
        x = s["x1"] + (s["x2"] - s["x1"]) * i / steps
        z = s["z1"] + (s["z2"] - s["z1"]) * i / steps
        pts.append({"x": x, "z": z, "y": terrain_y(x, z) + 0.04})
    sw = s["halfW"] * 2.0
    add_ribbon("walk", pts, sw + 4.0, y_off=0.0)
    add_ribbon("street", [{"x": p["x"], "z": p["z"], "y": p["y"] + 0.03} for p in pts], sw)

# Racetrack oval (3 x 2 tile site) + infield
RT = P["racetrack"]
oval = []
for i in range(72):
    a = 2 * math.pi * i / 72
    x, z = RT["x"] + math.cos(a) * RT["rx"], RT["z"] + math.sin(a) * RT["rz"]
    oval.append({"x": x, "z": z, "y": terrain_y(x, z) + 0.07})
add_ribbon("track", oval, RT["halfW"] * 2, closed=True)
add_disc_on_terrain("infield", RT["x"], RT["z"], RT["rx"] - 8, RT["rz"] - 8)

# Jump Yard dirt lot, landing mounds and sand launch ramps
for lot in P["dirtLots"]:
    x0, x1, z0, z1 = lot["x1"], lot["x2"], lot["z1"], lot["z2"]
    add_quad("dirt", (x0, 0.09, z0), (x1, 0.09, z0), (x1, 0.09, z1), (x0, 0.09, z1))
    for m in lot.get("mounds", []):
        y0 = terrain_y(m["x"], m["z"]) + 0.07
        add_prism("sand_mound", m["x"], m["z"], y0, m["r"], 0.45 + m["h"] * 0.45, n=16, key_top="sand_mound")
for r in P["sandRamps"]:
    cs, sn = math.cos(r["yaw"]), math.sin(r["yaw"])
    hw, hl = r["width"] / 2, r["length"] / 2
    def loc(u, v):
        return (r["x"] + cs * u - sn * v, r["z"] + sn * u + cs * v)
    bx0, bz0 = loc(-hl, -hw)
    bx1, bz1 = loc(hl, -hw)
    bx2, bz2 = loc(hl, hw)
    bx3, bz3 = loc(-hl, hw)
    yb, yt = 0.1, 0.1 + r["height"]
    # top face, two side triangles, tall lip face
    add_quad("sand", (bx0, yb, bz0), (bx1, yt, bz1), (bx2, yt, bz2), (bx3, yb, bz3))
    add_tri("sand_side", (bx0, yb, bz0), (bx1, yt, bz1), (bx1, yb, bz1))
    add_tri("sand_side", (bx1, yt, bz1), (bx2, yt, bz2), (bx1, yb, bz1))
    add_tri("sand_side", (bx2, yt, bz2), (bx3, yb, bz3), (bx2, yb, bz2))
    add_tri("sand_side", (bx3, yb, bz3), (bx0, yb, bz0), (bx0, yb, bz0))
    add_quad("sand_side", (bx1, yt, bz1), (bx2, yt, bz2), (bx2, yb, bz2), (bx1, yb, bz1))

# ---------------------------------------------------------------- elevated freeways
BELT_Y = BELT["y"]
belt_pts = [{"x": s["x"], "z": s["z"], "y": BELT_Y} for s in P["beltCenter"]]
add_ribbon("belt", belt_pts, BELT["halfW"] * 2, closed=True)
add_ribbon("belt_line", belt_pts, 0.55, closed=True, y_off=0.03)
# guard rails at +-halfW
for side in (-1, 1):
    rail = []
    for i, s in enumerate(P["beltCenter"]):
        rx, rz = -s["tz"], s["tx"]
        rail.append({"x": s["x"] + rx * side * (BELT["halfW"] - 0.2), "z": s["z"] + rz * side * (BELT["halfW"] - 0.2), "y": BELT_Y + 0.35})
    add_ribbon("belt_rail", rail, 0.45, closed=True, y_off=0.0)

# Crosstown deck following its exported height profile
cprof = P["crosstownProfile"]
add_ribbon("cross", [{"x": p["x"], "z": 0.0, "y": p["y"]} for p in cprof], CROSS["halfW"] * 2)
add_ribbon("cross_line", [{"x": p["x"], "z": 0.0, "y": p["y"] + 0.03} for p in cprof], 0.55)
for side in (-1, 1):
    add_ribbon("cross_rail", [{"x": p["x"], "z": side * (CROSS["halfW"] - 0.2), "y": p["y"] + 0.35} for p in cprof], 0.45)

# All 20 ramps and interchange links
for r in P["ramps"]:
    key = "link" if r["kind"] == "link" else ("ramp_cross" if r["system"] == "crosstown" else "ramp_ring")
    add_ribbon(key, r["pts"], r["halfW"] * 2)
    add_ribbon("ramp_line", [{"x": p["x"], "z": p["z"], "y": p["y"] + 0.03} for p in r["pts"]], 0.24)

# Support columns
for c in P["columns"]:
    add_prism("col", c["x"], c["z"], terrain_y(c["x"], c["z"]), c["r"], c["y"] - terrain_y(c["x"], c["z"]), n=8)

# ---------------------------------------------------------------- buildings, landmarks, trees, parked cars
KIND_KEY = {
    "core": "bld_core", "mid": "bld_mid", "homes": "bld_home", "industrial": "bld_ind",
    "campus": "bld_campus", "parking": "bld_park", "park": "bld_home", "ramp-park": "bld_home",
    "superblock": "bld_mid", "works": "bld_ind", "market": "lm_market", "racetrack": "lm_stadium",
}
for b in P["blocks"]:
    kind = b["kind"]
    if b["parking"]:
        pk = b["parking"]
        y = terrain_y((pk["x1"] + pk["x2"]) / 2, (pk["z1"] + pk["z2"]) / 2)
        add_quad("walk", (pk["x1"], y + 0.06, pk["z1"]), (pk["x2"], y + 0.06, pk["z1"]), (pk["x2"], y + 0.06, pk["z2"]), (pk["x1"], y + 0.06, pk["z2"]))
    for p in b["parcels"]:
        y = terrain_y(p["x"], p["z"])
        key = KIND_KEY.get(kind, "bld_mid")
        hv = min(p["h"], 34.0)
        add_box(key, p["x"], p["z"], y, p["w"], p["d"], hv, key_top="roof")
    for t in b["trees"]:
        y = terrain_y(t["x"], t["z"])
        r = 2.3 * t["scale"] + 0.9
        add_prism("tree", t["x"], t["z"], y, r, r * 2.4, n=7)
    for c in b["parkedCars"]:
        y = terrain_y(c["x"], c["z"])
        add_box("car", c["x"], c["z"], y + 0.1, 1.8, 4.2, 1.1)

# Landmark stand-ins placed from the exported LANDMARKS list (single source of truth).
for lm in P["landmarks"]:
    kind, lx, lz = lm["kind"], lm["x"], lm["z"]
    y = terrain_y(lx, lz)
    if kind == "tower":
        add_box("lm_tower", lx, lz, y, 18, 18, 72, key_top="lm_tower")
    elif kind == "clocktower":
        add_box("lm_clock", lx, lz, y, 6.4, 6.4, 28, key_top="lm_clock")
    elif kind == "hall":
        add_box("lm_hall", lx, lz, y, 34, 23, 13, key_top="roof")
        add_prism("lm_hall", lx, lz, y + 13, 10, 8, n=12, key_top="roof")
    elif kind == "stadium":
        add_prism("lm_stadium", lx, lz, y, 22, 13, n=14, key_top="roof")
    elif kind == "works":
        add_box("lm_works", lx - 4, lz + 2, terrain_y(lx - 4, lz + 2), 34, 24, 12, key_top="roof")
        add_prism("lm_works", lx + 15, lz - 9, terrain_y(lx + 15, lz - 9), 2.6, 34, n=8)
    elif kind == "market":
        add_box("lm_market", lx, lz, terrain_y(lx, lz), 32, 22, 9, key_top="roof")
        add_box("lm_market", lx - 22, lz - 16, terrain_y(lx - 22, lz - 16), 10, 10, 7, key_top="roof")
    elif kind == "hospital":
        add_box("lm_hospital", lx, lz, y, 36, 26, 20, key_top="roof")
        add_box("lm_hospital", lx, lz, y + 20, 10, 8, 4, key_top="roof")

# ---------------------------------------------------------------- backdrop city beyond the fence
FENCE = META["fence"]
seed = 12345
def rnd():
    global seed
    seed = (seed * 1103515245 + 12345) & 0x7FFFFFFF
    return seed / 0x7FFFFFFF
for (x0, x1, z0, z1) in [
    (-548, 548, -552, -FENCE - 10), (-548, 548, FENCE + 10, 552),
    (-552, -FENCE - 10, -548, 548), (FENCE + 10, 552, -548, 548),
]:
    step = 30
    zc = z0
    while zc < z1:
        xc = x0
        while xc < x1:
            if rnd() < 0.82:
                w = 12 + rnd() * 14
                d = 12 + rnd() * 14
                h = 8 + rnd() * 18
                add_box("backdrop", xc + w / 2, zc + d / 2, 0.0, w, d, h)
            xc += step
        zc += step

# ---------------------------------------------------------------- create mesh objects + materials
geom_dump = {"meshes": [], "camera": {}, "source": "scripts/city/out/plan.json"}
total_v = total_f = 0
for key, bk in BUCKETS.items():
    if not bk["v"]:
        continue
    # Blender Y = -world z so that image up is north (-z) with the camera at rotation 0.
    verts = [(x, -z, y) for (x, y, z) in bk["v"]]
    mesh = bpy.data.meshes.new("m_" + key)
    mesh.from_pydata(verts, [], bk["f"])
    # fix winding: from_pydata with our quad order; recalc normals for safety
    mesh.validate()
    mesh.update()
    obj = bpy.data.objects.new("o_" + key, mesh)
    scene.collection.objects.link(obj)
    mat = bpy.data.materials.new("mat_" + key)
    mat.use_nodes = True
    bs = mat.node_tree.nodes.get("Principled BSDF")
    bs.inputs["Base Color"].default_value = hex_to_lin(COLORS[key])
    bs.inputs["Roughness"].default_value = 0.88
    if "Specular IOR Level" in bs.inputs:
        bs.inputs["Specular IOR Level"].default_value = 0.15
    mesh.materials.append(mat)
    total_v += len(verts)
    total_f += len(bk["f"])
    geom_dump["meshes"].append({"key": key, "verts": len(verts), "faces": len(bk["f"])})

# ---------------------------------------------------------------- camera, light, render
cam_data = bpy.data.cameras.new("map_cam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = ORTHO
cam_data.clip_start = 1.0
cam_data.clip_end = 3000.0
cam = bpy.data.objects.new("map_cam", cam_data)
cam.location = (0.0, 0.0, 500.0)
cam.rotation_euler = (0.0, 0.0, 0.0)
scene.collection.objects.link(cam)
scene.camera = cam

sun_data = bpy.data.lights.new("sun", type="SUN")
sun_data.energy = 2.6
sun_data.angle = math.radians(4)
sun = bpy.data.objects.new("sun", sun_data)
sun.rotation_euler = (math.radians(24), math.radians(-18), math.radians(28))
scene.collection.objects.link(sun)

world = bpy.data.worlds.new("map_world")
world.use_nodes = True
wbg = world.node_tree.nodes.get("Background")
wbg.inputs["Color"].default_value = hex_to_lin("#f2eee5")
wbg.inputs["Strength"].default_value = 0.85
scene.world = world

scene.render.engine = "CYCLES"
scene.cycles.device = "CPU"
scene.cycles.samples = 16
scene.cycles.max_bounces = 2
scene.cycles.use_denoising = False
scene.render.resolution_x = RES
scene.render.resolution_y = RES
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.filepath = BASE_PNG
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure = 0.0
scene.view_settings.gamma = 1.0

BLEND_PATH = os.path.join(HERE, "out", "amp-city-road-plan.blend")
if os.environ.get("ROAD_PLAN_SAVE_BLEND", "1") == "1":
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)
    print("ROAD PLAN BLEND SAVED:", BLEND_PATH)

if os.environ.get("ROAD_PLAN_SKIP_RENDER") != "1":
    bpy.ops.render.render(write_still=True)

geom_dump["totals"] = {"objects": len(geom_dump["meshes"]), "verts": total_v, "faces": total_f}
geom_dump["camera"] = {"type": "ORTHO", "ortho_scale_m": ORTHO, "resolution": RES, "world_half_m": HALF}
geom_dump["elevations"] = {
    "belt_deck_y": BELT_Y,
    "crosstown_deck_y": CROSS["y"],
    "crosstown_flat_half": CROSS["flatHalf"],
    "ramp_count": len(P["ramps"]),
    "belt_ramp_deck_end_heights": sorted({r["pts"][-1]["y"] if r["kind"] != "off" else r["pts"][0]["y"] for r in P["ramps"] if r["system"] == "ring"}),
    "ramp_mid_heights": {r["id"]: round(r["pts"][len(r["pts"]) // 2]["y"], 2) for r in P["ramps"]},
}
with open(GEOM_JSON, "w", encoding="utf-8") as fh:
    json.dump(geom_dump, fh, indent=1)

print("ROAD PLAN RENDERED:", BASE_PNG, "| objects", len(geom_dump["meshes"]), "verts", total_v, "faces", total_f)
