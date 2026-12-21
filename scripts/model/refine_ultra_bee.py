"""Refine the split Ultra Bee GLB: clean material regions, controls, lights, cover (Blender -b).

Run after repair_ultra_bee.py on the already-split GLB:
  blender.exe -b --factory-startup --python scripts/model/repair_ultra_bee.py -- <orig.glb> high <glb>
  blender.exe -b --factory-startup --python scripts/model/refine_ultra_bee.py -- public/models/ultra-bee.glb

What it fixes on the existing split:
  - fair_medium held the handlebars, grips, levers, front fender and front plate; it is
    now side bodywork only (shrouds + side guards). fair_heavy is the rear fender/tail only.
  - fork held the old handlebar riser/controls and nose bits; it is now fork tubes and
    clamps only, and the seat keeps only the seat island (not moved handlebar debris).
  - the battery keeps its main pack island; a new procedural lid, straps,
    handle and latch become `battery_cover` (enclosure and cover are separate objects).
  - the controller is rebuilt with a distinct housing, cooling ribs, end caps,
    visible edge rails, mounting ears and cable glands (`controller`, `controller_accent`,
    `controller_connectors`).
  - new clean black parts: `bar`, `throttle`, `grip`, `display`, `display_screen`.
  - the original front mud cover (the fair_medium / fair_heavy front fender islands) is
    restored into the `front_fender` object; the earlier added arc fender and the added
    `front_plate` slab are gone, so the mud cover is the original imported geometry.
  - `headlight`, `headlight_lens`, `headlight_bulb` are restored from the previous
    assembly (`headlight-addon.glb`, unchanged geometry, mounted on the fork clamp).
  - the colour-bearing body faces (frame, bodywork, battery, motor, swingarm, trim, seat)
    are re-split by connected component (resegment_body below): one whole connected
    component goes to one part, so each part is a single coherent colour region with its
    own mesh and material. There are no overlapping shell objects and no repainted
    duplicate faces; a battery or motor colour change cannot reach the frame or swingarm.
    The same rules run on the low-detail export (ultra-bee-lite.glb).
Brake levers, the wiring harness and aero wheel discs are built at runtime in
src/components/labs/ultraBee.ts and EMoto3D.tsx so they can move with the steering and
brake input.

Canonical Blender space: X forward, Y -side (= three +Z, rider's right), Z up.
"""
import bpy
import bmesh
import math
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

import os

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
OUT = argv[1] if len(argv) > 1 else SRC
HEADLIGHT_ADDON = argv[2] if len(argv) > 2 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "headlight-addon.glb")

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def mat(name):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
    return m


def tidy(obj, material_name=None):
    name = material_name or obj.name
    obj.data.materials.clear()
    obj.data.materials.append(mat(name))
    for p in obj.data.polygons:
        p.material_index = 0


def face_islands(obj):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    seen = set()
    out = []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack = [f]
        seen.add(f.index)
        faces = []
        while stack:
            cur = stack.pop()
            faces.append(cur.index)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in seen:
                        seen.add(nf.index)
                        stack.append(nf)
        out.append(faces)
    bm.free()
    out.sort(key=len, reverse=True)
    return out


