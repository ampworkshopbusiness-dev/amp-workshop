"""Inspect the Light Bee / Ultra Bee GLB: objects, material slots, islands and overlaps.

Usage (Blender -b):
  blender.exe -b --factory-startup --python scripts/model/inspect_materials.py -- <in.glb> [pair ...]

Prints for every mesh object: data name, vertex/face count, connected islands, bounding
box, and its material slots with the number of faces on each slot. Then prints:
  - SHARED MATERIALS: any material used by more than one object (in the file);
  - PAIR OVERLAP: for named pairs (A:B), counts faces of A within 2/6/12/25 mm of B
    (same-facing and opposite-facing), plus true BVH triangle intersections.
The runtime maps each GLB object name to one material in src/components/labs/ultraBee.ts,
so a "pair overlap" between two colour-bearing objects is how a colour can print onto a
neighbour even when the material slots are separate.
"""
import bpy
import bmesh
import sys
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
PAIRS = argv[1:]

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
bpy.ops.import_scene.gltf(filepath=SRC)
meshes = sorted([o for o in bpy.data.objects if o.type == "MESH"], key=lambda o: o.name)


def islands_of(me):
    bm = bmesh.new()
    bm.from_mesh(me)
    bm.faces.ensure_lookup_table()
    seen = set()
    sizes = []
    for f in bm.faces:
        if f.index in seen:
            continue
        stack = [f]
        seen.add(f.index)
        n = 0
        while stack:
            cur = stack.pop()
            n += 1
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in seen:
                        seen.add(nf.index)
                        stack.append(nf)
        sizes.append(n)
    bm.free()
    sizes.sort(reverse=True)
    return sizes


mat_users = {}
print("=== OBJECTS ===")
for o in meshes:
    me = o.data
    mw = o.matrix_world
    vs = [mw @ v.co for v in me.vertices]
    if vs:
        bb = (
            min(v.x for v in vs), max(v.x for v in vs),
            min(v.y for v in vs), max(v.y for v in vs),
            min(v.z for v in vs), max(v.z for v in vs),
        )
    else:
        bb = (0,) * 6
    slot_counts = {}
    for p in me.polygons:
        slot_counts[p.material_index] = slot_counts.get(p.material_index, 0) + 1
    slots = []
    for i, m in enumerate(me.materials):
        name = m.name if m else "(none)"
        slots.append(f"{name}:{slot_counts.get(i, 0)}")
        if m:
            mat_users.setdefault(m.name, set()).add(o.name)
    isl = islands_of(me)
    big = [n for n in isl if n >= 12]
    print(
        f"{o.name:22s} data={me.name:22s} verts={len(me.vertices):6d} faces={len(me.polygons):6d} "
        f"islands={len(isl):3d} (>=12f {len(big):3d}) "
        f"x=[{bb[0]:.3f},{bb[1]:.3f}] y=[{bb[2]:.3f},{bb[3]:.3f}] z=[{bb[4]:.3f},{bb[5]:.3f}] "
        f"slots=[{', '.join(slots)}]"
    )

print("=== SHARED MATERIALS (material name -> objects) ===")
shared = {k: v for k, v in mat_users.items() if len(v) > 1}
if shared:
    for k, v in sorted(shared.items()):
        print(f"  {k:22s} used by {sorted(v)}")
else:
    print("  none: every object has its own material datablock")

objs = {o.name: o for o in meshes}


def world_polys(o):
    mw = o.matrix_world
    verts = [mw @ v.co for v in o.data.vertices]
    polys = [tuple(p.vertices) for p in o.data.polygons]
    return verts, polys


def face_data(o):
    mw = o.matrix_world
    rot = mw.to_3x3()
    cs = [mw @ p.center for p in o.data.polygons]
    ns = [(rot @ p.normal).normalized() for p in o.data.polygons]
    return cs, ns


cache_bvh = {}


def bvh_of(name):
    if name not in cache_bvh:
        cache_bvh[name] = BVHTree.FromPolygons(*world_polys(objs[name]))
    return cache_bvh[name]


print("=== PAIR OVERLAP (faces of A within r of B's surface, same-facing dot>0.5 / other; tri intersect) ===")
DEFAULT_PAIRS = [
    "motor:frame", "motor:swingarm", "motor:trim", "motor:battery", "motor:fair_medium", "motor:fair_heavy",
    "battery:frame", "battery:seat", "battery:fair_medium", "battery:fair_heavy", "battery:swingarm", "battery:trim",
    "frame:fair_medium", "frame:fair_heavy", "frame:seat", "frame:swingarm", "frame:trim", "frame:fork",
    "fair_medium:seat", "fair_heavy:seat", "fair_medium:battery", "fair_heavy:battery",
    "fair_medium:fair_heavy", "fair_medium:fork", "fair_heavy:swingarm", "seat:swingarm", "trim:swingarm",
    "swingarm:battery", "swingarm:seat", "battery_cover:battery", "battery_cover:frame", "battery_cover:seat",
    "fair_light:fork", "fair_light:frame", "controller:frame", "controller:seat", "controller:battery",
]
for pair in (PAIRS or DEFAULT_PAIRS):
    if ":" not in pair:
        continue
    a, b = pair.split(":")[:2]
    if a not in objs or b not in objs:
        print(f"  {a}:{b} MISSING")
        continue
    bvh = bvh_of(b)
    va, pa = world_polys(objs[a])
    ca, na = face_data(objs[a])
    R = [0.002, 0.006, 0.012, 0.025]
    same = [0] * len(R)
    opp = [0] * len(R)
    anyc = [0] * len(R)
    for i in range(len(pa)):
        loc, nor, idx, dist = bvh.find_nearest(ca[i])
        if loc is None or dist > R[-1]:
            continue
        d = na[i].dot(nor)
        for k, r in enumerate(R):
            if dist <= r:
                anyc[k] += 1
                if d > 0.5:
                    same[k] += 1
                elif d < -0.5:
                    opp[k] += 1
    ov = bvh.overlap(BVHTree.FromPolygons(va, pa))
    def fmt(arr):
        return " ".join(f"{int(r*1000)}mm:{c}" for r, c in zip(R, arr))
    if anyc[-1] or ov:
        print(f"  {a:16s} -> {b:16s} faces={len(pa):5d} any[{fmt(anyc)}] same[{fmt(same)}] opp[{fmt(opp)}] tri_overlap={len(ov)}")
print("=== END ===")
