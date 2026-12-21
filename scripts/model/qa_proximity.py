"""Distance histogram of faces of object A to the surface of object B (Blender -b).

Usage: blender.exe -b --factory-startup --python scripts/model/qa_proximity.py -- <in.glb> A,B[,c] ...
Each argument pair "A:B" counts faces of A whose centre is within r of B's surface
(r = 2,5,10,15,25 mm) with dot(normalA, normalB) > 0.3. Optional third item "any"
drops the normal test. Prints counts.
"""
import bpy
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
PAIRS = argv[1:]

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def world_mesh(o):
    mw = o.matrix_world
    rot = mw.to_3x3()
    verts = [mw @ v.co for v in o.data.vertices]
    polys = [tuple(p.vertices) for p in o.data.polygons]
    normals = [(rot @ p.normal).normalized() for p in o.data.polygons]
    centres = [mw @ p.center for p in o.data.polygons]
    return verts, polys, normals, centres


cache = {}
for pair in PAIRS:
    parts = pair.split(":")
    if len(parts) < 2:
        continue
    a, b = parts[0], parts[1]
    anyn = len(parts) > 2 and parts[2] == "any"
    if a not in objs or b not in objs:
        print("MISSING", pair)
        continue
    if b not in cache:
        cache[b] = BVHTree.FromPolygons(*world_mesh(objs[b])[:2])
    bvh = cache[b]
    va, pa, na, ca = world_mesh(objs[a])
    R = [0.002, 0.005, 0.010, 0.015, 0.025, 0.040]
    counts = [0] * len(R)
    for i in range(len(pa)):
        loc, nor, idx, dist = bvh.find_nearest(ca[i])
        if loc is None or dist > R[-1]:
            continue
        if not anyn and na[i].dot(nor) < 0.3:
            continue
        for k, r in enumerate(R):
            if dist <= r:
                counts[k] += 1
    print(f"PROX {a:18s} -> {b:18s} {'any' if anyn else 'same'} total={len(pa):5d} " +
          " ".join(f"{int(r*1000)}mm:{c}" for r, c in zip(R, counts)))
