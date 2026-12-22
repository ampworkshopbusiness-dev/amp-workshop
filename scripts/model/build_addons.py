"""Swappable front-end parts for the bike: headlights and fork plates.

  python build_addons.py <out.glb>      (pip install bpy)

Same bike space as rebuild_bike.py. Every plate comes twice: whole, and `_window` with an
opening for the stock round light. The Baja-style light sits above the plate at the bar
clamp, and so does the light bar, so both use the whole plate. Shapes follow the
usual form of each part; none is a scan or copy of a maker's.
"""
import math
import sys

import bpy  # first: it provides bmesh and mathutils
import bmesh
from mathutils import Vector

import kit
from kit import B, apply, box, cyl, done, lathe, sweep

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o)
kit.quality(True)

LAMP_Y = 0.952


def sheet_x(y, z):
    """Front face of every plate: leans back like the fork and wraps around it."""
    return 0.421 - (y - LAMP_Y) * 0.36 - 2.3 * z * z


def smooth(points, n=5):
    """Closed Catmull-Rom through (z, y) points; a point given twice stays a corner."""
    out, m = [], len(points)
    for i in range(m):
        a, b, c, d = (Vector(points[(i + k) % m]) for k in (-1, 0, 1, 2))
        if (b - c).length < 1e-6:
            continue
        for s in range(n):
            t = s / n
            p = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t**3)
            out.append((p.x, p.y))
    return out


def mirror(half):
    """Right half listed top to bottom -> full closed outline."""
    return half + [(-z, y) for z, y in reversed(half)]


def rounded(cy, h, r, n=5):
    pts = []
    for cz, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((cz * (h - r) + r * math.cos(a), cy + sy * (h - r) + r * math.sin(a)))
    return pts


