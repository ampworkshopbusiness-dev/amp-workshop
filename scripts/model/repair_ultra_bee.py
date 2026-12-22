"""Repair the split Ultra Bee GLB asset (run in Blender -b).

Usage (Git Bash):
  "/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup \
      --python scripts/model/repair_ultra_bee.py -- public/models/ultra-bee.glb high
  ... -- public/models/ultra-bee-lite.glb low

The first split (build_ultra_bee.py) classified faces by region only, so:
  - the rear wheel mesh (rim_r) held the chain guide, chain runs and caliper, which
    then rotated with the wheel; the front rim was missing its rim ring and spokes;
  - tire_r / tire_f held stray non-tyre islands;
  - the fork mesh held the handlebar, grips and levers (painted fork silver);
  - the controller was a blob of frame/shell faces under the seat.
This script fixes those on the existing GLB:
  1. deletes the old rim_f / rim_r and builds clean wheels: rim ring, laced spokes,
     hub, full brake rotor and (rear) a full toothed sprocket. Canonical space:
     X forward, Y -side, Z up, axles at (x = +/-0.635, y = 0, z = 0.3175).
  2. moves the non-wheel islands of rim_r to the swingarm, drops stray islands of
     tire_r / tire_f (big tyre islands stay), and moves the handlebar area of the
     fork mesh to trim.
  3. replaces the controller mesh with a distinct housing fitted inside the frame
     and adds a `controller_accent` cover plate (brand finish at runtime).
The chain, crank set and shunt plates are built at runtime in
src/components/labs/ultraBee.ts so both drivetrains get the right part.
"""
import bpy
import bmesh
import math
import sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
SRC = argv[0] if len(argv) > 0 else "C:/Users/wobby/dev/amp-ship-freebuff/public/models/ultra-bee.glb"
DETAIL = argv[1] if len(argv) > 1 else "high"
OUT = argv[2] if len(argv) > 2 else SRC

AXLE_Z = 0.3175
REAR_X = -0.635
FRONT_X = 0.635

for o in list(bpy.data.objects):
    bpy.data.objects.remove(o, do_unlink=True)
bpy.ops.import_scene.gltf(filepath=SRC)
objs = {o.name: o for o in bpy.data.objects if o.type == "MESH"}


def mat(name, col=(0.7, 0.72, 0.76)):
    m = bpy.data.materials.get(name)
    if not m:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        if bsdf:
            bsdf.inputs["Base Color"].default_value = (*col, 1.0)
    return m


def faces_islands(obj):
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
            faces.append(cur)
            for e in cur.edges:
                for nf in e.link_faces:
                    if nf.index not in seen:
                        seen.add(nf.index)
                        stack.append(nf)
        out.append(faces)
    return bm, out


def tidy_materials(obj):
    obj.data.materials.clear()
    obj.data.materials.append(mat(obj.name))
    for p in obj.data.polygons:
        p.material_index = 0


def move_faces_to(src_obj, dst_obj, drop_pred):
    """Move the faces of src_obj where drop_pred(center, island_faces) is True into dst_obj."""
    bm, islands = faces_islands(src_obj)
    move_idx = set()
    for faces in islands:
        cen = sum((f.calc_center_median() for f in faces), Vector()) / len(faces)
        if drop_pred(cen, faces):
            for f in faces:
                move_idx.add(f.index)
    bm.free()
    if not move_idx:
        return 0
    # Copy src, delete kept faces -> moved piece; then delete moved faces from src.
    moved = src_obj.copy()
    moved.data = src_obj.data.copy()
    bpy.context.scene.collection.objects.link(moved)
    for target, kill in ((moved, move_idx), (src_obj, None)):
        b = bmesh.new()
        b.from_mesh(target.data)
        b.faces.ensure_lookup_table()
        if target is moved:
            todel = [f for f in b.faces if f.index not in move_idx]
        else:
            todel = [f for f in b.faces if f.index in move_idx]
        bmesh.ops.delete(b, geom=todel, context="FACES")
        b.to_mesh(target.data)
        b.free()
        target.data.update()
    # Drop loose verts left in the source.
    b = bmesh.new()
    b.from_mesh(src_obj.data)
    loose = [v for v in b.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(b, geom=loose, context="VERTS")
    b.to_mesh(src_obj.data)
    b.free()
    # Join the moved piece into the destination.
    for o in bpy.data.objects:
        o.select_set(False)
    moved.select_set(True)
    dst_obj.select_set(True)
    bpy.context.view_layer.objects.active = dst_obj
    bpy.ops.object.join()
    tidy_materials(dst_obj)
    return len(move_idx)


# ------------------------------------------------------------------ primitives
_parts = []


def _reg(o):
    _parts.append(o)
    return o


def p_cyl(p1, p2, r, seg=10):
    v = Vector(p2) - Vector(p1)
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=v.length, location=(Vector(p1) + Vector(p2)) * 0.5)
    o = bpy.context.object
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = v.to_track_quat("Z", "Y")
    return _reg(o)


