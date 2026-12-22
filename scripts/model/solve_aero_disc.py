"""Search for a recessed aero-disc placement inside each wheel (Blender -b).

Usage: blender.exe -b --factory-startup --python scripts/model/solve_aero_disc.py -- <in.glb>

Builds an annulus plate (r_in..r_out, thickness t, |y| from y0 to y0+t) around the front
and rear axles and uses BVH overlap against every other mesh to find the largest plate
that clears fork, swingarm, brake hardware, rim, spokes and tyre, stays inside the tyre
width and inside the rim's inner edge (r <= 0.190). Prints the best candidates.
"""
import bpy
import math
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def bvh_of(names):
    verts = []
    polys = []
    for n in names:
        o = objs.get(n)
        if not o:
            continue
        mw = o.matrix_world
        base = len(verts)
        verts += [mw @ v.co for v in o.data.vertices]
        for p in o.data.polygons:
            polys.append(tuple(base + i for i in p.vertices))
    return BVHTree.FromPolygons(verts, polys)


def disc_bvh(ax, y0, y1, r_in, r_out, seg=40):
    verts = []
    polys = []
    for i in range(seg):
        a = (i / seg) * math.tau
        c, s = math.cos(a), math.sin(a)
        for (r, y) in ((r_out, y0), (r_out, y1), (r_in, y0), (r_in, y1)):
            verts.append(Vector((ax + c * r, y, 0.3175 + s * r)))
    for i in range(seg):
        j = (i + 1) % seg
        A, B = i * 4, j * 4
        polys.append((A + 0, B + 0, B + 1, A + 1))  # outer wall
        polys.append((A + 2, A + 3, B + 3, B + 2))  # inner wall
        polys.append((A + 0, A + 2, B + 2, B + 0))  # side y0
        polys.append((A + 1, B + 1, B + 3, A + 3))  # side y1
    return BVHTree.FromPolygons(verts, polys)


for label, ax, side_max in (("front", 0.635, 0.048), ("rear", -0.635, 0.071)):
    allb = bvh_of([n for n in objs])
    best = []
    for side in (1, -1):
        for r_out in (0.190, 0.180, 0.170, 0.160, 0.150, 0.140):
            for r_in in (0.0, 0.045, 0.055, 0.065, 0.075, 0.085, 0.10, 0.115, 0.13):
                if r_in >= r_out - 0.02:
                    continue
                for t in (0.004, 0.006):
                    for yc in [round(0.004 * k, 3) for k in range(1, int((side_max - t) / 0.004) + 1)]:
                        y0 = side * yc
                        y1 = side * (yc + t)
                        b = disc_bvh(ax, min(y0, y1), max(y0, y1), r_in, r_out, 32)
                        hits = b.overlap(allb)
                        if not hits:
                            best.append((r_out - r_in, r_out, r_in, yc, t, side))
    best.sort(reverse=True)
    seen = set()
    print(f"=== {label}: clear candidates (area, r_out, r_in, |y| start, t, side)")
    for b in best:
        key = (b[1], b[2], b[3])
        if key in seen:
            continue
        seen.add(key)
        print(f"   span={b[0]:.3f} r_out={b[1]:.3f} r_in={b[2]:.3f} y={b[3]:.3f} t={b[4]:.3f} side={b[5]:+d}")
        if len(seen) >= 8:
            break