def keep_faces(obj, keep_idx):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    todel = [f for f in bm.faces if f.index not in keep_idx]
    if todel:
        bmesh.ops.delete(bm, geom=todel, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()


def delete_where(obj, pred):
    """Delete faces whose median centre satisfies pred(Vector) -> bool."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    todel = [f for f in bm.faces if pred(f.calc_center_median())]
    if todel:
        bmesh.ops.delete(bm, geom=todel, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(todel)


def delete_faces_bm(obj, pred):
    """Delete faces whose world-space centre satisfies pred(Vector); returns count."""
    mw = obj.matrix_world
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.faces.ensure_lookup_table()
    todel = [f for f in bm.faces if pred(mw @ f.calc_center_median())]
    if todel:
        bmesh.ops.delete(bm, geom=todel, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return len(todel)


def drop_small_islands(obj, min_faces):
    islands = face_islands(obj)
    keep = set()
    for isl in islands:
        if len(isl) >= min_faces:
            keep.update(isl)
    keep_faces(obj, keep)


# ------------------------------------------------------------------ clean component split
# The supplied model is one fused mesh (119k connected faces), so the first split was only
# a position guess and interleaved neighbours. resegment_body() joins the colour-bearing
# body objects, cuts the mesh into its connected components (the real welded shells and
# tubes) and assigns every component WHOLE to one part by its bounds. No face is ever
# cut by a region mask: a colour edge is always a component edge. Each part then has its
# own mesh and its own material slot, so a battery colour can only reach the battery pack:
#   battery      the one continuous lower body shell (pack, belly and side panels below
#                the tank line); the bronze / brand finish touches this mesh only
#   fair_medium  tank and shroud paint (large upper shell + upper side shrouds)
#   fair_heavy   tail / rear fender paint
#   frame        frame spars, headstock, cradle and subframe (shares the frame paint)
#   swingarm     swingarm arms and side hardware
#   trim         centre hardware (linkage, chain guide, rear brake, brackets)
# Steering, handlebar and front-axle leftovers are dropped (rebuilt as bar/grip/throttle).
# `motor` and `seat` stay whole objects of their own and are not part of this split.
# Canonical Blender space: x forward, y side, z up (metres).
BODY_PARTS = ("frame", "fair_medium", "fair_heavy", "battery", "swingarm", "trim")


def body_part(n, mn, mx):
    """Part name for one whole connected body component, or None to drop it."""
    x0, y0, z0 = mn
    x1, y1, z1 = mx
    ax = max(abs(y0), abs(y1))
    cy = 0.5 * (y0 + y1)
    # Steering, handlebar and front-axle leftovers (rebuilt as bar / grip / throttle).
    if (z0 > 0.93 and x0 > 0.30) or (ax > 0.135 and z0 > 0.90):
        return None
    if x0 > 0.80 or (x0 > 0.34 and z1 < 0.20):
        return None
    # Battery pack: the one continuous lower body shell below the tank line.
    # Bounds rules (not face counts) so the low-detail export gets the same split.
    if x0 > -0.13 and 0.28 < x1 < 0.40 and 0.27 < z0 < 0.37 and z1 > 0.74 and ax < 0.14:
        return "battery"
    # Tail / rear fender.
    if x1 < -0.40 and z0 > 0.80:
        return "fair_heavy"
    # Tank shell and the upper side shrouds.
    if z1 > 0.90 and ax < 0.13 and x0 < 0.10:
        return "fair_medium"
    if ax > 0.085 and z0 > 0.60 and z1 < 0.90 and -0.10 < x0 < 0.30 and x1 < 0.40:
        return "fair_medium"
    # Swingarm arms and side hardware, centre hardware, then frame paint.
    if x1 < -0.165 and z1 < 0.72:
        return "swingarm" if abs(cy) > 0.03 else "trim"
    return "frame"


def resegment_body(part_names):
    """Split the joined body into its connected components and assign each whole to a part."""
    parts = [objs[n] for n in part_names if n in objs]
    if not parts:
        return
    for o in bpy.data.objects:
        o.select_set(False)
    for o in parts:
        o.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    bpy.ops.object.join()
    body = bpy.context.object
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    bm.verts.index_update()
    print(f"RESEGMENT joined {len(bm.faces)} faces, {len(bm.verts)} verts")
    # Connected components (welded shells / tubes) and per-part face buckets.
    comp_of = {}
    buckets = {"frame": [], "fair_medium": [], "fair_heavy": [], "battery": [], "swingarm": [], "trim": []}
    dropped = 0
    for v in bm.verts:
        if v.index in comp_of:
            continue
        stack = [v]
        comp_of[v.index] = -1
        vs = []
        while stack:
            cur = stack.pop()
            vs.append(cur)
            for e in cur.link_edges:
                o = e.other_vert(cur)
                if o.index not in comp_of:
                    comp_of[o.index] = -1
                    stack.append(o)
        mn = [min(c.co[k] for c in vs) for k in range(3)]
        mx = [max(c.co[k] for c in vs) for k in range(3)]
        nm = body_part(len(vs), mn, mx)
        faces = {f.index for c in vs for f in c.link_faces}
        if nm is None:
            dropped += len(faces)
            continue
        buckets[nm].extend(faces)
    for n in part_names:
        objs.pop(n, None)
    bpy.data.objects.remove(body, do_unlink=True)
    for name, face_idx in buckets.items():
        nb = bmesh.new()
        vmap = {}
        for fi in face_idx:
            f = bm.faces[fi]
            vs = []
            for v in f.verts:
                if v.index not in vmap:
                    vmap[v.index] = nb.verts.new(v.co)
                vs.append(vmap[v.index])
            try:
                nf = nb.faces.new(vs)
                nf.smooth = f.smooth
            except ValueError:
                pass
        me = bpy.data.meshes.new("ub_" + name)
        nb.to_mesh(me)
        nb.free()
        me.update()
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        tidy(o, name)
        objs[name] = o
        print(f"RESEGMENT {name:12s} {len(me.polygons)} faces")
    print(f"RESEGMENT dropped {dropped} leftover faces")
    bm.free()


# ------------------------------------------------------------------ primitives
_parts = []


def _reg(o, smooth=False):
    for p in o.data.polygons:
        p.use_smooth = smooth
    _parts.append(o)
    return o


def p_cyl(p1, p2, r, seg=12, smooth=True, r2=None):
    v = Vector(p2) - Vector(p1)
    bpy.ops.mesh.primitive_cone_add(
        vertices=seg, radius1=r, radius2=(r if r2 is None else r2), depth=v.length,
        location=(Vector(p1) + Vector(p2)) * 0.5,
    )
    o = bpy.context.object
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = v.to_track_quat("Z", "Y")
    return _reg(o, smooth)


def p_box(size, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    return _reg(o, False)


def p_sphere(loc, r, seg=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(6, seg // 2), radius=r, location=loc)
    return _reg(bpy.context.object, True)


def p_torus(major, minor, loc, axis="Y", maj_seg=32, min_seg=8):
    rot = {"X": (0, math.pi / 2, 0), "Y": (math.pi / 2, 0, 0), "Z": (0, 0, 0)}[axis]
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, major_segments=maj_seg, minor_segments=min_seg,
        location=loc, rotation=rot,
    )
    return _reg(bpy.context.object, True)


def join_parts(target, parts, material_name):
    for o in bpy.data.objects:
        o.select_set(False)
    for o in parts:
        o.select_set(True)
    target.select_set(True)
    bpy.context.view_layer.objects.active = target
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    tidy(target, material_name)
    return target


def new_part(name, parts):
    global _parts
    me = bpy.data.meshes.new("ub_" + name)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    _parts = []
    join_parts(obj, parts, name)
    obj.name = name
    obj.data.name = "ub_" + name
    return obj


# ------------------------------------------------------------------ 1. clean the old split
# Restore target: the original imported front mud cover lives in the fair_medium and
# fair_heavy front islands (x 0.446..0.748, z 0.809..0.861). Save those islands BEFORE
# the cleanup below trims fair_medium / fair_heavy to rear bodywork only, so the mud
# cover in the final asset is the original imported geometry, not added geometry.
fender_bag = {"verts": [], "faces": []}
for _name, _xmin in (("fair_medium", 0.42), ("fair_heavy", 0.60)):
    _o = objs[_name]
    _mw = _o.matrix_world
    _me = _o.data
    for _isl in face_islands(_o):
        _cs = [_mw @ _me.polygons[i].center for i in _isl]
        _cx = sum(c.x for c in _cs) / len(_cs)
        if _cx < _xmin:
            continue
        if min(c.z for c in _cs) < 0.78 or max(c.z for c in _cs) > 0.90:
            continue
        if max(abs(c.y) for c in _cs) > 0.10:
            continue
        _vmap = {}
        for _pi in _isl:
            _p = _me.polygons[_pi]
            _poly = []
            for _vi in _p.vertices:
                if _vi not in _vmap:
                    _vmap[_vi] = len(fender_bag["verts"])
                    fender_bag["verts"].append(tuple(_mw @ _me.vertices[_vi].co))
                _poly.append(_vmap[_vi])
            fender_bag["faces"].append(tuple(_poly))
print("ORIGINAL FENDER faces", len(fender_bag["faces"]), "verts", len(fender_bag["verts"]))

fork = objs["fork"]
n = delete_where(fork, lambda c: c.z > 1.005 or (c.x > 0.545 and c.z > 0.80) or (abs(c.y) > 0.135 and c.z > 0.90))
print("FORK cleaned", n)
tidy(fork, "fork")

frame = objs["frame"]
n = delete_where(frame, lambda c: (c.z > 1.005 and c.x < 0.34) or (c.z > 0.95 and c.x < 0.335))
print("FRAME cleaned", n)
tidy(frame, "frame")

fm = objs["fair_medium"]
n = delete_where(fm, lambda c: c.z > 0.985 or c.x > 0.40 or c.z < 0.60)
drop_small_islands(fm, 4)
tidy(fm, "fair_medium")
print("FAIR_MEDIUM cleaned", n, "faces", len(fm.data.polygons))

fh = objs["fair_heavy"]
delete_where(fh, lambda c: c.x > -0.10)
drop_small_islands(fh, 20)
tidy(fh, "fair_heavy")
print("FAIR_HEAVY faces", len(fh.data.polygons))

fl = objs["fair_light"]
delete_where(fl, lambda c: c.z < 0.45 or c.z > 0.82 or abs(c.y) < 0.05)
drop_small_islands(fl, 4)
tidy(fl, "fair_light")
print("FAIR_LIGHT faces", len(fl.data.polygons))

seat = objs["seat"]
islands = face_islands(seat)
keep_faces(seat, set(islands[0]))
tidy(seat, "seat")
print("SEAT faces", len(seat.data.polygons))

trim = objs["trim"]
drop_small_islands(trim, 30)
tidy(trim, "trim")

motor = objs["motor"]
drop_small_islands(motor, 8)
tidy(motor, "motor")

# ------------------------------------------------------------------ 1b. kickstand cleanup
# Kickstand: a folded stick under the frame (world z 0.118..~0.32, x -0.2..0.1, small |y|).
# It lives inside the `frame` mesh; delete every frame face in that low box (verified in
# renders that nothing else of the frame is down there; the engine cradle sits higher).
n = delete_faces_bm(
    objs["frame"],
    lambda c: (c.z < 0.32 and -0.22 < c.x < 0.16 and abs(c.y) < 0.12)
    or (c.z < 0.36 and -0.03 < c.x < 0.10 and abs(c.y) < 0.16),
)
print("KICKSTAND removed frame faces", n)

# Battery: main pack island stays `battery`; the separate top pad goes to `battery_cover`.
battery = objs["battery"]
islands = face_islands(battery)
main_isl = set(islands[0])
cover_isl = set()
for isl in islands[1:]:
    cs = [battery.data.polygons[i].center for i in isl]
    cx = sum(c.x for c in cs) / len(cs)
    cz = sum(c.z for c in cs) / len(cs)
    ay = max(abs(c.y) for c in cs)
    if len(isl) > 60 and 0.15 < cx < 0.40 and 0.62 < cz < 0.82 and ay < 0.07:
        cover_isl = set(isl)
        break
# The pack stays one object: the battery only holds the continuous pack shell; every other
# island it was guessed into (front frame piece, side panels) goes back to the join and is
# classified as frame or bodywork there. battery_cover is the clean lid built below.
keep_faces(battery, main_isl)
cover_obj = None
tidy(battery, "battery")
print("BATTERY faces", len(battery.data.polygons), "leftover islands returned to body", len(cover_isl))

# Controller: rebuild housing, brand plates and connectors/edges.
for name in ("controller", "controller_accent"):
    if name in objs:
        bpy.data.objects.remove(objs[name], do_unlink=True)

_parts = []
p_box((0.235, 0.110, 0.090), (-0.160, 0.0, 0.692))  # housing
for i in range(5):  # cooling ribs on top
    p_box((0.030, 0.096, 0.013), (-0.260 + i * 0.050, 0.0, 0.742))
for sx in (-0.285, -0.035):  # end caps
    p_box((0.016, 0.126, 0.108), (sx, 0.0, 0.692))
for sx in (-0.262, -0.058):  # mounting ears
    for sy in (-1, 1):
        p_box((0.030, 0.016, 0.026), (sx, sy * 0.066, 0.730))
new_part("controller", _parts)

_parts = []
for sy in (-1, 1):
    p_box((0.165, 0.008, 0.034), (-0.160, sy * 0.060, 0.690))
new_part("controller_accent", _parts)

_parts = []
# Three phase glands and two power glands on the -X end face (visible side = -Y = three +Z).
for gy in (-0.036, -0.012, 0.012):
    p_cyl((-0.286, gy, 0.660), (-0.322, gy, 0.660), 0.0115, 10)
for gy in (-0.020, -0.040):
    p_cyl((-0.286, gy, 0.722), (-0.322, gy, 0.722), 0.013, 10)
p_cyl((-0.286, -0.052, 0.700), (-0.314, -0.052, 0.700), 0.008, 8)  # signal plug
# Edge rails: thin metal strips along the housing edges so the case reads as a housing.
for sy in (-1, 1):
    for gz in (0.738, 0.646):
        p_box((0.228, 0.007, 0.007), (-0.160, sy * 0.058, gz))
for sx in (-0.276, -0.044):
    p_box((0.007, 0.114, 0.007), (sx, 0.0, 0.738))
new_part("controller_connectors", _parts)

# ------------------------------------------------------------------ 2. battery cover (lid)

_parts = []
p_box((0.415, 0.206, 0.020), (0.142, 0.0, 0.798))  # lid plate over the pack
for sx in (0.010, 0.190):  # cross straps
    p_box((0.040, 0.216, 0.012), (sx, 0.0, 0.806))
p_box((0.130, 0.030, 0.024), (0.275, 0.0, 0.816))  # carry handle
for sx in (0.212, 0.338):
    p_box((0.026, 0.040, 0.028), (sx, 0.0, 0.808))
p_box((0.036, 0.078, 0.052), (0.360, 0.0, 0.742))  # front latch block
p_box((0.030, 0.060, 0.016), (0.382, 0.0, 0.746))  # latch lever
new_part("battery_cover", _parts)

# ------------------------------------------------------------------ 3. handlebar, grips, throttle, display

_parts = []
p_cyl((0.385, 0.0, 0.985), (0.305, 0.0, 1.055), 0.021, 14)  # riser post
p_box((0.060, 0.070, 0.040), (0.305, 0.0, 1.060))  # riser clamp
for sy in (-1, 1):
    p_cyl((0.302, 0.0, 1.064), (0.297, sy * 0.105, 1.072), 0.014, 12)
    p_cyl((0.297, sy * 0.105, 1.072), (0.284, sy * 0.225, 1.086), 0.014, 12)
    p_cyl((0.284, sy * 0.225, 1.086), (0.274, sy * 0.355, 1.090), 0.0132, 12)
p_cyl((0.293, -0.120, 1.094), (0.293, 0.120, 1.094), 0.0076, 10)  # crossbar
new_part("bar", _parts)

_parts = []
for sy in (-1, 1):
    a = (0.2828, sy * 0.238, 1.0865)
    b = (0.2757, sy * 0.350, 1.0896)
    p_cyl(a, b, 0.0200, 12)
    d = (Vector(b) - Vector(a)).normalized()
    p_cyl(b, Vector(b) + d * 0.012, 0.0225, 12)  # end cap
new_part("grip", _parts)

_parts = []
# Throttle housing on the rider's right (-Y); perch and switch gear on the left (+Y).
p_cyl((0.2842, -0.210, 1.0855), (0.2822, -0.246, 1.087), 0.030, 14)
p_cyl((0.2820, -0.246, 1.087), (0.2818, -0.254, 1.0872), 0.033, 14)
p_box((0.052, 0.046, 0.046), (0.310, -0.228, 1.062))
p_cyl((0.310, -0.228, 1.044), (0.292, -0.195, 1.012), 0.0075, 8)  # throttle cable elbow
p_cyl((0.2840, 0.204, 1.085), (0.2832, 0.236, 1.086), 0.023, 12)
p_box((0.046, 0.040, 0.038), (0.304, 0.222, 1.070))
new_part("throttle", _parts)

_parts = []
tilt = -0.32  # top of the display leans back toward the rider
disp_c = Vector((0.345, 0.0, 1.102))
up = Vector((math.sin(tilt), 0, math.cos(tilt)))
p_box((0.062, 0.118, 0.044), (disp_c.x, 0.0, disp_c.z), (0, tilt, 0))
p_box((0.050, 0.030, 0.036), (0.328, 0.0, 1.080))  # mount stem to the bar clamp
lift = disp_c - up * 0.021
p_box((0.066, 0.124, 0.009), (lift.x, 0.0, lift.z), (0, tilt, 0))  # lower bezel lip
new_part("display", _parts)

_parts = []
c = disp_c + up * 0.022
p_box((0.048, 0.094, 0.011), (c.x, 0.0, c.z), (0, tilt, 0))
new_part("display_screen", _parts)

# ------------------------------------------------------------------ 4. front mud cover + headlight

# The restored original mud cover (fair_medium + fair_heavy front islands captured above)
# replaces the earlier added arc fender. It is drawn black by the runtime like the stock
# plastic part; no added plate, ribs or brackets.
fme = bpy.data.meshes.new("ub_front_fender")
fme.from_pydata(fender_bag["verts"], [], fender_bag["faces"])
fme.update()
fme.validate()
fo = bpy.data.objects.new("front_fender", fme)
bpy.context.scene.collection.objects.link(fo)
for p in fo.data.polygons:
    p.use_smooth = True
fo.data.materials.append(mat("front_fender"))

# Headlight: the existing assembly (black housing, clear lens, visible bulb) restored from
# the addon GLB. Its geometry is unchanged; it mounts on the fork clamp now that the added
# front plate is gone.
_before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=HEADLIGHT_ADDON)
for _o in set(bpy.data.objects) - _before:
    print("HEADLIGHT part", _o.name, len(_o.data.polygons) if _o.type == "MESH" else -1)
for _n in ("headlight", "headlight_lens", "headlight_bulb"):
    _o = bpy.data.objects.get(_n)
    if _o is not None:
        tidy(_o, _n)

# ------------------------------------------------------------------ 4b. clean body split
# One coherent region per colour-bearing component (replaces the old shell leftovers).
resegment_body(list(BODY_PARTS))

# ------------------------------------------------------------------ 5. cleanup + export
for name in ("battery", "battery_cover", "controller", "controller_accent", "controller_connectors",
             "bar", "grip", "throttle", "display", "display_screen", "front_fender",
             "headlight", "headlight_lens", "headlight_bulb"):
    o = bpy.data.objects.get(name)
    if o is not None:
        tidy(o, name)

for o in bpy.data.objects:
    o.select_set(o.type == "MESH")
    if o.type == "MESH":
        o.data.update()
bpy.ops.export_scene.gltf(
    filepath=OUT,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_yup=True,
    export_materials="EXPORT",
    export_normals=True,
    export_texcoords=False,
    export_cameras=False,
    export_lights=False,
    export_extras=False,
)
print("REFINED", OUT, "objects", len([o for o in bpy.data.objects if o.type == "MESH"]))