def p_axis_y(r, depth, x, z, y=0.0, seg=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=depth, location=(x, y, z), rotation=(math.pi / 2, 0, 0))
    return _reg(bpy.context.object)


def p_torus(major, minor, x, z, y=0.0, maj_seg=48, min_seg=8):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor, major_segments=maj_seg, minor_segments=min_seg,
        location=(x, y, z), rotation=(math.pi / 2, 0, 0),
    )
    return _reg(bpy.context.object)


def p_box(size, loc, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    return _reg(o)


def finish(name, material_name, parts):
    me = bpy.data.meshes.new("ub_" + name)
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    for o in bpy.data.objects:
        o.select_set(False)
    for o in parts:
        o.select_set(True)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    obj = bpy.context.object
    # bake transforms into the mesh
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.materials.clear()
    obj.data.materials.append(mat(material_name))
    for p in obj.data.polygons:
        p.use_smooth = False
    return obj


def build_wheel(name, axle_x, rear):
    global _parts
    _parts = []
    hi = DETAIL == "high"
    seg = 48 if hi else 24
    # Rim ring under the tyre bead.
    p_torus(0.205, 0.012, axle_x, AXLE_Z, maj_seg=seg, min_seg=8)
    # Hub + flanges.
    p_axis_y(0.040, 0.130, axle_x, AXLE_Z, seg=16)
    for sy in (-0.036, 0.036):
        p_axis_y(0.057, 0.012, axle_x, AXLE_Z, y=sy, seg=18)
    # Laced spokes (cross pattern, alternate sides).
    n = 28 if hi else 16
    for i in range(n):
        a = (i / n) * math.pi * 2
        side = 1 if i % 2 == 0 else -1
        a_hub = a + side * 0.30
        p1 = (axle_x + math.cos(a_hub) * 0.046, side * 0.034, AXLE_Z + math.sin(a_hub) * 0.046)
        p2 = (axle_x + math.cos(a) * 0.197, side * 0.006, AXLE_Z + math.sin(a) * 0.197)
        p_cyl(p1, p2, 0.0032, seg=6 if hi else 4)
    # Brake rotor on the left side (Blender +Y = glTF -Z): braking band, carrier arms, hub.
    rotor_r = 0.118 if rear else 0.142
    p_torus(rotor_r - 0.009, 0.009, axle_x, AXLE_Z, y=0.078, maj_seg=seg, min_seg=6)
    p_axis_y(0.032, 0.010, axle_x, AXLE_Z, y=0.078, seg=16)
    arms = 6
    arm_len = rotor_r - 0.036
    for i in range(arms):
        a = (i / arms) * math.pi * 2 + 0.2
        p_box((arm_len, 0.005, 0.024), (axle_x + math.cos(a) * (0.024 + arm_len * 0.5), 0.078, AXLE_Z + math.sin(a) * (0.024 + arm_len * 0.5)), rot=(0, -a, 0))
    if rear:
        # Rear sprocket on the right side (Blender -Y = glTF +Z), with teeth.
        sp_y = -0.074
        sp_r = 0.110
        # Sprocket: toothed outer band, five spider arms and a hub (so it reads as a
        # sprocket, not a solid disc, and a hub motor stays visible behind it).
        p_torus(sp_r - 0.011, 0.011, axle_x, AXLE_Z, y=sp_y, maj_seg=seg, min_seg=6)
        p_axis_y(0.040, 0.012, axle_x, AXLE_Z, y=sp_y, seg=16)
        spar = sp_r - 0.045
        for i in range(5):
            a = (i / 5) * math.pi * 2 + 0.35
            p_box((spar, 0.006, 0.022), (axle_x + math.cos(a) * (0.030 + spar * 0.5), sp_y, AXLE_Z + math.sin(a) * (0.030 + spar * 0.5)), rot=(0, -a, 0))
        teeth = 44
        for i in range(teeth):
            a = (i / teeth) * math.pi * 2
            tx = axle_x + math.cos(a) * (sp_r + 0.007)
            tz = AXLE_Z + math.sin(a) * (sp_r + 0.007)
            p_box((0.016, 0.008, 0.011), (tx, sp_y, tz), rot=(0, -a + math.pi / 2, 0))
    else:
        pass
    # Axle.
    p_axis_y(0.011, 0.205, axle_x, AXLE_Z, seg=10)
    return finish(name, name, _parts)


# ------------------------------------------------------------------ 1. wheels
swing = objs["swingarm"]
trim = objs["trim"]
fork = objs["fork"]

# rim_r held the chain guide / chain runs / caliper: move islands with real size to the swingarm.
rim_r = objs["rim_r"]
bm, islands = faces_islands(rim_r)
move_idx = set()
for faces in islands:
    if 50 <= len(faces) < 5000:
        for f in faces:
            move_idx.add(f.index)
bm.free()
if move_idx:
    moved = rim_r.copy()
    moved.data = rim_r.data.copy()
    bpy.context.scene.collection.objects.link(moved)
    for target in (moved, rim_r):
        b = bmesh.new()
        b.from_mesh(target.data)
        b.faces.ensure_lookup_table()
        if target is moved:
            todel = [f for f in b.faces if f.index not in move_idx]
        else:
            todel = [f for f in b.faces if f.index in move_idx]
        bmesh.ops.delete(b, geom=todel, context="FACES")
        b.to_mesh(target.data)
        b.free()
        target.data.update()
    for o in bpy.data.objects:
        o.select_set(False)
    moved.select_set(True)
    swing.select_set(True)
    bpy.context.view_layer.objects.active = swing
    bpy.ops.object.join()
    tidy_materials(swing)

for name in ("rim_f", "rim_r"):
    o = objs[name]
    bpy.data.objects.remove(o, do_unlink=True)
build_wheel("rim_f", FRONT_X, rear=False)
build_wheel("rim_r", REAR_X, rear=True)

# ------------------------------------------------------------------ 2. tyres, fork
for name in ("tire_r", "tire_f"):
    o = objs[name]
    # Keep the tyre (the big connected island); drop every stray island (old chain runs,
    # mounts, debris). The rims/spokes/rotors are rebuilt above and the chain at runtime.
    bm, islands = faces_islands(o)
    kill = set()
    for faces in islands:
        if len(faces) < 5000:
            for f in faces:
                kill.add(f.index)
    b = bmesh.new()
    b.from_mesh(o.data)
    b.faces.ensure_lookup_table()
    bmesh.ops.delete(b, geom=[f for f in b.faces if f.index in kill], context="FACES")
    loose = [v for v in b.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(b, geom=loose, context="VERTS")
    b.to_mesh(o.data)
    b.free()
    bm.free()


def fork_to_trim(cen, faces):
    return cen.z > 1.045 or (abs(cen.y) > 0.155 and cen.z > 0.9)


moved_n = move_faces_to(fork, objs["seat"], fork_to_trim)
print("FORK->TRIM faces", moved_n)

# ------------------------------------------------------------------ 3. controller
old = objs["controller"]
bpy.data.objects.remove(old, do_unlink=True)

_parts = []
# Main housing fitted inside the frame under the seat (behind the battery).
h = p_box((0.235, 0.114, 0.092), (-0.160, 0.0, 0.690))
for o in bpy.data.objects:
    o.select_set(False)
h.select_set(True)
bpy.context.view_layer.objects.active = h
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
for o in list(_parts):
    pass
# cooling ribs across the top face
for i in range(5):
    p_box((0.036, 0.100, 0.014), (-0.262 + i * 0.046, 0.0, 0.744))
# end caps / mounting ears
for sx in (-0.285, -0.035):
    p_box((0.014, 0.128, 0.112), (sx, 0.0, 0.690))
finish("controller", "controller", _parts)

_parts = []
# Brand accent cover plates on both sides of the housing.
for sy in (-1, 1):
    p_box((0.170, 0.008, 0.034), (-0.160, sy * 0.063, 0.690))
finish("controller_accent", "controller_accent", _parts)

# ------------------------------------------------------------------ export
for o in bpy.data.objects:
    if o.type == "MESH":
        # drop any stray transform; all geometry is already in canonical space
        o.select_set(True)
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
print("REPAIRED", OUT)
