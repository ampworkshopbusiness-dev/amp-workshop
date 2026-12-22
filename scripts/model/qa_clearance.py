"""Wheel-area clearance probe (Blender -b).

Usage: blender.exe -b --factory-startup --python scripts/model/qa_clearance.py -- <in.glb>

For the front and rear axle, bins faces of fork/swingarm/trim/rim/tire/frame by
radius from the axle (2 cm bins, 0.04-0.24 m) and |y| (1 cm bins, 0-0.14 m), so a
recessed wheel disc radius and offset can be chosen with measured clearance.
Also prints kickstand candidates: faces of every object with z < 0.30.
"""
import bpy
import math
import sys

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}

WATCH = ["fork", "swingarm", "trim", "rim_f", "rim_r", "frame", "fair_light", "battery", "motor"]
for label, ax in (("front", 0.635), ("rear", -0.635)):
    print(f"=== {label} wheel: r bins 0.04..0.24 (2 cm), |y| bins (1 cm)")
    for name in WATCH:
        o = objs.get(name)
        if not o:
            continue
        mw = o.matrix_world
        grid = {}
        for p in o.data.polygons:
            c = mw @ p.center
            r = math.hypot(c.x - ax, c.z - 0.3175)
            if r < 0.04 or r > 0.24 or abs(c.y) > 0.14:
                continue
            rb = int((r - 0.04) / 0.02)
            yb = int(abs(c.y) / 0.01)
            grid[(rb, yb)] = grid.get((rb, yb), 0) + 1
        if not grid:
            continue
        print(f"-- {name}")
        for rb in range(10):
            row = [grid.get((rb, yb), 0) for yb in range(14)]
            if sum(row):
                print(f"   r {0.04 + rb * 0.02:.2f}-{0.04 + rb * 0.02 + 0.02:.2f}: " + " ".join(f"{v:4d}" for v in row))

print("=== faces with z < 0.30 (kickstand search): per object bbox of those faces")
for name, o in sorted(objs.items()):
    mw = o.matrix_world
    cs = [mw @ p.center for p in o.data.polygons]
    low = [c for c in cs if c.z < 0.30]
    if low:
        print(f"   {name:20s} n={len(low):5d} x=[{min(c.x for c in low):.3f},{max(c.x for c in low):.3f}] "
              f"y=[{min(c.y for c in low):.3f},{max(c.y for c in low):.3f}] z=[{min(c.z for c in low):.3f},{max(c.z for c in low):.3f}]")
