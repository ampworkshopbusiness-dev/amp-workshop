"""Swappable front-end parts for the bike: headlights and fork plates.

  python build_addons.py <out.glb>      (pip install bpy)

Same bike space as rebuild_bike.py. Every plate is one curved sheet with the same lamp
window, so any light fits any plate; `plate_blank` closes the window when the light bar
hangs below it. Shapes are original and typical of the part, not copies of a maker's.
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
    return 0.508 - (y - LAMP_Y) * 0.30 - 2.3 * z * z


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

# Full race plate: broad shoulders for a number, notched top, tapering to the fender.
sheet("plate_race", mirror([(0.020, 1.098), (0.034, 1.114), (0.078, 1.110), (0.112, 1.090), (0.128, 1.050), (0.129, 1.005),
                            (0.118, 0.955), (0.103, 0.915), (0.084, 0.884), (0.050, 0.868)]), [window])
# Lamp shield: a rounded mask that just covers the clamps.
sheet("plate_shield", smooth(mirror([(0.030, 1.046), (0.074, 1.038), (0.099, 1.000), (0.101, 0.948), (0.088, 0.898), (0.050, 0.872)]), 4), [window])
# Vented plate: narrow, straight edges, three slots a side.
slots = []
for s in (1, -1):
    for i in range(3):
        y = 0.925 + i * 0.033
        q = [(0.062, y), (0.090 - (2 - i) * 0.004, y + 0.012), (0.090 - (2 - i) * 0.004, y + 0.023), (0.062, y + 0.011)]
        slots.append([(s * z, yy) for z, yy in q])
sheet("plate_vented", mirror([(0.030, 1.086), (0.066, 1.080), (0.088, 1.056), (0.110, 1.014), (0.104, 0.950), (0.090, 0.900), (0.062, 0.870)]), [window, *slots])
sheet("plate_blank", rounded(LAMP_Y, 0.0498, 0.0155))

# Straps from the plate to the fork legs.
for s in (1, -1):
    for y, zp in ((1.006, 0.090), (0.912, 0.080)):
        fork_x = 0.314 + (1.0 - y) * 0.43
        sweep([(sheet_x(y, zp) - 0.003, y, s * zp), (sheet_x(y, zp) - 0.05, y, s * 0.104), (fork_x + 0.02, y, s * 0.119), (fork_x, y, s * 0.119)], 0.0045, seg=6, steps=4)
        cyl((sheet_x(y, zp) - 0.004, y, s * zp), (sheet_x(y, zp) + 0.003, y, s * zp), 0.0055, seg=10, bevel=0.0006)
done("plate_mount")

# Baja-style pod: square cast housing with cooling fins, four optics and a separate lens.
F = 0.515
box((F - 0.030, LAMP_Y, 0), (0.050, 0.088, 0.088), bevel=0.006)
for i in range(7):
    box((F - 0.066, LAMP_Y, -0.036 + i * 0.012), (0.026, 0.074, 0.0035), bevel=0.0008)
for s in (1, -1):
    box((F - 0.045, LAMP_Y - 0.020, s * 0.0475), (0.020, 0.062, 0.004), bevel=0.001)
cyl((F - 0.045, LAMP_Y, -0.053), (F - 0.045, LAMP_Y, 0.053), 0.006, seg=12)
box((F - 0.078, LAMP_Y - 0.050, 0), (0.090, 0.005, 0.092), bevel=0.001)
done("baja_body")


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


frame_ring(F - 0.004, F + 0.006, LAMP_Y, 0.0455, 0.0455, 0.009, 0.0065)
for sy in (1, -1):
    for sz in (1, -1):
        cyl((F + 0.004, LAMP_Y + sy * 0.0405, sz * 0.0405), (F + 0.0085, LAMP_Y + sy * 0.0405, sz * 0.0405), 0.0036, seg=6)
done("baja_bezel")


def optic(x, y, z, r):
    lathe((x - 0.013, y, z), (x, y, z), [(0, r * 0.28), (0.25, r * 0.62), (0.6, r * 0.86), (1, r), (1, r * 1.06), (0, r * 1.06), (0, r * 0.28)], seg=20)


pods = [(LAMP_Y + sy * 0.0185, sz * 0.0185) for sy in (1, -1) for sz in (1, -1)]
for y, z in pods:
    optic(F + 0.001, y, z, 0.0165)
done("baja_optic")
for y, z in pods:
    lathe((F - 0.012, y, z), (F - 0.005, y, z), [(0, 0.0060), (0.6, 0.0052), (1, 0.002)], seg=12)
done("baja_led")
box((F + 0.0035, LAMP_Y, 0), (0.0022, 0.079, 0.079), bevel=0.0008)
done("baja_lens")

# Light bar: one row of optics in a finned extrusion, hung in front of the lower plate.
X, Y, W = 0.560, 0.906, 0.300
box((X - 0.020, Y, 0), (0.036, 0.044, W), bevel=0.004)
for i in range(5):
    box((X - 0.045, Y - 0.016 + i * 0.008, 0), (0.016, 0.0028, W - 0.014), bevel=0.0006)
for s in (1, -1):
    box((X - 0.022, Y, s * (W / 2 + 0.004)), (0.048, 0.050, 0.008), bevel=0.003)
    for dy in (0.017, -0.017):
        cyl((X - 0.022, Y + dy, s * (W / 2 + 0.007)), (X - 0.022, Y + dy, s * (W / 2 + 0.011)), 0.0035, seg=6)
    # Brackets back to the lower fork clamp.
    sweep([(X - 0.040, Y - 0.004, s * 0.080), (X - 0.080, Y - 0.010, s * 0.086), (0.420, 0.880, s * 0.100), (0.385, 0.868, s * 0.106)], 0.0055, seg=8, steps=4)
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
