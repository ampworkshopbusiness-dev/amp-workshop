"""Overlap / region scan of the shared Ultra Bee GLB (Blender -b).

Usage:
  blender.exe -b --factory-startup --python scripts/model/qa_overlap.py -- <in.glb> [box:x0,x1,y0,y1,z0,z1]

Prints per-object face/vertex counts, bounding boxes, the number of near-duplicate
faces between each object pair (centres within 8 mm and normals aligned, i.e. two
surfaces fighting for the same spot) and, with a box argument, faces of every object
inside that canonical-space box (X forward, Y side, Z up).
"""
import bpy
import sys
from mathutils import Vector, kdtree

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0]
BOX = None
for a in argv[1:]:
    if a.startswith("box:"):
        BOX = [float(v) for v in a[4:].split(",")]
    if a.startswith("boxes:"):
        continue

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = sorted([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: o.name)

# World-space face centres and normals per object.
data = {}
all_pts = []
all_meta = []
for o in objs:
    mw = o.matrix_world
    rot = mw.to_3x3()
    me = o.data
    me.calc_loop_triangles()
    cs = []
    ns = []
    for p in me.polygons:
        c = mw @ p.center
        n = (rot @ p.normal).normalized()
        cs.append(c)
        ns.append(n)
        all_pts.append((c.x, c.y, c.z))
        all_meta.append((o.name, len(cs) - 1))
    vs = [mw @ v.co for v in me.vertices]
    if vs:
        bb = (
            min(v.x for v in vs), max(v.x for v in vs),
            min(v.y for v in vs), max(v.y for v in vs),
            min(v.z for v in vs), max(v.z for v in vs),
        )
    else:
        bb = (0,) * 6
    data[o.name] = (cs, ns, bb, len(vs), len(me.polygons))
    print(f"OBJ {o.name:22s} verts={len(vs):6d} faces={len(me.polygons):6d} "
          f"x=[{bb[0]:.3f},{bb[1]:.3f}] y=[{bb[2]:.3f},{bb[3]:.3f}] z=[{bb[4]:.3f},{bb[5]:.3f}] "
          f"mats={[m.name for m in me.materials]}")

kd = kdtree.KDTree(len(all_pts))
for i, p in enumerate(all_pts):
    kd.insert(p, i)
kd.balance()

pair = {}
R = float(argv[-1]) if argv and argv[-1].startswith("r=") else 0.003
NDOT = 0.85
for o in objs:
    cs, ns, *_ = data[o.name]
    for i, c in enumerate(cs):
        n = ns[i]
        hits = kd.find_range((c.x, c.y, c.z), R)
        for (_co, idx, dist) in hits:
            on, oi = all_meta[idx]
            if on == o.name or on < o.name:
                continue
            nc = data[on][1][oi]
            if n.dot(nc) > NDOT and dist <= R:
                key = (o.name, on)
                pair[key] = pair.get(key, 0) + 1
print("OVERLAP PAIRS (faces of A with a same-direction face of B within 8 mm):")
for (a, b), n in sorted(pair.items(), key=lambda kv: -kv[1]):
    print(f"  {a:20s} <-> {b:20s} {n}")

if BOX:
    x0, x1, y0, y1, z0, z1 = BOX
    print(f"BOX x=[{x0},{x1}] y=[{y0},{y1}] z=[{z0},{z1}]")
    for o in objs:
        cs, ns, *_ = data[o.name]
        n = sum(1 for c in cs if x0 <= c.x <= x1 and y0 <= c.y <= y1 and z0 <= c.z <= z1)
        if n:
            print(f"  {o.name:22s} {n} faces in box")
