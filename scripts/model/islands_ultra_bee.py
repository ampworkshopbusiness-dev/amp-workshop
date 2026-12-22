"""List connected mesh islands of selected parts in public/models/ultra-bee.glb.

Usage:
  blender.exe -b --factory-startup --python scripts/model/islands_ultra_bee.py -- \
      public/models/ultra-bee.glb rim_r,rim_f,trim,swingarm
Prints each island's bounds and polygon count in canonical space
(X forward, Y -side, Z up). Rear axle is at (-0.635, 0, 0.3175), front at (0.635, 0, 0.3175).
"""
import bpy
import sys
import bmesh
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
WANT = (argv[1] if len(argv) > 1 else "rim_r,rim_f,trim,swingarm").split(",")

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)

for name in WANT:
    o = bpy.data.objects.get(name)
    if not o:
        continue
    bm = bmesh.new()
    bm.from_mesh(o.data)
    bm.verts.ensure_lookup_table()
    bm.faces.ensure_lookup_table()
    seen = set()
    islands = []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack = [f]
        seen.add(f.index)
        faces = []
        while stack:
            cur = stack.pop()
            faces.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in seen:
                        seen.add(nf.index)
                        stack.append(nf)
        mn = Vector((1e9, 1e9, 1e9))
        mx = Vector((-1e9, -1e9, -1e9))
        for fc in faces:
            c = fc.calc_center_median()
            for i in range(3):
                mn[i] = min(mn[i], c[i])
                mx[i] = max(mx[i], c[i])
        islands.append((len(faces), mn, mx))
    islands.sort(key=lambda t: -t[0])
    print(f"ISLANDS {name}: {len(islands)}")
    for n, mn, mx in islands[:60]:
        print(f"   {n:5d} x=[{mn.x:+.3f},{mx.x:+.3f}] y=[{mn.y:+.3f},{mx.y:+.3f}] z=[{mn.z:+.3f},{mx.z:+.3f}]")
    bm.free()