def sheet(name, outline, holes=(), thick=0.0032):
    loops = [outline, *holes]
    bm = bmesh.new()
    edges = []
    for l in loops:
        vs = [bm.verts.new((z, y, 0)) for z, y in l]
        edges += [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
    # Cut a grid through the flat sheet so it can bend without facets.
    for axis, lo, hi, n in ((0, -0.14, 0.14, 18), (1, 0.84, 1.12, 5)):
        for i in range(n + 1):
            co, no = [0, 0, 0], [0, 0, 0]
            co[axis], no[axis] = lo + (hi - lo) * i / n, 1
            bmesh.ops.bisect_plane(bm, geom=[*bm.verts, *bm.edges, *bm.faces], plane_co=co, plane_no=no)
    bmesh.ops.triangulate(bm, faces=bm.faces)
    for f in bm.faces:
        if f.normal.z < 0:
            f.normal_flip()
    me = bpy.data.meshes.new(name)
    for v in bm.verts:
        z, y = v.co.x, v.co.y
        v.co = B((sheet_x(y, z), y, z))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if sum(f.normal.x for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(me)
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    s = o.modifiers.new("s", "SOLIDIFY")
    s.thickness, s.offset = thick, -1
    apply(o)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=0.7)
    kit.bag.append(o)
    return done(name)


window = rounded(LAMP_Y, 0.0505, 0.016)

# Race plate: a broad faceted number panel, square shoulders and long chamfers to the fender.
race = mirror([(0.060, 1.055), (0.092, 1.046), (0.108, 1.022), (0.109, 0.990), (0.115, 0.982), (0.115, 0.944), (0.106, 0.930),
               (0.078, 0.888), (0.052, 0.864)])
# Shield: a rounded mask that just covers the clamps.
shield = smooth(mirror([(0.030, 1.046), (0.074, 1.038), (0.099, 1.000), (0.101, 0.948), (0.088, 0.898), (0.050, 0.872)]), 4)
# Vented plate: narrow, straight edges, three slots a side.
vented = mirror([(0.030, 1.054), (0.070, 1.050), (0.094, 1.034), (0.110, 1.006), (0.104, 0.950), (0.090, 0.900), (0.062, 0.870)])
slots = []
for s in (1, -1):
    for i in range(3):
        y = 0.925 + i * 0.033
        q = [(0.062, y), (0.090 - (2 - i) * 0.004, y + 0.012), (0.090 - (2 - i) * 0.004, y + 0.023), (0.062, y + 0.011)]
        slots.append([(s * z, yy) for z, yy in q])
for name, outline, cuts in (("race", race, []), ("shield", shield, []), ("vented", vented, slots)):
    sheet(f"plate_{name}", outline, cuts, thick=0.004)
    sheet(f"plate_{name}_window", outline, [window, *cuts], thick=0.004)

# Slotted straps: a band round each fork leg and a flat tab out to the edge of the plate.
FORK_TOP, FORK_DIR = Vector((0.309, 1.022, 0)), Vector((0.257, -0.60, 0)).normalized()
for s in (1, -1):
    for d in (0.088, 0.148):
        lo, hi = FORK_TOP + FORK_DIR * (d + 0.012), FORK_TOP + FORK_DIR * (d - 0.012)
        side = Vector((0, 0, s * 0.086))
        lathe(hi + side, lo + side, [(0, 0.0262), (0, 0.0290), (1, 0.0290), (1, 0.0262), (0, 0.0262)], seg=28, bevel=0.0006)
        y, zp = (lo.y + hi.y) / 2 + 0.004, 0.098
        for k in (-1, 1):  # two rails, open between them
            y0, y1 = y + k * 0.0085 - 0.0035, y + k * 0.0085 + 0.0035
            back, front = (lo.x + hi.x) / 2 + 0.004, sheet_x(y, zp) - 0.003
            ring = [(back, s * 0.1125), ((back + front) / 2, s * 0.1115), (front, s * (zp + 0.004))]
            v = [(x, yy, z + o) for x, z in ring for yy in (y0, y1) for o in (0, -s * 0.0032)]
            f = []
            for i in (0, 4):
                f += [(i, i + 1, i + 5, i + 4), (i + 2, i + 6, i + 7, i + 3), (i, i + 4, i + 6, i + 2), (i + 1, i + 3, i + 7, i + 5)]
            ob = kit.solid(v, f + [(0, 2, 3, 1), (8, 9, 11, 10)])
            bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()
        box(((back + front) / 2, y, s * 0.110), (0.012, 0.024, 0.0034), bevel=0.0006)
        cyl((sheet_x(y, zp) - 0.006, y, s * zp), (sheet_x(y, zp) + 0.002, y, s * zp), 0.0052, seg=10, bevel=0.0006)
done("plate_mount")


def frame_ring(x0, x1, cy, hy, hz, r, lip):
    """Rounded rectangular bezel, open in the middle."""
    def scaled(h, w, rr):
        pts = []
        for cz, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for i in range(6):
                a = math.radians(a0 + 18 * i)
                pts.append((cz * (w - rr) + rr * math.cos(a), cy + sy * (h - rr) + rr * math.sin(a)))
        return pts
    a, b = scaled(hy, hz, r), scaled(hy - lip, hz - lip, max(0.002, r - lip * 0.6))
    n = len(a)
    vs = [(x0, y, z) for z, y in a] + [(x1, y, z) for z, y in a] + [(x1, y, z) for z, y in b] + [(x0, y, z) for z, y in b]
    fs = [(k * n + i, k * n + (i + 1) % n, ((k + 1) % 4) * n + (i + 1) % n, ((k + 1) % 4) * n + i) for k in range(4) for i in range(n)]
    ob = kit.solid(vs, fs, 0.0008)
    bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(ob.data); bm.free()


def optic(x, y, z, r, deep=0.013):
    lathe((x - deep, y, z), (x, y, z), [(0, r * 0.28), (0.25, r * 0.62), (0.6, r * 0.86), (1, r), (1, r * 1.06), (0, r * 1.06), (0, r * 0.28)], seg=28)


# Baja-style light: a wide cast housing with two round reflectors that run into each other.
F, PY, HW, HH = 0.434, 1.094, 0.059, 0.0345
R, GAP = 0.0262, 0.0218          # reflector radius, half the distance between centres
box((F - 0.020, PY, 0), (0.036, 2 * HH, 2 * HW), bevel=0.005)
for i in range(9):
    box((F - 0.041, PY, -0.044 + i * 0.011), (0.010, 2 * HH - 0.012, 0.0032), bevel=0.0007)
for s in (1, -1):                # side ears down to the bar clamp
    box((F - 0.034, PY - 0.020, s * (HW + 0.0025)), (0.018, 0.040, 0.004), bevel=0.001)
    sweep([(F - 0.036, PY - 0.036, s * (HW + 0.0025)), (F - 0.052, PY - 0.050, s * 0.050), (0.372, 1.030, s * 0.040), (0.345, 1.018, s * 0.040)], 0.0045, seg=8, steps=4)
cyl((F - 0.034, PY - 0.036, -HW - 0.005), (F - 0.034, PY - 0.036, HW + 0.005), 0.0042, seg=10)
done("baja_body")


def eight(r):
    """Outline of two overlapping circles as (z, y) points."""
    a0 = math.acos(min(1, GAP / r))
    right = [(GAP + r * math.cos(t), PY + r * math.sin(t)) for t in (-(math.pi - a0) + (2 * (math.pi - a0)) * i / 40 for i in range(41))]
    left = [(-z, 2 * PY - y) for z, y in right]
    return right[:-1] + left[:-1]


def flat(x, outline, holes, thick, back):
    """Flat face at x with cut-outs, given depth `back` toward the housing."""
    bm = bmesh.new()
    edges = []
    for l in (outline, *holes):
        vs = [bm.verts.new((x, -z, y)) for z, y in l]
        edges += [bm.edges.new((vs[i], vs[(i + 1) % len(vs)])) for i in range(len(vs))]
    bmesh.ops.triangle_fill(bm, use_beauty=True, use_dissolve=False, edges=edges)
    for f in bm.faces:
        if f.normal.x < 0:
            f.normal_flip()
    me = bpy.data.meshes.new("flat")
    bm.to_mesh(me)
    o = bpy.data.objects.new("flat", me)
    bpy.context.scene.collection.objects.link(o)
    m = o.modifiers.new("s", "SOLIDIFY")
    m.thickness, m.offset = thick, back
    apply(o)
    o.data.shade_smooth()
    o.data.set_sharp_from_angle(angle=0.6)
    kit.bag.append(o)


def rounded_wide(hz, hy, r):
    pts = []
    for cz, sy, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        for i in range(6):
            a = math.radians(a0 + 18 * i)
            pts.append((cz * (hz - r) + r * math.cos(a), PY + sy * (hy - r) + r * math.sin(a)))
    return pts


flat(F + 0.006, rounded_wide(HW, HH, 0.006), [eight(R)], 0.010, -1)
flat(F + 0.0075, eight(R + 0.0016), [eight(R - 0.0004)], 0.003, -1)
done("baja_bezel")
for sy in (1, -1):
    for sz in (1, -1):
        c = (PY + sy * (HH - 0.0068), sz * (HW - 0.0068))
        lathe((F + 0.004, *c), (F + 0.0092, *c), [(0, 0.0044), (0.7, 0.0044), (1, 0.0034), (1, 0.0018), (0.55, 0.0018)], seg=14)
done("baja_bolts")
for s in (1, -1):
    optic(F + 0.002, PY, s * GAP, R - 0.0006, 0.017)
done("baja_optic")
for s in (1, -1):
    lathe((F - 0.015, PY, s * GAP), (F - 0.006, PY, s * GAP), [(0, 0.0068), (0.6, 0.0058), (1, 0.002)], seg=14)
done("baja_led")
flat(F + 0.0052, eight(R - 0.0002), [], 0.0018, -1)
for i in range(-4, 5):           # one side is a fluted driving lens, the other a clear spot
    z = -GAP - 0.0015 + i * 0.0048
    h = math.sqrt(max(0, (R - 0.003) ** 2 - (z + GAP) ** 2))
    if h > 0.004:
        cyl((F + 0.0042, PY - h, z), (F + 0.0042, PY + h, z), 0.0017, seg=8)
done("baja_lens")

# Light bar: one row of optics in a finned extrusion, on the handlebar clamp above the plate.
X, Y, W = 0.434, 1.092, 0.300
box((X - 0.020, Y, 0), (0.036, 0.044, W), bevel=0.004)
for i in range(5):
    box((X - 0.041, Y - 0.016 + i * 0.008, 0), (0.010, 0.0028, W - 0.014), bevel=0.0006)
for s in (1, -1):
    box((X - 0.022, Y, s * (W / 2 + 0.004)), (0.048, 0.050, 0.008), bevel=0.003)
    for dy in (0.017, -0.017):
        cyl((X - 0.022, Y + dy, s * (W / 2 + 0.007)), (X - 0.022, Y + dy, s * (W / 2 + 0.011)), 0.0035, seg=6)
    # Brackets back to the handlebar clamp.
    sweep([(X - 0.040, Y - 0.006, s * 0.052), (X - 0.060, Y - 0.030, s * 0.050), (0.372, 1.034, s * 0.042), (0.345, 1.018, s * 0.040)], 0.005, seg=8, steps=4)
done("bar_body")
frame_ring(X - 0.003, X + 0.004, Y, 0.0225, W / 2, 0.006, 0.004)
done("bar_bezel")
cells = [-W / 2 + 0.0185 + i * (W - 0.037) / 7 for i in range(8)]
for z in cells:
    optic(X, Y, z, 0.0165)
done("bar_optic")
for z in cells:
    lathe((X - 0.013, Y, z), (X - 0.006, Y, z), [(0, 0.0060), (0.6, 0.0052), (1, 0.002)], seg=10)
done("bar_led")
box((X + 0.0018, Y, 0), (0.002, 0.037, W - 0.008), bevel=0.0006)
done("bar_lens")

kit.export(sys.argv[1])
